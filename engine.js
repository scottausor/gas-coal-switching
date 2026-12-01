/* ============================================================================
   GAS-COAL SWITCHING ENGINE
   Pure calculation, no DOM. Every price is converted to EUR per MWh of
   electricity (MWh_e) so a coal unit and a gas unit can be compared directly.

   SRMC = fuel / efficiency + carbon intensity x EUA + variable O&M
   Clean dark spread  = power - (coal fuel + carbon)     (market convention:
   Clean spark spread = power - (gas  fuel + carbon)      no O&M in the spread)
   ========================================================================= */

const KCAL_TO_MJ = 0.0041868;          // 1 kcal = 4.1868 kJ
const MJ_PER_MWH = 3600;

/** MWh of heat in one tonne of coal at `kcal` kcal/kg (net basis). */
function coalMWhPerTonne(kcal) {
  return (kcal * 1000 * KCAL_TO_MJ) / MJ_PER_MWH;   // 6000 -> 6.978
}

/** Coal fuel cost in EUR per MWh of heat, delivered to the plant. */
function coalFuelEurPerMWhTh(p) {
  const eurPerT = p.api2Usd / p.eurusd + p.coalLogisticsEur;
  return eurPerT / coalMWhPerTonne(p.coalKcal);
}

/** Gas fuel cost in EUR per MWh of heat on the basis the efficiency is quoted. */
function gasFuelEurPerMWhTh(p) {
  // TTF trades on gross (GCV/HHV). If the efficiency is net (NCV/LHV), one
  // MWh of gross gas only delivers gcvToNcv MWh of net heat.
  const basis = p.gasEffOnNcv ? p.gcvToNcv : 1;
  return (p.ttf + p.gasTransportEur) / basis;
}

/** Gas emission factor per MWh of heat on the same basis as the efficiency. */
function gasEfPerMWhTh(p) {
  // the factor is entered per MWh NCV (IPCC convention, 56.1 kg/GJ = 0.202 t)
  return p.gasEffOnNcv ? p.gasEf : p.gasEf * p.gcvToNcv;
}

/** Linear form of a unit's SRMC: srmc = fuelCoef * fuelPrice + co2Coef * EUA + vom */
function unitCoefs(p) {
  const effC = p.coalEffPct / 100, effG = p.gasEffPct / 100;
  return {
    coal: { fuel: 1 / effC, co2: p.coalEf / effC, vom: p.coalVom },
    gas:  { fuel: 1 / effG, co2: gasEfPerMWhTh(p) / effG, vom: p.gasVom },
  };
}

function compute(p) {
  const k = unitCoefs(p);
  const coalTh = coalFuelEurPerMWhTh(p);
  const gasTh = gasFuelEurPerMWhTh(p);

  const coal = {
    fuel: coalTh * k.coal.fuel,
    carbon: p.eua * k.coal.co2,
    vom: k.coal.vom,
    intensity: k.coal.co2,                    // tCO2 per MWh_e
  };
  coal.srmc = coal.fuel + coal.carbon + coal.vom;

  const gas = {
    fuel: gasTh * k.gas.fuel,
    carbon: p.eua * k.gas.co2,
    vom: k.gas.vom,
    intensity: k.gas.co2,
  };
  gas.srmc = gas.fuel + gas.carbon + gas.vom;

  const cds = p.power - (coal.fuel + coal.carbon);
  const css = p.power - (gas.fuel + gas.carbon);

  return {
    coalTh, gasTh,
    coalMWhPerT: coalMWhPerTonne(p.coalKcal),
    coal, gas, cds, css,
    gap: coal.srmc - gas.srmc,                // > 0 means gas is cheaper
    cheaper: coal.srmc > gas.srmc ? 'gas' : 'coal',
    switchTtf: switchTtf(p),
    switchEua: switchEua(p),
    switchApi2: switchApi2(p),
    abatementCost: abatementCost(p),
  };
}

/** TTF (EUR/MWh) at which gas SRMC equals coal SRMC, all else fixed. */
function switchTtf(p) {
  const k = unitCoefs(p);
  const coalSrmc = coalFuelEurPerMWhTh(p) * k.coal.fuel + p.eua * k.coal.co2 + k.coal.vom;
  const gasHeat = (coalSrmc - p.eua * k.gas.co2 - k.gas.vom) / k.gas.fuel;   // EUR/MWh_th
  const basis = p.gasEffOnNcv ? p.gcvToNcv : 1;
  return gasHeat * basis - p.gasTransportEur;
}

/** EUA (EUR/t) at which the two units cost the same. null if they never cross
    at a non-negative carbon price, with the reason. */
function switchEua(p) {
  const k = unitCoefs(p);
  const fixedC = coalFuelEurPerMWhTh(p) * k.coal.fuel + k.coal.vom;
  const fixedG = gasFuelEurPerMWhTh(p) * k.gas.fuel + k.gas.vom;
  const dCo2 = k.coal.co2 - k.gas.co2;                  // > 0 for any sane inputs
  if (dCo2 <= 0) return { value: null, why: 'gas is as carbon-intensive as coal' };
  const v = (fixedG - fixedC) / dCo2;
  if (v < 0) return { value: null, why: 'gas is cheaper even with no carbon price' };
  return { value: v, why: '' };
}

/** API2 (USD/t) at which coal SRMC equals gas SRMC. */
function switchApi2(p) {
  const k = unitCoefs(p);
  const gasSrmc = gasFuelEurPerMWhTh(p) * k.gas.fuel + p.eua * k.gas.co2 + k.gas.vom;
  const coalHeat = (gasSrmc - p.eua * k.coal.co2 - k.coal.vom) / k.coal.fuel;
  const eurPerT = coalHeat * coalMWhPerTonne(p.coalKcal) - p.coalLogisticsEur;
  return eurPerT * p.eurusd;
}

/** Cost of the CO2 saved by running gas instead of coal (EUR/tCO2).
    Negative means switching saves money as well as carbon. */
function abatementCost(p) {
  const k = unitCoefs(p);
  const fuelC = coalFuelEurPerMWhTh(p) * k.coal.fuel + k.coal.vom;
  const fuelG = gasFuelEurPerMWhTh(p) * k.gas.fuel + k.gas.vom;
  const dCo2 = k.coal.co2 - k.gas.co2;
  return dCo2 > 0 ? (fuelG - fuelC) / dCo2 : null;
}

/** Grid of coal SRMC - gas SRMC over TTF x EUA. */
function gapGrid(p, ttfs, euas) {
  return euas.map(eua => ttfs.map(ttf => {
    const r = compute({ ...p, ttf, eua });
    return r.gap;
  }));
}

/** Switching TTF for a range of plant-efficiency pairs at current prices. */
function fleetTable(p, coalEffs, gasEffs) {
  return coalEffs.map(ce => gasEffs.map(ge =>
    switchTtf({ ...p, coalEffPct: ce, gasEffPct: ge })));
}

/** Change in (coal - gas) gap when each input moves by +/- its delta. */
function tornado(p, items) {
  const base = compute(p).gap;
  return items.map(it => {
    const lo = compute({ ...p, [it.key]: p[it.key] - it.delta }).gap - base;
    const hi = compute({ ...p, [it.key]: p[it.key] + it.delta }).gap - base;
    return { ...it, lo, hi, span: Math.abs(hi - lo) };
  }).sort((a, b) => b.span - a.span);
}

if (typeof module !== 'undefined') {
  module.exports = { coalMWhPerTonne, compute, switchTtf, switchEua, switchApi2,
    abatementCost, gapGrid, fleetTable, tornado, unitCoefs };
}
