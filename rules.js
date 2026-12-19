/* WORLD OS · 民国沙盘 (WOS-ROC V1) 纯函数规则库
   覆盖政务院内阁、省主席/督办、派系拥戴度、制度改组、城市整编实业与部队军械。 */
(() => {
'use strict';

const CABINET = ['财政总长','实业总长','内政总长','外交总长','宣传总长','参谋总长'];
const CAB_SKILL = {
  '财政总长': '财政',
  '实业总长': '实业',
  '内政总长': '内政',
  '外交总长': '外交',
  '宣传总长': '宣传',
  '参谋总长': '参谋',
};
const TAG_BONUS = {
  '商埠': ['财政','实业'],
  '海关': ['财政','外交'],
  '铁路枢纽': ['实业','参谋'],
  '兵工厂': ['实业','整编'],
  '煤矿': ['实业'],
  '矿产': ['实业','财政'],
  '军港': ['外交','固守'],
  '军校': ['整编','参谋'],
  '法统都城': ['内政','宣传'],
  '法统旧都': ['内政','宣传'],
  '学界': ['宣传','内政'],
  '外侨': ['外交','财政'],
  '边贸': ['财政','外交'],
  '产马': ['机动'],
  '粮仓': ['内政','财政'],
};
const ROLES = { commander: '师旅长', deputy: '副官' };
const GEAR_ITEMS = Object.freeze(['德械','苏械','美械','日械','英械','法械','重炮工兵','铁甲辎重']);
const FOREIGN_GEAR_MAP = { '德械':'F_DE', '苏械':'F_SU', '美械':'F_US', '日械':'F_JP', '英械':'F_UK', '法械':'F_FR' };

const V = o => Object.values(o || {});
const K = o => Object.keys(o || {});
const has = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
const siteMeta = k => globalThis.DB?.sites?.[k] || {};
const ownCities = (s, fid) => K(s.cities).filter(c => s.cities[c].owner === fid).sort();
const enlisted = (p, fid) => p && p.alive && p.faction_id === fid;

function grade(xp) {
  if (xp > 80) return '教导师';
  if (xp > 60) return '正规师';
  if (xp > 35) return '保安旅';
  return '民团';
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

function setPost(s, fid, type, key, pid) {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly) return '势力不可任官';
  let target, field = key, roleKey = key;
  if (type === 'office') {
    if (!officesFor(s, fid).includes(key)) return '暂无该内阁职缺';
    target = f.offices;
  } else if (type === 'governor') {
    if (s.cities[key]?.owner !== fid) return '仅可委任本方实控城池';
    target = f.governors;
    roleKey = '督办';
  } else if (has(ROLES, type)) {
    if (s.units[key]?.faction_id !== fid) return '查无本方部队';
    if (type === 'commander' && !pid) return '师旅长不可空缺，请直接换将';
    target = s.units[key];
    field = type;
    roleKey = type;
  } else return '未知职别';

  const old = target[field] || null;
  if (old === pid) return '';
  if (pid) {
    const p = s.people[pid];
    if (!enlisted(p, fid)) return '须选本方在籍人员';
    const cur = post(s, fid, pid);
    if (cur) return p.name + '已任' + cur + '，请先免职调出';
    if (type === 'commander' && (p.slots?.将略 || 0) < 1) return '主官须具将略槽位';
    // 授任内阁职务或督办提升拥戴度；免职削弱拥戴度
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
  return factories + arsenal * 2 + Math.floor(cabinetScore(s, fid, '实业') / 2);
}

function gearCap(s, fid, item) {
  const f = s.factions[fid];
  if (!f) return 0;
  const ind = industrialPower(s, fid);
  if (item === '重炮工兵' || item === '铁甲辎重') return Math.max(1, Math.floor(ind / 2));
  const foreignFid = FOREIGN_GEAR_MAP[item];
  if (!foreignFid) return 0;
  if (fid === foreignFid) return 99;
  const unlocked = f.gearUnlocked?.includes(item);
  const rel = s.relations?.[fid]?.[foreignFid] || 0;
  if (!unlocked && rel < 20) return 0;
  return Math.max(unlocked ? 1 : 0, 1 + Math.floor(Math.max(0, rel) / 25) + Math.floor(ind / 4));
}

function gearCost(item) {
  if (item === '重炮工兵') return 3600;
  if (item === '铁甲辎重') return 2600;
  return 2800; // 外械换装费（银元）
}

function equipUnit(s, fid, uid, slotIdx, item) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无本方部队';
  if (![0, 1].includes(slotIdx)) return '军械槽位仅 1 与 2';
  if (s.sieges?.[u.location]) return '受围部队无法换装';
  const gear = [...(u.attachments || [])];
  if ((gear[slotIdx] || null) === item) return '';
  if (item) {
    if (!GEAR_ITEMS.includes(item)) return '无效军械';
    if (gear.includes(item)) return '同型装备不可重复换装';
    if (u.attachment_turn === s.t) return '每部每季仅可换装一次';
    const usedCount = V(s.units).filter(x => x.faction_id === fid && x.attachments?.includes(item)).length;
    if (usedCount >= gearCap(s, fid, item)) {
      const origin = FOREIGN_GEAR_MAP[item];
      return origin ? `${item}配额不足，请先提升兵工厂实业或与${s.factions[origin]?.short || '列强'}电报建交购械` : '军工产能配额不足，请兴办实业';
    }
    const price = gearCost(item);
    if (f.silver < price) return `银元不足，换装需 ${price} 银元`;
    f.silver -= price;
    u.attachment_turn = s.t;
    u.xp = Math.max(0, u.xp - 8); // 换装略需磨合
  }
  gear[slotIdx] = item;
  u.attachments = gear.filter(Boolean);
  u.grade = grade(u.xp);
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

function raiseUnit(s, fid, cityId, pid, soldiers, cap = 5000) {
  const f = s.factions[fid], p = s.people[pid];
  if (!f || f.eliminated || f.offmapOnly) return '不可编练部队';
  if (s.cities[cityId]?.owner !== fid || s.sieges?.[cityId]) return '须选本方未受围城池';
  if (![5000, 10000].includes(cap)) return '编制须为独立旅(5000)或步兵师(10000)';
  if (!Number.isInteger(soldiers) || soldiers < 500 || soldiers > cap) return `实员须在 500 至 ${cap} 人`;
  if (!enlisted(p, fid) || post(s, fid, pid) || (p.slots?.将略 || 0) < 1) return '须选待任且具将略槽位的将领';
  const fee = Math.round(soldiers * 0.42);
  if (f.silver < fee) return `编练开拔费需 ${fee} 银元`;
  const err = drawReserve(s, fid, cityId, soldiers);
  if (err) return err;
  f.silver -= fee;
  let seq = 1, uid;
  do { uid = `U_${fid.slice(2)}_t${s.t}_${seq++}`; } while (s.units[uid]);
  const base = (siteMeta(cityId).name || cityId) + (cap === 10000 ? '步兵师' : '独立旅');
  const used = new Set(V(s.units).filter(u => u.faction_id === fid).map(u => u.name));
  let name = base;
  for (let i = 2; used.has(name); i++) name = base + '第' + i;
  s.units[uid] = {
    id: uid, name, faction_id: fid, location: cityId,
    soldiers, capacity: cap, xp: 18, commander: pid, deputy: null,
    attachments: [], muster_turn: s.t, attachment_turn: -1, short: false, campaign_seasons: 0,
  };
  p.role = name + '主官';
  p.loyalty = Math.min(100, (p.loyalty || 60) + 5);
  return '';
}

const dilutedXp = (u, add) => add <= 0 || u.soldiers * 10 >= 8 * u.capacity ? u.xp : Math.round(u.xp * u.soldiers / (u.soldiers + add));

function reinforceMax(s, fid, uid, keepGrade = false) {
  const u = s.units[uid];
  if (!u || u.faction_id !== fid || u.short || u.muster_turn === s.t || s.sieges?.[u.location]) return 0;
  let lo = 0, hi = Math.min(u.capacity - u.soldiers, availReserve(s, fid));
  if (!keepGrade) return hi;
  while (lo < hi) {
    const m = Math.ceil((lo + hi) / 2);
    if (grade(dilutedXp(u, m)) === grade(u.xp)) lo = m;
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
    u.xp = dilutedXp(u, delta);
  } else {
    // 缩编退还 70% 兵役至驻地
    if (s.cities[u.location]?.owner === fid) {
      s.cities[u.location].reserve = Math.min(s.cities[u.location].reserve_cap, (s.cities[u.location].reserve || 0) + Math.round(-delta * 0.7));
    }
  }
  u.soldiers = next;
  return '';
}

// 城市政务：削藩整编（降自治度） / 兴办实业（升工业） / 修筑工事（提城防）
function reformCity(s, fid, cityId, action) {
  const f = s.factions[fid];
  const c = s.cities[cityId];
  if (!f || !c || c.owner !== fid) return '非本方实控城池';
  if (s.sieges?.[cityId]) return '战火围城中无法施工';
  const sys = globalThis.DB.systems[f.system] || { ind_cost: 1.0 };
  if (action === 'integrate') {
    if (c.autonomy <= 5) return '该城已高度整编，无需削藩';
    const cost = 1800;
    if (f.silver < cost) return `削藩整编需 ${cost} 银元`;
    f.silver -= cost;
    const bonus = Math.min(12, Math.floor(cabinetScore(s, fid, '内政') * 1.5));
    c.autonomy = Math.max(5, c.autonomy - (16 + bonus));
    c.tax_pct = Math.min(100, (c.tax_pct || 70) + 4);
    return '';
  }
  if (action === 'industry') {
    if (c.industry >= 3) return '该城已达现代重工/兵工厂级（III级）';
    const cost = Math.round((c.industry === 1 ? 3600 : 6200) * sys.ind_cost);
    if (f.silver < cost) return `兴办实业需 ${cost} 银元`;
    f.silver -= cost;
    c.industry += 1;
    f.nationalism = Math.min(100, f.nationalism + 2);
    return '';
  }
  if (action === 'fortify') {
    if (c.fort_level >= 3) return '该城工事已达最高等级（3级）';
    const cost = 2200 + c.fort_level * 800;
    if (f.silver < cost) return `修筑工事需 ${cost} 银元`;
    f.silver -= cost;
    c.fort_level += 1;
    c.defense_bonus += 8;
    return '';
  }
  return '未知市政指令';
}

// 拨饷安抚人物拥戴度（处理党内派系与异派将领摩擦的简单最优解）
function pacifyPerson(s, fid, pid) {
  const f = s.factions[fid], p = s.people[pid];
  if (!f || !p || p.faction_id !== fid) return '非本方人员';
  if (p.loyalty >= 95) return `${p.name}已倾心效命，无需再抚`;
  const cost = 1200;
  if (f.silver < cost) return `拨饷安抚需 ${cost} 银元`;
  f.silver -= cost;
  const boost = p.ethos === '民族气节' ? 22 : (p.ethos === '实利军阀' ? 18 : 14);
  p.loyalty = Math.min(100, p.loyalty + boost);
  return '';
}

// 社会制度改组（多社会制度共存）
function changeSystem(s, fid, nextSys) {
  const f = s.factions[fid];
  if (!f || f.isForeign) return '外邦不可改组本土制度';
  if (!globalThis.DB.systems[nextSys] || nextSys === '租界驻军制') return '不可选此制度';
  if (f.system === nextSys) return '已实行该制度';
  const cost = 4500;
  if (f.silver < cost) return `政治改组需 ${cost} 银元`;
  f.silver -= cost;
  f.system = nextSys;
  f.stability = Math.max(25, f.stability - 8);
  f.nationalism = Math.min(100, f.nationalism + (nextSys === '工农民主制' ? 8 : nextSys === '训政党国制' ? 4 : 2));
  return '';
}

// 公共在野人才池（随年份与民气逐步现身）
const eligiblePool = s => {
  const yr = globalThis.DB.yearOf(s.t);
  return V(s.people).filter(p => p.alive && !p.faction_id && p.start_year <= yr && p.end_year >= yr && p.status === '在野');
};

function openTalent(s) {
  const yr = globalThis.DB.yearOf(s.t);
  const newly = [];
  for (const p of V(s.people)) {
    if (p.alive && p.end_year < yr) {
      p.alive = false;
      p.status = '已故';
      continue;
    }
    if (p.alive && !p.faction_id && p.status === '未出山' && p.start_year <= yr) {
      p.status = '在野';
      newly.push(p.name);
    }
  }
  return newly.length ? [`人才名册 · ${newly.slice(0, 6).join('、')}${newly.length > 6 ? ' 等' : ''} 现身时局，可赴【人事】延揽`] : [];
}

globalThis.Rules = Object.freeze({
  CABINET,
  CAB_SKILL,
  GEAR_ITEMS,
  FOREIGN_GEAR_MAP,
  grade,
  officesFor,
  post,
  freePeople,
  slotScore,
  cabinetScore,
  isMainClique,
  setPost,
  industrialPower,
  gearCap,
  gearCost,
  equipUnit,
  availReserve,
  raiseUnit,
  reinforceMax,
  reinforceUnit,
  reformCity,
  pacifyPerson,
  changeSystem,
  eligiblePool,
  openTalent,
});
})();
