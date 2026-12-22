'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
globalThis.window = globalThis;

require('./data.js');
require('./data_v4.js');
require('./glossary_v4.js');
require('./events_v4.js');
require('./engine_v4.js');

const D = globalThis.V4Data;
const G = globalThis.V4Glossary;
const EV = globalThis.V4Events;
const E = globalThis.V4Engine;

// 1. 全部 33 张历史事件配图与 events_v4.js 严格一一对应
const evImgDir = path.join(__dirname, 'img', 'e');
const allEvents = [...EV.KMT_EVENTS, ...EV.GENERIC_EVENTS, ...EV.DECISION_EVENTS];
assert.equal(allEvents.length, 33, 'should have 23 KMT + 6 generic + 4 decision = 33 events');
for (const ev of allEvents) {
  assert.ok(fs.existsSync(path.join(evImgDir, ev.img)), `missing event image: ${ev.img}`);
  assert.ok(ev.opts.length >= 2, `event ${ev.id} needs >=2 choices`);
}

// 2. 词典覆盖全部 12 建筑 / 6 兵种 / 11 技能
for (const bId of Object.keys(D.BUILDINGS)) assert.ok(G.getTerm('b_' + bId), `missing glossary for building ${bId}`);
for (const uId of Object.keys(D.UNIT_TYPES)) assert.ok(G.getTerm('u_' + uId), `missing glossary for unit ${uId}`);
for (const sId of Object.keys(D.SKILL_DEFS)) assert.ok(G.getTerm(sId), `missing glossary for skill ${sId}`);
assert.ok(Object.keys(G.GLOSSARY).length >= 50, 'glossary should have >=50 terms');

// 3. 数值透明与公式恒等式校验
const s = D.buildScenario1925('S_KMT', 19250101);
const st = E.calcStats(s, 'S_KMT');
assert.equal(st.cityBreakdown.reduce((a, c) => a + c.gross, 0), st.rawIncome, 'city gross sum === rawIncome');
assert.equal(st.upkeepBreakdown.reduce((a, u) => a + u.cost, 0), st.upkeep, 'upkeep sum === upkeep');
assert.equal(st.maxAp, Math.max(st.minAp, 2 + Math.floor(Math.sqrt(st.pol))), 'AP formula exact match');
assert.ok(st.reformPower >= 1);

const exInv = E.explainInvest(s, 'S_KMT', 'C43');
assert.ok(exInv.gain >= 1 && exInv.estNetAdd >= 1 && exInv.payback >= 1);
const exPeace = E.explainDiplomacyChance(s, 'S_KMT', 'S_ZHI', 'peace');
assert.ok(exPeace.chance >= 20 && exPeace.chance <= 95 && exPeace.parts.length >= 2);
const exAlly = E.explainDiplomacyChance(s, 'S_KMT', 'S_GUX', 'ally');
assert.ok(exAlly.chance >= 10 && exAlly.chance <= 95);

// 超补给惩罚校验
const sOver = D.buildScenario1925('S_KMT', 9);
sOver.cities.C43.supplyMax = 2; sOver.cities.C46.supplyMax = 2;
const stOver = E.calcStats(sOver, 'S_KMT');
assert.ok(stOver.supplyOver > 0 && stOver.supplyPenaltyPct > 0, 'over-supply penalty triggered');

// 4. 免费调兵校验
const kmtG0 = s.generals[s.factions.S_KMT.generals[0]];
const apBeforeMove = s.factions.S_KMT.ap;
assert.equal(E.assignGeneralCity(s, 'S_KMT', kmtG0.id, 'C46').ok, true);
assert.equal(kmtG0.assignedCity, 'C46');
assert.equal(s.factions.S_KMT.ap, apBeforeMove, 'redeploy is free (no AP cost)');

// 5. 兵种克制校验
assert.equal(D.getCounterBonus('cavalry', 'artillery', 'plain').pct, 20);
assert.equal(D.getCounterBonus('infantry', 'tank', 'urban').pct, 15);
assert.equal(D.getCounterBonus('tank', 'infantry', 'plain').pct, 20);
assert.equal(D.getCounterBonus('infantry', 'infantry', 'plain').pct, 0);

// 6. 战斗预览 [minDmg, maxDmg] 与实际结算 100% 一致校验 + 行动顺序条
for (let trial = 0; trial < 25; trial++) {
  const sb = D.buildScenario1925('S_KMT', 1000 + trial);
  const b = E.createBattle(sb, 'S_KMT', 'S_ZHI', 'C40');
  const order = E.getUpcomingOrder(b, 6);
  assert.ok(order.length >= 2 && order[0].isCurrent === true);
  const actor = E.getCurrentActor(b);
  const valid = E.getValidTargets(b, actor);
  const act = actor.unit.isRanged ? 'shoot' : (trial % 2 === 0 ? 'assault' : 'shoot');
  const prev = E.previewAttack(b, actor, act, valid[0]);
  assert.ok(prev, 'preview should exist');
  const res = E.executeAction(b, act, valid[0]);
  assert.equal(res.ok, true);
  if (prev.isAoe) {
    assert.equal(res.hits.length, prev.targets.length, 'AoE hit count matches preview');
    for (const pt of prev.targets) {
      const h = res.hits.find(x => x.slot === pt.slot);
      assert.ok(h && h.dmg >= pt.minDmg && h.dmg <= pt.maxDmg, `AoE dmg ${h?.dmg} outside [${pt.minDmg},${pt.maxDmg}]`);
    }
  } else {
    const h = res.hits.find(x => x.slot === prev.targetSlot);
    assert.ok(h && h.dmg >= prev.minDmg && h.dmg <= prev.maxDmg, `dmg ${h?.dmg} outside [${prev.minDmg},${prev.maxDmg}]`);
  }
}

// 7. 严格按月自动弹出历史事件校验（KMT 1925.03 ~ 1926.07）
const sEv = D.buildScenario1925('S_KMT', 1925);
const triggered = [];
for (let t = 0; t < 20; t++) {
  const r = E.endTurn(sEv);
  if (r.dueEventId) {
    triggered.push(`${D.shortDateV4(sEv.turn)}:${r.dueEventId}`);
    assert.equal(E.applyEventChoice(sEv, r.dueEventId, 0).ok, true);
  }
}
console.log('Triggered KMT events (first 20m):', triggered.join(', '));
for (const expected of ['1925.03:KMT_00', '1925.05:KMT_01', '1925.08:KMT_02', '1925.10:KMT_03', '1926.03:KMT_04', '1926.07:KMT_05']) {
  assert.ok(triggered.includes(expected), `missing monthly event ${expected}`);
}
assert.ok(sEv.eventHistory.length >= 6, 'eventHistory records applied choices');
assert.ok(sEv.factions.S_KMT.wars.S_SUN === true, 'KMT_05 declared war on S_SUN');

// 非国府势力应触发通用时代事件 E1925_0
const sFeng = D.buildScenario1925('S_FENG', 1925);
E.endTurn(sFeng); // 1925.02
const rFeng = E.endTurn(sFeng); // 1925.03
assert.equal(rFeng.dueEventId, 'E1925_0', 'non-KMT triggers E1925_0 in 1925.03');

console.log('ALL WOS-ROC v4.0 TESTS PASSED ✅');
