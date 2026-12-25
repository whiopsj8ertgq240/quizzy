"""Личный кабинет: мои прохождения, мои опросы, оценки и личная сводка.

Все обработчики требуют входа (require_user) и отдают только данные
вошедшего пользователя: user_id берётся из сессии, а не из запроса.
"""

import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.auth import require_user
from app.db import get_db
from app.stats import attempts_by_day, parse_period, period_bounds

router = APIRouter(prefix="/api")


class RatingIn(BaseModel):
    score: int = 0


@router.get("/me/attempts")
def my_attempts(user=Depends(require_user), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        """
        SELECT attempts.id, attempts.passed_at,
               surveys.id AS survey_id, surveys.title AS survey_title, surveys.cover_path,
               results.title AS result_title,
               ratings.score AS rating
        FROM attempts
        JOIN surveys ON surveys.id = attempts.survey_id
        JOIN results ON results.id = attempts.result_id
        LEFT JOIN ratings ON ratings.attempt_id = attempts.id
        WHERE attempts.user_id = ?
        ORDER BY attempts.passed_at DESC, attempts.id DESC
        """,
        (user["id"],),
    ).fetchall()
    return [dict(row) for row in rows]


@router.get("/me/surveys")
def my_surveys(user=Depends(require_user), db: sqlite3.Connection = Depends(get_db)):
    rows = db.execute(
        """
        SELECT surveys.id, surveys.title, surveys.cover_path, surveys.created_at,
               COUNT(attempts.id) AS attempts,
               COUNT(DISTINCT CASE WHEN attempts.user_id != surveys.author_id
                                   THEN attempts.user_id END) AS participants
        FROM surveys
        LEFT JOIN attempts ON attempts.survey_id = surveys.id
        WHERE surveys.author_id = ?
        GROUP BY surveys.id
        ORDER BY surveys.created_at DESC
        """,
        (user["id"],),
    ).fetchall()
    return [dict(row) for row in rows]


@router.post("/attempts/{attempt_id}/rating", status_code=201)
def rate_attempt(
    attempt_id: int,
    data: RatingIn,
    user=Depends(require_user),
    db: sqlite3.Connection = Depends(get_db),
):
    if not 1 <= data.score <= 5:
        raise HTTPException(status_code=400, detail="Оценка должна быть от 1 до 5")

    db.execute("BEGIN IMMEDIATE")
    attempt = db.execute("SELECT user_id FROM attempts WHERE id = ?", (attempt_id,)).fetchone()
    if attempt is None:
        raise HTTPException(status_code=404, detail="Прохождение не найдено")
    if attempt["user_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Можно оценивать только свои прохождения")
    previous = db.execute("SELECT score FROM ratings WHERE attempt_id = ?", (attempt_id,)).fetchone()
    if previous:
        raise HTTPException(409, detail={"message": "Это прохождение уже оценено",
                                         "score": previous["score"]})

    with db:
        db.execute("INSERT INTO ratings (attempt_id, score) VALUES (?, ?)", (attempt_id, data.score))
    return {"attempt_id": attempt_id, "score": data.score}


@router.get("/me/stats")
def my_stats(
    date_from: str | None = Query(default=None, alias="from"),
    date_to: str | None = Query(default=None, alias="to"),
    user=Depends(require_user),
    db: sqlite3.Connection = Depends(get_db),
):
    start, end = parse_period(date_from, date_to)
    period_start, period_end = period_bounds(start, end)

    attempts = db.execute(
        "SELECT COUNT(*) FROM attempts WHERE user_id = ? AND passed_at >= ? AND passed_at < ?",
        (user["id"], period_start, period_end),
    ).fetchone()[0]

    my_surveys_count = db.execute(
        "SELECT COUNT(*) FROM surveys WHERE author_id = ?",
        (user["id"],),
    ).fetchone()[0]

    # Сколько раз за период другие люди (и сам автор) прошли опросы этого пользователя.
    my_surveys_attempts = db.execute(
        """
        SELECT COUNT(*)
        FROM attempts
        JOIN surveys ON surveys.id = attempts.survey_id
        WHERE surveys.author_id = ? AND attempts.passed_at >= ? AND attempts.passed_at < ?
        """,
        (user["id"], period_start, period_end),
    ).fetchone()[0]

    day_rows = db.execute(
        """
        SELECT date(passed_at) AS day, COUNT(*) AS count
        FROM attempts
        WHERE user_id = ? AND passed_at >= ? AND passed_at < ?
        GROUP BY day
        """,
        (user["id"], period_start, period_end),
    ).fetchall()

    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "attempts": attempts,
        "my_surveys": my_surveys_count,
        "my_surveys_attempts": my_surveys_attempts,
        "days": attempts_by_day(day_rows, start, end),
    }
