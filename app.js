// ---------- Storage ----------
// A single persistent list — tasks stick around until their deadline
// passes and the user deletes them (deadlines can span multiple days).
const STORAGE_KEY = 'reminder-tasks';

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveTasks(tasks) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

// ---------- Date helpers ----------
function pad(n) { return String(n).padStart(2, '0'); }

function atTime(d, h, m) {
  const copy = new Date(d);
  copy.setHours(h, m, 0, 0);
  return copy;
}

function addDays(d, days) {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

// Turn a preset key into an actual deadline Date, relative to now.
function presetToDeadline(preset) {
  const now = new Date();
  switch (preset) {
    case 'tonight':
      return atTime(now, 23, 59);
    case 'tomorrow-morning':
      return atTime(addDays(now, 1), 9, 0);
    case 'tomorrow-noon':
      return atTime(addDays(now, 1), 13, 0);
    case 'tomorrow-night':
      return atTime(addDays(now, 1), 21, 0);
    case '2days':
      return atTime(addDays(now, 2), 21, 0);
    case 'week':
      return atTime(addDays(now, 7), 21, 0);
    default:
      return atTime(now, 23, 59);
  }
}

function formatDeadline(deadline) {
  const d = new Date(deadline);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  const isTomorrow = d.toDateString() === tomorrow.toDateString();
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (sameDay) return `امروز ساعت ${time}`;
  if (isTomorrow) return `فردا ساعت ${time}`;
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ساعت ${time}`;
}

// ---------- Notifications ----------
function updateStatusUI() {
  const dot = document.getElementById('statusDot');
  const text = document.getElementById('statusText');
  const btn = document.getElementById('permBtn');
  if (!('Notification' in window)) {
    text.textContent = 'مرورگرت از نوتیف پشتیبانی نمی‌کنه';
    btn.style.display = 'none';
    return;
  }
  if (Notification.permission === 'granted') {
    dot.classList.add('on');
    text.textContent = 'نوتیف فعاله — این صفحه رو باز نگه دار';
    btn.style.display = 'none';
  } else if (Notification.permission === 'denied') {
    dot.classList.remove('on');
    text.textContent = 'نوتیف مسدود شده — از تنظیمات مرورگر فعالش کن';
    btn.style.display = 'none';
  } else {
    dot.classList.remove('on');
    text.textContent = 'برای یادآوری، نوتیف رو فعال کن';
    btn.style.display = 'inline-block';
  }
}

function requestPermission() {
  if (!('Notification' in window)) return;
  Notification.requestPermission().then(updateStatusUI);
}

function notify(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.ready.then(reg => {
      reg.showNotification(title, {
        body,
        icon: 'icon.svg',
        badge: 'icon.svg',
        dir: 'rtl',
        lang: 'fa',
        tag: `reminder-${Date.now()}`
      });
    });
  } else {
    new Notification(title, { body, icon: 'icon.svg', dir: 'rtl', lang: 'fa' });
  }
}

// ---------- Rendering ----------
function render() {
  const tasks = loadTasks();
  const list = document.getElementById('taskList');
  list.innerHTML = '';

  if (tasks.length === 0) {
    list.innerHTML = '<div class="empty">هنوز کاری اضافه نکردی. بگو چیکار داری، تا کِی مهلت داری و هر چند وقت یادت بندازم.</div>';
    return;
  }

  const now = new Date();
  tasks
    .slice()
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
    .forEach(task => {
      const deadline = new Date(task.deadline);
      const expired = deadline <= now;
      const el = document.createElement('div');
      el.className = 'task';
      el.innerHTML = `
        <div class="task-info">
          <div class="task-title">${escapeHtml(task.title)} ${expired ? '<span class="task-badge expired">سررسید شد</span>' : ''}</div>
          <div class="task-time">مهلت: ${formatDeadline(task.deadline)} · هر ${task.intervalHours} ساعت</div>
        </div>
        <button class="del-btn" data-id="${task.id}" title="حذف">×</button>
      `;
      list.appendChild(el);
    });

  list.querySelectorAll('.del-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const remaining = loadTasks().filter(t => t.id !== id);
      saveTasks(remaining);
      render();
    });
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ---------- Chip selection ----------
let selectedPreset = null;
let selectedInterval = null;

document.querySelectorAll('#deadlineChips .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#deadlineChips .chip').forEach(c => c.classList.remove('selected'));
    chip.classList.add('selected');
    selectedPreset = chip.getAttribute('data-preset');
  });
});

document.querySelectorAll('#intervalChips .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('#intervalChips .chip').forEach(c => c.classList.remove('selected'));
    chip.classList.add('selected');
    selectedInterval = parseInt(chip.getAttribute('data-hours'), 10);
  });
});

// ---------- Add task ----------
document.getElementById('taskForm').addEventListener('submit', e => {
  e.preventDefault();
  const title = document.getElementById('title').value.trim();
  if (!title) return;
  if (!selectedPreset) { alert('یکی از گزینه‌های «تا کِی مهلت داری» رو انتخاب کن'); return; }
  if (!selectedInterval) { alert('یکی از گزینه‌های «هر چند وقت» رو انتخاب کن'); return; }

  const now = new Date();
  const deadline = presetToDeadline(selectedPreset);

  const tasks = loadTasks();
  tasks.push({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    title,
    deadline: deadline.toISOString(),
    intervalHours: selectedInterval,
    lastNotifiedAt: now.toISOString(), // first reminder fires after one interval
    notifiedDone: false
  });
  saveTasks(tasks);

  e.target.reset();
  document.querySelectorAll('.chip').forEach(c => c.classList.remove('selected'));
  selectedPreset = null;
  selectedInterval = null;
  render();
});

// ---------- Reminder engine ----------
// Checks every 20s. Fires once when a task's interval has elapsed since
// its last reminder, and once more when the deadline itself is reached.
function checkReminders() {
  const tasks = loadTasks();
  if (tasks.length === 0) return;

  const now = new Date();
  let changed = false;

  tasks.forEach(task => {
    if (task.notifiedDone) return;

    const deadline = new Date(task.deadline);

    if (now >= deadline) {
      notify('سررسید شد ⏰', `${task.title} — الان وقتشه`);
      task.notifiedDone = true;
      changed = true;
      return;
    }

    const last = new Date(task.lastNotifiedAt);
    const elapsedHours = (now - last) / (1000 * 60 * 60);

    if (elapsedHours >= task.intervalHours) {
      notify('یادت نره ⏰', `${task.title} — مهلت: ${formatDeadline(task.deadline)}`);
      task.lastNotifiedAt = now.toISOString();
      changed = true;
    }
  });

  if (changed) saveTasks(tasks);
  render();
}

// ---------- Init ----------
document.getElementById('permBtn').addEventListener('click', requestPermission);
updateStatusUI();
render();
setInterval(checkReminders, 20000);
checkReminders();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('service-worker.js').catch(() => {});
}
