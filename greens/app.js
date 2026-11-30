'use strict';
const VERSION = '1.9.8';
const THISTLE = 844709839;

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view'), titleEl = $('#title'), backBtn = $('#back');
const store = {
  get(k, d) { try { const v = localStorage.getItem('pg_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pg_' + k, JSON.stringify(v)); } catch {} }
};
const S = {
  index: null, courses: {},
  arrows: store.get('arrows', true), nums: store.get('nums', true),
  orient: store.get('orient', 'play'), gpsOn: store.get('gps', true),
  pos: null, watchId: null, showOld: {},
};

// ---------- data ----------
async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.json(); }
async function loadIndex() { return S.index || (S.index = await getJSON('data/index.json')); }
async function loadCourse(id) {
  if (!S.courses[id]) { const c = await getJSON(`data/${id}.json`); c.greens.forEach(g => g.course = c); S.courses[id] = c; }
  return S.courses[id];
}
function decode(g) {
  if (g.zf) return g;
  const bin = atob(g.z), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const raw = new Int16Array(u8.buffer), n = g.nx * g.ny;
  const z = new Float32Array(n);
  for (let i = 0; i < n; i++) z[i] = raw[i] === -32768 ? NaN : raw[i] / 1000;
  const sx = new Float32Array(n).fill(NaN), sy = new Float32Array(n).fill(NaN), r2 = 2 * g.res;
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
    const k = j * g.nx + i;
    if (isNaN(z[k])) continue;
    const l = i > 0 ? z[k - 1] : NaN, r = i < g.nx - 1 ? z[k + 1] : NaN;
    const d = j > 0 ? z[k - g.nx] : NaN, u = j < g.ny - 1 ? z[k + g.nx] : NaN;
    sx[k] = !isNaN(l) && !isNaN(r) ? (r - l) / r2 : !isNaN(r) ? (r - z[k]) / g.res : !isNaN(l) ? (z[k] - l) / g.res : 0;
    sy[k] = !isNaN(d) && !isNaN(u) ? (u - d) / r2 : !isNaN(u) ? (u - z[k]) / g.res : !isNaN(d) ? (z[k] - d) / g.res : 0;
  }
  g.zf = z; g.sx = sx; g.sy = sy;
  // inside-outline mask
  const mask = new Uint8Array(n);
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++)
    mask[j * g.nx + i] = inPoly(g.x0 + i * g.res, g.y0 + j * g.res, g.ring) ? 1 : 0;
  g.mask = mask;
  let sum = 0, cnt = 0;
  for (let k = 0; k < n; k++) if (mask[k] && !isNaN(sx[k])) { sum += Math.hypot(sx[k], sy[k]); cnt++; }
  g.avg = cnt ? sum / cnt * 100 : 0;
  return g;
}
function inPoly(x, y, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function sample(g, arr, x, y) { // bilinear
  const fi = (x - g.x0) / g.res, fj = (y - g.y0) / g.res;
  const i = Math.floor(fi), j = Math.floor(fj);
  if (i < 0 || j < 0 || i >= g.nx - 1 || j >= g.ny - 1) return NaN;
  const a = fi - i, b = fj - j, k = j * g.nx + i;
  return arr[k] * (1 - a) * (1 - b) + arr[k + 1] * a * (1 - b) + arr[k + g.nx] * (1 - a) * b + arr[k + g.nx + 1] * a * b;
}
function local(g, lat, lon) { return [(lon - g.lon0) * g.kx, (lat - g.lat0) * g.ky]; }
function center(g) {
  let x = 0, y = 0; g.ring.forEach(p => { x += p[0]; y += p[1]; });
  return [x / g.ring.length, y / g.ring.length];
}

// ---------- colors ----------
const STOPS = [[0, [47, 111, 214]], [1, [56, 178, 172]], [2, [124, 194, 66]], [3, [242, 210, 48]], [4, [240, 138, 36]], [5, [224, 64, 46]], [7, [142, 27, 90]]];
function color(p) {
  if (p <= 0) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) if (p <= STOPS[i][0]) {
    const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], t = (p - a) / (b - a);
    return ca.map((v, k) => v + (cb[k] - v) * t);
  }
  return STOPS[STOPS.length - 1][1];
}
const CSSV = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const hex2rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); };
const legendCSS = 'linear-gradient(90deg,' + STOPS.map(([p, c]) => `rgb(${c}) ${(p / 7 * 100).toFixed(0)}%`).join(',') + ')';

// ---------- GPS ----------
const gpsListeners = new Set();
function startGPS() {
  if (S.watchId !== null || !('geolocation' in navigator)) return;
  S.watchId = navigator.geolocation.watchPosition(p => {
    S.pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
    gpsListeners.forEach(f => f());
  }, e => { S.posErr = e.message; gpsListeners.forEach(f => f()); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}
function stopGPS() { if (S.watchId !== null) navigator.geolocation.clearWatch(S.watchId); S.watchId = null; S.pos = null; }
function getOnce() {
  return new Promise((res, rej) => navigator.geolocation.getCurrentPosition(
    p => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), rej,
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 }));
}

// ---------- routing ----------
let cleanup = null;
function go(hash) { location.hash = hash; }
window.addEventListener('hashchange', route);
async function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  document.body.classList.remove('green');
  $('#barRight').innerHTML = '';
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  try {
    if (parts[0] === 'c') await courseView(parts[1]);
    else if (parts[0] === 'g') await greenView(parts[1], +parts[2]);
    else await homeView();
  } catch (e) {
    view.innerHTML = `<div class="warn">Couldn't load that. ${e.message}</div>`;
  }
}
backBtn.onclick = () => {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'g') go(`#/c/${parts[1]}`);
  else if (parts[0] === 'c') go('#/');
  else location.replace('../index.html');
};

// ---------- home ----------
async function homeView() {
  const idx = await loadIndex();
  titleEl.textContent = 'Green Reads'; backBtn.hidden = false;
  const cards = idx.courses.filter(c => c.id !== 'practice').map(c => c.count ? `
    <button class="card" data-c="${c.id}"><div class="grow"><div class="t">${c.name}${c.outdated ? '<span class="badge">old data</span>' : ''}</div>
    <div class="s">${c.holes} of ${c.id === 'cradle' ? 9 : 18} holes mapped${c.count > c.holes ? ` · ${c.count - c.holes} other green${c.count - c.holes > 1 ? 's' : ''}` : ''}</div></div><div class="chev">›</div></button>`
    : `<div class="card disabled"><div class="grow"><div class="t">${c.name}</div><div class="s">Greens aren't in OpenStreetMap yet</div></div></div>`).join('');
  view.innerHTML = `
    <button class="near" id="near">📍 Open the green I'm nearest to</button>
    <div class="list">${cards}
      <button class="card" data-t="1"><div class="grow"><div class="t">Thistle Dhu<span class="badge">old data</span></div><div class="s">Putting course</div></div><div class="chev">›</div></button>
      <button class="card" data-c="practice"><div class="grow"><div class="t">Practice greens</div><div class="s">Putting & chipping greens</div></div><div class="chev">›</div></button>
    </div>
    <p class="note">Pinehurst Resort. Slopes come from North Carolina's 2015 LiDAR survey. Greens rebuilt or built since then are marked <span class="badge" style="margin:0">old data</span>. Works offline once it's loaded. Green outlines © OpenStreetMap contributors.</p>
    <div class="ver">Version ${VERSION}</div>`;
  view.querySelectorAll('[data-c]').forEach(b => b.onclick = () => go(`#/c/${b.dataset.c}`));
  $('[data-t]', view).onclick = async () => {
    const c = await loadCourse('practice'); go(`#/g/practice/${c.greens.findIndex(g => g.osm === THISTLE)}`);
  };
  $('#near').onclick = nearest;
}
async function nearest() {
  const b = $('#near'); b.textContent = 'Finding you…';
  try {
    const p = await getOnce(); const idx = await loadIndex();
    let best = null;
    for (const c of idx.courses) {
      if (!c.count) continue;
      const cd = await loadCourse(c.id);
      cd.greens.forEach((g, i) => {
        const [x, y] = local(g, p.lat, p.lon), [cx, cy] = center(g), d = Math.hypot(x - cx, y - cy);
        if (!best || d < best.d) best = { d, c: c.id, i };
      });
    }
    if (best.d > 2000) { b.textContent = `Nearest green is ${(best.d / 1609).toFixed(1)} mi away`; setTimeout(() => go(`#/g/${best.c}/${best.i}`), 900); }
    else go(`#/g/${best.c}/${best.i}`);
  } catch (e) { b.textContent = 'Location unavailable — check Location permission'; }
}

// ---------- course ----------
async function courseView(id) {
  const c = await loadCourse(id), idx = await loadIndex(), meta = idx.courses.find(x => x.id === id);
  titleEl.textContent = c.name; backBtn.hidden = false;
  const n = id === 'cradle' ? 9 : 18, byHole = {};
  c.greens.forEach((g, i) => { if (g.hole) byHole[g.hole] = i; });
  const others = c.greens.map((g, i) => [g, i]).filter(([g]) => !g.hole);
  let html = meta && meta.outdated ? `<div class="warn">${meta.outdated}, after the 2015 LiDAR survey. Slopes for this course show the ground before it was built, so don't trust them.</div>` : '';
  if (id !== 'practice') {
    html += `<div class="holes">${Array.from({ length: n }, (_, k) => k + 1).map(h => byHole[h] !== undefined
      ? `<button class="hole" data-i="${byHole[h]}">${h}</button>` : `<button class="hole off" disabled>${h}</button>`).join('')}</div>`;
    const miss = n - Object.keys(byHole).length;
    if (miss) html += `<p class="note">Dashed holes aren't numbered in OpenStreetMap${others.length ? ' — some may be among the other greens below' : ''}.</p>`;
  }
  if (others.length) html += `${id !== 'practice' ? '<h3>Other greens</h3>' : ''}<div class="list">${others.map(([g, i]) =>
    `<button class="card" data-i="${i}"><div class="grow"><div class="t">${g.label}${g.outdated && id === 'practice' ? '<span class="badge">old data</span>' : ''}</div></div><div class="chev">›</div></button>`).join('')}</div>`;
  view.innerHTML = html;
  view.querySelectorAll('[data-i]').forEach(b => b.onclick = () => go(`#/g/${id}/${b.dataset.i}`));
}

// ---------- green ----------
async function greenView(cid, gi) {
  const c = await loadCourse(cid), g = decode(c.greens[gi]);
  if (!g) return go(`#/c/${cid}`);
  titleEl.textContent = `${cid === 'practice' ? '' : c.name + ' · '}${g.label}`; backBtn.hidden = false;
  document.body.classList.add('green');
  document.documentElement.style.setProperty('--top', $('#bar').getBoundingClientRect().height + 'px');
  view.innerHTML = `<div id="gwrap">
      <div style="position:relative;flex:1;display:flex">
        <canvas id="cv"></canvas>
        <div id="hud"><div id="gbanner" hidden></div><div id="readout"></div></div>
      </div>
      <div id="legend"><span>0%</span><div class="bar" style="background:${legendCSS}"></div><span>7%+</span></div>
      <div id="tools">
        <button class="nav" id="prev" aria-label="Previous green">‹</button>
        <button class="tg" id="tArr">Arrows</button>
        <button class="tg" id="tNum">%</button>
        <button class="tg" id="tOri"></button>
        <button class="tg" id="tGps">GPS</button>
        <button class="nav" id="next" aria-label="Next green">›</button>
      </div></div>`;
  const cv = $('#cv'), ctx = cv.getContext('2d'), readout = $('#readout'), banner = $('#gbanner');
  const showOld = () => !g.outdated || S.showOld[g.id];

  // slope image
  const img = document.createElement('canvas'); img.width = g.nx; img.height = g.ny;
  const BG = CSSV('--canvas') || '#16241c', INK = CSSV('--ink') || '#fff', ACC = CSSV('--accent') || '#4ade80';
  { const ix = img.getContext('2d'), id = ix.createImageData(g.nx, g.ny), bg = hex2rgb(BG);
    for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
      const k = j * g.nx + i, o = ((g.ny - 1 - j) * g.nx + i) * 4;
      if (isNaN(g.sx[k])) { id.data[o + 3] = 0; continue; }
      let col = color(Math.hypot(g.sx[k], g.sy[k]) * 100);
      if (!g.mask[k]) col = col.map((v, q) => v * 0.35 + bg[q] * 0.65);
      id.data[o] = col[0]; id.data[o + 1] = col[1]; id.data[o + 2] = col[2]; id.data[o + 3] = 255;
    }
    ix.putImageData(id, 0, 0); }

  // view transform
  const V = { s: 1, rot: 0, cx: 0, cy: 0, px: 0, py: 0 };
  let W = 0, H = 0, dpr = 1, tap = null;
  function fit() {
    const r = cv.getBoundingClientRect(); dpr = window.devicePixelRatio || 1;
    W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr;
    V.rot = S.orient === 'play' && g.bearing != null ? -g.bearing * Math.PI / 180 : 0;
    const [cx, cy] = center(g); V.cx = cx; V.cy = cy; V.px = V.py = 0;
    let mx = 0, my = 0; const cs = Math.cos(V.rot), sn = Math.sin(V.rot);
    g.ring.forEach(([x, y]) => { const u = x - cx, v = -(y - cy); mx = Math.max(mx, Math.abs(u * cs - v * sn)); my = Math.max(my, Math.abs(u * sn + v * cs)); });
    mx += 5; my += 5;
    V.s = Math.min(W / (2 * mx), (H - 60) / (2 * my));
  }
  function w2s(x, y) {
    const u = (x - V.cx) * V.s, v = -(y - V.cy) * V.s, c = Math.cos(V.rot), s = Math.sin(V.rot);
    return [u * c - v * s + W / 2 + V.px, u * s + v * c + H / 2 + V.py];
  }
  function s2w(X, Y) {
    const a = X - W / 2 - V.px, b = Y - H / 2 - V.py, c = Math.cos(V.rot), s = Math.sin(V.rot);
    const u = a * c + b * s, v = -a * s + b * c;
    return [u / V.s + V.cx, -v / V.s + V.cy];
  }
  function dirToScreen(dx, dy) { const u = dx, v = -dy, c = Math.cos(V.rot), s = Math.sin(V.rot); return [u * c - v * s, u * s + v * c]; }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
    const ok = showOld();
    // terrain image
    if (ok) {
      ctx.save();
      ctx.translate(W / 2 + V.px, H / 2 + V.py); ctx.rotate(V.rot); ctx.scale(V.s, -V.s); ctx.translate(-V.cx, -V.cy);
      ctx.translate(g.x0 - g.res / 2, g.y0 + (g.ny - 0.5) * g.res); ctx.scale(g.res, -g.res);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0); ctx.restore();
    }
    // outline
    ctx.beginPath(); g.ring.forEach(([x, y], i) => { const [X, Y] = w2s(x, y); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    ctx.closePath(); ctx.setLineDash([7, 5]); ctx.lineWidth = 2; ctx.strokeStyle = ok ? '#ffffffd0' : ACC; ctx.stroke(); ctx.setLineDash([]);
    if (!ok) { ctx.globalAlpha = 0.15; ctx.fillStyle = ACC; ctx.fill(); ctx.globalAlpha = 1; }
    // arrows + numbers
    if (ok && (S.arrows || S.nums)) {
      const step = 46;
      ctx.font = '600 11px -apple-system,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let Y = step / 2; Y < H; Y += step) for (let X = step / 2; X < W; X += step) {
        const [x, y] = s2w(X, Y), sx = sample(g, g.sx, x, y), sy = sample(g, g.sy, x, y);
        if (isNaN(sx) || isNaN(sy)) continue;
        const inside = inPoly(x, y, g.ring), p = Math.hypot(sx, sy) * 100;
        ctx.globalAlpha = inside ? 1 : 0.4;
        if (S.arrows && p > 0.3) {
          let [dx, dy] = dirToScreen(-sx, -sy); const m = Math.hypot(dx, dy); dx /= m; dy /= m;
          const L = Math.min(30, 8 + p * 4), x1 = X - dx * L / 2, y1 = Y - dy * L / 2, x2 = X + dx * L / 2, y2 = Y + dy * L / 2;
          const ac = inside ? '#111' : INK; ctx.strokeStyle = ac; ctx.fillStyle = ac; ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - dx * 7 - dy * 4, y2 - dy * 7 + dx * 4); ctx.lineTo(x2 - dx * 7 + dy * 4, y2 - dy * 7 - dx * 4); ctx.closePath(); ctx.fill();
        }
        if (S.nums && inside) {
          const t = p < 10 ? p.toFixed(1) : Math.round(p) + '', ty = S.arrows ? Y + 13 : Y;
          ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.strokeText(t, X, ty); ctx.fillStyle = '#111'; ctx.fillText(t, X, ty);
        }
      }
      ctx.globalAlpha = 1;
    }
    // scale bar (10 ft)
    { const px = 3.048 * V.s; ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(12, H - 14); ctx.lineTo(12 + px, H - 14); ctx.moveTo(12, H - 18); ctx.lineTo(12, H - 10); ctx.moveTo(12 + px, H - 18); ctx.lineTo(12 + px, H - 10); ctx.stroke();
      ctx.fillStyle = INK; ctx.font = '11px system-ui'; ctx.textAlign = 'left'; ctx.fillText('10 ft', 16 + px, H - 14); }
    // north arrow
    { const [dx, dy] = dirToScreen(0, 1), X = W - 22, Y = H - 26; ctx.save(); ctx.translate(X, Y);
      ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(dx * 11, dy * 11); ctx.lineTo(-dy * 5 - dx * 6, dx * 5 - dy * 6); ctx.lineTo(dy * 5 - dx * 6, -dx * 5 - dy * 6); ctx.closePath(); ctx.fill();
      ctx.font = '600 10px system-ui'; ctx.textAlign = 'center'; ctx.fillText('N', dx * 20, dy * 20 + 3); ctx.restore(); }
    // tap marker
    const me = S.gpsOn && S.pos ? local(g, S.pos.lat, S.pos.lon) : null;
    if (tap) {
      const [X, Y] = w2s(tap[0], tap[1]);
      if (me) { const [mx, my] = w2s(me[0], me[1]); ctx.strokeStyle = '#1a73e8'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(X, Y); ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 6, 0, 7); ctx.fill(); ctx.stroke();
    }
    // GPS dot
    if (me) {
      const [X, Y] = w2s(me[0], me[1]);
      ctx.fillStyle = '#1a73e826'; ctx.beginPath(); ctx.arc(X, Y, Math.max(8, S.pos.acc * V.s), 0, 7); ctx.fill();
      ctx.fillStyle = '#1a73e8'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(X, Y, 8, 0, 7); ctx.fill(); ctx.stroke();
    }
    updateReadout(me);
  }

  function ftin(m) { const inch = Math.abs(m) / 0.0254; return inch < 12 ? `${inch.toFixed(inch < 3 ? 1 : 0)} in` : `${Math.floor(inch / 12)} ft ${Math.round(inch % 12)} in`; }
  function updateReadout(me) {
    const ok = showOld();
    let html = '';
    if (tap && ok) {
      const sx = sample(g, g.sx, ...tap), sy = sample(g, g.sy, ...tap);
      if (!isNaN(sx)) {
        const p = Math.hypot(sx, sy) * 100;
        html = `<b>${p.toFixed(1)}%</b> slope here`;
        if (me) {
          const z1 = sample(g, g.zf, ...me), z2 = sample(g, g.zf, ...tap), d = Math.hypot(tap[0] - me[0], tap[1] - me[1]);
          if (!isNaN(z1) && !isNaN(z2)) html += `<br>From you: ${Math.round(d * 3.281)} ft, ${Math.abs(z2 - z1) < 0.01 ? 'level' : `${z2 > z1 ? 'uphill' : 'downhill'} ${ftin(z2 - z1)}`}`;
          else html += `<br>${Math.round(d * 1.094)} yd from you`;
        }
      }
    } else if (me) {
      const [cx, cy] = center(g), d = Math.hypot(me[0] - cx, me[1] - cy);
      if (d > 25) html = `You're ${Math.round(d * 1.094)} yd from the middle of this green`;
      else html = ok ? `Avg ${g.avg.toFixed(1)}% · tap a spot for slope & break height` : '';
    } else if (ok) html = `Avg slope ${g.avg.toFixed(1)}% · tap a spot for details`;
    if (S.gpsOn && S.posErr && !S.pos) html += `${html ? '<br>' : ''}<span style="color:var(--warn)">GPS: ${S.posErr}</span>`;
    readout.innerHTML = html;
  }
  function setBanner() {
    if (!g.outdated) { banner.hidden = true; return; }
    banner.hidden = false;
    banner.innerHTML = S.showOld[g.id]
      ? `${g.outdated}, after the 2015 survey — these slopes are the old ground, not this green. <button id="bOld">Hide</button>`
      : `${g.outdated}, after the 2015 LiDAR survey, so there's no reliable slope data. <button id="bOld">Show old data anyway</button>`;
    $('#bOld').onclick = () => { S.showOld[g.id] = !S.showOld[g.id]; setBanner(); draw(); };
  }

  // toggles
  const tA = $('#tArr'), tN = $('#tNum'), tO = $('#tOri'), tG = $('#tGps');
  function syncTools() {
    tA.classList.toggle('on', S.arrows); tN.classList.toggle('on', S.nums); tG.classList.toggle('on', S.gpsOn);
    tO.textContent = S.orient === 'play' ? 'Play ↑' : 'North ↑'; tO.classList.add('on');
    if (g.bearing == null) { tO.textContent = 'North ↑'; tO.disabled = true; tO.classList.remove('on'); }
  }
  tA.onclick = () => { S.arrows = !S.arrows; store.set('arrows', S.arrows); syncTools(); draw(); };
  tN.onclick = () => { S.nums = !S.nums; store.set('nums', S.nums); syncTools(); draw(); };
  tO.onclick = () => { S.orient = S.orient === 'play' ? 'north' : 'play'; store.set('orient', S.orient); syncTools(); fit(); draw(); };
  tG.onclick = () => { S.gpsOn = !S.gpsOn; store.set('gps', S.gpsOn); if (S.gpsOn) startGPS(); else stopGPS(); syncTools(); draw(); };
  const n = c.greens.length;
  $('#prev').onclick = () => go(`#/g/${cid}/${(gi - 1 + n) % n}`);
  $('#next').onclick = () => go(`#/g/${cid}/${(gi + 1) % n}`);

  // gestures: drag to pan, pinch to zoom, tap for readout, double-tap to reset
  const pts = new Map(); let start = null, lastTap = 0, moved = false;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]);
    moved = false; start = { V: { ...V }, pts: new Map([...pts].map(([k, v]) => [k, [...v]])) };
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.offsetX, e.offsetY]);
    const a = [...start.pts.values()], b = [...pts.values()];
    if (b.length === 1 && a.length === 1) {
      const dx = b[0][0] - a[0][0], dy = b[0][1] - a[0][1];
      if (Math.hypot(dx, dy) > 6) moved = true;
      if (moved) { V.px = start.V.px + dx; V.py = start.V.py + dy; draw(); }
    } else if (b.length >= 2 && a.length >= 2) {
      moved = true;
      const d0 = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]), d1 = Math.hypot(b[0][0] - b[1][0], b[0][1] - b[1][1]);
      const m0 = [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2], m1 = [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2];
      const k = Math.max(0.3, Math.min(12, d1 / d0)), s0 = start.V.s;
      V.s = Math.max(2, Math.min(200, s0 * k)); const kk = V.s / s0;
      V.px = m1[0] - W / 2 - (m0[0] - W / 2 - start.V.px) * kk; V.py = m1[1] - H / 2 - (m0[1] - H / 2 - start.V.py) * kk;
      draw();
    }
  });
  const up = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (!moved && pts.size === 0) {
      const now = Date.now();
      if (now - lastTap < 300) { tap = null; fit(); draw(); lastTap = 0; return; }
      lastTap = now; tap = s2w(e.offsetX, e.offsetY); draw();
    }
    start = { V: { ...V }, pts: new Map([...pts].map(([k, v]) => [k, [...v]])) };
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  const onResize = () => { fit(); draw(); };
  window.addEventListener('resize', onResize);
  const onGps = () => draw();
  gpsListeners.add(onGps);
  if (S.gpsOn) startGPS();
  cleanup = () => { window.removeEventListener('resize', onResize); gpsListeners.delete(onGps); };
  syncTools(); setBanner(); fit(); draw();
}

// ---------- boot ----------
// Offline: the service worker keeps every course's data on the phone. Rat Lab's "Update app"
// clears caches, so on each online visit ask the worker to re-fill anything missing.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(r => r.active && r.active.postMessage('precache')).catch(() => {});
}
route();
