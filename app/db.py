"""Пути проекта и подключение к базе SQLite."""

import sqlite3

from app.config import BASE_DIR, DB_PATH, UPLOADS_DIR  # нужны здесь и в seed.py, main.py, uploads.py

STATIC_DIR = BASE_DIR / "static"
SCHEMA_PATH = BASE_DIR / "app" / "schema.sql"


def connect():
    """Открывает соединение с базой.

    row_factory = sqlite3.Row позволяет обращаться к столбцам по имени: row["title"].
    PRAGMA foreign_keys = ON включает проверку связей между таблицами
    (в SQLite она по умолчанию выключена).
    check_same_thread=False нужен, потому что FastAPI может открыть соединение
    в одном потоке, а выполнить запрос в другом. Соединение при этом всё равно
    используется только одним запросом.
    """
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def get_db():
    """Зависимость FastAPI: даёт обработчику соединение и закрывает его после ответа."""
    conn = connect()
    try:
        yield conn
    finally:
        conn.close()
