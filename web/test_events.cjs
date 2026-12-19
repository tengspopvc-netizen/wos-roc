const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = { console, Math, Object, Array, JSON, Date, Number, String, Set, Map, RegExp, globalThis: {} };
ctx.globalThis = ctx;
for (const f of ['data.js', 'art.js', 'rules.js', 'kernel.js', 'council.js', 'stories.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx, { filename: f });
}

const { DB, Stories, Rules } = ctx;
assert(Stories.KMT_EVENTS.length >= 22, `Expected >=22 KMT events, got ${Stories.KMT_EVENTS.length}`);

// Check all 83 quarters return valid event card and options apply cleanly
for (let t = 0; t <= DB.MAX_T; t++) {
  const s = DB.buildStart(t, 'S_KMT');
  const evt = Stories.getTurnEvent(s);
  assert(evt && evt.title && Array.isArray(evt.opts) && evt.opts.length >= 2, `Bad event at t=${t}`);
  for (let i = 0; i < evt.opts.length; i++) {
    const clone = JSON.parse(JSON.stringify(s));
    const sum = Stories.chooseEvent(clone, evt, i);
    assert(typeof sum === 'string' && !sum.includes('NaN'), `NaN in event ${evt.id} opt ${i}: ${sum}`);
  }
}

// Verify 北伐誓师 genuinely declares war on S_ZHI & S_SUN
const sBF = DB.buildStart(6, 'S_KMT');
const bfEvt = Stories.KMT_EVENTS.find(e => e.id === 'KMT_05');
Stories.chooseEvent(sBF, bfEvt, 0);
assert(Rules.isAtWar(sBF, 'S_KMT', 'S_ZHI') && Rules.isAtWar(sBF, 'S_KMT', 'S_SUN'), 'Northern Expedition event must declare war!');

// Verify 东北易帜 genuinely vassalizes S_FENG
const sNE = DB.buildStart(14, 'S_KMT');
const neEvt = Stories.KMT_EVENTS.find(e => e.id === 'KMT_09');
Stories.chooseEvent(sNE, neEvt, 0);
assert.strictEqual(sNE.factions.S_FENG.vassalOf, 'S_KMT', 'Northeast Flag Replacement must vassalize S_FENG!');

// Verify dynamic wing crisis event fires when a wing mood < 35
const sCris = DB.buildStart(2, 'S_KMT');
Rules.shiftWingMood(sCris, 'S_KMT', { local: -40 });
const cEvt = Stories.getTurnEvent(sCris);
assert.strictEqual(cEvt.layer, '派系危机急电', `Expected wing crisis telegram, got ${cEvt.layer}`);

console.log(`test_events PASSED: v2.0 ${Stories.KMT_EVENTS.length} KMT events, all 83 quarters clean, war/vassal/wing-crisis verified.`);
