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
  return { source: 'demo', asof: '', eurusd: 1.15, months };
}

if (typeof module !== 'undefined') module.exports = { demoCurve };
