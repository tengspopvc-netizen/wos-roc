/* WORLD OS · 民国沙盘 (WOS-ROC v0.2) 纯函数规则库
   覆盖政务院内阁、派系平衡、四大法案、宏观财政与通胀公债、科技树、三级铁路建设、
   25 支部队上限、四阶编制升级、独立制式与战术加装槽、部队属地、军校拔擢。 */
(() => {
'use strict';

const CABINET = ['财政总长','实业总长','内政总长','外交总长','宣传总长','参谋总长'];
const CAB_SKILL = {
  '财政总长': '财政', '实业总长': '实业', '内政总长': '内政',
  '外交总长': '外交', '宣传总长': '宣传', '参谋总长': '参谋',
};
const TAG_BONUS = {
  '商埠': ['财政','实业'], '海关': ['财政','外交'], '铁路枢纽': ['实业','参谋'],
  '兵工厂': ['实业','整编'], '煤矿': ['实业'], '矿产': ['实业','财政'],
  '军港': ['外交','固守'], '军校': ['整编','参谋'], '法统都城': ['内政','宣传'],
  '法统旧都': ['内政','宣传'], '学界': ['宣传','内政'], '外侨': ['外交','财政'],
  '边贸': ['财政','外交'], '产马': ['机动'], '粮仓': ['内政','财政'],
};
const ROLES = { commander: '师旅长', deputy: '副官' };
const MAX_UNITS = 25;

const UNIT_TIERS = {
  1: { tier: 1, name: '保安团', cap: 4000,  slots: 1, mult: 0.88, upCost: 1400, reqXp: 30 },
  2: { tier: 2, name: '整理旅', cap: 6000,  slots: 2, mult: 1.00, upCost: 2600, reqXp: 48 },
  3: { tier: 3, name: '调整师', cap: 10000, slots: 2, mult: 1.16, upCost: 4200, reqXp: 72 },
  4: { tier: 4, name: '教导师', cap: 14000, slots: 3, mult: 1.34, upCost: 0,    reqXp: 999 },
};

const TACTICAL_GEARS = {
  '重机枪连':   { cost: 1200, desc: '防御/守城+12%，压制步兵冲锋' },
  '骑兵侦察营': { cost: 1400, desc: '野战进攻+12%，略省行军军饷' },
  '迫击炮营':   { cost: 1500, desc: '野战+7%、攻城+10%，均衡火力' },
  '山野炮兵营': { cost: 2400, desc: '攻城攻坚+26%、野战+6%' },
  '工兵通信营': { cost: 1600, desc: '攻防与围城协同+9%' },
  '铁甲汽车队': { cost: 3000, desc: '野战突击+24%，减免陆路损耗' },
};
const DOCTRINE_GEARS = ['德械','美械','苏械','日械','英械','法械'];
const FOREIGN_GEAR_MAP = { '德械':'F_DE', '苏械':'F_SU', '美械':'F_US', '日械':'F_JP', '英械':'F_UK', '法械':'F_FR' };
const GEAR_ITEMS = Object.freeze(Object.keys(TACTICAL_GEARS));

const V = o => Object.values(o || {});
const K = o => Object.keys(o || {});
const has = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
const siteMeta = k => globalThis.DB?.sites?.[k] || {};
const ownCities = (s, fid) => K(s.cities).filter(c => s.cities[c].owner === fid).sort();
const enlisted = (p, fid) => p && p.alive && p.faction_id === fid;
const hasTech = (s, fid, tid) => !!s.factions[fid]?.techs?.includes(tid);
const inflMult = (s, fid) => 1 + Math.max(0, (s.factions[fid]?.inflation || 0) - 10) * 0.015;
const railKey = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;

function grade(xp) {
  if (xp > 80) return '百战精锐';
  if (xp > 60) return '正规劲旅';
  if (xp > 35) return '成军可用';
  return '新编待训';
}

function unitCap(s, fid) {
  return hasTech(s, fid, 'T_POL4') ? 30 : MAX_UNITS;
}

function officesFor(s, fid) {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly) return [];
  const n = ownCities(s, fid).length;
  const list = [...CABINET];
  if (n >= 5) list.push('军需副长', '参谋次长');
  return list;
}

function post(s, fid, pid) {
  const f = s.factions[fid];
  if (!pid || !f) return '';
  const out = [];
  for (const k of K(f.offices)) if (f.offices[k] === pid) out.push(k);
  for (const k of K(f.governors)) if (f.governors[k] === pid && s.cities[k]?.owner === fid) out.push((siteMeta(k).name || k) + '督办');
  for (const u of V(s.units)) if (u.faction_id === fid) {
    if (u.commander === pid) out.push(u.name + '主官');
    if (u.deputy === pid) out.push(u.name + '副官');
  }
  return out.join('、');
}

const freePeople = (s, fid) => V(s.people).filter(p => enlisted(p, fid) && !post(s, fid, p.id));

function slotScore(s, pid, roleKey, siteId) {
  const p = s.people[pid];
  if (!p || !p.alive || !roleKey) return 0;
  const sl = p.slots || {};
  const val = k => Number(sl[k]) || 0;
  if (has(CAB_SKILL, roleKey)) return val(CAB_SKILL[roleKey]);
  if (roleKey === '军需副长') return Math.max(val('财政'), val('实业'), val('整编')) * 0.8;
  if (roleKey === '参谋次长') return Math.max(val('参谋'), val('外交'), val('整编')) * 0.8;
  if (roleKey === '督办') {
    const bonus = new Set((siteMeta(siteId).tags || []).flatMap(t => TAG_BONUS[t] || []));
    return ['内政','财政','实业','宣传','整编'].reduce((acc, k) => acc + val(k) * (bonus.has(k) ? 2 : 1), 0) / 3;
  }
  if (roleKey === 'commander' || roleKey === '师旅长') return val('将略') + val('统帅') * 0.4;
  if (roleKey === 'deputy' || roleKey === '副官') return (val('攻坚') + val('固守') + val('机动') + val('整编')) * 0.45;
  return val(roleKey);
}

function cabinetScore(s, fid, skill) {
  const f = s.factions[fid];
  if (!f) return 0;
  const o = f.offices || {};
  let total = 0;
  for (const [role, pid] of Object.entries(o)) {
    if (!pid) continue;
    if (CAB_SKILL[role] === skill) total += slotScore(s, pid, role);
    if (role === '军需副长' && ['财政','实业','整编'].includes(skill)) total += (s.people[pid]?.slots?.[skill] || 0) * 0.5;
    if (role === '参谋次长' && ['参谋','外交','整编'].includes(skill)) total += (s.people[pid]?.slots?.[skill] || 0) * 0.5;
  }
  return Number(total.toFixed(1));
}

function isMainClique(f, p) {
  if (!f || !p) return true;
  if (f.id === 'S_KMT') return ['黄埔系','CC系','政学系','财阀学界','留美学界','元老派'].includes(p.clique);
  if (f.id === 'S_CPC') return p.clique === '中共';
  if (f.id === 'S_FENG') return p.clique === '奉新派' || p.clique === '奉旧派';
  if (f.id === 'S_GUX') return p.clique === '桂系';
  if (f.id === 'S_JIN') return p.clique === '晋绥系';
  if (f.id === 'S_GMJ') return p.clique === '西北系';
  if (f.id === 'S_YUE') return p.clique === '粤系';
  if (f.id === 'S_CHUAN') return p.clique === '川康系';
  if (f.id === 'S_DIAN') return p.clique === '滇黔系';
  if (f.id === 'S_MA') return p.clique === '马家军';
  if (f.id === 'S_XJ') return p.clique === '新疆系';
  return p.clique === '实业学界' || p.clique === '外交学界';
}

function cliqueBalance(s, fid) {
  const f = s.factions[fid];
  if (!f) return { breakdown: [], state: 'normal', label: '常规' };
  const counts = {};
  let total = 0;
  const add = pid => {
    const p = s.people[pid];
    if (!p || !p.alive) return;
    counts[p.clique] = (counts[p.clique] || 0) + 1;
    total++;
  };
  for (const pid of V(f.offices)) add(pid);
  for (const [cid, pid] of Object.entries(f.governors || {})) {
    if (s.cities[cid]?.owner === fid) add(pid);
  }
  if (!total) return { breakdown: [], state: 'normal', label: '待整编' };
  const breakdown = Object.entries(counts)
    .map(([clique, seats]) => ({ clique, seats, share: seats / total }))
    .sort((a, b) => b.seats - a.seats);
  const topShare = breakdown[0]?.share || 0;
  if (breakdown.length >= 2 && topShare <= 0.6) return { breakdown, state: 'balanced', label: '群贤毕至' };
  if (topShare >= 0.75) return { breakdown, state: 'dominant', label: '一家独大' };
  return { breakdown, state: 'normal', label: '派系均衡' };
}

function setPost(s, fid, type, key, pid) {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly) return '势力不可任官';
  let target, field = key;
  if (type === 'office') {
    if (!officesFor(s, fid).includes(key)) return '暂无该内阁职缺';
    target = f.offices;
  } else if (type === 'governor') {
    if (s.cities[key]?.owner !== fid) return '仅可委任本方实控城池';
    target = f.governors;
  } else if (has(ROLES, type)) {
    if (s.units[key]?.faction_id !== fid) return '查无本方部队';
    if (type === 'commander' && !pid) return '师旅长不可空缺，请直接换将';
    target = s.units[key];
    field = type;
  } else return '未知职别';

  const old = target[field] || null;
  if (old === pid) return '';
  if (pid) {
    const p = s.people[pid];
    if (!enlisted(p, fid)) return '须选本方在籍人员';
    const cur = post(s, fid, pid);
    if (cur) return p.name + '已任' + cur + '，请先免职调出';
    if (type === 'commander' && (p.slots?.将略 || 0) < 1) return '主官须具将略槽位';
    p.loyalty = Math.min(100, (p.loyalty || 60) + (type === 'office' ? 6 : 3));
  }
  if (old && s.people[old] && !pid) {
    s.people[old].loyalty = Math.max(10, (s.people[old].loyalty || 60) - (type === 'office' ? 8 : 5));
  }
  target[field] = pid || null;
  if (old && s.people[old]) s.people[old].role = post(s, fid, old) || '待任';
  if (pid) s.people[pid].role = post(s, fid, pid);
  return '';
}

function industrialPower(s, fid) {
  const held = ownCities(s, fid);
  const factories = held.reduce((n, cid) => n + Math.max(0, (s.cities[cid].industry || 1) - 1), 0);
  const arsenal = held.filter(cid => siteMeta(cid).tags?.includes('兵工厂')).length;
  const arsenalMult = hasTech(s, fid, 'T_IND3') ? 4 : 2;
  const techBonus = hasTech(s, fid, 'T_IND2') ? 4 : 0;
  return factories + arsenal * arsenalMult + techBonus + Math.floor(cabinetScore(s, fid, '实业') / 2);
}

function gearCap(s, fid, item) {
  const f = s.factions[fid];
  if (!f) return 0;
  const ind = industrialPower(s, fid);
  if (has(TACTICAL_GEARS, item)) {
    const horseCities = ownCities(s, fid).filter(c => siteMeta(c).tags?.includes('产马')).length;
    let base = 4;
    if (item === '重机枪连') base = 6 + ind + (hasTech(s, fid, 'T_MIL2') ? 4 : 0);
    else if (item === '迫击炮营') base = 5 + ind + (hasTech(s, fid, 'T_MIL2') ? 4 : 0);
    else if (item === '骑兵侦察营') base = 3 + horseCities * 3 + Math.floor(ind / 2);
    else if (item === '山野炮兵营') base = 2 + Math.floor(ind * 0.8);
    else if (item === '工兵通信营') base = 4 + Math.floor(ind * 0.7);
    else if (item === '铁甲汽车队') base = 1 + Math.floor(ind / 2);
    if (hasTech(s, fid, 'T_IND3')) base = Math.ceil(base * 1.5);
    return base;
  }
  const foreignFid = FOREIGN_GEAR_MAP[item];
  if (!foreignFid) return 0;
  if (fid === foreignFid) return 99;
  const unlocked = f.gearUnlocked?.includes(item);
  const rel = s.relations?.[fid]?.[foreignFid] || 0;
  if (!unlocked && rel < 20) return 0;
  return Math.max(unlocked ? 1 : 0, 1 + Math.floor(Math.max(0, rel) / 25) + Math.floor(ind / 4) + (hasTech(s, fid, 'T_IND4') && unlocked ? 3 : 0));
}

function gearCost(item, s = null, fid = null) {
  if (has(TACTICAL_GEARS, item)) {
    let base = TACTICAL_GEARS[item].cost;
    if (s && fid) {
      if ((item === '重机枪连' || item === '迫击炮营') && hasTech(s, fid, 'T_MIL2')) base = Math.round(base * 0.7);
      base = Math.round(base * inflMult(s, fid));
    }
    return base;
  }
  const base = 2400; // 外械全军制式换装费
  return s && fid ? Math.round(base * inflMult(s, fid)) : base;
}

function equipUnit(s, fid, uid, slotIdx, item) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无本方部队';
  const tierInfo = UNIT_TIERS[u.tier || 2] || UNIT_TIERS[2];
  if (slotIdx < 0 || slotIdx >= tierInfo.slots) return `当前编制（${tierInfo.name}）仅开放 ${tierInfo.slots} 个加装槽`;
  if (s.sieges?.[u.location]) return '受围部队无法换装';
  const gear = [...(u.attachments || [])];
  if ((gear[slotIdx] || null) === item) return '';
  if (item) {
    if (!has(TACTICAL_GEARS, item)) return '无效战术加装';
    if (gear.includes(item)) return '同型加装不可重复装配';
    if (u.attachment_turn === s.t) return '每部每季仅可加装一次';
    const usedCount = V(s.units).filter(x => x.faction_id === fid && x.attachments?.includes(item)).length;
    if (usedCount >= gearCap(s, fid, item)) {
      return `${item}配额已满（${usedCount}/${gearCap(s, fid, item)}），请兴办兵工厂实业或研发科技`;
    }
    const price = gearCost(item, s, fid);
    if (f.silver < price) return `银元不足，加装需 ${price} 银元`;
    f.silver -= price;
    u.attachment_turn = s.t;
  }
  gear[slotIdx] = item;
  u.attachments = gear.filter(Boolean);
  return '';
}

function setDoctrineGear(s, fid, uid, item) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无本方部队';
  if (s.sieges?.[u.location]) return '受围部队无法换装制式';
  if ((u.doctrineGear || null) === item) return '';
  if (item) {
    if (!DOCTRINE_GEARS.includes(item)) return '无效外械制式';
    const usedCount = V(s.units).filter(x => x.faction_id === fid && x.doctrineGear === item).length;
    const cap = gearCap(s, fid, item);
    if (usedCount >= cap) {
      const origin = FOREIGN_GEAR_MAP[item];
      return `${item}配额不足（${usedCount}/${cap}），请先与${s.factions[origin]?.short || '列强'}电报建交购械`;
    }
    const price = gearCost(item, s, fid);
    if (f.silver < price) return `银元不足，制式换装需 ${price} 银元`;
    f.silver -= price;
    u.xp = Math.max(0, u.xp - 6);
  }
  u.doctrineGear = item || null;
  return '';
}

function upgradeUnit(s, fid, uid) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无本方部队';
  if (s.sieges?.[u.location]) return '受围部队无法晋升整编';
  const cur = u.tier || 2;
  if (cur >= 4) return '已达最高建制【教导师】';
  const info = UNIT_TIERS[cur];
  const reqXp = (cur === 2 && hasTech(s, fid, 'T_MIL3')) ? 36 : info.reqXp;
  if (u.xp < reqXp) return `熟练度不足（需 ${reqXp}，当前 ${u.xp}），请先整训或实战`;
  if (cur === 3 && !hasTech(s, fid, 'T_MIL4') && !u.doctrineGear) {
    return '晋升【教导师】须研发科技【摩托化教导师与装甲战术】或先换装外械制式';
  }
  const cost = Math.round(info.upCost * inflMult(s, fid));
  if (f.silver < cost) return `晋升建制需 ${cost} 银元`;
  f.silver -= cost;
  u.tier = cur + 1;
  u.capacity = UNIT_TIERS[u.tier].cap;
  return '';
}

function homeStatus(s, u) {
  if (!u || !u.homeCity || !s.cities[u.homeCity]) return 'guest';
  const ho = s.cities[u.homeCity].owner;
  if (ho && ho !== u.faction_id && globalThis.Kernel && !globalThis.Kernel.isFriendly(s, u.faction_id, ho)) {
    return 'lost';
  }
  if (u.location === u.homeCity) return 'local';
  const pLoc = siteMeta(u.location).prov;
  const pHome = siteMeta(u.homeCity).prov;
  if (pLoc && pHome && pLoc === pHome) return 'local';
  if (globalThis.Kernel?.roadBetween?.(u.location, u.homeCity)) return 'local';
  return 'guest';
}

function relocateHome(s, fid, uid) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无本方部队';
  if (!u.location || s.cities[u.location]?.owner !== fid) return '须驻扎在本方实控城池方可整编落籍';
  if (u.homeCity === u.location) return '已落籍于本城，无需改籍';
  if ((s.cities[u.location].autonomy || 0) > 30) return '须先将当地自治度整编至 30% 以下';
  const cost = Math.round(600 * inflMult(s, fid));
  if (f.silver < cost) return `整编落籍需 ${cost} 银元`;
  f.silver -= cost;
  u.homeCity = u.location;
  return '';
}

function railLevel(s, a, b) {
  const r = globalThis.DB?.roads?.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (!r) return -1;
  if (r[2] === 'sea') return -1;
  return s.rails?.[railKey(a, b)] || 0;
}

function citySupplyCap(s, cid) {
  const meta = siteMeta(cid);
  const c = s.cities[cid];
  if (!c) return 3;
  let cap = meta.is_hub ? 5 : 3;
  if ((c.industry || 1) >= 3) cap += 1;
  const nbs = globalThis.Kernel?.neighbors?.(cid) || [];
  if (nbs.some(n => railLevel(s, cid, n) >= 2)) cap += 1;
  return cap;
}

function railCost(s, fid, a, b) {
  const lv = railLevel(s, a, b);
  if (lv < 0 || lv >= 3) return 0;
  let base = lv === 0 ? 2800 : lv === 1 ? 4200 : 6000;
  if (hasTech(s, fid, 'T_TRA1')) base = Math.round(base * 0.85);
  return Math.round(base * inflMult(s, fid));
}

function canBuildRail(s, fid, a, b) {
  const lv = railLevel(s, a, b);
  if (lv < 0) return '非陆路通道，不可铺设铁路';
  if (lv >= 3) return '已达最高【3级复线动脉】';
  const oa = s.cities[a]?.owner, ob = s.cities[b]?.owner;
  if (oa !== fid && ob !== fid) return '至少须有一端为本方实控城池';
  const friendly = globalThis.Kernel?.isFriendly?.(s, fid, oa) && globalThis.Kernel?.isFriendly?.(s, fid, ob);
  if (!friendly) return '须打通两端控制权（本方或友军/附庸）方可施工';
  if (s.sieges?.[a] || s.sieges?.[b]) return '受围战区无法施工筑路';
  const ma = siteMeta(a), mb = siteMeta(b);
  if (lv === 0 && !hasTech(s, fid, 'T_TRA1') && !ma.is_hub && !mb.is_hub && !ma.tags?.includes('铁路枢纽') && !mb.tags?.includes('铁路枢纽')) {
    return '非枢纽间筑路须先研发【詹凌铁道测绘标准】';
  }
  if (lv === 1 && !hasTech(s, fid, 'T_TRA2') && !(ma.is_hub && mb.is_hub)) {
    return '扩建2级标准干线须先研发【标准轨距与机车修造】';
  }
  if (lv === 2 && !hasTech(s, fid, 'T_TRA3')) {
    return '扩建3级复线动脉须先研发【钢梁大桥与复线调度】';
  }
  return '';
}

function buildRail(s, fid, a, b) {
  const err = canBuildRail(s, fid, a, b);
  if (err) return err;
  const f = s.factions[fid];
  const cost = railCost(s, fid, a, b);
  if (f.silver < cost) return `筑路工程款需 ${cost} 银元`;
  const key = railKey(a, b);
  s.rails ??= {};
  s.railBuiltTurn ??= {};
  f.silver -= cost;
  s.rails[key] = (s.rails[key] || 0) + 1;
  s.railBuiltTurn[key] = s.t;
  f.nationalism = Math.min(100, (f.nationalism || 50) + 1);
  return '';
}

const availReserve = (s, fid) => ownCities(s, fid).filter(c => !s.sieges?.[c]).reduce((n, c) => n + (s.cities[c].reserve || 0), 0);

function drawReserve(s, fid, prefCity, n) {
  const cities = ownCities(s, fid).filter(c => !s.sieges?.[c]);
  if (cities.includes(prefCity)) cities.unshift(...cities.splice(cities.indexOf(prefCity), 1));
  if (!cities.length) return '须有未被围的实控城池';
  if (n > availReserve(s, fid)) return '可征兵役不足';
  let left = n;
  for (const cid of cities) {
    const have = s.cities[cid].reserve || 0;
    const take = Math.min(have, left);
    s.cities[cid].reserve = have - take;
    left -= take;
    if (left <= 0) break;
  }
  s.factions[fid].reserve = ownCities(s, fid).reduce((a, c) => a + (s.cities[c].reserve || 0), 0);
  return '';
}

function raiseUnit(s, fid, cityId, pid, soldiers, tierOrCap = 2) {
  const f = s.factions[fid], p = s.people[pid];
  if (!f || f.eliminated || f.offmapOnly) return '不可编练部队';
  const curUnits = V(s.units).filter(u => u.faction_id === fid && u.soldiers > 0).length;
  const maxU = unitCap(s, fid);
  if (curUnits >= maxU) return `已达本势力 ${maxU} 支部队编制上限`;
  if (s.cities[cityId]?.owner !== fid || s.sieges?.[cityId]) return '须选本方未受围城池';
  // Compatible with old cap arguments (5000 -> tier 2, 10000 -> tier 3)
  let tier = tierOrCap;
  if (tier === 5000) tier = 2;
  else if (tier === 10000) tier = 3;
  else if (tier === 4000) tier = 1;
  else if (tier === 14000) tier = 4;
  const info = UNIT_TIERS[tier];
  if (!info) return '无效编制阶次';
  if (tier === 4 && !hasTech(s, fid, 'T_MIL4')) return '新编4阶教导师须研发【摩托化教导师与装甲战术】';
  const cap = info.cap;
  if (!Number.isInteger(soldiers) || soldiers < 500 || soldiers > cap) return `实员须在 500 至 ${cap} 人`;
  if (!enlisted(p, fid) || post(s, fid, pid) || (p.slots?.将略 || 0) < 1) return '须选待任且具将略槽位的将领';
  const fee = Math.round(soldiers * 0.36 * inflMult(s, fid));
  if (f.silver < fee) return `编练开拔费需 ${fee} 银元`;
  const err = drawReserve(s, fid, cityId, soldiers);
  if (err) return err;
  f.silver -= fee;
  let seq = 1, uid;
  do { uid = `U_${fid.slice(2)}_t${s.t}_${seq++}`; } while (s.units[uid]);
  const base = (siteMeta(cityId).name || cityId) + info.name;
  const used = new Set(V(s.units).filter(u => u.faction_id === fid).map(u => u.name));
  let name = base;
  for (let i = 2; used.has(name); i++) name = base + '第' + i;
  s.units[uid] = {
    id: uid, name, faction_id: fid, location: cityId, homeCity: cityId, tier,
    soldiers, capacity: cap, xp: 20, commander: pid, deputy: null,
    doctrineGear: null, attachments: [], muster_turn: s.t, attachment_turn: -1, short: false, campaign_seasons: 0,
  };
  p.role = name + '主官';
  p.loyalty = Math.min(100, (p.loyalty || 60) + 5);
  return '';
}

const dilutedXp = (s, u, add) => {
  if (add <= 0 || u.soldiers * 10 >= 8 * u.capacity) return u.xp;
  const effAdd = homeStatus(s, u) === 'local' ? add * 0.5 : add;
  return Math.round(u.xp * u.soldiers / (u.soldiers + effAdd));
};

function reinforceMax(s, fid, uid, keepGrade = false) {
  const u = s.units[uid];
  if (!u || u.faction_id !== fid || u.short || u.muster_turn === s.t || s.sieges?.[u.location]) return 0;
  let lo = 0, hi = Math.min(u.capacity - u.soldiers, availReserve(s, fid));
  if (!keepGrade) return hi;
  while (lo < hi) {
    const m = Math.ceil((lo + hi) / 2);
    if (grade(dilutedXp(s, u, m)) === grade(u.xp)) lo = m;
    else hi = m - 1;
  }
  return lo;
}

function reinforceUnit(s, fid, uid, delta) {
  const u = s.units[uid];
  if (!u || u.faction_id !== fid) return '查无本方部队';
  if (!Number.isInteger(delta) || !delta) return '人数未变';
  const next = u.soldiers + delta;
  if (next < 500 || next > u.capacity) return `调整后须在 500 至 ${u.capacity} 人`;
  if (u.muster_turn === s.t) return '新编部队下季方可补编';
  if (s.sieges?.[u.location]) return '受围时不可补编';
  if (delta > 0) {
    if (u.short) return '本军欠饷，暂缓补充兵员';
    const err = drawReserve(s, fid, u.location, delta);
    if (err) return err;
    u.xp = dilutedXp(s, u, delta);
  } else if (s.cities[u.location]?.owner === fid) {
    s.cities[u.location].reserve = Math.min(s.cities[u.location].reserve_cap, (s.cities[u.location].reserve || 0) + Math.round(-delta * 0.7));
  }
  u.soldiers = next;
  return '';
}

const SURNAMES = ['陈','林','张','李','王','赵','周','吴','徐','孙','马','胡','郭','何','高','罗','郑','梁','谢','宋','唐','许','韩','冯'];
const GIVEN = ['振华','国栋','志强','维新','伯庸','伯钧','廷芳','景明','绍先','世昌','德全','守仁','克敌','建国','子敬','启明','正南','慕韩','剑秋','少卿','云龙','佩瑶','铁城','永安'];

function commissionOfficer(s, fid, cityId) {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly) return { err: '不可拔擢军官' };
  const target = s.cities[cityId]?.owner === fid ? cityId : (ownCities(s, fid).find(c => siteMeta(c).tags?.includes('军校')) || f.capital);
  if (!target) return { err: '须有实控城池' };
  if (f.academyTurn !== s.t) { f.academyTurn = s.t; f.academyCount = 0; }
  if ((f.academyCount || 0) >= 2) return { err: '每季至多拔擢 2 名军校毕业生' };
  const isSchool = !!siteMeta(target).tags?.includes('军校');
  const cost = Math.round((isSchool ? 500 : 800) * inflMult(s, fid));
  if (f.silver < cost) return { err: `军校拔擢需 ${cost} 银元` };
  f.silver -= cost;
  f.academyCount = (f.academyCount || 0) + 1;

  const existingNames = new Set(V(s.people).map(p => p.name));
  const seed = globalThis.DB.hash32(s.seed || 1, s.t * 17 + f.academyCount, K(s.people).length + 31);
  let name = '';
  for (let i = 0; i < 60; i++) {
    const cand = SURNAMES[(seed + i * 7) % SURNAMES.length] + GIVEN[((seed >>> 4) + i * 11) % GIVEN.length];
    if (!existingNames.has(cand)) { name = cand; break; }
  }
  if (!name) name = '新官' + (K(s.people).length + 1);
  let idx = K(s.people).length + 1;
  while (s.people['G' + String(idx).padStart(3, '0')]) idx++;
  const pid = 'G' + String(idx).padStart(3, '0');
  const clique = fid === 'S_KMT' ? '黄埔系' : fid === 'S_CPC' ? '中共' : fid === 'S_FENG' ? '奉新派' : fid === 'S_GUX' ? '桂系' : fid === 'S_JIN' ? '晋绥系' : fid === 'S_YUE' ? '粤系' : '实业学界';
  const mil = 2 + (seed % 3);
  const sk2 = ['攻坚','固守','机动','整编'][(seed >>> 3) % 4];
  const slots = { '将略': mil, [sk2]: 2 + ((seed >>> 5) % 2) };
  const p = {
    id: pid, name, kind: '武', clique, ethos: '民族气节', origin: target,
    slots, start_year: globalThis.DB.yearOf(s.t), end_year: 1945,
    alive: true, faction_id: fid, status: '在职', loyalty: 82, role: '待任',
  };
  s.people[pid] = p;
  return { err: '', person: p, cost };
}

function reformCity(s, fid, cityId, action) {
  const f = s.factions[fid];
  const c = s.cities[cityId];
  if (!f || !c || c.owner !== fid) return '非本方实控城池';
  if (s.sieges?.[cityId]) return '战火围城中无法施工';
  const sys = globalThis.DB.systems[f.system] || { ind_cost: 1.0 };
  const im = inflMult(s, fid);
  if (action === 'integrate') {
    if (c.autonomy <= 5) return '该城已高度整编，无需削藩';
    const cost = Math.round((hasTech(s, fid, 'T_POL3') ? 1300 : 1800) * im);
    if (f.silver < cost) return `削藩整编需 ${cost} 银元`;
    f.silver -= cost;
    const bonus = Math.min(14, Math.floor(cabinetScore(s, fid, '内政') * 1.5)) + (hasTech(s, fid, 'T_POL3') ? 8 : 0);
    c.autonomy = Math.max(5, c.autonomy - (16 + bonus));
    c.tax_pct = Math.min(100, (c.tax_pct || 70) + 4);
    return '';
  }
  if (action === 'industry') {
    if (c.industry >= 3) return '该城已达现代重工/兵工厂级（III级）';
    const techDisc = hasTech(s, fid, 'T_IND1') ? 0.88 : 1.0;
    const cost = Math.round((c.industry === 1 ? 3600 : 6200) * sys.ind_cost * techDisc * im);
    if (f.silver < cost) return `兴办实业需 ${cost} 银元`;
    f.silver -= cost;
    c.industry += 1;
    f.nationalism = Math.min(100, f.nationalism + 2);
    return '';
  }
  if (action === 'fortify') {
    const maxFort = hasTech(s, fid, 'T_TRA4') ? 4 : 3;
    if (c.fort_level >= maxFort) return `该城工事已达上限（${maxFort}级）`;
    const cost = Math.round((2200 + c.fort_level * 800) * im);
    if (f.silver < cost) return `修筑工事需 ${cost} 银元`;
    f.silver -= cost;
    c.fort_level += 1;
    c.defense_bonus += hasTech(s, fid, 'T_TRA4') ? 12 : 8;
    return '';
  }
  return '未知市政指令';
}

function pacifyPerson(s, fid, pid) {
  const f = s.factions[fid], p = s.people[pid];
  if (!f || !p || p.faction_id !== fid) return '非本方人员';
  if (p.loyalty >= 95) return `${p.name}已倾心效命，无需再抚`;
  const cost = Math.round(1200 * inflMult(s, fid));
  if (f.silver < cost) return `拨饷安抚需 ${cost} 银元`;
  f.silver -= cost;
  const boost = p.ethos === '民族气节' ? 22 : (p.ethos === '实利军阀' ? 18 : 14);
  p.loyalty = Math.min(100, p.loyalty + boost);
  return '';
}

function changeSystem(s, fid, nextSys) {
  const f = s.factions[fid];
  if (!f || f.isForeign) return '外邦不可改组本土制度';
  if (!globalThis.DB.systems[nextSys] || nextSys === '租界驻军制') return '不可选此制度';
  if (f.system === nextSys) return '已实行该制度';
  const cost = Math.round(4500 * inflMult(s, fid));
  if (f.silver < cost) return `政治改组需 ${cost} 银元`;
  f.silver -= cost;
  f.system = nextSys;
  f.stability = Math.max(25, f.stability - 8);
  f.nationalism = Math.min(100, f.nationalism + (nextSys === '工农民主制' ? 8 : nextSys === '训政党国制' ? 4 : 2));
  return '';
}

function setPolicy(s, fid, cat, val) {
  const f = s.factions[fid];
  const cfg = globalThis.DB.policies?.[cat];
  if (!f || !cfg || !cfg.options?.[val]) return '无效法案';
  f.policies ??= {};
  if (f.policies[cat] === val) return '';
  const cost = Math.round(1500 * inflMult(s, fid));
  if (f.silver < cost) return `颁布法案需 ${cost} 银元`;
  f.silver -= cost;
  f.policies[cat] = val;
  f.stability = Math.max(20, Math.min(100, (f.stability || 60) + (val === '总动员令' ? -3 : 2)));
  return '';
}

function setTaxRate(s, fid, rate) {
  const f = s.factions[fid];
  if (!f || !['low','normal','high'].includes(rate)) return '无效税率';
  f.taxRate = rate;
  return '';
}

function setCurrency(s, fid, cur) {
  const f = s.factions[fid];
  if (!f || !['silver','fabi','wartime'].includes(cur)) return '无效币制';
  if (f.currency === cur) return '';
  const yr = globalThis.DB.yearOf(s.t);
  if (cur === 'fabi' && !hasTech(s, fid, 'T_POL2') && yr < 1935) {
    return '推行【法币统制】须研发科技【法币改革与关税自主】或待 1935 年后';
  }
  const cost = cur === 'silver' ? 2000 : 1200;
  if (f.silver < cost) return `币制改革需 ${cost} 银元`;
  f.silver -= cost;
  f.currency = cur;
  f.stability = Math.max(20, Math.min(100, f.stability + (cur === 'wartime' ? -6 : 2)));
  return '';
}

function issueBond(s, fid) {
  const f = s.factions[fid];
  if (!f) return '势力无效';
  if ((f.debt || 0) >= 30000) return '公债余额已达上限 30,000 银元，请先偿债平准';
  f.silver += 5000;
  f.debt = (f.debt || 0) + 5000;
  f.inflation = Math.min(80, (f.inflation || 0) + 6);
  return '';
}

function repayBond(s, fid) {
  const f = s.factions[fid];
  if (!f) return '势力无效';
  if ((f.debt || 0) < 5000) return '当前无需大额偿债';
  if (f.silver < 5000) return '库藏不足 5,000 银元';
  f.silver -= 5000;
  f.debt -= 5000;
  f.inflation = Math.max(0, (f.inflation || 0) - 9);
  f.stability = Math.min(100, (f.stability || 60) + 3);
  return '';
}

function researchOutput(s, fid) {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly) return 0;
  const held = ownCities(s, fid).filter(c => !s.sieges?.[c]);
  const sch = held.filter(c => siteMeta(c).tags?.includes('学界')).length;
  const indLv = held.reduce((a, c) => a + Math.max(0, (s.cities[c].industry || 1) - 1), 0);
  const ind3 = held.filter(c => (s.cities[c].industry || 1) >= 3).length;
  const cab = Math.floor((cabinetScore(s, fid, '实业') + cabinetScore(s, fid, '宣传')) * 0.9);
  const pol = f.policies || {};
  const polRp = (globalThis.DB.policies?.regime?.options?.[pol.regime]?.rp || 0) +
                (globalThis.DB.policies?.press?.options?.[pol.press]?.rp || 0) +
                (globalThis.DB.policies?.conscript?.options?.[pol.conscript]?.rp || 0);
  const bal = cliqueBalance(s, fid).state === 'balanced' ? 3 : 0;
  const t4 = hasTech(s, fid, 'T_IND4') ? ind3 * 3 : 0;
  return Math.max(4, Math.round(6 + sch * 3 + indLv * 2 + cab + polRp + bal + t4));
}

function pickNextAutoTech(f) {
  const owned = f.techs || [];
  for (const t of (globalThis.DB?.techs || [])) {
    if (!owned.includes(t.id) && (!t.req || owned.includes(t.req))) return t.id;
  }
  return null;
}

function selectTech(s, fid, techId) {
  const f = s.factions[fid];
  const t = globalThis.DB?.techs?.find(x => x.id === techId);
  if (!f || !t) return '无效科技项';
  if (f.techs?.includes(techId)) return '该科技已研发完成';
  if (t.req && !f.techs?.includes(t.req)) {
    const reqName = globalThis.DB.techs.find(x => x.id === t.req)?.name || t.req;
    return `须先完成前置科技【${reqName}】`;
  }
  f.activeTech = techId;
  return '';
}

function boostTech(s, fid) {
  const f = s.factions[fid];
  if (!f || !f.activeTech) return { err: '请先选定在研科技' };
  if (f.techBoostTurn === s.t) return { err: '本季已执行过特批攻关' };
  const cost = Math.round(2000 * inflMult(s, fid));
  if (f.silver < cost) return { err: `特批攻关需 ${cost} 银元` };
  f.silver -= cost;
  f.techBoostTurn = s.t;
  f.techProg = (f.techProg || 0) + 22;
  const cur = globalThis.DB.techs.find(x => x.id === f.activeTech);
  let completed = null;
  if (cur && f.techProg >= cur.cost) {
    f.techProg = Math.max(0, f.techProg - cur.cost);
    f.techs ??= [];
    f.techs.push(cur.id);
    completed = cur.name;
    f.activeTech = pickNextAutoTech(f);
  }
  return { err: '', completed, cost };
}

const eligiblePool = s => {
  const yr = globalThis.DB.yearOf(s.t);
  return V(s.people).filter(p => p.alive && !p.faction_id && p.start_year <= yr && p.end_year >= yr && p.status === '在野');
};

function openTalent(s) {
  const yr = globalThis.DB.yearOf(s.t);
  const newly = [];
  for (const p of V(s.people)) {
    if (p.alive && p.end_year < yr) {
      p.alive = false; p.status = '已故'; continue;
    }
    if (p.alive && !p.faction_id && p.status === '未出山' && p.start_year <= yr) {
      p.status = '在野'; newly.push(p.name);
    }
  }
  return newly.length ? [`人才名册 · ${newly.slice(0, 6).join('、')}${newly.length > 6 ? ' 等' : ''} 现身时局，可赴【人事】延揽`] : [];
}

globalThis.Rules = Object.freeze({
  CABINET, CAB_SKILL, MAX_UNITS, UNIT_TIERS, TACTICAL_GEARS, DOCTRINE_GEARS, GEAR_ITEMS, FOREIGN_GEAR_MAP,
  grade, unitCap, officesFor, post, freePeople, slotScore, cabinetScore, isMainClique, cliqueBalance,
  setPost, industrialPower, gearCap, gearCost, equipUnit, setDoctrineGear, upgradeUnit,
  homeStatus, relocateHome, citySupplyCap, railKey, railLevel, railCost, canBuildRail, buildRail,
  availReserve, raiseUnit, reinforceMax, reinforceUnit, commissionOfficer,
  reformCity, pacifyPerson, changeSystem, setPolicy, setTaxRate, setCurrency, issueBond, repayBond,
  researchOutput, selectTech, boostTech, pickNextAutoTech, eligiblePool, openTalent, inflMult,
});
})();
