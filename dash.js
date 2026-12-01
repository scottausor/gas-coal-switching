/* ============================================================================
   FORWARD-CURVE DASHBOARD (baseload or peak)
   Runs the engine on every month of a forward curve. MODE ('baseload' |
   'peak') and CURVE are set by the page. CURVE is a demo curve in the repo;
   tools/bloomberg_prices.py writes a copy with live prices to out/.
   ========================================================================= */

const $ = s => document.querySelector(s);
const f2 = v => (v === null || !isFinite(v)) ? 'n/a' : v.toFixed(2);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cls = v => v >= 0 ? 'pos' : 'neg';
const sgn = v => (v >= 0 ? '+' : '') + f2(v);

const PLANT_KEYS = ['coalEffPct', 'coalLogisticsEur', 'coalVom', 'gasEffPct', 'gasEffOnNcv', 'gasTransportEur', 'gasVom'];
let plant = { ...DEFAULTS };
const powerKey = MODE === 'peak' ? 'peak' : 'base';
const powerName = MODE === 'peak' ? 'Peakload' : 'Baseload';

function rows() {
  return CURVE.months.map(m => {
    const p = { ...plant, api2Usd: m.api2Usd, ttf: m.ttf, eua: m.eua,
      eurusd: m.eurusd || CURVE.eurusd, power: m[powerKey] };
    return { m, p, r: compute(p) };
  });
}

/* ---------- plant inputs (no market prices: those come from the curve) ---- */
function renderInputs() {
  const fields = SCHEMA.filter(g => g.id !== 'market')
    .flatMap(g => g.fields.map(fd => ({ ...fd, grp: g.title })))
    .filter(fd => PLANT_KEYS.includes(fd.k));
  let html = '<details class="grp" open><summary>Plants</summary><div class="fields">';
  fields.forEach(fd => {
    const dot = fd.v === false ? '<span class="unver" title="Typical value - replace with your own"></span>' : '';
    const q = fd.help ? `<span class="q" title="${esc(fd.help)}">?</span>` : '';
    const label = (fd.grp.startsWith('Coal') ? 'Coal ' : 'Gas ') + fd.label.charAt(0).toLowerCase() + fd.label.slice(1);
    if (fd.type === 'bool') {
      html += `<label class="fr bool"><input type="checkbox" id="in-${fd.k}" ${plant[fd.k] ? 'checked' : ''}><span class="lb">${esc(fd.label)}${dot}${q}</span></label>`;
    } else {
      html += `<div class="fr"><label class="lb" for="in-${fd.k}">${esc(label)}${dot}${q}</label>
        <span class="ib"><input type="number" id="in-${fd.k}" step="${fd.step}" value="${plant[fd.k]}"><em>${esc(fd.unit)}</em></span></div>`;
    }
  });
  html += '</div></details>';
  $('#inputs').innerHTML = html;
  $('#inputs').addEventListener('input', e => {
    const k = e.target.id.slice(3);
    if (e.target.type === 'checkbox') plant[k] = e.target.checked;
    else { const v = parseFloat(e.target.value); if (!isFinite(v)) return; plant[k] = v; }
    update();
  });
}

/* ---------- line chart ----------------------------------------------------- */
function lineChart(series, labels, opts = {}) {
  const W = 760, H = opts.h || 260, L = 46, R = 16, T = 14, B = 40;
  const vals = series.flatMap(s => s.v).filter(isFinite);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (opts.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const n = labels.length;
  const x = i => L + (W - L - R) * (n === 1 ? 0.5 : i / (n - 1));
  const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || '')}">`;
  for (let i = 0; i <= 4; i++) {
    const v = lo + (hi - lo) * i / 4;
    s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 3}">${v.toFixed(0)}</text>`;
  }
  if (opts.zero) s += `<line class="zl" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>`;
  const step = Math.ceil(n / 12);
  const fmt = opts.tickFmt || (l => l);
  labels.forEach((l, i) => { if (i % step === 0) s += `<text class="bl" x="${x(i)}" y="${H - 22}">${esc(fmt(l))}</text>`; });
  if (opts.shade) opts.shade.forEach((on, i) => {
    if (!on) return;
    const w = (W - L - R) / Math.max(n - 1, 1);
    s += `<rect class="shade" x="${x(i) - w / 2}" y="${T}" width="${w}" height="${H - T - B}"/>`;
  });
  series.forEach(se => {
    const pts = se.v.map((v, i) => `${x(i)},${y(v)}`).join(' ');
    s += `<polyline fill="none" stroke="${se.c}" stroke-width="${se.w || 2}" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''} points="${pts}"/>`;
    if (opts.hover !== false)
      se.v.forEach((v, i) => s += `<circle cx="${x(i)}" cy="${y(v)}" r="7" fill="transparent"><title>${esc(labels[i])} · ${esc(se.n)}: ${f2(v)}</title></circle>`);
  });
  let lx = L;
  series.forEach(se => {
    s += `<rect x="${lx}" y="${H - 11}" width="12" height="3" fill="${se.c}"/><text class="lg" x="${lx + 16}" y="${H - 6}">${esc(se.n)}</text>`;
    lx += 26 + se.n.length * 6.6;
  });
  return s + '</svg>';
}

/* ---------- render --------------------------------------------------------- */
function update() {
  const R = rows();
  const labels = R.map(x => x.m.label);
  const cds = R.map(x => x.r.cds), css = R.map(x => x.r.css);
  const first12 = R.slice(0, 12);
  const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
  const gasMonths = R.filter(x => x.r.cheaper === 'gas').length;
  const p0 = R[0];

  $('#kpis').innerHTML = `
    <div class="kpi big"><span class="kl">Prompt (${esc(p0.m.label)}) ${powerName.toLowerCase()}</span><span class="kv">${f2(p0.p.power)}</span><span class="ks">EUR/MWh</span></div>
    <div class="kpi"><span class="kl">Prompt clean dark</span><span class="kv ${cls(p0.r.cds)}">${sgn(p0.r.cds)}</span><span class="ks">EUR/MWh</span></div>
    <div class="kpi"><span class="kl">Prompt clean spark</span><span class="kv ${cls(p0.r.css)}">${sgn(p0.r.css)}</span><span class="ks">EUR/MWh</span></div>
    <div class="kpi"><span class="kl">Next 12m avg dark / spark</span><span class="kv"><span class="${cls(avg(first12.map(x => x.r.cds)))}">${sgn(avg(first12.map(x => x.r.cds)))}</span> / <span class="${cls(avg(first12.map(x => x.r.css)))}">${sgn(avg(first12.map(x => x.r.css)))}</span></span><span class="ks">EUR/MWh</span></div>
    <div class="kpi"><span class="kl">Gas runs first</span><span class="kv">${gasMonths} of ${R.length}</span><span class="ks">months on the curve</span></div>`;

  $('#c-spreads').innerHTML = lineChart([
    { n: 'Clean dark spread', v: cds, c: 'var(--coal)' },
    { n: 'Clean spark spread', v: css, c: 'var(--gas)' },
  ], labels, { zero: true, label: 'Clean dark and spark spreads' });

  $('#c-costs').innerHTML = lineChart([
    { n: powerName + ' power', v: R.map(x => x.p.power), c: 'var(--accent)', w: 2.4 },
    { n: 'Coal fuel + carbon', v: R.map(x => x.r.coal.fuel + x.r.coal.carbon), c: 'var(--coal)', dash: '5 4' },
    { n: 'Gas fuel + carbon', v: R.map(x => x.r.gas.fuel + x.r.gas.carbon), c: 'var(--gas)', dash: '5 4' },
  ], labels, { label: 'Power against fuel and carbon costs' });

  $('#c-switch').innerHTML = lineChart([
    { n: 'TTF', v: R.map(x => x.p.ttf), c: 'var(--gas)', w: 2.4 },
    { n: 'Switching TTF', v: R.map(x => x.r.switchTtf), c: 'var(--accent)', dash: '5 4' },
  ], labels, { label: 'TTF against the switching TTF', shade: R.map(x => x.r.cheaper === 'gas') });

  let t = `<table class="tb"><tr><th>Month</th><th class="n">API2 $/t</th><th class="n">TTF</th><th class="n">EUA</th><th class="n">${powerName}</th>
    <th class="n">Coal SRMC</th><th class="n">Gas SRMC</th><th class="n">Dark</th><th class="n">Spark</th><th class="n">Switch TTF</th><th>First</th></tr>`;
  R.forEach(({ m, p, r }) => {
    t += `<tr><td>${esc(m.label)}</td><td class="n">${f2(p.api2Usd)}</td><td class="n">${f2(p.ttf)}</td><td class="n">${f2(p.eua)}</td><td class="n">${f2(p.power)}</td>
      <td class="n">${f2(r.coal.srmc)}</td><td class="n">${f2(r.gas.srmc)}</td><td class="n ${cls(r.cds)}">${f2(r.cds)}</td><td class="n ${cls(r.css)}">${f2(r.css)}</td>
      <td class="n">${f2(r.switchTtf)}</td><td class="${r.cheaper === 'gas' ? 'gasc' : 'coalc'}">${r.cheaper}</td></tr>`;
  });
  $('#table').innerHTML = t + '</table>';
  renderHistory();
}

/* ---------- month-ahead history ------------------------------------------- */
let histMonths = 12;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monYr = d => MON[+d.slice(5, 7) - 1] + '-' + d.slice(2, 4);

function histRows() {
  const H = CURVE.history;
  if (!H || !H.rows.length) return [];
  const ix = Object.fromEntries(H.cols.map((c, i) => [c, i]));
  let rows = H.rows;
  if (histMonths) {
    const last = new Date(rows[rows.length - 1][ix.d]);
    last.setUTCMonth(last.getUTCMonth() - histMonths);
    const cut = last.toISOString().slice(0, 10);
    rows = rows.filter(r => r[ix.d] >= cut);
  }
  return rows.map(r => {
    const p = { ...plant, api2Usd: r[ix.api2Usd], ttf: r[ix.ttf], eua: r[ix.eua],
      eurusd: r[ix.eurusd] || CURVE.eurusd, power: r[ix[powerKey]] };
    return { d: r[ix.d], p, r: compute(p) };
  });
}

function renderHistory() {
  const all = histRows();
  if (!all.length) {
    document.querySelectorAll('.sect,.hist-ctl,#h-spreads,#h-costs,#h-switch').forEach(el => (el.closest('.card') || el).hidden = true);
    return;
  }
  // stats on every day in the window, drawing on at most ~400 points
  const k = Math.ceil(all.length / 400);
  const R = all.filter((_, i) => i % k === 0 || i === all.length - 1);
  const labels = R.map(x => x.d);
  const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
  const last = all[all.length - 1];
  const gasDays = all.filter(x => x.r.cheaper === 'gas').length;
  $('#h-kpis').innerHTML = `${all[0].d} to ${last.d} · average dark <b class="${cls(avg(all.map(x => x.r.cds)))}">${sgn(avg(all.map(x => x.r.cds)))}</b>,
    spark <b class="${cls(avg(all.map(x => x.r.css)))}">${sgn(avg(all.map(x => x.r.css)))}</b> ·
    gas ran first on <b>${Math.round(100 * gasDays / all.length)}%</b> of ${all.length} days`;
  const opts = { hover: false, tickFmt: monYr };
  $('#h-spreads').innerHTML = lineChart([
    { n: 'Clean dark spread', v: R.map(x => x.r.cds), c: 'var(--coal)', w: 1.5 },
    { n: 'Clean spark spread', v: R.map(x => x.r.css), c: 'var(--gas)', w: 1.5 },
  ], labels, { ...opts, zero: true, label: 'Historical month-ahead spreads' });
  $('#h-costs').innerHTML = lineChart([
    { n: powerName + ' power', v: R.map(x => x.p.power), c: 'var(--accent)', w: 1.6 },
    { n: 'Coal fuel + carbon', v: R.map(x => x.r.coal.fuel + x.r.coal.carbon), c: 'var(--coal)', w: 1.3 },
    { n: 'Gas fuel + carbon', v: R.map(x => x.r.gas.fuel + x.r.gas.carbon), c: 'var(--gas)', w: 1.3 },
  ], labels, { ...opts, label: 'Historical month-ahead power and fuel costs' });
  $('#h-switch').innerHTML = lineChart([
    { n: 'TTF', v: R.map(x => x.p.ttf), c: 'var(--gas)', w: 1.6 },
    { n: 'Switching TTF', v: R.map(x => x.r.switchTtf), c: 'var(--accent)', w: 1.3, dash: '4 3' },
  ], labels, { ...opts, shade: R.map(x => x.r.cheaper === 'gas'), label: 'Historical month-ahead TTF and switching TTF' });
}

document.addEventListener('DOMContentLoaded', () => {
  $('#asof').textContent = CURVE.source === 'demo'
    ? 'Demo curve: illustrative prices, not market data. Run tools/bloomberg_prices.py for live prices.'
    : `${CURVE.source} prices as of ${CURVE.asof}. EUR/USD ${f2(CURVE.eurusd)}.`;
  if (CURVE.source === 'demo') $('#asof').classList.add('demo');
  renderInputs();
  document.querySelectorAll('#h-range button').forEach(b => b.addEventListener('click', () => {
    histMonths = +b.dataset.r;
    document.querySelectorAll('#h-range button').forEach(x => x.classList.toggle('on', x === b));
    renderHistory();
  }));
  update();
});
