'use strict';

/**
 * Сводка за период: поля «С» и «По», карточки с цифрами и столбчатый график
 * «прохождения по дням». Используется на странице сводки сайта (stats.html)
 * и в личном кабинете (profile.js).
 *
 * График рисуется вручную как SVG: высота и положение столбиков задаются
 * атрибутами SVG (x, y, height), а цвета — классами из style.css.
 */

const DEFAULT_PERIOD_DAYS = 7;
const CHART_HEIGHT = 240;
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Дата в формате 'ГГГГ-ММ-ДД' после сдвига к московскому времени. */
function toISODate(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 'ГГГГ-ММ-ДД' переводит в 'ДД.ММ' для подписей графика. */
function formatShortDate(isoDate) {
  const [, month, day] = isoDate.split('-');
  return `${day}.${month}`;
}

function createStatCard(value, label, isWide = false) {
  const card = document.createElement('div');
  card.className = isWide ? 'stat-card stat-card-wide' : 'stat-card';

  const valueEl = document.createElement('strong');
  valueEl.textContent = value;
  const labelEl = document.createElement('span');
  labelEl.textContent = label;

  card.append(valueEl, labelEl);
  return card;
}

// График

function createSvgElement(tag, attributes) {
  const element = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
  return element;
}

function drawChart(container, days) {
  const width = container.clientWidth || 600;
  const padding = { top: 22, right: 8, bottom: 28, left: 30 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = CHART_HEIGHT - padding.top - padding.bottom;

  const total = days.reduce((sum, day) => sum + day.count, 0);
  const maxCount = Math.max(1, ...days.map((day) => day.count));
  const slotWidth = plotWidth / days.length;
  const barWidth = Math.max(2, slotWidth * 0.6);
  // Если дней много, подписываем не каждый день, чтобы подписи не налезали.
  const labelStep = Math.ceil(days.length / Math.max(1, Math.floor(plotWidth / 44)));

  const svg = createSvgElement('svg', {
    viewBox: `0 0 ${width} ${CHART_HEIGHT}`,
    width,
    height: CHART_HEIGHT,
    role: 'img',
    'aria-label': `Прохождения по дням: всего ${total} за ${days.length} дн.`,
  });

  // Горизонтальные линии сетки: 0, половина и максимум.
  [...new Set([0, Math.ceil(maxCount / 2), maxCount])].forEach((value) => {
    const y = padding.top + plotHeight - (value / maxCount) * plotHeight;
    svg.append(createSvgElement('line', {
      x1: padding.left, x2: width - padding.right, y1: y, y2: y, class: 'chart-grid',
    }));
    const label = createSvgElement('text', { x: padding.left - 6, y: y + 4, 'text-anchor': 'end', class: 'chart-text' });
    label.textContent = value;
    svg.append(label);
  });

  days.forEach((day, index) => {
    const barHeight = (day.count / maxCount) * plotHeight;
    const x = padding.left + index * slotWidth + (slotWidth - barWidth) / 2;
    const y = padding.top + plotHeight - barHeight;

    const bar = createSvgElement('rect', { x, y, width: barWidth, height: barHeight, rx: 4, class: 'chart-bar' });
    const tooltip = createSvgElement('title', {});
    tooltip.textContent = `${formatShortDate(day.date)}: ${day.count}`;
    bar.append(tooltip);
    svg.append(bar);

    if (day.count > 0 && barWidth >= 16) {
      const value = createSvgElement('text', { x: x + barWidth / 2, y: y - 5, 'text-anchor': 'middle', class: 'chart-text' });
      value.textContent = day.count;
      svg.append(value);
    }

    if (index % labelStep === 0) {
      const dateLabel = createSvgElement('text', {
        x: x + barWidth / 2, y: CHART_HEIGHT - 8, 'text-anchor': 'middle', class: 'chart-text',
      });
      dateLabel.textContent = formatShortDate(day.date);
      svg.append(dateLabel);
    }
  });

  container.replaceChildren(svg);
}

// Панель сводки

/**
 * Подключает панель сводки.
 * panel — секция с полями периода, .stats-grid и .chart-box;
 * url — адрес на сервере; buildCards(data) — массив карточек для .stats-grid.
 */
function initSummary(panel, url, buildCards) {
  const fromInput = panel.querySelector('[name="from"]');
  const toInput = panel.querySelector('[name="to"]');
  const errorEl = panel.querySelector('.period-error');
  const statusEl = panel.querySelector('.load-status');
  const cardsEl = panel.querySelector('.stats-grid');
  const chartBox = panel.querySelector('.chart-box');

  const today = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const weekAgo = new Date(today);
  weekAgo.setUTCDate(today.getUTCDate() - (DEFAULT_PERIOD_DAYS - 1));
  fromInput.value = toISODate(weekAgo);
  toInput.value = toISODate(today);

  let lastDays = [];
  let requestNumber = 0; // чтобы поздний ответ на старый запрос не затёр новый

  async function load() {
    errorEl.textContent = '';
    if (!fromInput.value || !toInput.value) {
      errorEl.textContent = 'Укажите обе даты периода';
      return;
    }
    if (fromInput.value > toInput.value) {
      errorEl.textContent = 'Начало периода не может быть позже конца';
      return;
    }

    requestNumber += 1;
    const thisRequest = requestNumber;
    statusEl.textContent = 'Загружаем сводку…';
    statusEl.classList.remove('is-error');
    statusEl.hidden = false;

    const params = new URLSearchParams({ from: fromInput.value, to: toInput.value });
    const result = await apiRequest(`${url}?${params}`);
    if (thisRequest !== requestNumber) return;

    if (!result.ok) {
      statusEl.textContent = getErrorMessage(result);
      statusEl.classList.add('is-error');
      return;
    }

    statusEl.hidden = true;
    cardsEl.replaceChildren(...buildCards(result.data));
    lastDays = result.data.days;
    drawChart(chartBox, lastDays);
  }

  fromInput.addEventListener('change', load);
  toInput.addEventListener('change', load);
  // При изменении ширины окна перерисовываем график под новый размер.
  window.addEventListener('resize', () => {
    if (lastDays.length > 0) drawChart(chartBox, lastDays);
  });

  load();
}

// Сводка по всему сайту (stats.html)

function buildSiteCards(data) {
  const averageRating = data.average_rating === null
    ? '—'
    : data.average_rating.toLocaleString('ru-RU');
  return [
    createStatCard(data.attempts, 'Прохождений за период'),
    createStatCard(data.surveys, 'Всего опросов в каталоге'),
    createStatCard(data.users, 'Всего пользователей'),
    createStatCard(averageRating, 'Средняя оценка'),
    createStatCard(data.top_survey ? data.top_survey.title : '—', 'Больше всего прохождений за период', true),
  ];
}

function initSiteSummary() {
  const panel = document.getElementById('site-summary');
  if (panel) initSummary(panel, '/api/stats', buildSiteCards);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSiteSummary);
} else {
  initSiteSummary();
}
