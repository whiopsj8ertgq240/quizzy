"""Проверка логина и пароля, хеширование паролей.

Пароль никогда не хранится в базе: сохраняется только его хеш bcrypt.
bcrypt сам добавляет к паролю случайную «соль», поэтому у одинаковых паролей
получаются разные хеши.
"""

import re

import bcrypt

LOGIN_PATTERN = re.compile(r"[A-Za-z0-9_]{3,20}")
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_BYTES = 72  # bcrypt учитывает только первые 72 байта пароля


def validate_login(login):
    """Возвращает текст ошибки или None, если логин подходит."""
    if not LOGIN_PATTERN.fullmatch(login):
        return "Логин: от 3 до 20 символов — латинские буквы, цифры и _"
    return None


def validate_password(password):
    """Возвращает текст ошибки или None, если пароль подходит."""
    if len(password) < PASSWORD_MIN_LENGTH:
        return f"Пароль должен быть не короче {PASSWORD_MIN_LENGTH} символов"
    if len(password.encode("utf-8")) > PASSWORD_MAX_BYTES:
        return "Пароль слишком длинный"
    if not any(char.isalpha() for char in password):
        return "Пароль должен содержать хотя бы одну букву"
    if not any(char.isdigit() for char in password):
        return "Пароль должен содержать хотя бы одну цифру"
    if not any(not char.isalnum() and not char.isspace() for char in password):
        return "Пароль должен содержать хотя бы один знак, например ! или -"
    return None


def hash_password(password):
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("ascii")


def verify_password(password, password_hash):
    password_bytes = password.encode("utf-8")
    if len(password_bytes) > PASSWORD_MAX_BYTES:
        return False
    return bcrypt.checkpw(password_bytes, password_hash.encode("ascii"))
