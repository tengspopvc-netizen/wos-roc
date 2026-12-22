/* WOS-ROC v3.0 (民国无双式精简高清版) 纯逻辑内核 + 六格三翼回合战斗引擎
   完全原创实现，无外部依赖，可直接由 Node 单元测试与浏览器前端共用。 */
(() => {
'use strict';

const BATTLE_SLOTS = ['LF', 'CF', 'RF', 'LB', 'CB', 'RB'];
const FRONT_SLOTS = ['LF', 'CF', 'RF'];
const BACK_SLOTS = ['LB', 'CB', 'RB'];
const OPPOSITE_WING = { LF: 'L', LB: 'L', CF: 'C', CB: 'C', RF: 'R', RB: 'R' };
const WING_FRONT = { L: 'LF', C: 'CF', R: 'RF' };
const WING_BACK = { L: 'LB', C: 'CB', R: 'RB' };
const MAX_BATTLE_ROUNDS = 10;

const D = () => globalThis.V3Data;
const DB = () => globalThis.DB;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function logPush(s, msg) {
  if (!s.logs) s.logs = [];
  const prefix = `[${D().shortDateV3(s.turn)}] `;
  s.logs.unshift(prefix + msg);
  if (s.logs.length > 60) s.logs.length = 60;
}

// 简单可复现 PRNG（确保测试稳定）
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
  const roads = DB().roads || [];
  for (const [a, b] of roads) {
    if (!adj[a]) adj[a] = new Set();
    if (!adj[b]) adj[b] = new Set();
    adj[a].add(b);
    adj[b].add(a);
  }
  _adjCache = {};
  for (const k of Object.keys(adj)) _adjCache[k] = [...adj[k]];
  return _adjCache;
}

function neighbors(cid) {
  return (buildAdj()[cid] || []).slice();
}

function isAdjacent(a, b) {
  return (buildAdj()[a] || []).includes(b);
}

function factionCities(s, fid) {
  return Object.values(s.cities).filter(c => c.owner === fid);
}

function attackableTargets(s, fid) {
  const own = factionCities(s, fid);
  const out = new Set();
  for (const c of own) {
    for (const n of neighbors(c.id)) {
      const nc = s.cities[n];
      if (nc && nc.owner !== fid) out.add(n);
    }
  }
  return [...out];
}

// ─── 势力数值计算（AP公式 / 收入 / 补给 / 腐败 / 改革力）───────────
function policyOpt(fac, cat) {
  const id = fac?.policies?.[cat];
  return D().POLICIES[cat]?.options?.[id] || Object.values(D().POLICIES[cat].options)[0];
}

function cityMaxSecurity(city) {
  return city.buildings.includes('court') ? 120 : 100;
}

function hasSkill(g, skillId) {
  return Array.isArray(g?.skills) && g.skills.includes(skillId);
}

function calcStats(s, fid) {
  const fac = s.factions[fid];
  if (!fac) return null;
  const cities = factionCities(s, fid);
  const pPow = policyOpt(fac, 'power');
  const pEco = policyOpt(fac, 'economy');
  const pIde = policyOpt(fac, 'ideology');
  const pMil = policyOpt(fac, 'military');

  let rawIncome = 0;
  let supplyMax = 0;
  let pol = pPow.polBonus || 0;
  let indTotal = pEco.indBonus || 0;
  let courtCount = 0;
  let uniCount = 0;
  let radioCount = 0;
  let factoryCount = 0;

  for (const c of cities) {
    const secFactor = clamp(c.security / 80, 0.45, 1.35);
    let cIncome = 24 + c.trade * 9;
    let cSup = c.supplyMax;
    let cPol = c.pol;

    for (const b of c.buildings) {
      if (b === 'factory') { cIncome += 18; cSup += 3; indTotal += 1; factoryCount++; }
      if (b === 'road') { cSup += 2; }
      if (b === 'gov_office') { cPol += 1; }
      if (b === 'court') { courtCount++; }
      if (b === 'university') { uniCount++; }
      if (b === 'radio') { radioCount++; }
    }
    if (c.id === fac.capital) cPol *= 2;
    rawIncome += cIncome * secFactor;
    supplyMax += cSup;
    pol += cPol;
    indTotal += c.ind || 0;
  }

  // 民政能臣加成
  let adminCount = 0;
  for (const gid of fac.generals) {
    const g = s.generals[gid];
    if (g && g.alive && hasSkill(g, 'admin')) adminCount++;
  }
  const adminIncomeMult = 1 + Math.min(0.24, adminCount * 0.06);

  // 腐败计算
  let corruption = 6 + Math.max(0, cities.length - 4) * 1.1;
  corruption += (pPow.corruptMod || 0) + (pEco.corruptMod || 0);
  corruption -= courtCount * 2 + uniCount * 1 + adminCount * 1;
  corruption = clamp(Math.round(corruption), 0, 45);

  const taxMult = pEco.taxMult || 1;
  const income = Math.round(rawIncome * taxMult * adminIncomeMult * (1 - corruption / 100));

  // 补给上限
  supplyMax = Math.round(supplyMax * (pPow.supplyMult || 1) * (pIde.supplyMult || 1));

  // 军队维护费 & 补给占用
  let upkeep = 0;
  let supplyUsed = 0;
  for (const gid of fac.generals) {
    const g = s.generals[gid];
    if (!g || !g.alive) continue;
    const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.militia;
    upkeep += Math.round(ut.cost * 0.08 + g.lv * 2);
    supplyUsed += Math.max(1, Math.round(ut.supply / 25));
  }

  // 行动点 AP 公式：基础2 + floor(sqrt(政治力))，上限10；军阀割据保底4
  const minAp = pPow.minAp || 2;
  const maxAp = clamp(Math.max(minAp, 2 + Math.floor(Math.sqrt(Math.max(0, pol)))), 2, 10);

  // 改革力
  const reformPower = Math.max(1, 2 + uniCount * 3 + (pPow.reformMod || 0) + (cities.some(c => c.buildings.includes('gov_office')) ? 1 : 0));

  return {
    cities: cities.length,
    income,
    upkeep,
    net: income - upkeep,
    supplyUsed,
    supplyMax: Math.max(4, supplyMax),
    pol,
    maxAp,
    corruption,
    reformPower,
    maxSlots: pPow.slots || 3,
    radioCount,
    factoryCount,
    indTotal,
    costMult: pEco.costMult || 1,
    recruitMult: pMil.recruitMult || 1,
    investBonus: pEco.investBonus || 0,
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

function spendAP(s, fid, n = 1) {
  const fac = s.factions[fid];
  if (!fac) return { ok: false, msg: '势力不存在' };
  if (fac.ap < n) return { ok: false, msg: `行动点不足（需要 ${n}，当前 ${fac.ap}）` };
  fac.ap -= n;
  return { ok: true };
}

// ─── 内政与城建指令 ────────────────────────────────────────────────
function doInvest(s, fid, cid) {
  const fac = s.factions[fid];
  const city = s.cities[cid];
  if (!fac || !city || city.owner !== fid) return { ok: false, msg: '非本方据点' };
  if (city.trade >= 12) return { ok: false, msg: '商业已达上限（12）' };
  const cost = 40;
  if (fac.funds < cost) return { ok: false, msg: `资金不足（需 ${cost}）` };
  const apRes = spendAP(s, fid, 1);
  if (!apRes.ok) return apRes;

  const st = calcStats(s, fid);
  const gain = 1 + (city.buildings.includes('road') ? 1 : 0) + (st.investBonus || 0);
  fac.funds -= cost;
  city.trade = Math.min(12, city.trade + gain);
  const msg = `${city.name} 投资成功：商业 +${gain}（现 ${city.trade}/12）`;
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
  const msg = `${city.name} 治安整顿：+${gain}%（现 ${city.security}%）`;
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

// ─── 军事与人才指令 ────────────────────────────────────────────────
function canRecruitTypeInCity(city, type) {
  const ut = D().UNIT_TYPES[type];
  if (!ut) return false;
  if (ut.canRecruitAnywhere || !ut.reqBuilding) return true;
  return city.buildings.includes(ut.reqBuilding);
}

function availableUnitTypesInCity(city) {
  return Object.keys(D().UNIT_TYPES).filter(t => canRecruitTypeInCity(city, t));
}

function recruitUnit(s, fid, cid, type, pid) {
  const fac = s.factions[fid];
  const city = s.cities[cid];
  const ut = D().UNIT_TYPES[type];
  if (!fac || !city || !ut || city.owner !== fid) return { ok: false, msg: '无效据点或兵种' };
  if (!canRecruitTypeInCity(city, type)) {
    const reqName = D().BUILDINGS[ut.reqBuilding]?.name || ut.reqBuilding;
    return { ok: false, msg: `需先建造【${reqName}】` };
  }
  const st = calcStats(s, fid);
  const cost = Math.round(ut.cost * (st.recruitMult || 1));
  if (fac.funds < cost) return { ok: false, msg: `资金不足（需 ${cost}）` };
  if (fac.ap < 1) return { ok: false, msg: '行动点不足' };

  // 查找待募将领（先从本势力名册，再从在野池）
  let gen = pid ? s.generals[pid] : null;
  let fromPool = null;
  if (gen && fac.pool.includes(gen.id)) fromPool = 'fac';
  else if (gen && s.globalPool.includes(gen.id)) fromPool = 'global';
  else if (!pid) {
    if (fac.pool.length) { gen = s.generals[fac.pool[0]]; fromPool = 'fac'; }
    else if (s.globalPool.length) { gen = s.generals[s.globalPool[0]]; fromPool = 'global'; }
  }
  if (!gen || !fromPool) return { ok: false, msg: '暂无待召将领' };

  fac.ap -= 1;
  fac.funds -= cost;
  if (fromPool === 'fac') fac.pool = fac.pool.filter(id => id !== gen.id);
  else s.globalPool = s.globalPool.filter(id => id !== gen.id);

  gen.factionId = fid;
  gen.unitType = type;
  gen.hp = ut.maxHp;
  gen.maxHp = ut.maxHp;
  gen.assignedCity = cid;
  gen.alive = true;
  if (!fac.generals.includes(gen.id)) fac.generals.push(gen.id);

  const msg = `${city.name} 招募 ${gen.name}（${ut.name}，花费 ${cost}）`;
  logPush(s, msg);
  return { ok: true, msg, generalId: gen.id };
}

function hireGeneral(s, fid, pid, cid) {
  const fac = s.factions[fid];
  const targetCid = cid && s.cities[cid]?.owner === fid ? cid : fac?.capital;
  const g = s.generals[pid];
  if (!fac || !targetCid || !g) return { ok: false, msg: '参数无效' };
  const inFac = fac.pool.includes(pid);
  const inGlobal = s.globalPool.includes(pid);
  if (!inFac && !inGlobal) return { ok: false, msg: '该人物不在可召名册中' };
  const type = g.kind === '武' && s.cities[targetCid].buildings.includes('academy') ? 'infantry' : 'militia';
  return recruitUnit(s, fid, targetCid, type, pid);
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
  // 任意己方据点建有对应设施即可换装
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

function assignGeneralCity(s, fid, uid, cid) {
  const fac = s.factions[fid];
  const g = s.generals[uid];
  const city = s.cities[cid];
  if (!fac || !g || !city || city.owner !== fid || !fac.generals.includes(uid)) return { ok: false, msg: '无效调动' };
  g.assignedCity = cid;
  return { ok: true, msg: `${g.name} 驻防 ${city.name}` };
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
  const msg = `${g.name} 已解编返回名册`;
  logPush(s, msg);
  return { ok: true, msg };
}

// ─── 政体改革 ──────────────────────────────────────────────────────
function startReform(s, fid, cat, optId) {
  const fac = s.factions[fid];
  const catDef = D().POLICIES[cat];
  const next = catDef?.options?.[optId];
  if (!fac || !catDef || !next) return { ok: false, msg: '无效国策' };
  if (fac.policies[cat] === optId) return { ok: false, msg: '当前已实施该政策' };
  const old = catDef.options[fac.policies[cat]] || { cost: 2 };
  const needed = (old.cost + next.cost) * 2;
  fac.reform = { cat, target: optId, progress: 0, needed };
  const msg = `开启改革：${catDef.label} → 【${next.name}】（需进度 ${needed}，每回合剩余AP自动推进）`;
  logPush(s, msg);
  return { ok: true, msg };
}

function cancelReform(s, fid) {
  const fac = s.factions[fid];
  if (!fac || !fac.reform) return { ok: false, msg: '当前无进行中的改革' };
  fac.reform = null;
  return { ok: true, msg: '已中止当前改革' };
}

// ─── 外交指令 ──────────────────────────────────────────────────────
function diploBonus(s, fid) {
  const fac = s.factions[fid];
  let b = 0;
  for (const gid of fac.generals) {
    if (hasSkill(s.generals[gid], 'diplo')) b += 15;
  }
  return Math.min(30, b);
}

function diplomacyAction(s, fid, toFid, action) {
  const a = s.factions[fid];
  const b = s.factions[toFid];
  if (!a || !b || fid === toFid || b.eliminated) return { ok: false, msg: '目标势力无效' };

  if (action === 'declareWar') {
    if (a.wars[toFid]) return { ok: false, msg: '已在交战中' };
    a.wars[toFid] = true;
    b.wars[fid] = true;
    delete a.allies[toFid];
    delete b.allies[fid];
    a.relations[toFid] = Math.min(a.relations[toFid] || 0, -50);
    b.relations[fid] = Math.min(b.relations[fid] || 0, -50);
    const msg = `${a.name} 向 ${b.name} 正式宣战！`;
    logPush(s, msg);
    return { ok: true, msg };
  }

  const apRes = spendAP(s, fid, 1);
  if (!apRes.ok) return apRes;
  const rel = a.relations[toFid] || 0;
  const bonus = diploBonus(s, fid);

  if (action === 'improve') {
    if (a.funds < 50) { a.ap += 1; return { ok: false, msg: '资金不足（需 50）' }; }
    a.funds -= 50;
    const gain = 18 + Math.round(bonus * 0.4);
    a.relations[toFid] = clamp(rel + gain, -100, 100);
    b.relations[fid] = clamp((b.relations[fid] || 0) + gain, -100, 100);
    const msg = `与 ${b.name} 修好（关系 +${gain} → ${a.relations[toFid]}）`;
    logPush(s, msg);
    return { ok: true, msg };
  }

  if (action === 'aid') {
    if (a.funds < 100) { a.ap += 1; return { ok: false, msg: '资金不足（需 100）' }; }
    a.funds -= 100;
    b.funds += 100;
    const gain = 32;
    a.relations[toFid] = clamp(rel + gain, -100, 100);
    b.relations[fid] = clamp((b.relations[fid] || 0) + gain, -100, 100);
    const msg = `资助 ${b.name} 100 资金，双方关系 +${gain}`;
    logPush(s, msg);
    return { ok: true, msg };
  }

  if (action === 'peace') {
    if (!a.wars[toFid]) { a.ap += 1; return { ok: false, msg: '并未交战' }; }
    const chance = clamp(45 + bonus + Math.round(rel * 0.25) + (factionCities(s, fid).length >= factionCities(s, toFid).length ? 15 : -5), 20, 95);
    if (rand(s) * 100 < chance) {
      delete a.wars[toFid];
      delete b.wars[fid];
      a.relations[toFid] = clamp(rel + 20, -100, 100);
      b.relations[fid] = clamp((b.relations[fid] || 0) + 20, -100, 100);
      const msg = `${a.name} 与 ${b.name} 达成停战议和！`;
      logPush(s, msg);
      return { ok: true, msg };
    }
    const msg = `${b.name} 拒绝了停战提议（成功率 ${chance}%）`;
    logPush(s, msg);
    return { ok: false, msg };
  }

  if (action === 'ally') {
    if (a.wars[toFid]) { a.ap += 1; return { ok: false, msg: '交战中无法结盟' }; }
    if (a.allies[toFid]) { a.ap += 1; return { ok: false, msg: '已为盟友' }; }
    const chance = clamp(25 + rel + bonus, 10, 95);
    if (rel >= 20 && rand(s) * 100 < chance) {
      a.allies[toFid] = true;
      b.allies[fid] = true;
      const msg = `${a.name} 与 ${b.name} 缔结同盟！`;
      logPush(s, msg);
      return { ok: true, msg };
    }
    const msg = `结盟暂未成行（需关系≥20，当前 ${rel}，成功率 ${chance}%）`;
    logPush(s, msg);
    return { ok: false, msg };
  }

  a.ap += 1;
  return { ok: false, msg: '未知外交指令' };
}

// ─── 六格三翼手动回合战斗（《民国无双》核心）───────────────────────
function unitCombatStats(s, g, fid, cityTerrain, isDefender) {
  const fac = s.factions[fid];
  const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.infantry;
  const st = fac ? calcStats(s, fid) : { techBonuses: {} };
  const tb = st.techBonuses || {};

  let atk = ut.atk + (g.atkBonus || 0) + (g.lv - 1) * 1.1;
  let def = ut.def + (g.defBonus || 0) + (g.lv - 1) * 1.0;
  let fire = ut.fire + (g.fireBonus || 0) + (g.lv - 1) * 1.0;
  let ini = ut.ini + (g.iniBonus || 0) + (tb.iniAdd || 0);
  let morale = ut.morale;

  // 地形修正（百分比）
  const terrPct = ut.terrain?.[cityTerrain] || 0;
  let mult = 1 + terrPct / 100;

  // 忠诚温和影响（绝不无端叛逃！）
  if (!g.isCommander && g.loyalty < 60) {
    mult *= 0.88 + (g.loyalty / 60) * 0.12;
  }

  // 国策加成
  if (isDefender) mult *= 1 + (tb.defMod || 0);
  else mult *= 1 + (tb.atkMod || 0);
  if (cityTerrain === 'port' && tb.portBonus) mult *= 1 + tb.portBonus;

  // 建筑加成（全境军校/骑兵学校/兵工厂/装甲学校）
  if (fac) {
    const cities = factionCities(s, fid);
    if (ut.id === 'infantry' && cities.some(c => c.buildings.includes('academy'))) mult *= 1.03;
    if (ut.id === 'cavalry' && cities.some(c => c.buildings.includes('cav_school'))) mult *= 1.05;
    if (ut.id === 'artillery' && cities.some(c => c.buildings.includes('arsenal'))) fire *= 1.05;
    if ((ut.id === 'armored' || ut.id === 'tank') && cities.some(c => c.buildings.includes('armor_school'))) mult *= 1.05;
  }

  // 技能加成
  if (hasSkill(g, 'wushuang')) { mult *= 1.10; morale += 1; }
  if (hasSkill(g, 'inf_pro') && ut.id === 'infantry') mult *= 1.12;
  if (hasSkill(g, 'cav_pro') && ut.id === 'cavalry') mult *= 1.14;
  if (hasSkill(g, 'art_pro') && ut.id === 'artillery') fire *= 1.16;
  if (hasSkill(g, 'arm_pro') && (ut.id === 'armored' || ut.id === 'tank')) mult *= 1.14;
  if (hasSkill(g, 'siege') && !isDefender && cityTerrain === 'urban') mult *= 1.12;
  if (hasSkill(g, 'guard') && isDefender) mult *= 1.14;
  if (hasSkill(g, 'speed')) ini += 2;

  return {
    atk: Math.max(2, Math.round(atk * mult)),
    def: Math.max(2, Math.round(def * mult)),
    fire: Math.max(2, Math.round(fire * (1 + (tb.fireMod || 0)) * (terrPct < -15 ? 0.85 : 1))),
    ini: Math.max(1, Math.round(ini)),
    morale: Math.max(1, morale),
    isRanged: !!ut.isRanged,
    moraleHit: tb.moraleHit || 0,
  };
}

function autoFillFormation(s, genIds) {
  const form = { LF: null, CF: null, RF: null, LB: null, CB: null, RB: null };
  const gens = genIds
    .map(id => s.generals[id])
    .filter(g => g && g.alive && g.hp > 0)
    .slice(0, 6);

  const front = [];
  const back = [];
  for (const g of gens) {
    if (D().UNIT_TYPES[g.unitType]?.isRanged) back.push(g);
    else front.push(g);
  }
  // 坦克/装甲/步兵放中右左前排，骑兵放翼侧
  front.sort((a, b) => {
    const score = t => (t === 'tank' ? 5 : t === 'armored' ? 4 : t === 'infantry' ? 3 : t === 'cavalry' ? 2 : 1);
    return score(b.unitType) - score(a.unitType) || b.hp - a.hp;
  });

  const fOrder = ['CF', 'LF', 'RF', 'CB', 'LB', 'RB'];
  const bOrder = ['CB', 'LB', 'RB', 'CF', 'LF', 'RF'];

  for (const g of front) {
    const slot = fOrder.find(sl => !form[sl]);
    if (slot) form[slot] = g.id;
  }
  for (const g of back) {
    const slot = bOrder.find(sl => !form[sl]);
    if (slot) form[slot] = g.id;
  }
  return form;
}

function makeBattleUnit(s, g, fid, slot, terrain, isDefender) {
  const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.infantry;
  const cs = unitCombatStats(s, g, fid, terrain, isDefender);
  return {
    id: g.id,
    name: g.name,
    factionId: fid,
    slot,
    unitType: g.unitType,
    unitName: ut.name,
    unitShort: ut.short,
    lv: g.lv,
    hp: Math.max(1, g.hp),
    maxHp: g.maxHp || 100,
    morale: cs.morale,
    maxMorale: cs.morale,
    atk: cs.atk,
    def: cs.def,
    fire: cs.fire,
    ini: cs.ini,
    isRanged: cs.isRanged,
    moraleHit: cs.moraleHit,
    skills: (g.skills || []).slice(),
    defending: false,
    alive: true,
    acted: false,
    dmgDealt: 0,
  };
}

function getDefenderGenerals(s, defFid, cityId) {
  const fac = s.factions[defFid];
  if (!fac) return [];
  // 优先本城驻防部队；不足6支则调附近主力增援（符合手机快速爽玩体验）
  const atCity = fac.generals.filter(id => s.generals[id]?.assignedCity === cityId && s.generals[id]?.hp > 0);
  if (atCity.length >= 3) return atCity.slice(0, 6);
  const others = fac.generals
    .filter(id => !atCity.includes(id) && s.generals[id]?.hp > 0)
    .sort((a, b) => (s.generals[b].hp || 0) - (s.generals[a].hp || 0));
  const targetMax = Math.min(6, Math.max(2, Math.min(4, Math.ceil(fac.generals.length * 0.6))));
  return [...atCity, ...others].slice(0, targetMax);
}

function createBattle(s, atkFid, defFid, cityId, atkFormation) {
  const city = s.cities[cityId];
  if (!city) throw new Error('City not found');
  const atkFac = s.factions[atkFid];
  const defFac = s.factions[defFid];
  if (!atkFac || !defFac) throw new Error('Faction not found');

  // 自动宣战
  if (!atkFac.wars[defFid]) {
    atkFac.wars[defFid] = true;
    defFac.wars[atkFid] = true;
    delete atkFac.allies[defFid];
    delete defFac.allies[atkFid];
    logPush(s, `${atkFac.name} 突袭 ${city.name}，与 ${defFac.name} 开战！`);
  }

  const formA = atkFormation || autoFillFormation(s, atkFac.generals.filter(id => s.generals[id]?.hp > 0).slice(0, 6));
  const defIds = getDefenderGenerals(s, defFid, cityId);
  const formD = autoFillFormation(s, defIds);

  const atkUnits = {};
  const defUnits = {};
  for (const sl of BATTLE_SLOTS) {
    const gidA = formA[sl];
    if (gidA && s.generals[gidA] && atkFac.generals.includes(gidA) && s.generals[gidA].hp > 0) {
      atkUnits[sl] = makeBattleUnit(s, s.generals[gidA], atkFid, sl, city.terrain, false);
    } else {
      atkUnits[sl] = null;
    }
    const gidD = formD[sl];
    if (gidD && s.generals[gidD] && defFac.generals.includes(gidD) && s.generals[gidD].hp > 0) {
      defUnits[sl] = makeBattleUnit(s, s.generals[gidD], defFid, sl, city.terrain, true);
    } else {
      defUnits[sl] = null;
    }
  }

  const b = {
    cityId,
    cityName: city.name,
    terrain: city.terrain,
    terrainLabel: D().TERRAIN_LABEL[city.terrain] || city.terrain,
    hasFort: city.buildings.includes('fort'),
    atkFid,
    atkName: atkFac.short,
    atkColor: atkFac.color,
    defFid,
    defName: defFac.short,
    defColor: defFac.color,
    round: 1,
    atk: atkUnits,
    def: defUnits,
    seed: (s.seed || 19250101) + s.turn * 97 + cityId.charCodeAt(1),
    _rng: ((s.seed || 19250101) + s.turn * 97 + cityId.charCodeAt(1)) >>> 0,
    logs: [`【${city.name}·${D().TERRAIN_LABEL[city.terrain] || '平原'}】${atkFac.short} 进攻 ${defFac.short}！${city.buildings.includes('fort') ? '（守军有防御工事）' : ''}`],
    winner: null, // 'atk' | 'def' | null
    retreated: false,
    resolved: false,
    lastHits: [],
    turnQueue: [],
  };

  promoteBackRows(b);
  rebuildTurnQueue(b);
  checkBattleEnd(b);
  return b;
}

function livingUnits(grid) {
  return BATTLE_SLOTS.map(sl => grid[sl]).filter(u => u && u.alive && u.hp > 0);
}

// 前排阵亡/空缺时，同翼后排自动补上！
function promoteBackRows(b) {
  for (const side of ['atk', 'def']) {
    const grid = b[side];
    for (const w of ['L', 'C', 'R']) {
      const f = WING_FRONT[w];
      const bk = WING_BACK[w];
      const fu = grid[f];
      const bu = grid[bk];
      if ((!fu || !fu.alive || fu.hp <= 0) && bu && bu.alive && bu.hp > 0) {
        grid[f] = bu;
        bu.slot = f;
        grid[bk] = null;
        b.logs.unshift(`${side === 'atk' ? b.atkName : b.defName} ${bu.name} 从后排补位至前线【${f}】`);
      }
    }
  }
}

function getTurnOrder(b) {
  const all = [];
  for (const side of ['atk', 'def']) {
    for (const sl of BATTLE_SLOTS) {
      const u = b[side][sl];
      if (u && u.alive && u.hp > 0) {
        all.push({ side, slot: sl, id: u.id, ini: u.ini, isAtk: side === 'atk' ? 1 : 0 });
      }
    }
  }
  all.sort((a, b2) => b2.ini - a.ini || b2.isAtk - a.isAtk || BATTLE_SLOTS.indexOf(a.slot) - BATTLE_SLOTS.indexOf(b2.slot));
  return all;
}

function rebuildTurnQueue(b) {
  for (const side of ['atk', 'def']) {
    for (const sl of BATTLE_SLOTS) {
      if (b[side][sl]) b[side][sl].acted = false;
    }
  }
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
    if (found && !found.unit.acted) {
      return { side: next.side, slot: found.slot, unit: found.unit };
    }
    b.turnQueue.shift();
  }
  // 回合结束，进入下一回合
  if (b.round >= MAX_BATTLE_ROUNDS) {
    b.winner = 'def';
    b.logs.unshift(`激战满 ${MAX_BATTLE_ROUNDS} 回合，守军 ${b.defName} 成功守住 ${b.cityName}！`);
    return null;
  }
  b.round += 1;
  rebuildTurnQueue(b);
  return getCurrentActor(b);
}

// 经典三翼阻击与侧翼包抄判定
function getValidTargets(b, actor) {
  if (!actor) return [];
  const enemySide = actor.side === 'atk' ? 'def' : 'atk';
  const eg = b[enemySide];
  if (actor.unit.isRanged) {
    // 炮兵射击可轰击敌方全体
    return BATTLE_SLOTS.filter(sl => eg[sl] && eg[sl].alive && eg[sl].hp > 0);
  }
  const wing = OPPOSITE_WING[actor.slot];
  const oppFront = WING_FRONT[wing];
  const oppBack = WING_BACK[wing];

  // 1. 优先锁定对位翼前排
  if (eg[oppFront] && eg[oppFront].alive && eg[oppFront].hp > 0) return [oppFront];
  if (eg[oppBack] && eg[oppBack].alive && eg[oppBack].hp > 0) return [oppBack];

  // 2. 若对位翼已空（击穿侧翼！），可自由包抄任意敌方前排
  const anyFront = FRONT_SLOTS.filter(sl => eg[sl] && eg[sl].alive && eg[sl].hp > 0);
  if (anyFront.length > 0) return anyFront;

  // 3. 若前排全灭，可直击后排
  return BACK_SLOTS.filter(sl => eg[sl] && eg[sl].alive && eg[sl].hp > 0);
}

function checkBattleEnd(b) {
  const aAlive = livingUnits(b.atk).length;
  const dAlive = livingUnits(b.def).length;
  if (aAlive === 0 && dAlive === 0) { b.winner = 'def'; return 'def'; }
  if (dAlive === 0) {
    b.winner = 'atk';
    b.logs.unshift(`${b.atkName} 击溃守军，夺下战果！`);
    return 'atk';
  }
  if (aAlive === 0) {
    b.winner = 'def';
    b.logs.unshift(`${b.defName} 击退来敌，守住 ${b.cityName}！`);
    return 'def';
  }
  return null;
}

function executeAction(b, action, targetSlot) {
  const actor = getCurrentActor(b);
  if (!actor) return { ok: false, msg: '战斗已结束' };
  const u = actor.unit;
  u.defending = false;
  u.acted = true;
  b.turnQueue.shift();

  const enemySide = actor.side === 'atk' ? 'def' : 'atk';
  const eg = b[enemySide];
  const hits = [];
  let line = '';

  if (action === 'retreat') {
    b.retreated = true;
    b.winner = actor.side === 'atk' ? 'def' : 'atk';
    line = `${actor.side === 'atk' ? b.atkName : b.defName} 主动撤退，保存主力！`;
    b.logs.unshift(line);
    b.lastHits = [];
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
  if (valid.length === 0) {
    checkBattleEnd(b);
    return { ok: true, line: '无可打击目标', hits: [], winner: b.winner };
  }

  const moraleMult = u.morale <= 0 ? 0.72 : (0.94 + Math.min(u.morale, 4) * 0.04);

  if (action === 'shoot') {
    if (u.isRanged) {
      // 炮兵全屏炮击！压制全体敌军士气
      let totalDmg = 0;
      for (const sl of valid) {
        const tgt = eg[sl];
        if (!tgt || !tgt.alive) continue;
        const jitter = 0.88 + rand(b) * 0.24;
        const defRed = tgt.defending ? 0.5 : 1.0;
        const dmg = Math.max(4, Math.round((u.fire * 1.45 - tgt.def * 0.35 + 6) * moraleMult * jitter * defRed));
        tgt.hp = Math.max(0, tgt.hp - dmg);
        totalDmg += dmg;
        let mDmg = 0;
        if (tgt.morale > 0 && rand(b) < 0.38 + (u.moraleHit || 0)) {
          tgt.morale -= 1;
          mDmg = 1;
        }
        const killed = tgt.hp <= 0;
        if (killed) tgt.alive = false;
        hits.push({ side: enemySide, slot: sl, dmg, moraleDmg: mDmg, killed, kind: 'art' });
      }
      u.dmgDealt += totalDmg;
      line = `【炮击】${u.name} 轰击敌全军（总伤 ${totalDmg}）${hits.some(h => h.killed) ? '，击溃敌部！' : ''}`;
    } else {
      const tSlot = valid.includes(targetSlot) ? targetSlot : valid[0];
      const tgt = eg[tSlot];
      const jitter = 0.88 + rand(b) * 0.24;
      const defRed = tgt.defending ? 0.5 : 1.0;
      const dmg = Math.max(4, Math.round((u.fire * 1.9 - tgt.def * 0.65 + 7) * moraleMult * jitter * defRed));
      tgt.hp = Math.max(0, tgt.hp - dmg);
      u.dmgDealt += dmg;
      let mDmg = 0;
      if (tgt.morale > 0 && rand(b) < 0.22 + (u.moraleHit || 0)) { tgt.morale -= 1; mDmg = 1; }
      const killed = tgt.hp <= 0;
      if (killed) tgt.alive = false;
      hits.push({ side: enemySide, slot: tSlot, dmg, moraleDmg: mDmg, killed, kind: 'shoot' });
      line = `【射击】${u.name} → ${tgt.name} -${dmg}${killed ? '（击溃！）' : ''}`;
    }
  } else {
    // assault 突击：高伤害近战，轻微反击伤害
    const tSlot = valid.includes(targetSlot) ? targetSlot : valid[0];
    const tgt = eg[tSlot];
    const jitter = 0.88 + rand(b) * 0.24;
    const defRed = tgt.defending ? 0.5 : 1.0;
    const dmg = Math.max(6, Math.round((u.atk * 2.55 - tgt.def * 0.78 + 9) * moraleMult * jitter * defRed));
    tgt.hp = Math.max(0, tgt.hp - dmg);
    u.dmgDealt += dmg;
    let mDmg = 0;
    if (tgt.morale > 0 && dmg >= 26) { tgt.morale -= 1; mDmg = 1; }
    const killed = tgt.hp <= 0;
    if (killed) tgt.alive = false;
    hits.push({ side: enemySide, slot: tSlot, dmg, moraleDmg: mDmg, killed, kind: 'assault' });

    // 近战反击（被击溃或炮兵不反击）
    let counterTxt = '';
    if (!killed && !tgt.isRanged) {
      const counter = Math.max(2, Math.round((tgt.atk * 0.85 - u.def * 0.45 + 3) * (0.85 + rand(b) * 0.25)));
      u.hp = Math.max(1, u.hp - counter);
      hits.push({ side: actor.side, slot: actor.slot, dmg: counter, moraleDmg: 0, killed: false, kind: 'counter' });
      counterTxt = `，反击 -${counter}`;
    }
    line = `【突击】${u.name} → ${tgt.name} -${dmg}${killed ? '（击溃！）' : counterTxt}`;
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
  // 优先攻击血量最低的可击目标
  const tgt = valid.slice().sort((a, b2) => (b[enemySide][a].hp || 999) - (b[enemySide][b2].hp || 999))[0];
  const preferShoot = u.fire > u.atk + 2;
  return executeAction(b, preferShoot ? 'shoot' : 'assault', tgt);
}

function resolveAutoBattle(b) {
  let guard = 0;
  while (!b.winner && guard++ < 160) {
    stepBattleAI(b);
  }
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

  // 保存战后血量并结算经验升级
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
      while (g.xp >= g.lv * 100 && g.lv < 10) {
        g.xp -= g.lv * 100;
        g.lv += 1;
        levelUps.push(`${g.name} 升至 Lv.${g.lv}`);
      }
      if (isWinner) g.loyalty = Math.min(g.isCommander ? 200 : 100, g.loyalty + 3);
    }
  };

  syncSide('atk', b.winner === 'atk');
  syncSide('def', b.winner === 'def');

  let outcomeText = '';
  let captured = false;
  let fortBroken = false;

  if (b.winner === 'atk') {
    if (city.buildings.includes('fort')) {
      // 经典《民国无双》防御工事：摧毁工事抵挡一次丢城！
      const fi = city.buildings.indexOf('fort');
      city.buildings.splice(fi, 1);
      fortBroken = true;
      city.security = Math.max(20, city.security - 15);
      outcomeText = `${city.name} 的【防御工事】被摧毁，守军勉强保住城池！`;
      logPush(s, outcomeText);
    } else {
      city.owner = b.atkFid;
      city.security = Math.max(25, city.security - 25);
      captured = true;
      // 进攻方将领进驻新城
      const survivors = BATTLE_SLOTS.map(sl => b.atk[sl]).filter(u => u && u.alive);
      if (survivors.length) {
        const g = s.generals[survivors[0].id];
        if (g) g.assignedCity = city.id;
      }
      // 原本驻防此城的守军撤往守方剩余都市
      const defRem = factionCities(s, b.defFid);
      for (const gid of defFac.generals) {
        const g = s.generals[gid];
        if (g && g.assignedCity === city.id) {
          g.assignedCity = defRem.length ? defRem[0].id : null;
        }
      }
      outcomeText = `${atkFac.name} 攻克 ${city.name}！`;
      logPush(s, outcomeText);

      // 势头消亡判定
      if (defRem.length === 0) {
        defFac.eliminated = true;
        defFac.capital = null;
        for (const gid of [...defFac.generals, ...defFac.pool]) {
          const g = s.generals[gid];
          if (g) {
            g.factionId = null;
            g.assignedCity = null;
            if (!s.globalPool.includes(gid)) s.globalPool.push(gid);
          }
        }
        defFac.generals = [];
        defFac.pool = [];
        outcomeText += ` ${defFac.name} 势力覆灭，所属将领流散在野！`;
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

  return {
    ok: true,
    winner: b.winner,
    captured,
    fortBroken,
    levelUps,
    msg: outcomeText,
  };
}

function checkGameWinner(s) {
  const playerCities = factionCities(s, s.playerFid).length;
  if (playerCities === 0) {
    s.winner = { fid: null, text: '我方据点尽失，遗憾败北……' };
    return;
  }
  const domesticAlive = Object.values(s.factions).filter(f => !f.eliminated && !f.isForeign);
  if (playerCities >= 36 || (domesticAlive.length === 1 && domesticAlive[0].id === s.playerFid)) {
    s.winner = { fid: s.playerFid, text: `${s.factions[s.playerFid].name} 统合大半河山，大业已成！` };
  }
}

// ─── 回合结算 & 简洁理性 AI ────────────────────────────────────────
function applyEconomyAndRecovery(s, fid) {
  const fac = s.factions[fid];
  if (!fac || fac.eliminated) return;
  const st = calcStats(s, fid);

  // 自动推进政体改革：剩余AP × 2 + 改革力
  if (fac.reform) {
    const gain = Math.max(1, fac.ap * 2 + st.reformPower);
    fac.reform.progress += gain;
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

  // 自动兵力补充 & 忠诚温和回升
  const hasAcademy = cities.some(c => c.buildings.includes('academy'));
  const hasCav = cities.some(c => c.buildings.includes('cav_school'));
  const hasArs = cities.some(c => c.buildings.includes('arsenal'));
  for (const gid of fac.generals) {
    const g = s.generals[gid];
    if (!g || !g.alive) continue;
    let heal = 5;
    if (hasAcademy && (g.unitType === 'infantry' || g.unitType === 'militia')) heal += 4;
    if (hasCav && g.unitType === 'cavalry') heal += 6;
    if (hasArs && g.unitType === 'artillery') heal += 4;
    if (st.radioCount > 0 && g.unitType === 'militia') heal += 3;
    if (hasSkill(g, 'trainer')) heal += 3;
    g.hp = Math.min(g.maxHp, g.hp + heal);
    if (!g.isCommander && g.loyalty < 85 && st.net >= 0) g.loyalty = Math.min(85, g.loyalty + 1);
  }
}

function runAITurn(s, fid) {
  const fac = s.factions[fid];
  if (!fac || fac.eliminated || fid === s.playerFid) return;
  if (fac.isForeign && s.turn < 3) return; // 列强前期克制观望

  const cities = factionCities(s, fid);
  if (!cities.length) return;

  // 1. 内政：缺钱投资 / 治安低维稳 / 建关键设施
  if (fac.ap > 0 && fac.funds >= 150) {
    const targetC = cities[Math.floor(rand(s) * cities.length)];
    if (targetC.security < 65) doSecurity(s, fid, targetC.id);
    else if (targetC.buildings.length < 3 && fac.funds >= 220) {
      const pref = ['factory', 'academy', 'police', 'road', 'arsenal'];
      for (const bId of pref) {
        if (canBuildInCity(s, fid, targetC.id, bId).ok) {
          buildStructure(s, fid, targetC.id, bId);
          break;
        }
      }
    } else if (targetC.trade < 9) {
      doInvest(s, fid, targetC.id);
    }
  }

  // 2. 征兵补齐至最多 6 支常备
  if (fac.ap > 0 && fac.generals.length < 6 && fac.pool.length > 0 && fac.funds >= 140) {
    const cap = s.cities[fac.capital];
    if (cap) {
      const uType = cap.buildings.includes('academy') ? 'infantry' : 'militia';
      recruitUnit(s, fid, cap.id, uType, fac.pool[0]);
    }
  }

  // 3. 军事行动：前2回合保持克制，之后优先打已交战且相邻的弱城
  if (s.turn >= 2 && fac.ap > 0 && fac.generals.length >= 3 && !fac.isForeign) {
    const targets = attackableTargets(s, fid).filter(cid => fac.wars[s.cities[cid].owner]);
    const validTargets = targets.filter(cid => s.cities[cid].owner !== s.playerFid || s.turn >= 3);
    if (validTargets.length && rand(s) < 0.35) {
      const tCid = validTargets[0];
      const defFid = s.cities[tCid].owner;
      const ready = fac.generals.filter(id => s.generals[id]?.hp >= 55);
      if (ready.length >= 3) {
        fac.ap -= 1;
        const b = createBattle(s, fid, defFid, tCid);
        resolveAutoBattle(b);
        applyBattleResult(s, b);
      }
    }
  }
}

function endTurn(s) {
  if (s.winner) return { ok: false, msg: '游戏已分胜负' };
  const playerFid = s.playerFid;

  // 先结算玩家（含剩余AP推动改革）
  applyEconomyAndRecovery(s, playerFid);

  // 各 AI 势力依次刷新AP → 行动 → 结算经济
  for (const fid of Object.keys(s.factions)) {
    if (fid === playerFid) continue;
    const fac = s.factions[fid];
    if (fac.eliminated) continue;
    const st = calcStats(s, fid);
    fac.ap = st.maxAp;
    fac.maxAp = st.maxAp;
    runAITurn(s, fid);
    if (!fac.eliminated) applyEconomyAndRecovery(s, fid);
  }

  s.turn += 1;
  const pFac = s.factions[playerFid];
  const pst = calcStats(s, playerFid);
  pFac.ap = pst.maxAp;
  pFac.maxAp = pst.maxAp;

  checkGameWinner(s);
  const msg = `进入 ${D().formatDateV3(s.turn)}：行动点 ${pFac.ap}/${pFac.maxAp}，净收支 ${pst.net >= 0 ? '+' : ''}${pst.net}`;
  logPush(s, msg);
  return { ok: true, msg };
}

globalThis.V3Engine = Object.freeze({
  BATTLE_SLOTS,
  FRONT_SLOTS,
  BACK_SLOTS,
  MAX_BATTLE_ROUNDS,
  neighbors,
  isAdjacent,
  factionCities,
  attackableTargets,
  policyOpt,
  cityMaxSecurity,
  calcStats,
  spendAP,
  doInvest,
  doSecurity,
  canBuildInCity,
  buildStructure,
  demolishStructure,
  canRecruitTypeInCity,
  availableUnitTypesInCity,
  recruitUnit,
  hireGeneral,
  reinforceUnit,
  changeUnitType,
  assignGeneralCity,
  fireGeneral,
  startReform,
  cancelReform,
  diplomacyAction,
  unitCombatStats,
  autoFillFormation,
  createBattle,
  promoteBackRows,
  getTurnOrder,
  getCurrentActor,
  getValidTargets,
  executeAction,
  stepBattleAI,
  resolveAutoBattle,
  applyBattleResult,
  endTurn,
});
})();
