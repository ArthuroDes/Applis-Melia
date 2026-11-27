/* Sauvegarde locale de la progression (localStorage) + export / import par fichier */
const Store = {
  KEY: 'aeroenglish.v1',
  state: null,
  defaults() {
    return {
      version: 1,
      created: Date.now(),
      settings: {
        name: '', slow: false, sound: true, autoplay: true, theme: 'auto',
        dailyGoal: 15, reminderTime: '19:00', notify: false,
        voice: '', apiKey: '', aiModel: 'claude-opus-5-5', unlockAll: false, noInterrupt: true
      },
      xp: 0,
      streak: { count: 0, last: '' },
      lessons: {},          // id -> { done, best, stars, date, count }
      start: { aero: 0, conv: 0 }, // index de départ issu du test de positionnement
      placement: {},        // conv/aero -> { level, score, date }
      words: {},            // wordId -> données SRS
      sessions: [],         // { t, min, xp, kind, ref, acc }
      daily: {},            // jour -> { xp, min, sessions }
      onboarded: false
    };
  },
  load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(Store.KEY)); } catch (e) { s = null; }
    const d = Store.defaults();
    if (!s || typeof s !== 'object') s = d;
    s.settings = Object.assign({}, d.settings, s.settings || {});
    for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
    Store.state = s;
    return s;
  },
  save() {
    try { localStorage.setItem(Store.KEY, JSON.stringify(Store.state)); }
    catch (e) { console.warn('Sauvegarde impossible', e); }
  },
  exportFile() {
    U.download('aeroenglish-progression-' + U.dayKey() + '.json', JSON.stringify(Store.state, null, 1));
  },
  importText(txt) {
    const s = JSON.parse(txt);
    if (!s || !s.settings || !s.words) throw new Error('Fichier non reconnu');
    localStorage.setItem(Store.KEY, JSON.stringify(s));
    Store.load();
  },
  reset() { localStorage.removeItem(Store.KEY); Store.load(); },

  /* Enregistre une séance (temps actif, XP) et met à jour la série de jours */
  logSession(kind, ref, minutes, xp, acc) {
    const s = Store.state, day = U.dayKey();
    minutes = Math.max(0.2, Math.round(minutes * 10) / 10);
    s.sessions.push({ t: Date.now(), min: minutes, xp, kind, ref, acc });
    if (s.sessions.length > 3000) s.sessions.splice(0, s.sessions.length - 3000);
    const d = s.daily[day] || (s.daily[day] = { xp: 0, min: 0, sessions: 0 });
    d.xp += xp; d.min += minutes; d.sessions += 1;
    if (kind === 'lesson') d.lessons = (d.lessons || 0) + 1;
    s.xp += xp;
    const st = s.streak;
    if (st.last !== day) {
      const gap = st.last ? U.daysBetween(st.last, day) : 99;
      // Une récupération entamée la veille et non terminée : la série repart de ce jour-là
      if (st.repair && !st.repair.done && st.repair.day !== day) { st.count = 1; st.repair = null; }
      if (gap === 1) st.count = st.count + 1;
      else if (gap === 2 && st.count > 0) st.repair = { day, base: st.count, done: false }; // un jour manqué : récupérable
      else { st.count = 1; st.repair = null; }
      st.last = day;
    }
    // Récupération : 2 leçons le lendemain du jour manqué compensent ce jour
    if (st.repair && !st.repair.done && st.repair.day === day && (d.lessons || 0) >= Store.REPAIR_LESSONS) {
      st.count = st.repair.base + 2;
      st.repair.done = true;
      U.toast('🔥 Série récupérée ! Le jour manqué est compensé.', 3500);
    }
    Store.save();
  },
  REPAIR_LESSONS: 2,
  /* Série affichée. Un seul jour manqué ne casse pas la série tout de suite : elle est « en danger »
     et peut être récupérée en faisant 2 leçons le lendemain. */
  streakAlive() {
    const st = Store.state.streak; if (!st.last) return 0;
    const today = U.dayKey(), gap = U.daysBetween(st.last, today);
    if (st.repair && !st.repair.done) {
      if (st.repair.day === today) return st.repair.base; // récupération en cours
      return gap === 1 ? 1 : 0;                          // récupération ratée
    }
    if (gap <= 1) return st.count;
    if (gap === 2) return st.count;                       // en danger, encore récupérable aujourd'hui
    return 0;
  },
  /* État de la série pour l'affichage : 'ok' | 'danger' (jour manqué hier) | 'repairing' (1 leçon faite sur 2) */
  streakStatus() {
    const st = Store.state.streak; if (!st.last || !st.count) return { state: 'none' };
    const today = U.dayKey(), gap = U.daysBetween(st.last, today);
    const lessons = (Store.state.daily[today] || {}).lessons || 0;
    if (st.repair && !st.repair.done && st.repair.day === today) return { state: 'repairing', left: Store.REPAIR_LESSONS - lessons, count: st.repair.base };
    if (!st.repair || st.repair.done) { if (gap === 2) return { state: 'danger', left: Store.REPAIR_LESSONS, count: st.count }; }
    return { state: 'ok' };
  },
  today() { return Store.state.daily[U.dayKey()] || { xp: 0, min: 0, sessions: 0 }; }
};
