#!/usr/bin/env node
// Checks assets/js/card-fx.js (Solo Table intended text + steps) against card-data.js.
// Each fx entry stores "src", a hash of the card's printed text when its steps were written.
//   node tools/check-card-fx.js            list cards whose text changed, or that have no steps
//   node tools/check-card-fx.js --stamp 336 137   mark those cards as up to date (after re-drafting them)
//   node tools/check-card-fx.js --stamp all       mark every card as up to date
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const fxPath = path.join(root, 'assets/js/card-fx.js');
global.window = {};
require(path.join(root, 'assets/js/card-data.js'));
require(fxPath);
const cards = window.RC_CARDS, fx = window.RC_CARD_FX;

// Same as textHash in assets/js/goldfish.js.
function textHash(t) {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return ('0000000' + h.toString(16)).slice(-8);
}

const args = process.argv.slice(2);
if (args[0] === '--stamp') {
  const all = args[1] === 'all', want = new Set(args.slice(1));
  let src = fs.readFileSync(fxPath, 'utf8'), n = 0;
  for (const c of cards) {
    const key = String(c.number), e = fx[key];
    if (!e || !(all || want.has(key))) continue;
    e.src = textHash(c.text);
    const re = new RegExp('^(\\s*)"' + key + '": \\{.*?\\}(,?)$', 'm');
    if (!re.test(src)) { console.error('Could not find the line for #' + key); process.exitCode = 1; continue; }
    src = src.replace(re, (m, ind, comma) => ind + JSON.stringify(key) + ': ' + JSON.stringify(e) + comma);
    n++;
  }
  fs.writeFileSync(fxPath, src);
  console.log('Stamped ' + n + ' card(s).');
} else {
  const stale = [], missing = [];
  for (const c of cards) {
    const e = fx[c.number];
    if (!e) missing.push(c);
    else if (e.src !== textHash(c.text)) stale.push(c);
  }
  for (const c of stale) console.log('changed  #' + c.number + ' ' + c.name);
  for (const c of missing) console.log('no steps #' + c.number + ' ' + c.name);
  console.log(stale.length + ' changed, ' + missing.length + ' without steps, ' + (cards.length - stale.length - missing.length) + ' up to date.');
  if (stale.length || missing.length) process.exitCode = 1;
}
