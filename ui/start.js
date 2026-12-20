'use strict';
/* Обработчики и запуск — после rk/dock.js, который подменяет toggleMode и syncModeSw своими. */
const ACTS = {
  gmaps: () => ui.p && call('open_maps', { lat: ui.p.lat, lon: ui.p.lon }),
  area: () => ui.p && setArea(ui.p),
  dir: () => call('open_data'),
  allmap: batchOnMap,
  allcopy: () => copy(batchRows().map(r => mg(r.mgrs)).join('\r\n')),
  histclear: async () => { if (await ask(t('askClear'))) { const s = await call('hist_remove', { id: null }); if (s) { S = s; renderSide(); renderHist(); } } },
};
document.addEventListener('click', async e => {
  const b = e.target.closest('button, tr.go'); if (!b) return; const d = b.dataset;
  if (d.copy !== undefined) return copy(d.copy);
  if (d.act) return ACTS[d.act]();
  if (d.view) return go(d.view);
  if (d.go) { if (d.go === 'area') { ui.set = 'area'; renderNav(); return go('settings'); } return go(d.go); }
  if (d.lang) { await save({ lang: d.lang }); return renderAll(); }
  if (d.map) { await save({ map: d.map }); renderNav(); return setLayer(); }
  if (d.set) { ui.set = d.set; renderNav(); return renderSettings(); }
  if (d.ex) return run(EX[d.ex]);
  if (d.alt) return run(d.alt, 'sk42', true);
  if (d.export) return doExport(d.export, ui.view === 'doccal' ? histList() : batchRows());
  if (d.del) { const s = await call('hist_remove', { id: +d.del }); if (s) { S = s; renderSide(); renderHist(); } return; }
  if (d.row) { go('home'); return run(ui.batch[d.row].input); }
  // из истории берём сохранённую точку: район работ с тех пор мог смениться
  if (d.hist) { const h = S.history.find(x => x.id === +d.hist); go('home'); return run(h.mgrs, 'mgrs'); }
});
document.addEventListener('change', async e => {
  if (e.target.id === 'fmtSel') { await save({ fmt: e.target.value }); return run($('#cvIn').value); }
  const k = e.target.dataset.opt; if (!k) return;
  await save({ [k]: e.target.checked }); renderOut(); renderBatch(); renderHist();
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'cvForm') return run($('#cvIn').value, null, true);
  if (e.target.id === 'areaForm') {
    try {
      const p = await invoke('convert', { text: $('#areaIn').value, fmt: 'auto' });
      if (p.source === 'short') throw 'sk42_range';
      if (p.lat < 0) throw 'anchor';
      await setArea(p);
    } catch (x) { toast(esc(errText(x)), 'bad'); }
  }
});
$('#cvIn').addEventListener('input', live);
$('#cvClear').onclick = () => { run(''); $('#cvIn').focus(); };
$('#cvSwap').onclick = () => run(swapPair($('#cvIn').value));
$('#btnPaste').onclick = pasteGo;
$('#btGo').onclick = runBatch;
$('#btPaste').onclick = async () => { const s = await call('paste_text'); if (s) { $('#btIn').value = s; runBatch(); } };
$('#btClear').onclick = () => { $('#btIn').value = ''; ui.batch = []; renderBatch(); $('#btIn').focus(); };
$('#modeSw').addEventListener('click', () => toggleMode());
$('#search').addEventListener('input', () => { if (ui.view !== 'doccal') go('doccal'); else renderHist(); });
$('#searchClear').onclick = () => { $('#search').value = ''; renderHist(); $('#search').focus(); };
document.addEventListener('keydown', e => {
  if (!$('#confirmOverlay').classList.contains('hidden')) return;
  const ctrl = e.ctrlKey && !e.altKey;
  if (ctrl && e.shiftKey && e.code === 'KeyV') { e.preventDefault(); pasteGo(); }
  else if (ctrl && e.code === 'KeyF') { e.preventDefault(); $('#search').focus(); $('#search').select(); }
  else if (ctrl && /^Digit[1-4]$/.test(e.code)) { e.preventDefault(); go(['home', 'reports', 'doccal', 'settings'][e.code[5] - 1]); }
  else if (ctrl && e.key === 'Enter' && e.target.id === 'btIn') runBatch();
  else if (e.key === 'Escape' && e.target.id === 'search') $('#searchClear').click();
  else if (e.key === 'Escape' && ui.view === 'home') $('#cvClear').click();
  else if (e.key === 'Enter' && e.target.matches('tr.go')) e.target.click();
});
addEventListener('resize', () => moveDockLens(true));

(async () => {
  const w = window.__TAURI__.window.getCurrentWindow(), max = async () => { const m = await w.isMaximized(); $('#tbMax').innerHTML = m ? '&#xE923;' : '&#xE922;'; document.body.classList.toggle('maximized', m); };
  $('#tbMin').onclick = () => w.minimize(); $('#tbMax').onclick = () => w.toggleMaximize(); $('#tbClose').onclick = () => w.close();
  w.onResized(max); max();
  S = (await call('get_state')) || S;
  applyTheme(); document.body.classList.add('ready');   // до этого rk/style.css держит окно прозрачным
  initMap(); renderAll();
  if (S.anchor) M.map.setView([S.anchor.lat, S.anchor.lon], 9, { animate: false });
  document.fonts.ready.then(() => moveDockLens(true));
  $('#cvIn').focus();
})();
