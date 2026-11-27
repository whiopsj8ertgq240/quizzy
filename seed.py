"""Создаёт базу и наполняет её опросами из seed_data.py и тестовым пользователем.

Прохождений, оценок и других пользователей не создаётся: вся статистика
на сайте собирается только из настоящих действий пользователей.

Запуск из корня проекта:
    python seed.py           — создать базу, если её ещё нет
    python seed.py --reset   — удалить существующую базу и создать заново
                               (все пользователи, прохождения и оценки пропадут)
"""

import random
import sys

from app.db import DB_PATH, SCHEMA_PATH, STATIC_DIR, connect
from app.security import hash_password
from seed_data import SURVEYS

RESULTS_PER_SURVEY = 4
QUESTIONS_PER_SURVEY = 9
ANSWERS_PER_QUESTION = 4

# Тестовая учётная запись для проверки сайта.
DEMO_LOGIN = "demo"
DEMO_PASSWORD = "Demo-2026!"


def result_image_path(slug, position):
    return f"images/results/{slug}-{position}.jpg"


def check_seed_data():
    """Проверяет, что у каждого опроса 4 результата, 9 вопросов и по 4 ответа."""
    for survey in SURVEYS:
        title = survey["title"]
        if len(survey["results"]) != RESULTS_PER_SURVEY:
            raise ValueError(f"«{title}»: должно быть {RESULTS_PER_SURVEY} результата")
        if len(survey["questions"]) != QUESTIONS_PER_SURVEY:
            raise ValueError(f"«{title}»: должно быть {QUESTIONS_PER_SURVEY} вопросов")
        for text, answers in survey["questions"]:
            if len(answers) != ANSWERS_PER_QUESTION:
                raise ValueError(f"«{title}», вопрос «{text}»: должно быть {ANSWERS_PER_QUESTION} ответа")


def insert_survey(conn, survey, rng):
    cursor = conn.execute(
        """
        INSERT INTO surveys (title, description, category, cover_path, created_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (survey["title"], survey["description"], survey["category"],
         survey["cover"], survey["created_at"]),
    )
    survey_id = cursor.lastrowid

    result_ids = []
    for position, (title, description) in enumerate(survey["results"], start=1):
        cursor = conn.execute(
            """
            INSERT INTO results (survey_id, position, title, description, image_path)
            VALUES (?, ?, ?, ?, ?)
            """,
            (survey_id, position, title, description, result_image_path(survey["slug"], position)),
        )
        result_ids.append(cursor.lastrowid)

    for question_position, (text, answers) in enumerate(survey["questions"], start=1):
        cursor = conn.execute(
            "INSERT INTO questions (survey_id, position, text) VALUES (?, ?, ?)",
            (survey_id, question_position, text),
        )
        question_id = cursor.lastrowid

        # i-й ответ ведёт к i-му результату. Перемешиваем порядок показа,
        # чтобы первый вариант не всегда давал первый результат.
        answer_result_pairs = list(zip(answers, result_ids))
        rng.shuffle(answer_result_pairs)
        for option_position, (answer, result_id) in enumerate(answer_result_pairs, start=1):
            conn.execute(
                "INSERT INTO options (question_id, position, text, result_id) VALUES (?, ?, ?, ?)",
                (question_id, option_position, answer, result_id),
            )


def report_missing_images():
    """Выводит список картинок, которых пока нет в папке static."""
    paths = []
    for survey in SURVEYS:
        paths.append(survey["cover"])
        for position in range(1, RESULTS_PER_SURVEY + 1):
            paths.append(result_image_path(survey["slug"], position))

    missing = [path for path in paths if not (STATIC_DIR / path).exists()]
    if missing:
        print(f"Не хватает картинок ({len(missing)}), положите их в папку static:")
        for path in missing:
            print("  ", path)


def main():
    reset = "--reset" in sys.argv[1:]

    # Без --reset существующая база не трогается: в ней настоящие данные пользователей.
    if DB_PATH.exists() and not reset:
        print(f"База {DB_PATH} уже есть, ничего не изменено.")
        print("Чтобы удалить её и создать заново, выполните: python seed.py --reset")
        return

    check_seed_data()

    if DB_PATH.exists():
        DB_PATH.unlink()

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = connect()
    conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))

    # Фиксированное зерно: при каждом запуске порядок ответов получается одинаковым.
    rng = random.Random(25)
    with conn:  # всё наполнение — одна транзакция
        for survey in SURVEYS:
            insert_survey(conn, survey, rng)
        conn.execute(
            "INSERT INTO users (login, password_hash) VALUES (?, ?)",
            (DEMO_LOGIN, hash_password(DEMO_PASSWORD)),
        )
    conn.close()

    print(f"База создана: {DB_PATH}")
    print(f"Опросов: {len(SURVEYS)}")
    print(f"Тестовый вход: {DEMO_LOGIN} / {DEMO_PASSWORD}")
    report_missing_images()


if __name__ == "__main__":
    main()
