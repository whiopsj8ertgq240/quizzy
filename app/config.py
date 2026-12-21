"""Настройки приложения из переменных окружения.

Секреты (пароль почты) нельзя хранить в коде. Их кладут в файл .env в корне
проекта (он не попадает в репозиторий, образец — .env.example) или задают
переменными окружения. load_dotenv читает .env и не перезаписывает
переменные, которые уже заданы в системе.
"""

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

# Папка с данными, которые меняются во время работы сайта: база и загруженные картинки.
# Локально это папка проекта. На хостинге — постоянное хранилище (/data), которое
# не стирается при перезапуске и обновлении приложения.
DATA_DIR = Path(os.getenv("QUIZZY_DATA_DIR", BASE_DIR))

# Файл базы данных и папка с загруженными картинками.
DB_PATH = Path(os.getenv("QUIZZY_DB", DATA_DIR / "quizzy.db"))
UPLOADS_DIR = DATA_DIR / "uploads"

# COOKIE_SECURE=1 — cookie входа передаётся только по HTTPS. Включается на хостинге;
# локально сайт работает по http, поэтому по умолчанию выключено.
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "0") == "1"

# Почта для формы обратной связи.
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "465"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
FEEDBACK_EMAIL = os.getenv("FEEDBACK_EMAIL", "")
