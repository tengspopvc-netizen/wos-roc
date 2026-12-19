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
assert.strictEqual(DB.VERSION, '1.0', 'DB.VERSION must be 1.0');
assert(DB.imgP instanceof Set && DB.imgP.size >= 72, `Expected >=72 indexed portraits, got ${DB.imgP?.size}`);
assert(DB.imgC instanceof Set && DB.imgC.size >= 17, `Expected >=17 indexed cities, got ${DB.imgC?.size}`);
assert.strictEqual(Object.keys(DB.sites).length, 56);
assert.strictEqual(Object.keys(DB.sites).filter(k => k.startsWith('C')).length, 50);
assert.strictEqual(Object.keys(DB.sites).filter(k => k.startsWith('F')).length, 6);
assert(Object.keys(DB.peopleMeta).length >= 430, `Expected >=430 unique figures, got ${Object.keys(DB.peopleMeta).length}`);

// Verify river removal & Haikou-Guangzhou link
assert(!DB.atlas.includes('id="rivers"'), 'Atlas SVG must NOT contain <g id="rivers">');
assert(DB.atlas.includes('id="frontiers"'), 'Atlas SVG must contain organic #frontiers');
assert(DB.atlas.includes('id="landlinks"'), 'Atlas SVG must contain dynamic #landlinks');
assert(DB.atlas.includes('id="fx"'), 'Atlas SVG must contain #fx capture layer');
assert(Kernel.roadBetween('C43', 'C46'), 'Guangzhou (C43) and Haikou (C46) must be connected by land-ferry road');
assert(!Kernel.roadBetween('C22', 'C24'), 'Unrealistic trans-Qiangtang C22-C24 shortcut must be removed');

// Verify Art & Glossary coverage
for (const sid of Object.keys(DB.sites)) {
  assert(Art.citySVG(sid).startsWith('<svg'), `Missing citySVG for ${sid}`);
}
for (const pid of Object.keys(DB.peopleMeta).slice(0, 50)) {
  assert(Art.personSVG(DB.peopleMeta[pid]).startsWith('<svg'), `Missing personSVG for ${pid}`);
}
assert(Object.keys(Glossary.DICT).length >= 75, `Expected >=75 glossary terms, got ${Object.keys(Glossary.DICT).length}`);
assert.strictEqual(Glossary.HANDBOOK.length, 5, 'Must have 5 handbook chapters');

// Check all 83 quarters t=0..82
for (let t = 0; t <= DB.MAX_T; t++) {
  const s = DB.buildStart(t, 'S_KMT');
  assert.strictEqual(Object.keys(s.cities).length, 56, `t=${t} missing cities`);
  for (const [cid, c] of Object.entries(s.cities)) {
    assert(s.factions[c.owner] && !s.factions[c.owner].eliminated);
  }
  assert.strictEqual(s.factions.F_US.offmapOnly, true);
  assert.strictEqual(Object.values(s.cities).filter(c => c.owner === 'F_US').length, 0);
  assert.strictEqual(Object.values(s.units).filter(u => u.faction_id === 'F_US').length, 0);
  for (const f of Object.values(s.factions)) {
    if (!f.isForeign && !f.eliminated) {
      assert(f.capital && s.cities[f.capital].owner === f.id);
      const b = Kernel.budget(s, f.id);
      assert(Number.isFinite(b.net) && Number.isFinite(b.rp), `t=${t} ${f.id} NaN budget/rp`);
      const uCnt = Object.values(s.units).filter(u => u.faction_id === f.id).length;
      assert(uCnt <= Rules.unitCap(s, f.id), `t=${t} ${f.id} exceeds unitCap (${uCnt})`);
    }
    if (f.isForeign && f.footholdLost) {
      assert.strictEqual(f.eliminated, false);
      assert.strictEqual(Object.values(s.units).filter(u => u.faction_id === f.id).length, 0);
    }
  }
  for (const u of Object.values(s.units)) {
    assert(u.homeCity && s.cities[u.homeCity], `t=${t} unit ${u.id} missing homeCity`);
    assert(u.tier >= 1 && u.tier <= 4, `t=${t} unit ${u.id} bad tier ${u.tier}`);
    if (u.commander) assert(s.people[u.commander].alive, `t=${t} dead commander ${u.commander}`);
  }
}

// Verify 1925 KMT dispersed 6 starting units across Guangzhou + Haikou
const s1925 = DB.buildStart(0, 'S_KMT');
const kmtU = Object.values(s1925.units).filter(u => u.faction_id === 'S_KMT');
assert.strictEqual(kmtU.length, 6, `Expected 6 KMT starting units in 1925, got ${kmtU.length}`);
assert(kmtU.some(u => u.location === 'C43') && kmtU.some(u => u.location === 'C46'), 'KMT units must be dispersed between Guangzhou & Haikou');
assert.strictEqual(s1925.cities.F01.owner, 'F_JP');
assert.strictEqual(s1925.cities.F06.owner, 'F_SU');

// Verify 1942 UK footholdLost & 1945 JP footholdLost
const s1942 = DB.buildStart(68, 'S_KMT');
assert.strictEqual(s1942.factions.F_UK.footholdLost, true);
assert.strictEqual(s1942.factions.F_UK.eliminated, false);
const s1945 = DB.buildStart(82, 'S_KMT');
assert.strictEqual(s1945.factions.F_JP.footholdLost, true);

console.log(`test_timeline PASSED: v${DB.VERSION}, 83 quarters, ${Object.keys(DB.peopleMeta).length} figures, 56 city SVGs, ${Object.keys(Glossary.DICT).length} glossary terms, no rivers, C43-C46 connected.`);
