'use strict';

/**
 * Страница опроса: survey.html?id=N.
 * Одна и та же страница показывает любой опрос — содержимое приходит с сервера.
 * Гость видит описание и предложение войти. Вошедший пользователь проходит
 * опрос по шагам (3 вопроса на шаг), в конце ответы уходят на сервер,
 * а сервер возвращает результат.
 */

const QUESTIONS_PER_STEP = 3;

// Состояние прохождения.
const quiz = {
  surveyId: null,
  steps: [], // элементы шагов
  currentStep: 0,
};

function getSurveyIdFromUrl() {
  const id = new URLSearchParams(window.location.search).get('id');
  return /^\d+$/.test(id || '') ? Number(id) : null;
}

function showPageError(message) {
  const statusEl = document.getElementById('survey-status');
  statusEl.textContent = message;
  statusEl.classList.add('is-error');
  statusEl.hidden = false;
}

function showQuizError(message) {
  const errorEl = document.querySelector('#quiz-form .form-error');
  errorEl.textContent = message;
  errorEl.hidden = false;
}

function hideQuizError() {
  const errorEl = document.querySelector('#quiz-form .form-error');
  errorEl.hidden = true;
  errorEl.textContent = '';
}

// Описание опроса

function renderIntro(survey) {
  document.title = `${survey.title} | Quizzy`;
  document.getElementById('survey-title').textContent = survey.title;

  const cover = document.getElementById('survey-cover');
  cover.src = survey.cover_path;
  cover.alt = `${survey.title} — иллюстрация к опросу`;

  const description = survey.author
    ? `${survey.description} Автор опроса: ${survey.author}.`
    : survey.description;
  document.getElementById('survey-description').textContent = description;
  document.getElementById('survey-category').textContent = CATEGORY_LABELS[survey.category] || '';

  document.getElementById('survey-intro').hidden = false;
}

function renderLoginNotice(surveyId) {
  // После входа вернём пользователя обратно на этот опрос.
  const next = encodeURIComponent(`survey.html?id=${surveyId}`);
  document.getElementById('login-notice-link').href = `login.html?next=${next}`;
  document.getElementById('register-notice-link').href = `register.html?next=${next}`;
  document.querySelectorAll('.auth-link, .profile-link').forEach(link => {
    link.href = `login.html?next=${next}`;
  });
  document.getElementById('login-notice').hidden = false;
}

// Вопросы и шаги

function createQuestion(question) {
  const article = document.createElement('article');
  article.className = 'quiz-question';

  const heading = document.createElement('h3');
  heading.id = `question-${question.id}`;
  heading.textContent = `${question.position}. ${question.text}`;

  const list = document.createElement('div');
  list.className = 'answer-list';
  list.setAttribute('role', 'radiogroup');
  list.setAttribute('aria-labelledby', heading.id);

  question.options.forEach((option) => {
    const label = document.createElement('label');
    label.className = 'answer-option';

    const input = document.createElement('input');
    input.type = 'radio';
    input.name = `question-${question.id}`;
    input.value = option.id;

    label.append(input, ` ${option.text}`);
    list.append(label);
  });

  article.append(heading, list);
  return article;
}

// В браузере сохраняются только выбранные варианты и номер шага.
function draftStatus(text) {
  document.querySelector('.draft-bar').hidden = !text;
  document.getElementById('draft-status').textContent = text;
}

function saveDraft() {
  const answers = [...document.querySelectorAll('#quiz-form input:checked')].map(el => el.value);
  if (!answers.length) return;
  try {
    localStorage.setItem(quiz.key, JSON.stringify({ answers, step: quiz.currentStep }));
    draftStatus(`Черновик сохранён в этом браузере. Ответов: ${answers.length} из 9.`);
  } catch {
    draftStatus('Браузер не разрешил сохранить черновик.');
  }
}

function clearDraft() {
  try {
    localStorage.removeItem(quiz.key);
    draftStatus('');
  } catch {
    draftStatus('Не удалось очистить черновик в браузере.');
  }
}

function restoreDraft(form) {
  try {
    const draft = JSON.parse(localStorage.getItem(quiz.key));
    if (!draft || !Array.isArray(draft.answers)) return 0;
    for (const input of form.querySelectorAll('input[type="radio"]')) {
      input.checked = draft.answers.includes(input.value);
    }
    const count = form.querySelectorAll('input:checked').length;
    if (!count) return 0;
    draftStatus(`Черновик восстановлен. Ответов: ${count} из 9.`);
    const firstGap = quiz.steps.findIndex(step =>
      [...step.querySelectorAll('.quiz-question')].some(q => !q.querySelector('input:checked')));
    const last = firstGap < 0 ? quiz.steps.length - 1 : firstGap;
    return Number.isInteger(draft.step) && draft.step >= 0 ? Math.min(last, draft.step) : 0;
  } catch {
    return 0;
  }
}

function renderQuiz(survey) {
  const container = document.getElementById('quiz-steps');
  const progress = document.getElementById('quiz-progress');

  for (let start = 0; start < survey.questions.length; start += QUESTIONS_PER_STEP) {
    const step = document.createElement('div');
    step.className = 'quiz-step';
    survey.questions.slice(start, start + QUESTIONS_PER_STEP).forEach((question) => {
      step.append(createQuestion(question));
    });
    container.append(step);
    quiz.steps.push(step);
    progress.append(document.createElement('span'));
  }

  const form = document.getElementById('quiz-form');
  form.addEventListener('submit', handleQuizSubmit);
  form.addEventListener('change', (event) => {
    saveDraft();
    event.target.closest('.quiz-question')?.classList.remove('is-unanswered');
  });
  document.getElementById('quiz-back').addEventListener('click', () => showStep(quiz.currentStep - 1));

  document.getElementById('discard-draft').addEventListener('click', () => {
    if (!confirm('Удалить сохранённые ответы и начать заново?')) return;
    form.reset();
    form.querySelectorAll('.is-unanswered').forEach(q => q.classList.remove('is-unanswered'));
    clearDraft();
    showStep(0);
  });
  form.hidden = false;
  showStep(restoreDraft(form), false);
}

function showStep(index, save = true) {
  quiz.currentStep = index;
  if (save) saveDraft();
  const isLastStep = index === quiz.steps.length - 1;

  quiz.steps.forEach((step, i) => {
    step.hidden = i !== index;
  });

  const progress = document.getElementById('quiz-progress');
  [...progress.children].forEach((dot, i) => dot.classList.toggle('is-active', i <= index));
  progress.setAttribute('aria-label', `Шаг ${index + 1} из ${quiz.steps.length}`);

  document.getElementById('quiz-back').disabled = index === 0;
  // На последнем шаге кнопка называется «Узнать результат», и стрелка не нужна.
  document.getElementById('quiz-next-text').textContent = isLastStep ? 'Узнать результат' : 'Далее';
  document.getElementById('quiz-next-arrow').hidden = isLastStep;
  hideQuizError();
}

/** Отмечает вопросы текущего шага без ответа. Возвращает true, если ответы есть на все. */
function checkCurrentStep() {
  const questions = [...quiz.steps[quiz.currentStep].querySelectorAll('.quiz-question')];
  const unanswered = questions.filter((question) => !question.querySelector('input:checked'));

  questions.forEach((question) => {
    question.classList.toggle('is-unanswered', unanswered.includes(question));
  });

  if (unanswered.length > 0) {
    showQuizError('Ответьте на все вопросы на этой странице');
    return false;
  }
  return true;
}

function handleQuizSubmit(event) {
  event.preventDefault();
  if (!checkCurrentStep()) return;

  if (quiz.currentStep < quiz.steps.length - 1) {
    showStep(quiz.currentStep + 1);
    document.getElementById('quiz-form').scrollIntoView({ behavior: 'smooth' });
  } else {
    sendAnswers();
  }
}

// Отправка ответов и результат

async function sendAnswers() {
  const form = document.getElementById('quiz-form');
  const nextButton = document.getElementById('quiz-next');
  const answers = [...form.querySelectorAll('input:checked')].map((input) => Number(input.value));

  if (nextButton.disabled) return;
  nextButton.disabled = true;
  const result = await apiRequest(`/api/surveys/${quiz.surveyId}/attempts`, {
    method: 'POST',
    body: { answers },
  });
  nextButton.disabled = false;

  if (!result.ok) {
    // 401 — сессия закончилась, пока пользователь отвечал на вопросы.
    if (result.status === 401) renderLoginNotice(quiz.surveyId);
    showQuizError(getErrorMessage(result));
    return;
  }
  clearDraft();
  renderResult(result.data);
}

function renderResult(data) {
  const { result, share_percent: sharePercent } = data;

  const image = document.getElementById('result-image');
  image.src = result.image_path;
  image.alt = `Иллюстрация к результату «${result.title}»`;

  document.getElementById('result-title').textContent = result.title;
  document.getElementById('result-description').textContent = result.description;
  document.getElementById('result-share').textContent =
    `Доля прохождений с этим результатом — ${sharePercent}%`;
  document.getElementById('result-again').href = `survey.html?id=${quiz.surveyId}`;
  renderResultRating(data.attempt_id);

  document.getElementById('quiz-form').hidden = true;
  const resultSection = document.getElementById('quiz-result');
  resultSection.hidden = false;
  resultSection.scrollIntoView({ behavior: 'smooth' });
}

// Оценка сразу после прохождения: клик по звезде сразу отправляет оценку.
function renderResultRating(attemptId) {
  const container = document.getElementById('result-rating');
  const statusEl = document.getElementById('result-rating-status');
  const stars = createStarRating('result-score', 'Оцени опрос');
  container.replaceChildren(stars);

  stars.addEventListener('change', async () => {
    const score = getSelectedScore(stars);
    stars.disabled = true; // блокирует все звёзды на время запроса
    statusEl.classList.remove('is-error');
    statusEl.textContent = 'Сохраняем оценку…';

    const result = await sendRating(attemptId, score);
    if (result.ok) {
      // Выбранные звёзды остаются подсвеченными в самой форме, повторять их не нужно.
      statusEl.textContent = 'Спасибо за оценку!';
    } else if (result.status === 409) {
      container.replaceChildren(createStarIcons(result.data.detail.score));
      statusEl.textContent = getErrorMessage(result);
    } else {
      stars.disabled = false;
      statusEl.classList.add('is-error');
      statusEl.textContent = getErrorMessage(result);
    }
  });
}

// Запуск

async function initSurveyPage() {
  quiz.surveyId = getSurveyIdFromUrl();
  if (quiz.surveyId === null) {
    showPageError('Опрос не найден. Вернитесь к списку опросов.');
    return;
  }

  // Опрос и текущий пользователь загружаются параллельно.
  const [surveyResult, user] = await Promise.all([
    apiRequest(`/api/surveys/${quiz.surveyId}`),
    getCurrentUser(),
  ]);

  if (!surveyResult.ok) {
    showPageError(getErrorMessage(surveyResult));
    return;
  }
  document.getElementById('survey-status').hidden = true;

  renderIntro(surveyResult.data);
  if (user) {
    quiz.key = `quizzy:draft:${user.id}:${quiz.surveyId}`;
    renderQuiz(surveyResult.data);
  } else {
    renderLoginNotice(quiz.surveyId);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSurveyPage);
} else {
  initSurveyPage();
}
