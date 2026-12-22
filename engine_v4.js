/* WOS-ROC v4.0 (民国无双完整复刻版) 纯逻辑内核
   核心设计原则：
   1. 预览、拆解弹窗与实际结算共用同一套公式函数（零黑箱、零偏差）。
   2. 严格按月自动检测并结算历史事件（23 主线 + 6 通用 + 4 决策插曲）。
   3. 六格三翼回合战斗支持：行动顺序条、兵种相克、地形/技能/政体/超补给/外械全明细预览。 */
(() => {
'use strict';

const BATTLE_SLOTS = ['LF', 'CF', 'RF', 'LB', 'CB', 'RB'];
const FRONT_SLOTS = ['LF', 'CF', 'RF'];
const BACK_SLOTS = ['LB', 'CB', 'RB'];
const OPPOSITE_WING = { LF: 'L', LB: 'L', CF: 'C', CB: 'C', RF: 'R', RB: 'R' };
const WING_FRONT = { L: 'LF', C: 'CF', R: 'RF' };
const WING_BACK = { L: 'LB', C: 'CB', R: 'RB' };
const MAX_BATTLE_ROUNDS = 10;

const D = () => globalThis.V4Data;
const EV = () => globalThis.V4Events;
const DB = () => globalThis.DB;

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function logPush(s, msg) {
  if (!s.logs) s.logs = [];
  s.logs.unshift(`[${D().shortDateV4(s.turn)}] ${msg}`);
  if (s.logs.length > 80) s.logs.length = 80;
}

function rand(sOrB) {
  let seed = (sOrB._rng ?? sOrB.seed ?? 19250101) >>> 0;
  seed = (seed * 1664525 + 1013904223) >>> 0;
  sOrB._rng = seed;
  return seed / 4294967296;
}

// ─── 地理邻接 ──────────────────────────────────────────────────────
let _adjCache = null;
function buildAdj() {
  if (_adjCache) return _adjCache;
  const adj = {};
  for (const [a, b] of (DB().roads || [])) {
    if (!adj[a]) adj[a] = new Set();
    if (!adj[b]) adj[b] = new Set();
    adj[a].add(b);
    adj[b].add(a);
  }
  _adjCache = {};
  for (const k of Object.keys(adj)) _adjCache[k] = [...adj[k]];
  return _adjCache;
}

function neighbors(cid) { return (buildAdj()[cid] || []).slice(); }
function isAdjacent(a, b) { return (buildAdj()[a] || []).includes(b); }
function factionCities(s, fid) { return Object.values(s.cities).filter(c => c.owner === fid); }

function attackableTargets(s, fid) {
  const out = new Set();
  for (const c of factionCities(s, fid)) {
    for (const n of neighbors(c.id)) {
      if (s.cities[n] && s.cities[n].owner !== fid) out.add(n);
    }
  }
  return [...out];
}

function policyOpt(fac, cat) {
  const id = fac?.policies?.[cat];
  return D().POLICIES[cat]?.options?.[id] || Object.values(D().POLICIES[cat].options)[0];
}

function cityMaxSecurity(city) { return city.buildings.includes('court') ? 120 : 100; }
function hasSkill(g, skillId) { return Array.isArray(g?.skills) && g.skills.includes(skillId); }

// ─── 核心数值与透明拆解（calcStats + explainStats 同源）─────────────
function calcStats(s, fid) {
  const fac = s.factions[fid];
  if (!fac) return null;
  const cities = factionCities(s, fid);
  const pPow = policyOpt(fac, 'power');
  const pEco = policyOpt(fac, 'economy');
  const pIde = policyOpt(fac, 'ideology');
  const pMil = policyOpt(fac, 'military');

  let rawIncome = 0;
  let supplyMaxRaw = 0;
  let pol = pPow.polBonus || 0;
  let indTotal = pEco.indBonus || 0;
  let courtCount = 0;
  let uniCount = 0;
  let radioCount = 0;
  let factoryCount = 0;
  let hasGovOffice = false;

  const cityBreakdown = [];
  for (const c of cities) {
    const secFactor = clamp(c.security / 80, 0.45, 1.35);
    const tradeBase = 24 + c.trade * 9;
    const facBonus = c.buildings.filter(b => b === 'factory').length * 18;
    const cGross = (tradeBase + facBonus) * secFactor;
    let cSup = c.supplyMax;
    let cPol = c.pol;

    for (const b of c.buildings) {
      if (b === 'factory') { cSup += 3; indTotal += 1; factoryCount++; }
      if (b === 'road') cSup += 2;
      if (b === 'gov_office') { cPol += 1; hasGovOffice = true; }
      if (b === 'court') courtCount++;
      if (b === 'university') uniCount++;
      if (b === 'radio') radioCount++;
    }
    const isCap = c.id === fac.capital;
    const cPolEff = isCap ? cPol * 2 : cPol;

    rawIncome += cGross;
    supplyMaxRaw += cSup;
    pol += cPolEff;
    indTotal += c.ind || 0;

    cityBreakdown.push({
      id: c.id, name: c.name, isCap,
      tradeBase, facBonus, secFactor, gross: Math.round(cGross),
      polRaw: cPol, polEff: cPolEff, sup: cSup,
    });
  }

  let adminCount = 0;
  for (const gid of fac.generals) {
    const g = s.generals[gid];
    if (g && g.alive && hasSkill(g, 'admin')) adminCount++;
  }
  const adminBonusPct = Math.min(24, adminCount * 6);
  const adminIncomeMult = 1 + adminBonusPct / 100;

  // 腐败明细
  const corruptBase = 6;
  const corruptSize = Math.round(Math.max(0, cities.length - 4) * 1.1 * 10) / 10;
  const corruptPolicy = (pPow.corruptMod || 0) + (pEco.corruptMod || 0);
  const corruptCourt = -courtCount * 2;
  const corruptUni = -uniCount * 1;
  const corruptAdmin = -adminCount * 1;
  const corruptEvent = fac.corruptEventMod || 0;
  const corruption = clamp(Math.round(corruptBase + corruptSize + corruptPolicy + corruptCourt + corruptUni + corruptAdmin + corruptEvent), 0, 45);

  const taxMult = pEco.taxMult || 1;
  const grossAfterTax = rawIncome * taxMult * adminIncomeMult;
  const corruptLoss = Math.round(grossAfterTax * (corruption / 100));
  const income = Math.round(grossAfterTax - corruptLoss);

  // 补给明细 & 超补给惩罚
  const supplyMult = (pPow.supplyMult || 1) * (pIde.supplyMult || 1);
  const supplyMax = Math.max(4, Math.round(supplyMaxRaw * supplyMult));
  let upkeep = 0;
  let supplyUsed = 0;
  const upkeepBreakdown = [];
  for (const gid of fac.generals) {
    const g = s.generals[gid];
    if (!g || !g.alive) continue;
    const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.militia;
    const cost = (ut.upkeepBase ?? Math.round(ut.cost * 0.08)) + g.lv * 2;
    const supU = ut.supplyUse ?? 2;
    upkeep += cost;
    supplyUsed += supU;
    upkeepBreakdown.push({ name: g.name, unit: ut.name, lv: g.lv, cost, supU });
  }
  const supplyOver = Math.max(0, supplyUsed - supplyMax);
  const supplyPenaltyPct = Math.min(24, supplyOver * 3); // 每超出1点全军攻防-3%，封顶-24%

  // AP公式
  const minAp = pPow.minAp || 2;
  const apFromPol = 2 + Math.floor(Math.sqrt(Math.max(0, pol)));
  const maxAp = clamp(Math.max(minAp, apFromPol), 2, 10);

  // 改革力明细
  const reformBase = 2;
  const reformUni = uniCount * 3;
  const reformGov = hasGovOffice ? 1 : 0;
  const reformPol = pPow.reformMod || 0;
  const reformPower = Math.max(1, reformBase + reformUni + reformGov + reformPol);

  return {
    cities: cities.length,
    rawIncome: Math.round(rawIncome),
    taxMult,
    adminCount,
    adminBonusPct,
    grossAfterTax: Math.round(grossAfterTax),
    corruptLoss,
    income,
    upkeep,
    net: income - upkeep,
    supplyUsed,
    supplyMaxRaw,
    supplyMult,
    supplyMax,
    supplyOver,
    supplyPenaltyPct,
    pol,
    polBonusPolicy: pPow.polBonus || 0,
    minAp,
    apFromPol,
    maxAp,
    corruption,
    corruptParts: { base: corruptBase, size: corruptSize, policy: corruptPolicy, court: corruptCourt, uni: corruptUni, admin: corruptAdmin, event: corruptEvent },
    reformPower,
    reformParts: { base: reformBase, uni: reformUni, gov: reformGov, policy: reformPol },
    maxSlots: pPow.slots || 3,
    radioCount,
    factoryCount,
    indTotal,
    costMult: pEco.costMult || 1,
    recruitMult: pMil.recruitMult || 1,
    investBonus: pEco.investBonus || 0,
    gearTier: fac.gearTier || null,
    gearBonusPct: Math.min(18, fac.gearBonusPct || 0),
    cityBreakdown,
    upkeepBreakdown,
    techBonuses: {
      atkMod: pIde.atkMod || 0,
      defMod: (pIde.defMod || 0) + (pMil.defMod || 0),
      fireMod: pMil.fireMod || 0,
      iniAdd: pMil.iniAdd || 0,
      portBonus: pIde.portBonus || 0,
      moraleHit: pMil.moraleHit || 0,
      defRecover: !!pMil.defRecover,
    },
  };
}

function explainInvest(s, fid, cid) {
  const city = s.cities[cid];
  const st = calcStats(s, fid);
  if (!city || !st) return null;
  const roadBonus = city.buildings.includes('road') ? 1 : 0;
  const polBonus = st.investBonus || 0;
  const gain = Math.min(12 - city.trade, 1 + roadBonus + polBonus);
  const secFactor = clamp(city.security / 80, 0.45, 1.35);
  const estGrossAdd = Math.round(gain * 9 * secFactor);
  const estNetAdd = Math.max(1, Math.round(estGrossAdd * st.taxMult * (1 + st.adminBonusPct / 100) * (1 - st.corruption / 100)));
  const payback = Math.ceil(40 / estNetAdd);
  return {
    cost: 40, gain, roadBonus, polBonus,
    nextTrade: city.trade + gain,
    estGrossAdd, estNetAdd, payback,
  };
}

function spendAP(s, fid, n = 1) {
  const fac = s.factions[fid];
  if (!fac) return { ok: false, msg: '势力不存在' };
  if (fac.ap < n) return { ok: false, msg: `行动点不足（需要 ${n}，当前 ${fac.ap}）` };
  fac.ap -= n;
  return { ok: true };
}

// ─── 内政与城建 ────────────────────────────────────────────────────
function doInvest(s, fid, cid) {
  const fac = s.factions[fid];
  const city = s.cities[cid];
  if (!fac || !city || city.owner !== fid) return { ok: false, msg: '非本方据点' };
  if (city.trade >= 12) return { ok: false, msg: '商业已达上限（12）' };
  const cost = 40;
  if (fac.funds < cost) return { ok: false, msg: `资金不足（需 ${cost}）` };
  const apRes = spendAP(s, fid, 1);
  if (!apRes.ok) return apRes;

  const ex = explainInvest(s, fid, cid);
  fac.funds -= cost;
  city.trade = Math.min(12, city.trade + ex.gain);
  const msg = `${city.name} 投资成功：商业 +${ex.gain}（${city.trade}/12），预计月净增 +${ex.estNetAdd}`;
  logPush(s, msg);
  return { ok: true, msg };
}

function doSecurity(s, fid, cid) {
  const fac = s.factions[fid];
  const city = s.cities[cid];
  if (!fac || !city || city.owner !== fid) return { ok: false, msg: '非本方据点' };
  const maxS = cityMaxSecurity(city);
  if (city.security >= maxS) return { ok: false, msg: `治安已满（${maxS}%）` };
  const cost = 25;
  if (fac.funds < cost) return { ok: false, msg: `资金不足（需 ${cost}）` };
  const apRes = spendAP(s, fid, 1);
  if (!apRes.ok) return apRes;

  const gain = 20 + (city.buildings.includes('police') ? 6 : 0);
  fac.funds -= cost;
  city.security = Math.min(maxS, city.security + gain);
  const msg = `${city.name} 治安整顿：+${gain}%（现 ${city.security}%/${maxS}%）`;
  logPush(s, msg);
  return { ok: true, msg };
}

function canBuildInCity(s, fid, cid, bId) {
  const fac = s.factions[fid];
  const city = s.cities[cid];
  const b = D().BUILDINGS[bId];
  if (!fac || !city || !b || city.owner !== fid) return { ok: false, msg: '无法在此建设' };
  const st = calcStats(s, fid);
  if (city.buildings.length >= st.maxSlots) return { ok: false, msg: `据点栏位已满（${st.maxSlots}格）` };
  if (city.buildings.includes(bId)) return { ok: false, msg: `已建有【${b.name}】` };
  if (b.reqTag && !city.tags.includes(b.reqTag)) return { ok: false, msg: `需【${b.reqTag}】据点方可建设` };
  if (b.reqUrban && city.terrain !== 'urban' && !city.isHub) return { ok: false, msg: '仅限都市/枢纽建设' };
  const cost = Math.round(b.cost * (st.costMult || 1));
  if (fac.funds < cost) return { ok: false, msg: `资金不足（需 ${cost}）` };
  if (fac.ap < 1) return { ok: false, msg: '行动点不足' };
  return { ok: true, cost };
}

function buildStructure(s, fid, cid, bId) {
  const chk = canBuildInCity(s, fid, cid, bId);
  if (!chk.ok) return chk;
  const fac = s.factions[fid];
  const city = s.cities[cid];
  const b = D().BUILDINGS[bId];
  fac.ap -= 1;
  fac.funds -= chk.cost;
  city.buildings.push(bId);
  const msg = `${city.name} 建成【${b.name}】（花费 ${chk.cost}）`;
  logPush(s, msg);
  return { ok: true, msg };
}

function demolishStructure(s, fid, cid, idx) {
  const city = s.cities[cid];
  if (!city || city.owner !== fid) return { ok: false, msg: '非本方据点' };
  if (idx < 0 || idx >= city.buildings.length) return { ok: false, msg: '设施不存在' };
  const removed = city.buildings.splice(idx, 1)[0];
  const name = D().BUILDINGS[removed]?.name || removed;
  const msg = `${city.name} 拆除了【${name}】`;
  logPush(s, msg);
  return { ok: true, msg };
}

// ─── 军事与调兵 ────────────────────────────────────────────────────
function canRecruitTypeInCity(city, type) {
  const ut = D().UNIT_TYPES[type];
  if (!ut) return false;
  if (ut.canRecruitAnywhere || !ut.reqBuilding) return true;
  return city.buildings.includes(ut.reqBuilding);
}

function availableUnitTypesInCity(city) {
  return Object.keys(D().UNIT_TYPES).filter(t => canRecruitTypeInCity(city, t));
}

function recruitUnit(s, fid, cid, type, pid, free = false) {
  const fac = s.factions[fid];
  const city = s.cities[cid];
  const ut = D().UNIT_TYPES[type];
  if (!fac || !city || !ut || city.owner !== fid) return { ok: false, msg: '无效据点或兵种' };
  if (!free) {
    if (!canRecruitTypeInCity(city, type)) {
      const reqName = D().BUILDINGS[ut.reqBuilding]?.name || ut.reqBuilding;
      return { ok: false, msg: `需先建造【${reqName}】` };
    }
    const st = calcStats(s, fid);
    const cost = Math.round(ut.cost * (st.recruitMult || 1));
    if (fac.funds < cost) return { ok: false, msg: `资金不足（需 ${cost}）` };
    if (fac.ap < 1) return { ok: false, msg: '行动点不足' };
  }

  let gen = pid ? s.generals[pid] : null;
  let fromPool = null;
  if (gen && fac.pool.includes(gen.id)) fromPool = 'fac';
  else if (gen && s.globalPool.includes(gen.id)) fromPool = 'global';
  else if (!pid) {
    if (fac.pool.length) { gen = s.generals[fac.pool[0]]; fromPool = 'fac'; }
    else if (s.globalPool.length) { gen = s.generals[s.globalPool[0]]; fromPool = 'global'; }
  }
  if (!gen || !fromPool) return { ok: false, msg: '暂无待召将领' };

  const cost = free ? 0 : Math.round(ut.cost * (calcStats(s, fid).recruitMult || 1));
  if (!free) { fac.ap -= 1; fac.funds -= cost; }
  if (fromPool === 'fac') fac.pool = fac.pool.filter(id => id !== gen.id);
  else s.globalPool = s.globalPool.filter(id => id !== gen.id);

  gen.factionId = fid;
  gen.unitType = type;
  gen.hp = ut.maxHp;
  gen.maxHp = ut.maxHp;
  gen.assignedCity = cid;
  gen.alive = true;
  if (!fac.generals.includes(gen.id)) fac.generals.push(gen.id);

  const msg = `${city.name} 招募 ${gen.name}（${ut.name}${free ? '·事件编成' : `，花费 ${cost}`}）`;
  logPush(s, msg);
  return { ok: true, msg, generalId: gen.id };
}

function reinforceUnit(s, fid, uid) {
  const fac = s.factions[fid];
  const g = s.generals[uid];
  if (!fac || !g || !fac.generals.includes(uid)) return { ok: false, msg: '部队不存在' };
  const missing = g.maxHp - g.hp;
  if (missing <= 0) return { ok: false, msg: '兵力已满' };
  const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.militia;
  const cost = Math.max(10, Math.round((missing / 100) * ut.cost * 0.6));
  if (fac.funds < cost) return { ok: false, msg: `资金不足（需 ${cost}）` };
  fac.funds -= cost;
  g.hp = g.maxHp;
  const msg = `${g.name}（${ut.name}）补满兵力（花费 ${cost}）`;
  logPush(s, msg);
  return { ok: true, msg };
}

function changeUnitType(s, fid, uid, newType) {
  const fac = s.factions[fid];
  const g = s.generals[uid];
  const ut = D().UNIT_TYPES[newType];
  if (!fac || !g || !ut || !fac.generals.includes(uid)) return { ok: false, msg: '无效操作' };
  if (g.unitType === newType) return { ok: false, msg: '已是该兵种' };
  const hasFacBuilding = !ut.reqBuilding || factionCities(s, fid).some(c => c.buildings.includes(ut.reqBuilding));
  if (!hasFacBuilding) {
    const reqName = D().BUILDINGS[ut.reqBuilding]?.name || ut.reqBuilding;
    return { ok: false, msg: `需全境任一据点建有【${reqName}】` };
  }
  const st = calcStats(s, fid);
  const cost = Math.round(ut.cost * 0.65 * (st.recruitMult || 1));
  if (fac.funds < cost) return { ok: false, msg: `资金不足（需 ${cost}）` };
  fac.funds -= cost;
  g.unitType = newType;
  g.maxHp = ut.maxHp;
  g.hp = Math.min(g.maxHp, Math.max(g.hp, 70));
  const msg = `${g.name} 换装为【${ut.name}】（花费 ${cost}）`;
  logPush(s, msg);
  return { ok: true, msg };
}

// 免费据点间调兵（符合手机端爽快节奏）
function assignGeneralCity(s, fid, uid, cid) {
  const fac = s.factions[fid];
  const g = s.generals[uid];
  const city = s.cities[cid];
  if (!fac || !g || !city || city.owner !== fid || !fac.generals.includes(uid)) return { ok: false, msg: '无效调动' };
  g.assignedCity = cid;
  const msg = `${g.name} 调防至 ${city.name}（免费）`;
  logPush(s, msg);
  return { ok: true, msg };
}

function fireGeneral(s, fid, uid) {
  const fac = s.factions[fid];
  const g = s.generals[uid];
  if (!fac || !g || !fac.generals.includes(uid)) return { ok: false, msg: '部队不存在' };
  if (g.isCommander || uid === fac.commanderId) return { ok: false, msg: '主帅不可解雇' };
  fac.generals = fac.generals.filter(id => id !== uid);
  g.factionId = null;
  g.assignedCity = null;
  if (!fac.pool.includes(uid)) fac.pool.push(uid);
  const msg = `${g.name} 已解编返回待召名册`;
  logPush(s, msg);
  return { ok: true, msg };
}

// ─── 政体改革 ──────────────────────────────────────────────────────
function estimateReformTurns(s, fid, cat, optId) {
  const fac = s.factions[fid];
  const catDef = D().POLICIES[cat];
  const next = catDef?.options?.[optId];
  const old = catDef?.options?.[fac?.policies?.[cat]] || { cost: 2 };
  if (!fac || !next) return null;
  const needed = (old.cost + next.cost) * 2;
  const st = calcStats(s, fid);
  const perTurnNoAp = st.reformPower;
  const perTurnWith1Ap = st.reformPower + 2;
  return {
    needed,
    perTurnNoAp,
    turnsNoAp: Math.ceil(needed / Math.max(1, perTurnNoAp)),
    turnsWith1Ap: Math.ceil(needed / Math.max(1, perTurnWith1Ap)),
  };
}

function startReform(s, fid, cat, optId) {
  const fac = s.factions[fid];
  const catDef = D().POLICIES[cat];
  const next = catDef?.options?.[optId];
  if (!fac || !catDef || !next) return { ok: false, msg: '无效国策' };
  if (fac.policies[cat] === optId) return { ok: false, msg: '当前已实施该政策' };
  const est = estimateReformTurns(s, fid, cat, optId);
  fac.reform = { cat, target: optId, progress: 0, needed: est.needed };
  const msg = `开启改革：${catDef.label} → 【${next.name}】（需进度 ${est.needed}，预计 ${est.turnsNoAp} 回合内完成）`;
  logPush(s, msg);
  return { ok: true, msg };
}

function cancelReform(s, fid) {
  const fac = s.factions[fid];
  if (!fac || !fac.reform) return { ok: false, msg: '当前无进行中的改革' };
  fac.reform = null;
  return { ok: true, msg: '已中止当前改革' };
}

// ─── 外交成功率透明拆解与执行 ─────────────────────────────────────
function diploBonus(s, fid) {
  const fac = s.factions[fid];
  let b = 0;
  for (const gid of fac.generals) if (hasSkill(s.generals[gid], 'diplo')) b += 15;
  return Math.min(30, b);
}

function explainDiplomacyChance(s, fid, toFid, action) {
  const a = s.factions[fid];
  const b = s.factions[toFid];
  if (!a || !b) return null;
  const rel = a.relations[toFid] || 0;
  const bonus = diploBonus(s, fid);
  const parts = [];

  if (action === 'improve') {
    const gain = 18 + Math.round(bonus * 0.4);
    parts.push({ label: '基础修好', val: '+18' });
    if (bonus > 0) parts.push({ label: '外交家加成', val: `+${Math.round(bonus * 0.4)}` });
    return { chance: 100, gain, cost: 50, parts };
  }
  if (action === 'peace') {
    const relMod = Math.round(rel * 0.25);
    const cA = factionCities(s, fid).length;
    const cB = factionCities(s, toFid).length;
    const sizeMod = cA >= cB ? 15 : -5;
    const raw = 45 + bonus + relMod + sizeMod;
    parts.push({ label: '基础成率', val: '45%' });
    if (bonus) parts.push({ label: '外交家技能', val: `+${bonus}%` });
    parts.push({ label: `双方关系 (${rel})`, val: `${relMod >= 0 ? '+' : ''}${relMod}%` });
    parts.push({ label: `城数对比 (${cA} vs ${cB})`, val: `${sizeMod >= 0 ? '+' : ''}${sizeMod}%` });
    return { chance: clamp(raw, 20, 95), parts };
  }
  if (action === 'ally') {
    const commonEnemy = Object.keys(a.wars).some(w => b.wars[w]) ? 15 : 0;
    const raw = 25 + rel + bonus + commonEnemy;
    parts.push({ label: '基础成率', val: '25%' });
    parts.push({ label: `双方关系 (${rel})`, val: `${rel >= 0 ? '+' : ''}${rel}%` });
    if (bonus) parts.push({ label: '外交家技能', val: `+${bonus}%` });
    if (commonEnemy) parts.push({ label: '共同敌人', val: '+15%' });
    if (rel < 20) parts.push({ label: '前置条件未满', val: '需关系 ≥ +20' });
    return { chance: rel < 20 ? 0 : clamp(raw, 10, 95), reqRel: 20, rel, parts };
  }
  return null;
}

function diplomacyAction(s, fid, toFid, action) {
  const a = s.factions[fid];
  const b = s.factions[toFid];
  if (!a || !b || fid === toFid || b.eliminated) return { ok: false, msg: '目标势力无效' };

  if (action === 'declareWar') {
    if (a.wars[toFid]) return { ok: false, msg: '已在交战中' };
    a.wars[toFid] = true; b.wars[fid] = true;
    delete a.allies[toFid]; delete b.allies[fid];
    a.relations[toFid] = Math.min(a.relations[toFid] || 0, -50);
    b.relations[fid] = Math.min(b.relations[fid] || 0, -50);
    const msg = `${a.name} 向 ${b.name} 正式宣战！`;
    logPush(s, msg);
    return { ok: true, msg };
  }

  const apRes = spendAP(s, fid, 1);
  if (!apRes.ok) return apRes;
  const ex = explainDiplomacyChance(s, fid, toFid, action);

  if (action === 'improve') {
    if (a.funds < 50) { a.ap += 1; return { ok: false, msg: '资金不足（需 50）' }; }
    a.funds -= 50;
    a.relations[toFid] = clamp((a.relations[toFid] || 0) + ex.gain, -100, 100);
    b.relations[fid] = clamp((b.relations[fid] || 0) + ex.gain, -100, 100);
    const msg = `与 ${b.name} 修好（关系 +${ex.gain} → ${a.relations[toFid]}）`;
    logPush(s, msg);
    return { ok: true, msg };
  }

  if (action === 'peace') {
    if (!a.wars[toFid]) { a.ap += 1; return { ok: false, msg: '并未交战' }; }
    if (rand(s) * 100 < ex.chance) {
      delete a.wars[toFid]; delete b.wars[fid];
      a.relations[toFid] = clamp((a.relations[toFid] || 0) + 20, -100, 100);
      b.relations[fid] = clamp((b.relations[fid] || 0) + 20, -100, 100);
      const msg = `${a.name} 与 ${b.name} 达成停战议和！（成功率 ${ex.chance}%）`;
      logPush(s, msg);
      return { ok: true, msg };
    }
    const msg = `${b.name} 拒绝了停战提议（当时成功率 ${ex.chance}%）`;
    logPush(s, msg);
    return { ok: false, msg };
  }

  if (action === 'ally') {
    if (a.wars[toFid]) { a.ap += 1; return { ok: false, msg: '交战中无法结盟' }; }
    if (a.allies[toFid]) { a.ap += 1; return { ok: false, msg: '已为盟友' }; }
    if ((a.relations[toFid] || 0) < 20) {
      a.ap += 1;
      return { ok: false, msg: `关系不足（需 ≥20，当前 ${a.relations[toFid] || 0}）` };
    }
    if (rand(s) * 100 < ex.chance) {
      a.allies[toFid] = true; b.allies[fid] = true;
      const msg = `${a.name} 与 ${b.name} 缔结同盟！（成功率 ${ex.chance}%）`;
      logPush(s, msg);
      return { ok: true, msg };
    }
    const msg = `${b.name} 婉拒结盟（当时成功率 ${ex.chance}%）`;
    logPush(s, msg);
    return { ok: false, msg };
  }

  a.ap += 1;
  return { ok: false, msg: '未知外交指令' };
}

// ─── 月度历史事件结算 ──────────────────────────────────────────────
function checkAndQueueMonthlyEvent(s) {
  if (s.pendingEvent) return s.pendingEvent;
  const ev = EV().pickDueEvent(s);
  if (ev) {
    s.pendingEvent = ev.id;
    return ev.id;
  }
  return null;
}

function applyEventChoice(s, eventId, choiceIdx) {
  const ev = EV().getEventById(eventId);
  if (!ev) return { ok: false, msg: '事件不存在' };
  const opt = ev.opts[choiceIdx];
  if (!opt) return { ok: false, msg: '选项不存在' };
  const eff = opt.eff || {};
  const fid = s.playerFid;
  const fac = s.factions[fid];
  const cities = factionCities(s, fid);
  const applied = [];

  if (eff.funds) {
    fac.funds = Math.max(0, fac.funds + eff.funds);
    applied.push(`资金${eff.funds >= 0 ? '+' : ''}${eff.funds}`);
  }
  if (eff.secAll) {
    for (const c of cities) c.security = clamp(c.security + eff.secAll, 15, cityMaxSecurity(c));
    applied.push(`全境治安${eff.secAll >= 0 ? '+' : ''}${eff.secAll}%`);
  }
  if (eff.tradeCap && s.cities[fac.capital]) {
    const cap = s.cities[fac.capital];
    cap.trade = Math.min(12, cap.trade + eff.tradeCap);
    applied.push(`${cap.name}商业+${eff.tradeCap}`);
  }
  if (eff.supplyCap && s.cities[fac.capital]) {
    const cap = s.cities[fac.capital];
    cap.supplyMax += eff.supplyCap;
    cap.supply += eff.supplyCap;
    applied.push(`${cap.name}补给+${eff.supplyCap}`);
  }
  if (eff.corruptPerm) {
    fac.corruptEventMod = (fac.corruptEventMod || 0) + eff.corruptPerm;
    applied.push(`永久腐败${eff.corruptPerm >= 0 ? '+' : ''}${eff.corruptPerm}%`);
  }
  if (eff.gearTag) {
    fac.gearTier = eff.gearTag;
    applied.push(`解锁【${eff.gearTag}】`);
  }
  if (eff.gearPct) {
    fac.gearBonusPct = Math.min(18, (fac.gearBonusPct || 0) + eff.gearPct);
    applied.push(`全军外械+${eff.gearPct}%（现+${fac.gearBonusPct}%）`);
  }
  if (eff.xpAll) {
    let lvUps = 0;
    for (const gid of fac.generals) {
      const g = s.generals[gid];
      if (!g) continue;
      g.xp = (g.xp || 0) + eff.xpAll;
      while (g.xp >= g.lv * 100 && g.lv < 10) { g.xp -= g.lv * 100; g.lv += 1; lvUps++; }
    }
    applied.push(`全军经验+${eff.xpAll}${lvUps ? `（${lvUps}将升级）` : ''}`);
  }
  if (eff.loyaltyAll) {
    for (const gid of fac.generals) {
      const g = s.generals[gid];
      if (g && !g.isCommander) g.loyalty = clamp(g.loyalty + eff.loyaltyAll, 20, 100);
    }
    applied.push(`忠诚${eff.loyaltyAll >= 0 ? '+' : ''}${eff.loyaltyAll}`);
  }
  if (eff.healAll) {
    for (const gid of fac.generals) {
      const g = s.generals[gid];
      if (g) g.hp = Math.min(g.maxHp, g.hp + eff.healAll);
    }
    applied.push(eff.healAll >= 100 ? '全军兵力回满' : `全军回血+${eff.healAll}`);
  }
  if (eff.reformBoost && fac.reform) {
    fac.reform.progress += eff.reformBoost;
    if (fac.reform.progress >= fac.reform.needed) {
      const catDef = D().POLICIES[fac.reform.cat];
      const nextOpt = catDef.options[fac.reform.target];
      fac.policies[fac.reform.cat] = fac.reform.target;
      fac.reform = null;
      applied.push(`改革提前完成：【${nextOpt.name}】`);
    } else {
      applied.push(`改革进度+${eff.reformBoost}`);
    }
  }
  if (eff.rel) {
    for (const [toFid, delta] of Object.entries(eff.rel)) {
      const other = s.factions[toFid];
      if (!other || other.eliminated) continue;
      fac.relations[toFid] = clamp((fac.relations[toFid] || 0) + delta, -100, 100);
      other.relations[fid] = clamp((other.relations[fid] || 0) + delta, -100, 100);
      applied.push(`${other.short}关系${delta >= 0 ? '+' : ''}${delta}`);
    }
  }
  if (eff.declareWar) {
    for (const toFid of eff.declareWar) {
      const other = s.factions[toFid];
      if (!other || other.eliminated) continue;
      fac.wars[toFid] = true; other.wars[fid] = true;
      delete fac.allies[toFid]; delete other.allies[fid];
      applied.push(`宣战${other.short}`);
    }
  }
  if (eff.ally) {
    const other = s.factions[eff.ally];
    if (other && !other.eliminated) {
      delete fac.wars[eff.ally]; delete other.wars[fid];
      fac.allies[eff.ally] = true; other.allies[fid] = true;
      fac.relations[eff.ally] = Math.max(40, fac.relations[eff.ally] || 0);
      other.relations[fid] = Math.max(40, other.relations[fid] || 0);
      applied.push(`结盟${other.short}`);
    }
  }
  if (eff.unitedFront) {
    for (const other of Object.values(s.factions)) {
      if (other.eliminated || other.id === fid) continue;
      if (!other.isForeign) {
        delete fac.wars[other.id]; delete other.wars[fid];
        fac.relations[other.id] = Math.max(20, fac.relations[other.id] || 0);
      }
    }
    if (s.factions.F_JP && !s.factions.F_JP.eliminated) {
      fac.wars.F_JP = true; s.factions.F_JP.wars[fid] = true;
      delete fac.allies.F_JP; delete s.factions.F_JP.allies[fid];
    }
    applied.push('国内停战·统一对日抗战');
  }
  if (eff.spawnUnit && fac.capital) {
    const r = recruitUnit(s, fid, fac.capital, eff.spawnUnit.type, null, true);
    if (r.ok) {
      const ng = s.generals[r.generalId];
      if (ng && eff.spawnUnit.lv > 1) ng.lv = eff.spawnUnit.lv;
      applied.push(`新编${ng.name}(${D().UNIT_TYPES[eff.spawnUnit.type].name})`);
    }
  }

  s.firedEvents[ev.id] = true;
  if (s.pendingEvent === ev.id) s.pendingEvent = null;
  if (!s.eventHistory) s.eventHistory = [];
  s.eventHistory.unshift({
    id: ev.id,
    turn: s.turn,
    img: ev.img,
    title: ev.title,
    choiceLabel: opt.label,
    effText: applied.join(' · ') || opt.note,
  });

  const msg = `【${ev.title}】→ ${opt.label}（${applied.join(' · ')}）`;
  logPush(s, msg);
  return { ok: true, msg, applied };
}

// ─── 六格三翼战斗引擎（含行动顺序条 + 透明伤害预览）────────────────
function moraleMultOf(morale) {
  if (morale <= 0) return 0.72;
  if (morale === 1) return 0.98;
  if (morale === 2) return 1.02;
  if (morale === 3) return 1.06;
  return 1.10;
}

function unitCombatStats(s, g, fid, cityTerrain, isDefender) {
  const fac = s.factions[fid];
  const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.infantry;
  const st = fac ? calcStats(s, fid) : { techBonuses: {}, gearBonusPct: 0, supplyPenaltyPct: 0 };
  const tb = st.techBonuses || {};

  let atk = ut.atk + (g.atkBonus || 0) + (g.lv - 1) * 1.0;
  let def = ut.def + (g.defBonus || 0) + (g.lv - 1) * 1.0;
  let fire = ut.fire + (g.fireBonus || 0) + (g.lv - 1) * 1.0;
  let ini = ut.ini + (g.iniBonus || 0) + (tb.iniAdd || 0);
  let morale = ut.morale;

  const terrPct = ut.terrain?.[cityTerrain] || 0;
  const loyaltyPct = (!g.isCommander && g.loyalty < 60) ? -Math.round((1 - g.loyalty / 60) * 12) : 0;
  const policyPct = Math.round(((isDefender ? tb.defMod : tb.atkMod) + (cityTerrain === 'port' ? (tb.portBonus || 0) : 0)) * 100);
  const gearPct = st.gearBonusPct || 0;
  const supplyPct = -(st.supplyPenaltyPct || 0);

  let bldgPct = 0;
  let bldgFirePct = 0;
  if (fac) {
    const cities = factionCities(s, fid);
    if (ut.id === 'infantry' && cities.some(c => c.buildings.includes('academy'))) bldgPct += 3;
    if (ut.id === 'cavalry' && cities.some(c => c.buildings.includes('cav_school'))) bldgPct += 5;
    if (ut.id === 'artillery' && cities.some(c => c.buildings.includes('arsenal'))) bldgFirePct += 5;
    if ((ut.id === 'armored' || ut.id === 'tank') && cities.some(c => c.buildings.includes('armor_school'))) bldgPct += 5;
  }

  let skillPct = 0;
  let skillFirePct = 0;
  if (hasSkill(g, 'wushuang')) { skillPct += 10; morale += 1; }
  if (hasSkill(g, 'inf_pro') && ut.id === 'infantry') skillPct += 12;
  if (hasSkill(g, 'cav_pro') && ut.id === 'cavalry') skillPct += 14;
  if (hasSkill(g, 'art_pro') && ut.id === 'artillery') skillFirePct += 16;
  if (hasSkill(g, 'arm_pro') && (ut.id === 'armored' || ut.id === 'tank')) skillPct += 14;
  if (hasSkill(g, 'siege') && !isDefender && cityTerrain === 'urban') skillPct += 12;
  if (hasSkill(g, 'guard') && isDefender) skillPct += 14;
  if (hasSkill(g, 'speed')) ini += 2;

  const mult = (1 + terrPct / 100) * (1 + loyaltyPct / 100) * (1 + policyPct / 100)
    * (1 + bldgPct / 100) * (1 + skillPct / 100) * (1 + gearPct / 100) * (1 + supplyPct / 100);
  const fireMult = (1 + (tb.fireMod || 0)) * (1 + bldgFirePct / 100) * (1 + skillFirePct / 100)
    * (1 + gearPct / 100) * (1 + supplyPct / 100) * (terrPct < -15 ? 0.85 : 1);

  return {
    atk: Math.max(2, Math.round(atk * mult)),
    def: Math.max(2, Math.round(def * mult)),
    fire: Math.max(2, Math.round(fire * fireMult)),
    ini: Math.max(1, Math.round(ini)),
    morale: Math.max(1, morale),
    isRanged: !!ut.isRanged,
    moraleHit: tb.moraleHit || 0,
    breakdown: {
      terrPct, loyaltyPct, policyPct, bldgPct, bldgFirePct, skillPct, skillFirePct, gearPct, supplyPct,
    },
  };
}

function autoFillFormation(s, genIds) {
  const form = { LF: null, CF: null, RF: null, LB: null, CB: null, RB: null };
  const gens = genIds.map(id => s.generals[id]).filter(g => g && g.alive && g.hp > 0).slice(0, 6);
  const front = [], back = [];
  for (const g of gens) {
    if (D().UNIT_TYPES[g.unitType]?.isRanged) back.push(g);
    else front.push(g);
  }
  front.sort((a, b) => {
    const score = t => (t === 'tank' ? 5 : t === 'armored' ? 4 : t === 'infantry' ? 3 : t === 'cavalry' ? 2 : 1);
    return score(b.unitType) - score(a.unitType) || b.hp - a.hp;
  });
  for (const g of front) {
    const slot = ['CF', 'LF', 'RF', 'CB', 'LB', 'RB'].find(sl => !form[sl]);
    if (slot) form[slot] = g.id;
  }
  for (const g of back) {
    const slot = ['CB', 'LB', 'RB', 'CF', 'LF', 'RF'].find(sl => !form[sl]);
    if (slot) form[slot] = g.id;
  }
  return form;
}

function makeBattleUnit(s, g, fid, slot, terrain, isDefender) {
  const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.infantry;
  const cs = unitCombatStats(s, g, fid, terrain, isDefender);
  return {
    id: g.id, name: g.name, factionId: fid, slot,
    unitType: g.unitType, unitName: ut.name, unitShort: ut.short, lv: g.lv,
    hp: Math.max(1, g.hp), maxHp: g.maxHp || 100,
    morale: cs.morale, maxMorale: cs.morale,
    atk: cs.atk, def: cs.def, fire: cs.fire, ini: cs.ini,
    isRanged: cs.isRanged, moraleHit: cs.moraleHit,
    breakdown: cs.breakdown,
    skills: (g.skills || []).slice(),
    defending: false, alive: true, acted: false, dmgDealt: 0,
  };
}

function getDefenderGenerals(s, defFid, cityId) {
  const fac = s.factions[defFid];
  if (!fac) return [];
  const atCity = fac.generals.filter(id => s.generals[id]?.assignedCity === cityId && s.generals[id]?.hp > 0);
  if (atCity.length >= 3) return atCity.slice(0, 6);
  const others = fac.generals.filter(id => !atCity.includes(id) && s.generals[id]?.hp > 0)
    .sort((a, b) => (s.generals[b].hp || 0) - (s.generals[a].hp || 0));
  const targetMax = Math.min(6, Math.max(2, Math.min(4, Math.ceil(fac.generals.length * 0.6))));
  return [...atCity, ...others].slice(0, targetMax);
}

// 供战前布阵弹窗预览敌方守军情报
function previewDefenders(s, defFid, cityId) {
  const city = s.cities[cityId];
  const ids = getDefenderGenerals(s, defFid, cityId);
  return ids.map(id => {
    const g = s.generals[id];
    const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.infantry;
    const cs = unitCombatStats(s, g, defFid, city.terrain, true);
    return { id: g.id, name: g.name, unitType: g.unitType, unitName: ut.name, unitShort: ut.short, lv: g.lv, hp: g.hp, atk: cs.atk, def: cs.def, fire: cs.fire, ini: cs.ini };
  });
}

function createBattle(s, atkFid, defFid, cityId, atkFormation) {
  const city = s.cities[cityId];
  const atkFac = s.factions[atkFid];
  const defFac = s.factions[defFid];
  if (!city || !atkFac || !defFac) throw new Error('Invalid battle setup');

  if (!atkFac.wars[defFid]) {
    atkFac.wars[defFid] = true; defFac.wars[atkFid] = true;
    delete atkFac.allies[defFid]; delete defFac.allies[atkFid];
    logPush(s, `${atkFac.name} 突袭 ${city.name}，与 ${defFac.name} 开战！`);
  }

  const formA = atkFormation || autoFillFormation(s, atkFac.generals.filter(id => s.generals[id]?.hp > 0).slice(0, 6));
  const formD = autoFillFormation(s, getDefenderGenerals(s, defFid, cityId));

  const atkUnits = {}, defUnits = {};
  for (const sl of BATTLE_SLOTS) {
    const ga = formA[sl];
    atkUnits[sl] = (ga && s.generals[ga] && atkFac.generals.includes(ga) && s.generals[ga].hp > 0)
      ? makeBattleUnit(s, s.generals[ga], atkFid, sl, city.terrain, false) : null;
    const gd = formD[sl];
    defUnits[sl] = (gd && s.generals[gd] && defFac.generals.includes(gd) && s.generals[gd].hp > 0)
      ? makeBattleUnit(s, s.generals[gd], defFid, sl, city.terrain, true) : null;
  }

  const b = {
    cityId, cityName: city.name, terrain: city.terrain,
    terrainLabel: D().TERRAIN_LABEL[city.terrain] || city.terrain,
    hasFort: city.buildings.includes('fort'),
    atkFid, atkName: atkFac.short, atkColor: atkFac.color,
    defFid, defName: defFac.short, defColor: defFac.color,
    round: 1, atk: atkUnits, def: defUnits,
    seed: (s.seed || 19250101) + s.turn * 97 + cityId.charCodeAt(1),
    _rng: ((s.seed || 19250101) + s.turn * 97 + cityId.charCodeAt(1)) >>> 0,
    logs: [`【${city.name}·${D().TERRAIN_LABEL[city.terrain] || '平原'}】${atkFac.short} 进攻 ${defFac.short}！${city.buildings.includes('fort') ? '（敌有防御工事）' : ''}`],
    winner: null, retreated: false, resolved: false, lastHits: [], turnQueue: [],
  };

  promoteBackRows(b);
  rebuildTurnQueue(b);
  checkBattleEnd(b);
  return b;
}

function livingUnits(grid) { return BATTLE_SLOTS.map(sl => grid[sl]).filter(u => u && u.alive && u.hp > 0); }

function promoteBackRows(b) {
  for (const side of ['atk', 'def']) {
    const grid = b[side];
    for (const w of ['L', 'C', 'R']) {
      const f = WING_FRONT[w], bk = WING_BACK[w];
      if ((!grid[f] || !grid[f].alive || grid[f].hp <= 0) && grid[bk] && grid[bk].alive && grid[bk].hp > 0) {
        grid[f] = grid[bk]; grid[f].slot = f; grid[bk] = null;
        b.logs.unshift(`${side === 'atk' ? b.atkName : b.defName} ${grid[f].name} 补位至前线【${f}】`);
      }
    }
  }
}

function getTurnOrder(b) {
  const all = [];
  for (const side of ['atk', 'def']) {
    for (const sl of BATTLE_SLOTS) {
      const u = b[side][sl];
      if (u && u.alive && u.hp > 0) all.push({ side, slot: sl, id: u.id, name: u.name, unitShort: u.unitShort, ini: u.ini, isAtk: side === 'atk' ? 1 : 0 });
    }
  }
  all.sort((a, z) => z.ini - a.ini || z.isAtk - a.isAtk || BATTLE_SLOTS.indexOf(a.slot) - BATTLE_SLOTS.indexOf(z.slot));
  return all;
}

function rebuildTurnQueue(b) {
  for (const side of ['atk', 'def']) for (const sl of BATTLE_SLOTS) if (b[side][sl]) b[side][sl].acted = false;
  b.turnQueue = getTurnOrder(b).map(x => ({ side: x.side, id: x.id }));
}

function findUnitById(b, side, id) {
  for (const sl of BATTLE_SLOTS) {
    const u = b[side][sl];
    if (u && u.id === id && u.alive && u.hp > 0) return { unit: u, slot: sl };
  }
  return null;
}

function getCurrentActor(b) {
  if (b.winner) return null;
  while (b.turnQueue.length > 0) {
    const next = b.turnQueue[0];
    const found = findUnitById(b, next.side, next.id);
    if (found && !found.unit.acted) return { side: next.side, slot: found.slot, unit: found.unit };
    b.turnQueue.shift();
  }
  if (b.round >= MAX_BATTLE_ROUNDS) {
    b.winner = 'def';
    b.logs.unshift(`激战满 ${MAX_BATTLE_ROUNDS} 回合，守军 ${b.defName} 成功守住 ${b.cityName}！`);
    return null;
  }
  b.round += 1;
  rebuildTurnQueue(b);
  return getCurrentActor(b);
}

// 战场顶部行动顺序条（显示接下来 limit 名行动单位）
function getUpcomingOrder(b, limit = 7) {
  if (b.winner) return [];
  const list = [];
  for (const item of b.turnQueue) {
    const found = findUnitById(b, item.side, item.id);
    if (found && !found.unit.acted) {
      list.push({ side: item.side, slot: found.slot, id: found.unit.id, name: found.unit.name, unitShort: found.unit.unitShort, ini: found.unit.ini, isCurrent: list.length === 0 });
    }
    if (list.length >= limit) break;
  }
  return list;
}

function getValidTargets(b, actor) {
  if (!actor) return [];
  const eg = b[actor.side === 'atk' ? 'def' : 'atk'];
  if (actor.unit.isRanged) return BATTLE_SLOTS.filter(sl => eg[sl] && eg[sl].alive && eg[sl].hp > 0);
  const w = OPPOSITE_WING[actor.slot];
  const oppF = WING_FRONT[w], oppB = WING_BACK[w];
  if (eg[oppF] && eg[oppF].alive && eg[oppF].hp > 0) return [oppF];
  if (eg[oppB] && eg[oppB].alive && eg[oppB].hp > 0) return [oppB];
  const anyF = FRONT_SLOTS.filter(sl => eg[sl] && eg[sl].alive && eg[sl].hp > 0);
  if (anyF.length > 0) return anyF;
  return BACK_SLOTS.filter(sl => eg[sl] && eg[sl].alive && eg[sl].hp > 0);
}

function checkBattleEnd(b) {
  const aN = livingUnits(b.atk).length, dN = livingUnits(b.def).length;
  if (aN === 0 && dN === 0) { b.winner = 'def'; return 'def'; }
  if (dN === 0) { b.winner = 'atk'; b.logs.unshift(`${b.atkName} 击溃守军，夺下战果！`); return 'atk'; }
  if (aN === 0) { b.winner = 'def'; b.logs.unshift(`${b.defName} 击退来敌，守住 ${b.cityName}！`); return 'def'; }
  return null;
}

// 核心同源伤害计算（previewAttack 与 executeAction 共用！）
function calcDamageSingle(u, tgt, action, terrain, jitter) {
  const moraleMult = moraleMultOf(u.morale);
  const defRed = tgt.defending ? 0.5 : 1.0;
  const ctr = D().getCounterBonus(u.unitType, tgt.unitType, terrain);
  const ctrMult = 1 + ctr.pct / 100;
  let baseRaw = 0;
  let minFloor = 4;

  if (action === 'shoot' && u.isRanged) {
    baseRaw = u.fire * 1.45 - tgt.def * 0.35 + 6;
  } else if (action === 'shoot') {
    baseRaw = u.fire * 1.90 - tgt.def * 0.65 + 7;
  } else {
    baseRaw = u.atk * 2.55 - tgt.def * 0.78 + 9;
    minFloor = 6;
  }
  const dmg = Math.max(minFloor, Math.round(baseRaw * moraleMult * ctrMult * jitter * defRed));
  return { dmg, ctr, moraleMult, defRed };
}

function calcCounterSingle(u, tgt, jitter) {
  return Math.max(2, Math.round((tgt.atk * 0.85 - u.def * 0.45 + 3) * jitter));
}

// 攻击前全透明预览！
function previewAttack(b, actor, action, targetSlot) {
  if (!b || !actor) return null;
  const u = actor.unit;
  const enemySide = actor.side === 'atk' ? 'def' : 'atk';
  const eg = b[enemySide];
  const valid = getValidTargets(b, actor);
  if (!valid.length) return null;

  const bd = u.breakdown || {};
  const bonusTags = [];
  if (bd.terrPct) bonusTags.push(`地形${bd.terrPct > 0 ? '+' : ''}${bd.terrPct}%`);
  if (bd.policyPct) bonusTags.push(`国策${bd.policyPct > 0 ? '+' : ''}${bd.policyPct}%`);
  if (bd.bldgPct) bonusTags.push(`设施+${bd.bldgPct}%`);
  if (bd.bldgFirePct && action === 'shoot') bonusTags.push(`兵工厂+${bd.bldgFirePct}%`);
  if (bd.skillPct) bonusTags.push(`特技+${bd.skillPct}%`);
  if (bd.skillFirePct && action === 'shoot') bonusTags.push(`炮技+${bd.skillFirePct}%`);
  if (bd.gearPct) bonusTags.push(`外械+${bd.gearPct}%`);
  if (bd.loyaltyPct) bonusTags.push(`忠诚${bd.loyaltyPct}%`);
  if (bd.supplyPct) bonusTags.push(`超补给${bd.supplyPct}%`);

  if (action === 'shoot' && u.isRanged) {
    const moraleChance = Math.min(95, Math.round((0.38 + (u.moraleHit || 0)) * 100));
    const list = valid.map(sl => {
      const t = eg[sl];
      const lo = calcDamageSingle(u, t, 'shoot', b.terrain, 0.88);
      const hi = calcDamageSingle(u, t, 'shoot', b.terrain, 1.12);
      return { slot: sl, name: t.name, unitShort: t.unitShort, hp: t.hp, minDmg: lo.dmg, maxDmg: hi.dmg, canKill: hi.dmg >= t.hp, defending: t.defending };
    });
    return { isAoe: true, action: 'shoot', actorName: u.name, actorUnit: u.unitName, moraleChance, bonusTags, targets: list };
  }

  const tSlot = valid.includes(targetSlot) ? targetSlot : valid[0];
  const t = eg[tSlot];
  const lo = calcDamageSingle(u, t, action, b.terrain, 0.88);
  const hi = calcDamageSingle(u, t, action, b.terrain, 1.12);
  let counterMin = 0, counterMax = 0;
  if (action === 'assault' && !t.isRanged && lo.dmg < t.hp) {
    counterMin = calcCounterSingle(u, t, 0.85);
    counterMax = calcCounterSingle(u, t, 1.10);
  }
  const moraleChance = action === 'shoot' ? Math.round((0.22 + (u.moraleHit || 0)) * 100) : (hi.dmg >= 26 ? 100 : 0);
  return {
    isAoe: false, action, targetSlot: tSlot,
    actorName: u.name, actorUnit: u.unitName,
    targetName: t.name, targetUnit: t.unitName, targetHp: t.hp, targetDefending: t.defending,
    minDmg: lo.dmg, maxDmg: hi.dmg,
    counterMin, counterMax,
    ctrPct: lo.ctr.pct, ctrLabel: lo.ctr.label,
    moraleMult: lo.moraleMult, moraleChance,
    canKill: hi.dmg >= t.hp,
    bonusTags,
  };
}

function executeAction(b, action, targetSlot) {
  const actor = getCurrentActor(b);
  if (!actor) return { ok: false, msg: '战斗已结束' };
  const u = actor.unit;
  u.defending = false; u.acted = true;
  b.turnQueue.shift();

  const enemySide = actor.side === 'atk' ? 'def' : 'atk';
  const eg = b[enemySide];
  const hits = [];
  let line = '';

  if (action === 'retreat') {
    b.retreated = true;
    b.winner = actor.side === 'atk' ? 'def' : 'atk';
    line = `${actor.side === 'atk' ? b.atkName : b.defName} 主动撤退，保存主力！`;
    b.logs.unshift(line); b.lastHits = [];
    return { ok: true, line, hits: [], winner: b.winner };
  }
  if (action === 'defend') {
    u.defending = true;
    u.morale = Math.min(u.maxMorale, u.morale + 1);
    line = `${u.name}（${u.unitShort}）就地防御，士气+1（减伤50%）`;
    b.logs.unshift(line);
    b.lastHits = [{ side: actor.side, slot: actor.slot, text: '防御', kind: 'buff' }];
    return { ok: true, line, hits: b.lastHits, winner: b.winner };
  }

  const valid = getValidTargets(b, actor);
  if (!valid.length) { checkBattleEnd(b); return { ok: true, line: '无目标', hits: [], winner: b.winner }; }

  if (action === 'shoot' && u.isRanged) {
    let total = 0;
    for (const sl of valid) {
      const tgt = eg[sl];
      const jitter = 0.88 + rand(b) * 0.24;
      const { dmg } = calcDamageSingle(u, tgt, 'shoot', b.terrain, jitter);
      tgt.hp = Math.max(0, tgt.hp - dmg); total += dmg;
      let mDmg = 0;
      if (tgt.morale > 0 && rand(b) < 0.38 + (u.moraleHit || 0)) { tgt.morale -= 1; mDmg = 1; }
      const killed = tgt.hp <= 0;
      if (killed) tgt.alive = false;
      hits.push({ side: enemySide, slot: sl, dmg, moraleDmg: mDmg, killed, kind: 'art' });
    }
    u.dmgDealt += total;
    line = `【炮击】${u.name} 轰击敌全军（总伤 ${total}）${hits.some(h => h.killed) ? '，击溃敌部！' : ''}`;
  } else if (action === 'shoot') {
    const tSlot = valid.includes(targetSlot) ? targetSlot : valid[0];
    const tgt = eg[tSlot];
    const jitter = 0.88 + rand(b) * 0.24;
    const { dmg, ctr } = calcDamageSingle(u, tgt, 'shoot', b.terrain, jitter);
    tgt.hp = Math.max(0, tgt.hp - dmg); u.dmgDealt += dmg;
    let mDmg = 0;
    if (tgt.morale > 0 && rand(b) < 0.22 + (u.moraleHit || 0)) { tgt.morale -= 1; mDmg = 1; }
    const killed = tgt.hp <= 0;
    if (killed) tgt.alive = false;
    hits.push({ side: enemySide, slot: tSlot, dmg, moraleDmg: mDmg, killed, kind: 'shoot' });
    line = `【射击】${u.name} → ${tgt.name} -${dmg}${ctr.pct ? `(${ctr.label})` : ''}${killed ? '（击溃！）' : ''}`;
  } else {
    const tSlot = valid.includes(targetSlot) ? targetSlot : valid[0];
    const tgt = eg[tSlot];
    const jitter = 0.88 + rand(b) * 0.24;
    const { dmg, ctr } = calcDamageSingle(u, tgt, 'assault', b.terrain, jitter);
    tgt.hp = Math.max(0, tgt.hp - dmg); u.dmgDealt += dmg;
    let mDmg = 0;
    if (tgt.morale > 0 && dmg >= 26) { tgt.morale -= 1; mDmg = 1; }
    const killed = tgt.hp <= 0;
    if (killed) tgt.alive = false;
    hits.push({ side: enemySide, slot: tSlot, dmg, moraleDmg: mDmg, killed, kind: 'assault' });
    let counterTxt = '';
    if (!killed && !tgt.isRanged) {
      const cDmg = calcCounterSingle(u, tgt, 0.85 + rand(b) * 0.25);
      u.hp = Math.max(1, u.hp - cDmg);
      hits.push({ side: actor.side, slot: actor.slot, dmg: cDmg, moraleDmg: 0, killed: false, kind: 'counter' });
      counterTxt = `，反击 -${cDmg}`;
    }
    line = `【突击】${u.name} → ${tgt.name} -${dmg}${ctr.pct ? `(${ctr.label})` : ''}${killed ? '（击溃！）' : counterTxt}`;
  }

  b.logs.unshift(line);
  if (b.logs.length > 40) b.logs.length = 40;
  b.lastHits = hits;
  promoteBackRows(b);
  const w = checkBattleEnd(b);
  return { ok: true, line, hits, winner: w };
}

function stepBattleAI(b) {
  const actor = getCurrentActor(b);
  if (!actor) return null;
  const u = actor.unit;
  const valid = getValidTargets(b, actor);
  if (!valid.length) return executeAction(b, 'defend');
  if (u.isRanged) return executeAction(b, 'shoot', valid[0]);
  if (u.hp < 22 && u.morale <= 1) return executeAction(b, 'defend');
  const enemySide = actor.side === 'atk' ? 'def' : 'atk';
  const tgt = valid.slice().sort((a, z) => (b[enemySide][a].hp || 999) - (b[enemySide][z].hp || 999))[0];
  return executeAction(b, u.fire > u.atk + 2 ? 'shoot' : 'assault', tgt);
}

function resolveAutoBattle(b) {
  let guard = 0;
  while (!b.winner && guard++ < 160) stepBattleAI(b);
  if (!b.winner) checkBattleEnd(b);
  return b;
}

function applyBattleResult(s, b) {
  if (b.resolved) return { ok: false, msg: '战果已结算' };
  b.resolved = true;
  const city = s.cities[b.cityId];
  const atkFac = s.factions[b.atkFid];
  const defFac = s.factions[b.defFid];
  const defRecover = calcStats(s, b.defFid)?.techBonuses?.defRecover;

  const levelUps = [];
  const syncSide = (side, isWinner) => {
    for (const sl of BATTLE_SLOTS) {
      const bu = b[side][sl];
      if (!bu) continue;
      const g = s.generals[bu.id];
      if (!g) continue;
      const minRetain = (side === 'def' && !isWinner && defRecover) ? 18 : (b.retreated ? 15 : 8);
      g.hp = bu.alive ? Math.max(minRetain, bu.hp) : minRetain;
      const xpGain = (isWinner ? 45 : 20) + Math.min(35, Math.round(bu.dmgDealt / 3));
      g.xp = (g.xp || 0) + xpGain;
      while (g.xp >= g.lv * 100 && g.lv < 10) { g.xp -= g.lv * 100; g.lv += 1; levelUps.push(`${g.name} 升至 Lv.${g.lv}`); }
      if (isWinner && !g.isCommander) g.loyalty = Math.min(100, g.loyalty + 3);
    }
  };
  syncSide('atk', b.winner === 'atk');
  syncSide('def', b.winner === 'def');

  let outcomeText = '', captured = false, fortBroken = false;
  if (b.winner === 'atk') {
    if (city.buildings.includes('fort')) {
      city.buildings.splice(city.buildings.indexOf('fort'), 1);
      fortBroken = true;
      city.security = Math.max(20, city.security - 15);
      outcomeText = `${city.name} 的【防御工事】被摧毁，守军抵挡住本次攻城！`;
      logPush(s, outcomeText);
    } else {
      city.owner = b.atkFid;
      city.security = Math.max(25, city.security - 25);
      captured = true;
      const survivors = BATTLE_SLOTS.map(sl => b.atk[sl]).filter(u => u && u.alive);
      if (survivors.length && s.generals[survivors[0].id]) s.generals[survivors[0].id].assignedCity = city.id;
      const defRem = factionCities(s, b.defFid);
      for (const gid of defFac.generals) {
        const g = s.generals[gid];
        if (g && g.assignedCity === city.id) g.assignedCity = defRem.length ? defRem[0].id : null;
      }
      outcomeText = `${atkFac.name} 攻克 ${city.name}！`;
      logPush(s, outcomeText);
      if (defRem.length === 0) {
        defFac.eliminated = true; defFac.capital = null;
        for (const gid of [...defFac.generals, ...defFac.pool]) {
          const g = s.generals[gid];
          if (g) { g.factionId = null; g.assignedCity = null; if (!s.globalPool.includes(gid)) s.globalPool.push(gid); }
        }
        defFac.generals = []; defFac.pool = [];
        outcomeText += ` ${defFac.name} 势力覆灭！`;
        logPush(s, `${defFac.name} 势力覆灭！`);
      } else if (defFac.capital === city.id) {
        defFac.capital = defRem[0].id;
      }
    }
  } else {
    outcomeText = `${defFac.name} 成功守住 ${city.name}！`;
    logPush(s, outcomeText);
  }
  checkGameWinner(s);
  return { ok: true, winner: b.winner, captured, fortBroken, levelUps, msg: outcomeText };
}

function checkGameWinner(s) {
  const playerCities = factionCities(s, s.playerFid).length;
  if (playerCities === 0) { s.winner = { fid: null, text: '我方据点尽失，遗憾败北……' }; return; }
  const domesticAlive = Object.values(s.factions).filter(f => !f.eliminated && !f.isForeign);
  if (playerCities >= 36 || (domesticAlive.length === 1 && domesticAlive[0].id === s.playerFid)) {
    s.winner = { fid: s.playerFid, text: `${s.factions[s.playerFid].name} 统合神州大半河山，大业已成！` };
  }
}

// ─── 回合结算 & AI ────────────────────────────────────────────────
function applyEconomyAndRecovery(s, fid) {
  const fac = s.factions[fid];
  if (!fac || fac.eliminated) return;
  const st = calcStats(s, fid);

  if (fac.reform) {
    fac.reform.progress += Math.max(1, fac.ap * 2 + st.reformPower);
    if (fac.reform.progress >= fac.reform.needed) {
      const catDef = D().POLICIES[fac.reform.cat];
      const opt = catDef.options[fac.reform.target];
      fac.policies[fac.reform.cat] = fac.reform.target;
      fac.reform = null;
      if (fid === s.playerFid) logPush(s, `改革完成！${catDef.label}变更为【${opt.name}】`);
    }
  }

  fac.funds = Math.max(0, fac.funds + st.net);
  fac.corruption = st.corruption;

  const pEco = policyOpt(fac, 'economy');
  const pIde = policyOpt(fac, 'ideology');
  const cities = factionCities(s, fid);
  for (const c of cities) {
    let secDelta = (pEco.secDelta || 0) + (pIde.secDelta || 0) + st.radioCount;
    if (c.buildings.includes('police')) secDelta += 6;
    if (c.buildings.includes('road')) secDelta += 2;
    c.security = clamp(c.security + secDelta, 15, cityMaxSecurity(c));
    c.supply = Math.min(c.supplyMax, c.supply + 2);
  }

  const hasAc = cities.some(c => c.buildings.includes('academy'));
  const hasCv = cities.some(c => c.buildings.includes('cav_school'));
  const hasAr = cities.some(c => c.buildings.includes('arsenal'));
  const overPenalty = st.supplyOver || 0;
  for (const gid of fac.generals) {
    const g = s.generals[gid];
    if (!g || !g.alive) continue;
    let heal = 5 - overPenalty;
    if (hasAc && (g.unitType === 'infantry' || g.unitType === 'militia')) heal += 4;
    if (hasCv && g.unitType === 'cavalry') heal += 6;
    if (hasAr && g.unitType === 'artillery') heal += 4;
    if (st.radioCount > 0 && g.unitType === 'militia') heal += 3;
    if (hasSkill(g, 'trainer')) heal += 3;
    g.hp = clamp(g.hp + Math.max(0, heal), 1, g.maxHp);
    if (!g.isCommander && g.loyalty < 85 && st.net >= 0) g.loyalty = Math.min(85, g.loyalty + 1);
  }
}

function runAITurn(s, fid) {
  const fac = s.factions[fid];
  if (!fac || fac.eliminated || fid === s.playerFid) return;
  if (fac.isForeign && s.turn < 3) return;
  const cities = factionCities(s, fid);
  if (!cities.length) return;

  if (fac.ap > 0 && fac.funds >= 150) {
    const targetC = cities[Math.floor(rand(s) * cities.length)];
    if (targetC.security < 65) doSecurity(s, fid, targetC.id);
    else if (targetC.buildings.length < 3 && fac.funds >= 220) {
      for (const bId of ['factory', 'academy', 'police', 'road', 'arsenal']) {
        if (canBuildInCity(s, fid, targetC.id, bId).ok) { buildStructure(s, fid, targetC.id, bId); break; }
      }
    } else if (targetC.trade < 9) doInvest(s, fid, targetC.id);
  }
  if (fac.ap > 0 && fac.generals.length < 6 && fac.pool.length > 0 && fac.funds >= 140 && s.cities[fac.capital]) {
    const cap = s.cities[fac.capital];
    recruitUnit(s, fid, cap.id, cap.buildings.includes('academy') ? 'infantry' : 'militia', fac.pool[0]);
  }
  if (s.turn >= 2 && fac.ap > 0 && fac.generals.length >= 3 && !fac.isForeign) {
    const targets = attackableTargets(s, fid).filter(cid => fac.wars[s.cities[cid].owner] && (s.cities[cid].owner !== s.playerFid || s.turn >= 3));
    if (targets.length && rand(s) < 0.35) {
      const tCid = targets[0];
      if (fac.generals.filter(id => s.generals[id]?.hp >= 55).length >= 3) {
        fac.ap -= 1;
        const b = createBattle(s, fid, s.cities[tCid].owner, tCid);
        resolveAutoBattle(b);
        applyBattleResult(s, b);
      }
    }
  }
}

function endTurn(s) {
  if (s.winner) return { ok: false, msg: '游戏已分胜负' };
  applyEconomyAndRecovery(s, s.playerFid);
  for (const fid of Object.keys(s.factions)) {
    if (fid === s.playerFid) continue;
    const fac = s.factions[fid];
    if (fac.eliminated) continue;
    const st = calcStats(s, fid);
    fac.ap = st.maxAp; fac.maxAp = st.maxAp;
    runAITurn(s, fid);
    if (!fac.eliminated) applyEconomyAndRecovery(s, fid);
  }
  s.turn += 1;
  const pFac = s.factions[s.playerFid];
  const pst = calcStats(s, s.playerFid);
  pFac.ap = pst.maxAp; pFac.maxAp = pst.maxAp;
  checkGameWinner(s);
  const dueEventId = checkAndQueueMonthlyEvent(s);
  const msg = `进入 ${D().formatDateV4(s.turn)}：AP ${pFac.ap}/${pFac.maxAp}，净收支 ${pst.net >= 0 ? '+' : ''}${pst.net}`;
  logPush(s, msg);
  return { ok: true, msg, dueEventId };
}

globalThis.V4Engine = Object.freeze({
  BATTLE_SLOTS, FRONT_SLOTS, BACK_SLOTS, MAX_BATTLE_ROUNDS,
  neighbors, isAdjacent, factionCities, attackableTargets,
  policyOpt, cityMaxSecurity, calcStats, explainInvest,
  spendAP, doInvest, doSecurity, canBuildInCity, buildStructure, demolishStructure,
  canRecruitTypeInCity, availableUnitTypesInCity, recruitUnit, reinforceUnit, changeUnitType, assignGeneralCity, fireGeneral,
  estimateReformTurns, startReform, cancelReform,
  explainDiplomacyChance, diplomacyAction,
  checkAndQueueMonthlyEvent, applyEventChoice,
  unitCombatStats, autoFillFormation, previewDefenders, createBattle,
  promoteBackRows, getTurnOrder, getUpcomingOrder, getCurrentActor, getValidTargets,
  previewAttack, executeAction, stepBattleAI, resolveAutoBattle, applyBattleResult,
  endTurn,
});
})();
