/* Builds three self-contained pages from the sources:
     index.html     the switching model
     baseload.html  forward-curve dashboard against baseload power
     peak.html      forward-curve dashboard against peak power
   The dashboards embed the demo curve. tools/bloomberg_prices.py swaps in a
   live curve between the CURVE-START / CURVE-END markers and writes to out/.
   Usage:  node build.js                                                     */
const fs = require('fs');
const path = require('path');
const { demoCurve } = require('./demo-curve.js');

const dir = __dirname;
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
// strip the CommonJS export tails -- they throw in a browser
const strip = src => src.replace(/if \(typeof module !== 'undefined'\) \{[\s\S]*?\n\}/g, '')
  .replace(/if \(typeof module !== 'undefined'\) module\.exports = .*\n/g, '');

function inject(html, files) {
  files.forEach(f => {
    const marker = `/*<!--INJECT:${f}-->*/`;
    if (!html.includes(marker)) throw new Error('missing marker for ' + f);
    html = html.replace(marker, () => '\n' + strip(read(f)) + '\n');
  });
  return html;
}

function write(name, html) {
  const leftover = html.match(/<!--INJECT:[^>]+-->|<!--METHODOLOGY-->|__[A-Z]+__/g);
  if (leftover) { console.error(name + ' UNSUBSTITUTED: ' + leftover.join(', ')); process.exit(1); }
  if (/module\.exports/.test(html)) { console.error(name + ': module.exports leaked into bundle'); process.exit(1); }
  fs.writeFileSync(path.join(dir, name), html, 'utf8');
  console.log('built ' + name.padEnd(14) + (html.length / 1024).toFixed(1) + ' KB');
}

// --- the model -------------------------------------------------------------
let model = inject(read('template.html'), ['style.css', 'params.js', 'engine.js', 'ui.js']);
model = model.replace('<!--METHODOLOGY-->', () => read('methodology.html'));
write('index.html', model);

// --- the two dashboards ----------------------------------------------------
const curve = JSON.stringify(demoCurve());
[['baseload', 'Baseload'], ['peak', 'Peak']].forEach(([mode, name]) => {
  let html = inject(read('dashboard.html'), ['style.css', 'params.js', 'engine.js', 'dash.js']);
  html = html
    .replace(/__TITLE__/g, `${name} Switching Curve`)
    .replace(/__MODE__/g, mode)
    .replace(/__POWER__/g, name === 'Peak' ? 'Peakload' : 'Baseload')
    .replace(/__POWERLC__/g, name === 'Peak' ? 'peakload' : 'baseload')
    .replace(/__ONBASE__/g, mode === 'baseload' ? 'on' : '')
    .replace(/__ONPEAK__/g, mode === 'peak' ? 'on' : '')
    .replace('/*CURVE-START*/null/*CURVE-END*/', () => `/*CURVE-START*/${curve}/*CURVE-END*/`);
  write(mode + '.html', html);
});
