// DS-p43-queue: the office-hours queue of a course, from GET /api/courses/:id
// and its /queue (C-001). The page listens to /queue/events (D-020): each event
// only says that something changed, and the page reads /queue again. A student
// is told they are called by a sound, the page title and, if they allowed it, a
// browser notification (D-022). Text is set with textContent only.
import { call, postJson } from './api.js';
import { showErrors } from './compose.js';
import { formatCount, formatTime, formatWhen } from './format.js';
import { courseUrl, hideAlert, idFromUrl, loadPage, showAlert } from './page.js';
import { textElement } from './posts.js';
import { aheadText, estimateNote, ruleNote, staffWhy, studentWhy, waitText, waitingText } from './queue-text.js';

const courseId = idFromUrl('course');
const base = `/api/courses/${courseId}`;
const byId = (id) => document.getElementById(id);
const show = (id, visible) => { byId(id).hidden = !visible; };
const TITLE = document.title;
const KIND = { short: 'scurtă', long: 'lungă' };

const COPY = {
  calledTitle: 'E rândul tău!',
  noShowNote: (minutes, online) => `Dacă nu ${online ? 'intri' : 'ajungi'} în ${formatCount(minutes, 'minut', 'minute')}, profesorul te poate scoate din coadă.`,
  noShowLater: (minutes) => `Poți marca „Nu a venit” la ${formatCount(minutes, 'minut', 'minute')} după chemare.`,
  reconnecting: { student: 'Legătura cu serverul s-a întrerupt. Locul tău se păstrează; reîncercăm singuri.', staff: 'Legătura cu serverul s-a întrerupt. Reîncercăm singuri.' },
  closeText: (n) => (n === 1 ? 'Studentul care așteaptă nu va mai fi chemat.' : `Cei ${formatCount(n, 'student', 'studenți')} care așteaptă nu vor mai fi chemați.`),
  missing: { subject: 'Scrie despre ce vrei să întrebi.', folder: 'Alege folderul.', kind: 'Alege cât durează.', room: 'Scrie sala.', link: 'Scrie un link care începe cu https://' },
  openError: ['Serverul nu răspunde acum.', 'Sesiunea nu s-a deschis. Încearcă din nou.'],
  saveError: ['Serverul nu răspunde acum.', 'Schimbarea nu s-a salvat. Încearcă din nou.'],
};

let course; // { id, name, role, folders }
let view; // the last answer of GET /queue
let folderNames = new Map();
let wasCalled = false;
let confirming = null; // 'leave' | 'close' | null
const isStaff = () => course.role !== 'student';

// ---- Reading the queue again, when told it changed ----

let reading = null;
let again = false;
async function refresh() {
  if (reading) {
    again = true;
    return reading;
  }
  reading = (async () => {
    do {
      again = false;
      const res = await call(`${base}/queue`);
      if (res?.status === 401) return location.replace('/login.html');
      const next = res?.ok ? await res.json().catch(() => null) : null;
      readOk = Boolean(next);
      if (next) render(next);
      updateNote();
    } while (again);
  })();
  await reading;
  reading = null;
}

// Shown while the stream is down or the last read failed.
let streamUp = true;
let readOk = true;
function updateNote() {
  byId('reconnecting').textContent = COPY.reconnecting[isStaff() ? 'staff' : 'student'];
  show('reconnecting', !streamUp || !readOk);
}

// The stream reconnects by itself after a network error; after a refused one
// (the server restarting, a 5xx) it is closed, so it is opened again here.
function listen() {
  const events = new EventSource(`${base}/queue/events`);
  let lost = false;
  events.onmessage = () => refresh();
  events.onopen = () => {
    if (lost) refresh(); // what changed while the stream was down
    lost = false;
    streamUp = true;
    updateNote();
  };
  events.onerror = () => {
    lost = true;
    streamUp = false;
    updateNote();
    if (events.readyState === EventSource.CLOSED) setTimeout(listen, 5000);
  };
}

// ---- Being called: sound, title, notification (D-022) ----

let audio = null;
// Browsers play sound only after the person used the page: the first click prepares it.
document.addEventListener('click', () => {
  if (audio || !globalThis.AudioContext) return;
  audio = new AudioContext();
}, { once: true });

function beep() {
  if (!audio) return;
  audio.resume().then(() => {
    for (const [i, frequency] of [660, 880].entries()) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = frequency;
      gain.gain.value = 0.2;
      tone.connect(gain).connect(audio.destination);
      const start = audio.currentTime + i * 0.25;
      tone.start(start);
      tone.stop(start + 0.2);
    }
  }).catch(() => {});
}

const canNotify = () => 'Notification' in globalThis && Notification.permission === 'default';

function announceCalled(session) {
  document.title = `${COPY.calledTitle} · ${TITLE}`;
  beep();
  if ('Notification' in globalThis && Notification.permission === 'granted') {
    const body = session.mode === 'online' ? 'Intră acum în întâlnire.' : `Mergi acum la ${session.place}.`;
    try {
      new Notification(COPY.calledTitle, { body, tag: 'queue-called' });
    } catch {
      // some browsers allow notifications only from a service worker; the page still says it
    }
  }
}

// ---- Student ----

function renderStudent({ session, waiting, mine, estimate }) {
  show('closed', !session);
  const status = session ? mine?.status : null;
  const active = status === 'waiting' || status === 'called';
  show('facts', Boolean(session) && !(status === 'called' && session.mode === 'in_person'));
  show('called', status === 'called');
  show('waiting', status === 'waiting');
  show('done-note', status === 'done');
  show('no-show-note', status === 'no_show');
  show('join', Boolean(session) && !active);
  if (!session) {
    wasCalled = false;
    document.title = TITLE;
    return;
  }

  const online = session.mode === 'online';
  byId('facts-place').textContent = `Sesiune deschisă din ${formatTime(session.openedAt)} · ${online ? 'online' : `fizic, ${session.place}`}`;
  byId('facts-waiting').textContent = waitingText(waiting);
  show('facts-waiting', status !== 'called');

  if (status === 'called') {
    show('called-room', !online);
    show('called-online', online);
    byId('room-name').textContent = session.place ?? '';
    show('meeting', online && Boolean(mine.link));
    show('meeting-url', online && Boolean(mine.link));
    if (mine.link) {
      byId('meeting-link').href = mine.link;
      byId('meeting-url').textContent = mine.link;
    }
    byId('called-note').textContent = COPY.noShowNote(session.noShowMinutes, online);
    if (!wasCalled) announceCalled(session);
  } else {
    document.title = TITLE;
  }
  wasCalled = status === 'called';

  if (status === 'waiting') {
    byId('position').textContent = mine.position;
    show('ahead', mine.ahead > 0);
    show('first', mine.ahead === 0);
    if (mine.ahead > 0) byId('ahead').textContent = `${aheadText(mine.ahead)} · ${waitText(estimate.minutes)}`;
    const why = studentWhy({ ...mine, at: formatTime(mine.joinedAt), folderName: folderNames.get(mine.folderId) }, session);
    if (mine.ahead > 0) why.push(estimateNote(estimate.basedOn, estimate.startMinutes));
    byId('why').replaceChildren(...why.map((line) => textElement('li', line)));
    show('notify', canNotify());
    show('waiting-actions', confirming !== 'leave');
    show('leave-confirm', confirming === 'leave');
  } else if (confirming === 'leave') {
    confirming = null;
  }

  show('join-title', status !== 'done' && status !== 'no_show');
  byId('rule-note').textContent = ruleNote(folderNames.get(session.priorityFolderId) ?? null, session.maxPasses);
}

byId('join-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const subject = byId('subject').value.trim();
  const folderId = Number(byId('folder').value);
  const kind = document.querySelector('[name=kind]:checked')?.value;
  const valid = showErrors({
    subject: subject ? null : COPY.missing.subject,
    folder: folderId ? null : COPY.missing.folder,
    kind: kind ? null : COPY.missing.kind,
  });
  if (!valid) return;
  show('join-error', false);
  const res = await busy('join-submit', 'Se trimite…', () => postJson(`${base}/sessions/${view.session.id}/entries`, { subject, kind, folderId }));
  if (res?.status === 401) return location.assign('/login.html');
  if (res?.status === 201 || res?.status === 409) { // 409: already in the queue, or the session closed
    byId('join-form').reset();
    return refresh();
  }
  show('join-error', true);
});

byId('notify').addEventListener('click', async () => {
  await Notification.requestPermission().catch(() => {});
  show('notify', canNotify());
});

byId('leave').addEventListener('click', () => {
  confirming = 'leave';
  render(view);
  byId('leave-yes').focus();
});
byId('leave-no').addEventListener('click', () => {
  confirming = null;
  render(view);
  byId('leave').focus();
});
byId('leave-yes').addEventListener('click', async () => {
  const ok = await change('leave-yes', 'DELETE', `/sessions/${view.session.id}/entries/mine`);
  if (ok) confirming = null;
});

// ---- Staff ----

function calledCard(entry, session) {
  const card = textElement('div', '', 'post post-staff');
  const waitedEnough = Date.now() - new Date(entry.calledAt) >= session.noShowMinutes * 60_000;
  const done = textElement('button', 'Am terminat', 'button');
  const noShow = textElement('button', 'Nu a venit', 'button-secondary');
  done.type = 'button';
  noShow.type = 'button';
  noShow.disabled = !waitedEnough;
  done.onclick = () => change(done, 'PUT', `/sessions/${session.id}/entries/${entry.id}/done`);
  noShow.onclick = () => change(noShow, 'PUT', `/sessions/${session.id}/entries/${entry.id}/no-show`);
  const actions = textElement('div', '', 'actions');
  actions.append(done, noShow);
  card.append(entryByline(entry), textElement('p', entry.subject, 'subject'), textElement('p', `Chemare trimisă ${formatWhen(entry.calledAt)}`, 'help'), actions);
  if (!waitedEnough) card.append(textElement('p', COPY.noShowLater(session.noShowMinutes), 'help'));
  return card;
}

function entryByline(entry) {
  const line = textElement('p', '', 'byline');
  line.append(textElement('b', entry.name?.displayName ?? 'Student'), textElement('span', KIND[entry.kind], 'badge'), textElement('span', folderNames.get(entry.folderId) ?? ''));
  return line;
}

function queueRow(entry, session) {
  const item = document.createElement('li');
  const body = document.createElement('div');
  const other = entry.kind === 'short' ? 'long' : 'short';
  const toggle = textElement('button', `Schimbă în ${KIND[other]}`, 'button-secondary');
  toggle.type = 'button';
  toggle.onclick = () => change(toggle, 'PUT', `/sessions/${session.id}/entries/${entry.id}/kind`, { kind: other });
  const actions = textElement('div', '', 'actions');
  actions.append(toggle);
  const why = staffWhy({ ...entry, at: formatTime(entry.joinedAt) }, { folderName: folderNames.get(session.priorityFolderId), maxPasses: session.maxPasses });
  body.append(entryByline(entry), textElement('p', entry.subject), textElement('p', why, 'help'), actions);
  item.append(textElement('span', entry.position, 'number'), body);
  return item;
}

// Also every 30 s: "acum 2 minute", and "Nu a venit" once it may be marked.
function renderCalled() {
  const called = view.session ? view.entries.filter((entry) => entry.status === 'called') : [];
  show('called-section', called.length > 0);
  byId('called-list').replaceChildren(...called.map((entry) => calledCard(entry, view.session)));
}

function renderStaff({ session, waiting, entries }) {
  show('open-session', !session);
  show('session', Boolean(session));
  if (!session) {
    confirming = null;
    return;
  }
  byId('staff-place').textContent = `Sesiune deschisă din ${formatTime(session.openedAt)} · ${session.mode === 'online' ? 'online' : `fizic, ${session.place}`}`;
  byId('staff-waiting').textContent = waitingText(waiting);
  show('staff-waiting', waiting > 0);
  show('call-next', waiting > 0);
  if (confirming === 'close' && !waiting) confirming = null;
  show('close', confirming !== 'close');
  show('close-confirm', confirming === 'close');
  byId('close-text').textContent = COPY.closeText(waiting);
  if (document.activeElement !== byId('priority')) byId('priority').value = session.priorityFolderId ?? '';

  renderCalled();
  const line = entries.filter((entry) => entry.status === 'waiting');
  show('queue-section', line.length > 0);
  show('queue-empty', !line.length);
  byId('queue').replaceChildren(...line.map((entry) => queueRow(entry, session)));
}

for (const radio of document.querySelectorAll('[name=mode]')) {
  radio.addEventListener('change', () => {
    const online = byId('open-form').elements.mode.value === 'online';
    show('room-field', !online);
    show('link-field', online);
  });
}

byId('open-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const mode = byId('open-form').elements.mode.value;
  const place = byId(mode === 'online' ? 'link' : 'room').value.trim();
  const errors = mode === 'online'
    ? { link: /^https:\/\/\S+$/.test(place) ? null : COPY.missing.link }
    : { room: place ? null : COPY.missing.room };
  if (!showErrors(errors)) return;
  hideAlert();
  const res = await busy('open-submit', 'Se deschide…', () => postJson(`${base}/sessions`, { mode, place }));
  if (res?.status === 401) return location.assign('/login.html');
  if (res?.status === 400) return showErrors({ [mode === 'online' ? 'link' : 'room']: COPY.missing[mode === 'online' ? 'link' : 'room'] });
  if (res?.status === 201 || res?.status === 409) return refresh(); // 409: someone else opened one
  showAlert(COPY.openError);
});

byId('call-next').addEventListener('click', async () => {
  show('call-error', false);
  const sent = await change('call-next', 'POST', `/sessions/${view.session.id}/next`, undefined, () => show('call-error', true));
  if (!sent && !byId('call-error').hidden) byId('call-error').scrollIntoView({ block: 'nearest' });
});
byId('close').addEventListener('click', () => {
  if (!view.waiting) return change('close', 'DELETE', `/sessions/${view.session.id}`);
  confirming = 'close';
  render(view);
  byId('close-yes').focus();
});
byId('close-no').addEventListener('click', () => {
  confirming = null;
  render(view);
  byId('close').focus();
});
byId('close-yes').addEventListener('click', async () => {
  const ok = await change('close-yes', 'DELETE', `/sessions/${view.session.id}`);
  if (ok) confirming = null;
});
byId('priority').addEventListener('change', () => {
  const folderId = byId('priority').value ? Number(byId('priority').value) : null;
  change('priority', 'PUT', `/sessions/${view.session.id}/priority`, { folderId });
});

// ---- Both ----

// Runs send() with the button busy; resolves to the response, or null.
async function busy(button, label, send) {
  const el = typeof button === 'string' ? byId(button) : button;
  const text = el.textContent;
  el.disabled = true;
  if (label) el.textContent = label;
  el.setAttribute('aria-busy', 'true');
  const res = await send();
  el.disabled = false;
  if (label) el.textContent = text;
  el.removeAttribute('aria-busy');
  return res;
}

// A change of the queue. A 404 or 409 means someone changed it first: the page
// shows what it is now. True when the change was made. failed: shows the error,
// by default in the page's alert.
async function change(button, method, path, body, failed = () => showAlert(COPY.saveError)) {
  hideAlert();
  const res = await busy(button, null, () => (body === undefined ? call(base + path, { method }) : postJson(base + path, body, method)));
  if (res?.status === 401) {
    location.assign('/login.html');
    return false;
  }
  if (res?.ok || res?.status === 404 || res?.status === 409) {
    await refresh();
    return res.ok;
  }
  failed();
  return false;
}

function render(next) {
  view = next;
  if (isStaff()) renderStaff(view);
  else renderStudent(view);
}

function options(select, folders) {
  select.append(...folders.map(({ id, name }) => {
    const option = textElement('option', name);
    option.value = id;
    return option;
  }));
}

loadPage([base, `${base}/queue`], ({ course: loaded }, first) => {
  course = loaded;
  folderNames = new Map(course.folders.map(({ id, name }) => [id, name]));
  byId('back').textContent = `← ${course.name}`;
  byId('back').href = courseUrl(course.id);
  options(byId('folder'), course.folders);
  options(byId('priority'), course.folders);
  show('student', !isStaff());
  show('staff', isStaff());
  render(first);
  listen();
  if (isStaff()) setInterval(renderCalled, 30_000);
});
