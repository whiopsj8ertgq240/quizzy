/**
 * Формы сайта: обратная связь (contacts.html), вход (login.html) и регистрация (register.html),
 * а также общие функции для показа ошибок у полей (ими пользуется и profile.js).
 * Для запросов к серверу используется apiRequest из app.js.
 */

// Показать ошибку под полем.
function setFieldError(input, message) {
  input.classList.add('is-invalid');
  input.setAttribute('aria-invalid', 'true');

  const errorEl = document.getElementById(`${input.id}-error`);
  if (errorEl) {
    errorEl.textContent = message;
  }
}

// Сбросить ошибку у поля.
function clearFieldError(input) {
  input.classList.remove('is-invalid');
  input.removeAttribute('aria-invalid');

  const errorEl = document.getElementById(`${input.id}-error`);
  if (errorEl) {
    errorEl.textContent = '';
  }
}

// Сбросить ошибки у всех полей формы.
function clearAllErrors(form) {
  form.querySelectorAll('.is-invalid').forEach((el) => {
    el.classList.remove('is-invalid');
    el.removeAttribute('aria-invalid');
  });
  form.querySelectorAll('.field-error').forEach((el) => {
    el.textContent = '';
  });
}

// Показать сообщение об успехе под формой.
function showFormSuccess(form, message) {
  const successEl = form.querySelector('.form-success');
  if (!successEl) return;
  successEl.textContent = message;
  successEl.hidden = false;
}

// Скрыть сообщение об успехе.
function hideFormSuccess(form) {
  const successEl = form.querySelector('.form-success');
  if (!successEl) return;
  successEl.hidden = true;
  successEl.textContent = '';
}

// Общая ошибка формы, не привязанная к полю (например, «Неверный логин или пароль»).
function showFormError(form, message) {
  const errorEl = form.querySelector('.form-error');
  if (!errorEl) return;
  errorEl.textContent = message;
  errorEl.hidden = false;
}

function hideFormError(form) {
  const errorEl = form.querySelector('.form-error');
  if (!errorEl) return;
  errorEl.hidden = true;
  errorEl.textContent = '';
}

/**
 * Показать ошибку из ответа сервера: рядом с полем, если сервер указал поле
 * (detail.field совпадает с атрибутом name), иначе — общим сообщением под формой.
 */
function showServerError(form, result) {
  const field = result.data?.detail?.field;
  const input = field ? form.elements[field] : null;
  if (input) {
    setFieldError(input, getErrorMessage(result));
  } else {
    showFormError(form, getErrorMessage(result));
  }
}

// Регулярное выражение для email
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Форма обратной связи (contacts.html)
function initContactForm() {
  const form = document.getElementById('contact-form');
  if (!form) return;

  const nameInput = form.querySelector('#contact-name');
  const emailInput = form.querySelector('#contact-email');
  const messageInput = form.querySelector('#contact-message');

  // Очистка ошибки при вводе.
  [nameInput, emailInput, messageInput].forEach((input) => {
    input.addEventListener('input', () => clearFieldError(input));
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideFormSuccess(form);
    hideFormError(form);
    clearAllErrors(form);

    let isValid = true;

    // Имя
    const name = nameInput.value.trim();
    if (name.length < 2) {
      setFieldError(nameInput, 'Введите имя (минимум 2 символа)');
      isValid = false;
    }

    // Email
    const email = emailInput.value.trim();
    if (!email) {
      setFieldError(emailInput, 'Введите email');
      isValid = false;
    } else if (!EMAIL_RE.test(email)) {
      setFieldError(emailInput, 'Введите корректный email, например example@mail.ru');
      isValid = false;
    }

    // Сообщение
    const message = messageInput.value.trim();
    if (message.length < 10) {
      setFieldError(messageInput, 'Сообщение должно быть не короче 10 символов');
      isValid = false;
    }

    if (!isValid) return;

    // Сервер отправляет сообщение письмом на почту владельца сайта.
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = 'Отправляем…';
    const result = await apiRequest('/api/feedback', {
      method: 'POST',
      body: { name, email, message },
    });
    submitButton.disabled = false;
    submitButton.textContent = 'Отправить';

    if (!result.ok) {
      showServerError(form, result);
      return;
    }
    showFormSuccess(form, 'Спасибо! Сообщение отправлено.');
    form.reset();
  });
}

// Вход и регистрация (login.html, register.html)

// Те же правила, что и на сервере (app/security.py).
const LOGIN_RE = /^[A-Za-z0-9_]{3,20}$/;
const PASSWORD_MIN_LENGTH = 8;

// Возвращает текст ошибки или пустую строку, если пароль подходит.
function getPasswordError(password) {
  if (new TextEncoder().encode(password).length > 72) {
    return 'Пароль длиннее 72 байт в UTF-8. Сократите его.';
  }
  if ([...password].length < PASSWORD_MIN_LENGTH) {
    return `Пароль должен быть не короче ${PASSWORD_MIN_LENGTH} символов`;
  }
  if (!/\p{L}/u.test(password)) return 'Пароль должен содержать хотя бы одну букву';
  if (!/\d/.test(password)) return 'Пароль должен содержать хотя бы одну цифру';
  if (!/[^\p{L}\d\s]/u.test(password)) {
    return 'Пароль должен содержать хотя бы один знак, например ! или -';
  }
  return '';
}

/**
 * Куда перейти после входа. Страница опроса передаёт себя в ?next=,
 * но принимаем только адрес страницы нашего сайта, а не любую ссылку.
 */
function getRedirectTarget() {
  const next = new URLSearchParams(window.location.search).get('next');
  const isOwnPage = next && /^[a-z-]+\.html(\?[\w=&-]*)?$/.test(next);
  return isOwnPage ? next : 'profile.html';
}

// Отправка формы входа или регистрации на сервер.
async function submitCredentials(form, url, login, password) {
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  const result = await apiRequest(url, { method: 'POST', body: { login, password } });
  submitButton.disabled = false;

  if (!result.ok) {
    showServerError(form, result);
    return;
  }
  window.location.href = getRedirectTarget();
}

// Уже вошедшему пользователю формы входа и регистрации не нужны.
function redirectIfLoggedIn() {
  // Сохраняю выбранный опрос и при переходе между формами.
  const target = getRedirectTarget();
  if (/^survey\.html\?id=\d+$/.test(target)) {
    document.querySelectorAll('a[href="register.html"], a[href="login.html"]').forEach(link => {
      link.search = new URLSearchParams({ next: target }).toString();
    });
  }
  getCurrentUser().then((user) => {
    if (user) window.location.replace(getRedirectTarget());
  });
}

function initLoginForm() {
  const form = document.getElementById('login-form');
  if (!form) return;
  redirectIfLoggedIn();

  const loginInput = form.elements.login;
  const passwordInput = form.elements.password;

  [loginInput, passwordInput].forEach((input) => {
    input.addEventListener('input', () => clearFieldError(input));
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    clearAllErrors(form);
    hideFormError(form);

    const login = loginInput.value.trim();
    const password = passwordInput.value;
    let isValid = true;

    if (!login) {
      setFieldError(loginInput, 'Введите логин');
      isValid = false;
    }
    if (!password) {
      setFieldError(passwordInput, 'Введите пароль');
      isValid = false;
    }

    if (isValid) submitCredentials(form, '/api/login', login, password);
  });
}

function initRegisterForm() {
  const form = document.getElementById('register-form');
  if (!form) return;
  redirectIfLoggedIn();

  const loginInput = form.elements.login;
  const passwordInput = form.elements.password;
  const repeatInput = form.elements['password-repeat'];

  [loginInput, passwordInput, repeatInput].forEach((input) => {
    input.addEventListener('input', () => clearFieldError(input));
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    clearAllErrors(form);
    hideFormError(form);

    const login = loginInput.value.trim();
    const password = passwordInput.value;
    let isValid = true;

    if (!LOGIN_RE.test(login)) {
      setFieldError(loginInput, 'Логин: от 3 до 20 символов — латинские буквы, цифры и _');
      isValid = false;
    }

    const passwordError = getPasswordError(password);
    if (passwordError) {
      setFieldError(passwordInput, passwordError);
      isValid = false;
    }

    if (repeatInput.value !== password) {
      setFieldError(repeatInput, 'Пароли не совпадают');
      isValid = false;
    }

    if (isValid) submitCredentials(form, '/api/register', login, password);
  });
}

// Кнопка-глаз у полей пароля: показывает и снова скрывает введённый пароль.
// Иконки — картинки eye-open.png (пароль скрыт, можно показать)
// и eye-closed.png (пароль виден, можно скрыть).
function initPasswordToggles() {
  document.querySelectorAll('.password-toggle').forEach((button) => {
    const input = button.parentElement.querySelector('input');
    const icon = button.querySelector('img');

    button.addEventListener('click', () => {
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      icon.src = isHidden ? 'images/icons/eye-closed.png' : 'images/icons/eye-open.png';
      button.setAttribute('aria-label', isHidden ? 'Скрыть пароль' : 'Показать пароль');
      button.setAttribute('aria-pressed', String(isHidden));
      input.focus();
    });
  });
}

// Запуск
function initForms() {
  initPasswordToggles();
  initContactForm();
  initLoginForm();
  initRegisterForm();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initForms);
} else {
  initForms();
}