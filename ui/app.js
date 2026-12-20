'use strict';
/* Интерфейс конвертера. Все расчёты — в Rust (src-tauri/src), здесь только показ. */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const invoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);

const IC = {
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.500A2.500 2.500 0 0 0 13.500 4h-7A2.500 2.500 0 0 0 4 6.500v7A2.500 2.500 0 0 0 6.500 16H8"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
  warn: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.01"/>', info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.01"/>',
  target: '<circle cx="12" cy="12" r="7.500"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  auto: '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM19 16v4M17 18h4"/>', grid: '<rect x="4" y="4" width="16" height="16" rx="2.500"/><path d="M4 9.500h16M4 14.500h16M9.500 4v16M14.500 4v16"/>',
  short: '<path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M9 12h6"/>',
  globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"/>', mgrs: '<path d="M12 21c-4-5.500-7-8.500-7-12a7 7 0 0 1 14 0c0 3.500-3 6.500-7 12z"/><circle cx="12" cy="9" r="2.500"/>',
  map: '<path d="M3.500 6.500 9 4l6 2.500L20.500 4v13.500L15 20l-6-2.500L3.500 20zM9 4v13.500M15 6.500V20"/>', sat: '<path d="m9 9 6 6M7 11 3.500 7.500l4-4L11 7zM13 17l3.500 3.500 4-4L17 13zM6 16a4 4 0 0 0 3 3M3 17a6 6 0 0 0 5 5"/>',
  topo: '<path d="M3 19 9.500 7l4 7 2-3L21 19z"/>', off: '<path d="M3 3l18 18M8 4.500 9 4l6 2.500L20.500 4v13M17 19.200 15 20l-6-2.500L3.500 20V6.500"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 6.5l2.6 1.5M17.2 16l2.6 1.5M4.2 17.5l2.6-1.5M17.2 8l2.6-1.5"/>',
};
const svgIc = k => `<svg class="lic" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;

let S = { settings: {}, history: [], anchor: null, dir: '', version: '' };
const ui = { view: 'home', set: 'gen', p: null, input: '', err: null, batch: [], seq: 0 };
const opt = (k, d) => S.settings[k] ?? d;
const lang = () => (I18N[opt('lang', 'uk')] ? opt('lang', 'uk') : 'uk');
const t = (k, ...a) => { const v = I18N[lang()][k] ?? k; return typeof v === 'function' ? v(...a) : v; };
const errText = e => { const k = 'e_' + e; return I18N[lang()][k] ? t(k) : `${t('error')}: ${e?.message || e}`; };
const dist = m => (m >= 1000 ? `${Math.round(m / 1000)} ${t('unitKm')}` : `${Math.round(m)} ${t('unitM')}`);
const mg = s => (opt('mgrs_compact', false) ? s.replace(/ /g, '') : s);

/** Вызов Rust: сбой показывается уведомлением и возвращает undefined. */
async function call(cmd, args) {
  try { return (await invoke(cmd, args)) ?? null; } catch (e) { toast(esc(errText(e)), 'bad'); }
}
async function save(data) {
  const s = await call('save_settings', { data });
  if (s) S = s;
  return !!s;
}

/* ---------- уведомления ---------- */
function toast(msg, kind = '') {
  const box = $('#toast'), el = document.createElement('div');
  $$('.toast', box).forEach(toastClose);
  el.className = 'toast ' + kind;
  el.innerHTML = `<div class="tt-body">${msg}</div><button type="button" class="tt-x" aria-label="${esc(t('ttClose'))}">${svgIc('close')}</button>`;
  box.append(el);
  $('.tt-x', el).onclick = () => toastClose(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => toastClose(el), kind === 'bad' ? 7000 : 3200);
}
function toastClose(el) { if (!el.isConnected || el.classList.contains('out')) return; el.classList.add('out'); setTimeout(() => el.remove(), 260); }
async function copy(text) { if ((await call('copy_text', { text })) !== undefined) toast(esc(t('copied', text.length > 60 ? text.slice(0, 60) + '…' : text)), 'good'); }

function ask(text) {
  const o = $('#confirmOverlay'), back = document.activeElement;
  $('#confirmText').textContent = text; o.classList.remove('hidden'); $('#confirmNo').focus();
  return new Promise(done => {
    const end = v => { o.classList.add('hidden'); o.onclick = o.onkeydown = null; back?.focus?.(); done(v); };
    o.onclick = e => { if (e.target === o || e.target.id === 'confirmNo') end(false); else if (e.target.id === 'confirmYes') end(true); };
    o.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } };
  });
}

/* ---------- тема: эти имена использует rk/dock.js ---------- */
function syncModeSw() { const sw = $('#modeSw'); sw.title = t('modeTitle'); sw.setAttribute('aria-label', t('modeTitle')); }
function applyTheme() {
  const light = opt('theme', 'dark') === 'light';
  document.body.dataset.theme = light ? 'light' : 'dark';
  document.body.classList.toggle('light', light);
  syncModeSw();
}
function toggleMode() {
  const theme = opt('theme', 'dark') === 'light' ? 'dark' : 'light';
  S.settings = { ...S.settings, theme };
  themeWave(applyTheme);
  save({ theme });
}
function moveDockLens(instant) {
  const lens = $('.dock-lens'), b = $('#dock .nav-btn.active'), x = b.offsetLeft, prev = +lens.dataset.x;
  if (instant || isNaN(prev)) lens.style.transition = 'none';
  else if (Math.abs(prev - x) > 4) { lens.classList.remove('stretch'); void lens.offsetWidth; lens.classList.add('stretch'); }
  lens.style.width = b.offsetWidth + 12 + 'px'; lens.style.transform = `translateX(${x - 6}px)`; lens.dataset.x = x;
  requestAnimationFrame(() => { lens.style.transition = ''; });
}

/* ---------- карта ---------- */
const LAYERS = {
  osm: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', 19, '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'],
  sat: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 18, '© Esri, Maxar, Earthstar Geographics'],
  topo: ['https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', 17, '© OpenStreetMap, SRTM, OpenTopoMap'],
};
const M = { map: null, tiles: null, marks: null, kind: null };
const PIN = '<svg width="34" height="44" viewBox="0 0 34 44"><path d="M17 43C9 30 2 25 2 16a15 15 0 0 1 30 0c0 9-7 14-15 27z" fill="#2fa36c" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16" r="5.500" fill="#fff"/></svg>';
function initMap() {
  M.map = L.map('map', { zoomControl: true, attributionControl: true, preferCanvas: true }).setView([49, 32], 6);
  M.map.attributionControl.setPrefix(false);
  L.control.scale({ imperial: false, position: 'bottomright' }).addTo(M.map);
  M.marks = L.layerGroup().addTo(M.map);
  M.map.on('click', async e => {
    const q = e.latlng.wrap(), p = await call('convert_point', { lat: q.lat, lon: q.lng });
    if (!p) return;
    ui.seq++; clearTimeout(live.tm); ui.p = p; ui.err = null; ui.input = $('#cvIn').value = p.wgs;
    renderOut(); showPoint(p, false);
  });
  // ссылки на авторов карты открывать некуда — окно программы не браузер
  $('#map').addEventListener('click', e => { if (e.target.closest('.leaflet-control-attribution a')) e.preventDefault(); });
  new ResizeObserver(() => M.map.invalidateSize()).observe($('#map'));
  setLayer();
}
function setLayer() {
  const kind = opt('map', 'osm'), l = LAYERS[kind];
  $('#mapOff').classList.toggle('hidden', !!l); $('#map').classList.toggle('plain', kind !== 'sat');
  if (M.kind === kind) return;
  M.kind = kind; M.tiles?.remove(); M.tiles = null; $('#mapErr').classList.add('hidden');
  if (!l) return;
  let ok = 0, bad = 0;
  M.map.setMaxZoom(l[1]);
  M.tiles = L.tileLayer(l[0], { maxZoom: l[1], attribution: l[2], referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(M.map);
  const show = () => $('#mapErr').classList.toggle('hidden', !(bad > 2 && !ok));
  M.tiles.on('loading', () => { ok = bad = 0; }).on('tileload', () => { ok++; show(); }).on('tileerror', () => { bad++; show(); });
}
function showPoint(p, fly = true) {
  M.marks.clearLayers();
  if (p.size > 10 && p.source === 'mgrs') L.circle([p.lat, p.lon], { radius: p.size / 2, color: '#2fa36c', weight: 1, fillOpacity: .12 }).addTo(M.marks);
  L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'pin', html: PIN, iconSize: [34, 44], iconAnchor: [17, 43] }), keyboard: false }).addTo(M.marks);
  for (const a of p.alts) L.circleMarker([a.lat, a.lon], { radius: 7, color: '#d9a83c', weight: 2, fillOpacity: .35, bubblingMouseEvents: false }).bindTooltip(esc(a.sk42)).on('click', () => run(a.sk42, 'sk42', true)).addTo(M.marks);
  if (fly) M.map.setView([p.lat, p.lon], p.size >= 10000 ? 10 : p.size >= 1000 ? 12 : 14, { animate: false });
}

/* ---------- конвертер ---------- */
const EX = ['54-90149, 74-21743', '90149, 21743', '49.538211, 37.917226', '49°32\'17.6"N 37°55\'02.0"E', '37U DQ 21660 87852'];
const EX_SRC = ['sk42', 'short', 'wgs', 'wgs', 'mgrs'];
/** Преобразует строку. commit — пользователь подтвердил: копируем и пишем в историю. */
async function run(text, fmt, commit) {
  const id = ++ui.seq; clearTimeout(live.tm);
  if ($('#cvIn').value !== text) $('#cvIn').value = text;
  ui.input = text; let p = null, err = null;
  if (text.trim() || commit) { try { p = await invoke('convert', { text, fmt: fmt || opt('fmt', 'auto') }); } catch (e) { err = e; } }
  if (id !== ui.seq) return;                        // пока считали, ввели уже другое
  ui.p = p; ui.err = err; renderOut();
  if (p) showPoint(p); else M.marks.clearLayers();
  if (p && commit) {
    if (opt('auto_copy', true)) copy(mg(p.mgrs));
    await remember(text, p);
  }
}
async function remember(input, p) {
  if (!opt('history', true)) return;
  const s = await call('hist_add', { input, mgrs: p.mgrs, lat: p.lat, lon: p.lon, sk42: p.sk42 });
  if (s) { S = s; renderSide(); if (ui.view === 'doccal') renderHist(); }
}
function live() { clearTimeout(live.tm); ui.seq++; live.tm = setTimeout(() => run($('#cvIn').value), 220); }
function swapPair(s) {
  for (const r of [/^(.+?)(\s*;\s*)(.+)$/, /^(.+?)(\s+,\s*|,\s+)(.+)$/, /^(\S+)(\s+)(\S+)$/, /^([^,]+)(,)([^,]+)$/]) { const m = s.trim().match(r); if (m) return m[3] + m[2] + m[1]; }
  return s;
}
function renderOut() {
  const p = ui.p, out = $('#cvOut');
  $('#cvIn').classList.toggle('bad', !!ui.err); $('#cvClear').classList.toggle('hidden', !$('#cvIn').value);
  if (ui.err) { out.innerHTML = `<div class="cv-note bad" role="alert">${svgIc('warn')}<span>${esc(errText(ui.err))}</span></div>`; return; }
  if (!p) {
    out.innerHTML = `<div class="cv-sub">${t('hintT')}</div>` + EX.map((x, i) => `<button type="button" class="cv-ex" data-ex="${i}"><span>${esc(x)}</span><span>${t('src_' + EX_SRC[i])}</span></button>`).join('');
    return;
  }
  const notes = p.notes.map(n => `<div class="cv-note ${n === 'outside' || n === 'swapped' ? 'warn' : ''}">${svgIc(n === 'outside' || n === 'swapped' ? 'warn' : 'info')}<span>${esc(t('n_' + n, dist(p.size)))}</span></div>`).join('');
  const row = k => (p[k] ? `<div class="cv-row"><div><div class="k">${t('r_' + k)}</div><div class="v">${esc(p[k])}</div></div><button type="button" class="ic-btn" data-copy="${esc(p[k])}" title="${t('copy')}" aria-label="${t('copy')}: ${t('r_' + k)}">${svgIc('copy')}</button></div>` : '');
  out.innerHTML = `<div class="cv-big"><div class="k">MGRS · ${t('is')}: ${t('src_' + p.source)}</div><div class="v">${esc(mg(p.mgrs))}</div>
    <div class="cv-act"><button type="button" class="btn sm" data-copy="${esc(mg(p.mgrs))}">${svgIc('copy')}${t('copy')}</button><button type="button" class="btn sm" data-act="gmaps">${svgIc('open')}${t('gmaps')}</button>${p.source === 'short' || p.lat < 0 ? '' : `<button type="button" class="btn sm ghost" data-act="area">${svgIc('target')}${t('setArea')}</button>`}</div></div>
    ${notes}${p.alts.length ? `<div class="cv-sub">${t('alts')}</div>` + `<div class="cv-alts">${p.alts.map(a => `<button type="button" class="cv-alt" data-alt="${esc(a.sk42)}" title="${esc(a.mgrs)} · ${dist(a.km * 1000)}">${esc(a.sk42)}</button>`).join('')}</div>` : ''}
    <div class="cv-card">${['wgs', 'dms', 'sk42', 'sk42_short', 'utm'].map(row).join('')}</div>`;
}
async function setArea(p) { if (await save({ anchor: [p.lat, p.lon] })) { toast(esc(t('areaSet', p.mgrs)), 'good'); renderSide(); if (ui.view === 'settings') renderSettings(); return true; } }
async function pasteGo() {
  const s = await call('paste_text'); if (s === undefined) return;
  const lines = s.split(/\r?\n/).filter(x => x.trim());
  if (lines.length > 1) { $('#btIn').value = s; go('reports'); return runBatch(); }
  go('home'); run((lines[0] || '').trim(), null, true);
}

/* ---------- меню, боковая панель ---------- */
const stItem = (attr, ic, name, on) => `<button type="button" class="st-item${on ? ' active' : ''}" ${attr}${on ? ' aria-current="true"' : ''}>${svgIc(ic)}<span class="st-name">${esc(name)}</span></button>`;
function renderNav() {
  const f = opt('fmt', 'auto'), m = opt('map', 'osm');
  $('#fmtSel').innerHTML = ['auto', 'sk42', 'short', 'wgs', 'mgrs'].map(k => `<option value="${k}"${f === k ? ' selected' : ''}>${t('f_' + k)}</option>`).join('');
  $('#mapSeg').innerHTML = ['osm', 'sat', 'topo', 'off'].map(k => `<button type="button" data-map="${k}" class="${m === k ? 'active' : ''}" aria-pressed="${m === k}">${t('m_' + k)}</button>`).join('');
  $('#setNav').innerHTML = [['gen', 'gear', 'sGen'], ['area', 'target', 'sArea'], ['about', 'info', 'sAbout']].map(([k, i, n]) => stItem(`data-set="${k}"`, i, t(n), ui.set === k)).join('');
}
function renderSide() {
  const day = new Date().toDateString(), n = S.history.filter(h => new Date(h.id).toDateString() === day).length;
  $('#sideStats').innerHTML = `<button type="button" class="stat" data-go="doccal"><span>${t('stHist')}</span><b>${S.history.length}</b></button>
    <button type="button" class="stat" data-go="doccal"><span>${t('stToday')}</span><b>${n}</b></button>
    <button type="button" class="stat" data-go="area"><span>${t('stArea')}</span><b class="st-sq">${esc(S.anchor ? S.anchor.mgrs.slice(0, 6) : '—')}</b></button>`;
}
const TITLES = { home: 'navConv', reports: 'navBatch', doccal: 'navHist', settings: 'navSet' };
function go(view) {
  ui.view = view;
  $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'view-' + view));
  $$('#dock .nav-btn').forEach(b => { const on = b.dataset.view === view; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#viewTitle').textContent = t(TITLES[view]); moveDockLens();
  if (view === 'home') { M.map.invalidateSize(); $('#cvIn').focus(); }
  if (view === 'doccal') renderHist();
  if (view === 'settings') renderSettings();
}

/* ---------- список ---------- */
async function runBatch() {
  const r = await call('convert_many', { text: $('#btIn').value, fmt: opt('fmt', 'auto') });
  if (r) { ui.batch = r; renderBatch(); }
}
const toRow = (input, p) => ({ input, mgrs: p.mgrs, lat: p.lat, lon: p.lon, sk42: p.sk42 });
const batchRows = () => ui.batch.filter(x => x.point).map(x => toRow(x.input, x.point));
const exportBtns = () => ['csv', 'gpx', 'kml'].map(k => `<button type="button" class="btn" data-export="${k}">${k.toUpperCase()}</button>`).join('');
async function doExport(kind, rows) {
  if (!rows.length) return toast(esc(t('nothing')), 'bad');
  const path = await call('export', { kind, rows }); if (path) toast(esc(t('saved', path)), 'good');
}
function renderBatch() {
  const ok = ui.batch.filter(x => x.point).length;
  $('#btTools').innerHTML = `<button type="button" class="btn" data-act="allmap">${t('onMap')}</button><button type="button" class="btn" data-act="allcopy">${t('copyAll')}</button>${exportBtns()}`;
  $$('#btTools .btn').forEach(b => { b.disabled = !ok; b.style.opacity = ok ? '' : .45; });
  $('#btSum').textContent = ui.batch.length ? t('btSum', ok, ui.batch.length) : '';
  $('#btOut').innerHTML = !ui.batch.length ? '' : `<div class="tbl"><table><thead><tr><th>№</th><th>${t('thIn')}</th><th>MGRS</th><th>WGS-84</th><th>${t('r_sk42')}</th></tr></thead><tbody>${ui.batch.map((x, i) => `<tr ${x.point ? `class="go" tabindex="0" data-row="${i}"` : ''}><td>${x.n}</td><td class="in" title="${esc(x.input)}">${esc(x.input)}</td>${x.point ? `<td class="m">${esc(mg(x.point.mgrs))}${x.point.notes.length ? ` <span title="${esc(x.point.notes.map(n => t('n_' + n, dist(x.point.size))).join('\n'))}">⚠</span>` : ''}</td><td>${esc(x.point.wgs)}</td><td>${esc(x.point.sk42)}</td>` : `<td class="er" colspan="3">${esc(errText(x.error))}</td>`}</tr>`).join('')}</tbody></table></div>`;
}
function batchOnMap() {
  const pts = ui.batch.filter(x => x.point); go('home'); M.marks.clearLayers();
  for (const x of pts) L.circleMarker([x.point.lat, x.point.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#2fa36c', fillOpacity: 1, bubblingMouseEvents: false }).bindTooltip(`${x.n}. ${esc(x.point.mgrs)}`).on('click', () => run(x.input)).addTo(M.marks);
  M.map.fitBounds(pts.map(x => [x.point.lat, x.point.lon]), { padding: [40, 40], maxZoom: 14, animate: false });
}

/* ---------- история ---------- */
const histList = () => { const q = $('#search').value.trim().toLowerCase(), z = q.replace(/[\s,-]/g, ''); return !q ? S.history : S.history.filter(h => `${h.input} ${h.mgrs} ${h.sk42}`.toLowerCase().includes(q) || (z && `${h.mgrs}|${h.sk42}`.toLowerCase().replace(/[\s,-]/g, '').includes(z))); };
function renderHist() {
  const list = histList(), when = new Intl.DateTimeFormat(lang(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  $('#tbSearch').classList.toggle('has-q', !!$('#search').value);
  $('#hsSub').textContent = t('hsSub', S.history.length);
  $('#hsTools').innerHTML = S.history.length ? `${exportBtns()}<button type="button" class="btn danger" data-act="histclear">${t('clearAll')}</button>` : '';
  $('#hsOut').innerHTML = !list.length ? `<div class="empty-l">${t(S.history.length ? 'hsNone' : 'hsEmpty')}</div>` : `<div class="tbl"><table><thead><tr><th>${t('thWhen')}</th><th>${t('thIn')}</th><th>MGRS</th><th>WGS-84</th><th></th></tr></thead><tbody>${list.map(h => `<tr class="go" tabindex="0" data-hist="${h.id}"><td>${when.format(h.id)}</td><td class="in" title="${esc(h.input)}">${esc(h.input)}</td><td class="m">${esc(mg(h.mgrs))}</td><td>${h.lat.toFixed(6)}, ${h.lon.toFixed(6)}</td><td class="ac"><button type="button" class="ic-btn" data-copy="${esc(mg(h.mgrs))}" title="${t('copy')}" aria-label="${t('copy')}">${svgIc('copy')}</button><button type="button" class="ic-btn" data-del="${h.id}" title="${t('del')}" aria-label="${t('del')}">${svgIc('trash')}</button></td></tr>`).join('')}</tbody></table></div>`;
}

/* ---------- настройки ---------- */
function renderSettings() {
  const head = (a, b) => `<header><h2>${t(a)}</h2>${b ? `<p>${t(b)}</p>` : ''}</header>`;
  const sw = (key, d, a, b) => `<label class="st-row check"><span class="st-txt">${t(a)}<small>${t(b)}</small></span><input type="checkbox" data-opt="${key}" ${opt(key, d) ? 'checked' : ''}><span class="switch"></span></label>`;
  const txt = (a, b) => `<div class="st-row"><div class="st-txt">${t(a)}<small>${b}</small></div></div>`;
  $('#setBody').innerHTML = {
    gen: () => head('sGen', 'sGenSub') + `<div class="st-card">${sw('auto_copy', true, 'oAuto', 'oAutoSub')}${sw('mgrs_compact', false, 'oComp', 'oCompSub')}${sw('history', true, 'oHist', 'oHistSub')}</div>
      <div class="st-card"><div class="st-row"><div class="st-txt">${t('oDir')}</div><div class="st-ctl"><button type="button" class="btn" data-act="dir">${t('open')}</button></div><div class="st-path">${esc(S.dir)}</div></div></div>`,
    area: () => head('sArea', 'sAreaSub') + `<div class="st-card"><form class="st-row" id="areaForm"><div class="st-txt">${t('oArea')}<small>${t('oAreaSub')}</small></div><div class="st-ctl"><input id="areaIn" aria-label="${t('oArea')}" spellcheck="false" value="${esc(S.anchor?.sk42 || S.anchor?.mgrs)}"><button class="btn primary">${t('save')}</button></div></form>
      <div class="st-row"><div class="st-txt st-hint">${t('oAreaHint')}</div></div></div>`,
    about: () => head('sAbout') + `<div class="st-card">${txt('abVer', esc(S.version))}${txt('abAcc', t('abAccTxt'))}${txt('abNet', t('abNetTxt'))}${txt('abKeys', t('abKeysTxt'))}</div>`,
  }[ui.set]();
}

/** Всё, что зависит от языка и настроек. */
function renderAll() {
  document.documentElement.lang = lang();
  $$('[data-i18n]').forEach(e => { e.textContent = t(e.dataset.i18n); });
  $$('[data-i18n-ph]').forEach(e => { e.placeholder = t(e.dataset.i18nPh); });
  $$('[data-i18n-tt]').forEach(e => { e.title = t(e.dataset.i18nTt); });
  $$('[data-i18n-al]').forEach(e => { e.setAttribute('aria-label', t(e.dataset.i18nAl)); });
  $('#cvClear').innerHTML = svgIc('close'); $('#cvClear').setAttribute('aria-label', t('clear'));
  $$('#langSwitch button').forEach(b => b.classList.toggle('active', b.dataset.lang === lang()));
  $('#viewTitle').textContent = t(TITLES[ui.view]);
  renderNav(); renderSide(); renderOut(); renderBatch(); renderHist(); renderSettings(); syncModeSw(); moveDockLens(true);
}
