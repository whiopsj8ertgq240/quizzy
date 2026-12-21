'use strict';

/**
 * Оценка прохождения звёздами от 1 до 5.
 * Используется на экране результата (survey.js) и в личном кабинете (profile.js).
 * Звёзды — картинки images/icons/star-full.png и star-empty.png.
 */

const MAX_SCORE = 5;
const STAR_FULL_ICON = 'images/icons/star-full.png';
const STAR_EMPTY_ICON = 'images/icons/star-empty.png';

/**
 * Группа из 5 звёзд для выбора оценки. Внутри — обычные радиокнопки, поэтому
 * работает клавиатура (Tab и стрелки) и экранные дикторы. Сами кнопки скрыты,
 * видны только подписи к ним: картинка звезды задаётся им в CSS фоном.
 * Звёзды идут в разметке от 5 к 1, а CSS разворачивает их (row-reverse):
 * так правило «выбранная звезда и все после неё» закрашивает звёзды слева.
 */
function createStarRating(id, legendText) {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'star-rating';
  fieldset.id = id;

  const legend = document.createElement('legend');
  legend.className = 'field-label';
  legend.textContent = legendText;

  const stars = document.createElement('div');
  stars.className = 'stars';

  for (let score = MAX_SCORE; score >= 1; score -= 1) {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = `${id}-score`;
    input.value = score;
    input.id = `${id}-${score}`;
    input.className = 'visually-hidden';

    // Подпись видна как картинка звезды, а экранный диктор прочитает «4 из 5».
    const label = document.createElement('label');
    label.htmlFor = input.id;
    label.title = `${score} из ${MAX_SCORE}`;
    const labelText = document.createElement('span');
    labelText.className = 'visually-hidden';
    labelText.textContent = `${score} из ${MAX_SCORE}`;
    label.append(labelText);

    stars.append(input, label);
  }

  fieldset.append(legend, stars);
  return fieldset;
}

/** Выбранная оценка (число) или 0, если звезда не выбрана. */
function getSelectedScore(fieldset) {
  const checked = fieldset.querySelector('input:checked');
  return checked ? Number(checked.value) : 0;
}

function sendRating(attemptId, score) {
  return apiRequest(`/api/attempts/${attemptId}/rating`, { method: 'POST', body: { score } });
}

/**
 * Оценка для показа в тексте: 5 маленьких картинок звёзд (закрашенные и пустые).
 * Для экранного диктора внутри есть скрытый текст «4 из 5».
 */
function createStarIcons(score) {
  const wrapper = document.createElement('span');
  wrapper.className = 'star-icons';

  for (let i = 1; i <= MAX_SCORE; i += 1) {
    const icon = document.createElement('img');
    icon.src = i <= score ? STAR_FULL_ICON : STAR_EMPTY_ICON;
    icon.alt = '';
    wrapper.append(icon);
  }

  const text = document.createElement('span');
  text.className = 'visually-hidden';
  text.textContent = `${score} из ${MAX_SCORE}`;
  wrapper.append(text);
  return wrapper;
}
