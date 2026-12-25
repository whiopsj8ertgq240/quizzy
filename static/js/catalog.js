'use strict';

/**
 * Карточки опросов на главной (index.html) и в каталоге (surveys.html).
 * Опросы приходят с сервера (/api/surveys), фильтр, поиск и сортировка
 * работают в браузере, без повторных запросов.
 */

const HOME_SURVEYS_COUNT = 5;

/**
 * Карточка опроса. headingTag — уровень заголовка: на главной карточки
 * лежат внутри раздела с h2, поэтому там h3, а в каталоге — h2.
 */
function createSurveyCard(survey, headingTag) {
  const card = document.createElement('article');
  card.className = 'survey-card';
  card.dataset.category = survey.category;
  card.dataset.popularity = survey.popularity;
  card.dataset.date = survey.created_at;

  const image = document.createElement('img');
  image.src = survey.cover_path;
  image.alt = `${survey.title} — иллюстрация к опросу`;

  const body = document.createElement('div');
  body.className = 'survey-card-body';

  const heading = document.createElement(headingTag);
  heading.className = 'card-title';
  heading.textContent = survey.title;

  const description = document.createElement('p');
  description.textContent = survey.description;

  const link = document.createElement('a');
  link.className = 'small-button';
  link.href = `survey.html?id=${survey.id}`;
  link.textContent = 'Пройти опрос';

  const count = document.createElement('p');
  count.className = 'participant-count';
  count.textContent = `Участников без автора: ${survey.popularity}`;
  body.append(heading, description, count, link);
  card.append(image, body);
  return card;
}

/** Загружает опросы. При ошибке пишет сообщение в statusEl и возвращает null. */
async function loadSurveys(statusEl) {
  const result = await apiRequest('/api/surveys');
  if (!result.ok) {
    statusEl.textContent = `Не удалось загрузить опросы. ${getErrorMessage(result)}`;
    statusEl.classList.add('is-error');
    return null;
  }
  statusEl.hidden = true;
  return result.data;
}

// Главная: самые популярные опросы (сервер отдаёт их уже по убыванию популярности).
async function initHomeSurveys() {
  const grid = document.getElementById('popular-surveys');
  const statusEl = document.getElementById('popular-status');
  if (!grid || !statusEl) return;

  const surveys = await loadSurveys(statusEl);
  if (!surveys) return;

  surveys.slice(0, HOME_SURVEYS_COUNT).forEach((survey) => {
    grid.append(createSurveyCard(survey, 'h3'));
  });
}

// Каталог: фильтр, поиск и сортировка

function getCatalogElements() {
  return {
    category: document.getElementById('filter-category'),
    sort: document.getElementById('filter-sort'),
    search: document.getElementById('filter-search'),
    grid: document.querySelector('.catalog-grid'),
    counter: document.getElementById('catalog-counter'),
  };
}

// Данные карточки из её data-атрибутов и заголовка.
function readCardData(card) {
  return {
    category: card.dataset.category || '',
    popularity: Number(card.dataset.popularity) || 0,
    date: card.dataset.date || '',
    title: (card.querySelector('.card-title')?.textContent || '').trim(),
  };
}

// Подходит ли карточка под выбранную категорию и строку поиска.
function cardMatches(card, categoryValue, query) {
  const data = readCardData(card);

  const categoryOk = categoryValue === 'all' || data.category === categoryValue;
  const searchOk = query === '' || data.title.toLowerCase().includes(query);

  return categoryOk && searchOk;
}

// Сортировка массива карточек.
function sortCards(cards, mode) {
  const sorted = [...cards];

  if (mode === 'title') {
    sorted.sort((a, b) => readCardData(a).title.localeCompare(readCardData(b).title, 'ru'));
  } else if (mode === 'new') {
    // Даты в формате 'ГГГГ-ММ-ДД ЧЧ:ММ:СС' можно сравнивать как строки.
    sorted.sort((a, b) => readCardData(b).date.localeCompare(readCardData(a).date));
  } else {
    // popular — по умолчанию
    sorted.sort((a, b) => readCardData(b).popularity - readCardData(a).popularity);
  }

  return sorted;
}

/**
 * Пересобирает каталог: применяет фильтр, поиск, сортировку.
 * Скрывает несовпавшие карточки и переставляет их в нужном порядке.
 */
function applyCatalogFilters() {
  const { category, sort, search, grid, counter } = getCatalogElements();

  const categoryValue = category.value;
  const query = search.value.trim().toLowerCase();

  const sorted = sortCards([...grid.querySelectorAll('.survey-card')], sort.value);
  sorted.forEach((card) => grid.append(card));

  let visibleCount = 0;
  sorted.forEach((card) => {
    const match = cardMatches(card, categoryValue, query);
    card.hidden = !match;
    if (match) visibleCount += 1;
  });

  counter.textContent = visibleCount === 0 ? 'Ничего не найдено' : `Найдено опросов: ${visibleCount}`;
}

async function initCatalog() {
  const { category, sort, search, grid, counter } = getCatalogElements();
  const statusEl = document.getElementById('catalog-status');
  if (!category || !sort || !search || !grid || !counter || !statusEl) return;

  const surveys = await loadSurveys(statusEl);
  if (!surveys) return;

  surveys.forEach((survey) => grid.append(createSurveyCard(survey, 'h2')));

  [category, sort].forEach((el) => el.addEventListener('change', applyCatalogFilters));
  search.addEventListener('input', applyCatalogFilters);

  applyCatalogFilters(); // первый прогон, чтобы счётчик появился сразу
}

function initSurveyLists() {
  initHomeSurveys();
  initCatalog();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSurveyLists);
} else {
  initSurveyLists();
}
