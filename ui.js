/* ============================================================================
   UI: state, inputs, results, hand-rolled SVG charts, share links.
   Depends on SCHEMA/DEFAULTS/PRESETS/TORNADO (params.js) and the engine.
   ========================================================================= */

const $ = s => document.querySelector(s);
const f2 = v => (v === null || !isFinite(v)) ? 'n/a' : v.toFixed(2);
const f1 = v => (v === null || !isFinite(v)) ? 'n/a' : v.toFixed(1);
const sgn = v => (v >= 0 ? '+' : '') + f2(v);
const cls = v => v >= 0 ? 'pos' : 'neg';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let state = { ...DEFAULTS };

/* ---------- state <-> URL hash ------------------------------------------- */
function readHash() {
  if (!location.hash.startsWith('#s=')) return;
  try {
    const obj = JSON.parse(decodeURIComponent(atob(location.hash.slice(3))));
    Object.keys(DEFAULTS).forEach(k => {
      if (k in obj && typeof obj[k] === typeof DEFAULTS[k]) state[k] = obj[k];
    });
  } catch (e) { /* bad link: keep defaults */ }
}
function shareLink() {
  const diff = {};
  Object.keys(DEFAULTS).forEach(k => { if (state[k] !== DEFAULTS[k]) diff[k] = state[k]; });
  return location.href.split('#')[0] + '#s=' + btoa(encodeURIComponent(JSON.stringify(diff)));
}

/* ---------- inputs --------------------------------------------------------- */
function renderInputs() {
  const presetOpts = Object.entries(PRESETS)
    .map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  let html = `<div class="preset"><label class="lb" for="preset">Plant pair</label>
    <select id="preset"><option value="">Choose a preset...</option>${presetOpts}</select></div>`;
  SCHEMA.forEach(g => {
    html += `<details class="grp" ${g.open ? 'open' : ''}><summary>${esc(g.title)}</summary>`;
    if (g.note) html += `<p class="gnote">${esc(g.note)}</p>`;
    html += '<div class="fields">';
    g.fields.forEach(fd => {
      const dot = fd.v === false ? '<span class="unver" title="Typical value - replace with your own"></span>' : '';
      const q = fd.help ? `<span class="q" title="${esc(fd.help)}">?</span>` : '';
      if (fd.type === 'bool') {
        html += `<label class="fr bool" data-k="${fd.k}"><input type="checkbox" id="in-${fd.k}">
          <span class="lb">${esc(fd.label)}${dot}${q}</span></label>`;
      } else {
        html += `<div class="fr ${fd.live ? 'live' : ''}" data-k="${fd.k}" ${fd.dependsOn ? `data-dep="${fd.dependsOn}"` : ''}>
          <label class="lb" for="in-${fd.k}">${esc(fd.label)}${dot}${q}</label>
          <span class="ib"><input type="number" inputmode="decimal" id="in-${fd.k}" step="${fd.step}">
          <em>${esc(fd.unit)}</em></span></div>`;
      }
    });
    html += '</div></details>';
  });
  $('#inputs').innerHTML = html;

  $('#inputs').addEventListener('input', e => {
    const el = e.target;
    if (!el.id || !el.id.startsWith('in-')) return;
    const k = el.id.slice(3);
    if (el.type === 'checkbox') state[k] = el.checked;
    else { const v = parseFloat(el.value); if (!isFinite(v)) return; state[k] = v; }
    update(false);
  });
  $('#preset').addEventListener('change', e => {
    const p = PRESETS[e.target.value];
    if (!p) return;
    state = { ...state, gasEffOnNcv: DEFAULTS.gasEffOnNcv, coalLogisticsEur: DEFAULTS.coalLogisticsEur, ...p.p };
    update(true);
  });
}

function syncInputs() {
  Object.keys(state).forEach(k => {
    const el = document.getElementById('in-' + k);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = !!state[k];
    else if (document.activeElement !== el) el.value = state[k];
  });
  document.querySelectorAll('[data-dep]').forEach(row =>
    row.classList.toggle('dim', !state[row.dataset.dep]));
}

/* ---------- results -------------------------------------------------------- */
function renderKpis(r) {
  const who = r.cheaper === 'gas' ? 'Gas runs first' : 'Coal runs first';
  const eua = r.switchEua.value === null ? '<span class="small">' + esc(r.switchEua.why) + '</span>'
    : f2(r.switchEua.value);
  $('#kpis').innerHTML = `
    <div class="kpi big"><span class="kl">Merit order</span>
      <span class="kv ${r.cheaper === 'gas' ? 'gas' : 'coal'}">${who}</span>
      <span class="ks">by ${f2(Math.abs(r.gap))} EUR/MWh_e</span></div>
    <div class="kpi"><span class="kl">Switching TTF</span><span class="kv">${f2(r.switchTtf)}</span>
      <span class="ks">EUR/MWh · now ${f2(state.ttf)}</span></div>
    <div class="kpi"><span class="kl">Switching EUA</span><span class="kv">${eua}</span>
      <span class="ks">EUR/t · now ${f2(state.eua)}</span></div>
    <div class="kpi"><span class="kl">Switching API2</span><span class="kv">${f2(r.switchApi2)}</span>
      <span class="ks">$/t · now ${f2(state.api2Usd)}</span></div>
    <div class="kpi"><span class="kl">Clean dark / spark</span>
      <span class="kv"><span class="${cls(r.cds)}">${sgn(r.cds)}</span> / <span class="${cls(r.css)}">${sgn(r.css)}</span></span>
      <span class="ks">EUR/MWh at ${f2(state.power)} power</span></div>`;
}

function renderStack(r) {
  const rows = [
    ['Fuel', r.coal.fuel, r.gas.fuel],
    ['Carbon', r.coal.carbon, r.gas.carbon],
    ['Variable O&amp;M', r.coal.vom, r.gas.vom],
  ];
  const tb = rows.map(([l, c, g]) => `<tr><td>${l}</td><td class="n">${f2(c)}</td><td class="n">${f2(g)}</td></tr>`).join('');
  $('#stack-table').innerHTML = `<table class="tb">
    <tr><th>EUR per MWh_e</th><th class="n">Coal</th><th class="n">Gas</th></tr>${tb}
    <tr class="tot"><td>SRMC</td><td class="n">${f2(r.coal.srmc)}</td><td class="n">${f2(r.gas.srmc)}</td></tr>
    <tr><td class="dimt">Fuel at the plant, per MWh of heat</td><td class="n dimt">${f2(r.coalTh)}</td><td class="n dimt">${f2(r.gasTh)}</td></tr>
    <tr><td class="dimt">Carbon intensity, tCO2/MWh_e</td><td class="n dimt">${r.coal.intensity.toFixed(3)}</td><td class="n dimt">${r.gas.intensity.toFixed(3)}</td></tr>
    </table>
    <p class="foot">Cost of the CO2 saved by switching coal to gas:
    <b>${r.abatementCost === null ? 'n/a' : f2(r.abatementCost) + ' EUR/t'}</b>.
    ${r.abatementCost !== null && r.abatementCost < 0 ? 'Negative: gas is cheaper before any carbon cost.' : 'Above this EUA, gas wins.'}</p>`;
  $('#stack-chart').innerHTML = stackChart(r);
}

/* ---------- charts --------------------------------------------------------- */
const C = { coal: 'var(--coal)', gas: 'var(--gas)', carbon: 'var(--carbon)', vom: 'var(--vom)' };

function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = [1, 2, 2.5, 5, 10].find(x => x * p >= v);
  return m * p;
}

function stackChart(r) {
  const W = 420, H = 230, L = 44, B = 26, T = 14, bw = 90;
  const max = niceMax(Math.max(r.coal.srmc, r.gas.srmc, state.power) * 1.08);
  const y = v => T + (H - T - B) * (1 - v / max);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="SRMC by component">`;
  for (let i = 0; i <= 4; i++) {
    const v = max * i / 4;
    s += `<line class="gl" x1="${L}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}"/>
      <text class="ax" x="${L - 6}" y="${y(v) + 3}">${v.toFixed(0)}</text>`;
  }
  [['Coal', r.coal, C.coal, 120], ['Gas', r.gas, C.gas, 260]].forEach(([name, u, col, x]) => {
    let base = 0;
    [['Fuel', u.fuel, col], ['Carbon', u.carbon, C.carbon], ['O&M', u.vom, C.vom]].forEach(([lab, v, c]) => {
      if (v <= 0) return;
      const h = y(base) - y(base + v);
      s += `<rect x="${x}" y="${y(base + v)}" width="${bw}" height="${h}" fill="${c}"><title>${lab}: ${f2(v)}</title></rect>`;
      if (h > 14) s += `<text class="seg" x="${x + bw / 2}" y="${y(base + v / 2) + 4}">${lab} ${v.toFixed(1)}</text>`;
      base += v;
    });
    s += `<text class="bv" x="${x + bw / 2}" y="${y(u.srmc) - 5}">${f2(u.srmc)}</text>
      <text class="bl" x="${x + bw / 2}" y="${H - 8}">${name}</text>`;
  });
  s += `<line class="pw" x1="${L}" x2="${W - 10}" y1="${y(state.power)}" y2="${y(state.power)}"/>
    <text class="pwl" x="${W - 12}" y="${y(state.power) - 4}">power ${f1(state.power)}</text>`;
  return s + '</svg>';
}

/* Heatmap of coal SRMC - gas SRMC over TTF (x) and EUA (y). */
function renderHeat() {
  const n = 11;
  const ttfC = Math.max(state.ttf, 1), euaC = Math.max(state.eua, 1);
  const ttfs = Array.from({ length: n }, (_, i) => +(ttfC * (0.5 + i * 0.1)).toFixed(2));
  const euas = Array.from({ length: n }, (_, i) => +(euaC * (1.5 - i * 0.1)).toFixed(2));
  const g = gapGrid(state, ttfs, euas);
  const lim = Math.max(...g.flat().map(Math.abs), 1);
  const ci = Math.round((n - 1) / 2);
  const col = v => {
    const a = Math.min(Math.abs(v) / lim, 1) * 0.85 + 0.08;
    return v >= 0 ? `rgba(77,166,255,${a})` : `rgba(200,200,200,${a * 0.75})`;
  };
  let h = '<table class="tb hmt"><tr><th class="cnr">EUA \\ TTF</th>' +
    ttfs.map((t, i) => `<th class="n ${i === ci ? 'cur' : ''}">${t.toFixed(1)}</th>`).join('') + '</tr>';
  g.forEach((row, ri) => {
    h += `<tr><th class="rh ${ri === ci ? 'cur' : ''}">${euas[ri].toFixed(0)}</th>` +
      row.map((v, i) => `<td class="hm ${ri === ci && i === ci ? 'me' : ''}" style="background:${col(v)}" title="TTF ${ttfs[i]}, EUA ${euas[ri]}: ${v >= 0 ? 'gas' : 'coal'} cheaper by ${Math.abs(v).toFixed(2)}">${v.toFixed(1)}</td>`).join('') + '</tr>';
  });
  $('#heat').innerHTML = h + '</table>';
}

/* Switching TTF as a function of the carbon price, for three gas efficiencies. */
function renderCurve() {
  const W = 620, H = 260, L = 46, R = 16, T = 14, B = 34;
  const euaMax = niceMax(Math.max(state.eua * 2, 100));
  const effs = [state.gasEffPct - 5, state.gasEffPct, state.gasEffPct + 3].filter(e => e > 20 && e < 70);
  const pts = effs.map(e => Array.from({ length: 41 }, (_, i) => {
    const eua = euaMax * i / 40;
    return [eua, switchTtf({ ...state, eua, gasEffPct: e })];
  }));
  const all = pts.flat().map(p => p[1]).concat(state.ttf);
  const yMax = niceMax(Math.max(...all) * 1.08);
  const yMin = Math.min(0, Math.min(...all));
  const x = v => L + (W - L - R) * v / euaMax;
  const y = v => T + (H - T - B) * (1 - (v - yMin) / (yMax - yMin));
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Switching TTF against carbon price">`;
  for (let i = 0; i <= 4; i++) {
    const v = yMin + (yMax - yMin) * i / 4;
    s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 3}">${v.toFixed(0)}</text>`;
  }
  for (let i = 0; i <= 5; i++) {
    const v = euaMax * i / 5;
    s += `<text class="bl" x="${x(v)}" y="${H - 18}">${v.toFixed(0)}</text>`;
  }
  s += `<text class="bl" x="${(L + W - R) / 2}" y="${H - 3}">EUA, EUR/t</text>`;
  // the line for the current efficiency bounds the "gas cheaper" area
  const main = pts[effs.indexOf(state.gasEffPct)];
  if (main) {
    const area = main.map(p => `${x(p[0])},${y(p[1])}`).join(' ');
    s += `<polygon class="zone" points="${x(0)},${y(yMin)} ${area} ${x(euaMax)},${y(yMin)}"/>`;
  }
  const styles = ['dash', 'main', 'dash2'];
  // end-of-line labels, pushed apart so close lines don't print on top of each other
  const ends = pts.map((line, i) => ({ i, yy: y(line[line.length - 1][1]) - 5 }))
    .sort((a, b) => a.yy - b.yy);
  ends.forEach((e, j) => { if (j && e.yy - ends[j - 1].yy < 11) e.yy = ends[j - 1].yy + 11; });
  pts.forEach((line, i) => {
    const st = effs[i] === state.gasEffPct ? 'main' : styles[i];
    s += `<polyline class="ln ${st}" points="${line.map(p => `${x(p[0])},${y(p[1])}`).join(' ')}"/>`;
    const yy = ends.find(e => e.i === i).yy;
    s += `<text class="lnl" x="${x(euaMax) - 4}" y="${yy}">CCGT ${effs[i]}%</text>`;
  });
  s += `<circle class="me" cx="${x(Math.min(state.eua, euaMax))}" cy="${y(state.ttf)}" r="5"><title>Today: EUA ${state.eua}, TTF ${state.ttf}</title></circle>
    <text class="mel" x="${x(Math.min(state.eua, euaMax)) + 8}" y="${y(state.ttf) + 4}">today</text>
    <text class="zl2" x="${W - R - 6}" y="${y(yMin) - 8}">gas cheaper below the line</text>`;
  $('#curve').innerHTML = s + '</svg>';
}

function renderTornado() {
  const t = tornado(state, TORNADO);
  const lim = Math.max(...t.map(r => Math.max(Math.abs(r.lo), Math.abs(r.hi))), 0.01);
  const W = 420, rowH = 26, L = 128, R = 14, H = t.length * rowH + 26;
  const mid = L + (W - L - R) / 2, sc = (W - L - R) / 2 / lim;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sensitivity of the coal-gas gap">`;
  t.forEach((r, i) => {
    const yy = 8 + i * rowH;
    [r.lo, r.hi].forEach((v, j) => {
      const x0 = v >= 0 ? mid : mid + v * sc;
      s += `<rect x="${x0}" y="${yy}" width="${Math.abs(v) * sc}" height="${rowH - 9}" fill="${v >= 0 ? 'var(--gas)' : 'var(--coal)'}" opacity="${j ? 1 : 0.55}"><title>${j ? '+' : '-'}${r.delta} ${r.unit}: ${sgn(v)}</title></rect>`;
    });
    s += `<text class="ax" x="${L - 8}" y="${yy + 12}">${esc(r.label)} ±${r.delta}</text>`;
  });
  s += `<line class="zl" x1="${mid}" x2="${mid}" y1="2" y2="${H - 20}"/>
    <text class="bl" x="${mid - 60}" y="${H - 5}">← coal gains</text><text class="bl" x="${mid + 60}" y="${H - 5}">gas gains →</text>`;
  $('#tornado').innerHTML = s + '</svg>';
}

function renderFleet() {
  const ce = [33, 36, 38, 40, 42, 44, 46], ge = [38, 49, 52, 55, 58, 60];
  const t = fleetTable(state, ce, ge);
  let h = '<table class="tb hmt"><tr><th class="cnr">Coal \\ gas eff.</th>' + ge.map(g => `<th class="n">${g}%</th>`).join('') + '</tr>';
  t.forEach((row, i) => {
    h += `<tr><th class="rh">${ce[i]}%</th>` + row.map(v => {
      const gas = state.ttf <= v;
      return `<td class="n hm ${gas ? 'g' : 'c'}" title="${gas ? 'Gas' : 'Coal'} runs first at TTF ${state.ttf}">${f1(v)}</td>`;
    }).join('') + '</tr>';
  });
  $('#fleet').innerHTML = h + '</table>';
}

/* ---------- main loop ------------------------------------------------------ */
function update(sync) {
  if (sync) syncInputs(); else document.querySelectorAll('[data-dep]').forEach(row =>
    row.classList.toggle('dim', !state[row.dataset.dep]));
  const r = compute(state);
  renderKpis(r); renderStack(r); renderHeat(); renderCurve(); renderTornado(); renderFleet();
  history.replaceState(null, '', shareLink());
}

function boot() {
  readHash();
  renderInputs();
  syncInputs();
  update(true);
  $('#share').addEventListener('click', () => {
    const url = shareLink();
    const done = () => { $('#share').textContent = 'Link copied'; setTimeout(() => $('#share').textContent = 'Share scenario', 1600); };
    (navigator.clipboard ? navigator.clipboard.writeText(url).then(done, () => prompt('Copy this link', url)) : prompt('Copy this link', url));
  });
  $('#reset').addEventListener('click', () => { state = { ...DEFAULTS }; $('#preset').value = ''; update(true); });
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== b.dataset.view);
  }));
}
document.addEventListener('DOMContentLoaded', boot);
