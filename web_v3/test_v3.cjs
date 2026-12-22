'use strict';
const assert = require('node:assert/strict');
globalThis.window = globalThis;
require('../web/data.js');
require('./data_v3.js');
require('./engine_v3.js');

const D = globalThis.V3Data;
const E = globalThis.V3Engine;

// 1. Scenario invariants
const s = D.buildScenario1925('S_KMT', 19250101);
assert.equal(Object.keys(s.cities).length, 56, 'should have 56 cities');
assert.equal(Object.keys(s.factions).length, 18, 'should have 18 active 1925 factions');
assert.equal(s.turn, 0);
assert.equal(s.playerFid, 'S_KMT');
const kmt = s.factions.S_KMT;
const kmtUnits = kmt.generals.map(id => s.generals[id]);
console.log('KMT starting lineup:', kmtUnits.map(g => `${g.name}:${g.unitType}:Lv${g.lv}`).join(', '));
assert.ok(kmtUnits.some(g => g.unitType === 'infantry'), 'KMT has infantry');
assert.ok(kmtUnits.some(g => g.unitType === 'cavalry'), 'KMT has cavalry');
assert.ok(kmtUnits.some(g => g.unitType === 'artillery'), 'KMT has artillery');
assert.equal(kmtUnits[0].isCommander, true, 'first KMT leader is commander');
assert.equal(kmtUnits[0].loyalty, 200, 'commander loyalty is 200');
assert.equal(E.fireGeneral(s, 'S_KMT', kmtUnits[0].id).ok, false, 'commander cannot be fired');

// Sync AP from stats
const st0 = E.calcStats(s, 'S_KMT');
kmt.ap = st0.maxAp;
kmt.maxAp = st0.maxAp;
console.log('KMT turn0 stats:', { cities: st0.cities, pol: st0.pol, maxAp: st0.maxAp, income: st0.income, net: st0.net, supplyMax: st0.supplyMax });
assert.ok(st0.maxAp >= 2 && st0.maxAp <= 10, 'AP within [2,10]');

// Warlord minAp = 4
const jinSt = E.calcStats(s, 'S_JIN');
assert.ok(jinSt.maxAp >= 4, 'warlord policy enforces minAp >= 4');

// 2. City actions: invest, security, build, demolish
const gz = 'C43';
const beforeTrade = s.cities[gz].trade;
const beforeAp = kmt.ap;
const inv = E.doInvest(s, 'S_KMT', gz);
assert.equal(inv.ok, true, inv.msg);
assert.ok(s.cities[gz].trade > beforeTrade);
assert.equal(kmt.ap, beforeAp - 1);

const sec = E.doSecurity(s, 'S_KMT', gz);
assert.equal(sec.ok, true, sec.msg);
assert.ok(s.cities[gz].security >= 80);

// 广州 starts with 3 buildings (academy, factory, gov_office) -> slot cap reached under party (3 slots)
assert.equal(E.buildStructure(s, 'S_KMT', gz, 'fort').ok, false, 'cannot exceed 3 slots');
assert.equal(E.demolishStructure(s, 'S_KMT', gz, 2).ok, true, 'can demolish building');
kmt.funds = 999;
kmt.ap = 5;
assert.equal(E.buildStructure(s, 'S_KMT', gz, 'fort').ok, true, 'can build fort after freeing slot');
// 骑兵学校 needs 产马 tag
assert.equal(E.canBuildInCity(s, 'S_KMT', 'C46', 'cav_school').ok, false, 'cav_school requires 产马');

// 3. Policy reform auto-advances via remaining AP at endTurn
assert.equal(E.startReform(s, 'S_KMT', 'power', 'demo').ok, true);
const r0 = kmt.reform;
assert.ok(r0 && r0.needed > 0);
kmt.ap = 4; // remaining AP speeds up reform
E.endTurn(s);
assert.equal(s.turn, 1);
assert.ok(!kmt.reform || kmt.reform.progress > 0, 'reform progressed at endTurn');
// Advance a couple more turns keeping AP unused so demo completes
for (let i = 0; i < 4; i++) E.endTurn(s);
assert.equal(s.factions.S_KMT.policies.power, 'demo', 'demo reform completed');
assert.equal(E.calcStats(s, 'S_KMT').maxSlots, 4, '宪政民主 unlocks 4 building slots');

// 4. Recruit, reinforce, change unit type
kmt.funds = 1000;
kmt.ap = 5;
const recRes = E.recruitUnit(s, 'S_KMT', 'C43', 'militia');
assert.equal(recRes.ok, true, recRes.msg);
const newG = s.generals[recRes.generalId];
newG.hp = 50;
assert.equal(E.reinforceUnit(s, 'S_KMT', newG.id).ok, true);
assert.equal(newG.hp, 100);
assert.equal(E.changeUnitType(s, 'S_KMT', newG.id, 'infantry').ok, true);
assert.equal(newG.unitType, 'infantry');

// 5. 6-slot 3-wing combat tests
const sB = D.buildScenario1925('S_KMT', 42);
const bTargets = E.attackableTargets(sB, 'S_KMT');
assert.ok(bTargets.includes('C40'), '衡阳 C40 should be adjacent & attackable from 广州');

const gIds = sB.factions.S_KMT.generals.slice(0, 6);
const form = E.autoFillFormation(sB, gIds);
// Put artillery in back row
const artG = gIds.find(id => sB.generals[id].unitType === 'artillery');
const artAutoSlot = Object.keys(form).find(k => form[k] === artG);
assert.ok(artG && ['LB', 'CB', 'RB'].includes(artAutoSlot || ''), 'artillery auto-placed in back row');

const battle = E.createBattle(sB, 'S_KMT', 'S_ZHI', 'C40', form);
// Verify artillery AoE hits all living enemy units
const enemyAlive = E.BATTLE_SLOTS.filter(sl => battle.def[sl] && battle.def[sl].alive).length;
// Force turn to artillery unit
const artSlot = E.BATTLE_SLOTS.find(sl => battle.atk[sl]?.id === artG);
battle.turnQueue.unshift({ side: 'atk', id: artG });
const actorArt = E.getCurrentActor(battle);
assert.equal(actorArt.unit.id, artG);
const artTargets = E.getValidTargets(battle, actorArt);
assert.equal(artTargets.length, enemyAlive, 'artillery can target ALL living enemies');
const artRes = E.executeAction(battle, 'shoot', artTargets[0]);
assert.equal(artRes.ok, true);
assert.equal(artRes.hits.length, enemyAlive, 'artillery shoot hits ALL living enemies');
assert.ok(artSlot);

// Verify wing blocking & flanking
const bWing = E.createBattle(sB, 'S_KMT', 'S_ZHI', 'C40');
// Manually set clear 1-front + 1-back on L wing, 1-front on C wing for def
bWing.def = { LF: null, CF: null, RF: null, LB: null, CB: null, RB: null };
bWing.atk = { LF: null, CF: null, RF: null, LB: null, CB: null, RB: null };
const mk = (id, name, slot, side, hp = 100) => ({
  id, name, factionId: side === 'atk' ? 'S_KMT' : 'S_ZHI', slot,
  unitType: 'infantry', unitName: '步兵', unitShort: '步', lv: 1,
  hp, maxHp: 100, morale: 3, maxMorale: 3, atk: 12, def: 10, fire: 8, ini: 10,
  isRanged: false, moraleHit: 0, skills: [], defending: false, alive: true, acted: false, dmgDealt: 0,
});
bWing.atk.LF = mk('A1', '甲1', 'LF', 'atk');
bWing.def.LF = mk('D1', '敌左前', 'LF', 'def');
bWing.def.CF = mk('D2', '敌中前', 'CF', 'def');
bWing.def.LB = mk('D3', '敌左后', 'LB', 'def');
assert.deepEqual(E.getValidTargets(bWing, { side: 'atk', slot: 'LF', unit: bWing.atk.LF }), ['LF'], 'must attack opposing wing front first');
// Kill D1 -> promoteBackRows slides D3 up to LF
bWing.def.LF.alive = false; bWing.def.LF.hp = 0;
E.promoteBackRows(bWing);
assert.equal(bWing.def.LF?.id, 'D3', 'back row promotes to front row when front falls');
assert.equal(bWing.def.LB, null);
// Kill D3 -> L wing empty -> can flank CF!
bWing.def.LF.alive = false; bWing.def.LF.hp = 0;
assert.deepEqual(E.getValidTargets(bWing, { side: 'atk', slot: 'LF', unit: bWing.atk.LF }), ['CF'], 'empty wing enables flanking CF');

// Verify defend halves damage & boosts morale
bWing.def.CF.morale = 2;
bWing.turnQueue = [{ side: 'def', id: 'D2' }];
const defRes = E.executeAction(bWing, 'defend');
assert.equal(defRes.ok, true);
assert.equal(bWing.def.CF.defending, true);
assert.equal(bWing.def.CF.morale, 3);

// Verify retreat keeps battle ended
const retBattle = E.createBattle(sB, 'S_KMT', 'S_ZHI', 'C40');
const firstActor = E.getCurrentActor(retBattle);
const retRes = E.executeAction(retBattle, 'retreat');
assert.equal(retRes.ok, true);
assert.equal(retBattle.retreated, true);
assert.equal(retBattle.winner, firstActor.side === 'atk' ? 'def' : 'atk');

// Verify 防御工事 absorbs 1 defeat!
const sFort = D.buildScenario1925('S_KMT', 77);
sFort.cities.C40.buildings = ['fort'];
const bFort = E.createBattle(sFort, 'S_KMT', 'S_ZHI', 'C40');
bFort.winner = 'atk';
const fRes = E.applyBattleResult(sFort, bFort);
assert.equal(fRes.fortBroken, true, 'fort should be broken');
assert.equal(fRes.captured, false, 'city should survive first defeat due to fort');
assert.equal(sFort.cities.C40.owner, 'S_ZHI');
assert.equal(sFort.cities.C40.buildings.includes('fort'), false);

// Second attack without fort captures city
const bCap = E.createBattle(sFort, 'S_KMT', 'S_ZHI', 'C40');
bCap.winner = 'atk';
const cRes = E.applyBattleResult(sFort, bCap);
assert.equal(cRes.captured, true, 'city captured after fort destroyed');
assert.equal(sFort.cities.C40.owner, 'S_KMT');

// 6. Auto-battle & 10-turn AI stability stress test
const sSim = D.buildScenario1925('S_KMT', 2026);
for (let t = 0; t < 10; t++) {
  E.endTurn(sSim);
  for (const fac of Object.values(sSim.factions)) {
    assert.ok(!Number.isNaN(fac.funds) && fac.funds >= 0, 'funds valid');
    assert.ok(!Number.isNaN(fac.ap) && fac.ap >= 0, 'AP valid');
  }
}
const bAuto = E.createBattle(sSim, 'S_KMT', 'S_ZHI', 'C40');
E.resolveAutoBattle(bAuto);
assert.ok(bAuto.winner === 'atk' || bAuto.winner === 'def', 'auto battle resolves');
const simRes = E.applyBattleResult(sSim, bAuto);
assert.equal(simRes.ok, true);

// 7. Diplomacy sanity check
const dRes = E.diplomacyAction(sSim, 'S_KMT', 'S_GUX', 'improve');
assert.equal(dRes.ok, true, dRes.msg);

console.log('ALL WOS-ROC v3.0 TESTS PASSED ✅');
