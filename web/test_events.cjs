const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = { console, Math, Object, Array, JSON, Date, Number, String, Set, Map, RegExp, globalThis: {} };
ctx.globalThis = ctx;
for (const f of ['data.js', 'art.js', 'rules.js', 'kernel.js', 'council.js', 'stories.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx, { filename: f });
}

const { DB, Stories } = ctx;
assert(Stories.FACTION_EVENTS.S_KMT.length >= 22, `Expected >=22 KMT events, got ${Stories.FACTION_EVENTS.S_KMT.length}`);

// Verify all 83 quarters return valid event card and every option applies cleanly without NaN
for (let t = 0; t <= DB.MAX_T; t++) {
  const s = DB.buildStart(t, 'S_KMT');
  const evt = Stories.getTurnEvent(s);
  assert(evt && evt.title && Array.isArray(evt.opts) && evt.opts.length >= 2, `Bad event at t=${t}`);
  for (let i = 0; i < evt.opts.length; i++) {
    const clone = JSON.parse(JSON.stringify(s));
    const msg = Stories.chooseEvent(clone, evt, i);
    assert(typeof msg === 'string' && msg.length > 0);
    const f = clone.factions.S_KMT;
    assert(Number.isFinite(f.silver) && f.silver >= 0);
    assert(Number.isFinite(f.nationalism) && f.nationalism >= 10 && f.nationalism <= 100);
    assert(Number.isFinite(f.legitimacy) && f.legitimacy >= 10 && f.legitimacy <= 100);
    assert(Number.isFinite(f.inflation) && f.inflation >= 0 && f.inflation <= 80);
  }
}

// Verify every single KMT event & all other faction chains apply cleanly (both options!)
for (const fid of Object.keys(Stories.FACTION_EVENTS)) {
  const s = DB.buildStart(fid === 'S_CPC' ? 12 : 0, fid);
  for (const e of Stories.FACTION_EVENTS[fid]) {
    for (let oi = 0; oi < e.opts.length; oi++) {
      const clone = JSON.parse(JSON.stringify(s));
      const msg = Stories.chooseEvent(clone, e, oi);
      assert(msg.length > 0, `Empty summary on ${e.id} opt ${oi}`);
    }
  }
}

console.log(`test_events PASSED: ${Stories.ERA_EVENTS.length} era events, ${Stories.DYNAMIC_EVENTS.length} dynamic events, ${Stories.FACTION_EVENTS.S_KMT.length} KMT events, ${Object.keys(Stories.FACTION_EVENTS).length} faction chains verified.`);
