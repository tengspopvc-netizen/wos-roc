const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = { console, Math, Object, Array, JSON, Date, Number, String, Set, Map, RegExp, globalThis: {} };
ctx.globalThis = ctx;
for (const f of ['data.js', 'art.js', 'rules.js', 'kernel.js', 'council.js', 'stories.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx, { filename: f });
}

const { DB, Rules, Kernel, Council } = ctx;

// 1. Determinism test
const s0 = DB.buildStart(0, 'S_KMT', 424242);
const r1 = Kernel.resolve(s0, [], {});
const r2 = Kernel.resolve(s0, [], {});
assert.strictEqual(JSON.stringify(r1.state), JSON.stringify(r2.state), 'Kernel must be 100% deterministic');

// 2. Multi-level Railway construction & 2-hop strategic rail express transit
const sRail = DB.buildStart(16, 'S_KMT');
sRail.factions.S_KMT.silver = 50000;
sRail.factions.S_KMT.techs.push('T_TRA1', 'T_TRA2', 'T_TRA3');
// Ensure controlled corridor C25-C26-C27-C28 all level >= 2
['C25','C26','C27','C28'].forEach(c => sRail.cities[c].owner = 'S_KMT');
const reach25 = Kernel.reachableTargets(sRail, 'S_KMT', 'C25');
assert(reach25.some(x => x.to === 'C28' && x.mode === 'rail_express'), 'Must allow 2-3 hop strategic railway transit along level>=2 rails');
// Build rail on C43-C46 (Haikou-Guangzhou)
const sK = DB.buildStart(0, 'S_KMT');
sK.factions.S_KMT.silver = 50000;
sK.factions.S_KMT.techs.push('T_TRA1');
assert.strictEqual(Rules.railLevel(sK, 'C43', 'C46'), 0);
assert.strictEqual(Rules.buildRail(sK, 'S_KMT', 'C43', 'C46'), '');
assert.strictEqual(Rules.railLevel(sK, 'C43', 'C46'), 1);

// 3. Politics Policy, Bonds, Inflation, Currency
assert.strictEqual(Rules.setPolicy(sK, 'S_KMT', 'land', '二五减租'), '');
assert.strictEqual(sK.factions.S_KMT.policies.land, '二五减租');
const bBefore = sK.factions.S_KMT.debt;
assert.strictEqual(Rules.issueBond(sK, 'S_KMT'), '');
assert.strictEqual(sK.factions.S_KMT.debt, bBefore + 5000);
assert.strictEqual(Rules.repayBond(sK, 'S_KMT'), '');
assert.strictEqual(sK.factions.S_KMT.debt, bBefore);

// 4. Tech tree selection, boost & completion
sK.factions.S_KMT.silver = 30000;
assert.strictEqual(Rules.selectTech(sK, 'S_KMT', 'T_MIL1'), '');
const br1 = Rules.boostTech(sK, 'S_KMT');
assert.strictEqual(br1.err, '');
assert(sK.factions.S_KMT.techProg >= 22 || sK.factions.S_KMT.techs.includes('T_MIL1'));
// Advance turn so research finishes naturally
const resTech = Kernel.resolve(sK, [], {});
assert(resTech.state.factions.S_KMT.techs.includes('T_MIL1'), 'Research must complete after boost + quarterly RP');

// 5. 4-tier Unit Upgrade, Tactical Attachment (重机枪连/骑兵侦察营), Doctrine Gear, Home City, Academy Officer
const u0 = Object.values(sK.units).find(u => u.faction_id === 'S_KMT' && u.tier === 2);
assert(u0, 'Must have a tier-2 KMT unit');
u0.xp = 80;
assert.strictEqual(Rules.upgradeUnit(sK, 'S_KMT', u0.id), '');
assert.strictEqual(u0.tier, 3, 'Tier 2 must upgrade to Tier 3 调整师');
assert.strictEqual(u0.capacity, 10000);
u0.attachments = [];
assert.strictEqual(Rules.equipUnit(sK, 'S_KMT', u0.id, 0, '重机枪连'), '');
assert.strictEqual(Rules.equipUnit(sK, 'S_KMT', u0.id, 1, '骑兵侦察营'), '每部每季仅可加装一次');
u0.attachment_turn = -1;
assert.strictEqual(Rules.equipUnit(sK, 'S_KMT', u0.id, 1, '骑兵侦察营'), '');
assert.strictEqual(Rules.homeStatus(sK, u0), 'local');
const offRes = Rules.commissionOfficer(sK, 'S_KMT', 'C43');
assert.strictEqual(offRes.err, '');
assert(offRes.person && offRes.person.slots.将略 >= 2);

// 6. 25-unit cap enforcement
const sCap = DB.buildStart(0, 'S_KMT');
sCap.factions.S_KMT.silver = 999999;
sCap.cities.C43.reserve = 500000;
let added = 0;
while (Object.values(sCap.units).filter(u => u.faction_id === 'S_KMT').length < 25) {
  const free = Rules.freePeople(sCap, 'S_KMT').find(p => (p.slots?.将略 || 0) >= 1) || Rules.commissionOfficer(sCap, 'S_KMT', 'C43').person;
  if (!free) {
    // Allow synthetic officer past per-turn academy limit for cap test
    sCap.factions.S_KMT.academyCount = 0;
    const g = Rules.commissionOfficer(sCap, 'S_KMT', 'C43').person;
    assert.strictEqual(Rules.raiseUnit(sCap, 'S_KMT', 'C43', g.id, 2000, 1), '');
  } else {
    assert.strictEqual(Rules.raiseUnit(sCap, 'S_KMT', 'C43', free.id, 2000, 1), '');
  }
  added++;
  assert(added < 30);
}
sCap.factions.S_KMT.academyCount = 0;
const extraG = Rules.commissionOfficer(sCap, 'S_KMT', 'C43').person;
assert(Rules.raiseUnit(sCap, 'S_KMT', 'C43', extraG.id, 2000, 1).includes('25'), 'Must enforce 25-unit cap');

// 7. 5v5 Combat Frontage check
const sevenUnits = Object.values(sCap.units).filter(u => u.faction_id === 'S_KMT').slice(0, 7);
const split = Kernel.splitFrontage(sCap, sevenUnits);
assert.strictEqual(split.vanguard.length, 5, 'Combat width must be 5');
assert.strictEqual(split.reserve.length, 2, 'Remaining 2 must be in reserve');

// 8. Foreign footholdLost invariant + changedCities tracking
const sFor = DB.buildStart(0, 'S_KMT');
sFor.cities.C13.owner = 'S_KMT';
sFor.units.U_TEST_1 = {
  id: 'U_TEST_1', name: '测试教导师', faction_id: 'S_KMT', location: 'C13', homeCity: 'C13', tier: 4,
  soldiers: 50000, capacity: 50000, xp: 95, commander: 'H001', deputy: null,
  doctrineGear: '德械', attachments: ['重机枪连','山野炮兵营'], muster_turn: -1, attachment_turn: -1, short: false, campaign_seasons: 0
};
sFor.units.U_TEST_GAR = {
  id: 'U_TEST_GAR', name: '济南守备旅', faction_id: 'S_KMT', location: 'C13', homeCity: 'C13', tier: 2,
  soldiers: 5000, capacity: 6000, xp: 60, commander: 'H002', deputy: null,
  doctrineGear: null, attachments: [], muster_turn: -1, attachment_turn: -1, short: false, campaign_seasons: 0
};
for (const u of Object.values(sFor.units)) if (u.faction_id === 'F_DE') delete sFor.units[u.id];
const afterDE = Kernel.resolve(sFor, [{ kind: 'march', from: 'C13', to: 'F05', units: ['U_TEST_1'] }], {});
assert.strictEqual(afterDE.state.cities.F05.owner, 'S_KMT');
assert.strictEqual(afterDE.changedCities.F05.to, 'S_KMT', 'changedCities must track F05 capture');
assert.strictEqual(afterDE.state.factions.F_DE.footholdLost, true);
assert.strictEqual(afterDE.state.factions.F_DE.eliminated, false);
assert.strictEqual(Object.values(afterDE.state.units).filter(u => u.faction_id === 'F_DE').length, 0);
assert.strictEqual(Kernel.validate(afterDE.state, 'S_KMT', { kind: 'diplomacy', to: 'F_DE', action: '通电交好', text: '仍愿通商' }), '');

console.log('test_kernel PASSED: determinism, rail building/express, politics/bonds, tech tree, 4-tier upgrade, attachments, 25-unit cap, 5v5 frontage, footholdLost, and changedCities OK.');
