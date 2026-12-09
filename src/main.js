import './style.css';

const STORAGE_KEY = 'dayflow-state-v1';

const priorityRank = { high: 0, medium: 1, low: 2 };
const categoryMeta = {
  deep: { label: 'Deep Work', className: 'deep', color: '#8b6cff' },
  admin: { label: 'Admin', className: 'admin', color: '#f0a35d' },
  personal: { label: 'Personal', className: 'personal', color: '#52d6b3' },
  meeting: { label: 'Meeting', className: 'meeting', color: '#ff7b8f' },
  habit: { label: 'Habit', className: 'habit', color: '#52d6b3' }
};

const initialState = {
  settings: {
    dayStart: '07:30',
    dayEnd: '22:00',
    peakStart: '09:30',
    peakEnd: '12:00',
    habits: [
      { id: 'habit-workout', title: 'Morning movement', time: '07:30', duration: 45, enabled: true, icon: '↗' },
      { id: 'habit-lunch', title: 'Lunch away from desk', time: '13:00', duration: 60, enabled: true, icon: '◒' },
      { id: 'habit-winddown', title: 'Wind-down & reset', time: '21:15', duration: 45, enabled: true, icon: '☾' }
    ]
  },
  tasks: [
    { id: 'task-strategy', title: 'Finish Q4 strategy narrative', duration: 90, priority: 'high', category: 'deep', completed: false },
    { id: 'task-inbox', title: 'Clear priority inbox', duration: 30, priority: 'medium', category: 'admin', completed: false },
    { id: 'task-grocery', title: 'Order groceries for the week', duration: 30, priority: 'low', category: 'personal', completed: false },
    { id: 'task-review', title: 'Review research notes', duration: 45, priority: 'medium', category: 'deep', completed: false }
  ],
  events: [
    { id: 'event-sync', title: 'Design sync', time: '11:00', duration: 45, completed: false },
    { id: 'event-checkin', title: 'Team check-in', time: '15:30', duration: 30, completed: false }
  ],
  schedule: [],
  deferred: []
};

let state = loadState();
let activeEntry = 'task';
let toastTimer;

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function uid(prefix = 'item') { return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function minutes(time) { const [h, m] = time.split(':').map(Number); return h * 60 + m; }
function timeValue(total) { const safe = Math.max(0, Math.min(1439, Math.round(total))); return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`; }
function displayTime(time) { return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(2020, 0, 1, ...time.split(':').map(Number))); }
function displayDate() { return new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()); }
function nowMinutes() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function saveState() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved) return { ...clone(initialState), ...saved, settings: { ...initialState.settings, ...saved.settings } };
  } catch (error) { console.warn('Dayflow state could not be restored', error); }
  return clone(initialState);
}
function escapeHtml(value = '') { return value.replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char])); }
function priorityLabel(value) { return value === 'high' ? 'Must-do' : value === 'medium' ? 'Should-do' : 'Nice-to-have'; }
function categoryLabel(value) { return categoryMeta[value]?.label || value; }
function durationLabel(value) { return value >= 60 ? `${value / 60}h` : `${value}m`; }
function dayPhase() { const n = nowMinutes(); const pStart = minutes(state.settings.peakStart); const pEnd = minutes(state.settings.peakEnd); return n < pStart ? 'Build momentum' : n <= pEnd ? 'Peak focus window' : n < 17 * 60 ? 'Keep the pace' : 'Land the day softly'; }

function scheduleBlocks() {
  return [...state.schedule].sort((a, b) => a.start - b.start);
}
function allLockedBlocks() {
  const habits = state.settings.habits.filter(h => h.enabled).map(h => ({
    id: h.id, sourceId: h.id, type: 'habit', title: h.title, start: minutes(h.time), duration: h.duration,
    end: minutes(h.time) + h.duration, category: 'habit', completed: Boolean(h.completed), locked: true, icon: h.icon
  }));
  const events = state.events.map(e => ({
    id: e.id, sourceId: e.id, type: 'event', title: e.title, start: minutes(e.time), duration: Number(e.duration),
    end: minutes(e.time) + Number(e.duration), category: 'meeting', completed: Boolean(e.completed), locked: true
  }));
  return [...habits, ...events];
}
function overlaps(start, end, blocks) { return blocks.some(block => start < block.end && end > block.start); }
function slotsFor(blocks) {
  const start = minutes(state.settings.dayStart);
  const end = minutes(state.settings.dayEnd);
  const sorted = blocks.filter(b => b.end > start && b.start < end).sort((a, b) => a.start - b.start);
  const slots = [];
  let cursor = start;
  sorted.forEach(block => {
    const blockStart = Math.max(start, block.start);
    if (blockStart - cursor >= 15) slots.push({ start: cursor, end: blockStart });
    cursor = Math.max(cursor, block.end);
  });
  if (end - cursor >= 15) slots.push({ start: cursor, end });
  return slots;
}
function taskOrder() {
  return state.tasks.filter(task => !task.completed).sort((a, b) => {
    const priority = priorityRank[a.priority] - priorityRank[b.priority];
    if (priority !== 0) return priority;
    const deep = Number(b.category === 'deep') - Number(a.category === 'deep');
    if (deep !== 0) return deep;
    return b.duration - a.duration;
  });
}
function preferredSlots(slots, task) {
  const peakStart = minutes(state.settings.peakStart);
  const peakEnd = minutes(state.settings.peakEnd);
  const targeted = slots.filter(slot => slot.end > peakStart && slot.start < peakEnd);
  const general = slots.filter(slot => !targeted.includes(slot));
  if (task.priority === 'high' || task.category === 'deep') return [...targeted, ...general];
  return [...general, ...targeted];
}
function placeTask(task, blocks) {
  const buffer = blocks.length ? 10 : 0;
  const slots = preferredSlots(slotsFor(blocks), task);
  for (const slot of slots) {
    const start = slot.start + (blocks.some(block => block.end === slot.start) ? buffer : 0);
    if (slot.end - start >= task.duration) return { start, end: start + task.duration };
  }
  return null;
}
function autoBalance({ silent = false, remainingOnly = false } = {}) {
  const locked = allLockedBlocks();
  const existingCompleted = state.schedule.filter(block => block.completed && (!remainingOnly || block.start < nowMinutes()));
  const fixed = remainingOnly ? [...locked, ...existingCompleted] : [...locked];
  const scheduled = [...fixed];
  const nextSchedule = [...existingCompleted];
  const deferredIds = new Set();
  const tasks = taskOrder().filter(task => !remainingOnly || (task.scheduledStart == null || task.scheduledStart >= nowMinutes()));
  tasks.forEach(task => {
    const placement = placeTask(task, scheduled);
    if (placement) {
      const block = { id: task.id, sourceId: task.id, type: 'task', title: task.title, start: placement.start, end: placement.end, duration: task.duration, category: task.category, priority: task.priority, completed: Boolean(task.completed), locked: false };
      scheduled.push(block);
      nextSchedule.push(block);
      task.scheduledStart = timeValue(placement.start);
      task.scheduledEnd = timeValue(placement.end);
    } else {
      deferredIds.add(task.id);
      task.scheduledStart = null;
      task.scheduledEnd = null;
    }
  });
  if (!remainingOnly) {
    state.schedule = [...nextSchedule, ...locked].filter((block, index, list) => list.findIndex(item => item.id === block.id) === index);
  } else {
    const beforeNow = state.schedule.filter(block => block.start < nowMinutes() && block.completed);
    state.schedule = [...beforeNow, ...nextSchedule, ...locked].filter((block, index, list) => list.findIndex(item => item.id === block.id) === index);
  }
  state.deferred = state.tasks.filter(task => deferredIds.has(task.id));
  saveState();
  render();
  if (!silent) showToast(remainingOnly ? 'Remaining day re-balanced' : 'Your day has been re-balanced');
}
function blockForTask(taskId) { return state.schedule.find(block => block.sourceId === taskId || block.id === taskId); }

function setCompleted(block, completed) {
  const task = state.tasks.find(item => item.id === block.sourceId);
  const event = state.events.find(item => item.id === block.sourceId);
  const habit = state.settings.habits.find(item => item.id === block.sourceId);
  if (task) task.completed = completed;
  if (event) event.completed = completed;
  if (habit) habit.completed = completed;
  const scheduled = state.schedule.find(item => item.id === block.id);
  if (scheduled) scheduled.completed = completed;
  saveState(); render();
}
function deleteItem(block) {
  if (block.type === 'task') state.tasks = state.tasks.filter(item => item.id !== block.sourceId);
  if (block.type === 'event') state.events = state.events.filter(item => item.id !== block.sourceId);
  if (block.type === 'habit') state.settings.habits = state.settings.habits.filter(item => item.id !== block.sourceId);
  state.schedule = state.schedule.filter(item => item.id !== block.id && item.sourceId !== block.sourceId);
  state.deferred = state.deferred.filter(item => item.id !== block.sourceId);
  saveState(); render(); showToast('Removed from your day');
}
function editStart(block, value) {
  const start = minutes(value);
  const task = state.tasks.find(item => item.id === block.sourceId);
  const event = state.events.find(item => item.id === block.sourceId);
  const habit = state.settings.habits.find(item => item.id === block.sourceId);
  if (task) { task.scheduledStart = value; task.scheduledEnd = timeValue(start + task.duration); }
  if (event) event.time = value;
  if (habit) habit.time = value;
  const scheduled = state.schedule.find(item => item.id === block.id);
  if (scheduled) { scheduled.start = start; scheduled.end = start + scheduled.duration; }
  saveState(); render();
}

function appTemplate() {
  return `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand-row"><div class="brand-mark"><span></span><span></span><span></span></div><span class="brand-name">dayflow</span><span class="beta-badge">BETA</span></div>
        <div class="sidebar-date"><span class="eyebrow">Today</span><strong>${displayDate()}</strong><span class="live-dot"><i></i> autosaved</span></div>
        <div class="focus-card"><div class="focus-top"><span class="eyebrow">Your rhythm</span><span class="spark">✦</span></div><strong>${dayPhase()}</strong><p>Peak energy <b>${displayTime(state.settings.peakStart)}–${displayTime(state.settings.peakEnd)}</b></p><div class="mini-meter"><span style="width:${Math.min(100, Math.max(10, ((nowMinutes() - minutes(state.settings.dayStart)) / (minutes(state.settings.dayEnd) - minutes(state.settings.dayStart))) * 100))}%"></span></div></div>
        <div class="entry-card">
          <div class="section-heading"><div><span class="eyebrow">Quick capture</span><strong>Add to today</strong></div><span class="shortcut">⌘K</span></div>
          <div class="entry-tabs"><button class="entry-tab ${activeEntry === 'task' ? 'active' : ''}" data-entry="task">Task</button><button class="entry-tab ${activeEntry === 'event' ? 'active' : ''}" data-entry="event">Fixed event</button></div>
          <form id="entryForm" class="entry-form">
            <label class="field-label">Title<input name="title" required placeholder="What needs your attention?" /></label>
            ${activeEntry === 'task' ? `
              <div class="field-row"><label class="field-label">Estimate<select name="duration"><option value="15">15m</option><option value="30" selected>30m</option><option value="45">45m</option><option value="60">1h</option><option value="90">1.5h</option><option value="120">2h</option></select></label><label class="field-label">Priority<select name="priority"><option value="high">Must-do</option><option value="medium" selected>Should-do</option><option value="low">Nice-to-have</option></select></label></div>
              <label class="field-label">Category<select name="category"><option value="deep">Deep Work</option><option value="admin">Admin</option><option value="personal">Personal</option></select></label>
            ` : `
              <div class="field-row"><label class="field-label">Starts<input name="time" type="time" value="${timeValue(Math.max(minutes(state.settings.dayStart), nowMinutes() + 30))}" required /></label><label class="field-label">Duration<select name="duration"><option value="15">15m</option><option value="30" selected>30m</option><option value="45">45m</option><option value="60">1h</option><option value="90">1.5h</option><option value="120">2h</option></select></label></div>
            `}
            <button class="button primary full-width" type="submit"><span>＋</span> Add ${activeEntry === 'task' ? 'task' : 'event'}</button>
          </form>
        </div>
        <div class="deferred-card"><div class="section-heading"><div><span class="eyebrow">Overflow triage</span><strong>Deferred / Tomorrow</strong></div><span class="count-pill">${state.deferred.length}</span></div>${state.deferred.length ? `<div class="deferred-list">${state.deferred.map(task => `<div class="deferred-item"><span class="task-dot ${categoryMeta[task.category]?.className}"></span><div><strong>${escapeHtml(task.title)}</strong><small>${durationLabel(task.duration)} · ${priorityLabel(task.priority)}</small></div><button class="restore-button" data-restore="${task.id}" aria-label="Restore ${escapeHtml(task.title)}">↗</button></div>`).join('')}</div>` : '<p class="empty-note">Nothing overflowing. Keep the margin.</p>'}</div>
        <button class="settings-link" id="openSettings"><span class="settings-gear">⚙</span> Day settings <span>↗</span></button>
      </aside>
      <main class="workspace">
        <header class="topbar"><div class="mobile-brand"><div class="brand-mark"><span></span><span></span><span></span></div><span>dayflow</span></div><div class="topbar-actions"><button class="text-button" id="exportButton">Export <span>↗</span></button><button class="icon-button notification" aria-label="Notifications">◎<i></i></button><button class="avatar" aria-label="Profile">SB</button></div></header>
        <section class="welcome-row"><div><p class="eyebrow">${new Intl.DateTimeFormat('en', { weekday: 'long' }).format(new Date())} / ${new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date())}</p><h1>Make space for <em>good work.</em></h1><p class="subhead">A calm plan for a full day. Adjust as you go.</p></div><div class="welcome-actions"><button class="button secondary" id="rebalanceButton"><span>↻</span> Re-balance remaining</button><button class="button primary glow" id="balanceButton"><span>✦</span> Auto-balance my day</button></div></section>
        <section class="overview-grid"><div class="progress-card"><div class="progress-copy"><span class="eyebrow">Daily progress</span><div class="progress-value"><strong>${progressPercent()}%</strong><span>${completedCount()} of ${totalCount()} blocks complete</span></div><div class="progress-bar"><span style="width:${progressPercent()}%"></span></div><p>${progressMessage()}</p></div><div class="progress-ring" style="--progress:${progressPercent() * 3.6}deg"><div><strong>${remainingMinutes()}</strong><span>min left</span></div></div></div><div class="stat-card"><span class="eyebrow">Focus capacity</span><strong>${formatHours(focusMinutes())}</strong><span>deep work planned</span><div class="stat-accent violet"></div></div><div class="stat-card"><span class="eyebrow">Open space</span><strong>${formatHours(openMinutes())}</strong><span>unallocated today</span><div class="stat-accent mint"></div></div></section>
        <section class="timeline-card"><div class="timeline-heading"><div><div class="title-line"><span class="live-pip"></span><h2>Today at a glance</h2></div><p>Fixed anchors first. Flexible work follows your energy.</p></div><div class="timeline-legend"><span><i class="legend-dot deep"></i>Deep work</span><span><i class="legend-dot admin"></i>Admin</span><span><i class="legend-dot personal"></i>Personal</span><span><i class="legend-dot meeting"></i>Meeting</span></div></div>${timelineTemplate()}</section>
      </main>
    </div>`;
}
function completedCount() { return state.schedule.filter(block => block.completed).length; }
function totalCount() { return state.schedule.length; }
function progressPercent() { return totalCount() ? Math.round(completedCount() / totalCount() * 100) : 0; }
function remainingMinutes() { return state.schedule.filter(block => !block.completed && block.end > nowMinutes()).reduce((sum, block) => sum + Math.max(0, block.end - Math.max(block.start, nowMinutes())), 0); }
function focusMinutes() { return state.schedule.filter(block => block.category === 'deep').reduce((sum, block) => sum + block.duration, 0); }
function openMinutes() { const span = minutes(state.settings.dayEnd) - minutes(state.settings.dayStart); return Math.max(0, span - state.schedule.reduce((sum, block) => sum + block.duration, 0) - Math.max(0, state.schedule.length - 1) * 10); }
function formatHours(value) { return value >= 60 ? `${Math.floor(value / 60)}h ${value % 60 ? `${value % 60}m` : ''}`.trim() : `${value}m`; }
function progressMessage() { const p = progressPercent(); return p === 100 ? 'You made it all the way through.' : p > 50 ? 'Past the halfway mark. Keep the pace gentle.' : 'One block at a time. Your plan has room.'; }
function timelineTemplate() {
  const start = minutes(state.settings.dayStart); const end = minutes(state.settings.dayEnd); const span = end - start; const hourCount = Math.ceil(span / 60); const blocks = scheduleBlocks(); const current = nowMinutes();
  const rows = Array.from({ length: hourCount + 1 }, (_, index) => { const value = start + index * 60; if (value > end) return ''; return `<div class="hour-row" style="top:${index * 80}px"><span>${displayTime(timeValue(value))}</span><div></div></div>`; }).join('');
  const currentLine = current >= start && current <= end ? `<div class="current-line" style="top:${Math.max(0, (current - start) / 60 * 80)}px"><span>now</span></div>` : '';
  const blockMarkup = blocks.map(block => {
    const meta = categoryMeta[block.category] || categoryMeta.admin; const top = (block.start - start) / 60 * 80; const height = Math.max(64, block.duration / 60 * 80); const done = block.completed ? 'done' : '';
    return `<article class="schedule-block ${meta.className} ${done} ${block.locked ? 'locked' : ''}" style="top:${top}px; min-height:${height}px"><div class="block-accent"></div><div class="block-main"><div class="block-topline"><span class="block-type">${block.type === 'habit' ? 'Habit' : block.type === 'event' ? 'Fixed event' : categoryLabel(block.category)}</span><span class="block-time-label">${displayTime(timeValue(block.start))} <span>·</span> ${durationLabel(block.duration)}</span></div><div class="block-title-row"><label class="check-wrap"><input type="checkbox" data-complete="${block.id}" ${block.completed ? 'checked' : ''}/><span class="checkmark"></span></label><strong>${escapeHtml(block.title)}</strong></div>${block.type === 'task' ? `<span class="priority-tag">${priorityLabel(block.priority)}</span>` : `<span class="lock-label">${block.locked ? 'locked anchor' : ''}</span>`}</div><div class="block-actions"><input type="time" class="block-time-input" value="${timeValue(block.start)}" data-time="${block.id}" aria-label="Adjust ${escapeHtml(block.title)} time"/><button class="delete-button" data-delete="${block.id}" aria-label="Delete ${escapeHtml(block.title)}">×</button></div></article>`;
  }).join('');
  return `<div class="timeline-scroll"><div class="timeline-canvas" style="height:${Math.max(640, hourCount * 80 + 24)}px"><div class="hours-column">${rows}</div><div class="blocks-column">${currentLine}${blockMarkup || '<div class="empty-timeline"><span>✦</span><strong>Your timeline is waiting.</strong><p>Add a task or auto-balance your day.</p></div>'}</div></div></div>`;
}
function render() {
  document.querySelector('#app').innerHTML = appTemplate();
  bindEvents();
}
function bindEvents() {
  document.querySelectorAll('[data-entry]').forEach(button => button.addEventListener('click', () => { activeEntry = button.dataset.entry; render(); }));
  document.querySelector('#entryForm')?.addEventListener('submit', handleEntrySubmit);
  document.querySelector('#balanceButton')?.addEventListener('click', () => autoBalance());
  document.querySelector('#rebalanceButton')?.addEventListener('click', () => autoBalance({ remainingOnly: true }));
  document.querySelector('#openSettings')?.addEventListener('click', openSettings);
  document.querySelector('#exportButton')?.addEventListener('click', exportSchedule);
  document.querySelectorAll('[data-complete]').forEach(input => input.addEventListener('change', () => { const block = state.schedule.find(item => item.id === input.dataset.complete); if (block) setCompleted(block, input.checked); }));
  document.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', () => { const block = state.schedule.find(item => item.id === button.dataset.delete); if (block) deleteItem(block); }));
  document.querySelectorAll('[data-time]').forEach(input => input.addEventListener('change', () => { const block = state.schedule.find(item => item.id === input.dataset.time); if (block) editStart(block, input.value); }));
  document.querySelectorAll('[data-restore]').forEach(button => button.addEventListener('click', () => { state.deferred = state.deferred.filter(item => item.id !== button.dataset.restore); saveState(); autoBalance(); showToast('Task restored to the plan'); }));
}
function handleEntrySubmit(event) {
  event.preventDefault(); const data = new FormData(event.currentTarget); const title = String(data.get('title')).trim(); if (!title) return;
  if (activeEntry === 'task') state.tasks.push({ id: uid('task'), title, duration: Number(data.get('duration')), priority: data.get('priority'), category: data.get('category'), completed: false });
  else state.events.push({ id: uid('event'), title, time: data.get('time'), duration: Number(data.get('duration')), completed: false });
  saveState(); autoBalance(); showToast(`${activeEntry === 'task' ? 'Task' : 'Event'} added to your day`);
}
function openSettings() {
  const dialog = document.querySelector('#settingsDialog'); const form = document.querySelector('#settingsForm');
  Object.entries(state.settings).forEach(([key, value]) => { if (form.elements[key]) form.elements[key].value = value; });
  document.querySelector('#habitSettings').innerHTML = state.settings.habits.map(habit => `<label class="habit-setting"><input type="checkbox" data-habit-enabled="${habit.id}" ${habit.enabled ? 'checked' : ''}/><span class="habit-icon">${habit.icon}</span><span><strong>${escapeHtml(habit.title)}</strong><small>${displayTime(habit.time)} · ${durationLabel(habit.duration)}</small></span><input class="habit-time" type="time" data-habit-time="${habit.id}" value="${habit.time}" /></label>`).join('');
  dialog.showModal();
  form.addEventListener('submit', handleSettingsSave, { once: true });
}
function handleSettingsSave(event) {
  if (event.submitter?.value !== 'save') return; event.preventDefault(); const form = event.currentTarget;
  state.settings.dayStart = form.elements.dayStart.value; state.settings.dayEnd = form.elements.dayEnd.value; state.settings.peakStart = form.elements.peakStart.value; state.settings.peakEnd = form.elements.peakEnd.value;
  state.settings.habits.forEach(habit => { const enabled = document.querySelector(`[data-habit-enabled="${habit.id}"]`); const time = document.querySelector(`[data-habit-time="${habit.id}"]`); if (enabled) habit.enabled = enabled.checked; if (time) habit.time = time.value; });
  document.querySelector('#settingsDialog').close(); saveState(); autoBalance({ silent: true }); showToast('Day settings saved');
}
function markdownSchedule() {
  const lines = [`# Dayflow — ${displayDate()}`, '', `**Day:** ${displayTime(state.settings.dayStart)}–${displayTime(state.settings.dayEnd)}  `, `**Peak energy:** ${displayTime(state.settings.peakStart)}–${displayTime(state.settings.peakEnd)}`, '', '## Schedule', ''];
  scheduleBlocks().forEach(block => lines.push(`- [${block.completed ? 'x' : ' '}] **${displayTime(timeValue(block.start))}–${displayTime(timeValue(block.end))}** — ${block.title} _(${block.type === 'task' ? categoryLabel(block.category) : categoryLabel(block.category)})_`));
  if (state.deferred.length) { lines.push('', '## Deferred / Tomorrow', ''); state.deferred.forEach(task => lines.push(`- ${task.title} — ${durationLabel(task.duration)} · ${priorityLabel(task.priority)}`)); }
  return lines.join('\n');
}
function exportSchedule() {
  const text = markdownSchedule(); navigator.clipboard?.writeText(text).then(() => showToast('Markdown copied to clipboard')).catch(() => downloadText(text));
}
function downloadText(text) { const blob = new Blob([text], { type: 'text/markdown' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'dayflow-schedule.md'; a.click(); URL.revokeObjectURL(url); showToast('Schedule exported as Markdown'); }
function showToast(message) { const toast = document.querySelector('#toast'); if (!toast) return; toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2600); }

if (!state.schedule.length) autoBalance({ silent: true }); else render();
setInterval(() => { const active = document.activeElement?.matches('input, select, textarea'); if (!active) render(); }, 60000);
