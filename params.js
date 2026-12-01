/* ============================================================================
   PARAMETER SCHEMA + PLANT PRESETS
   `v: false` marks a default that is a typical value, not a verified one.
   The UI shows these with an amber dot. Market prices are illustrative
   round numbers, not live quotes - type in your own.
   ========================================================================= */

const SCHEMA = [
  {
    id: 'market', title: 'Market prices', open: true,
    note: 'Illustrative round numbers. Replace with today\'s curve.',
    fields: [
      { k: 'api2Usd', label: 'API2 coal (CIF ARA)', unit: '$/t', step: 1, live: true,
        help: 'Rotterdam coal swap, 6,000 kcal/kg NAR.' },
      { k: 'eurusd', label: 'EUR/USD', unit: '$ per EUR', step: 0.005, live: true,
        help: 'Dollars per euro. API2 is divided by this to get EUR/t.' },
      { k: 'ttf', label: 'TTF gas', unit: 'EUR/MWh', step: 0.5, live: true,
        help: 'Dutch TTF, quoted on gross calorific value (GCV/HHV).' },
      { k: 'eua', label: 'EU carbon (EUA)', unit: 'EUR/t', step: 1, live: true },
      { k: 'power', label: 'Power price', unit: 'EUR/MWh', step: 1, live: true,
        help: 'Baseload or peak for the market the plants sell into. Only used for the clean spreads, not for the switching price.' },
    ],
  },
  {
    id: 'coal', title: 'Coal unit', open: true,
    fields: [
      { k: 'coalEffPct', label: 'Efficiency (net)', unit: '%', step: 0.5, v: true,
        help: 'Net electrical efficiency. ~35% for an older hard-coal unit, ~45% for a modern supercritical one.' },
      { k: 'coalKcal', label: 'Coal calorific value', unit: 'kcal/kg NAR', step: 50, v: true,
        help: 'API2 is priced at 6,000 NAR. Change this only if the plant burns a different grade at the API2 price per tonne.' },
      { k: 'coalLogisticsEur', label: 'ARA to plant logistics', unit: 'EUR/t', step: 0.25, v: false,
        help: 'Barge or rail from ARA to the plant. Inland German plants typically pay a few euros a tonne.' },
      { k: 'coalEf', label: 'Emission factor', unit: 'tCO2/MWh_th', step: 0.001, v: true,
        help: 'IPCC default for bituminous coal: 94.6 kg/GJ = 0.341 t per MWh of heat.' },
      { k: 'coalVom', label: 'Variable O&M', unit: 'EUR/MWh_e', step: 0.25, v: false,
        help: 'Non-fuel running costs: limestone, ash disposal, wear. Excluded from the clean dark spread by convention.' },
    ],
  },
  {
    id: 'gas', title: 'Gas unit', open: true,
    fields: [
      { k: 'gasEffPct', label: 'Efficiency (net)', unit: '%', step: 0.5, v: true,
        help: '~50% for an older CCGT, 55-58% for a modern one, ~38% for an open-cycle peaker.' },
      { k: 'gasEffOnNcv', label: 'Efficiency is on net (NCV) basis', type: 'bool', v: true,
        help: 'Plant efficiencies are normally quoted net (LHV) but TTF is priced gross (HHV). On: converts TTF to a net basis. Off: treats them as the same basis, as many quick models do.' },
      { k: 'gcvToNcv', label: 'NCV / GCV ratio', unit: '', step: 0.001, v: true,
        dependsOn: 'gasEffOnNcv',
        help: 'Net heat per unit of gross heat for natural gas, about 0.901.' },
      { k: 'gasTransportEur', label: 'Gas transport / exit fee', unit: 'EUR/MWh', step: 0.1, v: false,
        help: 'Grid exit and capacity charges from the hub to the plant.' },
      { k: 'gasEf', label: 'Emission factor', unit: 'tCO2/MWh_th', step: 0.001, v: true,
        help: 'IPCC default for natural gas: 56.1 kg/GJ = 0.202 t per MWh of net heat.' },
      { k: 'gasVom', label: 'Variable O&M', unit: 'EUR/MWh_e', step: 0.25, v: false },
    ],
  },
];

const DEFAULTS = {
  api2Usd: 100, eurusd: 1.15, ttf: 35, eua: 75, power: 90,
  coalEffPct: 38, coalKcal: 6000, coalLogisticsEur: 3.5, coalEf: 0.341, coalVom: 4,
  gasEffPct: 55, gasEffOnNcv: true, gcvToNcv: 0.901, gasTransportEur: 0, gasEf: 0.202, gasVom: 2,
};

/* Plant pairs: each preset only touches the efficiencies and O&M. */
const PRESETS = {
  typical: { label: 'Typical: 38% coal vs 55% CCGT',
    p: { coalEffPct: 38, gasEffPct: 55, coalVom: 4, gasVom: 2 } },
  old:     { label: 'Old fleet: 33% coal vs 49% CCGT',
    p: { coalEffPct: 33, gasEffPct: 49, coalVom: 5, gasVom: 2.5 } },
  modern:  { label: 'Modern: 46% supercritical vs 58% CCGT',
    p: { coalEffPct: 46, gasEffPct: 58, coalVom: 3.5, gasVom: 1.75 } },
  peaker:  { label: 'Peaking: 38% coal vs 38% OCGT',
    p: { coalEffPct: 38, gasEffPct: 38, coalVom: 4, gasVom: 4 } },
  sheet:   { label: 'Quick model: 35% / 55%, no O&M, gross basis',
    p: { coalEffPct: 35, gasEffPct: 55, coalVom: 0, gasVom: 0, gasEffOnNcv: false,
         coalLogisticsEur: 0 } },
};

/* Sensitivities for the tornado: how much each input moves the coal-gas gap. */
const TORNADO = [
  { key: 'ttf', label: 'TTF', unit: 'EUR/MWh', delta: 5 },
  { key: 'api2Usd', label: 'API2', unit: '$/t', delta: 10 },
  { key: 'eua', label: 'EUA', unit: 'EUR/t', delta: 10 },
  { key: 'gasEffPct', label: 'Gas efficiency', unit: 'pts', delta: 3 },
  { key: 'coalEffPct', label: 'Coal efficiency', unit: 'pts', delta: 3 },
  { key: 'eurusd', label: 'EUR/USD', unit: '', delta: 0.05 },
];

if (typeof module !== 'undefined') {
  module.exports = { SCHEMA, DEFAULTS, PRESETS, TORNADO };
}
