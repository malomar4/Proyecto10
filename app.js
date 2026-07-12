/* ═══════════════════ Control 10 — lógica (v1.1) ═══════════════════ */
'use strict';

const VERSION = '1.1.0';
const STORAGE_KEY = 'control10:v1';
const ROUND_REST = 20; // segundos de descanso entre rondas
const ROUNDS = 3;

/* ─────────── Datos de los niveles ─────────── */

const LEVELS = [
  { id: 1, title: 'Identificación y control', work: 3, rest: 5, exercises: 7,
    description: 'Aprende a identificar y controlar los músculos del suelo pélvico con contracciones suaves.' },
  { id: 2, title: 'Consistencia inicial', work: 4, rest: 5, exercises: 7,
    description: 'Desarrolla consistencia manteniendo contracciones ligeramente más largas.' },
  { id: 3, title: 'Fuerza básica', work: 5, rest: 5, exercises: 8,
    description: 'Fortalece el control con tiempos equilibrados de contracción y descanso.' },
  { id: 4, title: 'Mayor resistencia', work: 6, rest: 6, exercises: 8,
    description: 'Aumenta gradualmente la duración sin perder la técnica.' },
  { id: 5, title: 'Control intermedio', work: 7, rest: 7, exercises: 9,
    description: 'Mejora la resistencia y la calidad de cada contracción.' },
  { id: 6, title: 'Resistencia prolongada', work: 8, rest: 8, exercises: 9,
    description: 'Mantén el control durante contracciones más prolongadas.' },
  { id: 7, title: 'Control avanzado', work: 9, rest: 9, exercises: 10,
    description: 'Entrena la resistencia manteniendo una respiración normal.' },
  { id: 8, title: 'Contracción completa', work: 10, rest: 10, exercises: 10,
    description: 'Mantén contracciones largas y relaja completamente entre repeticiones.' },
  { id: 9, title: 'Control combinado', work: 10, rest: 10, exercises: 10, combined: true, combinedReps: 8,
    description: 'Combina contracciones lentas y rápidas para mejorar el control muscular.' },
  { id: 10, title: 'Dominio completo', work: 10, rest: 10, exercises: 10, combined: true, combinedReps: 10,
    description: 'Combina resistencia, rapidez, respiración y relajación completa.' },
];

/* Rondas de un ejercicio concreto. La dificultad sube suavemente dentro del nivel. */
function buildRounds(level, exIndex) {
  if (level.combined) {
    const reps = level.combinedReps;
    return [
      { label: 'Lentas', reps, work: 10, rest: 10 },
      { label: 'Rápidas', reps, work: 1, rest: 2 },
      { label: 'Lentas', reps, work: 10, rest: 10 },
    ];
  }
  const work = level.work + Math.floor((exIndex - 1) / 2); // +1 s cada dos ejercicios
  const rounds = [];
  for (let r = 0; r < ROUNDS; r++) rounds.push({ label: null, reps: 8, work, rest: level.rest });
  return rounds;
}

/* Lista de fases: preparación + rondas (contracción/descanso) + pausa entre rondas. */
function buildPhases(level, exIndex) {
  const rounds = buildRounds(level, exIndex);
  const phases = [{ type: 'prepare', dur: 5, rep: 0, repsInRound: 0, round: 0, segLabel: null }];
  rounds.forEach((rd, ri) => {
    for (let r = 1; r <= rd.reps; r++) {
      phases.push({ type: 'work', dur: rd.work, rep: r, repsInRound: rd.reps, round: ri + 1, segLabel: rd.label });
      const lastRep = r === rd.reps;
      if (!lastRep) phases.push({ type: 'rest', dur: rd.rest, rep: r, repsInRound: rd.reps, round: ri + 1, segLabel: rd.label });
    }
    if (ri < rounds.length - 1) {
      phases.push({ type: 'round', dur: ROUND_REST, rep: rounds[ri + 1].reps, repsInRound: rounds[ri + 1].reps, round: ri + 2, segLabel: rounds[ri + 1].label });
    }
  });
  return {
    phases,
    rounds,
    totalDur: phases.reduce((n, p) => n + p.dur, 0),
    totalReps: rounds.reduce((n, r) => n + r.reps, 0),
    steps: rounds[0].reps * 2,
  };
}

/* ─────────── Almacenamiento seguro ─────────── */

const DEFAULTS = () => ({
  settings: { sound: true, vibration: true, recommended: 1 },
  safetyAccepted: false,
  last: null, // { levelId, exerciseId }
  sessions: [], // { date: ISO, levelId, exerciseId, seconds, reps }
});

function loadState() {
  const d = DEFAULTS();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return d;
    const p = JSON.parse(raw);
    if (typeof p !== 'object' || p === null) return d;
    const validLevel = (id) => LEVELS.some(l => l.id === id);
    let last = null;
    if (p.last && validLevel(p.last.levelId) && Number.isInteger(p.last.exerciseId)) last = { levelId: p.last.levelId, exerciseId: p.last.exerciseId };
    else if (validLevel(p.lastLevel)) last = { levelId: p.lastLevel, exerciseId: 1 }; // migración v1.0
    return {
      settings: {
        sound: typeof p.settings?.sound === 'boolean' ? p.settings.sound : d.settings.sound,
        vibration: typeof p.settings?.vibration === 'boolean' ? p.settings.vibration : d.settings.vibration,
        recommended: validLevel(p.settings?.recommended) ? p.settings.recommended : d.settings.recommended,
      },
      safetyAccepted: p.safetyAccepted === true,
      last,
      sessions: Array.isArray(p.sessions)
        ? p.sessions
            .filter(s => s && typeof s.date === 'string' && !isNaN(Date.parse(s.date))
              && validLevel(s.levelId) && typeof s.seconds === 'number')
            .map(s => ({ ...s, exerciseId: Number.isInteger(s.exerciseId) ? s.exerciseId : 1, reps: typeof s.reps === 'number' ? s.reps : 0 }))
        : [],
    };
  } catch { return d; }
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* sin espacio: continuar */ }
}

let state = loadState();

/* ─────────── Desbloqueo y progreso ─────────── */

const isExerciseDone = (levelId, exId) =>
  state.sessions.some(s => s.levelId === levelId && s.exerciseId === exId);

const levelDoneCount = (level) => {
  let n = 0;
  for (let e = 1; e <= level.exercises; e++) if (isExerciseDone(level.id, e)) n++;
  return n;
};

const isLevelComplete = (level) => levelDoneCount(level) >= level.exercises;

function isLevelUnlocked(levelId) {
  if (levelId <= 1) return true;
  const prev = LEVELS.find(l => l.id === levelId - 1);
  return prev ? isLevelComplete(prev) : false;
}

const isExerciseUnlocked = (levelId, exId) =>
  isLevelUnlocked(levelId) && (exId === 1 || isExerciseDone(levelId, exId - 1));

/* Primer ejercicio pendiente de toda la progresión. */
function currentTarget() {
  for (const level of LEVELS) {
    if (!isLevelUnlocked(level.id)) break;
    for (let e = 1; e <= level.exercises; e++) {
      if (!isExerciseDone(level.id, e)) return { levelId: level.id, exerciseId: e };
    }
  }
  return null; // todo completado
}

/* ─────────── Utilidades ─────────── */

const $ = (id) => document.getElementById(id);
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtDur = (secs) => `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;
const fmtMin = (secs) => `${Math.max(1, Math.round(secs / 60))} min`;

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DOW = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function fmtDate(iso) {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/* ─────────── Estadísticas ─────────── */

function computeStats() {
  const sessions = state.sessions;
  const days = [...new Set(sessions.map(s => dayKey(new Date(s.date))))].sort();
  const daySet = new Set(days);

  let current = 0;
  const cursor = new Date();
  if (!daySet.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (daySet.has(dayKey(cursor))) { current++; cursor.setDate(cursor.getDate() - 1); }

  let best = 0, run = 0, prev = null;
  for (const k of days) {
    if (prev) {
      const p = new Date(prev + 'T12:00:00');
      p.setDate(p.getDate() + 1);
      run = dayKey(p) === k ? run + 1 : 1;
    } else run = 1;
    best = Math.max(best, run);
    prev = k;
  }

  const perLevel = {};
  LEVELS.forEach(l => { perLevel[l.id] = 0; });
  sessions.forEach(s => { perLevel[s.levelId]++; });

  return {
    total: sessions.length,
    minutes: Math.round(sessions.reduce((n, s) => n + s.seconds, 0) / 60),
    current, best,
    last: sessions.length ? sessions[sessions.length - 1] : null,
    perLevel, daySet,
  };
}

/* ─────────── Sonido y vibración ─────────── */

let audioCtx = null;
function beep(freq, ms, gainVal = 0.12) {
  if (!state.settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + ms / 1000);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + ms / 1000);
  } catch { /* sin audio disponible */ }
}

function vibrate(pattern) {
  if (!state.settings.vibration) return;
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* no compatible */ }
}

function cuePhase(type) {
  if (type === 'work') { beep(880, 180); vibrate(90); }
  else if (type === 'rest' || type === 'round') { beep(440, 180); vibrate([40, 60, 40]); }
  else if (type === 'finish') { beep(660, 140); setTimeout(() => beep(880, 140), 160); setTimeout(() => beep(1100, 220), 320); vibrate([120, 60, 120]); }
}

/* ─────────── Wake Lock ─────────── */

let wakeLock = null;
async function acquireWakeLock() {
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch { wakeLock = null; }
}
function releaseWakeLock() {
  try { if (wakeLock) { wakeLock.release(); } } catch { /* nada */ }
  wakeLock = null;
}

/* ─────────── Motor de la sesión ─────────── */

const session = {
  active: false, paused: false,
  level: null, exerciseId: 1, phases: [], idx: 0,
  phaseEndsAt: 0, pauseRemainMs: 0,
  elapsedBefore: 0,
  totalDur: 0, totalReps: 0, roundsTotal: ROUNDS,
  timerId: null,
};

const RING_C = 2 * Math.PI * 118;

function startTraining(levelId, exerciseId) {
  const level = LEVELS.find(l => l.id === levelId);
  if (!level) return;
  const built = buildPhases(level, exerciseId);
  Object.assign(session, {
    active: true, paused: false, level, exerciseId,
    phases: built.phases, idx: 0,
    totalDur: built.totalDur, totalReps: built.totalReps,
    roundsTotal: built.rounds.length,
    elapsedBefore: 0,
    phaseEndsAt: Date.now() + built.phases[0].dur * 1000,
    pauseRemainMs: 0,
  });

  $('tr-level-num').textContent = level.id;
  $('tr-title').textContent = `Nivel ${level.id} · Ejercicio ${exerciseId}`;
  $('tr-subtitle').textContent = level.title;
  $('tr-pause').textContent = 'Pausar';
  $('screen-level').hidden = true;
  $('screen-training').hidden = false;
  document.body.style.overflow = 'hidden';

  renderPhase(true);
  acquireWakeLock();
  clearInterval(session.timerId);
  session.timerId = setInterval(tick, 100);
  tick();
}

function stopTraining() {
  session.active = false;
  clearInterval(session.timerId);
  session.timerId = null;
  releaseWakeLock();
  $('screen-training').hidden = true;
  document.body.style.overflow = '';
}

function currentPhase() { return session.phases[session.idx]; }

function tick() {
  if (!session.active || session.paused) return;
  const now = Date.now();

  while (now >= session.phaseEndsAt) {
    session.elapsedBefore += currentPhase().dur;
    session.idx++;
    if (session.idx >= session.phases.length) { finishSession(); return; }
    session.phaseEndsAt += currentPhase().dur * 1000;
    if (now < session.phaseEndsAt) { cuePhase(currentPhase().type); renderPhase(); }
  }
  renderTime(now);
}

function renderPhase(initial = false) {
  const p = currentPhase();
  const wrap = $('tr-ring-wrap');
  wrap.className = 'ring-wrap phase-' + (p.type === 'round' ? 'rest' : p.type);

  const texts = {
    prepare: ['PREPÁRATE', 'Colócate cómodo'],
    work: ['CONTRAE', 'Respira normalmente'],
    rest: ['DESCANSA', 'Relaja completamente'],
    round: ['DESCANSA', `Siguiente: ronda ${p.round} de ${session.roundsTotal}`],
  }[p.type];
  $('tr-phase').textContent = texts[0];
  $('tr-hint').textContent = texts[1];

  $('tr-rep').textContent =
    p.type === 'prepare' ? 'Prepárate para comenzar' :
    p.type === 'round' ? `Pausa entre rondas` :
    `Ronda ${p.round}/${session.roundsTotal} · Repetición ${p.rep} de ${p.repsInRound}`;

  const segEl = $('tr-segment');
  if (p.segLabel) { segEl.textContent = p.segLabel; segEl.hidden = false; }
  else segEl.hidden = true;

  if (initial) renderTime(Date.now());
}

function renderTime(now) {
  const p = currentPhase();
  const remainMs = Math.max(0, session.phaseEndsAt - now);
  $('tr-time').textContent = Math.ceil(remainMs / 1000);

  const frac = remainMs / (p.dur * 1000);
  $('ring-fg').style.strokeDashoffset = String(RING_C * (1 - frac));

  const elapsed = session.elapsedBefore + (p.dur - remainMs / 1000);
  const pct = Math.min(100, (elapsed / session.totalDur) * 100);
  $('tr-bar').style.width = pct + '%';
  $('tr-bar-wrap').setAttribute('aria-valuenow', String(Math.round(pct)));

  const remainTotal = Math.max(0, session.totalDur - elapsed);
  $('tr-remaining').textContent = remainTotal >= 60
    ? `Quedan ≈ ${Math.ceil(remainTotal / 60)} min`
    : `Quedan ${Math.ceil(remainTotal)} s`;
}

function pauseTraining() {
  if (!session.active) return;
  if (!session.paused) {
    session.paused = true;
    session.pauseRemainMs = Math.max(0, session.phaseEndsAt - Date.now());
    $('tr-pause').textContent = 'Continuar';
    $('tr-ring-wrap').classList.add('phase-paused');
    $('tr-phase').textContent = 'PAUSA';
  } else {
    session.paused = false;
    session.phaseEndsAt = Date.now() + session.pauseRemainMs;
    $('tr-pause').textContent = 'Pausar';
    renderPhase();
  }
}

function finishSession() {
  const { level, exerciseId, totalDur, totalReps } = session;
  stopTraining();
  cuePhase('finish');

  $('done-level').textContent = `Nivel ${level.id} · Ejercicio ${exerciseId} — ${level.title}`;
  $('done-duration').textContent = fmtDur(totalDur);
  $('done-reps').textContent = totalReps;
  const sc = $('screen-complete');
  sc.hidden = false;
  sc.dataset.levelId = level.id;
  sc.dataset.exerciseId = exerciseId;
  sc.dataset.seconds = totalDur;
  sc.dataset.reps = totalReps;
}

/* ─────────── Confirmación ─────────── */

let confirmCb = null;
function askConfirm(text, cb) {
  $('confirm-text').textContent = text;
  confirmCb = cb;
  $('confirm-backdrop').hidden = false;
  $('confirm-no').focus();
}
$('confirm-no').addEventListener('click', () => { $('confirm-backdrop').hidden = true; confirmCb = null; });
$('confirm-yes').addEventListener('click', () => {
  $('confirm-backdrop').hidden = true;
  const cb = confirmCb; confirmCb = null;
  if (cb) cb();
});

/* ─────────── Iconos ─────────── */

const ICON_LOCK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M17 9V7A5 5 0 0 0 7 7v2a3 3 0 0 0-3 3v7a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-7a3 3 0 0 0-3-3zM9 7a3 3 0 0 1 6 0v2H9zm4 8.7V17a1 1 0 0 1-2 0v-1.3a1.8 1.8 0 1 1 2 0z"/></svg>';
const ICON_ARROW = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const ICON_CHECK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const ICON_CLOCK = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const ICON_STEPS = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>';
const ICON_ROUNDS = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v5h-5"/></svg>';

/* ─────────── Render: inicio ─────────── */

function renderHome() {
  const stats = computeStats();
  $('stat-streak').textContent = stats.current;
  $('stat-sessions').textContent = stats.total;
  $('stat-last').textContent = stats.last ? fmtDate(stats.last.date).split(' · ')[0] : '—';

  const target = currentTarget();
  const btn = $('btn-continue');
  if (target) {
    $('continue-level').textContent = `Nivel ${target.levelId} · Ejercicio ${target.exerciseId}`;
    btn.hidden = false;
  } else btn.hidden = true;

  const list = $('level-list');
  list.innerHTML = '';
  LEVELS.forEach(level => {
    const unlocked = isLevelUnlocked(level.id);
    const done = levelDoneCount(level);
    const isCurrent = target && target.levelId === level.id;

    const card = document.createElement('button');
    card.className = 'level-card' +
      (isCurrent ? ' current' : '') +
      (!unlocked ? ' locked' : '') +
      (unlocked && level.id === state.settings.recommended && !isCurrent ? ' recommended' : '');
    card.setAttribute('aria-label', unlocked
      ? `Abrir nivel ${level.id}: ${level.title}. ${done} de ${level.exercises} ejercicios completados`
      : `Nivel ${level.id} bloqueado. Completa el nivel ${level.id - 1} para desbloquearlo`);
    if (!unlocked) card.setAttribute('aria-disabled', 'true');

    card.innerHTML = `
      ${unlocked && level.id === state.settings.recommended && !isCurrent ? '<span class="reco-badge">Recomendado</span>' : ''}
      <div class="hex" aria-hidden="true"><span>${level.id}</span></div>
      <div class="level-info">
        <span class="level-title">${done > 0 && unlocked ? `${done}/${level.exercises} ejercicios` : `${level.exercises} ejercicios`}</span>
        <p class="level-name">NIVEL ${level.id}</p>
        <p class="level-desc">${level.description}</p>
      </div>
      <span class="level-arrow">${unlocked ? ICON_ARROW : ICON_LOCK}</span>`;

    card.addEventListener('click', () => {
      if (unlocked) openLevel(level.id);
      else askConfirm(`Este nivel está bloqueado. Completa los ${LEVELS.find(l => l.id === level.id - 1).exercises} ejercicios del nivel ${level.id - 1} para desbloquearlo. ¿Ir al nivel ${level.id - 1}?`, () => {
        openLevel(level.id - 1);
      });
    });
    list.appendChild(card);
  });
}

/* ─────────── Render: pantalla de nivel ─────────── */

let openLevelId = null;

function openLevel(levelId) {
  openLevelId = levelId;
  renderLevel();
  $('screen-level').hidden = false;
  $('screen-level').scrollTop = 0;
}

function renderLevel() {
  const level = LEVELS.find(l => l.id === openLevelId);
  if (!level) return;
  const done = levelDoneCount(level);
  const target = currentTarget();

  $('lv-title').textContent = `NIVEL ${level.id}`;
  $('lv-desc').textContent = level.description;
  $('lv-bar').style.width = (done / level.exercises) * 100 + '%';
  $('lv-count').innerHTML = `<b>${done} / ${level.exercises}</b> completados`;

  const list = $('exercise-list');
  list.innerHTML = '';
  for (let e = 1; e <= level.exercises; e++) {
    const built = buildPhases(level, e);
    const unlocked = isExerciseUnlocked(level.id, e);
    const completed = isExerciseDone(level.id, e);
    const isCurrent = target && target.levelId === level.id && target.exerciseId === e;

    const card = document.createElement('button');
    card.className = 'exercise-card' +
      (isCurrent ? ' current' : '') +
      (!unlocked ? ' locked' : '') +
      (completed ? ' completed' : '');
    card.setAttribute('aria-label', unlocked
      ? `${completed ? 'Repetir' : 'Comenzar'} ejercicio ${e} del nivel ${level.id}, ${fmtMin(built.totalDur)}`
      : `Ejercicio ${e} bloqueado. Completa el ejercicio ${e - 1} primero`);
    if (!unlocked) card.setAttribute('aria-disabled', 'true');

    card.innerHTML = `
      ${isCurrent ? '<span class="actual-badge">Actual</span>' : ''}
      <span class="ex-num" aria-hidden="true">${e}</span>
      <div class="ex-info">
        <p class="ex-name">Ejercicio #${e}</p>
        <div class="ex-pills">
          <span class="pill pill-time">${ICON_CLOCK} ${fmtMin(built.totalDur)}</span>
          <span class="pill pill-steps">${ICON_STEPS} ${built.steps} pasos</span>
          <span class="pill pill-rounds">${ICON_ROUNDS} ${built.rounds.length} rondas</span>
        </div>
      </div>
      <span class="ex-status" aria-hidden="true">${completed ? `<span class="ex-check">${ICON_CHECK}</span>` : unlocked ? '<span class="ex-ring"></span>' : ICON_LOCK}</span>`;

    card.addEventListener('click', () => {
      if (unlocked) startTraining(level.id, e);
    });
    list.appendChild(card);
  }
}

/* ─────────── Render: progreso ─────────── */

let calCursor = new Date();

function renderProgress() {
  const stats = computeStats();

  $('prog-stats').innerHTML = `
    <div class="stat-card"><span class="stat-num">${stats.total}</span><span class="stat-label">Sesiones completadas</span></div>
    <div class="stat-card"><span class="stat-num">${stats.minutes}</span><span class="stat-label">Minutos entrenados</span></div>
    <div class="stat-card"><span class="stat-num">${stats.current}</span><span class="stat-label">Racha actual (días)</span></div>
    <div class="stat-card"><span class="stat-num">${stats.best}</span><span class="stat-label">Mejor racha (días)</span></div>`;

  renderCalendar(stats.daySet);
  renderChart7();
  renderBreakdown(stats);
  renderRecent();
}

function renderCalendar(daySet) {
  const y = calCursor.getFullYear(), m = calCursor.getMonth();
  $('cal-title').textContent = `${MONTHS[m]} ${y}`;
  const cal = $('calendar');
  cal.innerHTML = DOW.map(d => `<div class="cal-dow" role="columnheader">${d}</div>`).join('');

  const first = new Date(y, m, 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const todayK = dayKey(new Date());

  for (let i = 0; i < offset; i++) cal.insertAdjacentHTML('beforeend', '<div class="cal-day empty" aria-hidden="true"></div>');
  for (let d = 1; d <= daysInMonth; d++) {
    const k = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const cls = ['cal-day'];
    if (daySet.has(k)) cls.push('trained');
    if (k === todayK) cls.push('today');
    cal.insertAdjacentHTML('beforeend',
      `<div class="${cls.join(' ')}" role="gridcell" aria-label="${d} de ${MONTHS[m]}${daySet.has(k) ? ', entrenado' : ''}">${d}</div>`);
  }
}

function renderChart7() {
  const counts = [];
  const labels = [];
  const dowFull = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = dayKey(d);
    counts.push(state.sessions.filter(s => dayKey(new Date(s.date)) === k).length);
    labels.push(dowFull[d.getDay()]);
  }
  const max = Math.max(1, ...counts);
  $('chart7').innerHTML = counts.map((c, i) => `
    <div class="chart-col">
      <span class="chart-count">${c || ''}</span>
      <div class="chart-bar ${c === 0 ? 'zero' : ''}" style="height:${c === 0 ? 4 : Math.round((c / max) * 70)}px" aria-label="${labels[i]}: ${c} sesiones"></div>
      <span class="chart-day">${labels[i]}</span>
    </div>`).join('');
}

function renderBreakdown(stats) {
  const el = $('level-breakdown');
  if (stats.total === 0) { el.innerHTML = '<p class="empty-msg">Aún no hay sesiones registradas.</p>'; return; }
  el.innerHTML = LEVELS.map(l => {
    const c = stats.perLevel[l.id];
    const pct = Math.round((c / stats.total) * 100);
    return `
      <div class="breakdown-row">
        <span class="breakdown-label">Nivel ${l.id}</span>
        <div class="breakdown-track"><div class="breakdown-fill" style="width:${pct}%"></div></div>
        <span class="breakdown-count">${c} · ${pct}%</span>
      </div>`;
  }).join('');
}

function renderRecent() {
  const ul = $('recent-list');
  const recent = state.sessions.slice(-8).reverse();
  if (!recent.length) { ul.innerHTML = '<li class="empty-msg">Completa tu primer entrenamiento para verlo aquí.</li>'; return; }
  ul.innerHTML = recent.map(s => `
    <li>
      <div><span class="recent-level">Nivel ${s.levelId} · Ej. ${s.exerciseId}</span><br><span class="recent-date">${fmtDate(s.date)}</span></div>
      <span class="recent-dur">${fmtDur(s.seconds)}</span>
    </li>`).join('');
}

/* ─────────── Render: ajustes ─────────── */

function renderSettings() {
  $('set-sound').checked = state.settings.sound;
  $('set-vibration').checked = state.settings.vibration;
  const sel = $('set-recommended');
  sel.innerHTML = LEVELS.map(l => `<option value="${l.id}">Nivel ${l.id}</option>`).join('');
  sel.value = String(state.settings.recommended);
}

/* ─────────── Navegación ─────────── */

function showTab(name) {
  ['home', 'progress', 'settings'].forEach(t => {
    $('tab-' + t).hidden = t !== name;
  });
  document.querySelectorAll('.nav-btn').forEach(b => {
    const active = b.dataset.tab === name;
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $('screen-level').hidden = true;
  if (name === 'home') renderHome();
  if (name === 'progress') { calCursor = new Date(); renderProgress(); }
  if (name === 'settings') renderSettings();
  window.scrollTo(0, 0);
}

/* ─────────── Seguridad ─────────── */

function showSafety(readonly) {
  $('safety-check').parentElement.hidden = readonly;
  $('safety-accept').hidden = readonly;
  $('safety-close').hidden = !readonly;
  $('safety-check').checked = false;
  $('safety-accept').disabled = true;
  $('screen-safety').hidden = false;
}

/* ─────────── Eventos ─────────── */

document.querySelectorAll('.nav-btn').forEach(b =>
  b.addEventListener('click', () => showTab(b.dataset.tab)));

$('btn-continue').addEventListener('click', () => {
  const target = currentTarget();
  if (target) startTraining(target.levelId, target.exerciseId);
});

$('lv-back').addEventListener('click', () => {
  $('screen-level').hidden = true;
  renderHome();
});

$('tr-pause').addEventListener('click', pauseTraining);

$('tr-restart').addEventListener('click', () => {
  askConfirm('¿Reiniciar el ejercicio desde el principio?', () => {
    const { level, exerciseId } = session;
    stopTraining();
    startTraining(level.id, exerciseId);
  });
});

$('tr-exit').addEventListener('click', () => {
  askConfirm('¿Terminar el entrenamiento? La sesión no se guardará.', () => {
    const levelId = session.level.id;
    stopTraining();
    openLevel(levelId);
  });
});

$('done-save').addEventListener('click', () => {
  const sc = $('screen-complete');
  state.sessions.push({
    date: new Date().toISOString(),
    levelId: Number(sc.dataset.levelId),
    exerciseId: Number(sc.dataset.exerciseId),
    seconds: Number(sc.dataset.seconds),
    reps: Number(sc.dataset.reps),
  });
  state.last = { levelId: Number(sc.dataset.levelId), exerciseId: Number(sc.dataset.exerciseId) };
  saveState();
  sc.hidden = true;
  renderHome();
  openLevel(state.last.levelId);
});

$('done-repeat').addEventListener('click', () => {
  const sc = $('screen-complete');
  sc.hidden = true;
  startTraining(Number(sc.dataset.levelId), Number(sc.dataset.exerciseId));
});

$('done-home').addEventListener('click', () => {
  $('screen-complete').hidden = true;
  showTab('home');
});

$('cal-prev').addEventListener('click', () => {
  calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() - 1, 1);
  renderCalendar(computeStats().daySet);
});
$('cal-next').addEventListener('click', () => {
  calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 1);
  renderCalendar(computeStats().daySet);
});

$('set-sound').addEventListener('change', (e) => { state.settings.sound = e.target.checked; saveState(); });
$('set-vibration').addEventListener('change', (e) => { state.settings.vibration = e.target.checked; saveState(); });
$('set-recommended').addEventListener('change', (e) => {
  state.settings.recommended = Number(e.target.value);
  saveState();
});

$('btn-safety').addEventListener('click', () => showSafety(true));
$('safety-close').addEventListener('click', () => { $('screen-safety').hidden = true; });

$('safety-check').addEventListener('change', (e) => {
  $('safety-accept').disabled = !e.target.checked;
});
$('safety-accept').addEventListener('click', () => {
  state.safetyAccepted = true;
  saveState();
  $('screen-safety').hidden = true;
});

$('btn-reset').addEventListener('click', () => {
  askConfirm('Se borrará todo el progreso, el historial y las preferencias. Esta acción no se puede deshacer.', () => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* nada */ }
    state = loadState();
    renderSettings();
    showTab('home');
    showSafety(false);
  });
});

/* Segundo plano: recalcular el tiempo y recuperar Wake Lock. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && session.active) {
    if (!session.paused) tick();
    if (!wakeLock) acquireWakeLock();
  }
});

/* Evitar zoom por doble toque durante el entrenamiento. */
let lastTouch = 0;
$('screen-training').addEventListener('touchend', (e) => {
  const now = Date.now();
  if (now - lastTouch < 350) e.preventDefault();
  lastTouch = now;
}, { passive: false });

/* ─────────── PWA ─────────── */

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* opcional */ });
  });
}

/* ─────────── Arranque ─────────── */

renderHome();
showTab('home');
if (!state.safetyAccepted) showSafety(false);
