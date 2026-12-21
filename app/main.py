"""Сервер Quizzy.

Запуск из корня проекта:  uvicorn app.main:app --reload
"""

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app import auth, feedback, profile, stats, surveys
from app.db import DB_PATH, STATIC_DIR, UPLOADS_DIR

if not DB_PATH.exists():
    raise SystemExit(f"База {DB_PATH} не найдена. Сначала выполните: python seed.py")

UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

class NoCacheMiddleware:
    """Добавляет к каждому ответу заголовок Cache-Control: no-cache.

    Он просит браузер перед каждым использованием файла сайта спрашивать сервер,
    не изменился ли файл. Без этого браузер может часами брать старые .js и .css
    из своего кэша после обновления файлов. Если файл не менялся, сервер
    отвечает коротким 304 Not Modified, и браузер берёт его из кэша.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_header(message):
            if message["type"] == "http.response.start":
                headers = [(name, value) for name, value in message.get("headers", [])
                           if name.lower() != b"cache-control"]
                headers.append((b"cache-control", b"no-cache"))
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, send_with_header)


app = FastAPI(title="Quizzy")
app.add_middleware(NoCacheMiddleware)
app.include_router(auth.router)
app.include_router(surveys.router)
app.include_router(profile.router)
app.include_router(stats.router)
app.include_router(feedback.router)

# Статические файлы подключаются последними: сначала FastAPI проверяет адреса /api/...,
# и только если ни один не подошёл, ищет файл в папке.
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")
app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
