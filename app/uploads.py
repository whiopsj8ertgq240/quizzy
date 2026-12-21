"""Приём картинок, которые загружают пользователи.

Формат определяется по первым байтам файла (сигнатуре), а не по имени
или типу, который прислал браузер: переименованный в cat.jpg файл
другого формата не пройдёт. Сохраняется файл под случайным именем,
чтобы пользователь не мог подобрать имя и перезаписать чужую картинку.
"""

import secrets

from app.auth import field_error
from app.db import UPLOADS_DIR

MAX_IMAGE_BYTES = 2 * 1024 * 1024  # 2 МБ


def detect_image_type(data):
    """Расширение по сигнатуре файла или None, если это не JPG, PNG или WebP."""
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def read_image(upload, field):
    """Читает загруженный файл и проверяет его. Возвращает (байты, расширение).

    field — id поля формы, рядом с которым страница покажет ошибку.
    """
    if upload is None or not upload.filename:
        raise field_error(400, field, "Выберите картинку")

    data = upload.file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise field_error(400, field, "Картинка должна быть не больше 2 МБ")

    extension = detect_image_type(data)
    if extension is None:
        raise field_error(400, field, "Нужна картинка в формате JPG, PNG или WebP")
    return data, extension


def save_image(data, extension):
    """Сохраняет картинку в папку uploads и возвращает путь для тега img."""
    filename = f"{secrets.token_hex(16)}.{extension}"
    (UPLOADS_DIR / filename).write_bytes(data)
    return f"uploads/{filename}"


def delete_images(paths):
    """Удаляет сохранённые картинки, если опрос в итоге не записался в базу."""
    for path in paths:
        (UPLOADS_DIR / path.removeprefix("uploads/")).unlink(missing_ok=True)
