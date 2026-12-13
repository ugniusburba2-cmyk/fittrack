/* =========================================================
   FitTrack – import your earlier records from CSV files
   (past workouts, meals and body weight). Loaded BEFORE app.js.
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
  weight: ['weight-template.csv', 'date,kg\n2026-12-01,84.0\n2026-12-08,83.6\n']
};

function openImportSheet() {
  const me = DB.workout.profiles.me, gf = DB.workout.profiles.gf;
  const fileBtn = (label, attr) => '<label class="btn">' + label + '<input type="file" hidden accept=".csv,.tsv,.txt,text/csv" ' + attr + '></label>';
  const s = openSheet({
    title: 'Import past records',
    body:
      '<p class="muted small">Load your earlier numbers from a spreadsheet saved as CSV. The first row must be the column names. Tap an example to see the layout.</p>' +
      '<label class="field mt12"><span>Workouts go to</span><select class="input" data-imp-profile>' +
        '<option value="me">' + esc(me.name) + '</option><option value="gf">' + esc(gf.name) + '</option></select></label>' +
      '<div class="btn-grid">' + fileBtn('Past workouts', 'data-rec-workouts') + fileBtn('Past meals', 'data-rec-meals') + '</div>' +
      '<div class="btn-grid mt12">' + fileBtn('Body weight', 'data-rec-weight') +
        '<label class="btn">Full backup<input type="file" hidden accept=".json,application/json" data-rec-backup></label></div>' +
      '<div class="btn-grid three mt16"><button type="button" class="btn sm" data-tpl="workouts">Example workouts</button><button type="button" class="btn sm" data-tpl="meals">Example meals</button><button type="button" class="btn sm" data-tpl="weight">Example weight</button></div>'
  });
  s.body.onclick = (e) => {
    const tp = e.target.closest('[data-tpl]');
    if (tp) { const t = TEMPLATES[tp.dataset.tpl]; downloadText(t[0], t[1], 'text/csv'); }
  };
  s.body.onchange = async (e) => {
    const t = e.target;
    if (!t.files || !t.files[0]) return;
    const file = t.files[0];
    const key = Object.keys(t.dataset)[0];
    t.value = '';
    const pid = $('[data-imp-profile]', s.body).value;
    if (key === 'recWorkouts') importWorkoutsCSV(file, pid);
    else if (key === 'recMeals') importMealsCSV(file);
    else if (key === 'recWeight') importWeightCSV(file);
    else if (key === 'recBackup') importBackup(file);
  };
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
