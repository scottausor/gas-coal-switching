/* Engine assertions. Run after any change to engine.js:  node check.js */
const E = require('./engine.js');
const { DEFAULTS, PRESETS, TORNADO } = require('./params.js');

let fails = 0;
function near(name, got, want, tol = 0.01) {
  const ok = got !== null && Math.abs(got - want) <= tol;
  if (!ok) fails++;
  console.log((ok ? '  ok   ' : '  FAIL ') + name.padEnd(46) +
    (got === null ? 'null' : got.toFixed(4)) + (ok ? '' : '   want ' + want));
}

console.log('\n--- unit conversions');
near('6000 kcal/kg = 6.978 MWh/t', E.coalMWhPerTonne(6000), 6.978, 0.001);
near('5500 kcal/kg = 6.397 MWh/t', E.coalMWhPerTonne(5500), 6.3965, 0.001);

console.log('\n--- reproduces the original CDS-CSS spreadsheet (prompt row)');
// Gross basis, no O&M, no logistics, emission factors per MWh_e of
// 0.88 (coal) and 0.34 (gas) as in that sheet.
const sheet = { ...DEFAULTS, ...PRESETS.sheet.p,
  api2Usd: 140.25, eurusd: 1 / 0.8779, ttf: 71.90001, eua: 86.14, power: 140.4608,
  // the engine takes the gas factor per MWh NCV and converts it to the gross
  // basis itself, so undo that conversion to land on the sheet's 0.34 t/MWh_e
  coalEf: 0.88 * 0.35, gasEf: 0.34 * 0.55 / DEFAULTS.gcvToNcv };
const s = E.compute(sheet);
near('clean dark spread (sheet 14.2468)', s.cds, 14.2468, 0.02);
near('clean spark spread (sheet -19.5541)', s.css, -19.5541, 0.02);
near('adjusted coal price (sheet 126.2140)', s.coal.srmc, 126.2140, 0.02);
near('adjusted gas price (sheet 160.0149)', s.gas.srmc, 160.0149, 0.02);

console.log('\n--- internal consistency on the defaults');
const d = E.compute(DEFAULTS);
const atTtf = E.compute({ ...DEFAULTS, ttf: d.switchTtf });
near('gap is zero at the switching TTF', atTtf.gap, 0, 1e-9);
const atApi2 = E.compute({ ...DEFAULTS, api2Usd: d.switchApi2 });
near('gap is zero at the switching API2', atApi2.gap, 0, 1e-9);
if (d.switchEua.value !== null) {
  const atEua = E.compute({ ...DEFAULTS, eua: d.switchEua.value });
  near('gap is zero at the switching EUA', atEua.gap, 0, 1e-9);
}
near('SRMC = fuel + carbon + O&M (coal)', d.coal.srmc - d.coal.fuel - d.coal.carbon - d.coal.vom, 0, 1e-12);
near('spread excludes O&M (dark)', DEFAULTS.power - d.cds - d.coal.fuel - d.coal.carbon, 0, 1e-12);
// at the switching EUA the abatement cost equals that EUA
if (d.switchEua.value !== null) near('abatement cost = switching EUA', d.abatementCost, d.switchEua.value, 1e-9);

console.log('\n--- direction checks');
const up = E.compute({ ...DEFAULTS, eua: DEFAULTS.eua + 10 });
if (!(up.gap > d.gap)) { fails++; console.log('  FAIL higher carbon should favour gas'); }
else console.log('  ok   higher carbon favours gas');
const ttfUp = E.compute({ ...DEFAULTS, ttf: DEFAULTS.ttf + 5 });
if (!(ttfUp.gap < d.gap)) { fails++; console.log('  FAIL higher TTF should favour coal'); }
else console.log('  ok   higher TTF favours coal');

console.log('\n--- defaults');
console.log('   coal SRMC   ', d.coal.srmc.toFixed(2), ' (fuel', d.coal.fuel.toFixed(2),
  'carbon', d.coal.carbon.toFixed(2), 'O&M', d.coal.vom.toFixed(2) + ')');
console.log('   gas SRMC    ', d.gas.srmc.toFixed(2), ' (fuel', d.gas.fuel.toFixed(2),
  'carbon', d.gas.carbon.toFixed(2), 'O&M', d.gas.vom.toFixed(2) + ')');
console.log('   cheaper     ', d.cheaper, 'by', Math.abs(d.gap).toFixed(2), 'EUR/MWh');
console.log('   switch TTF  ', d.switchTtf.toFixed(2), 'EUR/MWh');
console.log('   switch EUA  ', d.switchEua.value === null ? d.switchEua.why : d.switchEua.value.toFixed(2));
console.log('   switch API2 ', d.switchApi2.toFixed(2), '$/t');
console.log('   CDS / CSS   ', d.cds.toFixed(2), '/', d.css.toFixed(2));
console.log('\n--- tornado (change in coal - gas gap, EUR/MWh_e)');
E.tornado(DEFAULTS, TORNADO).forEach(t => console.log('   ' + t.label.padEnd(16) +
  ('-/+' + t.delta).padEnd(9) + t.lo.toFixed(2).padStart(7) + t.hi.toFixed(2).padStart(8)));

console.log(fails ? `\n${fails} assertion(s) FAILED` : '\nassertions OK');
process.exit(fails ? 1 : 0);
