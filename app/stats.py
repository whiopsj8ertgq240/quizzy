"""Сводка по всему сайту за период и общие функции для работы с периодом."""

import sqlite3
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from app.db import get_db


router = APIRouter(prefix="/api")

MSK = timezone(timedelta(hours=3))
DEFAULT_PERIOD_DAYS = 7
MAX_PERIOD_DAYS = 366


def parse_period(date_from, date_to):
    """Период из строк 'ГГГГ-ММ-ДД'. По умолчанию — последние 7 дней, включая сегодня."""
    try:
        end = date.fromisoformat(date_to) if date_to else datetime.now(MSK).date()
        start = date.fromisoformat(date_from) if date_from else end - timedelta(days=DEFAULT_PERIOD_DAYS - 1)
    except ValueError:
        raise HTTPException(status_code=400, detail="Даты периода указаны неверно")

    if start > end:
        raise HTTPException(status_code=400, detail="Начало периода позже его конца")
    if (end - start).days + 1 > MAX_PERIOD_DAYS:
        raise HTTPException(status_code=400, detail=f"Период не может быть длиннее {MAX_PERIOD_DAYS} дней")
    return start, end


def period_bounds(start, end):
    """Границы для SQL: от начала первого дня (включительно) до начала дня после последнего (не включительно)."""
    return f"{start.isoformat()} 00:00:00", f"{(end + timedelta(days=1)).isoformat()} 00:00:00"


def attempts_by_day(rows, start, end):
    """Число прохождений за каждый день периода, включая дни без прохождений."""
    counts = {row["day"]: row["count"] for row in rows}
    days = []
    current = start
    while current <= end:
        days.append({"date": current.isoformat(), "count": counts.get(current.isoformat(), 0)})
        current += timedelta(days=1)
    return days


@router.get("/stats")
def site_stats(
    date_from: str | None = Query(default=None, alias="from"),
    date_to: str | None = Query(default=None, alias="to"),
    k: int = Query(5, ge=1),
    db: sqlite3.Connection = Depends(get_db),
):
    start, end = parse_period(date_from, date_to)
    period_start, period_end = period_bounds(start, end)

    bounds = (period_start, period_end)
    day_rows = db.execute(
        """SELECT date(passed_at) AS day, COUNT(*) AS count
           FROM attempts WHERE passed_at >= ? AND passed_at < ?
           GROUP BY day""", bounds,
    ).fetchall()
    days = attempts_by_day(day_rows, start, end)

    # В сводке считаются завершённые прохождения, включая повторные.
    leaders = db.execute(
        """SELECT surveys.id, surveys.title, COUNT(*) AS attempts
           FROM attempts JOIN surveys ON surveys.id = attempts.survey_id
           WHERE passed_at >= ? AND passed_at < ?
           GROUP BY surveys.id ORDER BY attempts DESC, surveys.id LIMIT ?""",
        (*bounds, k),
    ).fetchall()
    top_survey = dict(leaders[0]) if leaders else None
    ranking = [{"surveyId": row["id"], "count": row["attempts"]} for row in leaders]

    average_rating = db.execute(
        """
        SELECT AVG(ratings.score)
        FROM ratings
        JOIN attempts ON attempts.id = ratings.attempt_id
        WHERE attempts.passed_at >= ? AND attempts.passed_at < ?
        """,
        (period_start, period_end),
    ).fetchone()[0]

    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "attempts": sum(row["count"] for row in days),
        "surveys": db.execute("SELECT COUNT(*) FROM surveys").fetchone()[0],
        "users": db.execute("SELECT COUNT(*) FROM users").fetchone()[0],
        "average_rating": round(average_rating, 1) if average_rating is not None else None,
        "top_survey": top_survey,
        "top_surveys": ranking,
        "days": days,
    }
