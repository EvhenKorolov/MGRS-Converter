/* ================= Нижнее меню и переключатель темы =================
   Меню: вокруг линзы активного раздела идёт своё движение, у каждого раздела — своё.
   Переключатель «Затмение»: тень закрывает месяц, остаётся золотое кольцо, из него вырастает солнце; каплю можно тянуть. */
const px2 = { hash: n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }, mix: (a, b, k) => a.map((x, i) => x + (b[i] - x) * k), rgb: (c, a = 1) => `rgba(${c.map(Math.round)},${a})` };

/* ================= Меню: движение вокруг активного раздела =================
   Рисуется только пока панель видна и окно активно; при «уменьшить движение» — неподвижно. */
const DFX = {
  pad: 34, c: null, raf: 0, view: '', at: 0, last: 0,
  col: { home: [255, 138, 70], calendar: [52, 206, 158], doccal: [196, 120, 246], reports: [96, 156, 255], analytics: [240, 184, 60], settings: [140, 164, 200] },
  calm: matchMedia('(prefers-reduced-motion: reduce)'),
  on() { const d = $('#dock'); return !document.hidden && document.hasFocus() && !d.classList.contains('min') && $('#detailOverlay').classList.contains('hidden') && $('#dashOverlay').classList.contains('hidden'); },
  start() { if (!this.raf) this.raf = requestAnimationFrame(ms => this.frame(ms)); },
  frame(ms) {
    this.raf = 0;
    const dock = $('#dock'), b = $('.nav-btn.active', dock); if (!b) return;
    if (this.view !== b.dataset.view) { this.view = b.dataset.view; this.at = ms; }
    const still = this.calm.matches, live = this.on();
    if (ms - this.last >= 32 || !live || still) { this.last = ms; this.draw(dock, b, still ? 3 : ms / 1000, still ? 1 : Math.min(1, (ms - this.at) / 450)); }
    if (live && !still) this.start();
  },
  draw(dock, b, tm, p) {
    const m = this.pad, k = Math.max(1, devicePixelRatio), W = dock.offsetWidth + m * 2, H = dock.offsetHeight + m * 2, c = this.c.getContext('2d');
    if (this.c.width !== Math.round(W * k) || this.c.height !== Math.round(H * k)) { this.c.width = Math.round(W * k); this.c.height = Math.round(H * k); this.c.style.width = W + 'px'; this.c.style.height = H + 'px'; }
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H);
    const r = this.box(dock, b), col = this.col[this.view];
    c.save();
    if (this.view !== 'reports') { c.beginPath(); c.rect(0, 0, W, H); c.roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, r.r); c.clip('evenodd'); }
    if (!document.body.classList.contains('light') && this.view !== 'reports') c.globalCompositeOperation = 'lighter';
    c.globalAlpha = .9; this[this.view](c, r, tm, col, p * .5); c.restore();
  },
  /** Где сейчас линза: рисунок едет вместе с ней, пока она скользит к новому разделу. */
  box(dock, b) {
    const l = $('.dock-lens', dock), m = this.pad, a = l.getBoundingClientRect(), o = dock.getBoundingClientRect(), k = o.width / dock.offsetWidth || 1;
    const q = a.width ? { x: (a.left - o.left) / k, y: (a.top - o.top) / k, w: a.width / k, h: a.height / k } : { x: b.offsetLeft - 6, y: b.offsetTop, w: b.offsetWidth + 12, h: b.offsetHeight };
    return { x: q.x + m, y: q.y + m, w: q.w, h: q.h, r: q.h / 2 };
  },
  ring(c, b, d) { c.beginPath(); c.roundRect(b.x - d, b.y - d, b.w + d * 2, b.h + d * 2, b.r + d); c.stroke(); },
  /** Точка на контуре линзы: k — доля пути (0…1), d — отступ наружу; n — направление от линзы. */
  edge(b, k, d) {
    const R = b.h / 2, half = Math.max(0, b.w - b.h), P = 2 * half + 2 * Math.PI * R; let s = (k % 1 + 1) % 1 * P, a, x, y;
    if (s < half) { a = -Math.PI / 2; x = b.x + R + s; y = b.y + R; }
    else if ((s -= half) < Math.PI * R) { a = -Math.PI / 2 + s / R; x = b.x + b.w - R; y = b.y + R; }
    else if ((s -= Math.PI * R) < half) { a = Math.PI / 2; x = b.x + b.w - R - s; y = b.y + R; }
    else { a = Math.PI / 2 + (s - half) / R; x = b.x + R; y = b.y + R; }
    return { x: x + Math.cos(a) * (R + d), y: y + Math.sin(a) * (R + d), a };
  },
  /** Главная — светлячки, календарь — ветер, календарь рапортов — дни отмечаются по кругу, рапорты — листы, отчёты — столбики, настройки — шестерёнки. */
  home(c, b, tm, col, p) {
    const { hash, mix, rgb } = px2;
    for (let i = 0; i < 13; i++) {
      const dir = i % 2 ? 1 : -1, at = s => this.edge(b, hash(i) + dir * s * (.018 + .022 * hash(i + 3)), (7 + 9 * hash(i + 6) + Math.sin(s * (.8 + hash(i + 2)) + i * 2) * 5) * p * 2);
      const on = Math.max(0, Math.sin(tm * (.9 + hash(i + 8) * .9) + i * 1.7)) ** .7 * (.3 + .7 * Math.abs(Math.sin(at(tm).a))), cl = mix([255, 226, 130], col, hash(i + 4) * .8);
      for (let n = 5; n > 0; n--) { const q = at(tm - n * .16); c.fillStyle = rgb(cl, on * .09 * (6 - n)); c.beginPath(); c.arc(q.x, q.y, 1.5 - n * .18, 0, 7); c.fill(); }
      const q = at(tm), g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, 7); g.addColorStop(0, rgb(cl, on * .75)); g.addColorStop(1, rgb(cl, 0));
      c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, 7, 0, 7); c.fill(); c.fillStyle = rgb(mix(cl, document.body.classList.contains('light') ? col : [255, 255, 255], .6), on); c.beginPath(); c.arc(q.x, q.y, 1.7, 0, 7); c.fill();
    }
  },
  calendar(c, b, tm, col, p) {
    c.lineWidth = 1.5; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) { c.strokeStyle = px2.rgb(col, .75 - i * .2); c.setLineDash([60 + i * 22, 70 + i * 14]); c.lineDashOffset = (i % 2 ? 1 : -1) * tm * (30 + i * 9); this.ring(c, b, (5 + i * 6) * p); }
    c.setLineDash([]);
  },
  doccal(c, b, tm, col, p) {
    const { rgb } = px2, n = Math.round((2 * (b.w - b.h) + Math.PI * (b.h + 18)) / 13), head = tm * 5 % (n + 9);
    c.lineWidth = 1.1; c.lineCap = c.lineJoin = 'round';
    for (let i = 0; i < n; i++) {   // клетки-дни вокруг линзы: волна заполняет их и ставит отметки
      const age = head - i, k = Math.max(0, Math.min(1, age / 1.2)), out = Math.max(0, Math.min(1, (head - n - 5) / 3)), f = k * (1 - out), hop = Math.sin(k * Math.PI), q = this.edge(b, i / n, 18 * p + hop * 3), s = (3.7 + hop * 1.4) * Math.min(1, p * 2);
      const side = Math.max(0, Math.min(1, (Math.abs(Math.sin(q.a)) - .55) / .3)); if (!side) continue;   // сбоку — подписи соседних разделов
      c.save(); c.globalAlpha *= side; c.translate(q.x, q.y); c.rotate(q.a + Math.PI / 2);
      c.strokeStyle = rgb(col, .4 + .5 * f); c.beginPath(); c.roundRect(-s, -s, s * 2, s * 2, 2); c.stroke();
      if (f) { c.fillStyle = rgb(col, .75 * f); c.fill(); c.globalCompositeOperation = 'source-over'; c.strokeStyle = `rgba(255,255,255,${f})`; c.beginPath(); c.moveTo(-s * .5, 0); c.lineTo(-s * .1, s * .42); c.lineTo(s * .55, -s * .42); c.stroke(); }
      c.restore();
    }
  },
  reports(c, b, tm, col, p) {
    const { mix, rgb } = px2, n = 9;
    for (let i = 0; i < n; i++) {
      const l = (tm * .17 + i / n) % 1, s = i % 2 ? 1 : -1;
      c.save(); c.translate(b.x + b.w * (.12 + .76 * px2.hash(i + 2)) + s * Math.sin(l * 3.1) * 8, b.y + 2 - l * 44 * p); c.rotate(s * (l * 1.4 - .3)); c.globalAlpha = Math.sin(l * Math.PI) * .95;
      c.fillStyle = rgb(mix([255, 255, 255], col, .25)); c.fillRect(-3.5, -4.5, 7, 9); c.fillStyle = rgb(col); c.fillRect(-2, -2.5, 4, 1); c.fillRect(-2, -.2, 4, 1); c.fillRect(-2, 2, 2.5, 1); c.restore();
    }
  },
  analytics(c, b, tm, col, p) {
    const { hash, mix, rgb } = px2, x0 = b.x + b.r * .75, w = b.w - b.r * 1.5, n = Math.max(5, Math.round(w / 9)), st = w / n, pts = [];
    for (let i = 0; i < n; i++) {   // столбики растут из-за линзы, по вершинам бежит точка
      const h = (9 + 19 * (.5 + .5 * Math.sin(tm * (.7 + hash(i) * .7) + i * 1.3)) * (.55 + .45 * i / (n - 1))) * p * 2, x = x0 + st * i + st / 2, dip = b.r - Math.sqrt(Math.max(0, b.r ** 2 - Math.max(0, b.x + b.r - x, x - (b.x + b.w - b.r)) ** 2)), y = b.y - h;
      const g = c.createLinearGradient(0, y, 0, b.y + dip); g.addColorStop(0, rgb(col, .95)); g.addColorStop(1, rgb(col, .3));
      c.fillStyle = g; c.beginPath(); c.roundRect(x - st * .31, y, st * .62, h + dip + 1, [2, 2, 0, 0]); c.fill(); pts.push([x, y - 4]);
    }
    c.strokeStyle = rgb(mix(col, document.body.classList.contains('light') ? [90, 60, 0] : [255, 255, 255], .45), .8); c.lineWidth = 1.3; c.lineJoin = 'round'; c.beginPath(); pts.forEach(q => c.lineTo(...q)); c.stroke();
    const k = (.5 - .5 * Math.cos(tm * .9)) * (n - 1), i = Math.min(n - 2, Math.floor(k)), a = pts[i], e = pts[i + 1], f = k - i;
    c.fillStyle = c.strokeStyle; c.beginPath(); c.arc(a[0] + (e[0] - a[0]) * f, a[1] + (e[1] - a[1]) * f, 2.6, 0, 7); c.fill();
  },
  settings(c, b, tm, col, p) {
    const { mix, rgb } = px2, light = document.body.classList.contains('light');
    // шестерёнки выглядывают из-за линзы и крутят друг друга: скорость обратна числу зубьев
    const gear = (x, y, R, z, turn, al) => {
      c.save(); c.translate(x, y); c.rotate(turn); c.beginPath();
      for (let i = 0; i < z; i++) { const a = i / z * 6.2832, u = 6.2832 / z; for (const [k, r] of [[-.3, R - 2.6], [-.17, R], [.17, R], [.3, R - 2.6]]) c.lineTo(Math.cos(a + k * u) * r, Math.sin(a + k * u) * r); }
      c.closePath(); c.moveTo(R * .36, 0); c.arc(0, 0, R * .36, 0, 6.2832, true);
      c.fillStyle = rgb(mix(col, light ? [60, 80, 115] : [255, 255, 255], .18), al); c.fill('evenodd'); c.restore();
    };
    const up = 1 - p * 2, w = tm * .5, A = [b.x + b.w * .3, b.y - 1 + up * 16], R1 = 15, R2 = 10, an = -.42, d = R1 + R2 - 2.4;
    gear(A[0], A[1], R1, 12, w, .85);
    // вторая в зацеплении: её зуб попадает во впадину первой
    gear(A[0] + Math.cos(an) * d, A[1] + Math.sin(an) * d, R2, 8, an + Math.PI + Math.PI / 8 - (w - an) * 1.5, .7);
    gear(b.x + b.w - 5 - up * 10, b.y + b.h * .8, 11, 9, -w * 1.2, .6);
  },
};
{
  const dock = $('#dock');
  DFX.c = document.createElement('canvas'); DFX.c.className = 'dock-fx'; DFX.c.setAttribute('aria-hidden', 'true'); dock.prepend(DFX.c);
  const wake = () => DFX.start();
  addEventListener('focus', wake); document.addEventListener('visibilitychange', wake);
  new ResizeObserver(wake).observe(dock);
  const mo = new MutationObserver(wake);   // вернулись из карточки, сменили тему, развернули панель
  for (const el of [dock, document.body, $('#detailOverlay'), $('#dashOverlay')]) mo.observe(el, { attributes: true, attributeFilter: ['class'] });
}

/* ================= Переключатель светлая / тёмная: «Затмение» =================
   t: 0 — солнце (светлая тема), 1 — месяц (тёмная). Тема меняется на вспышке (flash), волной от кнопки. */
const MSW = { w: 82, h: 36, t: null, to: 0, raf: 0, last: 0, ms: 1100, flash: .38, goal: null, drag: false };
function mswDraw() {
  const cv = $('#modeSw canvas'), { w, h, t } = MSW, { mix, rgb } = px2, K = Math.max(2, devicePixelRatio), TAU = Math.PI * 2;
  if (cv.width !== Math.round(w * K)) { cv.width = Math.round(w * K); cv.height = Math.round(h * K); }
  const c = cv.getContext('2d'), sm = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const u = 1 - t, L = sm(.56, .84, u), gp = h * .055, kw = w * .485, kh = h - gp * 2, kx = gp + (w - gp * 2 - kw) * sm(0, 1, t), cx = kx + kw / 2, cy = h / 2;
  const gold = [255, 206, 132], white = [255, 255, 255], ecl = sm(.2, .46, u) * (1 - sm(.6, .84, u)), box = (x, y, W, H, r) => { c.beginPath(); c.roundRect(x, y, W, H, r); };
  const ray = (a, r1, r2) => { c.beginPath(); c.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); c.stroke(); };
  let g; const lin = (x0, y0, x1, y1, ...st) => { g = c.createLinearGradient(x0, y0, x1, y1); st.forEach(([s, col]) => g.addColorStop(s, col)); return g; };
  c.setTransform(K, 0, 0, K, 0, 0); c.clearRect(0, 0, w, h); c.save(); c.lineCap = c.lineJoin = 'round';

  // дорожка и тень капли
  c.save(); box(0, 0, w, h, h / 2); c.clip();
  c.fillStyle = lin(0, 0, w * .5, h, [0, rgb(mix([16, 14, 14], [214, 208, 204], L), .62 + .2 * L)], [.55, rgb(mix([8, 8, 10], [240, 234, 228], L), .7 + .15 * L)], [1, rgb(mix([58, 50, 46], [224, 216, 210], L), .62 + .2 * L)]); c.fillRect(0, 0, w, h);
  if (L > 0 && L < 1) { g = c.createRadialGradient(cx, cy, 0, cx, cy, w * .8); g.addColorStop(0, rgb([255, 232, 196], .5 * Math.sin(L * Math.PI))); g.addColorStop(1, rgb([255, 232, 196], 0)); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  c.shadowColor = rgb([0, 0, 0], .5 - .28 * L); c.shadowBlur = h * .12 * K; c.shadowOffsetY = h * .03 * K; box(kx, gp, kw, kh, kh * .48); c.fillStyle = rgb(mix([24, 22, 22], [214, 206, 200], L), .9); c.fill(); c.restore();
  c.lineWidth = 1; c.strokeStyle = lin(0, 0, w, h, [0, rgb([255, 250, 244], .42 + .4 * L)], [.5, rgb([255, 250, 244], .16 + .3 * L)], [1, rgb([255, 244, 230], .72 + .2 * L)]); box(.5, .5, w - 1, h - 1, h / 2); c.stroke();
  if (L) { c.strokeStyle = rgb([92, 80, 72], .34 * L); box(1, 1, w - 2, h - 2, h / 2); c.stroke(); }

  // подсказка на свободной стороне: контур солнца или месяца
  c.strokeStyle = rgb(mix([226, 220, 214], [84, 74, 66], L)); c.lineWidth = 1.1;
  const sunA = .75 * sm(.82, 1, t), moonA = .85 * sm(.82, 1, u);
  if (sunA) { c.save(); c.translate(gp + kw / 2, cy); c.globalAlpha = sunA; c.beginPath(); c.arc(0, 0, 2.1, 0, TAU); c.stroke(); for (let i = 0; i < 8; i++) ray(i / 8 * TAU, 3.5, 4.6); c.restore(); }
  if (moonA) {
    const r = h * .142, b = r * .8, dx = r * .5, dy = -r * .46, q = Math.hypot(dx, dy), al = Math.atan2(dy, dx), A = Math.acos((r * r + q * q - b * b) / (2 * r * q)), B = Math.acos((b * b + q * q - r * r) / (2 * b * q));
    c.save(); c.translate(w - gp - kw / 2, cy); c.globalAlpha = moonA; c.beginPath(); c.arc(0, 0, r, al + A, al - A + TAU); c.arc(dx, dy, b, al + Math.PI + B, al + Math.PI - B, true); c.closePath(); c.stroke(); c.restore();
  }

  // стеклянная капля: тело, блики, кромка
  c.save(); box(kx, gp, kw, kh, kh * .48); c.clip();
  c.fillStyle = lin(kx, gp, kx + kw * .3, gp + kh, [0, rgb(mix([70, 66, 64], [226, 220, 216], L))], [.45, rgb(mix([20, 19, 20], [206, 198, 193], L))], [1, rgb(mix([34, 30, 28], [228, 216, 206], L))]); c.fillRect(kx, gp, kw, kh);
  const blob = (x, y, rx, ry, rot, a, col) => { c.save(); c.translate(kx + kw * x, gp + kh * y); c.rotate(rot); c.scale(1, ry / rx); g = c.createRadialGradient(0, 0, 0, 0, 0, kw * rx); g.addColorStop(0, rgb(col, a)); g.addColorStop(1, rgb(col, 0)); c.fillStyle = g; c.fillRect(-kw, -kw * 3, kw * 2, kw * 6); c.restore(); };
  blob(.3 + .2 * u, .1, .42, .12, -.12, .22 + .3 * L, white); blob(.82 - .6 * ecl, .86, .24, .12, -.5, .34 * t + .12 + .2 * L, mix(white, gold, .4)); blob(.96, .5, .12, .3, 0, .12 + .18 * L, white);
  if (ecl) blob(.5, .5, .42, .42, 0, .16 * ecl, gold);
  c.lineWidth = h * .045; c.strokeStyle = rgb(mix(white, [96, 82, 74], L), .13 + .12 * L); box(kx, gp, kw, kh, kh * .48); c.stroke(); c.restore();
  g = c.createConicGradient(Math.PI * .02, cx, cy); for (const [s, a, k] of [[0, .3], [.1, .95, 1], [.2, .7, 1], [.32, .16], [.5, .22], [.62, .85], [.72, .45], [.86, .12], [1, .3]]) g.addColorStop(s, rgb(k ? mix(white, gold, .55) : white, a));
  c.strokeStyle = g; c.lineWidth = 1.1; box(kx + .5, gp + .5, kw - 1, kh - 1, kh * .475); c.stroke();

  // светило
  const R = h * .207, cover = sm(.12, .44, u), rays = sm(.6, .84, u), shrink = sm(.64, 1, u), r = R * (1 - .42 * shrink), dark = mix([22, 19, 17], [46, 40, 35], L);
  c.translate(cx, cy);
  if (ecl) { g = c.createRadialGradient(0, 0, R * .8, 0, 0, R * 2.2); g.addColorStop(0, rgb(gold, .28 * ecl)); g.addColorStop(1, rgb(gold, 0)); c.fillStyle = g; c.beginPath(); c.arc(0, 0, R * 2.2, 0, TAU); c.fill(); }
  if (cover < 1) {   // месяц — диск без наехавшей на него тени
    c.save(); c.beginPath(); c.rect(-w, -h, w * 2, h * 2); c.arc(R * .5 * (1 - cover), -R * .46 * (1 - cover), R * (.84 + .16 * cover), 0, TAU); c.clip('evenodd');
    c.fillStyle = rgb(mix([252, 247, 241], [255, 232, 190], cover)); c.shadowColor = rgb(gold, .8 * cover); c.shadowBlur = h * .06 * K; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill(); c.restore();
  }
  if (cover > .5) {   // тень и золотое кольцо вокруг неё; к концу тень становится солнцем
    const a = sm(.5, 1, cover), ra = a * (1 - sm(.54, .72, u));
    c.fillStyle = lin(-r, -r, r, r, [0, rgb(mix(dark, [120, 108, 98], .28 * L), a)], [1, rgb(dark, a)]); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    if (ra > .01) { c.save(); c.strokeStyle = lin(-R, R, R, -R, [0, rgb([238, 170, 92], ra)], [1, rgb([255, 250, 238], ra)]); c.lineWidth = 1.4; c.shadowColor = rgb(gold, ra); c.shadowBlur = h * .05 * K; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); c.restore(); }
  }
  const bead = sm(.4, .5, u) * (1 - sm(.56, .66, u));   // яркая точка на кольце
  if (bead) { const x = R * Math.cos(-.6), y = R * Math.sin(-.6); g = c.createRadialGradient(x, y, 0, x, y, R * .75); g.addColorStop(0, rgb([255, 255, 250], bead)); g.addColorStop(.18, rgb([255, 244, 214], bead * .75)); g.addColorStop(1, rgb(gold, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, y, R * .75, 0, TAU); c.fill(); }
  if (rays) { c.strokeStyle = rgb(mix([255, 222, 160], dark, sm(.1, .7, L))); c.lineWidth = 1.5; const a0 = r + R * (.08 + .3 * shrink); for (let i = 0; i < 8; i++) ray(i / 8 * TAU, a0, a0 + R * .42 * rays); }
  c.restore();
}
/** Новая тема расходится кругом от переключателя. Без поддержки или при «уменьшить движение» — сразу. */
function themeWave(apply) {
  const root = document.documentElement;
  if (!document.startViewTransition || DFX.calm.matches || document.hidden) { apply(); return Promise.resolve(); }
  const b = $('#modeSw').getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theme-wave');
  const vt = document.startViewTransition(apply);
  vt.ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] }, { duration: 650, easing: 'cubic-bezier(.3,.1,.3,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  return vt.finished.catch(() => {}).then(() => root.classList.remove('theme-wave'));
}
let mswFlash = () => {};
function mswTo(v) {
  MSW.to = v;
  if (MSW.t == null || DFX.calm.matches || document.hidden) { cancelAnimationFrame(MSW.raf); MSW.raf = 0; MSW.t = v; mswDraw(); return mswFlash(); }
  if (MSW.raf) return;
  MSW.last = performance.now();
  const step = ms => {
    const d = MSW.to - MSW.t; MSW.t += Math.sign(d) * Math.min(Math.abs(d), Math.max(0, Math.min(50, ms - MSW.last)) / MSW.ms); MSW.last = ms;
    mswDraw(); MSW.raf = MSW.t === MSW.to ? 0 : requestAnimationFrame(step); mswFlash();
  };
  MSW.raf = requestAnimationFrame(step);
}
{
  const sw = $('#modeSw'), _sync = syncModeSw, _toggle = toggleMode, isDark = () => !document.body.classList.contains('light');
  sw.innerHTML = '<canvas aria-hidden="true"></canvas>';
  syncModeSw = () => { _sync(); if (MSW.goal == null && !MSW.drag) mswTo(isDark() ? 1 : 0); };
  /** Сначала затмение, сама тема — на вспышке. Повторный щелчок до вспышки возвращает всё назад. */
  const head = dark => { MSW.goal = dark === isDark() ? null : dark; mswTo(dark ? 1 : 0); };
  mswFlash = () => { if (MSW.goal != null && (MSW.goal ? MSW.t > MSW.flash : MSW.t < MSW.flash)) { MSW.goal = null; _toggle(); } };
  toggleMode = () => head(!(MSW.goal ?? isDark()));
  let x0 = null, t0 = 0, moved = false;
  sw.addEventListener('pointerdown', e => { if (e.button) return; x0 = e.clientX; t0 = MSW.t; moved = false; sw.setPointerCapture(e.pointerId); });
  sw.addEventListener('pointermove', e => {
    if (x0 == null) return; const d = e.clientX - x0;
    if (!moved && Math.abs(d) < 4) return;
    moved = MSW.drag = true; cancelAnimationFrame(MSW.raf); MSW.raf = 0; MSW.t = Math.max(0, Math.min(1, t0 + d / (MSW.w * .48))); mswDraw();
  });
  const end = e => {
    if (x0 == null) return; x0 = null; if (!moved) return;
    MSW.drag = false; head(e.type === 'pointerup' ? MSW.t > .5 : isDark());
  };
  sw.addEventListener('pointerup', end); sw.addEventListener('pointercancel', end);
  sw.addEventListener('click', e => { if (moved) { moved = false; e.stopImmediatePropagation(); } }, true);   // тянули, а не щёлкали
  addEventListener('resize', () => { if (MSW.t != null) mswDraw(); });   // другой монитор — другая плотность точек
}
