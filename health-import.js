/* =========================================================
   FitTrack health – Import
   - Past workouts / meals / body weight from CSV
   - Watch data: Apple Health export.xml, any CSV (with a column picker), or the JSON template
   Loaded BEFORE app.js.
   ========================================================= */

function downloadText(name, text, mime) {
  const blob = new Blob([text], { type: mime || 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const TEMPLATES = {
  workouts: ['workouts-template.csv',
    'date,exercise,weight_kg,reps\n2026-12-01,Lat pulldown,50,8\n2026-12-01,Lat pulldown,50,7\n2026-12-01,Seated row,45,9\n2026-12-03,Hack squat,60,10\n'],
  meals: ['meals-template.csv',
    'date,meal,name,grams,kcal,protein,carbs,fat\n2026-12-01,breakfast,Oats with milk,300,420,18,62,10\n2026-12-01,lunch,Chicken and rice,450,650,48,80,12\n'],
  weight: ['weight-template.csv', 'date,kg\n2026-12-01,84.0\n2026-12-08,83.6\n'],
  watchcsv: ['watch-daily-template.csv',
    'date,steps,resting_hr,hrv,spo2,stress,active_kcal,sleep_minutes,deep_minutes,rem_minutes,awake_minutes\n2026-12-01,9120,58,64,97,32,540,452,78,96,22\n'],
  watchjson: ['watch-template.json', JSON.stringify({
    daily: [{ date: '2026-12-01', steps: 9120, rhr: 58, hrv: 64, spo2: 97, stress: 32, activeKcal: 540 }],
    sleep: [{ date: '2026-12-01', start: '2026-11-30T23:10:00', end: '2026-12-01T07:00:00', deep: 78, rem: 96, light: 276, awake: 22 }],
    workouts: [{ date: '2026-12-01', type: 'Running', minutes: 40, kcal: 420, avgHr: 150, maxHr: 175 }]
  }, null, 2)]
};

/* ---------- The screen ---------- */

function renderImportBody(body) {
  const h = DB.health;
  const nSleep = Object.keys(h.sleep).length, nDaily = Object.keys(h.daily).length, nExt = h.ext.length;
  const me = DB.workout.profiles.me, gf = DB.workout.profiles.gf;
  const fileBtn = (label, attr, accept, cls) =>
    '<label class="btn ' + (cls || '') + '">' + label + '<input type="file" hidden accept="' + accept + '" ' + attr + '></label>';

  body.innerHTML =
    '<section class="card"><b>Your watch</b>' +
      '<p class="muted small mt8">Xiaomi has no public connection that a web app can use, so FitTrack reads files you export. Export once in a while and import again – days that are already in the app are updated, nothing is doubled.</p>' +
      '<div class="notice small mt12"><b>Data in the app</b>' + nSleep + ' nights of sleep · ' + nDaily + ' days of steps / heart rate · ' + nExt + ' watch workouts</div>' +
      '<button type="button" class="btn block mt12" data-act="help-watch">How do I get my Band 11 data?</button>' +
      '<div class="btn-grid mt12">' + fileBtn('Watch file', 'data-watch-file', '.csv,.tsv,.txt,.json,text/csv,application/json', 'primary') +
        fileBtn('Apple Health', 'data-apple-file', '.xml,text/xml,application/xml') + '</div>' +
      '<div class="btn-grid mt12"><button type="button" class="btn sm" data-tpl="watchcsv">Example CSV</button><button type="button" class="btn sm" data-tpl="watchjson">Example JSON</button></div>' +
    '</section>' +

    '<div class="section-title">Past records</div>' +
    '<section class="card"><p class="muted small">Load your earlier numbers from a spreadsheet (save it as CSV). The first row must be the column names. Open an example to see the layout.</p>' +
      '<div class="field-grid mt12"><label class="field"><span>Workouts go to</span><select class="input" data-imp-profile>' +
        '<option value="me">' + esc(me.name) + '</option><option value="gf">' + esc(gf.name) + '</option></select></label><span></span></div>' +
      '<div class="btn-grid">' + fileBtn('Past workouts', 'data-rec-workouts', '.csv,.tsv,.txt,text/csv') + fileBtn('Past meals', 'data-rec-meals', '.csv,.tsv,.txt,text/csv') + '</div>' +
      '<div class="btn-grid mt12">' + fileBtn('Body weight', 'data-rec-weight', '.csv,.tsv,.txt,text/csv') + fileBtn('Full backup', 'data-rec-backup', '.json,application/json') + '</div>' +
      '<div class="btn-grid three mt12"><button type="button" class="btn sm" data-tpl="workouts">Example workouts</button><button type="button" class="btn sm" data-tpl="meals">Example meals</button><button type="button" class="btn sm" data-tpl="weight">Example weight</button></div>' +
    '</section>' +

    (nSleep || nDaily || nExt
      ? '<section class="card"><button type="button" class="btn danger block" data-act="wipe-watch">Delete all imported watch data</button>' +
        '<p class="muted small mt8">Only sleep, steps, heart rate and watch workouts. Your food, lifts and weight stay.</p></section>' : '');

  body._onchange = (e) => {
    const t = e.target;
    if (!t.files || !t.files[0]) return;
    const file = t.files[0];
    const key = Object.keys(t.dataset)[0];
    t.value = '';
    const pid = $('[data-imp-profile]', body) ? $('[data-imp-profile]', body).value : 'me';
    if (key === 'watchFile') importWatchFile(file);
    else if (key === 'appleFile') importAppleHealth(file);
    else if (key === 'recWorkouts') importWorkoutsCSV(file, pid);
    else if (key === 'recMeals') importMealsCSV(file);
    else if (key === 'recWeight') importWeightCSV(file);
    else if (key === 'recBackup') importBackup(file);
  };

  return async (e) => {
    const tp = e.target.closest('[data-tpl]');
    if (tp) { const t = TEMPLATES[tp.dataset.tpl]; downloadText(t[0], t[1], t[0].endsWith('.json') ? 'application/json' : 'text/csv'); return; }
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'help-watch') openWatchHelp();
    if (a.dataset.act === 'wipe-watch') {
      if (!(await confirmDialog('Delete all sleep, steps, heart rate and watch workouts from the app? Sleep you typed in by hand is deleted too.', 'Delete', true))) return;
      DB.health.sleep = {}; DB.health.daily = {}; DB.health.ext = [];
      saveData(); renderHealth(); toast('Watch data deleted');
    }
  };
}

function openWatchHelp() {
  openSheet({
    title: 'Getting your Band 11 data in',
    full: true,
    body:
      '<p>FitTrack cannot talk to the Xiaomi watch or the Mi Fitness app directly. It reads files, so there are three ways in:</p>' +
      '<div class="card mt12"><b>1. Export from Mi Fitness</b><p class="small muted mt8">In Mi Fitness, look in your profile and account / privacy settings for an option to export or request your data. Xiaomi gives you a ZIP of files (sleep, heart rate, steps, workouts). Unzip it in the Files app, then use <b>Watch file</b> here and pick a CSV (or a JSON file in the example layout). The menu names can change between app versions, so look around if you do not see this exactly.</p></div>' +
      '<div class="card"><b>2. Through Apple Health</b><p class="small muted mt8">If Mi Fitness is allowed to write to Apple Health on your iPhone, open the Health app, tap your picture, choose <b>Export All Health Data</b>, unzip the file in Files and use <b>Apple Health</b> here and pick <b>export.xml</b>. Only data that really reached Apple Health is in that file.</p></div>' +
      '<div class="card"><b>3. Type or paste your own file</b><p class="small muted mt8">Use the <b>Example CSV / Example JSON</b> buttons to see the layout. An iPhone Shortcut can also write the JSON layout from Apple Health, and you import that.</p></div>' +
      '<p class="muted small mt12">After you pick a CSV you can choose which column is the date, sleep, steps and so on, and you see a preview before anything is saved. Scores in FitTrack come from its own formulas, so they will not match the numbers in the Xiaomi app.</p>'
  });
}

/* ---------- Apply a batch of watch data ---------- */

function applyHealthBatch(batch, source) {
  const h = DB.health;
  let nS = 0, nD = 0, nW = 0;
  Object.keys(batch.sleep || {}).forEach((d) => { const r = Object.assign({}, batch.sleep[d]); r.source = source; h.sleep[d] = r; nS++; });
  Object.keys(batch.daily || {}).forEach((d) => { const cur = ensureDaily(d); Object.assign(cur, batch.daily[d]); cur.source = source; nD++; });
  (batch.ext || []).forEach((w) => {
    const key = w.key || (w.date + '|' + w.type + '|' + Math.round(w.minutes || 0));
    const rec = Object.assign({}, w, { id: uid('w_'), source: source, key: key });
    const i = h.ext.findIndex((x) => x.key === key);
    if (i >= 0) h.ext[i] = rec; else h.ext.push(rec);
    nW++;
  });
  saveData();
  return { sleep: nS, daily: nD, workouts: nW };
}

function batchSummaryHtml(b) {
  const nS = Object.keys(b.sleep || {}).length, nD = Object.keys(b.daily || {}).length, nW = (b.ext || []).length;
  const dates = Object.keys(b.sleep || {}).concat(Object.keys(b.daily || {}), (b.ext || []).map((w) => w.date)).sort();
  return '<div class="card"><div class="h-statrow"><div><small>Nights of sleep</small><b class="num">' + nS + '</b></div>' +
    '<div><small>Days of data</small><b class="num">' + nD + '</b></div><div><small>Workouts</small><b class="num">' + nW + '</b></div></div>' +
    (dates.length ? '<p class="muted small mt12">' + esc(shortDate(dates[0])) + ' – ' + esc(shortDate(dates[dates.length - 1])) + '</p>' : '') + '</div>';
}

// Show what will be imported and wait for "Import"
function confirmBatch(title, batch, source, extraHtml) {
  const n = Object.keys(batch.sleep || {}).length + Object.keys(batch.daily || {}).length + (batch.ext || []).length;
  const s = openSheet({
    title: title,
    body: (extraHtml || '') + batchSummaryHtml(batch) +
      (n ? '<p class="muted small">Days that are already in the app are updated. Nothing else changes.</p>' : '<div class="notice err"><b>Nothing found</b>No usable rows. Check the date column and the format.</div>'),
    foot: '<button type="button" class="btn" data-no>Cancel</button>' + (n ? '<button type="button" class="btn primary" data-yes>Import</button>' : '')
  });
  s.foot.onclick = async (e) => {
    if (e.target.closest('[data-no]')) { closeSheet(); return; }
    if (!e.target.closest('[data-yes]')) return;
    const r = applyHealthBatch(batch, source);
    await closeAllSheets();
    rerender();
    toast('Imported ' + r.sleep + ' nights, ' + r.daily + ' days, ' + r.workouts + ' workouts', { ms: 4000 });
  };
}

/* ---------- Watch file: JSON or CSV ---------- */

async function importWatchFile(file) {
  let text;
  try { text = await file.text(); } catch (_) { toast('Could not read that file'); return; }
  const looksJson = /\.json$/i.test(file.name) || /^\s*[\[{]/.test(text);
  if (looksJson) {
    let j;
    try { j = JSON.parse(text); } catch (_) { toast('That JSON file is not valid'); return; }
    if (j && j.data && j.app === 'FitTrack') { toast('That is a FitTrack backup – use "Full backup" below'); return; }
    confirmBatch('Import watch data', batchFromJson(j), 'file');
    return;
  }
  openWatchCsvMapper(file.name, text);
}

function batchFromJson(j) {
  const b = { sleep: {}, daily: {}, ext: [] };
  const arr = (x) => Array.isArray(x) ? x : [];
  arr(j && j.daily).forEach((r) => {
    const d = parseAnyDateStr(r.date, true);
    if (!d) return;
    const o = {};
    ['steps', 'rhr', 'hrv', 'spo2', 'stress', 'activeKcal'].forEach((k) => { const v = numFrom(r[k]); if (v != null && v > 0) o[k] = v; });
    if (Object.keys(o).length) b.daily[d] = Object.assign(b.daily[d] || {}, o);
  });
  arr(j && j.sleep).forEach((r) => {
    const end = r.end ? parseAnyDate(r.end, true) : null, start = r.start ? parseAnyDate(r.start, true) : null;
    const d = parseAnyDateStr(r.date, true) || (end ? dateToStr(end) : null);
    if (!d) return;
    const awake = numFrom(r.awake) || 0;
    let total = numFrom(r.total);
    const deep = numFrom(r.deep) || 0, rem = numFrom(r.rem) || 0, light = numFrom(r.light) || 0;
    if (total == null) total = deep + rem + light || (start && end ? (end - start) / 60000 - awake : 0);
    if (!(total > 20)) return;
    const o = { total: Math.round(total), awake: awake };
    if (deep) o.deep = deep; if (rem) o.rem = rem; if (light) o.light = light;
    if (start) o.start = start.toISOString(); if (end) o.end = end.toISOString();
    if (!b.sleep[d] || b.sleep[d].total < o.total) b.sleep[d] = o;
  });
  arr(j && j.workouts).forEach((r) => {
    const d = parseAnyDateStr(r.date, true);
    const m = numFrom(r.minutes);
    if (!d || !(m > 0)) return;
    b.ext.push({ date: d, type: String(r.type || 'Workout'), minutes: m, kcal: numFrom(r.kcal) || 0, avgHr: numFrom(r.avgHr) || 0, maxHr: numFrom(r.maxHr) || 0 });
  });
  return b;
}

/* ---------- Watch CSV with a column picker ---------- */

const WATCH_FIELDS = {
  daily: [
    ['date', 'Date (day)', ['date', 'day', 'datum', 'time']],
    ['sleepStart', 'Fell asleep (time)', ['bedtime', 'fell asleep', 'sleep start', 'start']],
    ['sleepEnd', 'Woke up (time)', ['wake time', 'wake up', 'woke', 'sleep end', 'end']],
    ['sleepTotal', 'Total sleep', ['total sleep', 'sleep duration', 'sleep time', 'asleep', 'sleep']],
    ['deep', 'Deep sleep', ['deep']],
    ['rem', 'REM sleep', ['rem']],
    ['light', 'Light sleep', ['light', 'core']],
    ['awake', 'Awake in bed', ['awake']],
    ['steps', 'Steps', ['step']],
    ['rhr', 'Resting heart rate', ['resting', 'rhr', 'rest hr', 'heart']],
    ['hrv', 'HRV', ['hrv', 'variability']],
    ['spo2', 'Blood oxygen (SpO2)', ['spo2', 'oxygen', 'spo']],
    ['stress', 'Stress', ['stress']],
    ['activeKcal', 'Active calories', ['active', 'calorie', 'kcal', 'energy']]
  ],
  workouts: [
    ['date', 'Date', ['date', 'day', 'start', 'time']],
    ['type', 'Workout type', ['type', 'sport', 'activity', 'workout']],
    ['minutes', 'Duration', ['duration', 'minutes', 'time']],
    ['kcal', 'Calories', ['calorie', 'kcal', 'energy']],
    ['avgHr', 'Average heart rate', ['avg', 'average', 'heart']],
    ['maxHr', 'Max heart rate', ['max']]
  ]
};

const DURATION_KEYS = ['sleepTotal', 'deep', 'rem', 'light', 'awake', 'minutes'];

// "7h 30m", "07:30", "452" -> minutes, using the chosen unit for plain numbers
function durMin(v, unit) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  let m = s.match(/^(\d+)\s*h(?:ours?|r)?\s*(\d+)?\s*(?:m|min)?/i);
  if (m) return +m[1] * 60 + (+m[2] || 0);
  m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (m) return +m[1] * 60 + +m[2] + (+m[3] || 0) / 60;
  const n = numFrom(s);
  if (n == null) return null;
  return unit === 'hours' ? n * 60 : unit === 'seconds' ? n / 60 : n;
}

function guessUnit(csv, col) {
  if (col < 0) return 'minutes';
  const vals = csv.rows.slice(0, 200).map((r) => numFrom(r[col])).filter((x) => x != null && x > 0);
  const med = hMedian(vals);
  if (med == null) return 'minutes';
  return med < 24 ? 'hours' : med > 2000 ? 'seconds' : 'minutes';
}

function buildBatchFromCsv(csv, st) {
  const b = { sleep: {}, daily: {}, ext: [] };
  const col = st.cols;
  const cell = (r, k) => (col[k] >= 0 && col[k] != null ? r[col[k]] : '');
  const dayFirst = st.dayFirst;
  const num = (r, k) => { const v = numFrom(cell(r, k)); return v != null && v > 0 ? v : null; };
  const dur = (r, k) => { const v = durMin(cell(r, k), st.unit); return v != null && v > 0 ? v : null; };
  const acc = {};   // date -> field -> [values] (averaged or summed afterwards)

  csv.rows.forEach((r) => {
    if (st.kind === 'workouts') {
      const d = parseAnyDateStr(cell(r, 'date'), dayFirst);
      const m = dur(r, 'minutes');
      if (!d || !m) return;
      b.ext.push({ date: d, type: String(cell(r, 'type') || 'Workout').trim() || 'Workout', minutes: Math.round(m * 10) / 10, kcal: num(r, 'kcal') || 0, avgHr: num(r, 'avgHr') || 0, maxHr: num(r, 'maxHr') || 0 });
      return;
    }
    // Daily summary
    const start = col.sleepStart >= 0 ? parseAnyDate(cell(r, 'sleepStart'), dayFirst) : null;
    const end = col.sleepEnd >= 0 ? parseAnyDate(cell(r, 'sleepEnd'), dayFirst) : null;
    let d = col.date >= 0 ? parseAnyDateStr(cell(r, 'date'), dayFirst) : null;
    if (!d && end) d = dateToStr(end);
    if (!d) return;

    const awake = dur(r, 'awake') || 0;
    let total = dur(r, 'sleepTotal');
    const deep = dur(r, 'deep') || 0, rem = dur(r, 'rem') || 0, light = dur(r, 'light') || 0;
    if (total == null && deep + rem + light > 0) total = deep + rem + light;
    if (total == null && start && end) total = (end - start) / 60000 - awake;
    if (total > 20 && total < 1000) {
      const o = { total: Math.round(total), awake: Math.round(awake) };
      if (deep) o.deep = Math.round(deep); if (rem) o.rem = Math.round(rem); if (light) o.light = Math.round(light);
      if (start) o.start = start.toISOString(); if (end) o.end = end.toISOString();
      const wake = end ? dateToStr(end) : d;
      if (!b.sleep[wake] || b.sleep[wake].total < o.total) b.sleep[wake] = o;
    }
    ['steps', 'rhr', 'hrv', 'spo2', 'stress', 'activeKcal'].forEach((k) => {
      const v = num(r, k);
      if (v == null) return;
      if (!acc[d]) acc[d] = {};
      (acc[d][k] = acc[d][k] || []).push(v);
    });
  });

  Object.keys(acc).forEach((d) => {
    const o = {};
    Object.keys(acc[d]).forEach((k) => {
      const v = acc[d][k];
      o[k] = (k === 'steps' || k === 'activeKcal') ? v.reduce((s, x) => s + x, 0) : hAvg(v);
      o[k] = Math.round(o[k] * 10) / 10;
    });
    b.daily[d] = o;
  });
  return b;
}

function openWatchCsvMapper(fileName, text) {
  const csv = parseCSV(text);
  if (csv.header.length < 2 || !csv.rows.length) { toast('Could not read rows from that file'); return; }
  const st = { kind: 'daily', cols: {}, dayFirst: true, unit: 'minutes' };

  const detect = () => {
    const used = [];
    st.cols = {};
    WATCH_FIELDS[st.kind].forEach((f) => {
      const i = findCol(csv.header, f[2], used);
      st.cols[f[0]] = i;
      if (i >= 0) used.push(i);
    });
    const durCol = st.kind === 'workouts' ? st.cols.minutes : st.cols.sleepTotal;
    st.unit = guessUnit(csv, durCol);
  };
  detect();

  const sheet = openSheet({ title: 'Match the columns', full: true, body: '', foot: '<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn primary" data-yes>Preview</button>' });

  const draw = () => {
    const opts = (sel) => '<option value="-1"' + (sel < 0 ? ' selected' : '') + '>– not in this file –</option>' +
      csv.header.map((h, i) => '<option value="' + i + '"' + (sel === i ? ' selected' : '') + '>' + esc(h || ('Column ' + (i + 1))) + '</option>').join('');
    sheet.body.innerHTML =
      '<p class="muted small">' + esc(fileName) + ' · ' + csv.rows.length + ' rows. Pick which column holds each value.</p>' +
      '<div class="seg mt12"><button type="button" data-kind="daily"' + (st.kind === 'daily' ? ' class="on"' : '') + '>Per day / night</button>' +
        '<button type="button" data-kind="workouts"' + (st.kind === 'workouts' ? ' class="on"' : '') + '>Per workout</button></div>' +
      '<div class="field-grid mt12"><label class="field"><span>Dates are written</span><select class="input" data-dayfirst>' +
        '<option value="1"' + (st.dayFirst ? ' selected' : '') + '>Day first (31/12/2026)</option><option value="0"' + (!st.dayFirst ? ' selected' : '') + '>Month first (12/31/2026)</option></select></label>' +
      '<label class="field"><span>Durations are in</span><select class="input" data-unit>' +
        ['minutes', 'hours', 'seconds'].map((u) => '<option value="' + u + '"' + (st.unit === u ? ' selected' : '') + '>' + u + '</option>').join('') + '</select></label></div>' +
      WATCH_FIELDS[st.kind].map((f) => '<label class="field mt8"><span>' + esc(f[1]) + '</span><select class="input" data-col="' + f[0] + '">' + opts(st.cols[f[0]]) + '</select></label>').join('') +
      '<div class="section-title">First rows in the file</div><div class="card h-preview">' +
        '<table><tr>' + csv.header.slice(0, 8).map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr>' +
        csv.rows.slice(0, 3).map((r) => '<tr>' + r.slice(0, 8).map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</table></div>';
  };
  draw();

  sheet.body.onclick = (e) => {
    const k = e.target.closest('[data-kind]');
    if (k) { st.kind = k.dataset.kind; detect(); draw(); }
  };
  sheet.body.onchange = (e) => {
    const t = e.target;
    if (t.dataset.col) st.cols[t.dataset.col] = Number(t.value);
    if (t.matches('[data-dayfirst]')) st.dayFirst = t.value === '1';
    if (t.matches('[data-unit]')) st.unit = t.value;
  };
  sheet.foot.onclick = async (e) => {
    if (e.target.closest('[data-no]')) { closeSheet(); return; }
    if (!e.target.closest('[data-yes]')) return;
    if (st.cols.date == null || (st.cols.date < 0 && !(st.kind === 'daily' && st.cols.sleepEnd >= 0))) { toast('Pick the date column first'); return; }
    const batch = buildBatchFromCsv(csv, st);
    await closeSheet();
    confirmBatch('Import watch data', batch, 'csv');
  };
}

/* ---------- Apple Health export.xml (read in pieces, so big files work) ---------- */

async function importAppleHealth(file) {
  if (/\.zip$/i.test(file.name)) { toast('Unzip it first (tap the file in the Files app), then pick export.xml'); return; }
  const bar = openSheet({ title: 'Reading Apple Health…', body: '<div class="bar"><i data-p style="width:0%"></i></div><p class="muted small mt12" data-msg>Starting…</p>' });
  let cancelled = false;
  bar.opts.onClose = () => { cancelled = true; };
  try {
    const batch = await parseAppleHealth(file, (f, msg) => {
      const p = $('[data-p]', bar.body), m = $('[data-msg]', bar.body);
      if (p) p.style.width = Math.round(f * 100) + '%';
      if (m) m.textContent = msg;
    }, () => cancelled);
    if (cancelled) return;
    bar.opts.onClose = null;
    await closeSheet();
    confirmBatch('Import Apple Health', batch, 'apple');
  } catch (err) {
    console.error(err);
    bar.opts.onClose = null;
    await closeSheet();
    toast('Could not read that file: ' + (err.message || err));
  }
}

async function parseAppleHealth(file, progress, isCancelled) {
  const CHUNK = 4 * 1024 * 1024;
  const dec = new TextDecoder('utf-8');
  const attrRe = /([\w:]+)="([^"]*)"/g;
  const tagRe = /<(Record|Workout|WorkoutStatistics)\b([^>]*?)\/?>/g;
  const sums = { steps: {}, activeKcal: {} };    // date -> source -> total
  const avgs = { rhr: {}, hrv: {}, spo2: {} };   // date -> [values]
  const nights = {};                             // night -> source -> stage minutes
  const ext = [];
  let curW = null, pos = 0, tail = '', seen = 0;

  while (pos < file.size) {
    if (isCancelled()) return { sleep: {}, daily: {}, ext: [] };
    const buf = await file.slice(pos, pos + CHUNK).arrayBuffer();
    pos += CHUNK;
    const text = tail + dec.decode(buf, { stream: pos < file.size });
    const lt = text.lastIndexOf('<'), gt = text.lastIndexOf('>');
    let work = text;
    tail = '';
    if (lt > gt) { work = text.slice(0, lt); tail = text.slice(lt); }

    tagRe.lastIndex = 0;
    let m;
    while ((m = tagRe.exec(work))) {
      const a = {};
      let am;
      attrRe.lastIndex = 0;
      while ((am = attrRe.exec(m[2]))) a[am[1]] = am[2];

      if (m[1] === 'Record') {
        const type = a.type;
        if (!type) continue;
        seen++;
        const day = (a.startDate || '').slice(0, 10);
        const src = a.sourceName || '?';
        if (type === 'HKQuantityTypeIdentifierStepCount') {
          const v = parseFloat(a.value); if (v > 0) { const o = sums.steps[day] = sums.steps[day] || {}; o[src] = (o[src] || 0) + v; }
        } else if (type === 'HKQuantityTypeIdentifierActiveEnergyBurned') {
          const v = parseFloat(a.value); if (v > 0) { const o = sums.activeKcal[day] = sums.activeKcal[day] || {}; o[src] = (o[src] || 0) + v; }
        } else if (type === 'HKQuantityTypeIdentifierRestingHeartRate') {
          const v = parseFloat(a.value); if (v > 0) (avgs.rhr[day] = avgs.rhr[day] || []).push(v);
        } else if (type === 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN') {
          const v = parseFloat(a.value); if (v > 0) (avgs.hrv[day] = avgs.hrv[day] || []).push(v);
        } else if (type === 'HKQuantityTypeIdentifierOxygenSaturation') {
          let v = parseFloat(a.value); if (v > 0) { if (v <= 1) v *= 100; (avgs.spo2[day] = avgs.spo2[day] || []).push(v); }
        } else if (type === 'HKCategoryTypeIdentifierSleepAnalysis') {
          const s = parseAnyDate(a.startDate, true), e = parseAnyDate(a.endDate, true);
          if (!s || !e || e <= s) continue;
          const val = a.value || '';
          let stage = null;
          if (/AsleepDeep/.test(val)) stage = 'deep';
          else if (/AsleepREM/.test(val)) stage = 'rem';
          else if (/AsleepCore|AsleepUnspecified|Asleep$/.test(val)) stage = 'light';
          else if (/Awake/.test(val)) stage = 'awake';
          if (!stage) continue;                       // "in bed" is not sleep
          const key = dateToStr(new Date(s.getTime() + 6 * 3600 * 1000));   // a night belongs to the day you wake up
          const o = (nights[key] = nights[key] || {});
          const n = (o[src] = o[src] || { deep: 0, rem: 0, light: 0, awake: 0, start: null, end: null });
          n[stage] += (e - s) / 60000;
          if (stage !== 'awake') {
            if (!n.start || s < n.start) n.start = s;
            if (!n.end || e > n.end) n.end = e;
          }
        }
      } else if (m[1] === 'Workout') {
        const s = parseAnyDate(a.startDate, true);
        let mins = parseFloat(a.duration);
        if (a.durationUnit === 'sec') mins /= 60; else if (a.durationUnit === 'hr') mins *= 60;
        curW = null;
        if (!s || !(mins > 0)) continue;
        const type = (a.workoutActivityType || 'Workout').replace('HKWorkoutActivityType', '').replace(/([a-z])([A-Z])/g, '$1 $2');
        curW = { date: dateToStr(s), type: type, minutes: Math.round(mins * 10) / 10, kcal: Math.round(parseFloat(a.totalEnergyBurned) || 0), avgHr: 0, maxHr: 0, key: dateToStr(s) + '|' + type + '|' + (s.getHours() * 60 + s.getMinutes()) };
        ext.push(curW);
      } else if (m[1] === 'WorkoutStatistics' && curW && a.type === 'HKQuantityTypeIdentifierHeartRate') {
        curW.avgHr = Math.round(parseFloat(a.average) || 0);
        curW.maxHr = Math.round(parseFloat(a.maximum) || 0);
      }
    }
    progress(Math.min(pos / file.size, 1), Math.min(pos, file.size) / 1048576 > 1 ? Math.round(Math.min(pos, file.size) / 1048576) + ' of ' + Math.round(file.size / 1048576) + ' MB read' : 'Reading…');
    await new Promise((r) => setTimeout(r, 0));    // let the screen update
  }

  // Combine. When phone and watch both counted steps, keep the larger one (not the sum).
  const batch = { sleep: {}, daily: {}, ext: ext };
  const day = (d) => (batch.daily[d] = batch.daily[d] || {});
  ['steps', 'activeKcal'].forEach((k) => {
    Object.keys(sums[k]).forEach((d) => { const v = Math.max.apply(null, Object.keys(sums[k][d]).map((s) => sums[k][d][s])); if (v > 0) day(d)[k] = Math.round(v); });
  });
  Object.keys(avgs).forEach((k) => {
    Object.keys(avgs[k]).forEach((d) => { day(d)[k] = Math.round(hAvg(avgs[k][d]) * 10) / 10; });
  });
  Object.keys(nights).forEach((night) => {
    let best = null;
    Object.keys(nights[night]).forEach((src) => {
      const n = nights[night][src];
      const total = n.deep + n.rem + n.light;
      if (total > 20 && (!best || total > best.total)) best = { total: total, n: n };
    });
    if (!best || best.total > 1000) return;
    const n = best.n;
    const o = { total: Math.round(best.total), awake: Math.round(n.awake) };
    if (n.deep) o.deep = Math.round(n.deep); if (n.rem) o.rem = Math.round(n.rem); if (n.light) o.light = Math.round(n.light);
    if (n.start) o.start = n.start.toISOString(); if (n.end) o.end = n.end.toISOString();
    batch.sleep[night] = o;
  });
  return batch;
}

/* =========================================================
   Past records: workouts, meals, body weight
   ========================================================= */

async function readCSVFile(file) {
  let text;
  try { text = await file.text(); } catch (_) { toast('Could not read that file'); return null; }
  const csv = parseCSV(text);
  if (csv.header.length < 2 || !csv.rows.length) { toast('No rows found. The first row must be the column names.'); return null; }
  return csv;
}

// Can read "60x8", "60 × 8, 60 × 7" as sets
function parseSetText(s) {
  const out = [];
  String(s || '').split(/[,;\n]+/).forEach((part) => {
    const m = part.trim().match(/^(\d+(?:[.,]\d+)?)\s*(?:kg)?\s*[x×*]\s*(\d+)$/i);
    if (m) out.push({ w: Number(m[1].replace(',', '.')), reps: +m[2] });
  });
  return out;
}

async function importWorkoutsCSV(file, defaultProfile) {
  const csv = await readCSVFile(file);
  if (!csv) return;
  const hd = csv.header;
  const cDate = findCol(hd, ['date', 'day', 'data']);
  const cEx = findCol(hd, ['exercise', 'movement', 'lift', 'pratim', 'name']);
  const cW = findCol(hd, ['weight', 'kg', 'load', 'svoris']);
  const cR = findCol(hd, ['reps', 'repetition', 'rep', 'pakartoj']);
  const cWho = findCol(hd, ['person', 'profile', 'who', 'user']);
  if (cDate < 0 || cEx < 0 || (cW < 0 && cR < 0)) { toast('Need columns for date, exercise and weight / reps. Open "Example workouts".'); return; }

  const names = { me: DB.workout.profiles.me.name.toLowerCase(), gf: DB.workout.profiles.gf.name.toLowerCase() };
  const sessions = {};   // 'profile|date' -> { exercises: Map }
  let sets = 0, skipped = 0;
  csv.rows.forEach((r) => {
    const date = parseAnyDateStr(r[cDate], true);
    const name = String(r[cEx] || '').trim();
    if (!date || !name) { skipped++; return; }
    let pid = defaultProfile;
    if (cWho >= 0) {
      const w = String(r[cWho] || '').trim().toLowerCase();
      if (w === 'gf' || w === 'girlfriend' || w === names.gf) pid = 'gf';
      else if (w === 'me' || w === names.me) pid = 'me';
    }
    let list = [];
    if (cR >= 0) {
      const reps = numFrom(r[cR]);
      const w = cW >= 0 ? numFrom(r[cW]) : 0;
      if (reps > 0) list = [{ w: w > 0 ? w : 0, reps: Math.round(reps) }];
    }
    if (!list.length) list = parseSetText(cW >= 0 ? r[cW] : '').concat(cR >= 0 ? parseSetText(r[cR]) : []);
    if (!list.length) { skipped++; return; }
    const key = pid + '|' + date;
    const s = sessions[key] = sessions[key] || { pid: pid, date: date, ex: {}, order: [] };
    const k = exKey(name);
    if (!s.ex[k]) { s.ex[k] = { name: name, sets: [] }; s.order.push(k); }
    list.forEach((x) => { s.ex[k].sets.push(x); sets++; });
  });

  const keys = Object.keys(sessions).sort();
  if (!keys.length) { toast('No usable rows found'); return; }
  const dates = keys.map((k) => sessions[k].date).sort();
  const counts = { me: 0, gf: 0 };
  keys.forEach((k) => counts[sessions[k].pid]++);

  const s = openSheet({
    title: 'Import past workouts',
    body: '<div class="card"><div class="h-statrow"><div><small>Workouts</small><b class="num">' + keys.length + '</b></div><div><small>Sets</small><b class="num">' + sets + '</b></div>' +
      '<div><small>Skipped rows</small><b class="num">' + skipped + '</b></div></div>' +
      '<p class="muted small mt12">' + esc(shortDate(dates[0])) + ' – ' + esc(shortDate(dates[dates.length - 1])) + ' · ' +
      (counts.me ? counts.me + ' for ' + esc(DB.workout.profiles.me.name) : '') + (counts.me && counts.gf ? ' · ' : '') + (counts.gf ? counts.gf + ' for ' + esc(DB.workout.profiles.gf.name) : '') + '</p></div>' +
      '<p class="muted small">If you import the same file again, those days are replaced, not doubled. Workouts you logged in the app on other days are not touched.</p>',
    foot: '<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn primary" data-yes>Import</button>'
  });
  s.foot.onclick = async (e) => {
    if (e.target.closest('[data-no]')) { closeSheet(); return; }
    if (!e.target.closest('[data-yes]')) return;
    keys.forEach((k) => {
      const x = sessions[k];
      const p = DB.workout.profiles[x.pid];
      const id = 'imp_' + x.date;
      p.sessions = p.sessions.filter((q) => q.id !== id);
      const at = strToDate(x.date).getTime() + 12 * 3600 * 1000;
      p.sessions.push({ id: id, date: x.date, templateId: null, templateName: 'Imported', startedAt: at, finishedAt: at, exercises: x.order.map((o) => x.ex[o]) });
    });
    saveData();
    await closeAllSheets();
    rerender();
    toast('Imported ' + keys.length + ' workouts');
  };
}

async function importMealsCSV(file) {
  const csv = await readCSVFile(file);
  if (!csv) return;
  const hd = csv.header;
  const cDate = findCol(hd, ['date', 'day', 'data']);
  const cName = findCol(hd, ['name', 'food', 'item', 'description', 'meal name']);
  const cMeal = findCol(hd, ['meal', 'type'], [cName]);
  const cG = findCol(hd, ['gram', 'weight', 'amount', 'qty']);
  const cK = findCol(hd, ['kcal', 'calorie', 'energy']);
  const cP = findCol(hd, ['protein']), cC = findCol(hd, ['carb']), cF = findCol(hd, ['fat']);
  if (cDate < 0 || cName < 0 || cK < 0) { toast('Need columns for date, name and kcal. Open "Example meals".'); return; }

  const mealOf = (v) => {
    const s = String(v || '').toLowerCase();
    if (/break|pusryc|morning/.test(s)) return 'breakfast';
    if (/lunch|pietu|pietūs/.test(s)) return 'lunch';
    if (/dinner|supper|vakar/.test(s)) return 'dinner';
    return 'snacks';
  };
  const adds = [];
  let skipped = 0;
  csv.rows.forEach((r) => {
    const date = parseAnyDateStr(r[cDate], true);
    const name = String(r[cName] || '').trim();
    const kcal = numFrom(r[cK]);
    if (!date || !name || kcal == null) { skipped++; return; }
    const g = cG >= 0 ? numFrom(r[cG]) : null;
    const grams = g > 0 ? g : 100;
    const f = 100 / grams;   // values in the file are for the whole portion
    adds.push({ date: date, meal: cMeal >= 0 ? mealOf(r[cMeal]) : 'snacks', entry: {
      id: uid('e_'), foodId: null, name: name, brand: 'Imported', grams: grams, amount: grams, unit: 'g',
      per100: cleanPer100({ kcal: kcal * f, protein: (cP >= 0 ? numFrom(r[cP]) || 0 : 0) * f, carbs: (cC >= 0 ? numFrom(r[cC]) || 0 : 0) * f, fat: (cF >= 0 ? numFrom(r[cF]) || 0 : 0) * f, fiber: 0, sugar: 0 }),
      time: Date.now()
    } });
  });
  if (!adds.length) { toast('No usable rows found'); return; }
  const days = Array.from(new Set(adds.map((a) => a.date))).sort();
  const s = openSheet({
    title: 'Import past meals',
    body: '<div class="card"><div class="h-statrow"><div><small>Food entries</small><b class="num">' + adds.length + '</b></div><div><small>Days</small><b class="num">' + days.length + '</b></div><div><small>Skipped rows</small><b class="num">' + skipped + '</b></div></div>' +
      '<p class="muted small mt12">' + esc(shortDate(days[0])) + ' – ' + esc(shortDate(days[days.length - 1])) + '</p></div>' +
      '<p class="muted small">Entries are added to the diary. Importing the same file twice would add them twice, so only import it once.</p>',
    foot: '<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn primary" data-yes>Import</button>'
  });
  s.foot.onclick = async (e) => {
    if (e.target.closest('[data-no]')) { closeSheet(); return; }
    if (!e.target.closest('[data-yes]')) return;
    adds.forEach((a) => { const day = ensureDay(a.date); (day[a.meal] = day[a.meal] || []).push(a.entry); });
    saveData();
    await closeAllSheets();
    rerender();
    toast('Imported ' + adds.length + ' food entries');
  };
}

async function importWeightCSV(file) {
  const csv = await readCSVFile(file);
  if (!csv) return;
  const cDate = findCol(csv.header, ['date', 'day', 'data']);
  const cKg = findCol(csv.header, ['kg', 'weight', 'svoris'], [cDate]);
  if (cDate < 0 || cKg < 0) { toast('Need columns for date and kg. Open "Example weight".'); return; }
  const rows = [];
  csv.rows.forEach((r) => {
    const d = parseAnyDateStr(r[cDate], true), kg = numFrom(r[cKg]);
    if (d && kg >= 20 && kg <= 400) rows.push({ date: d, kg: round(kg, 2) });
  });
  if (!rows.length) { toast('No usable rows found'); return; }
  const s = openSheet({
    title: 'Import body weight',
    body: '<div class="card"><b class="num" style="font-size:24px">' + rows.length + '</b> <span class="muted">weigh-ins</span><p class="muted small mt8">Days that already have a weight are updated.</p></div>',
    foot: '<button type="button" class="btn" data-no>Cancel</button><button type="button" class="btn primary" data-yes>Import</button>'
  });
  s.foot.onclick = async (e) => {
    if (e.target.closest('[data-no]')) { closeSheet(); return; }
    if (!e.target.closest('[data-yes]')) return;
    rows.forEach((r) => {
      const ex = DB.weights.find((w) => w.date === r.date);
      if (ex) ex.kg = r.kg; else DB.weights.push({ id: uid('w_'), date: r.date, kg: r.kg });
    });
    saveData();
    await closeAllSheets();
    rerender();
    toast('Imported ' + rows.length + ' weigh-ins');
  };
}
