"""Форма обратной связи: сообщение уходит письмом на почту владельца сайта.

Письмо отправляется через SMTP-сервер Gmail по защищённому соединению (SSL).
Логин и пароль приложения Gmail берутся из настроек (.env), а не из кода.
В базе сообщения не хранятся.
"""

import re
import smtplib
from email.message import EmailMessage

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app import config
from app.auth import field_error

router = APIRouter(prefix="/api")

EMAIL_PATTERN = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")
NAME_MAX_LENGTH = 100
MESSAGE_MAX_LENGTH = 3000


class FeedbackIn(BaseModel):
    name: str = ""
    email: str = ""
    message: str = ""


def build_letter(name, email, message):
    letter = EmailMessage()
    letter["Subject"] = f"Quizzy: сообщение от {name}"
    letter["From"] = config.SMTP_USER
    letter["To"] = config.FEEDBACK_EMAIL
    letter["Reply-To"] = email  # «Ответить» в почте сразу пишет посетителю
    letter.set_content(f"Имя: {name}\nEmail: {email}\n\n{message}")
    return letter


@router.post("/feedback")
def send_feedback(data: FeedbackIn):
    # Переносы строк в имени убираем: имя попадает в заголовок письма.
    name = " ".join(data.name.split())
    email = data.email.strip()
    message = data.message.strip()

    if not 2 <= len(name) <= NAME_MAX_LENGTH:
        raise field_error(400, "name", f"Введите имя (от 2 до {NAME_MAX_LENGTH} символов)")
    if not EMAIL_PATTERN.fullmatch(email):
        raise field_error(400, "email", "Введите корректный email, например example@mail.ru")
    if not 10 <= len(message) <= MESSAGE_MAX_LENGTH:
        raise field_error(400, "message", f"Сообщение: от 10 до {MESSAGE_MAX_LENGTH} символов")

    if not (config.SMTP_USER and config.SMTP_PASSWORD and config.FEEDBACK_EMAIL):
        raise HTTPException(status_code=503, detail="Отправка писем не настроена на сервере")

    try:
        with smtplib.SMTP_SSL(config.SMTP_HOST, config.SMTP_PORT, timeout=15) as smtp:
            smtp.login(config.SMTP_USER, config.SMTP_PASSWORD)
            smtp.send_message(build_letter(name, email, message))
    except (smtplib.SMTPException, OSError) as error:
        print("Ошибка отправки письма:", error)
        raise HTTPException(status_code=502, detail="Не удалось отправить сообщение. Попробуйте позже.")

    return {"ok": True}
