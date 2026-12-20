const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = { console, Math, Object, Array, JSON, Date, Number, String, Set, Map, RegExp, globalThis: {} };
ctx.globalThis = ctx;
for (const f of ['data.js', 'art.js', 'rules.js', 'kernel.js', 'council.js', 'stories.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx, { filename: f });
}

const { DB, Art, Glossary, Kernel, Rules } = ctx;
assert.strictEqual(DB.VERSION, '2.1', 'DB.VERSION must be 2.1');
assert(DB.imgP instanceof Set && DB.imgP.size >= 94, `Expected >=94 indexed portraits, got ${DB.imgP?.size}`);
assert(DB.imgC instanceof Set && DB.imgC.size >= 17, `Expected >=17 indexed cities, got ${DB.imgC?.size}`);
assert.strictEqual(DB.projects.length, 12, 'Must have 12 historical projects');
assert.strictEqual(Object.keys(DB.sites).length, 56);
assert(Object.keys(DB.peopleMeta).length >= 430);
assert(!DB.atlas.includes('id="rivers"'), 'Atlas SVG must NOT contain rivers');
assert(DB.atlas.includes('id="arrows"'), 'Atlas SVG must contain <g id="arrows">');
assert(DB.atlas.includes('id="arr-atk"'), 'Atlas SVG must contain arrow markers');
assert(Kernel.roadBetween('C43', 'C46'), 'C43-C46 must be connected');
assert(Object.keys(Glossary.DICT).length >= 80);
assert.strictEqual(Glossary.HANDBOOK.length, 4);

for (let t = 0; t <= DB.MAX_T; t++) {
  const s = DB.buildStart(t, 'S_KMT');
  assert.strictEqual(Object.keys(s.cities).length, 56, `t=${t} missing cities`);
  assert(s.wars && typeof s.wars === 'object', `t=${t} missing wars`);
  assert(Array.isArray(s.factions.S_KMT.wings) && s.factions.S_KMT.wings.length >= 3, `t=${t} KMT missing wings`);
  for (const [fid, fac] of Object.entries(s.factions)) {
    if (fac.isForeign || fac.eliminated) continue;
    for (const w of Rules.wingSummary(s, fid)) {
      assert(w.headcount >= 1, `t=${t} ${fid} has 0-member ghost wing ${w.name}`);
    }
  }
  for (const [cid, c] of Object.entries(s.cities)) {
    assert(s.factions[c.owner], `t=${t} invalid owner ${c.owner} at ${cid}`);
  }
}
console.log(`test_timeline PASSED: v2.1, 83 quarters, ${DB.projects.length} projects, zero ghost wings, arrow layer OK, imgP=${DB.imgP.size}, imgC=${DB.imgC.size}`);
