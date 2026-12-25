'use strict';

/**
 * Личный кабинет (profile.html): мои прохождения, мои опросы,
 * форма оценки прохождения и личная сводка за период.
 * Гость видит предложение войти.
 */

// Мои прохождения, загруженные с сервера. Нужны и для списка, и для формы оценки.
let myAttempts = [];

function createListMessage(text) {
  const message = document.createElement('p');
  message.className = 'list-empty';
  message.textContent = text;
  return message;
}

/** Строка списка: обложка, заголовок-ссылка и строки с подробностями. */
function createListItem(coverPath, title, link, details) {
  const item = document.createElement('article');
  item.className = 'recent-item';

  const image = document.createElement('img');
  image.src = coverPath;
  image.alt = '';

  const body = document.createElement('div');
  const heading = document.createElement('a');
  heading.className = 'recent-title';
  heading.href = link;
  heading.textContent = title;
  body.append(heading);

  // detail.icons — необязательный элемент (например, звёзды оценки), который встаёт после текста.
  details.forEach((detail) => {
    const line = document.createElement(detail.tag || 'span');
    line.className = detail.className || 'recent-detail';
    line.textContent = detail.text;
    if (detail.dateTime) line.dateTime = detail.dateTime;
    if (detail.icons) line.append(' ', detail.icons);
    body.append(line);
  });

  item.append(image, body);
  return item;
}

// Мои прохождения

function renderAttempts() {
  const list = document.getElementById('my-attempts');
  if (myAttempts.length === 0) {
    list.replaceChildren(createListMessage('Вы ещё не прошли ни одного опроса.'));
    return;
  }

  list.replaceChildren(...myAttempts.map((attempt) => createListItem(
    attempt.cover_path,
    attempt.survey_title,
    `survey.html?id=${attempt.survey_id}`,
    [
      { text: `Результат: ${attempt.result_title}` },
      { tag: 'time', text: formatDateTime(attempt.passed_at), dateTime: attempt.passed_at },
      attempt.rating
        ? { className: 'recent-rating', text: 'Оценка:', icons: createStarIcons(attempt.rating) }
        : { text: 'Без оценки' },
    ],
  )));
}

// Мои опросы

async function loadMySurveys(userId) {
  const list = document.getElementById('my-surveys');
  const result = await apiRequest('/api/me/surveys');
  if (!result.ok) {
    list.replaceChildren(createListMessage(getErrorMessage(result)));
    return;
  }
  if (result.data.length === 0) {
    list.replaceChildren(createListMessage('Вы ещё не создали ни одного опроса.'));
    return;
  }
  list.replaceChildren(...result.data.map(survey => {
    const item = createListItem(survey.cover_path, survey.title, `survey.html?id=${survey.id}`, [
      { text: `Прохождений: ${survey.attempts}` },
      { text: `Участников без автора: ${survey.participants}` },
      { tag: 'time', text: `Создан ${formatDateTime(survey.created_at)}`, dateTime: survey.created_at },
    ]);
    const body = item.lastElementChild;
    const message = document.createElement('p');
    message.className = 'field-hint';
    message.setAttribute('role', 'status');
    if (survey.participants === 0) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'small-button delete-survey';
      button.textContent = 'Удалить опрос';
      button.addEventListener('click', async () => {
        if (!confirm(`Удалить «${survey.title}» вместе с вашими прохождениями и оценками? Отменить удаление нельзя.`)) return;
        button.disabled = true;
        const response = await apiRequest(`/api/surveys/${survey.id}`, { method: 'DELETE' });
        if (response.ok) {
          try { localStorage.removeItem(`quizzy:draft:${userId}:${survey.id}`); } catch {}
          window.location.reload();
          return;
        }
        message.textContent = getErrorMessage(response);
        button.disabled = response.status === 409;
      });
      body.append(button);
    } else {
      message.textContent = 'Удалить нельзя — опрос прошли другие люди.';
    }
    body.append(message);
    return item;
  }));
}

// Форма оценки

function fillRatingSelect() {
  const select = document.getElementById('rating-attempt');
  const unrated = myAttempts.filter((attempt) => !attempt.rating);

  const placeholder = document.createElement('option');
  placeholder.value = '';
  if (myAttempts.length === 0) {
    placeholder.textContent = 'Пока нет прохождений';
  } else if (unrated.length === 0) {
    placeholder.textContent = 'Все прохождения оценены';
  } else {
    placeholder.textContent = 'Выберите прохождение';
  }

  const options = unrated.map((attempt) => {
    const option = document.createElement('option');
    option.value = attempt.id;
    option.textContent = `${attempt.survey_title} — ${formatDateTime(attempt.passed_at)}`;
    return option;
  });

  select.replaceChildren(placeholder, ...options);
  select.disabled = unrated.length === 0;
}

function initRatingForm() {
  const form = document.getElementById('rating-form');
  const select = form.elements.attempt;
  const stars = createStarRating('rating-score', 'Оценка *');
  document.getElementById('rating-score-group').prepend(stars);

  select.addEventListener('change', () => clearFieldError(select));
  stars.addEventListener('change', () => clearFieldError(stars));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAllErrors(form);
    hideFormError(form);
    hideFormSuccess(form);

    const attemptId = Number(select.value);
    const score = getSelectedScore(stars);
    let isValid = true;

    if (!attemptId) {
      setFieldError(select, 'Выберите прохождение');
      isValid = false;
    }
    if (!score) {
      setFieldError(stars, 'Поставьте оценку от 1 до 5');
      isValid = false;
    }
    if (!isValid) return;

    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    const result = await sendRating(attemptId, score);
    submitButton.disabled = false;

    if (result.status === 409) {
      myAttempts.find(attempt => attempt.id === attemptId).rating = result.data.detail.score;
      renderAttempts();
      fillRatingSelect();
      form.reset();
      showFormError(form, getErrorMessage(result));
      return;
    }
    if (!result.ok) {
      showFormError(form, getErrorMessage(result));
      return;
    }

    myAttempts.find((attempt) => attempt.id === attemptId).rating = score;
    renderAttempts();
    fillRatingSelect();
    form.reset();
    showFormSuccess(form, 'Спасибо! Оценка сохранена:');
    form.querySelector('.form-success').append(' ', createStarIcons(score));
  });
}

// Запуск

function buildMyCards(data) {
  return [
    createStatCard(data.attempts, 'Мои прохождения за период'),
    createStatCard(data.my_surveys, 'Всего моих опросов'),
    createStatCard(data.my_surveys_attempts, 'Прохождений моих опросов за период'),
  ];
}

async function initProfilePage() {
  const statusEl = document.getElementById('profile-status');
  if (!statusEl) return;

  const user = await getCurrentUser();
  if (!user) {
    statusEl.hidden = true;
    document.getElementById('login-notice').hidden = false;
    return;
  }

  const attemptsResult = await apiRequest('/api/me/attempts');
  if (!attemptsResult.ok) {
    statusEl.textContent = getErrorMessage(attemptsResult);
    statusEl.classList.add('is-error');
    return;
  }

  statusEl.hidden = true;
  document.getElementById('profile-content').hidden = false;

  myAttempts = attemptsResult.data;
  renderAttempts();
  initRatingForm();
  fillRatingSelect();
  loadMySurveys(user.id);
  initSummary(document.getElementById('my-summary'), '/api/me/stats', buildMyCards);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initProfilePage);
} else {
  initProfilePage();
}
