/* =========================================================
   FitTrack – Today screen, shared nutrition widgets, weekly stats
   Loaded BEFORE app.js (declarations only).
   Used by app.js: nutritionHero(), waterCard(), weekStrip(), MEAL_ICON,
   renderToday(), openStats().
   ========================================================= */

/* ---------- Small icons for the four meals ---------- */
const MEAL_ICON = {
  breakfast: '<svg viewBox="0 0 24 24"><path d="M4 17h16"/><path d="M6.5 17a5.5 5.5 0 0 1 11 0"/><path d="M12 6V4M5.6 9.6 4.2 8.2M18.4 9.6l1.4-1.4"/></svg>',
  lunch: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/></svg>',
  dinner: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  snacks: '<svg viewBox="0 0 24 24"><path d="M12 7c-4 0-7 2.8-7 6.7C5 17.4 7.6 21 10.5 21c.9 0 1-.4 1.5-.4s.6.4 1.5.4c2.900 0 5.500-3.600 5.500-7.300C19 9.800 16 7 12 7z"/><path d="M12 7c0-2 1-3.500 3-4"/></svg>'
};

function fmtK(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); }

function mealForNow() {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snacks';
}

/* =========================================================
   Nutrition hero: calories left (ring) + what is still to eat (gauges)
   ========================================================= */

function macroGauge(key, label, eaten, goal) {
  const left = goal - eaten;
  const over = goal > 0 && eaten > goal * 1.05;
  const pct = goal > 0 ? clamp(eaten / goal * 100, 0, 100) : 0;
  const big = over ? fmtG(eaten - goal) : fmtG(Math.max(0, left));
  const word = over ? 'over' : 'left';
  return '<div class="gauge ' + key + (over ? ' over' : '') + (left <= 0 && !over ? ' done' : '') + '">' +
    '<div class="g-head"><span class="g-name"><i></i>' + label + '</span>' +
    '<span class="g-left"><b class="num">' + big + '</b> g ' + word + '</span></div>' +
    '<div class="g-track"><b style="width:' + pct.toFixed(1) + '%"></b></div>' +
    '<div class="g-foot num">' + fmtG(eaten) + ' of ' + fmtG(goal) + ' g</div></div>';
}

let heroSeq = 0;
function nutritionHero(date, animate) {
  const goals = DB.settings.goals;
  const t = dayTotals(getDay(date));
  const left = goals.kcal - t.kcal;
  const over = left < 0;
  const R = 84, C = 2 * Math.PI * R;
  const pct = goals.kcal > 0 ? clamp(t.kcal / goals.kcal, 0, 1) : 0;
  const id = 'hg' + (++heroSeq);
  return '<section class="hero' + (over ? ' over' : '') + '">' +
    '<div class="hero-main">' +
      '<div class="hero-ring' + (animate ? ' anim' : '') + '" style="--c:' + C.toFixed(1) + '">' +
        '<svg viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="' + (over ? '#FF6B8B' : '#8B7CFF') + '"/><stop offset="1" stop-color="' + (over ? '#FFA05A' : '#36D6E7') + '"/></linearGradient></defs>' +
          '<circle class="ticks" cx="100" cy="100" r="68"/>' +
          '<circle class="track" cx="100" cy="100" r="' + R + '"/>' +
          '<circle class="fill" cx="100" cy="100" r="' + R + '" stroke="url(#' + id + ')" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + (C * (1 - pct)).toFixed(1) + '"/></svg>' +
        '<div class="hero-num"><b class="num">' + fmtK(Math.abs(left)) + '</b><span>' + (over ? 'kcal over' : 'kcal left') + '</span></div>' +
      '</div>' +
      '<div class="hero-side">' +
        '<div><span>Eaten</span><b class="num">' + fmtK(t.kcal) + '</b></div>' +
        '<div><span>Goal</span><b class="num">' + fmtK(goals.kcal) + '</b></div>' +
        '<div><span>Fiber</span><b class="num">' + fmtG(t.fiber) + ' g</b></div>' +
      '</div>' +
    '</div>' +
    '<div class="gauges">' + macroGauge('protein', 'Protein', t.protein, goals.protein) + macroGauge('carbs', 'Carbs', t.carbs, goals.carbs) + macroGauge('fat', 'Fat', t.fat, goals.fat) + '</div>' +
  '</section>';
}

/* ---------- Water ---------- */
function waterCard(date) {
  const goal = DB.settings.goals.water || 0;
  const ml = getDay(date).water || 0;
  const pct = goal > 0 ? clamp(ml / goal * 100, 0, 100) : 0;
  return '<section class="water-card">' +
    '<div class="tube" aria-hidden="true"><i style="height:' + pct.toFixed(1) + '%"></i></div>' +
    '<div class="grow"><div class="w-label">Water</div>' +
      '<div class="w-amount"><b class="num">' + (ml >= 1000 ? fmtNum(round(ml / 1000, 2)) : ml) + '</b><span>' + (ml >= 1000 ? ' L' : ' ml') + ' of ' + fmtNum(round(goal / 1000, 2)) + ' L</span></div>' +
      '<div class="water-btns">' +
        '<button type="button" class="btn sm" data-act="water" data-ml="250">+250</button>' +
        '<button type="button" class="btn sm" data-act="water" data-ml="500">+500</button>' +
        '<button type="button" class="btn sm" data-act="water-custom">Other</button>' +
        '<button type="button" class="btn sm" data-act="water" data-ml="-250" aria-label="Remove 250 ml">−</button>' +
      '</div></div></section>';
}

/* ---------- Week strip (Diary) ---------- */
function weekStrip(selected) {
  const start = weekStart(selected);
  const today = todayStr();
  const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  let days = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    const day = DB.diary[d];
    const has = day && MEALS.some((m) => (day[m.id] || []).length);
    days += '<button type="button" class="wk-day' + (d === selected ? ' on' : '') + (d === today ? ' today' : '') + (has ? ' has' : '') + '" data-act="pick-day" data-date="' + d + '" aria-label="' + esc(dayLabel(d)) + '">' +
      '<small>' + letters[i] + '</small><b class="num">' + strToDate(d).getDate() + '</b><i></i></button>';
  }
  return '<div class="week"><button type="button" class="wk-nav" data-act="prev-week" aria-label="Previous week">' + ICON.left + '</button>' + days +
    '<button type="button" class="wk-nav" data-act="next-week" aria-label="Next week">' + ICON.right + '</button></div>';
}

/* =========================================================
   Today
   ========================================================= */

function habitStreak(id) {
  const log = DB.health.habits.log;
  let d = todayStr();
  if (!(log[d] || []).includes(id)) d = addDays(d, -1);   // not done yet today: streak counts from yesterday
  let n = 0;
  while ((log[d] || []).includes(id) && n < 3650) { n++; d = addDays(d, -1); }
  return n;
}

function renderToday() {
  const t = todayStr();
  const fresh = UI.fresh; UI.fresh = false;
  const h = DB.health;
  const me = DB.workout.profiles.me;
  const sets = liftSetsOn(t);
  const lastS = me.sessions.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  const logToday = h.habits.log[t] || [];
  const next = mealForNow();
  const hr = new Date().getHours();
  const greet = hr < 5 ? 'Late night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';

  const quick = MEALS.map((m) =>
    '<button type="button" class="q-meal' + (m.id === next ? ' next' : '') + '" data-act="add-food" data-meal="' + m.id + '">' +
      '<span class="m-ico m-' + m.id + '">' + MEAL_ICON[m.id] + '</span><span>' + m.name + '</span></button>').join('');

  const habitsHtml = h.habits.defs.length
    ? h.habits.defs.map((hb) => {
        const on = logToday.includes(hb.id);
        const streak = habitStreak(hb.id);
        return '<button type="button" class="h-habit' + (on ? ' on' : '') + '" data-act="habit" data-id="' + esc(hb.id) + '">' +
          '<span class="h-check">' + (on ? ICON.check : '') + '</span>' +
          '<span class="grow ellipsis">' + esc(hb.name) + '</span>' +
          (streak > 1 ? '<span class="h-streak">' + streak + ' days</span>' : '') + '</button>';
      }).join('') +
      '<div class="btn-grid mt12"><button type="button" class="btn sm" data-act="habit-new">New habit</button>' +
        '<button type="button" class="btn sm" data-act="habit-manage">Edit list</button></div>'
    : '<p class="muted small">Daily checks like creatine, a walk or stretching.</p>' +
      '<div class="chips mt12">' + ['Creatine', 'Walk', 'Stretching', 'Sunlight'].map((n) =>
        '<button type="button" class="chip" data-act="habit-new" data-name="' + n + '">' + n + '</button>').join('') + '</div>';

  $('#screen').innerHTML =
    '<div class="topbar"><div><h1>Today</h1><div class="muted sub-date">' + esc(greet) + ', ' + esc(shortDate(t, true)) + '</div></div></div>' +
    nutritionHero(t, fresh) +
    '<div class="q-meals">' + quick + '</div>' +
    waterCard(t) +

    '<section class="train-card">' +
      '<div class="grow"><div class="t-label">Training</div>' +
        '<div class="t-title">' + (me.active ? 'Workout in progress' : sets ? sets + ' sets done today' : 'Nothing logged yet') + '</div>' +
        '<div class="t-sub">' + (lastS ? 'Last: ' + esc(lastS.templateName || 'Workout') + ', ' + esc(timeAgo(lastS.date)) : 'Your first workout starts here') + '</div></div>' +
      '<button type="button" class="btn primary" data-act="open-workout">' + (me.active ? 'Resume' : 'Open') + '</button>' +
    '</section>' +

    '<h2 class="sec">Habits</h2><section class="plain">' + habitsHtml + '</section>' +
    '<h2 class="sec">Journal</h2><section class="plain"><textarea class="input" rows="3" maxlength="2000" data-journal placeholder="How did training and food feel today?">' + esc(h.journal[t] || '') + '</textarea></section>';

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
    if (act === 'add-food') openAddFood({ mode: 'meal', meal: a.dataset.meal, date: t });
    if (act === 'open-workout') go('workout');
    if (act === 'water') addWater(Number(a.dataset.ml), t);
    if (act === 'water-custom') askNumber('Add water', 'Amount (use a minus sign to remove)', 'ml', '').then((ml) => { if (ml) addWater(ml, t); });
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
   Weekly stats (opened from the Workout screen)
   ========================================================= */

function barRow(label, value, max, right) {
  return '<div class="h-barrow"><span class="lbl">' + esc(label) + '</span>' +
    '<div class="bar"><i style="width:' + clamp(value / max * 100, 0, 100) + '%"></i></div>' +
    '<span class="val num">' + right + '</span></div>';
}

function openStats() {
  const s = openSheet({ title: 'Weekly stats', full: true, body: '' });
  const draw = () => {
    const pid = DB.workout.profiles[UI.insProfile] ? UI.insProfile : 'me';
    const p = DB.workout.profiles[pid];
    const mode = UI.insRange || 'rolling';
    const t = todayStr();
    const from = mode === 'week' ? weekStart(t) : addDays(t, -6);
    const sp = setsPerMuscle(pid, from, t);
    const core = ['chest', 'back', 'quads', 'hamstrings', 'sidedelts', 'biceps', 'triceps', 'calves'];
    const rows = MUSCLES.map((m) => ({ m: m, n: sp.by[m.id] })).filter((r) => r.n > 0 || core.includes(r.m.id));
    rows.sort((a, b) => b.n - a.n);
    const status = (n) => n === 0 ? 'none' : n < 10 ? 'low' : n <= 20 ? 'ok' : 'high';

    const wk = [];
    for (let i = 7; i >= 0; i--) {
      const st = addDays(weekStart(t), -7 * i), en = addDays(st, 6);
      let sets = 0, sessions = 0;
      p.sessions.forEach((x) => { if (x.date >= st && x.date <= en) { sessions++; x.exercises.forEach((ex) => { sets += ex.sets.length; }); } });
      wk.push({ s: st, sets: sets, sessions: sessions });
    }
    const maxSets = Math.max(10, ...wk.map((x) => x.sets));

    const best = {};
    p.sessions.forEach((x) => x.exercises.forEach((ex) => ex.sets.forEach((st) => {
      const v = e1rm(st.w, st.reps), k = exKey(ex.name);
      if (v > 0 && (!best[k] || v > best[k].v)) best[k] = { v: v, name: ex.name, w: st.w, reps: st.reps, date: x.date };
    })));
    const prs = Object.keys(best).map((k) => best[k]).sort((a, b) => b.v - a.v).slice(0, 8);

    s.body.innerHTML =
      '<div class="seg">' + ['me', 'gf'].map((k) => '<button type="button" data-iprof="' + k + '"' + (k === pid ? ' class="on"' : '') + '>' + esc(DB.workout.profiles[k].name) + '</button>').join('') + '</div>' +
      '<div class="seg mt8"><button type="button" data-irange="rolling"' + (mode === 'rolling' ? ' class="on"' : '') + '>Last 7 days</button>' +
        '<button type="button" data-irange="week"' + (mode === 'week' ? ' class="on"' : '') + '>This week</button></div>' +

      '<h2 class="sec">Hard sets per muscle</h2>' +
      '<section class="plain">' +
        (sp.total ? rows.map((r) =>
          '<div class="h-barrow set"><span class="lbl">' + esc(r.m.name) + '</span>' +
          '<div class="bar h-sets"><i class="' + status(r.n) + '" style="width:' + clamp(r.n / 24 * 100, 0, 100) + '%"></i><u></u></div>' +
          '<span class="val num">' + r.n + '</span></div>').join('') +
          '<p class="muted small mt12">About 10–20 hard sets a week grows most muscles (shaded zone). ' + sp.total + ' sets counted.</p>'
          : '<p class="muted">No finished workouts in this period for ' + esc(p.name) + '.</p>') +
      '</section>' +

      (Object.keys(sp.unmapped).length
        ? '<section class="plain"><b>Not counted yet</b><p class="muted small mt8">Pick a muscle so these sets are counted.</p>' +
          Object.keys(sp.unmapped).map((n) => '<label class="field mt8"><span>' + esc(n) + ', ' + sp.unmapped[n] + ' sets</span><select class="input" data-assign="' + esc(exKey(n)) + '"><option value="">Choose…</option>' +
            MUSCLES.map((m) => '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('') + '</select></label>').join('') + '</section>'
        : '') +

      '<h2 class="sec">Last 8 weeks</h2><section class="plain">' +
        wk.map((x) => barRow('Week of ' + shortDate(x.s), x.sets, maxSets, x.sets + ' sets, ' + x.sessions + 'x')).join('') + '</section>' +

      '<h2 class="sec">Strongest lifts (estimated 1RM)</h2>' +
      (prs.length ? '<div class="card tight">' + prs.map((x) =>
        '<div class="list-item"><div class="grow"><div class="title">' + esc(x.name) + '</div><div class="sub">' + (x.w ? fmtNum(x.w) + ' kg' : 'BW') + ' × ' + x.reps + ', ' + esc(shortDate(x.date)) + '</div></div>' +
        '<div class="right num">' + fmtNum(round(x.v, 1)) + '<small>kg est.</small></div></div>').join('') + '</div>'
        : '<p class="muted">Finish a few workouts to see this.</p>');
  };
  draw();
  s.body.onclick = (e) => {
    const ip = e.target.closest('[data-iprof]');
    if (ip) { UI.insProfile = ip.dataset.iprof; draw(); return; }
    const ir = e.target.closest('[data-irange]');
    if (ir) { UI.insRange = ir.dataset.irange; draw(); }
  };
  s.body.onchange = (e) => {
    if (e.target.dataset.assign && e.target.value) {
      DB.health.muscleMap[e.target.dataset.assign] = e.target.value;
      saveData(); draw(); toast('Saved');
    }
  };
}
