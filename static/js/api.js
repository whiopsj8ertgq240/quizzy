'use strict';

/**
 * «Котик дня» на странице контактов: случайная картинка из The Cat API.
 * Пока картинка грузится, показывается сообщение о загрузке,
 * при ошибке сети — грустный котик и понятный текст.
 */

const CAT_API_URL = 'https://api.thecatapi.com/v1/images/search?limit=1&size=med&order=DESC';

const catCard = document.querySelector('.cat-card');
const catPicture = document.getElementById('cat-picture');
const catStatus = document.getElementById('cat-status');

function showCatLoading() {
  catCard.classList.remove('is-error');
  catStatus.textContent = 'Загружаем котика…';
}

function showCatSuccess(imageUrl) {
  catCard.classList.remove('is-error');

  const image = document.createElement('img');
  image.src = imageUrl;
  image.alt = 'Случайный котик';
  catPicture.replaceChildren(image);

  catStatus.textContent = 'Мяу! Вот это да!';
}

function showCatError() {
  catCard.classList.add('is-error');

  const sadCat = document.createElement('img');
  sadCat.className = 'cat-sad';
  sadCat.src = 'images/icons/cat-sad.png';
  sadCat.alt = '';
  catPicture.replaceChildren(sadCat);

  catStatus.textContent = 'Не удалось загрузить котика. Проверьте интернет.';
}

async function loadCat() {
  if (!catCard || !catPicture || !catStatus) return; // блока нет на странице

  showCatLoading();

  try {
    const response = await fetch(CAT_API_URL);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    // The Cat API возвращает массив объектов, берём первый.
    if (!Array.isArray(data) || data.length === 0 || !data[0].url) {
      throw new Error('Некорректный ответ API');
    }

    showCatSuccess(data[0].url);
  } catch (error) {
    console.error('Ошибка загрузки котика:', error);
    showCatError();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', loadCat);
} else {
  loadCat();
}
