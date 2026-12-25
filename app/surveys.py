"""Опросы: список, один опрос с вопросами, прохождение, подсчёт результата
и создание опроса пользователем."""

import logging
import re
import sqlite3


from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.auth import field_error, require_user
from app.db import get_db
from app.uploads import delete_images, read_image, save_image

router = APIRouter(prefix="/api")

CATEGORIES = {"character", "mood", "fantasy"}
RESULTS_PER_SURVEY = 4
QUESTIONS_PER_SURVEY = 9
OPTIONS_PER_QUESTION = 4


class AttemptAnswers(BaseModel):
    answers: list[int] = []  # id выбранных вариантов, по одному на каждый вопрос


def get_survey_or_404(db, survey_id):
    survey = db.execute(
        """
        SELECT surveys.id, surveys.title, surveys.description, surveys.category,
               surveys.cover_path, surveys.created_at, users.login AS author
        FROM surveys
        LEFT JOIN users ON users.id = surveys.author_id
        WHERE surveys.id = ?
        """,
        (survey_id,),
    ).fetchone()
    if survey is None:
        raise HTTPException(status_code=404, detail="Опрос не найден")
    return survey


@router.get("/surveys")
def list_surveys(db: sqlite3.Connection = Depends(get_db)):
    """Список всех опросов для каталога и главной страницы.

    Популярность = число разных участников за всё время, кроме автора.
    LEFT JOIN оставляет в списке и опросы без прохождений: у них COUNT даёт 0.
    """
    rows = db.execute(
        """
        SELECT surveys.id, surveys.title, surveys.description, surveys.category,
               surveys.cover_path, surveys.created_at,
               COUNT(DISTINCT CASE WHEN attempts.user_id IS NOT surveys.author_id
                                   THEN attempts.user_id END) AS popularity
        FROM surveys
        LEFT JOIN attempts ON attempts.survey_id = surveys.id
        GROUP BY surveys.id
        ORDER BY popularity DESC, surveys.id
        """
    ).fetchall()
    return [dict(row) for row in rows]


@router.get("/surveys/{survey_id}")
def get_survey(survey_id: int, db: sqlite3.Connection = Depends(get_db)):
    """Опрос с вопросами и вариантами ответа.

    Связь «вариант → результат» намеренно не отдаётся: иначе результат
    можно было бы подсмотреть в DevTools. Считает результат только сервер.
    """
    survey = dict(get_survey_or_404(db, survey_id))

    questions = db.execute(
        "SELECT id, position, text FROM questions WHERE survey_id = ? ORDER BY position",
        (survey_id,),
    ).fetchall()
    options = db.execute(
        """
        SELECT options.id, options.question_id, options.text
        FROM options
        JOIN questions ON questions.id = options.question_id
        WHERE questions.survey_id = ?
        ORDER BY options.question_id, options.position
        """,
        (survey_id,),
    ).fetchall()

    options_by_question = {}
    for option in options:
        options_by_question.setdefault(option["question_id"], []).append(
            {"id": option["id"], "text": option["text"]}
        )

    survey["questions"] = [
        {
            "id": question["id"],
            "position": question["position"],
            "text": question["text"],
            "options": options_by_question.get(question["id"], []),
        }
        for question in questions
    ]
    return survey


@router.post("/surveys/{survey_id}/attempts", status_code=201)
def create_attempt(
    survey_id: int,
    data: AttemptAnswers,
    user=Depends(require_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """Принимает ответы, считает результат, сохраняет прохождение."""
    db.execute("BEGIN IMMEDIATE")  # Пока сохраняем результат, опрос нельзя удалить.
    get_survey_or_404(db, survey_id)

    # Все варианты этого опроса: id варианта -> (id вопроса, id результата).
    rows = db.execute(
        """
        SELECT options.id, options.question_id, options.result_id
        FROM options
        JOIN questions ON questions.id = options.question_id
        WHERE questions.survey_id = ?
        """,
        (survey_id,),
    ).fetchall()
    options = {row["id"]: (row["question_id"], row["result_id"]) for row in rows}
    question_count = len({question_id for question_id, _ in options.values()})

    # Проверяем: каждый ответ — вариант этого опроса, и на каждый вопрос ровно один ответ.
    if any(option_id not in options for option_id in data.answers):
        raise HTTPException(status_code=400, detail="Ответы не относятся к этому опросу")
    answered_questions = {options[option_id][0] for option_id in data.answers}
    if len(data.answers) != question_count or len(answered_questions) != question_count:
        raise HTTPException(status_code=400, detail="Нужно ответить на каждый вопрос ровно один раз")

    mapping = {row["id"]: row["result_id"] for row in rows}
    result_id = choose_result(data.answers, mapping)
    if result_id is None:
        raise HTTPException(status_code=400, detail="Выберите ответы")

    with db:
        cursor = db.execute(
            "INSERT INTO attempts (user_id, survey_id, result_id, passed_at) "
            "VALUES (?, ?, ?, datetime('now', '+3 hours'))",
            (user["id"], survey_id, result_id),
        )

    result = db.execute(
        "SELECT title, description, image_path FROM results WHERE id = ?",
        (result_id,),
    ).fetchone()

    # Какая доля всех прохождений этого опроса закончилась таким же результатом.
    totals = db.execute(
        """
        SELECT COUNT(*) AS total, SUM(result_id = ?) AS same
        FROM attempts
        WHERE survey_id = ?
        """,
        (result_id, survey_id),
    ).fetchone()
    share_percent = round(100 * totals["same"] / totals["total"])

    return {
        "attempt_id": cursor.lastrowid,
        "result": dict(result),
        "share_percent": share_percent,
    }


# Создание опроса пользователем

def check_length(value, field, min_length, max_length, what):
    """Обрезает пробелы и проверяет длину. field — id поля формы для показа ошибки."""
    value = value.strip()
    if not min_length <= len(value) <= max_length:
        raise field_error(400, field, f"{what}: от {min_length} до {max_length} символов")
    return value


@router.post("/surveys", status_code=201)
def create_survey(
    title: str = Form(""),
    description: str = Form(""),
    category: str = Form(""),
    cover: UploadFile | None = File(None),
    result_title: list[str] = Form([]),
    result_description: list[str] = Form([]),
    result_image: list[UploadFile] = File([]),
    question_text: list[str] = Form([]),
    option_text: list[str] = Form([]),
    option_result: list[int] = Form([]),
    user=Depends(require_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """Создаёт опрос из формы create-survey.html.

    Форма отправляется как multipart/form-data, потому что в ней есть файлы.
    Поля с одинаковым именем (result_title, question_text, ...) приходят списками
    в том порядке, в котором стоят в форме. option_text и option_result идут подряд:
    4 ответа первого вопроса, потом 4 ответа второго и так далее.
    option_result — номер результата (1–4), к которому ведёт ответ.
    """
    expected_options = QUESTIONS_PER_SURVEY * OPTIONS_PER_QUESTION
    if (len(result_title) != RESULTS_PER_SURVEY or len(result_description) != RESULTS_PER_SURVEY
            or len(result_image) != RESULTS_PER_SURVEY or len(question_text) != QUESTIONS_PER_SURVEY
            or len(option_text) != expected_options or len(option_result) != expected_options):
        raise HTTPException(
            status_code=400,
            detail=f"Нужно {RESULTS_PER_SURVEY} результата, {QUESTIONS_PER_SURVEY} вопросов "
                   f"и по {OPTIONS_PER_QUESTION} ответа в каждом",
        )

    # 1. Проверяем все тексты.
    title = check_length(title, "survey-title", 3, 100, "Название")
    description = check_length(description, "survey-description", 10, 300, "Описание")
    if category not in CATEGORIES:
        raise field_error(400, "survey-category", "Выберите категорию")

    results = []
    for number in range(1, RESULTS_PER_SURVEY + 1):
        results.append((
            check_length(result_title[number - 1], f"result-{number}-title", 2, 60, "Название результата"),
            check_length(result_description[number - 1], f"result-{number}-description", 10, 300,
                         "Описание результата"),
        ))

    questions = []
    for q in range(1, QUESTIONS_PER_SURVEY + 1):
        text = check_length(question_text[q - 1], f"question-{q}-text", 3, 200, "Вопрос")
        options = []
        for o in range(1, OPTIONS_PER_QUESTION + 1):
            index = (q - 1) * OPTIONS_PER_QUESTION + (o - 1)
            option = check_length(option_text[index], f"question-{q}-option-{o}-text", 1, 100, "Ответ")
            result_number = option_result[index]
            if not 1 <= result_number <= RESULTS_PER_SURVEY:
                raise field_error(400, f"question-{q}-option-{o}-result", "Выберите результат")
            options.append((option, result_number))
        questions.append((text, options))

    # Каждый результат должен быть достижим хотя бы через один ответ.
    used_results = {number for _, options in questions for _, number in options}
    for number in range(1, RESULTS_PER_SURVEY + 1):
        if number not in used_results:
            raise HTTPException(
                status_code=400,
                detail=f"Результат {number} не выбран ни в одном ответе — его невозможно получить",
            )

    # 2. Проверяем картинки (пока только читаем, ничего не сохраняя).
    cover_image = read_image(cover, "survey-cover")
    result_images = [read_image(upload, f"result-{number}-image")
                     for number, upload in enumerate(result_image, start=1)]

    # 3. Сохраняем картинки и записываем опрос одной транзакцией.
    saved_paths = []
    try:
        cover_path = save_image(*cover_image)
        saved_paths.append(cover_path)
        result_paths = []
        for image in result_images:
            result_paths.append(save_image(*image))
            saved_paths.append(result_paths[-1])

        with db:
            cursor = db.execute(
                """
                INSERT INTO surveys (title, description, category, cover_path, author_id)
                VALUES (?, ?, ?, ?, ?)
                """,
                (title, description, category, cover_path, user["id"]),
            )
            survey_id = cursor.lastrowid

            result_ids = []
            for position, ((result_name, result_text), image_path) in enumerate(
                    zip(results, result_paths), start=1):
                cursor = db.execute(
                    """
                    INSERT INTO results (survey_id, position, title, description, image_path)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (survey_id, position, result_name, result_text, image_path),
                )
                result_ids.append(cursor.lastrowid)

            for position, (text, options) in enumerate(questions, start=1):
                cursor = db.execute(
                    "INSERT INTO questions (survey_id, position, text) VALUES (?, ?, ?)",
                    (survey_id, position, text),
                )
                question_id = cursor.lastrowid
                for option_position, (option, result_number) in enumerate(options, start=1):
                    db.execute(
                        "INSERT INTO options (question_id, position, text, result_id) VALUES (?, ?, ?, ?)",
                        (question_id, option_position, option, result_ids[result_number - 1]),
                    )
    except Exception:
        delete_images(saved_paths)
        raise

    return {"id": survey_id}


@router.delete("/surveys/{survey_id}")
def delete_survey(survey_id: int, user=Depends(require_user), db=Depends(get_db)):
    """Автор может удалить опрос, пока нет чужих прохождений."""
    with db:
        db.execute("BEGIN IMMEDIATE")
        survey = db.execute("SELECT author_id, cover_path FROM surveys WHERE id = ?",
                            (survey_id,)).fetchone()
        if survey is None:
            raise HTTPException(404, "Опрос не найден")
        if survey["author_id"] != user["id"]:
            raise HTTPException(403, "Можно удалять только свои опросы")
        other = db.execute(
            "SELECT 1 FROM attempts WHERE survey_id = ? AND user_id != ? LIMIT 1",
            (survey_id, user["id"]),
        ).fetchone()
        if other:
            raise HTTPException(409, "Опрос уже прошли другие люди. Удаление недоступно.")

        params = (survey_id,)
        images = [survey["cover_path"]]
        images.extend(row[0] for row in db.execute(
            "SELECT image_path FROM results WHERE survey_id = ?", params))
        # Сначала удаляю зависимые записи, сохраняя проверку внешних ключей.
        db.execute("DELETE FROM ratings WHERE attempt_id IN "
                   "(SELECT id FROM attempts WHERE survey_id = ?)", params)
        db.execute("DELETE FROM attempts WHERE survey_id = ?", params)
        db.execute("DELETE FROM options WHERE question_id IN "
                   "(SELECT id FROM questions WHERE survey_id = ?)", params)
        db.execute("DELETE FROM questions WHERE survey_id = ?", params)
        db.execute("DELETE FROM results WHERE survey_id = ?", params)
        db.execute("DELETE FROM surveys WHERE id = ?", params)

    # Удаляю только файлы, созданные save_image, после фиксации транзакции.
    for path in images:
        if re.fullmatch(r"uploads/[a-f0-9]{32}\.(jpg|png|webp)", path):
            try:
                delete_images([path])
            except OSError:
                logging.exception("Не удалось удалить файл %s", path)
    return {"deleted": survey_id}


def choose_result(option_ids, option_to_result):
    # Каждый выбранный вариант добавляет голос связанному с ним результату.
    votes = {}
    for option in option_ids:
        result = option_to_result[option]
        votes[result] = votes.get(result, 0) + 1

    if not votes:
        return None

    # Сначала ищу максимальное число голосов, затем меньший номер из лидеров.
    maximum = max(votes.values())
    leaders = [result for result in votes if votes[result] == maximum]
    return min(leaders)
