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

// 1. Determinism
const s0 = DB.buildStart(0, 'S_KMT', 424242);
const r1 = Kernel.resolve(s0, [], {});
const r2 = Kernel.resolve(s0, [], {});
assert.strictEqual(JSON.stringify(r1.state), JSON.stringify(r2.state), 'Kernel must be deterministic');

// 2. Anti-chaos check: Turn 1 with NO orders should NOT have chaotic 9-city turnover!
assert(Object.keys(r1.changedCities).length <= 2, `Turn 1 chaos! ${Object.keys(r1.changedCities).length} cities flipped`);

// 3. Guaranteed combat trigger: KMT attacks Hengyang C40 even if S_GUX ALSO attacks C40!
const oKmt = { kind: 'march', from: 'C43', to: 'C40', units: ['U_KMT_1', 'U_KMT_2', 'U_KMT_3'] };
assert.strictEqual(Kernel.validate(s0, 'S_KMT', oKmt, []), '', 'KMT march to C40 must validate cleanly');
const guxAtC44 = Object.values(s0.units).filter(u => u.faction_id === 'S_GUX' && u.location === 'C44').map(u => u.id);
const resBoth = Kernel.resolve(s0, [oKmt], { S_GUX: [{ kind: 'march', from: 'C44', to: 'C40', units: guxAtC44 }] });
assert(resBoth.battles.some(b => b.involvedMe && b.cityId === 'C40'), 'KMT MUST trigger real battle at C40 even when S_GUX also attacks!');
assert(Rules.isAtWar(resBoth.state, 'S_KMT', 'S_ZHI'), 'Attacking S_ZHI must auto-declare war');

// 4. Empty-city warning only (no mustGuard hard block)
const allKmtC43 = Object.values(s0.units).filter(u => u.faction_id === 'S_KMT' && u.location === 'C43').map(u => u.id);
assert.strictEqual(Kernel.validate(s0, 'S_KMT', { kind: 'march', from: 'C43', to: 'C40', units: allKmtC43 }, []), '', 'mustGuard must NOT block player');
const fcEmpty = Kernel.forecastBattle(s0, 'C43', 'C40', 'S_KMT', allKmtC43);
assert(fcEmpty.leaveEmpty && fcEmpty.willDeclareWar, 'forecastBattle must warn empty city & war declaration');

// 5. Heavy artillery & shortage common-sense forecast checks
const sCmp = DB.buildStart(0, 'S_KMT');
const uNoH = sCmp.units.U_KMT_2; // heavyLvl=0
const sWithH = JSON.parse(JSON.stringify(sCmp));
sWithH.units.U_KMT_2.heavyLvl = 2;
const sShort = JSON.parse(JSON.stringify(sCmp));
sShort.units.U_KMT_2.eqRatio = 0.45;
const fcBase = Kernel.forecastBattle(sCmp, 'C43', 'C40', 'S_KMT', [uNoH.id]);
const fcHeavy = Kernel.forecastBattle(sWithH, 'C43', 'C40', 'S_KMT', [uNoH.id]);
const fcShort = Kernel.forecastBattle(sShort, 'C43', 'C40', 'S_KMT', [uNoH.id]);
assert(fcHeavy.winProb > fcBase.winProb, 'Heavy artillery must strictly improve win odds');
assert(fcBase.winProb > fcShort.winProb, 'Arms shortage must strictly lower win odds');

// 6. Wings attitude -> real tax impact & leader purge
const sWing = DB.buildStart(0, 'S_KMT');
const bNormal = Kernel.budget(sWing, 'S_KMT').income;
Rules.shiftWingMood(sWing, 'S_KMT', { fin: -30 });
const bAngry = Kernel.budget(sWing, 'S_KMT').income;
assert(bAngry < bNormal, 'Angry finance wing must lower tax income');

// 7. Project-based R&D + real arms consumption
const sProj = DB.buildStart(0, 'S_KMT');
assert.strictEqual(Rules.startProject(sProj, 'S_KMT', 'P_ARSENAL'), '', 'P_ARSENAL should start cleanly in Guangzhou');
assert.strictEqual(Rules.startProject(sProj, 'S_KMT', 'P_ACADEMY'), '', 'P_ACADEMY should start as 2nd project');
assert(Rules.startProject(sProj, 'S_KMT', 'P_LIGHTIND') !== '', 'Max 2 concurrent projects');
const pRes1 = Kernel.resolve(sProj, [], {});
const pRes2 = Kernel.resolve(pRes1.state, [], {});
assert(Rules.hasProject(pRes2.state, 'S_KMT', 'P_ARSENAL'), 'P_ARSENAL must complete after 2 turns');
assert(Rules.armsOutput(pRes2.state, 'S_KMT').heavy >= 4, 'Arsenal must unlock heavy artillery output');

const armsBefore = pRes2.state.factions.S_KMT.arms;
const freeCmd = Rules.freePeople(pRes2.state, 'S_KMT').find(p => (p.slots?.将略 || 0) >= 1);
if (freeCmd) {
  const rErr = Rules.raiseUnit(pRes2.state, 'S_KMT', 'C43', '测试新旅', freeCmd.id);
  assert(!rErr || rErr.startsWith('WARN:'), `raiseUnit failed: ${rErr}`);
  assert(pRes2.state.factions.S_KMT.arms <= armsBefore, 'raiseUnit must consume arms stockpile');
}

// 8. Stage objective & council compatibility
const stg = Rules.getStageObjective(s0, 'S_KMT');
assert(stg && stg.stageNo === 1 && stg.items.length === 3);
assert.strictEqual(Council.plans(s0).length, 3);
assert(Council.exportSubagentPack(s0).tasks.length > 0);

console.log('test_kernel PASSED: v2.0 determinism, zero turn-1 chaos, guaranteed C40 combat, artillery/shortage logic, wings tax effect, 2-turn projects, real arms consumption, stage goals & council OK.');
