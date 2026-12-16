// Flugplan CGN – Live-Anzeige der Ankünfte und Abflüge am Flughafen Köln/Bonn.
// Daten: board.json (wird per GitHub Actions etwa alle 10 Minuten von der Tafel des Flughafens neu erzeugt).
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const DATA_URL = 'board.json';
  const POLL_MS = 60000;
  let board = null, lastLoadError = null, lastLoadAt = 0;

  // ---------- Einstellungen ----------
  const store = (() => { try { return JSON.parse(localStorage.getItem('flugplan-cgn') || '{}'); } catch (e) { return {}; } })();
  const save = () => { try { localStorage.setItem('flugplan-cgn', JSON.stringify({ mode, zone, inDE, classic, shiftId: shiftAuto ? null : shiftId })); } catch (e) { /* optional */ } };
  let mode = ['ein', 'aus', 'both'].includes(store.mode) ? store.mode : 'ein';
  let zone = ['ns', 'sch', 'all'].includes(store.zone) ? store.zone : 'ns';
  let inDE = !!store.inDE;
  let classic = !!store.classic;
  let query = '';
  const showOld = { ein: false, aus: false };

  // ---------- Zeit (Europe/Berlin) ----------
  const TZ = 'Europe/Berlin';
  const fmtClock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: TZ });
  const fmtHM = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
  const fmtDay = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: TZ });
  const offCache = {};
  const berlinOffset = (ds) => {
    if (offCache[ds]) return offCache[ds];
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' }).formatToParts(new Date(ds + 'T12:00:00Z'));
    const m = ((parts.find((p) => p.type === 'timeZoneName') || {}).value || 'GMT+1').match(/GMT([+-]\d+)/);
    const h = m ? parseInt(m[1], 10) : 1;
    return (offCache[ds] = (h >= 0 ? '+' : '-') + String(Math.abs(h)).padStart(2, '0') + ':00');
  };
  const at = (ds, hhmm) => new Date(`${ds}T${hhmm}:00${berlinOffset(ds)}`);
  const mins = (ds, hhmm) => Math.round((at(ds, hhmm) - Date.now()) / 60000);
  const fmtIn = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`);
  const berlinNow = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, wd: p.weekday, min: (parseInt(p.hour, 10) % 24) * 60 + parseInt(p.minute, 10), hour: parseInt(p.hour, 10) % 24 };
  };
  const addDays = (ds, n) => { const x = new Date(ds + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const toMin = (t) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3), 10);
  const flag = (cc) => (/^[A-Z]{2}$/.test(cc || '') ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '🌍');
  const isLanded = (r) => /gelandet|landed/i.test(r.status || '');
  const isGone = (r) => /gestartet|abgeflogen|departed|abgehoben/i.test(r.status || '');
  const isCancel = (r) => /annull|gestrichen|storn|cancel/i.test(r.status || '');

  // ---------- Schichten ----------
  const SHIFTS = [
    { id: 'frueh', name: 'Früh', s: '05:30', e: '13:30' },
    { id: 'spaet', name: 'Spät', s: '13:30', e: '21:30' },
    { id: 'nacht', name: 'Nacht', s: '21:30', e: '05:30' },
    { id: 'taglang', name: 'Tag lang', s: '05:30', e: '17:30' },
    { id: 'nachtlang', name: 'Nacht lang', s: '17:30', e: '05:30' },
    { id: 'alle', name: 'Alle' }
  ];
  const autoShift = () => {
    const bn = berlinNow(), m = bn.min, we = bn.wd === 'Sat' || bn.wd === 'Sun';
    if (we) return m >= 330 && m < 1050 ? 'taglang' : 'nachtlang';
    if (m >= 330 && m < 810) return 'frueh';
    if (m >= 810 && m < 1290) return 'spaet';
    return 'nacht';
  };
  let shiftAuto = !store.shiftId || !SHIFTS.some((s) => s.id === store.shiftId);
  let shiftId = shiftAuto ? autoShift() : store.shiftId;
  const shiftWindow = (sh) => {
    if (!sh || !sh.s) return null;
    const bn = berlinNow(), now = Date.now();
    const dur = ((toMin(sh.e) - toMin(sh.s)) + 1440) % 1440 || 1440;
    let best = null;
    [-1, 0, 1].forEach((off) => { const start = at(addDays(bn.date, off), sh.s).getTime(), end = start + dur * 60000; if (end >= now && (!best || start < best.start)) best = { start, end }; });
    return best;
  };
  const curWin = () => (shiftId === 'alle' ? null : shiftWindow(SHIFTS.find((x) => x.id === shiftId)));

  // ---------- Filter ----------
  const zoneOk = (r) => {
    if (zone === 'all') return true;
    if (zone === 'ns') return r.schengen === false;
    return r.schengen === true && (inDE || r.cc !== 'DE');
  };
  const Z = () => (zone === 'ns' ? 'Nicht-Schengen-' : zone === 'sch' ? 'Schengen-' : '');
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const queryOk = (r) => {
    if (!query) return true;
    const q = norm(query).replace(/\s+/g, '');
    const hay = norm([r.flug, ...(r.flugAlle || []), r.airline, r.ort, r.iata, r.land].join('|')).replace(/\s+/g, '');
    return hay.includes(q);
  };

  // Abflug-Phase: Status der Tafel, ergänzt um eine Schätzung aus der Abflugzeit (der weitere Stand gilt)
  const phaseOf = (r) => {
    const s = (r.status || '').toLowerCase();
    if (isCancel(r)) return { step: -1, label: r.status };
    let ph;
    if (/rollt/.test(s)) ph = { step: 4, label: 'Rollt' };
    else if (isGone(r)) ph = { step: 5, label: 'Gestartet' };
    else if (/boarding ende|gate geschlossen|abgeschlossen|schlie|final call/.test(s)) ph = { step: 3, label: 'Boarding Ende' };
    else if (/boarding|aufruf/.test(s)) ph = { step: 2, label: r.status.replace(/\s*\/.*$/, '') };
    else if (/check-?in|schalter/.test(s)) ph = { step: 1, label: 'Check-in offen' };
    else ph = { step: 0, label: r.status || 'Check-in noch zu' };
    if (typeof r.m !== 'number') return ph;
    const m = r.m;
    const est = m <= -5 ? { step: 5, label: 'Gestartet' } : m <= 0 ? { step: 4, label: 'Rollt' } : m <= 15 ? { step: 3, label: 'Boarding Ende' } : m <= 40 ? { step: 2, label: 'Boarding' } : m <= 120 ? { step: 1, label: 'Check-in offen' } : null;
    return est && est.step > ph.step ? est : ph;
  };

  const lists = () => {
    if (!board) return null;
    const d = board.datum;
    const prep = (rows) => (rows || []).filter((r) => zoneOk(r) && queryOk(r)).map((r) => { const t = r.erwartet || r.zeit; return { ...r, t, m: mins(r.datum || d, t) }; }).sort((a, b) => a.m - b.m);
    const ein = prep(board.ankuenfte), aus = prep(board.abfluege);
    const win = curWin();
    if (win) {
      const ts = (r, hhmm) => at(r.datum || d, hhmm).getTime();
      const inWin = (t) => t >= win.start && t <= win.end;
      const keepEin = (r) => {
        const plan = ts(r, r.zeit);
        if (inWin(plan)) return true;
        if (!r.erwartet) return false;
        let erw = ts(r, r.erwartet);
        if (erw - plan > 432e5) erw -= 864e5;
        if (plan - erw > 432e5) erw += 864e5;
        return inWin(erw);
      };
      const limit = win.end + 3 * 3600000;
      for (let i = ein.length - 1; i >= 0; i--) if (!keepEin(ein[i])) ein.splice(i, 1);
      for (let i = aus.length - 1; i >= 0; i--) if (ts(aus[i], aus[i].t) > limit || ts(aus[i], aus[i].t) < win.start - 3600000) aus.splice(i, 1);
    }
    const past = ein.filter((r) => isLanded(r) || r.m <= -10);
    return {
      einOpen: ein.filter((r) => !isLanded(r) && r.m > -10),
      einRecent: past.filter((r) => r.m > -60 && !isCancel(r)),
      einOld: past.filter((r) => r.m <= -60 || isCancel(r)),
      ausOpen: aus.filter((r) => !isGone(r) && r.m > -15),
      ausOld: aus.filter((r) => isGone(r) || r.m <= -15)
    };
  };

  // ---------- Kopf ----------
  const renderClock = () => { const t = fmtClock.format(new Date()); $('clock').replaceChildren(document.createTextNode(t.slice(0, 5)), el('small', null, t.slice(5))); };
  const renderFresh = () => {
    const f = $('fresh'), txt = $('fresh-text'), banner = $('banner');
    f.className = 'fresh';
    $('next-up').textContent = '';
    if (!board || !board.fetchedAt) {
      if (lastLoadError) { f.classList.add('stale'); txt.textContent = 'Keine Daten'; banner.hidden = false; banner.textContent = 'Die Flugdaten konnten nicht geladen werden. Bitte Internetverbindung prüfen, die Seite versucht es jede Minute erneut.'; }
      else { txt.textContent = 'Lade Daten …'; banner.hidden = true; }
      return;
    }
    const fa = new Date(board.fetchedAt);
    const age = Math.round((Date.now() - fa) / 60000);
    const stand = fmtHM.format(fa);
    let stale = false;
    if (board.ok === false) { f.classList.add('stale'); txt.textContent = `Abruf gestört · Stand ${stand}`; stale = age > 30; }
    else if (age <= 20) { f.classList.add('ok'); txt.textContent = `Live · Stand ${stand}`; $('next-up').textContent = age <= 1 ? ' · gerade eben' : ` · vor ${age} min`; }
    else if (age <= 45) { f.classList.add('late'); txt.textContent = `Abruf überfällig · Stand ${stand}`; }
    else { f.classList.add('stale'); txt.textContent = `Veraltet · Stand ${stand}`; stale = true; }
    if (lastLoadError && Date.now() - lastLoadAt > 3 * POLL_MS) stale = true;
    banner.hidden = !stale;
    if (stale) banner.textContent = `Achtung: Die Daten sind von ${fmtDay.format(fa)} ${stand} Uhr und nicht mehr aktuell. Zeiten bitte in den dienstlichen Systemen prüfen.`;
  };

  // ---------- Lage (Ring mit anfliegendem Flugzeug) ----------
  const C = 2 * Math.PI * 76;
  const placePlane = (p) => {
    const th = (-90 + 360 * p) * Math.PI / 180;
    const x = 88 + 76 * Math.cos(th), y = 88 + 76 * Math.sin(th);
    $('ring-ac').setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(90 + 360 * p).toFixed(1)})`);
  };
  let landingBusy = false, lastHero = null, ringP = 0, ringAnim = null;
  const motionOk = () => !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const drawRing = (p) => { $('ring-arc').setAttribute('stroke-dashoffset', (C * (1 - p)).toFixed(1)); placePlane(p); };
  const animateRing = (target, done) => {
    if (ringAnim) cancelAnimationFrame(ringAnim);
    const from = ringP;
    if (!motionOk() || Math.abs(target - from) < 0.002) { ringP = target; drawRing(target); ringAnim = null; if (done) done(); return; }
    const dur = 700 + 900 * Math.abs(target - from), t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      ringP = from + (target - from) * e; drawRing(ringP);
      ringAnim = k < 1 ? requestAnimationFrame(step) : null;
      if (k >= 1 && done) done();
    };
    ringAnim = requestAnimationFrame(step);
  };
  const delta = (r) => {
    if (!r.erwartet || r.erwartet === r.zeit) return null;
    const ds = r.datum || board.datum;
    let dm = Math.round((at(ds, r.zeit) - at(ds, r.erwartet)) / 60000);
    if (dm > 720) dm -= 1440; if (dm < -720) dm += 1440;
    return dm;
  };
  const renderLage = (L) => {
    const dep = mode === 'aus';
    const zt = zone === 'ns' ? 'Nicht-Schengen' : zone === 'sch' ? 'Schengen' : 'Alle Flüge';
    $('lage-lbl').textContent = `${dep ? 'Nächster Abflug' : 'Nächste Landung'} · ${zt}`;
    const open = L ? (dep ? L.ausOpen.filter((x) => phaseOf(x).step < 5 && !isCancel(x)) : L.einOpen.filter((x) => !isCancel(x))) : [];
    const r = open[0];
    if (landingBusy) return;
    const heroKey = r ? r.flug + ':' + (r.datum || board.datum) : null;
    const prevHero = lastHero;
    lastHero = { key: heroKey, mode, zone, shift: shiftId, r };
    if (!dep && prevHero && prevHero.r && prevHero.mode === mode && prevHero.zone === zone && prevHero.shift === shiftId && prevHero.key !== heroKey
        && L && L.einRecent.some((x) => x.flug === prevHero.r.flug)) {
      landingBusy = true;
      const ring0 = $('ring'), num0 = $('ring-num'), unit0 = $('ring-unit');
      animateRing(1, () => {
        ring0.classList.add('touchdown');
        num0.className = 'ring-num sm'; num0.textContent = 'gelandet'; unit0.textContent = prevHero.r.iata || prevHero.r.ort;
        setTimeout(() => { ring0.classList.remove('touchdown'); ringP = 0; drawRing(0); landingBusy = false; render(); }, 1500);
      });
      return;
    }
    const ring = $('ring'), num = $('ring-num'), unit = $('ring-unit');
    ring.className = 'ring' + (dep ? ' dep' : '');
    num.className = 'ring-num';
    if (!r) {
      num.textContent = '–'; unit.textContent = '';
      animateRing(0);
      $('lage-city').replaceChildren(el('span', 'empty', !board ? 'Daten werden geladen' : dep ? `Kein offener ${Z()}Abflug in dieser Schicht` : `Keine ${Z()}Landung in dieser Schicht`));
      $('lage-meta').replaceChildren(); $('nexts').replaceChildren();
    } else {
      animateRing(Math.max(0.02, Math.min(1, 1 - Math.max(0, r.m) / 60)));
      if (r.m <= 30) ring.classList.add('urgent');
      if (r.m <= 0) { num.textContent = 'jetzt'; unit.textContent = dep ? 'Abflug' : 'landet'; num.classList.add('sm'); }
      else if (r.m < 60) { num.textContent = String(r.m); unit.textContent = r.m === 1 ? 'Minute' : 'Minuten'; }
      else { num.textContent = Math.floor(r.m / 60) + ':' + String(r.m % 60).padStart(2, '0'); unit.textContent = 'Stunden'; num.classList.add('sm'); }
      const c = [el('span', 'name', r.ort)];
      if (r.iata) c.push(el('span', 'code', r.iata));
      $('lage-city').replaceChildren(...c);
      const meta = [el('span', 'flag', flag(r.cc)), document.createTextNode(` ${r.land} · ${r.flug} · ${r.airline} · ${dep ? 'Abflug' : 'erwartet'} `), el('b', null, r.t + ' Uhr')];
      const dm = delta(r);
      if (dm) meta.push(document.createTextNode(' · '), el('span', dm > 0 ? 'early' : 'late', `${Math.abs(dm)} min ${dm > 0 ? 'früher' : 'später'}`));
      if (dep) meta.push(document.createTextNode(' · ' + phaseOf(r).label));
      $('lage-meta').replaceChildren(...meta);
      $('nexts').replaceChildren(...open.slice(1, 3).map((x, i) => {
        const chip = el('span', 'nx-chip');
        chip.append(el('span', 'k', i === 0 ? 'danach' : 'dann'), el('b', null, x.t), el('span', 'c', x.iata || x.ort.slice(0, 3).toUpperCase()), el('span', null, 'in ' + fmtIn(Math.max(0, x.m))));
        return chip;
      }));
    }
    const rec = !dep && L && L.einRecent.length ? L.einRecent[L.einRecent.length - 1] : null;
    $('landed').hidden = !rec;
    if (rec) {
      const ago = Math.max(0, -rec.m);
      $('landed-ago').textContent = ago < 1 ? 'gerade eben' : 'vor ' + fmtIn(ago);
      $('landed-info').textContent = `${rec.ort}${rec.iata ? ' (' + rec.iata + ')' : ''} · ${rec.flug}`;
    }
  };

  // ---------- Änderungen erkennen ----------
  const changed = {};
  let sigs = null;
  const sigOf = (r) => (r.erwartet || r.zeit) + '|' + (r.status || '');
  const detect = (b) => {
    if (!b) return;
    const now = Date.now(), map = {};
    let prev = sigs;
    if (!prev) { try { prev = JSON.parse(localStorage.getItem('flugplan-sig') || 'null'); } catch (e) { prev = null; } }
    [['ein', b.ankuenfte], ['aus', b.abfluege]].forEach(([k, rows]) => (rows || []).forEach((r) => {
      const key = k + ':' + r.flug + ':' + (r.datum || b.datum), sg = sigOf(r);
      map[key] = sg;
      if (prev && prev.map && prev.fetchedAt !== b.fetchedAt && prev.map[key] && prev.map[key] !== sg) {
        const [pt, ps] = prev.map[key].split('|');
        changed[key] = { at: now, time: pt !== (r.erwartet || r.zeit), status: ps !== (r.status || '') };
      }
    }));
    sigs = { fetchedAt: b.fetchedAt, map };
    try { localStorage.setItem('flugplan-sig', JSON.stringify(sigs)); } catch (e) { /* optional */ }
  };
  let enterNext = true;

  // ---------- Karten ----------
  const arrSteps = (r, state) => {
    const s = (r.status || '').toLowerCase();
    let cur;
    if (state === 'recent') cur = isLanded(r) ? (-r.m <= 30 ? 3 : 4) : 2;
    else if (r.m <= 0) cur = 2;
    else if (/anflug|airborne|in der luft/.test(s) || r.m <= 10) cur = 1;
    else cur = 0;
    const late = cur === 0 && (/verspät/.test(s) || (delta(r) || 0) <= -10);
    const w = el('div', 'trk ein');
    const ol = el('ol', 'steps arr a' + cur + (late ? ' late' : ''));
    ['Erwartet', 'Im Anflug', 'Gelandet', 'Kontrolle'].forEach((t, i) => ol.append(el('li', i < cur ? 'done' : i === cur ? 'cur' : null, i === 0 && late ? 'Verspätet' : t)));
    w.append(ol);
    w.title = cur === 3 ? 'Passagiere etwa jetzt an der Kontrolle (Schätzung: bis 30 min nach der Landung)' : cur === 2 ? 'Landezeit erreicht, Landung noch nicht auf der Tafel bestätigt' : '';
    return w;
  };
  const stepTrack = (r) => {
    const ph = phaseOf(r).step;
    const cur = ph <= 0 ? -1 : ph === 1 ? 0 : ph <= 3 ? 1 : ph === 4 ? 2 : 3;
    const w = el('div', 'trk aus');
    const ol = el('ol', 'steps p' + Math.max(0, ph));
    ['Check-in', 'Boarding', 'Rollt', 'Gestartet'].forEach((s, i) => ol.append(el('li', i < cur ? 'done' : i === cur ? 'cur' : null, i === 1 && ph === 3 ? 'Boarding Ende' : s)));
    w.append(ol);
    w.title = phaseOf(r).label;
    return w;
  };
  const card = (r, kind, state) => {
    const cancel = isCancel(r);
    const lvl = cancel ? ' cancel' : state === 'open' ? (r.m <= 30 ? ' urgent' : r.m <= 90 ? ' soon' : '') : state === 'recent' ? ' recent' : ' old';
    const key = kind + ':' + r.flug + ':' + (r.datum || board.datum);
    const ch = changed[key], age = ch ? Date.now() - ch.at : Infinity;
    const c = el('div', 'card' + lvl + (age < 60000 ? ' changed' : ''));
    c.dataset.key = key; c.dataset.state = state;
    if (kind === 'ein' && state === 'open' && !cancel && r.m <= 60) {
      const p = Math.max(0.03, Math.min(1, 1 - Math.max(0, r.m) / 60));
      const lb = el('div', 'lb'); lb.setAttribute('aria-hidden', 'true');
      const fill = el('div', 'lb-fill'); fill.style.width = (p * 100).toFixed(1) + '%';
      lb.append(fill);
      c.classList.add('has-lb'); c.append(lb);
    }
    const fl = (e, field) => { if (age < 5000 && ch[field]) e.classList.add('flash'); return e; };
    const time = el('div', 'c-time');
    const dm = delta(r);
    time.append(fl(el('b', dm == null ? null : dm > 0 ? 'early' : 'late', r.t), 'time'));
    if (r.erwartet && r.erwartet !== r.zeit) time.append(el('s', null, 'Plan ' + r.zeit));
    const main = el('div', 'c-main');
    const city = el('div', 'c-city');
    city.append(el('span', 'flag', flag(r.cc)), el('span', 'name', r.ort));
    if (r.iata) city.append(el('span', 'code', r.iata));
    const sub = el('div', 'c-sub');
    if (age < 60000) sub.append(el('span', 'new-tag', 'neu'));
    sub.append(el('span', 'flt', (r.flugAlle || [r.flug]).join(' / ')), el('span', null, r.airline), el('span', 'land', r.land));
    if (r.halle) sub.append(el('span', 'tag hall', r.halle));
    main.append(city, sub);
    const trk = state === 'old' || cancel ? null : kind === 'ein' ? arrSteps(r, state) : stepTrack(r);
    if (trk) c.classList.add('has-trk');
    const right = el('div', 'c-right');
    if (cancel) {
      right.append(el('span', 'pill px', r.status));
    } else if (state === 'recent') {
      const ago = Math.max(0, -r.m);
      right.append(el('span', 'cd', ago < 1 ? 'gerade eben' : 'vor ' + fmtIn(ago)), el('span', 'tag landed-t', isLanded(r) ? 'gelandet ' + r.t : 'Landezeit erreicht'));
    } else if (state === 'old') {
      right.append(el('span', 'tag', r.status || (kind === 'ein' ? 'Landezeit vorbei' : 'Abflugzeit vorbei')));
    } else if (kind === 'aus') {
      const ph = phaseOf(r);
      right.append(fl(el('span', 'pill p' + ph.step, ph.label), 'status'), el('span', 'cd-sm', r.m > 0 ? 'in ' + fmtIn(r.m) : 'Abflugzeit erreicht'));
    } else {
      right.append(fl(el('span', 'cd', r.m > 0 ? 'in ' + fmtIn(r.m) : 'landet'), 'time'));
      if (r.status && !/gelandet/i.test(r.status)) right.append(fl(el('span', 'cd-sm', r.status), 'status'));
    }
    if (trk) c.append(time, main, trk, right); else c.append(time, main, right);
    return c;
  };
  const moreBtn = (kind, n) => {
    const b = el('button', 'more');
    b.type = 'button';
    b.setAttribute('aria-expanded', String(showOld[kind]));
    b.append(el('span', null, (showOld[kind] ? 'Ausblenden: ' : '') + (kind === 'ein' ? 'Früher gelandet' : 'Bereits gestartet') + ` (${n})`));
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', 'M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z'); s.append(p); b.append(s);
    b.addEventListener('click', () => { showOld[kind] = !showOld[kind]; render(); });
    return b;
  };
  const hourLabel = (r) => {
    const t = at(r.datum || board.datum, r.t);
    const h = fmtHM.format(t).slice(0, 2) + ' Uhr';
    return (r.datum || board.datum) !== berlinNow().date ? `${h} · ${fmtDay.format(t)}` : h;
  };
  const renderList = (kind, L) => {
    const box = $('list-' + kind);
    if (!L) return;
    const open = kind === 'ein' ? L.einOpen : L.ausOpen;
    const old = kind === 'ein' ? L.einOld : L.ausOld;
    const recent = kind === 'ein' ? L.einRecent : [];
    const kids = [];
    if (old.length) {
      kids.push(moreBtn(kind, old.length));
      if (showOld[kind]) old.forEach((r) => kids.push(card(r, kind, 'old')));
    }
    if (recent.length) {
      kids.push(el('div', 'sect recent-h', 'Gerade gelandet'));
      recent.forEach((r) => kids.push(card(r, kind, 'recent')));
    }
    kids.push(el('div', 'nowline', fmtHM.format(new Date()) + ' · jetzt'));
    if (!open.length) kids.push(el('div', 'none', query ? `Keine Treffer für „${query}“.` : kind === 'ein' ? `Keine weiteren ${Z()}Landungen in dieser Schicht.` : `Keine offenen ${Z()}Abflüge in dieser Schicht.`));
    let lastHour = null, first = true;
    open.forEach((r) => {
      const hl = hourLabel(r);
      if (hl !== lastHour && !first) kids.push(el('div', 'sect', hl));
      first = false;
      lastHour = hl;
      kids.push(card(r, kind, 'open'));
    });
    const before = new Map();
    const anim = motionOk();
    if (anim && !enterNext) box.querySelectorAll('.card[data-key]').forEach((c) => before.set(c.dataset.key, { top: c.getBoundingClientRect().top, state: c.dataset.state }));
    box.replaceChildren(...kids);
    if (!anim) return;
    if (enterNext) {
      let i = 0;
      kids.forEach((c) => { if (c.classList && c.classList.contains('card')) { c.classList.add('enter'); c.style.animationDelay = Math.min(i++, 12) * 40 + 'ms'; } });
    } else if (before.size) {
      kids.forEach((c) => {
        if (!c.dataset || !c.dataset.key) return;
        const b = before.get(c.dataset.key);
        if (!b) return;
        const dy = b.top - c.getBoundingClientRect().top;
        if (Math.abs(dy) > 2 && c.animate) c.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)' });
        if (b.state !== c.dataset.state && c.animate) c.animate([{ boxShadow: '0 0 0 2px rgba(183,156,255,.95), 0 0 26px rgba(183,156,255,.6)' }, { boxShadow: '0 0 0 0 rgba(183,156,255,0)' }], { duration: 1800, easing: 'ease-out' });
      });
    }
  };

  // ---------- Steuerung ----------
  const renderShift = () => {
    if (shiftAuto) shiftId = autoShift();
    const sh = SHIFTS.find((x) => x.id === shiftId);
    $('shift-name').textContent = sh.name;
    $('shift-time').textContent = sh.s ? `${sh.s}–${sh.e}` : 'ganze Tafel';
    const cur = autoShift();
    $('shift-pop').replaceChildren(...SHIFTS.map((x) => {
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(x.id === shiftId));
      const l = el('span', null, x.name);
      if (x.id === cur) l.append(el('i', 'now-dot'));
      b.append(l, el('span', 'val', x.s ? `${x.s}–${x.e}` : 'ganze Tafel'));
      b.addEventListener('click', () => { shiftId = x.id; shiftAuto = x.id === cur && x.id !== 'alle' ? true : false; enterNext = true; save(); closePops(); render(); });
      return b;
    }));
    const win = curWin();
    const f = (t) => fmtHM.format(new Date(t));
    const parts = [win ? `Ankünfte ${f(win.start)}–${f(win.end)} · Abflüge bis ${f(win.end + 3 * 3600000)}` : 'Alle Flüge der Tafel'];
    if (board && board.ankuenfte && board.ankuenfte.length && win) {
      const last = Math.max(...board.ankuenfte.map((r) => at(r.datum || board.datum, r.zeit).getTime()));
      if (win.end > last + 300000) parts.push(`Tafel reicht erst bis ${f(last)}`);
    }
    $('bar-info').textContent = parts.join(' · ');
  };
  const renderCounts = (L) => {
    if (!L) return;
    $('n-ein').textContent = L.einOpen.length;
    $('n-aus').textContent = L.ausOpen.filter((x) => phaseOf(x).step < 5).length;
    $('h-ein').textContent = `${L.einOpen.length} erwartet`;
    const ck = L.ausOpen.filter((r) => phaseOf(r).step === 1).length, bd = L.ausOpen.filter((r) => phaseOf(r).step >= 2).length;
    $('h-aus').textContent = `${L.ausOpen.length} offen · ${ck} Check-in · ${bd} Boarding`;
  };
  const render = () => {
    renderClock(); renderFresh(); renderShift();
    const L = lists();
    renderLage(L); renderCounts(L);
    renderList('ein', L); renderList('aus', L);
    enterNext = false;
    if (board && board.quelle) $('src').textContent = board.quelle;
  };

  // ---------- Menüs ----------
  const pops = [['menu-btn', 'menu'], ['shift-btn', 'shift-pop']];
  const closePops = () => pops.forEach(([b, p]) => { $(p).hidden = true; $(b).setAttribute('aria-expanded', 'false'); });
  pops.forEach(([b, p]) => $(b).addEventListener('click', (e) => { e.stopPropagation(); const open = $(p).hidden; closePops(); $(p).hidden = !open; $(b).setAttribute('aria-expanded', String(open)); }));
  document.addEventListener('click', (e) => { if (!e.target.closest('.pop')) closePops(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePops(); });

  const applyMode = () => {
    ['ein', 'aus', 'both'].forEach((m) => document.body.classList.toggle('mode-' + m, mode === m));
    document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    document.querySelectorAll('.zbtn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.zone === zone)));
    $('zone-badge').hidden = zone === 'ns';
    $('zone-badge').textContent = zone === 'sch' ? 'Schengen' : 'Alle';
    $('m-de-val').textContent = inDE ? 'an' : 'aus';
    $('m-classic-val').textContent = classic ? 'an' : 'aus';
    document.body.classList.toggle('classic', classic);
  };
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; enterNext = true; save(); applyMode(); render(); }));
  document.querySelectorAll('.zbtn').forEach((b) => b.addEventListener('click', () => { zone = b.dataset.zone; enterNext = true; save(); applyMode(); render(); }));
  $('search').addEventListener('input', (e) => { query = e.target.value.trim(); render(); });
  $('m-de').addEventListener('click', () => { inDE = !inDE; save(); applyMode(); closePops(); render(); });
  $('m-classic').addEventListener('click', () => { classic = !classic; save(); applyMode(); closePops(); });
  $('m-refresh').addEventListener('click', () => { closePops(); load(true); });
  $('m-gates').addEventListener('click', () => { closePops(); window.open('https://www.koeln-bonn-airport.de/fluggaeste/fluege/abflug-ankunft.html', '_blank', 'noopener'); });
  let wake = null;
  const keepAwake = async () => { try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) { /* optional */ } };
  $('m-fs').addEventListener('click', async () => {
    closePops(); $('fs-hint').hidden = true; keepAwake();
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else throw new Error('nicht unterstützt');
    } catch (e) { $('fs-hint').textContent = 'Vollbild ist hier nicht möglich. Am PC F11 drücken, am iPhone über „Teilen → Zum Home-Bildschirm“ als App öffnen.'; $('fs-hint').hidden = false; }
  });
  document.addEventListener('fullscreenchange', () => { $('m-fs-val').textContent = document.fullscreenElement ? 'an' : 'aus'; });

  // ---------- Daten laden ----------
  let loading = false;
  const load = async (manual) => {
    if (loading) return;
    loading = true;
    if (manual) $('m-refresh-val').textContent = 'lädt …';
    try {
      const res = await fetch(DATA_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const b = await res.json();
      if (!b || !Array.isArray(b.ankuenfte)) throw new Error('Ungültige Daten');
      lastLoadError = null; lastLoadAt = Date.now();
      if (!board || b.fetchedAt !== board.fetchedAt || b.ok !== board.ok) { detect(b); board = b; }
      $('m-refresh-val').textContent = 'geladen ' + fmtHM.format(new Date());
    } catch (e) {
      lastLoadError = e.message;
      $('m-refresh-val').textContent = 'Fehler';
    } finally {
      loading = false;
      render();
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { load(); if (wake) keepAwake(); } });
  window.addEventListener('online', () => load());

  applyMode();
  render();
  load();
  setInterval(renderClock, 1000);
  setInterval(render, 15000);
  setInterval(load, POLL_MS);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.flugplanDebug = { lists, getBoard: () => board, setBoard: (b) => { detect(b); board = b; render(); } };
})();
