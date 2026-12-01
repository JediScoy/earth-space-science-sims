(function(){
'use strict';
// ---- Model constants (simplified, see README) ----
var SIGMA = 5.67e-8;
var MEAN_SUN = 240;                 // W/m2 absorbed, global average
var PEAK_SUN = MEAN_SUN * Math.PI;  // noon peak so the 24 h average = MEAN_SUN
var TE4 = MEAN_SUN / SIGMA;         // effective temperature^4 (about 255 K)
var TAU_MAX = 1.68;                 // optical depth at 100% (50% = Earth today)
var HEAT_CAP = 2.0e6;               // J/m2/K, shallow layer, sped up
var DT = 3600;                      // one hour per step
var MAX_ROWS = 720;                 // keep up to 30 simulated days
var view = 24;                      // hours shown: 24, 72, or 0 = all
var SPEEDS = {slow: 900, normal: 350, fast: 70}; // ms per simulated hour

var state, timer = null, running = true, speed = 'normal';
var cycleHours = 0, autoStopped = false;

function tau(g){ return TAU_MAX * g / 100; }
function sunIn(hour){ return PEAK_SUN * Math.max(0, Math.sin(Math.PI * (hour - 6) / 12)); }
function heatOut(T, g){ return SIGMA * Math.pow(T, 4) / (1 + 0.75 * tau(g)); }
function toF(k){ return (k - 273.15) * 9 / 5 + 32; }
function eqTemp(g){ return Math.pow(TE4 * (1 + 0.75 * tau(g)), 0.25); }

function init(){
  var g = +document.getElementById('gas').value;
  state = {t: 0, T: eqTemp(g), rows: []};
  cycleHours = 0;
  if (autoStopped) { autoStopped = false; running = true; }
  syncRunUi();
}

function step(){
  var g = +document.getElementById('gas').value;
  var hour = state.t % 24;
  var mid = hour + 0.5;
  var hin = sunIn(mid);
  var hout = heatOut(state.T, g);
  state.T += (hin - hout) * DT / HEAT_CAP;
  state.rows.push({day: Math.floor(state.t / 24) + 1, hour: hour, hin: hin, hout: hout, net: hin - hout, T: (state.T - 273.15) * 9 / 5 + 32});
  if (state.rows.length > MAX_ROWS) state.rows.shift();
  state.t++;
  cycleHours++;
  render();
  if (document.getElementById('autostop').checked && cycleHours >= 24){
    running = false; autoStopped = true; schedule(); syncRunUi();
  }
}

function pad(n){ return (n < 10 ? '0' : '') + n; }
function f0(x){ return Math.round(x).toString(); }
function f1(x){ return x.toFixed(1); }
function hourLabel(h){ return pad(h) + ':00'; }

function visible(){ return view ? state.rows.slice(-view) : state.rows; }
function span(rows){ return view ? view : Math.max(24, rows.length); }
function viewName(rows){
  if (view === 24) return 'last 24 hours';
  if (view === 72) return 'last 3 days';
  return rows.length ? 'all ' + rows.length + ' hours (Day ' + rows[0].day + ' to Day ' + rows[rows.length - 1].day + ')' : 'all hours';
}
function labelStep(slot){
  var steps = [1, 2, 3, 6, 12, 24, 48, 96, 192, 384], i = 0;
  while (i < steps.length - 1 && slot * steps[i] < 28) i++;
  return steps[i];
}
function drawXAxis(c, rows, left, slot, yBase, fg, grid, topY){
  var step = labelStep(slot), multi = rows.length > 24;
  c.font = '11px system-ui,sans-serif'; c.textAlign = 'center';
  rows.forEach(function(r, k){
    var x = left + k * slot + slot / 2;
    if (multi && r.hour === 0 && k > 0){ c.strokeStyle = grid; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x - slot / 2, topY); c.lineTo(x - slot / 2, yBase); c.stroke(); c.setLineDash([]); }
    var show = step <= 24 ? (r.hour % step === 0) : (r.hour === 0 && (r.day - 1) % (step / 24) === 0);
    if (show){ c.fillStyle = fg; c.fillText(multi && r.hour === 0 ? 'D' + r.day : pad(r.hour), x, yBase + 16); }
  });
}
function renderTable(){
  var tb = document.querySelector('#table tbody'), rows = visible();
  tb.innerHTML = '';
  var frag = document.createDocumentFragment();
  rows.forEach(function(r){ frag.appendChild(rowEl(r)); });
  tb.appendChild(frag);
  document.querySelector('.table-wrap').scrollTop = 1e9;
}
function rowEl(r){
  var tr = document.createElement('tr');
  [r.day, hourLabel(r.hour), f0(r.hin), f0(r.hout), f0(r.net), f1(r.T)].forEach(function(v){
    var td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
  });
  return tr;
}
function appendTableRow(){
  var tb = document.querySelector('#table tbody'), wrap = document.querySelector('.table-wrap');
  var stick = wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 40;
  tb.appendChild(rowEl(state.rows[state.rows.length - 1]));
  var n = visible().length;
  while (tb.children.length > n) tb.removeChild(tb.firstChild);
  if (stick) wrap.scrollTop = 1e9;
}

function render(full){
  var rows = state.rows, last = rows[rows.length - 1];
  var d = Math.floor(state.t / 24) + 1, h = state.t % 24;
  document.getElementById('clock').textContent = 'Day ' + d + ', ' + hourLabel(h);
  if (last){
    document.getElementById('temp').textContent = f1(last.T) + ' °F';
    document.getElementById('nowIn').textContent = f0(last.hin) + ' W/m²';
    document.getElementById('nowOut').textContent = f0(last.hout) + ' W/m²';
    var day = rows.slice(-24), net = 0; day.forEach(function(r){ net += r.net; });
    net /= day.length;
    document.getElementById('balance').textContent = (net >= 0 ? '+' : '') + f1(net) + ' W/m² avg ' + (net > 0.5 ? '(warming)' : net < -0.5 ? '(cooling)' : '(steady)');
  }
  drawChart(document.getElementById('chart'), false);
  drawTempChart(document.getElementById('tempChart'), false);
  var vr = visible(), nm = viewName(vr);
  document.getElementById('chartTitle').textContent = 'Heat in and heat out, ' + nm;
  document.getElementById('tempTitle').textContent = 'Surface temperature, ' + nm;
  if (full || !rows.length) renderTable(); else appendTableRow();
}

// ---- Chart (canvas; also used for PNG export) ----
function drawChart(canvas, forExport){
  var dpr = forExport ? 2 : (window.devicePixelRatio || 1);
  var W, H;
  if (forExport){ W = view === 24 ? 900 : 1400; H = 520; canvas.width = W * dpr; canvas.height = H * dpr; }
  else { W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * dpr; canvas.height = H * dpr; }
  var c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  var bg = forExport ? '#ffffff' : '#131a2e', fg = forExport ? '#111' : '#e8ecf8', grid = forExport ? '#ddd' : '#25304f';
  var cIn = forExport ? '#e08a00' : '#ffb347', cOut = forExport ? '#1a86c8' : '#5ec8ff';
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  var g = document.getElementById('gas').value;
  var top = forExport ? 68 : 30, left = 52, right = 12, bottom = 50;
  var pw = W - left - right, ph = H - top - bottom;
  c.fillStyle = fg; c.font = 'bold 15px system-ui,sans-serif'; c.textBaseline = 'alphabetic';
  if (forExport){ c.font = 'bold 18px system-ui,sans-serif'; c.fillText('Greenhouse Effect: heat in and heat out (greenhouse gases ' + g + '%)', 14, 28); c.font = '13px system-ui,sans-serif'; c.fillText(viewName(visible()).replace(/^./, function(m){ return m.toUpperCase(); }) + ' (simulated). W/m²', 14, 46); }
  var maxV = 800, i;
  c.font = '12px system-ui,sans-serif'; c.textAlign = 'right';
  for (i = 0; i <= 4; i++){
    var v = maxV * i / 4, y = top + ph - ph * i / 4;
    c.strokeStyle = grid; c.beginPath(); c.moveTo(left, y); c.lineTo(W - right, y); c.stroke();
    c.fillStyle = fg; c.fillText(v, left - 6, y + 4);
  }
  c.save(); c.translate(14, top + ph / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillText('Heat (W/m²)', 0, 0); c.restore();
  var rows = visible(), slot = pw / span(rows), bw = Math.max(1, slot * 0.38);
  rows.forEach(function(r, k){
    var x = left + k * slot + slot / 2;
    var hi = Math.min(r.hin, maxV) / maxV * ph, ho = Math.min(r.hout, maxV) / maxV * ph;
    c.fillStyle = cIn; c.fillRect(x - bw - 0.5, top + ph - hi, bw, hi);
    c.fillStyle = cOut; c.fillRect(x + 0.5, top + ph - ho, bw, ho);
  });
  drawXAxis(c, rows, left, slot, top + ph, fg, grid, top);
  c.fillStyle = fg; c.textAlign = 'center'; c.font = '12px system-ui,sans-serif'; c.fillText(rows.length > 24 ? 'Hour of day (D = start of day)' : 'Hour of day', left + pw / 2, H - 8);
  // legend
  var lx = W - right - 190, ly = forExport ? 12 : 6;
  c.fillStyle = cIn; c.fillRect(lx, ly, 12, 12); c.fillStyle = fg; c.textAlign = 'left'; c.fillText('Heat in', lx + 18, ly + 11);
  c.fillStyle = cOut; c.fillRect(lx + 90, ly, 12, 12); c.fillStyle = fg; c.fillText('Heat out', lx + 108, ly + 11);
}


// ---- Temperature line chart ----
function drawTempChart(canvas, forExport){
  var dpr = forExport ? 2 : (window.devicePixelRatio || 1);
  var W, H;
  if (forExport){ W = view === 24 ? 900 : 1400; H = 400; } else { W = canvas.clientWidth; H = canvas.clientHeight; }
  canvas.width = W * dpr; canvas.height = H * dpr;
  var c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  var bg = forExport ? '#ffffff' : '#131a2e', fg = forExport ? '#111' : '#e8ecf8', grid = forExport ? '#ddd' : '#25304f';
  var line = forExport ? '#c0392b' : '#ff7a85';
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  var g = document.getElementById('gas').value;
  var top = forExport ? 56 : 14, left = 52, right = 12, bottom = 44;
  var pw = W - left - right, ph = H - top - bottom;
  if (forExport){ c.fillStyle = fg; c.textAlign = 'left'; c.font = 'bold 18px system-ui,sans-serif'; c.fillText('Surface temperature (greenhouse gases ' + g + '%)', 14, 28); c.font = '13px system-ui,sans-serif'; c.fillText(viewName(visible()).replace(/^./, function(m){ return m.toUpperCase(); }) + ' (simulated). °F', 14, 46); }
  var rows = visible();
  var lo = Infinity, hi = -Infinity;
  rows.forEach(function(r){ lo = Math.min(lo, r.T); hi = Math.max(hi, r.T); });
  if (!rows.length){ lo = 50; hi = 60; }
  if (hi - lo < 10){ var m = (hi + lo) / 2; lo = m - 5; hi = m + 5; }
  lo = Math.floor(lo / 5) * 5 - 5; hi = Math.ceil(hi / 5) * 5 + 5;
  var i;
  c.font = '12px system-ui,sans-serif'; c.textAlign = 'right';
  for (i = 0; i <= 4; i++){
    var v = lo + (hi - lo) * i / 4, y = top + ph - ph * i / 4;
    c.strokeStyle = grid; c.beginPath(); c.moveTo(left, y); c.lineTo(W - right, y); c.stroke();
    c.fillStyle = fg; c.fillText(Math.round(v), left - 6, y + 4);
  }
  c.save(); c.translate(14, top + ph / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillText('Temperature (°F)', 0, 0); c.restore();
  var slot = pw / span(rows), dot = slot < 8 ? 0 : 3;
  c.strokeStyle = line; c.lineWidth = 2.5; c.beginPath();
  rows.forEach(function(r, k){
    var x = left + k * slot + slot / 2, y = top + ph - (r.T - lo) / (hi - lo) * ph;
    if (k) c.lineTo(x, y); else c.moveTo(x, y);
  });
  c.stroke();
  if (dot){ c.fillStyle = line; rows.forEach(function(r, k){
    var x = left + k * slot + slot / 2, y = top + ph - (r.T - lo) / (hi - lo) * ph;
    c.beginPath(); c.arc(x, y, dot, 0, 6.2832); c.fill();
  }); }
  drawXAxis(c, rows, left, slot, top + ph, fg, grid, top);
  c.fillStyle = fg; c.textAlign = 'center'; c.font = '12px system-ui,sans-serif'; c.fillText(rows.length > 24 ? 'Hour of day (D = start of day)' : 'Hour of day', left + pw / 2, H - 6);
}
function tempPng(){
  var cv = document.createElement('canvas'); drawTempChart(cv, true); saveCanvas(cv, 'greenhouse-temperature-chart.png');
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
  var lines = ['Day,Hour,Heat in (W/m2),Heat out (W/m2),Net (W/m2),Temp (F),Greenhouse gases (%)'];
  var g = document.getElementById('gas').value;
  visible().forEach(function(r){ lines.push([r.day, hourLabel(r.hour), f1(r.hin), f1(r.hout), f1(r.net), f1(r.T), g].join(',')); });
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
  var rows = visible(), cols = ['Day', 'Hour', 'Heat in', 'Heat out', 'Net', 'Temp (°F)'], cw = [60, 80, 100, 100, 90, 100];
  var rh = 28, W = cw.reduce(function(a, b){ return a + b; }, 0) + 28, H = 70 + rh * (rows.length + 1) + 14, dpr = rows.length > 150 ? 1 : 2;
  var cv = document.createElement('canvas'); cv.width = W * dpr; cv.height = H * dpr;
  var c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.fillStyle = '#111';
  c.font = 'bold 16px system-ui,sans-serif'; c.fillText('Greenhouse gases ' + document.getElementById('gas').value + '%: heat data (W/m²)', 14, 28);
  c.font = '12px system-ui,sans-serif'; c.fillText(viewName(rows).replace(/^./, function(m){ return m.toUpperCase(); }) + ' (simulated)', 14, 48);
  var y = 62;
  function row(vals, bold, shade){
    if (shade){ c.fillStyle = '#eef2fa'; c.fillRect(14, y, W - 28, rh); }
    c.fillStyle = '#111'; c.font = (bold ? 'bold ' : '') + '13px system-ui,sans-serif'; c.textBaseline = 'middle';
    var x = 14; vals.forEach(function(v, i){ c.textAlign = i < 2 ? 'left' : 'right'; c.fillText(v, i < 2 ? x + 6 : x + cw[i] - 8, y + rh / 2); x += cw[i]; });
    c.strokeStyle = '#ccc'; c.beginPath(); c.moveTo(14, y + rh); c.lineTo(W - 14, y + rh); c.stroke(); y += rh;
  }
  row(cols, true, true);
  rows.forEach(function(r, i){ row([r.day, hourLabel(r.hour), f0(r.hin), f0(r.hout), f0(r.net), f1(r.T)].map(String), false, i % 2); });
  saveCanvas(cv, 'greenhouse-data-table.png');
}
function chartPng(){
  var cv = document.createElement('canvas'); drawChart(cv, true); saveCanvas(cv, 'greenhouse-heat-chart.png');
}

// ---- Wiring ----
function syncRunUi(){
  var b = document.getElementById('pause'), m = document.getElementById('cycleMsg');
  if (autoStopped){ b.textContent = 'Run another 24 h'; m.textContent = 'Stopped after 24 hours. Change the gas level or press Run another 24 h. Untick the box to run continuously.'; }
  else { b.textContent = running ? 'Pause' : 'Resume'; m.textContent = ''; }
}
function startCycle(){ cycleHours = 0; autoStopped = false; running = true; syncRunUi(); schedule(); }
function schedule(){ clearInterval(timer); if (running) timer = setInterval(step, SPEEDS[speed]); }
function updateGas(){
  var g = +document.getElementById('gas').value;
  document.getElementById('gasVal').textContent = g + '%';
  var hint = g === 50 ? '(about Earth today, ~59 °F)' : g === 0 ? '(no greenhouse gases, ~0 °F)' : '(steady-state ' + f0(toF(eqTemp(g))) + ' °F)';
  document.getElementById('gasHint').textContent = hint;
}
document.getElementById('gas').addEventListener('input', function(){ updateGas(); if (autoStopped) startCycle(); });
Array.prototype.forEach.call(document.querySelectorAll('[data-speed]'), function(b){
  b.addEventListener('click', function(){
    speed = b.dataset.speed;
    Array.prototype.forEach.call(document.querySelectorAll('[data-speed]'), function(o){ var on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-checked', on); });
    schedule();
  });
});
document.getElementById('pause').addEventListener('click', function(){
  if (autoStopped){ startCycle(); return; }
  running = !running; syncRunUi(); schedule();
});
document.getElementById('autostop').addEventListener('change', function(){
  if (this.checked){ cycleHours = 0; if (!running && !autoStopped) { /* stays paused until Resume */ } }
  else if (autoStopped){ autoStopped = false; syncRunUi(); }
});
document.getElementById('reset').addEventListener('click', function(){ init(); render(true); });
Array.prototype.forEach.call(document.querySelectorAll('[data-view]'), function(b){
  b.addEventListener('click', function(){
    view = +b.dataset.view;
    Array.prototype.forEach.call(document.querySelectorAll('[data-view]'), function(o){ var on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-checked', on); });
    render(true);
  });
});
document.getElementById('dlChart').addEventListener('click', chartPng);
document.getElementById('dlTemp').addEventListener('click', tempPng);
document.getElementById('dlTable').addEventListener('click', tablePng);
document.getElementById('copyCsv').addEventListener('click', copyCsv);
window.addEventListener('resize', function(){ drawChart(document.getElementById('chart'), false); drawTempChart(document.getElementById('tempChart'), false); });

updateGas(); init(); render(true); schedule();
})();
