/* =========================================================
   FitTrack helpers (lib.js)
   Loaded BEFORE app.js. Declarations only; helpers from app.js
   (DB, addDays, clamp ...) are used later, when these are called.

   DB.extras-style data lives in DB.health:
     habits    – { defs: [{ id, name }], log: { 'YYYY-MM-DD': [habitId] } }
     journal   – { 'YYYY-MM-DD': 'text' }
     muscleMap – { [exercise key]: muscle id }   (your own corrections)
   ========================================================= */

function defaultHealth() {
  return { habits: { defs: [], log: {} }, journal: {}, muscleMap: {} };
}

// Fill in anything missing (new install, old backup, half-valid file). Unknown keys are dropped.
function healthDefaults(h) {
  const src = h && typeof h === 'object' ? h : {};
  const out = defaultHealth();
  if (src.habits && typeof src.habits === 'object') {
    if (Array.isArray(src.habits.defs)) out.habits.defs = src.habits.defs;
    if (src.habits.log && typeof src.habits.log === 'object') out.habits.log = src.habits.log;
  }
  if (src.journal && typeof src.journal === 'object' && !Array.isArray(src.journal)) out.journal = src.journal;
  if (src.muscleMap && typeof src.muscleMap === 'object' && !Array.isArray(src.muscleMap)) out.muscleMap = src.muscleMap;
  return out;
}

// Dates ending at `end` (inclusive), oldest first
function lastDays(n, end) {
  const e = end || todayStr();
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(e, -i));
  return out;
}

function weekStart(dateStr) {            // Monday of that week
  const d = strToDate(dateStr);
  return addDays(dateStr, -((d.getDay() + 6) % 7));
}

// Number of finished lifting sets by the first profile on a day
function liftSetsOn(date) {
  let n = 0;
  (DB.workout.profiles.me.sessions || []).forEach((s) => {
    if (s.date === date) (s.exercises || []).forEach((e) => { n += (e.sets || []).length; });
  });
  return n;
}

/* ---------- Muscle groups (for weekly set counts) ---------- */

const MUSCLES = [
  { id: 'chest', name: 'Chest' },
  { id: 'back', name: 'Back' },
  { id: 'lowerback', name: 'Lower back' },
  { id: 'traps', name: 'Traps' },
  { id: 'frontdelts', name: 'Front delts' },
  { id: 'sidedelts', name: 'Side delts' },
  { id: 'reardelts', name: 'Rear delts' },
  { id: 'biceps', name: 'Biceps' },
  { id: 'triceps', name: 'Triceps' },
  { id: 'forearms', name: 'Forearms' },
  { id: 'quads', name: 'Quads' },
  { id: 'hamstrings', name: 'Hamstrings' },
  { id: 'glutes', name: 'Glutes' },
  { id: 'adductors', name: 'Adductors' },
  { id: 'abductors', name: 'Abductors' },
  { id: 'calves', name: 'Calves' },
  { id: 'abs', name: 'Abs' }
];

// First rule that matches the exercise name wins, so order matters
const MUSCLE_RULES = [
  [/calf|calves/, 'calves'],
  [/adductor/, 'adductors'],
  [/abductor/, 'abductors'],
  [/hip thrust|glute|bridge|kickback.*(cable|machine)/, 'glutes'],
  [/back extension|hyperext|lower back|reverse hyper|good morning/, 'lowerback'],
  [/hamstring|leg curl|lying curl|seated curl|rdl|romanian|stiff.?leg|nordic/, 'hamstrings'],
  [/leg press|hack|squat|leg extension|lunge|step.?up|sissy|quad/, 'quads'],
  [/rear delt|reverse (pec|fly|flye)|face pull|rear fly|rear raise|bent.?over raise/, 'reardelts'],
  [/lateral|side raise|side delt|upright row/, 'sidedelts'],
  [/front raise|front delt|shoulder press|overhead press|military|arnold|\bohp\b/, 'frontdelts'],
  [/shrug|trap/, 'traps'],
  [/wrist|forearm|farmer/, 'forearms'],
  [/lat |lats|pulldown|pull.?down|pull.?up|chin.?up|row|pullover|deadlift|rack pull/, 'back'],
  [/tricep|push.?down|pressdown|skull|french|jm press|dip|close.?grip bench|overhead ext|kickback/, 'triceps'],
  [/bicep|curl|preacher|hammer|spider|concentration|drag/, 'biceps'],
  [/bench|chest|pec|\bfly\b|flye|incline|decline|push.?up|press|crossover/, 'chest'],
  [/crunch|sit.?up|plank|\babs?\b|leg raise|hanging|russian|woodchop|ab wheel|rollout|core/, 'abs']
];

function muscleOf(name) {
  const key = exKey(name);
  const own = DB.health.muscleMap[key];
  if (own) return own;
  const n = ' ' + normalize(name) + ' ';
  for (let i = 0; i < MUSCLE_RULES.length; i++) if (MUSCLE_RULES[i][0].test(n)) return MUSCLE_RULES[i][1];
  return null;
}

function muscleName(id) {
  const m = MUSCLES.find((x) => x.id === id);
  return m ? m.name : id;
}

// Hard sets per muscle between two dates (inclusive) for one profile
function setsPerMuscle(profileId, from, to) {
  const p = DB.workout.profiles[profileId];
  const by = {};
  const unmapped = {};
  let total = 0;
  MUSCLES.forEach((m) => { by[m.id] = 0; });
  (p.sessions || []).forEach((s) => {
    if (s.date < from || s.date > to) return;
    (s.exercises || []).forEach((e) => {
      const n = (e.sets || []).length;
      if (!n) return;
      total += n;
      const m = muscleOf(e.name);
      if (m && by[m] != null) by[m] += n;
      else unmapped[e.name] = (unmapped[e.name] || 0) + n;
    });
  });
  return { by: by, unmapped: unmapped, total: total };
}

// Estimated one-rep max (Epley)
function e1rm(w, reps) {
  if (!(w > 0) || !(reps > 0)) return 0;
  const r = Math.min(reps, 12);          // the formula is unreliable for long sets
  return r === 1 ? w : w * (1 + r / 30);
}

/* ---------- Dates and numbers from files ---------- */

// Understands 2026-12-31, 2026/12/31, 31.12.2026, 31/12/2026 (or month first), ISO times, and Unix times
function parseAnyDate(v, dayFirst) {
  if (v instanceof Date) return isNaN(v) ? null : v;
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  if (/^\d{13}$/.test(s)) return new Date(Number(s));
  if (/^\d{10}$/.test(s)) return new Date(Number(s) * 1000);
  let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[T\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (m) {
    if (m[7]) {
      // "2026-12-01 23:10:22 +0200" -> "2026-12-01T23:10:22+02:00"
      const iso = s.replace(/[T\s,]+/, 'T').replace(/\s+/g, '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
      const t = Date.parse(iso);
      return isNaN(t) ? null : new Date(t);
    }
    const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    return d.getMonth() === +m[2] - 1 ? d : null;
  }
  m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})(?:[T\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    let a = +m[1], b = +m[2], y = +m[3];
    if (y < 100) y += 2000;
    let day = dayFirst === false ? b : a;
    let mon = dayFirst === false ? a : b;
    if (mon > 12 && day <= 12) { const t = mon; mon = day; day = t; }   // obviously swapped
    const d = new Date(y, mon - 1, day, +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    return d.getMonth() === mon - 1 ? d : null;
  }
  const t = Date.parse(s);
  return isNaN(t) ? null : new Date(t);
}

function parseAnyDateStr(v, dayFirst) {
  const d = parseAnyDate(v, dayFirst);
  return d ? dateToStr(d) : null;
}

// Number from text: "1 234,5", "7.5", "7h" -> number or null
function numFrom(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v == null ? '' : v).trim().replace(/\s/g, '');
  if (!s) return null;
  const m = s.match(/-?\d+(?:[.,]\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(',', '.'));
  return isFinite(n) ? n : null;
}

/* ---------- CSV ---------- */

function parseCSV(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const firstLine = (text.split(/\r?\n/, 1)[0] || '');
  const cnt = { ',': 0, ';': 0, '\t': 0 };
  let inQ = false;
  for (let i = 0; i < firstLine.length; i++) {
    const c = firstLine[i];
    if (c === '"') inQ = !inQ;
    else if (!inQ && cnt[c] != null) cnt[c]++;
  }
  const delim = cnt[';'] > cnt[','] && cnt[';'] >= cnt['\t'] ? ';' : (cnt['\t'] > cnt[','] ? '\t' : ',');

  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  const header = (rows.shift() || []).map((h) => h.trim());
  return { header: header, rows: rows, delim: delim };
}

// Index of the first header that contains one of the words (case-insensitive); -1 if none
function findCol(header, words, skip) {
  const low = header.map((h) => h.toLowerCase());
  for (let w = 0; w < words.length; w++) {
    for (let i = 0; i < low.length; i++) {
      if (skip && skip.indexOf(i) >= 0) continue;
      if (low[i].indexOf(words[w]) >= 0) return i;
    }
  }
  return -1;
}
