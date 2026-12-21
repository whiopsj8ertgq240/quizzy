'use strict';

/**
 * Общий код для всех страниц: запросы к нашему серверу и шапка сайта
 * (кнопка «Войти» для гостя, логин и «Выйти» для вошедшего пользователя).
 * Подключается на каждой странице первым.
 */

// Названия категорий опросов для показа на страницах.
const CATEGORY_LABELS = {
  character: 'Характер',
  mood: 'Настроение',
  fantasy: 'Фантазия',
};

/** 'ГГГГ-ММ-ДД ЧЧ:ММ:СС' (формат дат в базе) переводит в 'ДД.ММ.ГГГГ ЧЧ:ММ'. */
function formatDateTime(text) {
  const [datePart, timePart = ''] = text.split(' ');
  const [year, month, day] = datePart.split('-');
  return `${day}.${month}.${year} ${timePart.slice(0, 5)}`.trim();
}

/**
 * Запрос к серверу. Возвращает объект { ok, status, data }.
 * Если body — обычный объект, он отправляется как JSON.
 * Если сервер недоступен, возвращается status: 0.
 */
async function apiRequest(url, options = {}) {
  const settings = { method: options.method || 'GET', headers: {} };

  if (options.body instanceof FormData) {
    settings.body = options.body; // браузер сам выставит нужный Content-Type
  } else if (options.body !== undefined) {
    settings.headers['Content-Type'] = 'application/json';
    settings.body = JSON.stringify(options.body);
  }

  try {
    const response = await fetch(url, settings);
    const data = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    console.error('Сервер недоступен:', error);
    return { ok: false, status: 0, data: null };
  }
}

/** Понятный текст ошибки из ответа сервера. */
function getErrorMessage(result) {
  if (result.status === 0) {
    return 'Нет связи с сервером. Проверьте подключение и попробуйте ещё раз.';
  }
  const detail = result.data?.detail;
  if (typeof detail === 'string') return detail;
  if (detail?.message) return detail.message;
  return 'Что-то пошло не так. Попробуйте ещё раз.';
}

/**
 * Текущий пользователь ({ id, login }) или null для гостя.
 * Запрос делается один раз на страницу, остальные скрипты получают тот же ответ.
 */
let currentUserRequest = null;

function getCurrentUser() {
  if (!currentUserRequest) {
    currentUserRequest = apiRequest('/api/me').then((result) => (result.ok ? result.data.user : null));
  }
  return currentUserRequest;
}

async function logout() {
  await apiRequest('/api/logout', { method: 'POST' });
  window.location.href = 'index.html';
}

function renderHeaderUser(user) {
  const authLink = document.querySelector('.auth-link');
  const profileLink = document.querySelector('.profile-link');
  const userName = document.querySelector('.header-user');
  const logoutButton = document.querySelector('.logout-button');
  if (!authLink || !profileLink || !userName || !logoutButton) return;

  const isLoggedIn = user !== null;
  authLink.hidden = isLoggedIn;
  userName.hidden = !isLoggedIn;
  logoutButton.hidden = !isLoggedIn;

  if (isLoggedIn) {
    userName.textContent = user.login;
    profileLink.href = 'profile.html';
    profileLink.setAttribute('aria-label', 'Личный кабинет');
  }
}

function initHeader() {
  document.querySelector('.logout-button')?.addEventListener('click', logout);
  getCurrentUser().then(renderHeaderUser);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initHeader);
} else {
  initHeader();
}
