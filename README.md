# Gas-Coal Switching

Which plant runs first in Europe, coal or gas, and the TTF, carbon and coal
prices at which that flips. Self-contained web pages: no server, no install,
no network.

| Page | What it shows |
|---|---|
| `index.html` | **The model.** Coal and gas SRMC side by side, the switching TTF, EUA and API2, clean dark and spark spreads, a TTF × EUA heatmap, a sensitivity tornado and switching prices for a whole fleet of plant efficiencies. |
| `baseload.html` | **Forward-curve dashboard against baseload power.** Clean dark vs clean spark spread month by month, power against fuel + carbon costs, and TTF against the switching TTF. |
| `peak.html` | The same against peakload power. |

Both dashboards also show the **month-ahead history**, daily, with 6M / 1Y / 2Y / All ranges: historical clean dark and spark spreads, power against fuel and carbon costs, and TTF against the switching TTF.

Double-click any of them. Each file is self-contained, so you can email it or
drop it on a share.

```
node build.js     rebuild the three pages from the sources
node check.js     run the engine assertions
node serve.js     local preview on http://localhost:8138
```

## Prices

Default prices and the dashboards' curve are **illustrative round numbers,
not market data**. Type your own into the model, or pull live ones from a
Bloomberg Terminal (below).

### Live prices from Bloomberg

With a logged-in Bloomberg Terminal on the same machine:

```
pip install --index-url=https://blpapi.bloomberg.com/repository/releases/python/simple/ blpapi
python tools/bloomberg_prices.py
```

This pulls the 36-month curve (EUA, API2, TTF, German baseload and peak,
EUR/USD) and the daily month-ahead history since 2020 (`--history-from` to change it) and writes `out/index.html`, `out/baseload.html` and `out/peak.html`
with it filled in, then opens them. `out/` is git-ignored: Bloomberg data is
licensed to the Terminal user and must not be committed or published.

## The maths in one screen

```
coal heat per tonne  = kcal/kg × 4.1868 / 3600            (6,000 NAR → 6.978 MWh/t)
coal at plant        = (API2 ÷ EURUSD + logistics) ÷ heat per tonne      EUR/MWh_th
gas at plant         = (TTF + transport) ÷ 0.901                      EUR/MWh_th net
SRMC                 = fuel ÷ η  +  EUA × emission factor ÷ η  +  variable O&M
clean dark / spark   = power − (fuel + carbon)                      (no O&M, by convention)
switching EUA        = Δ fuel cost ÷ Δ carbon intensity     = cost of the CO2 saved
```

TTF trades on **gross** calorific value; plant efficiencies are **net**. The
0.901 step corrects for that, and skipping it understates gas costs by about
11%. A toggle turns it off so the model can match a quick spreadsheet that
ignores it. `check.js` reproduces such a spreadsheet to within 0.003 EUR/MWh.
The full write-up is in the Methodology tab.

## Files

| | |
|---|---|
| `engine.js` | pure calculation, no DOM: `compute`, `switchTtf`, `switchEua`, `switchApi2`, `gapGrid`, `fleetTable`, `tornado` |
| `params.js` | input schema, defaults and plant presets |
| `ui.js` | the model page: inputs, results, charts, share links |
| `dash.js` | the curve dashboards |
| `demo-curve.js` | the illustrative curve the dashboards ship with |
| `template.html`, `dashboard.html`, `style.css`, `methodology.html` | page shells and content |
| `tools/bloomberg_prices.py` | live prices from a Bloomberg Terminal, written to `out/` |

Edit the sources, then `node build.js`. Editing the built pages directly
gets overwritten on the next build.

## Conventions

- **Amber dots mark typical values**, not verified ones: O&M, logistics and
  transport costs vary by plant. Replace them with your own.
- **Share scenario** puts every changed input into the URL, so a colleague
  opens exactly the case you were looking at.

## Known limits

One coal unit against one gas unit. No start-up costs, part-load efficiency,
must-run heat, national carbon floors or capacity payments. Real fleets switch
over a band of prices, not at one point; the fleet table shows how wide it is.

## Licence

MIT
