/* Illustrative 36-month forward curve for the public demo. Round numbers with
   simple winter seasonality; NOT market data. Live curves come from
   tools/bloomberg_prices.py and never enter the repository. */
function demoCurve() {
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const r2 = v => Math.round(v * 100) / 100;
  const months = [];
  for (let i = 0; i < 36; i++) {
    const mi = i % 12, yr = 27 + Math.floor(i / 12);
    const winter = Math.cos(2 * Math.PI * mi / 12);          // +1 in Jan, -1 in Jul
    const ttf = 33 + 5 * winter - 0.08 * i;
    const api2Usd = 100 + 3 * winter + 0.05 * i;
    const eua = 75 * Math.pow(1.05, i / 12);
    const base = 86 + 11 * winter + 0.1 * i;
    months.push({ label: `${mon[mi]}-${yr}`, api2Usd: r2(api2Usd), ttf: r2(ttf), eua: r2(eua),
      base: r2(base), peak: r2(base * 1.17 - 3 * winter) });
  }
  return { source: 'demo', asof: '', eurusd: 1.15, months, history: demoHistory() };
}

/* Illustrative month-ahead history: two years of business days from a seeded
   random walk around the same levels. NOT market data. */
function demoHistory() {
  let seed = 42;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 - 0.5; };
  const r2 = v => Math.round(v * 100) / 100;
  const cols = ['d', 'api2Usd', 'ttf', 'eua', 'base', 'peak', 'eurusd'];
  const rows = [];
  let api2 = 110, ttf = 40, eua = 80, fx = 1.08, prem = 8;
  const d = new Date(Date.UTC(2025, 0, 1));
  while (d < new Date(Date.UTC(2027, 0, 1))) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) {
      api2 = Math.max(60, api2 + rnd() * 3 + (100 - api2) * 0.01);
      ttf = Math.max(15, ttf + rnd() * 1.6 + (34 - ttf) * 0.012);
      eua = Math.max(40, eua + rnd() * 2 + (76 - eua) * 0.01);
      fx = fx + rnd() * 0.006 + (1.12 - fx) * 0.01;
      prem = prem + rnd() * 2 + (6 - prem) * 0.05;
      const gasCost = ttf / 0.901 / 0.55 + eua * 0.202 / 0.55;   // power sits near the gas unit's cost
      const base = gasCost + prem;
      rows.push([d.toISOString().slice(0, 10), r2(api2), r2(ttf), r2(eua), r2(base), r2(base * 1.15), Math.round(fx * 1e4) / 1e4]);
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return { label: 'Month ahead', cols, rows };
}

if (typeof module !== 'undefined') module.exports = { demoCurve, demoHistory };
