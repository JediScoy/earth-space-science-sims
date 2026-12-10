(function(){
'use strict';
// ---- Model constants (simplified qualitative model) ----
// x = Arctic salinity score. 1 = today (35 psu). Salinity in psu = PSU_BASE + PSU_SPAN * x.
// Arctic density = THERMAL + SALT_W * x. Freshwater is measured in Lake Michigans (LM).
var THERMAL = 0.6;          // density from cold temperature (fixed)
var SALT_W = 0.4;           // density from saltiness
var DEEP = 0.75;            // density of deep water below. Arctic water sinks only if denser than this.
var MIX = 0.005;            // background mixing that pulls Arctic salinity back toward 1, per step
var IMPORT = 0.05;          // extra salt delivered by the current itself, per step (the feedback)
var PSU_BASE = 30, PSU_SPAN = 5;   // 1 = 35 psu. Sinking stops near 32 psu.
var LM_K = 0.2;             // salinity score lost per Lake Michigan of freshwater (about 1 psu)
var MELT_K = 0.003;         // salinity score lost per 10-year step for each 1x of today's Greenland melt rate
var TODAY_GT = 250;         // Gt of ice per year: Greenland today (about 2002-2023 average)
var MELT_MAX = 4;           // slider maximum, in x today's rate
// Presets: x = multiple of today's rate (Gt/yr / 250). 'measured' = satellite era; 'estimated' = reconstruction.
var PRESETS = {
  1800: {x: 0,   gt: 'about 0',  kind: 'estimated', note: 'No direct measurements. Reconstructions suggest the ice sheet was close to balance or slightly gaining.'},
  1900: {x: 0.3, gt: 'about 75', kind: 'estimated', note: 'Reconstruction average for 1900 to 1983 (75 Gt per year, give or take 29).'},
  2000: {x: 0.3, gt: 'about 75', kind: 'estimated', note: 'Reconstruction average for 1983 to 2003 (74 Gt per year, give or take 40). The big increase came after 2000.'},
  today: {x: 1,  gt: 'about 250', kind: 'measured', note: 'Satellite measurements: 242 Gt per year in the 2010s, 266 Gt per year for 2002 to 2023. Single years vary a lot.'}
};
var X_MAX = 1.25, X_MIN = -3;   // X_MIN lets heavy melt keep freshening the Arctic (down to about 15 psu)
var YEARS_PER_STEP = 10;
var MAX_ROWS = 600;
var view = 100;             // rows shown (100 rows = 1,000 years) or 0 = all
var SPEEDS = {slow: 900, normal: 350};

var state, timer = null, running = true, speed = 'slow', pendingFlood = 0, burstUntil = 0, armed = true, autoPaused = false;

function density(x){ return THERMAL + SALT_W * x; }
function psu(x){ return PSU_BASE + PSU_SPAN * x; }
var SINK_PSU = psu((DEEP - THERMAL) / SALT_W);
function strength(x){ return Math.max(0, (density(x) - DEEP) / (1 - DEEP)); }
function clamp(v, lo, hi){ return Math.min(hi, Math.max(lo, v)); }

function init(){
  // start already settled at the chosen melt rate, so the run begins from a steady state
  var m0 = +document.getElementById('melt').value, x0 = 1;
  for (var k = 0; k < 400; k++) x0 = clamp(x0 + (MIX + IMPORT * strength(x0)) * (1 - x0) - MELT_K * m0, X_MIN, X_MAX);
  state = {i: 0, x: x0, rows: []};
  record();
}
function record(flood){
  var melt = +document.getElementById('melt').value;
  var q = strength(state.x);
  state.rows.push({i: state.i, year: state.i * YEARS_PER_STEP, melt: melt, meltPct: melt / MELT_MAX * 100, flood: flood || 0, psu: psu(state.x), q: q * 100, heat: q * 100});
  if (state.rows.length > MAX_ROWS) state.rows.shift();
}
function step(){
  var melt = +document.getElementById('melt').value, flood = pendingFlood;
  pendingFlood = 0;
  var q = strength(state.x);
  var dx = (MIX + IMPORT * q) * (1 - state.x) - MELT_K * melt - LM_K * flood;
  state.x = clamp(state.x + dx, X_MIN, X_MAX);
  state.i++;
  record(flood);
  var stopped = strength(state.x) * 100 < 1;
  if (!stopped) armed = true;
  else if (running && armed && document.getElementById('autostop').checked){
    running = false; autoPaused = true; armed = false;
    document.getElementById('pause').textContent = 'Resume'; schedule();
  }
  render();
}

// ---- Formatting ----
function f0(x){ return Math.round(x).toString(); }
function f1(x){ return x.toFixed(1); }
function winter(q){ return q > 85 ? 'Normal' : q > 50 ? 'Cooler' : q > 15 ? 'Much colder' : 'Severe cold'; }
function visible(){ return view ? state.rows.slice(-view) : state.rows; }
function span(rows){ return Math.max(view || 100, rows.length); }
function viewName(rows){
  if (!rows.length) return 'no data';
  return view ? 'last ' + rows.length * YEARS_PER_STEP + ' model years' : 'all ' + (rows[rows.length - 1].year - rows[0].year) + ' model years';
}
function cap(s){ return s.replace(/^./, function(m){ return m.toUpperCase(); }); }

// ---- Status, stats ----
function settled(){
  var r = state.rows;
  if (r.length < 6) return false;
  var a = r[r.length - 1].q, b = r[r.length - 6].q;
  return Math.abs(a - b) < 0.3;
}
function render(full){
  var rows = state.rows, last = rows[rows.length - 1];
  document.getElementById('clock').textContent = 'Year ' + last.year;
  document.getElementById('dens').textContent = f1(last.psu) + ' psu' + (last.psu > SINK_PSU ? ' (sinks)' : ' (does not sink)');
  document.getElementById('cur').textContent = f0(last.q) + '%';
  document.getElementById('heat').textContent = f0(last.heat) + '%';
  document.getElementById('winter').textContent = winter(last.heat);
  var st = document.getElementById('status'), msg = '', warn = false;
  if (last.q < 1) { msg = autoPaused ? 'The current has stopped, so the simulation paused. Record your data. Press Resume to watch it recover.' : 'The current has stopped. Arctic water is no longer dense enough to sink.'; warn = true; }
  else if (settled() && running) msg = 'The numbers have settled. Record them now.';
  st.textContent = msg; st.className = 'status' + (warn ? ' warn' : '');
  drawChart(document.getElementById('chart'), false);
  drawDens(document.getElementById('densChart'), false);
  document.getElementById('chartTitle').textContent = 'Strength of Current and meltwater, ' + viewName(visible());
  document.getElementById('densTitle').textContent = 'Arctic salinity and the sinking line, ' + viewName(visible());
  if (full || !rows.length) renderTable(); else appendTableRow();
}
function rowEl(r){
  var tr = document.createElement('tr');
  [r.year, r.melt, r.flood || '', f1(r.psu), f0(r.q), f0(r.heat)].forEach(function(v){
    var td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
  });
  return tr;
}
function renderTable(){
  var tb = document.querySelector('#table tbody'), rows = visible();
  tb.innerHTML = '';
  var frag = document.createDocumentFragment();
  rows.forEach(function(r){ frag.appendChild(rowEl(r)); });
  tb.appendChild(frag);
  document.querySelector('.table-wrap').scrollTop = 1e9;
}
function appendTableRow(){
  var tb = document.querySelector('#table tbody'), wrap = document.querySelector('.table-wrap');
  var stick = wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 40;
  tb.appendChild(rowEl(state.rows[state.rows.length - 1]));
  var n = visible().length;
  while (tb.children.length > n) tb.removeChild(tb.firstChild);
  if (stick) wrap.scrollTop = 1e9;
}

// ---- Line charts (canvas; also used for PNG export) ----
function tickStep(n){
  var steps = [1, 2, 5, 10, 25, 50, 100, 200], i = 0;
  while (i < steps.length - 1 && n / steps[i] > 8) i++;
  return steps[i];
}
function lineChart(canvas, forExport, o){
  var dpr = forExport ? 2 : (window.devicePixelRatio || 1), W, H;
  if (forExport){ W = 1000; H = o.exportH || 460; } else { W = canvas.clientWidth; H = canvas.clientHeight; }
  canvas.width = W * dpr; canvas.height = H * dpr;
  var c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  var bg = forExport ? '#ffffff' : '#131a2e', fg = forExport ? '#111' : '#e8ecf8', grid = forExport ? '#ddd' : '#25304f';
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  var top = forExport ? 68 : 30, left = 52, right = 14, bottom = 50;
  var pw = W - left - right, ph = H - top - bottom, rows = visible(), n = span(rows), i;
  c.textBaseline = 'alphabetic';
  if (forExport){
    c.fillStyle = fg; c.textAlign = 'left'; c.font = 'bold 18px system-ui,sans-serif'; c.fillText(o.title, 14, 28);
    c.font = '13px system-ui,sans-serif'; c.fillText(cap(viewName(rows)) + ' (simulated)', 14, 46);
  }
  c.font = '12px system-ui,sans-serif'; c.textAlign = 'right';
  for (i = 0; i <= 4; i++){
    var v = o.min + (o.max - o.min) * i / 4, y = top + ph - ph * i / 4;
    c.strokeStyle = grid; c.setLineDash([]); c.beginPath(); c.moveTo(left, y); c.lineTo(W - right, y); c.stroke();
    c.fillStyle = fg; c.fillText(Math.round(v), left - 6, y + 4);
  }
  c.save(); c.translate(14, top + ph / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillText(o.ylabel, 0, 0); c.restore();
  function px(k){ return left + (n > 1 ? k * pw / (n - 1) : 0); }
  function py(val){ return top + ph - (clamp(val, o.min, o.max) - o.min) / (o.max - o.min) * ph; }
  if (o.hline){
    var hy = py(o.hline.v);
    c.strokeStyle = forExport ? '#7a3' : '#7be0a6'; c.lineWidth = 2; c.setLineDash([8, 5]);
    c.beginPath(); c.moveTo(left, hy); c.lineTo(W - right, hy); c.stroke(); c.setLineDash([]);
    c.fillStyle = forExport ? '#375' : '#7be0a6'; c.textAlign = 'left'; c.fillText(o.hline.label, left + 8, hy - 6);
  }
  if (o.floods){
    rows.forEach(function(r, k){
      if (!r.flood) return;
      var fx = px(k); c.strokeStyle = forExport ? '#c27400' : '#ffb347'; c.lineWidth = 2; c.setLineDash([3, 4]);
      c.beginPath(); c.moveTo(fx, top); c.lineTo(fx, top + ph); c.stroke(); c.setLineDash([]);
      c.fillStyle = forExport ? '#c27400' : '#ffb347'; c.textAlign = 'left'; c.font = '11px system-ui,sans-serif'; c.fillText('Flood: ' + r.flood + ' LM', fx + 4, top + 14);
    });
  }
  o.series.forEach(function(s){
    var col = forExport ? s.exportColor : s.color;
    c.strokeStyle = col; c.lineWidth = 2.5; c.setLineDash(s.dash || []); c.beginPath();
    rows.forEach(function(r, k){ var x = px(k), y = py(r[s.key]); if (k) c.lineTo(x, y); else c.moveTo(x, y); });
    c.stroke(); c.setLineDash([]);
  });
  // x axis
  var ts = tickStep(n - 1);
  c.fillStyle = fg; c.textAlign = 'center'; c.font = '11px system-ui,sans-serif';
  rows.forEach(function(r, k){ if (r.i % ts === 0) c.fillText(r.year, px(k), top + ph + 16); });
  c.font = '12px system-ui,sans-serif'; c.fillText('Model years', left + pw / 2, H - 8);
  // legend
  var lx = W - right - 12 - o.series.length * 170, ly = forExport ? 12 : 6;
  o.series.forEach(function(s, k){
    var x = lx + k * 170, col = forExport ? s.exportColor : s.color;
    c.strokeStyle = col; c.lineWidth = 3; c.setLineDash(s.dash || []); c.beginPath(); c.moveTo(x, ly + 6); c.lineTo(x + 22, ly + 6); c.stroke(); c.setLineDash([]);
    c.fillStyle = fg; c.textAlign = 'left'; c.fillText(s.label, x + 28, ly + 10);
  });
}
function drawChart(canvas, forExport){
  lineChart(canvas, forExport, {
    title: 'Ocean current strength and meltwater', ylabel: 'Percent', min: 0, max: 100, floods: true,
    series: [
      {key: 'q', label: 'Strength of Current', color: '#5ec8ff', exportColor: '#1a86c8'},
      {key: 'meltPct', label: 'Meltwater (slider, % of max)', color: '#ffb347', exportColor: '#c27400', dash: [6, 4]}
    ]
  });
}
function drawDens(canvas, forExport){
  lineChart(canvas, forExport, {
    title: 'Arctic salinity and the sinking line', ylabel: 'Salinity (psu)', min: 16, max: 40, exportH: 400, floods: true,
    hline: {v: SINK_PSU, label: 'Sinking line (about 32 psu): below this, water stays up'},
    series: [{key: 'psu', label: 'Arctic salinity', color: '#ff7a85', exportColor: '#c0392b'}]
  });
}

// ---- Animated side view ----
var dg = {parts: [], drops: [], last: 0};
function lerp(a, b, t){ return a + (b - a) * t; }
function mix(c1, c2, t){ return 'rgb(' + Math.round(lerp(c1[0], c2[0], t)) + ',' + Math.round(lerp(c1[1], c2[1], t)) + ',' + Math.round(lerp(c1[2], c2[2], t)) + ')'; }
var WARM = [255, 59, 48], COLD = [94, 200, 255];
function seedParts(){
  dg.parts = [];
  for (var i = 0; i < 44; i++) dg.parts.push({t: i / 44});
  dg.drops = [];
  for (i = 0; i < 24; i++) dg.drops.push({x: Math.random(), y: Math.random(), s: Math.random()});
}
function geom(W, H){
  var L = W * 0.10, R = W * 0.90, T = H * 0.42, B = H * 0.80;
  var top = R - L, side = B - T, per = 2 * top + 2 * side;
  return {L: L, R: R, T: T, B: B, top: top, side: side, per: per};
}
function pathPt(g, t){
  var d = t * g.per, a = g.top / g.per, b = g.side / g.per;
  if (t < a) return {x: g.L + (t / a) * g.top, y: g.T, col: mix(WARM, WARM, 0)};
  if (t < a + b) { var u = (t - a) / b; return {x: g.R, y: g.T + u * g.side, col: mix(WARM, COLD, u)}; }
  if (t < 2 * a + b) { var u2 = (t - a - b) / a; return {x: g.R - u2 * g.top, y: g.B, col: mix(COLD, COLD, 0)}; }
  var u3 = (t - 2 * a - b) / b; return {x: g.L, y: g.B - u3 * g.side, col: mix(COLD, WARM, u3)};
}
function drawDiagram(ts){
  var canvas = document.getElementById('diagram'), dpr = window.devicePixelRatio || 1;
  var W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)){ canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  var c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  var dt = dg.last ? Math.min(0.1, (ts - dg.last) / 1000) : 0; dg.last = ts;
  var last = state.rows[state.rows.length - 1], q = last ? last.q / 100 : 1;
  var melt = +document.getElementById('melt').value, bursting = ts < burstUntil;
  var g = geom(W, H);
  // water background
  var grad = c.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#12304f'); grad.addColorStop(1, '#0c1830');
  c.fillStyle = grad; c.fillRect(0, 0, W, H);
  c.strokeStyle = '#25304f'; c.strokeRect(0.5, 0.5, W - 1, H - 1);
  // loop band, thickness follows strength
  var thick = 3 + 16 * Math.min(q, 1.4) / 1.4, segs = 4, k;
  c.lineCap = 'round';
  var pts = [[g.L, g.T, g.R, g.T, WARM, WARM, []], [g.R, g.T, g.R, g.B, WARM, COLD, []], [g.R, g.B, g.L, g.B, COLD, COLD, [10, 8]], [g.L, g.B, g.L, g.T, COLD, WARM, []]];
  pts.forEach(function(p){
    var lg = c.createLinearGradient(p[0], p[1], p[2], p[3]);
    lg.addColorStop(0, mix(p[4], p[4], 0)); lg.addColorStop(1, mix(p[5], p[5], 0));
    c.strokeStyle = lg; c.globalAlpha = q < 0.01 ? 0.18 : 0.35; c.lineWidth = thick; c.setLineDash(p[6]);
    c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[2], p[3]); c.stroke();
  });
  c.setLineDash([]); c.globalAlpha = 1;
  // arrowheads (shape cue, not only color)
  function arrow(x, y, ang, col){ c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = col; c.beginPath(); c.moveTo(11, 0); c.lineTo(-7, -8); c.lineTo(-7, 8); c.closePath(); c.fill(); c.restore(); }
  c.globalAlpha = q < 0.01 ? 0.3 : 1;
  arrow((g.L + g.R) / 2, g.T, 0, mix(WARM, WARM, 0)); arrow(g.R, (g.T + g.B) / 2, Math.PI / 2, mix(WARM, COLD, 0.5));
  arrow((g.L + g.R) / 2, g.B, Math.PI, mix(COLD, COLD, 0)); arrow(g.L, (g.T + g.B) / 2, -Math.PI / 2, mix(COLD, WARM, 0.5));
  c.globalAlpha = 1;
  // particles
  dg.parts.forEach(function(p){
    p.t = (p.t + dt * 0.02 * q) % 1;
    var pt = pathPt(g, p.t);
    c.fillStyle = pt.col; c.beginPath(); c.arc(pt.x, pt.y + Math.sin(p.t * 40) * 2, 3.2, 0, 6.2832); c.fill();
  });
  // labels
  c.fillStyle = '#e8ecf8'; c.font = '600 13px system-ui,sans-serif'; c.textAlign = 'center';
  c.fillText('Warm surface water flows north', (g.L + g.R) / 2, g.T - 20);
  c.fillText('Cold deep water flows south', (g.L + g.R) / 2, g.B + 30);
  c.font = '600 14px system-ui,sans-serif';
  c.textAlign = 'left'; c.fillText('Equator', 12, 24); c.fillText('warm sun heats the water', 12, 42);
  c.textAlign = 'right'; c.fillText('Arctic', W - 12, 24); c.fillText('water cools and gets dense', W - 12, 42);
  c.font = '12px system-ui,sans-serif'; c.fillStyle = '#c3cbe3'; c.textAlign = 'right';
  c.fillText(q < 0.01 ? 'Sinking has stopped' : 'Cold, salty water sinks', g.R - 22, (g.T + g.B) / 2);
  c.textAlign = 'left'; c.fillText('Deep water rises and warms', g.L + 22, (g.T + g.B) / 2);
  // meltwater drops and salt crystals near the Arctic
  var nd = bursting ? dg.drops.length : Math.round(melt / MELT_MAX * dg.drops.length);
  dg.drops.forEach(function(d, idx){
    d.y += dt * (bursting ? 1.2 : 0.5); if (d.y > 1){ d.y = 0; d.x = Math.random(); }
    var x = g.R - 70 + (d.x - 0.5) * 120, y = 62 + d.y * (g.T - 62 - 24);
    if (idx < nd){ c.fillStyle = '#bfe9ff'; c.strokeStyle = '#fff'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, 4, 0, 6.2832); c.fill(); c.stroke(); }
  });
  if (nd > 0){ c.fillStyle = '#c3cbe3'; c.font = '12px system-ui,sans-serif'; c.textAlign = 'right'; c.fillText('Round dots: meltwater', W - 12, H - 10); }
  requestAnimationFrame(drawDiagram);
}

// ---- Exports ----
function msg(t){ var m = document.getElementById('msg'); m.textContent = t; clearTimeout(msg.t); msg.t = setTimeout(function(){ m.textContent = ''; }, 3000); }
function saveCanvas(canvas, name){
  canvas.toBlob(function(b){
    var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1000);
  }, 'image/png');
}
function csvText(){
  var lines = ['Year,Meltwater (x today rate),Flood (LM),Arctic salinity (psu),Strength of Current (%),Heat to Europe (%)'];
  visible().forEach(function(r){ lines.push([r.year, r.melt, r.flood, f1(r.psu), f1(r.q), f1(r.heat)].join(',')); });
  return lines.join('\n');
}
function copyCsv(){
  var text = csvText();
  function fallback(){
    var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove(); msg(ok ? 'CSV copied.' : 'Copy failed. Try a different browser.');
  }
  if (navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(function(){ msg('CSV copied.'); }, fallback);
  } else fallback();
}
function tablePng(){
  var rows = visible(), cols = ['Year', 'Melt (x today)', 'Flood (LM)', 'Salinity', 'Current (%)', 'Heat (%)'], cw = [70, 100, 110, 100, 110, 100];
  var rh = 28, W = cw.reduce(function(a, b){ return a + b; }, 0) + 28, H = 70 + rh * (rows.length + 1) + 14, dpr = rows.length > 150 ? 1 : 2;
  var cv = document.createElement('canvas'); cv.width = W * dpr; cv.height = H * dpr;
  var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.fillStyle = '#111';
  c.font = 'bold 16px system-ui,sans-serif'; c.fillText('Ocean currents: model data', 14, 28);
  c.font = '12px system-ui,sans-serif'; c.fillText(cap(viewName(rows)) + ' (simulated)', 14, 48);
  var y = 62;
  function row(vals, bold, shade){
    if (shade){ c.fillStyle = '#eef2fa'; c.fillRect(14, y, W - 28, rh); }
    c.fillStyle = '#111'; c.font = (bold ? 'bold ' : '') + '13px system-ui,sans-serif'; c.textBaseline = 'middle';
    var x = 14; vals.forEach(function(v, i){ c.textAlign = i < 1 ? 'left' : 'right'; c.fillText(v, i < 1 ? x + 6 : x + cw[i] - 8, y + rh / 2); x += cw[i]; });
    c.strokeStyle = '#ccc'; c.beginPath(); c.moveTo(14, y + rh); c.lineTo(W - 14, y + rh); c.stroke(); y += rh;
  }
  row(cols, true, true);
  rows.forEach(function(r, i){ row([r.year, r.melt, r.flood || '', f1(r.psu), f0(r.q), f0(r.heat)].map(String), false, i % 2); });
  saveCanvas(cv, 'ocean-currents-data-table.png');
}
function chartPng(){ var cv = document.createElement('canvas'); drawChart(cv, true); saveCanvas(cv, 'ocean-currents-strength-chart.png'); }
function densPng(){ var cv = document.createElement('canvas'); drawDens(cv, true); saveCanvas(cv, 'ocean-currents-salinity-chart.png'); }

// ---- Wiring ----
function schedule(){ clearInterval(timer); if (running) timer = setInterval(step, SPEEDS[speed]); }
function updateLabels(){
  var mv = +document.getElementById('melt').value;
  document.getElementById('meltVal').textContent = mv.toFixed(1) + '\u00d7 today\u2019s rate (about ' + Math.round(mv * TODAY_GT) + ' Gt per year)';
  var hit = null;
  Object.keys(PRESETS).forEach(function(k){ var b = document.querySelector('[data-preset="' + k + '"]'), on = Math.abs(PRESETS[k].x - mv) < 0.001 && !hit; if (on) hit = k; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  document.getElementById('presetNote').textContent = hit ? (hit === 'today' ? 'Today' : hit) + ': ' + PRESETS[hit].gt + ' Gt per year, ' + PRESETS[hit].kind + '. ' + PRESETS[hit].note : (mv > 1 ? 'Above today\u2019s rate: a what-if for the future. Not a forecast.' : 'Custom rate.');
  document.getElementById('floodVal').textContent = document.getElementById('floodSize').value + ' LM';
}
Array.prototype.forEach.call(document.querySelectorAll('[data-preset]'), function(b){
  b.addEventListener('click', function(){ document.getElementById('melt').value = PRESETS[b.dataset.preset].x; updateLabels(); });
});
['melt', 'floodSize'].forEach(function(id){ document.getElementById(id).addEventListener('input', updateLabels); });
document.getElementById('floodBtn').addEventListener('click', function(){
  pendingFlood += +document.getElementById('floodSize').value;
  burstUntil = performance.now() + 2500;
  if (!running) step();
});
Array.prototype.forEach.call(document.querySelectorAll('[data-speed]'), function(b){
  b.addEventListener('click', function(){
    speed = b.dataset.speed;
    Array.prototype.forEach.call(document.querySelectorAll('[data-speed]'), function(o){ var on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-checked', on); });
    schedule();
  });
});
Array.prototype.forEach.call(document.querySelectorAll('[data-view]'), function(b){
  b.addEventListener('click', function(){
    view = +b.dataset.view;
    Array.prototype.forEach.call(document.querySelectorAll('[data-view]'), function(o){ var on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-checked', on); });
    render(true);
  });
});
document.getElementById('pause').addEventListener('click', function(){
  running = !running; this.textContent = running ? 'Pause' : 'Resume';
  if (running && autoPaused){ autoPaused = false; armed = false; }
  schedule(); render();
});
document.getElementById('reset').addEventListener('click', function(){
  document.getElementById('melt').value = PRESETS.today.x; document.getElementById('floodSize').value = 3; updateLabels();
  pendingFlood = 0; autoPaused = false; armed = true; running = true; document.getElementById('pause').textContent = 'Pause'; schedule(); init(); render(true);
});
document.getElementById('autostop').addEventListener('change', function(){
  if (!this.checked && autoPaused){ autoPaused = false; armed = false; running = true; document.getElementById('pause').textContent = 'Pause'; schedule(); render(); }
  else if (this.checked) armed = true;
});
document.getElementById('dlChart').addEventListener('click', chartPng);
document.getElementById('dlDens').addEventListener('click', densPng);
document.getElementById('dlTable').addEventListener('click', tablePng);
document.getElementById('copyCsv').addEventListener('click', copyCsv);
window.addEventListener('resize', function(){ drawChart(document.getElementById('chart'), false); drawDens(document.getElementById('densChart'), false); });

updateLabels(); init(); seedParts(); render(true); schedule(); requestAnimationFrame(drawDiagram);
})();
