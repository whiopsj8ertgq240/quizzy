'use strict';

/**
 * Создание опроса (create-survey.html).
 * Поля для 4 результатов и 9 вопросов (по 4 ответа) строятся скриптом,
 * чтобы не писать в HTML десятки одинаковых блоков.
 * Перед отправкой всё проверяется в браузере, затем ещё раз на сервере.
 */

const RESULTS_COUNT = 4;
const QUESTIONS_COUNT = 9;
const OPTIONS_COUNT = 4;
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Те же ограничения длины, что и на сервере (app/surveys.py).
const LIMITS = {
  title: [3, 100, 'Название'],
  description: [10, 300, 'Описание'],
  resultTitle: [2, 60, 'Название результата'],
  resultDescription: [10, 300, 'Описание результата'],
  question: [3, 200, 'Вопрос'],
  option: [1, 100, 'Ответ'],
};

/**
 * Поле формы: подпись, само поле и место для ошибки.
 * tag — 'input', 'textarea' или 'select'; attributes — атрибуты поля.
 */
function createField(id, labelText, tag, attributes = {}) {
  const group = document.createElement('div');
  group.className = 'form-group';

  const label = document.createElement('label');
  label.className = 'field-label';
  label.htmlFor = id;
  label.textContent = labelText;

  const control = document.createElement(tag);
  control.className = 'form-control';
  control.id = id;
  Object.entries(attributes).forEach(([name, value]) => control.setAttribute(name, value));

  const error = document.createElement('p');
  error.className = 'field-error';
  error.id = `${id}-error`;
  error.setAttribute('role', 'alert');

  group.append(label, control, error);
  return group;
}

function createSection(legendText) {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'form-section';
  const legend = document.createElement('legend');
  legend.textContent = legendText;
  fieldset.append(legend);
  return fieldset;
}

// Построение полей

function buildResultFields() {
  const container = document.getElementById('results-fields');
  for (let r = 1; r <= RESULTS_COUNT; r += 1) {
    const section = createSection(`Результат ${r}`);
    section.append(
      createField(`result-${r}-title`, 'Название *', 'input', { type: 'text', maxlength: 60 }),
      createField(`result-${r}-description`, 'Описание *', 'textarea', { maxlength: 300 }),
      createField(`result-${r}-image`, 'Картинка * (JPG, PNG или WebP, до 2 МБ)', 'input', {
        type: 'file',
        accept: IMAGE_TYPES.join(','),
      }),
    );
    container.append(section);
  }
}

/** Выпадающий список «к какому результату ведёт ответ». По умолчанию ответ N ведёт к результату N. */
function createResultSelect(id, optionNumber) {
  const field = createField(id, `Ответ ${optionNumber} ведёт к`, 'select', { class: 'form-control result-select' });
  const select = field.querySelector('select');
  for (let r = 1; r <= RESULTS_COUNT; r += 1) {
    const option = document.createElement('option');
    option.value = r;
    option.textContent = `Результат ${r}`;
    option.selected = r === optionNumber;
    select.append(option);
  }
  return field;
}

function buildQuestionFields() {
  const container = document.getElementById('questions-fields');
  for (let q = 1; q <= QUESTIONS_COUNT; q += 1) {
    const section = createSection(`Вопрос ${q}`);
    section.append(createField(`question-${q}-text`, 'Текст вопроса *', 'input', { type: 'text', maxlength: 200 }));

    for (let o = 1; o <= OPTIONS_COUNT; o += 1) {
      const row = document.createElement('div');
      row.className = 'option-row';
      row.append(
        createField(`question-${q}-option-${o}-text`, `Ответ ${o} *`, 'input', { type: 'text', maxlength: 100 }),
        createResultSelect(`question-${q}-option-${o}-result`, o),
      );
      section.append(row);
    }
    container.append(section);
  }
}

/** В списках «ведёт к» показываем названия результатов, как только их ввели. */
function updateResultNames() {
  const names = [];
  for (let r = 1; r <= RESULTS_COUNT; r += 1) {
    const title = document.getElementById(`result-${r}-title`).value.trim();
    names.push(title ? `Результат ${r}: ${title}` : `Результат ${r}`);
  }
  document.querySelectorAll('.result-select').forEach((select) => {
    [...select.options].forEach((option, index) => {
      option.textContent = names[index];
    });
  });
}

// Проверка

function checkText(id, [min, max, what], errors) {
  const input = document.getElementById(id);
  const length = input.value.trim().length;
  if (length < min || length > max) {
    errors.push([input, `${what}: от ${min} до ${max} символов`]);
  }
}

function checkImage(id, errors) {
  const input = document.getElementById(id);
  const file = input.files[0];
  if (!file) {
    errors.push([input, 'Выберите картинку']);
  } else if (!IMAGE_TYPES.includes(file.type)) {
    errors.push([input, 'Нужна картинка в формате JPG, PNG или WebP']);
  } else if (file.size > MAX_IMAGE_SIZE) {
    errors.push([input, 'Картинка должна быть не больше 2 МБ']);
  }
}

/** Возвращает список ошибок: [поле, текст]. Пустой список — всё заполнено верно. */
function validateSurveyForm() {
  const errors = [];

  checkText('survey-title', LIMITS.title, errors);
  checkText('survey-description', LIMITS.description, errors);
  const category = document.getElementById('survey-category');
  if (!category.value) errors.push([category, 'Выберите категорию']);
  checkImage('survey-cover', errors);

  for (let r = 1; r <= RESULTS_COUNT; r += 1) {
    checkText(`result-${r}-title`, LIMITS.resultTitle, errors);
    checkText(`result-${r}-description`, LIMITS.resultDescription, errors);
    checkImage(`result-${r}-image`, errors);
  }

  for (let q = 1; q <= QUESTIONS_COUNT; q += 1) {
    checkText(`question-${q}-text`, LIMITS.question, errors);
    for (let o = 1; o <= OPTIONS_COUNT; o += 1) {
      checkText(`question-${q}-option-${o}-text`, LIMITS.option, errors);
    }
  }
  return errors;
}

/** Номера результатов, к которым не ведёт ни один ответ. */
function findUnreachableResults() {
  const used = new Set([...document.querySelectorAll('.result-select')].map((select) => Number(select.value)));
  const unreachable = [];
  for (let r = 1; r <= RESULTS_COUNT; r += 1) {
    if (!used.has(r)) unreachable.push(r);
  }
  return unreachable;
}

// Отправка

/** Собирает данные в FormData в том порядке, в котором их ждёт сервер. */
function buildFormData() {
  const value = (id) => document.getElementById(id).value.trim();
  const data = new FormData();

  data.append('title', value('survey-title'));
  data.append('description', value('survey-description'));
  data.append('category', value('survey-category'));
  data.append('cover', document.getElementById('survey-cover').files[0]);

  for (let r = 1; r <= RESULTS_COUNT; r += 1) {
    data.append('result_title', value(`result-${r}-title`));
    data.append('result_description', value(`result-${r}-description`));
    data.append('result_image', document.getElementById(`result-${r}-image`).files[0]);
  }

  for (let q = 1; q <= QUESTIONS_COUNT; q += 1) {
    data.append('question_text', value(`question-${q}-text`));
    for (let o = 1; o <= OPTIONS_COUNT; o += 1) {
      data.append('option_text', value(`question-${q}-option-${o}-text`));
      data.append('option_result', value(`question-${q}-option-${o}-result`));
    }
  }
  return data;
}

function focusField(input) {
  input.scrollIntoView({ behavior: 'smooth', block: 'center' });
  input.focus({ preventScroll: true });
}

async function handleCreateSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  clearAllErrors(form);
  hideFormError(form);

  const errors = validateSurveyForm();
  errors.forEach(([input, message]) => setFieldError(input, message));
  if (errors.length > 0) {
    showFormError(form, `Проверьте отмеченные поля (ошибок: ${errors.length})`);
    focusField(errors[0][0]);
    return;
  }

  const unreachable = findUnreachableResults();
  if (unreachable.length > 0) {
    const message = unreachable.length === 1
      ? `Ни один ответ не ведёт к результату ${unreachable[0]} — его невозможно получить.`
      : `Ни один ответ не ведёт к результатам ${unreachable.join(', ')} — их невозможно получить.`;
    showFormError(form, message);
    return;
  }

  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Создаём опрос…';
  const result = await apiRequest('/api/surveys', { method: 'POST', body: buildFormData() });
  submitButton.disabled = false;
  submitButton.textContent = 'Создать опрос';

  if (!result.ok) {
    showServerError(form, result);
    const field = result.data?.detail?.field;
    if (field && form.elements[field]) focusField(form.elements[field]);
    return;
  }
  window.location.href = `survey.html?id=${result.data.id}`;
}

async function initCreatePage() {
  const form = document.getElementById('create-form');
  if (!form) return;

  const user = await getCurrentUser();
  document.getElementById('create-status').hidden = true;
  if (!user) {
    document.getElementById('login-notice').hidden = false;
    return;
  }

  buildResultFields();
  buildQuestionFields();

  // Ошибка у поля исчезает, как только его начинают исправлять.
  form.addEventListener('input', (event) => {
    if (event.target.classList.contains('form-control')) clearFieldError(event.target);
    if (event.target.id.startsWith('result-') && event.target.id.endsWith('-title')) updateResultNames();
  });
  form.addEventListener('change', (event) => {
    if (event.target.classList.contains('form-control')) clearFieldError(event.target);
  });
  form.addEventListener('submit', handleCreateSubmit);
  form.hidden = false;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCreatePage);
} else {
  initCreatePage();
}
