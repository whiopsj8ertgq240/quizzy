-- Структура базы Quizzy.
-- В SQLite нет отдельного типа для дат, поэтому даты хранятся как TEXT
-- в формате 'ГГГГ-ММ-ДД ЧЧ:ММ:СС' — такие строки правильно сравниваются и сортируются.

-- Пользователи сайта. COLLATE NOCASE: логины Ivan и ivan считаются одинаковыми.
CREATE TABLE users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    login         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT    NOT NULL,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Сессии: случайный токен лежит в cookie браузера, по нему сервер находит пользователя.
CREATE TABLE sessions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    token      TEXT    NOT NULL UNIQUE,
    user_id    INTEGER NOT NULL REFERENCES users (id),
    created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    expires_at TEXT    NOT NULL
);

-- Опросы. author_id пустой у встроенных опросов и заполнен у созданных пользователями.
-- Популярность не хранится: сервер считает её как число разных участников без автора.
CREATE TABLE surveys (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT    NOT NULL,
    description TEXT    NOT NULL,
    category    TEXT    NOT NULL CHECK (category IN ('character', 'mood', 'fantasy')),
    cover_path  TEXT    NOT NULL,
    author_id   INTEGER REFERENCES users (id),
    created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Возможные результаты опроса: ровно 4 на опрос.
CREATE TABLE results (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    survey_id   INTEGER NOT NULL REFERENCES surveys (id),
    position    INTEGER NOT NULL CHECK (position BETWEEN 1 AND 4),
    title       TEXT    NOT NULL,
    description TEXT    NOT NULL,
    image_path  TEXT    NOT NULL,
    UNIQUE (survey_id, position)
);

-- Вопросы опроса: ровно 9 на опрос.
CREATE TABLE questions (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    survey_id INTEGER NOT NULL REFERENCES surveys (id),
    position  INTEGER NOT NULL CHECK (position BETWEEN 1 AND 9),
    text      TEXT    NOT NULL,
    UNIQUE (survey_id, position)
);

-- Варианты ответа: ровно 4 на вопрос. Каждый вариант добавляет +1 одному результату.
CREATE TABLE options (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER NOT NULL REFERENCES questions (id),
    position    INTEGER NOT NULL CHECK (position BETWEEN 1 AND 4),
    text        TEXT    NOT NULL,
    result_id   INTEGER NOT NULL REFERENCES results (id),
    UNIQUE (question_id, position)
);

-- Прохождения опросов: кто, какой опрос, какой результат получил и когда.
CREATE TABLE attempts (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id   INTEGER NOT NULL REFERENCES users (id),
    survey_id INTEGER NOT NULL REFERENCES surveys (id),
    result_id INTEGER NOT NULL REFERENCES results (id),
    passed_at TEXT    NOT NULL DEFAULT (datetime('now', '+3 hours'))  -- МСК
);

-- Оценки: не больше одной на прохождение (UNIQUE).
CREATE TABLE ratings (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    attempt_id INTEGER NOT NULL UNIQUE REFERENCES attempts (id),
    score      INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
    created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
