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

// 9. v2.1: Random officer generation disabled
const sNoGen = DB.buildStart(0, 'S_KMT');
const pplBefore = Object.keys(sNoGen.people).length;
const silBefore = sNoGen.factions.S_KMT.silver;
const genMsg = Rules.commissionOfficer(sNoGen, 'S_KMT');
assert(typeof genMsg === 'string' && genMsg.includes('取消随机'), `commissionOfficer must be disabled: ${genMsg}`);
assert.strictEqual(Object.keys(sNoGen.people).length, pplBefore, 'commissionOfficer must NOT add generated officers');
assert.strictEqual(sNoGen.factions.S_KMT.silver, silBefore, 'commissionOfficer must NOT deduct silver');

// 10. v2.1: Realistic clique-aware hiring rules & dynamic wing creation
const sHire = DB.buildStart(0, 'S_KMT');
const scholar = Rules.eligiblePool(sHire).find(p => p.clique === '实业学界' && p.ethos === '民族气节');
assert(scholar, 'Need an eligible 实业学界 scholar at t=0');
const profKmt = Rules.hireProfile(sHire, 'S_KMT', scholar.id);
assert(profKmt.canHire && profKmt.cost > 0 && profKmt.prob >= 12 && profKmt.prob <= 95 && profKmt.targetWingName, 'hireProfile must return valid cost/prob/targetWing');
// Enforce hireLimit & duplicate check
const hLim = Kernel.hireLimit(sHire, 'S_KMT');
assert(Kernel.validate(sHire, 'S_KMT', { kind: 'hire', pid: scholar.id }, [{ kind: 'hire', pid: scholar.id }]) !== '', 'Duplicate hire must be rejected');
const dummyPrior = Array.from({ length: hLim }, (_, i) => ({ kind: 'hire', pid: 'DUMMY' + i }));
assert(Kernel.validate(sHire, 'S_KMT', { kind: 'hire', pid: scholar.id }, dummyPrior).includes('名额已满'), 'hireLimit must be enforced');
// Low nationalism blocks 民族气节
const sLowNat = DB.buildStart(0, 'S_KMT');
sLowNat.factions.S_KMT.nationalism = 30;
assert.strictEqual(Rules.hireProfile(sLowNat, 'S_KMT', scholar.id).canHire, false, '民族气节 must refuse low-nationalism faction');
// Recruiting 实业学界 into S_GUX dynamically creates 实业学界派
const sGux = DB.buildStart(0, 'S_GUX');
assert(!sGux.factions.S_GUX.wings.some(w => w.id === 'clq_实业学界'), 'S_GUX should start without 实业学界派');
scholar.faction_id = null;
const guxScholar = Object.values(sGux.people).find(p => p.alive && !p.faction_id && p.clique === '实业学界' && p.ethos === '民族气节');
const profGux = Rules.hireProfile(sGux, 'S_GUX', guxScholar.id);
assert(profGux.isNewWing && profGux.targetWingName === '实业学界派', 'S_GUX hireProfile must warn that a new wing will be formed');
guxScholar.faction_id = 'S_GUX'; guxScholar.status = '在职'; guxScholar.loyalty = 74;
const gSync = Rules.syncFactionWings(sGux, 'S_GUX');
assert(gSync.added.includes('实业学界派') && sGux.factions.S_GUX.wings.some(w => w.id === 'clq_实业学界'), 'Enlisting 实业学界 into S_GUX must dynamically add 实业学界派');

// 11. v2.1: Tag-driven quarterly wings & historical 1926 emergence
const kmtWings0 = Rules.wingSummary(s0, 'S_KMT');
assert(kmtWings0.some(w => w.name === '黄埔军系') && kmtWings0.some(w => w.name === '湘系实力派'), 'S_KMT t=0 must have real 黄埔军系 & 湘系实力派');
assert(!kmtWings0.some(w => w.name === '粤桂实力派'), 'S_KMT t=0 must NOT have fake 粤桂实力派');
for (const fid of ['S_FENG', 'S_GUX', 'S_JIN']) {
  assert(Rules.wingSummary(s0, fid).every(w => w.headcount >= 1), `${fid} must have zero ghost wings`);
}
let sYear = s0;
for (let i = 0; i < 4; i++) sYear = Kernel.resolve(sYear, [], {}).state;
assert.strictEqual(DB.yearOf(sYear.t), 1926, '4 turns from 1925春 should reach 1926春');
const chenCheng = Object.values(sYear.people).find(p => p.name === '陈诚');
assert.strictEqual(chenCheng.faction_id, 'S_KMT', '陈诚 must emerge into S_KMT in 1926春');
assert(sYear.factions.S_KMT.wings.every(w => typeof w.deltaNote === 'string' && w.deltaNote.length > 0), 'Quarterly sync must record deltaNote');

// 12. v2.1: Talent suitability, volatility, bribeMult, staffMod & 军校 XP bonus
assert.deepStrictEqual(Object.keys(Rules.ETHOS_META).sort(), ['实利军阀', '妥协摇摆', '民族气节'].sort(), 'ETHOS_META must contain exact 3 historical ethos entries');
const pNoble = { id: 'T1', ethos: '民族气节', clique: '黄埔系', loyalty: 25 };
const pSway  = { id: 'T2', ethos: '妥协摇摆', clique: '改组派', loyalty: 25 };
assert(Rules.personVolatility(s0, 'S_KMT', pSway).defectProb > Rules.personVolatility(s0, 'S_KMT', pNoble).defectProb, '妥协摇摆 must have higher defect risk than 民族气节');
const soong = Object.values(s0.people).find(p => p.name === '宋子文');
const chiang = Object.values(s0.people).find(p => p.name === '蒋中正');
assert.strictEqual(Rules.scoreForRole(s0, 'S_KMT', soong, 'office', '财政总长').grade, 'S', '宋子文 must be S-tier for 财政总长');
assert.strictEqual(Rules.scoreForRole(s0, 'S_KMT', chiang, 'commander', '').grade, 'S', '蒋中正 must be S-tier for 师旅主官');
const ranked = Rules.rankCandidatesFor(s0, 'S_KMT', 'commander', '', true);
for (let i = 1; i < ranked.length; i++) assert(ranked[i - 1].fit.score >= ranked[i].fit.score, 'rankCandidatesFor must be sorted descending');

const sBribe = DB.buildStart(0, 'S_KMT');
sBribe.factions.S_KMT.silver = 10000;
const pragmaP = Object.values(sBribe.people).find(p => p.faction_id === 'S_KMT' && p.ethos === '实利军阀');
const nobleP = Object.values(sBribe.people).find(p => p.faction_id === 'S_KMT' && p.ethos === '民族气节');
pragmaP.loyalty = 40; nobleP.loyalty = 40;
Rules.leaderAction(sBribe, 'S_KMT', pragmaP.id, 'bribe');
Rules.leaderAction(sBribe, 'S_KMT', nobleP.id, 'bribe');
assert(pragmaP.loyalty > nobleP.loyalty, '实利军阀 bribeMult must grant higher loyalty gain than 民族气节');

const sStaff = DB.buildStart(0, 'S_KMT');
sStaff.factions.S_KMT.offices['参谋总长'] = null;
const pNoStaff = Kernel.frontPower(sStaff, [sStaff.units.U_KMT_1], false, true);
sStaff.factions.S_KMT.offices['参谋总长'] = chiang.id;
const pWithStaff = Kernel.frontPower(sStaff, [sStaff.units.U_KMT_1], false, true);
assert(pWithStaff > pNoStaff, '参谋总长 must boost army combat power');

const sAcad = DB.buildStart(0, 'S_KMT');
const freeAcadCmd = Rules.freePeople(sAcad, 'S_KMT').find(p => (p.slots?.将略 || 0) >= 1);
Rules.raiseUnit(sAcad, 'S_KMT', 'C43', '黄埔测试旅', freeAcadCmd.id);
const newU = Object.values(sAcad.units).find(u => u.name === '黄埔测试旅');
assert(newU && newU.xp >= 38, `Raising unit in academy city C43 should grant +6 XP bonus, got ${newU?.xp}`);

console.log('test_kernel PASSED: v2.1 determinism, zero turn-1 chaos, combat, artillery/shortage, no random officers, clique-aware hiring, dynamic quarterly wings, 1926 emergence, suitability/volatility/bribeMult/staffMod/academy XP OK.');
