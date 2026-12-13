/* =========================================================
   FitTrack health – screens
   Today dashboard, Health tab (Sleep / Insights / Import).
   Loaded BEFORE app.js; app.js calls renderToday() and renderHealth().
   ========================================================= */

/* ---------- Small drawing helpers ---------- */

// Round progress ring. pct 0-100 (or null = no data). cls picks the colour in styles.css.
function hRing(pct, cls, big, small) {
  const C = 2 * Math.PI * 44;
  const has = pct != null;
  const off = has ? C * (1 - clamp(pct, 0, 100) / 100) : C;
  return '<div class="h-ring ' + cls + (has ? '' : ' empty') + '">' +
    '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="track" cx="50" cy="50" r="44"/>' +
    '<circle class="fill" cx="50" cy="50" r="44" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/></svg>' +
    '<div class="h-ring-text"><b class="num">' + (has ? Math.round(pct) : '–') + '</b></div></div>' +
    '<div class="h-ring-label"><b>' + esc(big) + '</b><small>' + esc(small) + '</small></div>';
}

function hHasAnyWatchData() {
  const h = DB.health;
  return Object.keys(h.sleep).length > 0 || Object.keys(h.daily).length > 0 || h.ext.length > 0;
}

function latestSleepDate() {
  const t = todayStr();
  return Object.keys(DB.health.sleep).filter((d) => d <= t).sort().pop() || null;
}

function habitStreak(id) {
  const log = DB.health.habits.log;
  let d = todayStr();
  if (!(log[d] || []).includes(id)) d = addDays(d, -1);   // today not done yet: streak still counts from yesterday
  let n = 0;
  while ((log[d] || []).includes(id) && n < 3650) { n++; d = addDays(d, -1); }
  return n;
}

/* =========================================================
   Today
   ========================================================= */

function renderToday() {
  const t = todayStr();
  const h = DB.health;
  const rec = recoveryScore(t);
  const sleepN = h.sleep[t];
  const sl = sleepScore(sleepN);
  const stn = strainScore(t);
  const adv = recoveryAdvice(rec);
  const goals = DB.settings.goals;
  const tot = dayTotals(getDay(t));
  const daily = h.daily[t] || {};
  const water = getDay(t).water || 0;
  const me = DB.workout.profiles.me;
  const sets = liftSetsOn(t);
  const logToday = h.habits.log[t] || [];
  const kcalLeft = goals.kcal - tot.kcal;
  const protLeft = goals.protein - tot.protein;

  const habitsHtml = h.habits.defs.length
    ? h.habits.defs.map((hb) => {
        const on = logToday.includes(hb.id);
        const streak = habitStreak(hb.id);
        return '<button type="button" class="h-habit' + (on ? ' on' : '') + '" data-act="habit" data-id="' + esc(hb.id) + '">' +
          '<span class="h-check">' + (on ? ICON.check : '') + '</span>' +
          '<span class="grow ellipsis">' + esc(hb.name) + '</span>' +
          (streak > 1 ? '<span class="h-streak">' + streak + ' days</span>' : '') + '</button>';
      }).join('')
    : '<p class="muted small">Track small daily things like creatine, a walk or stretching.</p>' +
      '<div class="chips mt8">' + ['Creatine', 'Walk', 'Stretching', 'Sunlight'].map((n) =>
        '<button type="button" class="chip" data-act="habit-new" data-name="' + n + '">+ ' + n + '</button>').join('') + '</div>';

  $('#screen').innerHTML =
    '<div class="topbar"><div><h1>Today</h1><div class="muted small">' + esc(shortDate(t, true)) + '</div></div></div>' +

    '<section class="card h-hero">' +
      '<div class="h-rings">' +
        '<div class="h-ring-col">' + hRing(rec, 'rec-' + adv.id, 'Recovery', rec == null ? 'no data' : adv.label.toLowerCase()) + '</div>' +
        '<div class="h-ring-col">' + hRing(sl, 'sleep', 'Sleep', sleepN ? fmtDur(sleepN.total) : 'not logged') + '</div>' +
        '<div class="h-ring-col">' + hRing(stn, 'strain', 'Strain', stn == null ? 'no data' : (stn >= 66 ? 'high' : stn >= 33 ? 'medium' : 'light')) + '</div>' +
      '</div>' +
      '<p class="h-advice ' + adv.id + '"><b>' + esc(adv.label) + '.</b> ' + esc(adv.text) + '</p>' +
    '</section>' +

    (!hHasAnyWatchData()
      ? '<section class="card h-empty"><b>Get your data in</b><p class="muted small mt8">Log last night\'s sleep by hand, or import your watch data from a file. Scores appear as soon as there is sleep data.</p>' +
        '<div class="btn-grid mt12"><button type="button" class="btn primary" data-act="log-sleep">Log sleep</button>' +
        '<button type="button" class="btn" data-act="open-import">Import data</button></div></section>'
      : '') +

    '<div class="h-grid">' +
      '<button type="button" class="h-tile" data-act="open-diary"><span class="muted small">Calories left</span><b class="num' + (kcalLeft < 0 ? ' over' : '') + '">' + fmtKcal(Math.abs(kcalLeft)) + (kcalLeft < 0 ? ' over' : '') + '</b>' +
        '<small class="muted">' + fmtKcal(tot.kcal) + ' of ' + fmtKcal(goals.kcal) + '</small></button>' +
      '<button type="button" class="h-tile" data-act="open-diary"><span class="muted small">Protein left</span><b class="num">' + fmtG(Math.max(0, protLeft)) + ' g</b>' +
        '<small class="muted">' + fmtG(tot.protein) + ' of ' + fmtG(goals.protein) + ' g</small></button>' +
      '<div class="h-tile"><span class="muted small">Steps</span><b class="num">' + (daily.steps > 0 ? Math.round(daily.steps).toLocaleString('en-GB') : '–') + '</b>' +
        '<small class="muted">' + (daily.rhr > 0 ? 'Resting HR ' + Math.round(daily.rhr) : 'from your watch import') + '</small></div>' +
      '<button type="button" class="h-tile" data-act="open-diary"><span class="muted small">Water</span><b class="num">' + water + ' ml</b>' +
        '<small class="muted">goal ' + (goals.water || 0) + ' ml</small></button>' +
    '</div>' +

    '<section class="card">' +
      '<div class="row between"><div><div class="muted small">Training</div>' +
        '<div class="h-big">' + (me.active ? 'Workout in progress' : sets ? sets + ' sets done today' : 'No workout yet today') + '</div></div>' +
        '<button type="button" class="btn sm primary" data-act="open-workout">' + (me.active ? 'Resume' : 'Open') + '</button></div>' +
    '</section>' +

    '<div class="section-title">Habits</div>' +
    '<section class="card">' + habitsHtml +
      (h.habits.defs.length ? '<div class="btn-grid mt12"><button type="button" class="btn sm" data-act="habit-new">+ New habit</button>' +
        '<button type="button" class="btn sm" data-act="habit-manage">Edit list</button></div>' : '') + '</section>' +

    '<div class="section-title">Journal</div>' +
    '<section class="card"><textarea class="input" rows="3" maxlength="2000" data-journal placeholder="How did today feel? Sleep, energy, mood, soreness…">' + esc(h.journal[t] || '') + '</textarea></section>';

  const screen = $('#screen');
  screen.oninput = (e) => {
    if (e.target.matches('[data-journal]')) {
      const v = e.target.value;
      if (v.trim()) DB.health.journal[t] = v; else delete DB.health.journal[t];
      saveSoon();
    }
  };
  screen.onclick = async (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'open-diary') { UI.date = todayStr(); go('diary'); }
    if (act === 'open-workout') go('workout');
    if (act === 'log-sleep') openSleepEditor(null);
    if (act === 'open-import') { UI.healthTab = 'data'; go('health'); }
    if (act === 'habit') {
      const id = a.dataset.id;
      const log = DB.health.habits.log;
      const list = (log[t] || []).slice();
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1); else list.push(id);
      if (list.length) log[t] = list; else delete log[t];
      saveData(); renderToday();
    }
    if (act === 'habit-new') {
      let name = a.dataset.name;
      if (!name) name = await askText('New habit', 'Name', '');
      if (!name) return;
      DB.health.habits.defs.push({ id: uid('h_'), name: name.trim().slice(0, 40) });
      saveData(); renderToday();
    }
    if (act === 'habit-manage') openHabitManager();
  };
}

function openHabitManager() {
  const draw = () => DB.health.habits.defs.map((hb) =>
    '<div class="list-item"><div class="grow"><div class="title">' + esc(hb.name) + '</div></div>' +
    '<button type="button" class="icon-btn plain" data-del="' + esc(hb.id) + '" aria-label="Delete habit">' + ICON.trash + '</button></div>').join('') ||
    '<p class="muted">No habits.</p>';
  const s = openSheet({ title: 'Habits', body: '<div class="card tight" data-list>' + draw() + '</div>' });
  s.body.onclick = async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    const hb = DB.health.habits.defs.find((x) => x.id === b.dataset.del);
    if (!hb) return;
    if (!(await confirmDialog('Delete the habit "' + hb.name + '" and its history?', 'Delete', true))) return;
    DB.health.habits.defs = DB.health.habits.defs.filter((x) => x.id !== hb.id);
    Object.keys(DB.health.habits.log).forEach((d) => {
      DB.health.habits.log[d] = DB.health.habits.log[d].filter((x) => x !== hb.id);
      if (!DB.health.habits.log[d].length) delete DB.health.habits.log[d];
    });
    saveData();
    const list = $('[data-list]', s.body);
    if (list) list.innerHTML = draw();
    if (UI.tab === 'today') renderToday();
  };
}

/* =========================================================
   Health tab: Sleep | Insights | Import
   ========================================================= */

function renderHealth() {
  if (!UI.healthTab) UI.healthTab = 'sleep';
  const tab = UI.healthTab;
  const seg = '<div class="seg">' + [['sleep', 'Sleep'], ['insights', 'Insights'], ['data', 'Import']].map((x) =>
    '<button type="button" data-hseg="' + x[0] + '"' + (tab === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>').join('') + '</div>';

  $('#screen').innerHTML = '<div class="topbar"><h1>Health</h1></div>' + seg + '<div id="h-body" class="mt12"></div>';
  const screen = $('#screen');
  const body = $('#h-body');
  let handler = null;
  if (tab === 'sleep') handler = renderSleepBody(body);
  else if (tab === 'insights') handler = renderInsightsBody(body);
  else handler = renderImportBody(body);

  screen.onclick = (e) => {
    const sg = e.target.closest('[data-hseg]');
    if (sg) { UI.healthTab = sg.dataset.hseg; renderHealth(); window.scrollTo(0, 0); return; }
    if (handler) handler(e);
  };
  screen.onchange = (e) => { if (body._onchange) body._onchange(e); };
}

/* ---------- Sleep ---------- */

function sleepStageBar(n) {
  const parts = [['deep', n.deep || 0], ['rem', n.rem || 0], ['light', n.light != null ? n.light : Math.max(0, n.total - (n.deep || 0) - (n.rem || 0))], ['awake', n.awake || 0]];
  const sum = parts.reduce((s, p) => s + p[1], 0);
  if (!(sum > 0)) return '';
  const names = { deep: 'Deep', rem: 'REM', light: 'Light', awake: 'Awake' };
  return '<div class="h-stages">' + parts.filter((p) => p[1] > 0).map((p) =>
    '<i class="st-' + p[0] + '" style="flex:' + p[1] + '"></i>').join('') + '</div>' +
    '<div class="h-stage-legend">' + parts.filter((p) => p[1] > 0).map((p) =>
      '<span><i class="st-' + p[0] + '"></i>' + names[p[0]] + ' <b class="num">' + fmtDur(p[1]) + '</b></span>').join('') + '</div>';
}

function sleepBars(dates) {
  const W = 340, H = 150, L = 8, R = 8, T = 10, B = 24;
  const target = DB.health.sleepTarget;
  const max = Math.max(target * 1.25, ...dates.map((d) => (DB.health.sleep[d] || {}).total || 0));
  const bw = (W - L - R) / dates.length;
  const y = (m) => T + (1 - m / max) * (H - T - B);
  let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Sleep per night">';
  s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(target) + '" y2="' + y(target) + '" stroke-dasharray="4 4"/>';
  dates.forEach((d, i) => {
    const n = DB.health.sleep[d];
    const x = L + i * bw + bw * 0.18;
    const w = bw * 0.64;
    if (n && n.total > 0) {
      const sc = sleepScore(n);
      const cls = sc >= 80 ? 'good' : sc >= 55 ? 'mid' : 'low';
      s += '<rect class="h-bar ' + cls + '" x="' + x.toFixed(1) + '" y="' + y(n.total).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (H - B - y(n.total)).toFixed(1) + '" rx="4"/>';
    } else {
      s += '<rect class="h-bar none" x="' + x.toFixed(1) + '" y="' + (H - B - 3) + '" width="' + w.toFixed(1) + '" height="3" rx="1.5"/>';
    }
    if (dates.length <= 14 || i % 2 === 0) s += '<text class="axis" x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle">' + strToDate(d).getDate() + '</text>';
  });
  return s + '</svg>';
}

function renderSleepBody(body) {
  const h = DB.health;
  const last = latestSleepDate();
  const n = last ? h.sleep[last] : null;
  const days = lastDays(14);
  const week = lastDays(7).map((d) => h.sleep[d]).filter((x) => x && x.total > 0);
  const avgTotal = hAvg(week.map((x) => x.total));
  const avgScore = hAvg(week.map((x) => sleepScore(x)));
  const debt = week.reduce((s, x) => s + Math.max(0, h.sleepTarget - x.total), 0);
  const all = Object.keys(h.sleep).sort().reverse();
  const targetOpts = []; for (let m = 360; m <= 600; m += 30) targetOpts.push(m);

  body.innerHTML =
    (n
      ? '<section class="card"><div class="row between"><div><div class="muted small">' + esc(last === todayStr() ? 'Last night' : shortDate(last, true)) + '</div>' +
          '<div class="h-big num">' + fmtDur(n.total) + '</div>' +
          '<div class="muted small">' + (n.start && n.end ? fmtClockTime(n.start) + ' → ' + fmtClockTime(n.end) : 'Times not recorded') + '</div></div>' +
          '<div class="h-ring-col small">' + hRing(sleepScore(n), 'sleep', '', '') + '</div></div>' + sleepStageBar(n) + '</section>'
      : '<section class="card h-empty"><b>No sleep logged yet</b><p class="muted small mt8">Add a night by hand or import it from your watch.</p></section>') +

    '<div class="btn-grid"><button type="button" class="btn primary" data-act="sleep-add">Log sleep</button>' +
      '<button type="button" class="btn" data-act="sleep-import">Import from watch</button></div>' +

    '<div class="section-title">Last 14 nights</div>' +
    '<section class="card">' + sleepBars(days) +
      '<div class="h-statrow">' +
        '<div><small>7-night average</small><b class="num">' + (avgTotal ? fmtDur(avgTotal) : '–') + '</b></div>' +
        '<div><small>Average score</small><b class="num">' + (avgScore != null ? Math.round(avgScore) : '–') + '</b></div>' +
        '<div><small>Sleep debt (7 nights)</small><b class="num">' + (week.length ? fmtDur(debt) : '–') + '</b></div>' +
      '</div></section>' +

    '<section class="card"><label class="field"><span>Sleep target</span><select class="input" data-sleep-target>' +
      targetOpts.map((m) => '<option value="' + m + '"' + (m === h.sleepTarget ? ' selected' : '') + '>' + fmtDur(m) + '</option>').join('') +
      '</select></label><p class="muted small">Your sleep score compares each night with this target.</p></section>' +

    (all.length ? '<div class="section-title">All nights</div><div class="card tight">' + all.slice(0, 60).map((d) => {
      const x = h.sleep[d];
      return '<button type="button" class="list-item btn-row" data-act="sleep-edit" data-date="' + d + '"><div class="grow"><div class="title">' + esc(shortDate(d, true)) + '</div>' +
        '<div class="sub">' + (x.start && x.end ? fmtClockTime(x.start) + ' → ' + fmtClockTime(x.end) + ' · ' : '') + esc(x.source || 'manual') + '</div></div>' +
        '<div class="right num">' + fmtDur(x.total) + '<small>score ' + (sleepScore(x) == null ? '–' : sleepScore(x)) + '</small></div></button>';
    }).join('') + '</div>' : '');

  body._onchange = (e) => {
    if (e.target.matches('[data-sleep-target]')) {
      DB.health.sleepTarget = Number(e.target.value) || 480;
      saveData(); renderHealth(); toast('Sleep target saved');
    }
  };
  return (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'sleep-add') openSleepEditor(null);
    if (a.dataset.act === 'sleep-edit') openSleepEditor(a.dataset.date);
    if (a.dataset.act === 'sleep-import') { UI.healthTab = 'data'; renderHealth(); }
  };
}

function openSleepEditor(date) {
  const existing = date ? DB.health.sleep[date] : null;
  const wake = date || todayStr();
  const toTime = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''; };
  const s = openSheet({
    title: existing ? 'Edit sleep' : 'Log sleep',
    body:
      '<div class="field-grid"><label class="field"><span>Woke up on</span><input class="input" type="date" data-wake value="' + wake + '" max="' + todayStr() + '"></label>' +
      '<span></span></div>' +
      '<div class="field-grid"><label class="field"><span>Fell asleep</span><input class="input" type="time" data-bed value="' + (toTime(existing && existing.start) || '23:00') + '"></label>' +
      '<label class="field"><span>Woke up</span><input class="input" type="time" data-up value="' + (toTime(existing && existing.end) || '07:00') + '"></label></div>' +
      '<div class="muted small mt8">Optional (from your watch)</div>' +
      '<div class="field-grid three mt8">' +
        '<label class="field"><span>Deep (min)</span><input class="input" inputmode="numeric" data-deep value="' + (existing && existing.deep ? Math.round(existing.deep) : '') + '"></label>' +
        '<label class="field"><span>REM (min)</span><input class="input" inputmode="numeric" data-rem value="' + (existing && existing.rem ? Math.round(existing.rem) : '') + '"></label>' +
        '<label class="field"><span>Awake (min)</span><input class="input" inputmode="numeric" data-awake value="' + (existing && existing.awake ? Math.round(existing.awake) : '') + '"></label>' +
      '</div>',
    foot: (existing ? '<button type="button" class="btn danger" data-del>Delete</button>' : '<button type="button" class="btn" data-no>Cancel</button>') +
      '<button type="button" class="btn primary" data-save>Save</button>'
  });
  s.foot.onclick = async (e) => {
    if (e.target.closest('[data-no]')) { closeSheet(); return; }
    if (e.target.closest('[data-del]')) {
      if (!(await confirmDialog('Delete this night?', 'Delete', true))) return;
      delete DB.health.sleep[date];
      saveData(); await closeSheet(); rerender(); return;
    }
    if (!e.target.closest('[data-save]')) return;
    const wakeDate = $('[data-wake]', s.body).value || todayStr();
    const bed = $('[data-bed]', s.body).value, up = $('[data-up]', s.body).value;
    if (!bed || !up) { toast('Enter bedtime and wake-up time'); return; }
    const [bh, bm] = bed.split(':').map(Number), [uh, um] = up.split(':').map(Number);
    let mins = (uh * 60 + um) - (bh * 60 + bm);
    if (mins <= 0) mins += 1440;
    const awake = numFrom($('[data-awake]', s.body).value) || 0;
    const deep = numFrom($('[data-deep]', s.body).value) || 0;
    const rem = numFrom($('[data-rem]', s.body).value) || 0;
    const total = mins - awake;
    if (total < 30 || total > 1000) { toast('That does not look like a night of sleep'); return; }
    const end = new Date(strToDate(wakeDate).getTime()); end.setHours(uh, um, 0, 0);
    const start = new Date(end.getTime() - mins * 60000);
    const rec = { total: total, awake: awake, start: start.toISOString(), end: end.toISOString(), source: existing ? existing.source || 'manual' : 'manual' };
    if (deep) rec.deep = deep;
    if (rem) rec.rem = rem;
    if (deep || rem) rec.light = Math.max(0, total - deep - rem);
    if (date && date !== wakeDate) delete DB.health.sleep[date];
    DB.health.sleep[wakeDate] = rec;
    saveData(); await closeSheet(); rerender(); toast('Sleep saved');
  };
}

/* ---------- Insights ---------- */

function barRow(label, value, max, cls, right) {
  return '<div class="h-barrow"><span class="lbl">' + esc(label) + '</span>' +
    '<div class="bar ' + (cls || '') + '"><i style="width:' + clamp(value / max * 100, 0, 100) + '%"></i></div>' +
    '<span class="val num">' + right + '</span></div>';
}

function renderInsightsBody(body) {
  const pid = UI.insProfile && DB.workout.profiles[UI.insProfile] ? UI.insProfile : 'me';
  const p = DB.workout.profiles[pid];
  const mode = UI.insRange || 'rolling';
  const t = todayStr();
  const from = mode === 'week' ? weekStart(t) : addDays(t, -6);
  const sp = setsPerMuscle(pid, from, t);
  const rows = MUSCLES.map((m) => ({ m: m, n: sp.by[m.id] })).filter((r) => r.n > 0 || ['chest', 'back', 'quads', 'hamstrings', 'sidedelts', 'biceps', 'triceps', 'calves'].includes(r.m.id));
  rows.sort((a, b) => b.n - a.n);
  const status = (n) => n === 0 ? ['none', 'none'] : n < 10 ? ['low', 'low'] : n <= 20 ? ['ok', 'in range'] : ['high', 'high'];

  // 8 weeks of training
  const wk = [];
  for (let i = 7; i >= 0; i--) {
    const s = addDays(weekStart(t), -7 * i), e = addDays(s, 6);
    let sets = 0, vol = 0, sessions = 0;
    p.sessions.forEach((x) => {
      if (x.date >= s && x.date <= e) {
        sessions++;
        x.exercises.forEach((ex) => ex.sets.forEach((st) => { sets++; vol += (st.w || 0) * st.reps; }));
      }
    });
    wk.push({ s: s, sets: sets, vol: vol, sessions: sessions });
  }
  const maxSets = Math.max(10, ...wk.map((x) => x.sets));

  // personal bests by estimated one-rep max
  const best = {};
  p.sessions.forEach((x) => x.exercises.forEach((ex) => ex.sets.forEach((st) => {
    const v = e1rm(st.w, st.reps);
    const k = exKey(ex.name);
    if (v > 0 && (!best[k] || v > best[k].v)) best[k] = { v: v, name: ex.name, w: st.w, reps: st.reps, date: x.date };
  })));
  const prs = Object.keys(best).map((k) => best[k]).sort((a, b) => b.v - a.v).slice(0, 8);

  const series = (fn) => lastDays(30).map((d) => ({ date: d, y: fn(d) })).filter((x) => x.y != null);
  const recSeries = series(recoveryScore), strSeries = series(strainScore);

  const weightLatest = DB.weights.slice().sort((a, b) => a.date.localeCompare(b.date)).pop();

  body.innerHTML =
    '<div class="seg">' + ['me', 'gf'].map((k) => '<button type="button" data-iprof="' + k + '"' + (k === pid ? ' class="on"' : '') + '>' + esc(DB.workout.profiles[k].name) + '</button>').join('') + '</div>' +
    '<div class="seg mt8"><button type="button" data-irange="rolling"' + (mode === 'rolling' ? ' class="on"' : '') + '>Last 7 days</button>' +
      '<button type="button" data-irange="week"' + (mode === 'week' ? ' class="on"' : '') + '>This week</button></div>' +

    '<div class="section-title">Hard sets per muscle</div>' +
    '<section class="card">' +
      (sp.total ? rows.map((r) => {
        const st = status(r.n);
        return '<div class="h-barrow set"><span class="lbl">' + esc(r.m.name) + '</span>' +
          '<div class="bar h-sets"><i class="' + st[0] + '" style="width:' + clamp(r.n / 24 * 100, 0, 100) + '%"></i><u></u></div>' +
          '<span class="val num">' + r.n + '</span></div>';
      }).join('') + '<p class="muted small mt8">Most muscles grow well on about 10–20 hard sets a week (the shaded zone). ' + sp.total + ' sets counted.</p>'
        : '<p class="muted">No finished workouts in this period for ' + esc(p.name) + '.</p>') +
    '</section>' +

    (Object.keys(sp.unmapped).length
      ? '<section class="card"><b>Not counted yet</b><p class="muted small mt8">Pick a muscle for these exercises so their sets are counted.</p>' +
        Object.keys(sp.unmapped).map((n) => '<label class="field mt8"><span>' + esc(n) + ' · ' + sp.unmapped[n] + ' sets</span><select class="input" data-assign="' + esc(exKey(n)) + '"><option value="">Choose…</option>' +
          MUSCLES.map((m) => '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('') + '</select></label>').join('') + '</section>'
      : '') +

    '<div class="section-title">Last 8 weeks</div>' +
    '<section class="card">' + wk.map((x) => barRow('Week of ' + shortDate(x.s), x.sets, maxSets, '', x.sets + ' sets · ' + x.sessions + 'x')).join('') + '</section>' +

    '<div class="section-title">Recovery, last 30 days</div><section class="card">' + lineChart(recSeries, { label: 'Recovery score' }) + '</section>' +
    '<div class="section-title">Strain, last 30 days</div><section class="card">' + lineChart(strSeries, { label: 'Strain score' }) + '</section>' +

    '<div class="section-title">Strongest lifts (estimated 1RM)</div>' +
    (prs.length ? '<div class="card tight">' + prs.map((x) =>
      '<div class="list-item"><div class="grow"><div class="title">' + esc(x.name) + '</div><div class="sub">' + (x.w ? fmtNum(x.w) + ' kg' : 'BW') + ' × ' + x.reps + ' · ' + esc(shortDate(x.date)) + '</div></div>' +
      '<div class="right num">' + fmtNum(round(x.v, 1)) + '<small>kg est.</small></div></div>').join('') + '</div>'
      : '<section class="card muted">Finish a few workouts to see this.</section>') +

    '<button type="button" class="card h-link" data-act="open-body"><div class="grow"><b>Body weight</b><div class="muted small">' +
      (weightLatest ? fmtNum(weightLatest.kg) + ' kg on ' + esc(shortDate(weightLatest.date)) : 'No entries yet') + '</div></div>' + ICON.right + '</button>';

  body._onchange = (e) => {
    if (e.target.dataset.assign && e.target.value) {
      DB.health.muscleMap[e.target.dataset.assign] = e.target.value;
      saveData(); renderHealth(); toast('Saved');
    }
  };
  return (e) => {
    const ip = e.target.closest('[data-iprof]');
    if (ip) { UI.insProfile = ip.dataset.iprof; renderHealth(); return; }
    const ir = e.target.closest('[data-irange]');
    if (ir) { UI.insRange = ir.dataset.irange; renderHealth(); return; }
    const a = e.target.closest('[data-act]');
    if (a && a.dataset.act === 'open-body') go('body');
  };
}
