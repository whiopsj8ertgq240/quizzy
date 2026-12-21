"""Регистрация, вход, выход и определение текущего пользователя.

Как работает вход:
1. При входе сервер создаёт случайный токен, сохраняет его в таблицу sessions
   и отправляет браузеру в cookie quizzy_session.
2. Браузер сам прикладывает эту cookie к каждому следующему запросу.
3. По токену из cookie сервер находит сессию, а по ней — пользователя.
Cookie помечена httponly: JavaScript на странице её не видит и не может украсть.
"""

import secrets
import sqlite3
from datetime import datetime, timedelta

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel

from app.config import COOKIE_SECURE
from app.db import get_db
from app.security import hash_password, validate_login, validate_password, verify_password

SESSION_COOKIE = "quizzy_session"
SESSION_LIFETIME = timedelta(days=7)
DATETIME_FORMAT = "%Y-%m-%d %H:%M:%S"

router = APIRouter(prefix="/api")


class Credentials(BaseModel):
    login: str = ""
    password: str = ""


def now_text():
    return datetime.now().strftime(DATETIME_FORMAT)


def field_error(status_code, field, message):
    """Ошибка, которую страница покажет рядом с конкретным полем формы."""
    return HTTPException(status_code=status_code, detail={"field": field, "message": message})


def start_session(db, response, user_id):
    token = secrets.token_urlsafe(32)
    expires_at = (datetime.now() + SESSION_LIFETIME).strftime(DATETIME_FORMAT)
    with db:
        db.execute("DELETE FROM sessions WHERE expires_at < ?", (now_text(),))
        db.execute(
            "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
            (token, user_id, expires_at),
        )
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
    )


def get_current_user(
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
    db: sqlite3.Connection = Depends(get_db),
):
    """Зависимость: пользователь по cookie или None, если вход не выполнен."""
    if not session_token:
        return None
    return db.execute(
        """
        SELECT users.id, users.login
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.token = ? AND sessions.expires_at > ?
        """,
        (session_token, now_text()),
    ).fetchone()


def require_user(user=Depends(get_current_user)):
    """Зависимость для обработчиков, доступных только после входа."""
    if user is None:
        raise HTTPException(status_code=401, detail="Нужно войти в аккаунт")
    return user


@router.post("/register", status_code=201)
def register(data: Credentials, response: Response, db: sqlite3.Connection = Depends(get_db)):
    login = data.login.strip()

    error = validate_login(login)
    if error:
        raise field_error(400, "login", error)
    error = validate_password(data.password)
    if error:
        raise field_error(400, "password", error)

    if db.execute("SELECT 1 FROM users WHERE login = ?", (login,)).fetchone():
        raise field_error(409, "login", "Этот логин уже занят")

    with db:
        cursor = db.execute(
            "INSERT INTO users (login, password_hash) VALUES (?, ?)",
            (login, hash_password(data.password)),
        )
    user_id = cursor.lastrowid

    start_session(db, response, user_id)
    return {"id": user_id, "login": login}


@router.post("/login")
def login_user(data: Credentials, response: Response, db: sqlite3.Connection = Depends(get_db)):
    user = db.execute(
        "SELECT id, login, password_hash FROM users WHERE login = ?",
        (data.login.strip(),),
    ).fetchone()

    # Одинаковое сообщение для «нет такого логина» и «неверный пароль»,
    # чтобы по ответу нельзя было узнать, какие логины существуют.
    if user is None or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")

    start_session(db, response, user["id"])
    return {"id": user["id"], "login": user["login"]}


@router.post("/logout")
def logout(
    response: Response,
    session_token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
    db: sqlite3.Connection = Depends(get_db),
):
    if session_token:
        with db:
            db.execute("DELETE FROM sessions WHERE token = ?", (session_token,))
    response.delete_cookie(SESSION_COOKIE, httponly=True, samesite="lax", secure=COOKIE_SECURE)
    return {"ok": True}


@router.get("/me")
def current_user(user=Depends(get_current_user)):
    """Кто сейчас вошёл. Для гостя возвращает user: null."""
    return {"user": dict(user) if user else None}
