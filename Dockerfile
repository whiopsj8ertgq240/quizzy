# Образ сервера Quizzy.
# Сборка:  docker build -t quizzy .
# Запуск:  docker run -p 8000:8000 -v quizzy-data:/data --env-file .env quizzy
FROM python:3.13-slim

# Вывод Python сразу попадает в лог, .pyc-файлы не создаются.
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    QUIZZY_DATA_DIR=/data \
    COOKIE_SECURE=1

WORKDIR /app

# Сначала только зависимости: если код меняется, а requirements.txt нет,
# Docker не переустанавливает библиотеки заново.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

# seed.py создаёт базу в /data, только если её там ещё нет, затем запускается сервер.
CMD ["sh", "-c", "python seed.py && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
