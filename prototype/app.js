const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const STORAGE_KEY = 'baby-quebrei-v1';
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const shortMoney = new Intl.NumberFormat('pt-BR', { notation: 'compact', style: 'currency', currency: 'BRL', maximumFractionDigits: 1 });
const dateLabel = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });
const fullDateLabel = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

const pad = (value) => String(value).padStart(2, '0');
const localISO = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseISO = (value) => { const [year, month, day] = value.split('-').map(Number); return new Date(year, month - 1, day, 12); };
const addDays = (date, amount) => { const next = new Date(date); next.setDate(next.getDate() + amount); return next; };
const daysBetween = (a, b) => Math.max(0, Math.round((parseISO(b) - parseISO(a)) / 86400000));
const lastDay = (year, month) => new Date(year, month + 1, 0).getDate();
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const cents = (value) => Math.round(Number(value) || 0);
const formatMoney = (value) => money.format(cents(value) / 100);
const inputMoney = (value) => value ? (value / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
const parseMoney = (value) => {
  const raw = String(value || '').trim().replace(/R\$\s?/g, '').replace(/\s/g, '');
  if (!raw) return 0;
  const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  return Math.max(0, Math.round((Number(normalized.replace(/[^\d.-]/g, '')) || 0) * 100));
};

function defaultState() {
  return {
    version: 1,
    profile: { openingBalance: 0, anchorDate: localISO(), dailyBudget: 0, minimumReserve: 0, closingDay: 31 },
    transactions: [],
    recurrences: [],
    deletedTransactions: []
  };
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved?.version === 1) return { ...defaultState(), ...saved, profile: { ...defaultState().profile, ...saved.profile } };
    const legacy = JSON.parse(localStorage.getItem('clareza-financas') || 'null');
    if (legacy?.salary || legacy?.expenses?.length) {
      const migrated = defaultState();
      if (legacy.salary) migrated.recurrences.push({ id: uid(), type: 'income', description: 'Salário', amount: Math.round(legacy.salary * 100), day: new Date().getDate(), startMonth: localISO().slice(0, 7), active: true, createdAt: new Date().toISOString() });
      legacy.expenses?.forEach((item) => migrated.recurrences.push({ id: uid(), type: 'expense', description: item.name, amount: Math.round(item.value * 100), day: 5, startMonth: localISO().slice(0, 7), active: true, createdAt: new Date().toISOString() }));
      return migrated;
    }
  } catch (error) { console.warn('Não foi possível ler os dados salvos.', error); }
  return defaultState();
}

let state = loadState();
let activeView = 'today';
let quickType = 'expense';
let selectedMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12);
let selectedYear = new Date().getFullYear();

const persist = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

function occurrenceDate(recurrence, year, month) {
  const day = Math.min(Number(recurrence.day), lastDay(year, month));
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function financialPeriod(year, month) {
  const closeDay = Math.min(31, Math.max(1, Number(state.profile.closingDay) || 31));
  const end = new Date(year, month, Math.min(closeDay, lastDay(year, month)), 12);
  const previousMonth = new Date(year, month - 1, 1, 12);
  const previousEnd = new Date(previousMonth.getFullYear(), previousMonth.getMonth(), Math.min(closeDay, lastDay(previousMonth.getFullYear(), previousMonth.getMonth())), 12);
  const start = addDays(previousEnd, 1);
  return { start, end, startISO: localISO(start), endISO: localISO(end) };
}

function currentFinancialPeriod(referenceISO = localISO()) {
  const reference = parseISO(referenceISO); let year = reference.getFullYear(); let month = reference.getMonth();
  let period = financialPeriod(year, month);
  if (referenceISO > period.endISO) { month += 1; if (month > 11) { month = 0; year += 1; } period = financialPeriod(year, month); }
  return period;
}

function expandRecurrences(fromISO, toISO) {
  const from = parseISO(fromISO); const to = parseISO(toISO); const occurrences = [];
  const cursor = new Date(from.getFullYear(), from.getMonth(), 1, 12);
  const end = new Date(to.getFullYear(), to.getMonth(), 1, 12);
  while (cursor <= end) {
    state.recurrences.filter((item) => item.active !== false).forEach((item) => {
      const date = occurrenceDate(item, cursor.getFullYear(), cursor.getMonth());
      if (date >= fromISO && date <= toISO && date.slice(0, 7) >= item.startMonth && (!item.endMonth || date.slice(0, 7) <= item.endMonth)) {
        const realized = state.transactions.some((tx) => tx.recurrenceId === item.id && tx.date === date);
        if (!realized) occurrences.push({ ...item, id: `occ-${item.id}-${date}`, recurrenceId: item.id, date, status: 'planned', source: 'recurrence' });
      }
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return occurrences;
}

function eventsBetween(fromISO, toISO) {
  return [...state.transactions.filter((tx) => tx.date >= fromISO && tx.date <= toISO), ...expandRecurrences(fromISO, toISO)]
    .sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

function actualBalanceToday() {
  const today = localISO();
  return state.profile.openingBalance + state.transactions
    .filter((tx) => tx.status === 'realized' && tx.date >= state.profile.anchorDate && tx.date <= today)
    .reduce((sum, tx) => sum + (tx.type === 'income' ? tx.amount : -tx.amount), 0);
}

function buildProjection(days = 550) {
  const today = localISO(); const endISO = localISO(addDays(parseISO(today), days));
  const events = eventsBetween(today, endISO); const byDate = new Map();
  events.forEach((event) => { if (!byDate.has(event.date)) byDate.set(event.date, []); byDate.get(event.date).push(event); });
  let balance = actualBalanceToday(); const rows = [];
  for (let date = parseISO(today), index = 0; index <= days; date = addDays(date, 1), index += 1) {
    const iso = localISO(date); const dayEvents = byDate.get(iso) || [];
    const income = dayEvents.filter((e) => e.type === 'income').reduce((sum, e) => sum + e.amount, 0);
    const expenses = dayEvents.filter((e) => e.type === 'expense').reduce((sum, e) => sum + e.amount, 0);
    const variableBudget = index === 0 ? 0 : state.profile.dailyBudget;
    if (index > 0) balance += income - expenses - variableBudget;
    rows.push({ date: iso, balance, income, expenses, variableBudget, events: dayEvents, realized: iso <= today });
  }
  return rows;
}

function nextPrimaryIncome(projection) {
  const today = localISO();
  const candidates = projection.flatMap((row) => row.events.filter((event) => event.type === 'income' && row.date > today).map((event) => ({ ...event, date: row.date })));
  return candidates.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount)[0] || null;
}

function calculateGuidance() {
  const projection = buildProjection(); const today = localISO(); const current = actualBalanceToday(); const nextIncome = nextPrimaryIncome(projection);
  const boundary = nextIncome?.date || localISO(addDays(parseISO(today), 30));
  const untilIncome = projection.filter((row) => row.date > today && row.date <= boundary);
  const knownExpenses = untilIncome.reduce((sum, row) => sum + row.expenses, 0);
  const incomeBeforeBoundary = untilIncome.filter((row) => row.date < boundary).reduce((sum, row) => sum + row.income, 0);
  const days = Math.max(1, daysBetween(today, boundary));
  const available = current + incomeBeforeBoundary - knownExpenses - state.profile.minimumReserve;
  const sustainableDaily = Math.max(0, Math.floor(available / days));
  const reference = state.profile.dailyBudget > 0 ? Math.min(state.profile.dailyBudget, sustainableDaily || state.profile.dailyBudget) : sustainableDaily;
  const safeBalance = current - knownExpenses - (state.profile.dailyBudget * days) - state.profile.minimumReserve;
  return { projection, today, current, nextIncome, boundary, days, knownExpenses, sustainableDaily, reference, safeBalance };
}

function showToast(message) {
  const toast = $('#toast'); toast.textContent = message; toast.classList.add('show');
  clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove('show'), 2200);
}

function renderToday() {
  const guide = calculateGuidance(); const todayEvents = state.transactions.filter((tx) => tx.date === guide.today && tx.status === 'realized');
  const spent = todayEvents.filter((tx) => tx.type === 'expense').reduce((sum, tx) => sum + tx.amount, 0);
  const currentPeriod = currentFinancialPeriod(guide.today);
  const endMonthRow = guide.projection.find((row) => row.date === currentPeriod.endISO) || guide.projection[0];
  $('#todayDate').textContent = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }).format(new Date()).toUpperCase();
  $('#safeBalance').textContent = formatMoney(guide.safeBalance);
  $('#safeBalance').classList.toggle('negative', guide.safeBalance < 0);
  $('#currentBalance').textContent = formatMoney(guide.current);
  $('#spentToday').textContent = formatMoney(spent);
  $('#todayLimit').textContent = formatMoney(guide.reference);
  $('#monthEndBalance').textContent = formatMoney(endMonthRow.balance);
  $('#nextIncome').textContent = guide.nextIncome ? `${dateLabel.format(parseISO(guide.nextIncome.date))} · ${formatMoney(guide.nextIncome.amount)}` : 'Não cadastrada';
  $('#todayLimitNote').textContent = guide.nextIncome ? `${guide.days} dias até ${guide.nextIncome.description.toLowerCase()}.` : 'Baseada nos próximos 30 dias.';
  if (!state.profile.openingBalance && !state.recurrences.length) {
    $('#todayHeadline').textContent = 'Comece pelo saldo atual, sua renda e as despesas que se repetem.';
    $('#safeBalanceNote').textContent = 'Abra as configurações para definir seu ponto de partida.';
  } else if (guide.safeBalance < 0) {
    const negative = guide.projection.find((row) => row.balance < 0);
    $('#todayHeadline').textContent = negative ? `No ritmo planejado, o saldo fica negativo em ${fullDateLabel.format(parseISO(negative.date))}.` : 'Seu saldo seguro está abaixo da reserva desejada.';
    $('#safeBalanceNote').textContent = 'Revise o orçamento diário ou uma despesa antes da próxima renda.';
  } else {
    $('#todayHeadline').textContent = `Você tem margem até ${guide.nextIncome ? fullDateLabel.format(parseISO(guide.nextIncome.date)) : 'os próximos 30 dias'}.`;
    $('#safeBalanceNote').textContent = 'Depois das despesas conhecidas, consumo diário e reserva mínima.';
  }
  renderUpcoming(guide);
}

function renderUpcoming(guide) {
  const list = $('#upcomingList'); const future = eventsBetween(guide.today, localISO(addDays(parseISO(guide.today), 45))).filter((event) => event.date >= guide.today).slice(0, 7);
  if (!future.length) { list.innerHTML = '<div class="empty-row"><span></span><p>Nenhuma movimentação prevista nos próximos 45 dias.</p></div>'; return; }
  list.innerHTML = future.map((event) => `<article class="timeline-row"><time>${event.date === guide.today ? 'Hoje' : dateLabel.format(parseISO(event.date))}</time><div><strong>${escapeHTML(event.description)}</strong><span>${event.status === 'planned' ? 'Prevista' : 'Realizada'}</span></div><b class="${event.type}">${event.type === 'expense' ? '−' : '+'}${formatMoney(event.amount)}</b></article>`).join('');
}

function monthData(year, month) {
  const period = financialPeriod(year, month); const from = period.startISO; const to = period.endISO; const today = localISO();
  const projection = buildProjection(650); const rows = projection.filter((row) => row.date >= from && row.date <= to);
  const events = eventsBetween(from, to);
  const realizedExpenses = state.transactions.filter((tx) => tx.type === 'expense' && tx.status === 'realized' && tx.date >= from && tx.date <= to).reduce((sum, tx) => sum + tx.amount, 0);
  const elapsed = Math.max(1, today >= from && today <= to ? daysBetween(from, today) + 1 : daysBetween(from, to) + 1);
  return {
    from, to, period, rows, events,
    income: events.filter((e) => e.type === 'income').reduce((sum, e) => sum + e.amount, 0),
    knownExpenses: events.filter((e) => e.type === 'expense').reduce((sum, e) => sum + e.amount, 0),
    dailyBudget: state.profile.dailyBudget * rows.filter((r) => r.date > today).length,
    average: Math.round(realizedExpenses / elapsed),
    closing: rows.at(-1)?.balance ?? actualBalanceToday()
  };
}

function renderMonth() {
  const year = selectedMonth.getFullYear(); const month = selectedMonth.getMonth(); const data = monthData(year, month);
  $('#monthTitle').textContent = `Ciclo até ${dateLabel.format(data.period.end)}`;
  $('#monthProjected').textContent = formatMoney(data.closing); $('#monthProjected').classList.toggle('negative', data.closing < 0);
  $('#monthIncome').textContent = formatMoney(data.income); $('#monthKnownExpenses').textContent = formatMoney(data.knownExpenses);
  $('#monthDailyBudget').textContent = formatMoney(data.dailyBudget); $('#monthAverage').textContent = formatMoney(data.average);
  const rangeText = `${dateLabel.format(data.period.start)} a ${fullDateLabel.format(data.period.end)}`;
  $('#monthMessage').textContent = data.closing < 0 ? `${rangeText}. O ciclo termina abaixo de zero no cenário atual.` : `${rangeText}. Saldo após movimentos conhecidos e orçamento cotidiano.`;
  const grid = $('#monthCalendar'); const firstWeekday = data.period.start.getDay(); const today = localISO(); const eventsByDate = new Map();
  data.events.forEach((event) => { if (!eventsByDate.has(event.date)) eventsByDate.set(event.date, []); eventsByDate.get(event.date).push(event); });
  const cells = Array(firstWeekday).fill('<div class="calendar-day blank"></div>');
  const periodDays = daysBetween(data.from, data.to) + 1;
  for (let index = 0; index < periodDays; index += 1) {
    const date = addDays(data.period.start, index); const day = date.getDate(); const iso = localISO(date); const events = eventsByDate.get(iso) || [];
    const net = events.reduce((sum, e) => sum + (e.type === 'income' ? e.amount : -e.amount), 0);
    const dayTitle = day === 1 || index === 0 ? `${day} ${new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(date).replace('.', '')}` : day;
    cells.push(`<button class="calendar-day ${iso === today ? 'today' : ''}" data-date="${iso}"><span>${dayTitle}</span>${events.length ? `<strong class="${net < 0 ? 'expense' : 'income'}">${net < 0 ? '−' : '+'}${formatMoney(Math.abs(net))}</strong><i>${events.length} movimento${events.length > 1 ? 's' : ''}</i>` : '<i>Sem eventos</i>'}</button>`);
  }
  grid.innerHTML = cells.join('');
}

function projectionForYear(year) {
  const projection = buildProjection(650); return projection.filter((row) => row.date.startsWith(String(year)));
}

function renderYear() {
  const select = $('#yearSelect'); if (!select.options.length) {
    const now = new Date().getFullYear(); for (let year = now; year <= now + 2; year += 1) select.add(new Option(String(year), String(year)));
  }
  select.value = String(selectedYear); const rows = projectionForYear(selectedYear);
  const lowest = rows.reduce((min, row) => !min || row.balance < min.balance ? row : min, null);
  $('#yearLowest').textContent = formatMoney(lowest?.balance || 0); $('#yearLowest').classList.toggle('negative', (lowest?.balance || 0) < 0);
  $('#yearLowestDate').textContent = lowest ? fullDateLabel.format(parseISO(lowest.date)) : 'Sem projeção disponível';
  const negative = rows.find((row) => row.balance < 0); $('#riskDot').classList.toggle('danger', Boolean(negative));
  $('#yearRisk').textContent = negative ? `Primeiro saldo negativo previsto em ${fullDateLabel.format(parseISO(negative.date))}.` : 'Nenhum saldo negativo previsto neste ano.';
  renderChart(rows); renderYearMonths(rows);
}

function renderChart(rows) {
  const svg = $('#yearChart'); if (!rows.length) { svg.innerHTML = '<text x="600" y="190" text-anchor="middle">Sem dados para este ano</text>'; return; }
  const width = 1200, height = 390, padding = { top: 30, right: 30, bottom: 42, left: 78 };
  const values = rows.map((row) => row.balance); let min = Math.min(0, ...values), max = Math.max(0, ...values); if (min === max) max += 10000;
  const range = max - min; min -= range * .1; max += range * .1;
  const x = (index) => padding.left + (index / Math.max(1, rows.length - 1)) * (width - padding.left - padding.right);
  const y = (value) => padding.top + ((max - value) / (max - min)) * (height - padding.top - padding.bottom);
  const points = rows.map((row, index) => `${x(index).toFixed(1)},${y(row.balance).toFixed(1)}`).join(' ');
  const zeroY = y(0); const monthTicks = rows.map((row, index) => ({ row, index })).filter(({ row }) => row.date.endsWith('-01'));
  const grid = [0, .25, .5, .75, 1].map((ratio) => { const value = max - ((max - min) * ratio); const py = y(value); return `<line x1="${padding.left}" y1="${py}" x2="${width - padding.right}" y2="${py}" class="chart-grid"/><text x="${padding.left - 12}" y="${py + 4}" text-anchor="end" class="chart-axis">${shortMoney.format(value / 100)}</text>`; }).join('');
  const months = monthTicks.map(({ row, index }) => `<text x="${x(index)}" y="${height - 12}" text-anchor="middle" class="chart-axis">${new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(parseISO(row.date)).replace('.', '')}</text>`).join('');
  svg.innerHTML = `${grid}<rect x="${padding.left}" y="${zeroY}" width="${width - padding.left - padding.right}" height="${Math.max(0, height - padding.bottom - zeroY)}" class="negative-zone"/><line x1="${padding.left}" y1="${zeroY}" x2="${width - padding.right}" y2="${zeroY}" class="zero-line"/><polyline points="${points}" class="balance-line"/>${months}<rect class="chart-hit" x="${padding.left}" y="${padding.top}" width="${width - padding.left - padding.right}" height="${height - padding.top - padding.bottom}" fill="transparent"/>`;
  const hit = $('.chart-hit', svg); hit.addEventListener('mousemove', (event) => {
    const rect = svg.getBoundingClientRect(); const mouseX = ((event.clientX - rect.left) / rect.width) * width;
    const index = Math.max(0, Math.min(rows.length - 1, Math.round(((mouseX - padding.left) / (width - padding.left - padding.right)) * (rows.length - 1)))); const row = rows[index];
    const tooltip = $('#chartTooltip'); tooltip.innerHTML = `<span>${fullDateLabel.format(parseISO(row.date))}</span><strong>${formatMoney(row.balance)}</strong>`; tooltip.style.left = `${Math.min(rect.width - 150, Math.max(5, event.clientX - rect.left + 12))}px`; tooltip.style.top = `${Math.max(8, event.clientY - rect.top - 65)}px`; tooltip.classList.add('show');
  }); hit.addEventListener('mouseleave', () => $('#chartTooltip').classList.remove('show'));
}

function renderYearMonths(rows) {
  const target = $('#yearMonthTable'); const months = [];
  for (let month = 0; month < 12; month += 1) {
    const monthRows = rows.filter((row) => parseISO(row.date).getMonth() === month); const from = `${selectedYear}-${pad(month + 1)}-01`; const to = `${selectedYear}-${pad(month + 1)}-${lastDay(selectedYear, month)}`; const events = eventsBetween(from, to);
    months.push({ month, income: events.filter((e) => e.type === 'income').reduce((s, e) => s + e.amount, 0), expense: events.filter((e) => e.type === 'expense').reduce((s, e) => s + e.amount, 0) + monthRows.reduce((s, r) => s + r.variableBudget, 0), closing: monthRows.at(-1)?.balance });
  }
  target.innerHTML = `<div class="year-row year-header"><span>Mês</span><span>Entradas</span><span>Saídas projetadas</span><span>Saldo final</span></div>${months.map((item) => `<button class="year-row" data-month="${item.month}"><strong>${capitalize(new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date(selectedYear, item.month, 1)))}</strong><span class="income">${formatMoney(item.income)}</span><span>${formatMoney(item.expense)}</span><b class="${item.closing < 0 ? 'negative' : ''}">${item.closing == null ? '—' : formatMoney(item.closing)}</b></button>`).join('')}`;
  $$('[data-month]', target).forEach((button) => button.addEventListener('click', () => { selectedMonth = new Date(selectedYear, Number(button.dataset.month), 1, 12); switchView('month'); }));
}

function renderTransactions() {
  const query = $('#transactionSearch').value.trim().toLocaleLowerCase('pt-BR'); const filter = $('#transactionTypeFilter').value;
  const items = [...state.transactions].filter((tx) => (filter === 'all' || tx.type === filter) && (!query || tx.description.toLocaleLowerCase('pt-BR').includes(query))).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  $('#transactionsList').innerHTML = items.length ? items.map((tx) => `<article class="transaction-row"><time>${dateLabel.format(parseISO(tx.date))}<small>${parseISO(tx.date).getFullYear()}</small></time><div><strong>${escapeHTML(tx.description || (tx.type === 'expense' ? 'Saída' : 'Entrada'))}</strong><span>${tx.status === 'realized' ? 'Realizada' : 'Prevista'}</span></div><b class="${tx.type}">${tx.type === 'expense' ? '−' : '+'}${formatMoney(tx.amount)}</b><button class="delete-btn" data-delete-transaction="${tx.id}" aria-label="Excluir movimentação">×</button></article>`).join('') : '<div class="empty-row"><span></span><p>Nenhuma movimentação encontrada.</p></div>';
  $$('[data-delete-transaction]').forEach((button) => button.addEventListener('click', () => deleteTransaction(button.dataset.deleteTransaction)));
  renderRecurrences();
}

function renderRecurrences() {
  $('#recurringList').innerHTML = state.recurrences.length ? state.recurrences.map((item) => `<article class="recurring-row"><span class="recurring-icon">↻</span><div><strong>${escapeHTML(item.description)}</strong><small>Todo dia ${item.day} · desde ${item.startMonth.split('-').reverse().join('/')}</small></div><b class="${item.type}">${item.type === 'expense' ? '−' : '+'}${formatMoney(item.amount)}</b><button class="delete-btn" data-delete-recurring="${item.id}" aria-label="Excluir recorrência">×</button></article>`).join('') : '<div class="empty-row"><span></span><p>Nenhuma recorrência cadastrada.</p></div>';
  $$('[data-delete-recurring]').forEach((button) => button.addEventListener('click', () => { state.recurrences = state.recurrences.filter((item) => item.id !== button.dataset.deleteRecurring); persist(); renderAll(); showToast('Recorrência removida'); }));
}

function deleteTransaction(id) {
  const found = state.transactions.find((tx) => tx.id === id); if (!found) return;
  state.deletedTransactions.push({ ...found, deletedAt: new Date().toISOString() }); state.transactions = state.transactions.filter((tx) => tx.id !== id); persist(); renderAll(); showToast('Movimentação removida');
}

function escapeHTML(value = '') { const node = document.createElement('span'); node.textContent = value; return node.innerHTML; }
function capitalize(value) { return value.charAt(0).toUpperCase() + value.slice(1); }

function renderSettings() {
  $('#settingBalance').value = inputMoney(state.profile.openingBalance); $('#settingDailyBudget').value = inputMoney(state.profile.dailyBudget); $('#settingReserve').value = inputMoney(state.profile.minimumReserve); $('#settingClosingDay').value = state.profile.closingDay || 31; updateClosingPreview();
}

function updateClosingPreview() {
  const field = $('#settingClosingDay'); if (!field) return;
  const original = state.profile.closingDay; state.profile.closingDay = Math.min(31, Math.max(1, Number(field.value) || 31));
  const period = currentFinancialPeriod(); $('#closingPreview').textContent = `Seu ciclo atual vai de ${dateLabel.format(period.start)} até ${fullDateLabel.format(period.end)}.`;
  state.profile.closingDay = original;
}

function renderAll() { renderToday(); renderMonth(); renderYear(); renderTransactions(); renderSettings(); }

function switchView(view) {
  activeView = view; $$('.nav-btn').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
  $$('[data-view-panel]').forEach((panel) => panel.classList.toggle('active', panel.dataset.viewPanel === view)); window.scrollTo({ top: 0, behavior: 'smooth' });
  if (view === 'year') renderYear(); if (view === 'month') renderMonth(); if (view === 'transactions') renderTransactions();
}

function openDrawer(id) { $$('.drawer').forEach((drawer) => { drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); }); const drawer = $(`#${id}`); drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false'); $('#backdrop').classList.add('show'); }
function closeDrawers() { $$('.drawer').forEach((drawer) => { drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); }); $('#backdrop').classList.remove('show'); }

$$('.nav-btn').forEach((button) => button.addEventListener('click', () => switchView(button.dataset.view)));
$$('.type-btn').forEach((button) => button.addEventListener('click', () => { quickType = button.dataset.type; $$('.type-btn').forEach((item) => item.classList.toggle('active', item === button)); }));
$('#settingsBtn').addEventListener('click', () => openDrawer('settingsDrawer')); $('#openRecurringBtn').addEventListener('click', () => openDrawer('recurringDrawer'));
$$('[data-close]').forEach((button) => button.addEventListener('click', closeDrawers)); $('#backdrop').addEventListener('click', closeDrawers);

$('#quickForm').addEventListener('submit', (event) => {
  event.preventDefault(); const amount = parseMoney($('#quickAmount').value); if (!amount) return showToast('Informe um valor válido');
  state.transactions.push({ id: uid(), type: quickType, status: 'realized', amount, date: $('#quickDate').value, description: $('#quickDescription').value.trim() || (quickType === 'expense' ? 'Saída rápida' : 'Entrada rápida'), createdAt: new Date().toISOString() });
  persist(); event.target.reset(); $('#quickDate').value = localISO(); renderAll(); showToast('Movimentação registrada');
});

$('#settingsForm').addEventListener('submit', (event) => {
  event.preventDefault(); state.profile.openingBalance = parseMoney($('#settingBalance').value); state.profile.dailyBudget = parseMoney($('#settingDailyBudget').value); state.profile.minimumReserve = parseMoney($('#settingReserve').value); state.profile.closingDay = Math.min(31, Math.max(1, Number($('#settingClosingDay').value) || 31)); state.profile.anchorDate = localISO(); persist(); closeDrawers(); renderAll(); showToast('Planejamento atualizado');
});
$('#settingClosingDay').addEventListener('input', updateClosingPreview);

$('#recurringForm').addEventListener('submit', (event) => {
  event.preventDefault(); const amount = parseMoney($('#recurringAmount').value); if (!amount) return showToast('Informe um valor válido');
  state.recurrences.push({ id: uid(), type: $('#recurringType').value, description: $('#recurringDescription').value.trim(), amount, day: Math.min(31, Math.max(1, Number($('#recurringDay').value))), startMonth: $('#recurringStart').value, active: true, createdAt: new Date().toISOString() });
  persist(); event.target.reset(); $('#recurringStart').value = localISO().slice(0, 7); closeDrawers(); renderAll(); showToast('Recorrência criada');
});

$('#prevMonth').addEventListener('click', () => { selectedMonth.setMonth(selectedMonth.getMonth() - 1); renderMonth(); });
$('#nextMonth').addEventListener('click', () => { selectedMonth.setMonth(selectedMonth.getMonth() + 1); renderMonth(); });
$('#currentMonth').addEventListener('click', () => { selectedMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12); renderMonth(); });
$('#yearSelect').addEventListener('change', (event) => { selectedYear = Number(event.target.value); renderYear(); });
$('#transactionSearch').addEventListener('input', renderTransactions); $('#transactionTypeFilter').addEventListener('change', renderTransactions);

$('#exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `baby-quebrei-backup-${localISO()}.json`; link.click(); URL.revokeObjectURL(link.href); showToast('Backup exportado');
});
$('#importInput').addEventListener('change', async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try { const imported = JSON.parse(await file.text()); if (imported.version !== 1 || !imported.profile || !Array.isArray(imported.transactions)) throw new Error(); state = imported; persist(); closeDrawers(); renderAll(); showToast('Backup restaurado'); } catch { showToast('Este arquivo não é um backup válido'); } event.target.value = '';
});
$('#resetBtn').addEventListener('click', () => { if (confirm('Apagar todas as configurações e movimentações?')) { state = defaultState(); persist(); closeDrawers(); renderAll(); showToast('Todos os dados foram apagados'); } });

$('#quickDate').value = localISO(); $('#recurringStart').value = localISO().slice(0, 7);
renderAll();
