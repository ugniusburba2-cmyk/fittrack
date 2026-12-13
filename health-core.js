/* =========================================================
   FitTrack health – core (data, scores, helpers)

   Loaded BEFORE app.js. This file only declares things; it uses
   helpers from app.js (DB, addDays, clamp ...) later, when called.

   All scores are simple ESTIMATES made by FitTrack's own formulas
   from the numbers you log or import. They are not medical advice
   and are not the same as the scores of any watch or other app.

   Stored in DB.health:
     sleepTarget – wanted sleep in minutes (default 480)
     sleep       – { 'YYYY-MM-DD' (wake-up day): { total, deep, rem, light, awake, start, end, source } }
     daily       – { 'YYYY-MM-DD': { steps, rhr, hrv, spo2, stress, activeKcal, source } }
     ext         – watch workouts: [{ id, date, type, minutes, kcal, avgHr, maxHr, source, key }]
     habits      – { defs: [{ id, name }], log: { 'YYYY-MM-DD': [habitId] } }
     journal     – { 'YYYY-MM-DD': 'text' }
     muscleMap   – { [exercise key]: muscle id }   (your own corrections)
   ========================================================= */

function defaultHealth() {
  return { sleepTarget: 480, sleep: {}, daily: {}, ext: [], habits: { defs: [], log: {} }, journal: {}, muscleMap: {} };
}

// Fill in anything missing (new install, old backup, half-valid file)
function healthDefaults(h) {
  const out = Object.assign(defaultHealth(), h && typeof h === 'object' ? h : {});
  ['sleep', 'daily', 'journal', 'muscleMap'].forEach((k) => {
    if (!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k])) out[k] = {};
  });
  out.ext = Array.isArray(out.ext) ? out.ext : [];
  out.habits = out.habits && typeof out.habits === 'object' ? out.habits : {};
  out.habits.defs = Array.isArray(out.habits.defs) ? out.habits.defs : [];
  out.habits.log = out.habits.log && typeof out.habits.log === 'object' ? out.habits.log : {};
  out.sleepTarget = Number(out.sleepTarget) > 0 ? Number(out.sleepTarget) : 480;
  return out;
}

/* ---------- Small maths ---------- */

function hMedian(arr) {
  const a = arr.filter((x) => typeof x === 'number' && isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

function hAvg(arr) {
  const a = arr.filter((x) => typeof x === 'number' && isFinite(x));
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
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

function fmtDur(min) {                   // 452 -> "7h 32m"
  if (min == null || !isFinite(min)) return '–';
  const m = Math.round(min);
  return Math.floor(m / 60) + 'h ' + pad(m % 60) + 'm';
}

function fmtClockTime(iso) {             // ISO string -> "23:15"
  if (!iso) return '–';
  const d = new Date(iso);
  return isNaN(d) ? '–' : pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function ensureDaily(date) {
  if (!DB.health.daily[date]) DB.health.daily[date] = {};
  return DB.health.daily[date];
}

/* ---------- Sleep score (0-100) ----------
   55 % how close you got to your sleep target
   25 % share of deep + REM sleep (40 % or more counts as full marks)
   20 % sleep efficiency (time asleep versus awake in bed)           */
function sleepScore(n) {
  if (!n || !(n.total > 0)) return null;
  const target = DB.health.sleepTarget || 480;
  const dur = 100 * Math.min(n.total / target, 1);
  const awake = n.awake || 0;
  const eff = n.total / (n.total + awake);
  const effScore = clamp((eff - 0.75) / 0.2, 0, 1) * 100;
  const restorative = (n.deep || 0) + (n.rem || 0);
  let score;
  if (restorative > 0) {
    const stage = clamp(restorative / n.total / 0.4, 0, 1) * 100;
    score = 0.55 * dur + 0.25 * stage + 0.2 * effScore;
  } else {
    score = 0.8 * dur + 0.2 * effScore;
  }
  return Math.round(clamp(score, 0, 100));
}

// Typical value of a daily number over the previous `days` days (needs at least 3 values)
function hBaseline(field, date, days) {
  const vals = [];
  for (let i = 1; i <= days; i++) {
    const d = DB.health.daily[addDays(date, -i)];
    if (d && d[field] > 0) vals.push(d[field]);
  }
  return vals.length >= 3 ? hMedian(vals) : null;
}

/* ---------- Strain (0-100) ----------
   Points from lifting (5 per set), watch workouts (minutes x intensity)
   and steps, squeezed onto 0-100 so that very big days level off.    */
function liftSetsOn(date) {
  const p = DB.workout.profiles.me;
  let n = 0;
  (p.sessions || []).forEach((s) => {
    if (s.date === date) (s.exercises || []).forEach((e) => { n += (e.sets || []).length; });
  });
  return n;
}

function strainPoints(date) {
  const h = DB.health;
  const d = h.daily[date];
  const sets = liftSetsOn(date);
  const ext = h.ext.filter((w) => w.date === date);
  if (!sets && !ext.length && !(d && d.steps > 0) && !h.sleep[date]) return null;
  let pts = sets * 5;
  ext.forEach((w) => {
    const f = w.avgHr ? clamp((w.avgHr - 90) / 80, 0.2, 1.3) : 0.6;
    pts += (w.minutes || 0) * f * 0.8;
  });
  if (d && d.steps > 0) pts += (d.steps / 1000) * 1.5;
  return pts;
}

function strainScore(date) {
  const pts = strainPoints(date);
  if (pts == null) return null;
  return Math.round(100 * (1 - Math.exp(-pts / 140)));
}

/* ---------- Recovery (0-100) ----------
   45 % last night's sleep score
   25 % resting heart rate versus your 14-day normal (lower is fine)
   30 % heart-rate variability versus your 14-day normal (higher is better)
   minus up to 12 points after a very hard day before.
   Missing parts are left out and the rest is scaled up.            */
function recoveryScore(date) {
  const h = DB.health;
  const d = h.daily[date] || {};
  const parts = [];
  const ss = sleepScore(h.sleep[date]);
  if (ss != null) parts.push({ w: 0.45, v: ss });
  const rb = hBaseline('rhr', date, 14);
  if (d.rhr > 0 && rb) parts.push({ w: 0.25, v: clamp(100 - 9 * Math.max(0, d.rhr - rb), 0, 100) });
  const hb = hBaseline('hrv', date, 14);
  if (d.hrv > 0 && hb) parts.push({ w: 0.3, v: clamp((d.hrv / hb - 0.7) / 0.3 * 100, 0, 100) });
  if (!parts.length) return null;
  const wsum = parts.reduce((s, p) => s + p.w, 0);
  let score = parts.reduce((s, p) => s + p.w * p.v, 0) / wsum;
  const prev = strainScore(addDays(date, -1));
  if (prev != null) score -= 12 * prev / 100;
  return Math.round(clamp(score, 0, 100));
}

function recoveryAdvice(r) {
  if (r == null) return { id: 'none', label: 'No data', text: 'Log last night\'s sleep or import your watch data to get a recovery score.' };
  if (r >= 67) return { id: 'green', label: 'Recovered', text: 'Good day to push. Go for the top of your rep range and add weight where you hit the ceiling.' };
  if (r >= 34) return { id: 'yellow', label: 'Moderate', text: 'Train as planned. Stop sets 1–2 reps before failure and do not add extra sets today.' };
  return { id: 'red', label: 'Low', text: 'Recovery is low. Keep today light or take a rest day, and get to bed early.' };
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
