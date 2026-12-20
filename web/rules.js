/* WORLD OS · 民国沙盘 (WOS-ROC v2.1) 纯函数规则库
   双层政治派系、两档真实军械库存、12项项目制国家工程、部队实耗编练与升级、
   人才属性元数据、随机性风险评估与全岗位适配引擎。 */
(() => {
'use strict';

const CABINET = ['财政总长','实业总长','内政总长','外交总长','宣传总长','参谋总长'];
const CAB_SKILL = {
  '财政总长': '财政', '实业总长': '实业', '内政总长': '内政',
  '外交总长': '外交', '宣传总长': '宣传', '参谋总长': '参谋',
};
const SLOT_META = {
  '将略': { cat: '军略', eff: '带兵基础战力 +3.6%/点（主官必备）' },
  '统帅': { cat: '军略', eff: '大兵团统御效率 +1.5%/点' },
  '攻坚': { cat: '军略', eff: '攻城战力 +3.8%/点' },
  '固守': { cat: '军略', eff: '守城防御 +3.8%/点 · 野战防 +2.8%/点' },
  '机动': { cat: '军略', eff: '野战突击 +2.8%/点' },
  '整编': { cat: '军略', eff: '军需副长与兵工/军校城督办加成' },
  '财政': { cat: '政经', eff: '财政总长全境实收 +3%/点 · 商埠海关加倍' },
  '实业': { cat: '政经', eff: '实业总长全境实收 +2%/点与军工产能' },
  '内政': { cat: '政经', eff: '内政总长助降自治 · 都城/粮仓督办加倍' },
  '外交': { cat: '政经', eff: '外交总长交好+1/点、停战/附庸成率+3%/点' },
  '宣传': { cat: '政经', eff: '宣传总长延揽竞争+4/点与民气稳盘' },
  '参谋': { cat: '军略', eff: '参谋总长全军协同战力 +1.5%/点（上限+9%）' },
};
const ETHOS_META = {
  '民族气节': { tag: '稳健抗反', tone: 'ok',   defectMult: 0.50, subvertMod: -0.25, bribeMult: 1.00, passiveLine: 30, defectLine: 18, summary: '天然高忠，抗策反 +25%、临阵倒戈概率减半；若长期低民气则微降拥戴。' },
  '实利军阀': { tag: '重饷逐利', tone: '',     defectMult: 1.00, subvertMod:  0.00, bribeMult: 1.25, passiveLine: 38, defectLine: 24, summary: '拨饷笼络效果 +25%，有饷极稳；一旦欠饷或拥戴 <38 即易在战场观望。' },
  '妥协摇摆': { tag: '高危波动', tone: 'warn', defectMult: 1.35, subvertMod:  0.25, bribeMult: 0.90, passiveLine: 42, defectLine: 28, summary: '高随机风险！被敌策反率 +25%，拥戴 <42 恐消极观战，<28 极易临阵倒戈，慎掌重兵。' },
};
const FACTION_MAIN_CLIQUES = {
  S_KMT: ['黄埔系'], S_FENG: ['奉新派'], S_CPC: ['中共'], S_ZHI: ['直系'],
  S_SUN: ['联军系'], S_LU: ['直鲁系'], S_GMJ: ['西北系'], S_JIN: ['晋绥系'],
  S_GUX: ['桂系'], S_YUE: ['粤系'], S_CHUAN: ['川康系'], S_DIAN: ['滇黔系','滇系'],
  S_MA: ['马家军'], S_XJ: ['新疆系'], S_TIB: ['藏系'], S_MIN: ['粤系'], S_WANG: ['改组派'],
};
const CLIQUE_CATALOG = {
  '黄埔系': { key: '黄埔系', name: '黄埔军系', baseCat: 'mil', demand: '充足军费、重炮外械与军权统一' },
  '中共':   { key: '中共', name: '中共/红军骨干', baseCat: 'mil', demand: '土地革命、抗日动员与军政统一' },
  '奉新派': { key: '奉新派', name: '奉新少壮派', baseCat: 'mil', demand: '整军兴业与收回利权' },
  '奉旧派': { key: '奉旧派', name: '奉旧元老派', baseCat: 'elder', demand: '稳控关外旧制与尊崇宿将' },
  '直系':   { key: '直系', name: '直系将领团', baseCat: 'mil', demand: '按时发饷、保全兵权与稳控要津' },
  '联军系': { key: '联军系', name: '五省联军系', baseCat: 'mil', demand: '保全东南防区与通商筹饷' },
  '直鲁系': { key: '直鲁系', name: '直鲁督办系', baseCat: 'mil', demand: '重饷扩军与防区自主' },
  '西北系': { key: '西北系', name: '西北军系', baseCat: 'mil', demand: '实干练兵、充实军械与按时发饷' },
  '晋绥系': { key: '晋绥系', name: '晋绥系骨干', baseCat: 'mil', demand: '保境安民、兵工自强与铁道实业' },
  '桂系':   { key: '桂系', name: '桂系实力派', baseCat: 'mil', demand: '严训精兵、地方自治与军权自主' },
  '粤系':   { key: '粤系', name: '粤系实力派', baseCat: 'mil', demand: '护商兴粤、保留防区与按时发饷' },
  '湘系':   { key: '湘系', name: '湘系实力派', baseCat: 'local', demand: '论功行赏、保留防区与按时发饷' },
  '滇系':   { key: '滇黔系', name: '滇黔护国派', baseCat: 'mil', demand: '边陲自治、护国传统与按时发饷' },
  '滇黔系': { key: '滇黔系', name: '滇黔护国派', baseCat: 'mil', demand: '边陲自治、护国传统与按时发饷' },
  '川康系': { key: '川康系', name: '川康防区派', baseCat: 'mil', demand: '川康自主、保全防区与筹措军饷' },
  '马家军': { key: '马家军', name: '西北马家军', baseCat: 'mil', demand: '河西防区自主与骑军扩编' },
  '新疆系': { key: '新疆系', name: '新疆省军派', baseCat: 'mil', demand: '稳控西陲边贸与地方自主' },
  '藏系':   { key: '藏系', name: '噶厦地方派', baseCat: 'mil', demand: '维持高原旧制与边陲安靖' },
  '改组派': { key: '改组派', name: '改组派/左翼', baseCat: 'left', demand: '高民气、反帝统战与党权制衡' },
  '元老派': { key: '元老党务', name: '元老党务派', baseCat: 'elder', demand: '维护法统正朔与稳健清肃秩序' },
  'CC系':   { key: '元老党务', name: '元老党务派', baseCat: 'elder', demand: '维护法统正朔与稳健清肃秩序' },
  '财阀学界': { key: '财阀政学', name: '江浙财团/政学', baseCat: 'fin', demand: '控制通胀、稳固商埠与财政纪律' },
  '政学系':   { key: '财阀政学', name: '江浙财团/政学', baseCat: 'fin', demand: '控制通胀、稳固商埠与财政纪律' },
  '实业学界': { key: '实业学界', name: '实业学界派', baseCat: 'fin', demand: '兴办实业、兴学开言与新约外交' },
  '外交学界': { key: '实业学界', name: '实业学界派', baseCat: 'fin', demand: '兴办实业、兴学开言与新约外交' },
  '留美学界': { key: '实业学界', name: '实业学界派', baseCat: 'fin', demand: '兴办实业、兴学开言与新约外交' },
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
  1: { tier: 1, name: '保安团', cap: 4000,  slots: 1, mult: 0.88, upCost: 1400, upHeavy: 0,  reqXp: 28 },
  2: { tier: 2, name: '整理旅', cap: 6000,  slots: 2, mult: 1.00, upCost: 2400, upHeavy: 8,  reqXp: 45 },
  3: { tier: 3, name: '调整师', cap: 10000, slots: 2, mult: 1.18, upCost: 3800, upHeavy: 12, reqXp: 68 },
  4: { tier: 4, name: '教导师', cap: 14000, slots: 3, mult: 1.38, upCost: 0,    upHeavy: 0,  reqXp: 999 },
};

const TACTICAL_GEARS = {
  '重机枪连':   { cost: 1000, desc: '防御/守城 +12%，压制步兵冲锋' },
  '骑兵侦察营': { cost: 1200, desc: '野战进攻 +12%，略省行军军饷' },
  '迫击炮营':   { cost: 1400, desc: '野战 +7%、攻城 +10%，均衡火力' },
  '山野炮兵营': { cost: 2200, desc: '攻城攻坚 +26%、野战 +6%' },
  '工兵通信营': { cost: 1400, desc: '攻防与围城协同 +9%' },
  '铁甲汽车队': { cost: 2800, desc: '野战突击 +24%，减免陆路损耗' },
};
const DOCTRINE_GEARS = ['德械','美械','苏械','日械','英械','法械'];
const FOREIGN_GEAR_MAP = { '德械':'F_DE', '苏械':'F_SU', '美械':'F_US', '日械':'F_JP', '英械':'F_UK', '法械':'F_FR' };
const GEAR_ITEMS = Object.freeze(Object.keys(TACTICAL_GEARS));

const HEAVY_LEVELS = {
  0: { name: '常规步兵', desc: '仅配步枪轻机枪，攻坚城受挫' },
  1: { name: '山野重炮', desc: '配属炮兵，消除坚城惩罚并享攻坚 +18%', cost: 800, heavy: 10 },
  2: { name: '外械精锐', desc: '全套外械重装，野战与攻坚 +26%', cost: 1600, heavy: 18 },
};

const V = o => Object.values(o || {});
const K = o => Object.keys(o || {});
const has = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
const clamp = (x, l, h) => Math.max(l, Math.min(h, x));
const siteMeta = k => globalThis.DB?.sites?.[k] || {};
const ownCities = (s, fid) => K(s.cities).filter(c => s.cities[c].owner === fid).sort();
const enlisted = (p, fid) => p && p.alive && p.faction_id === fid;
const inflMult = (s, fid) => 1 + Math.max(0, (s.factions[fid]?.inflation || 0) - 10) * 0.015;
const railKey = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;

// --- 项目制科研 ---
function hasProject(s, fid, pid) {
  const f = s.factions[fid];
  if (!f) return false;
  return !!(f.completedProjects?.includes(pid) || f.techs?.includes(pid));
}
const hasTech = hasProject;

function unitCap(s, fid) {
  return hasProject(s, fid, 'P_MOBILIZE') ? 30 : MAX_UNITS;
}

function grade(xp) {
  if (xp > 80) return '百战精锐';
  if (xp > 60) return '正规劲旅';
  if (xp > 35) return '成军可用';
  return '新编待训';
}

// --- 外交交战态 ---
function isAtWar(s, a, b) {
  if (!a || !b || a === b) return false;
  return !!(s.wars?.[a]?.[b] || s.wars?.[b]?.[a]);
}

function declareWar(s, a, b) {
  if (!a || !b || a === b || !s.factions[a] || !s.factions[b]) return false;
  s.wars ??= {};
  s.wars[a] ??= {};
  s.wars[b] ??= {};
  const was = isAtWar(s, a, b);
  s.wars[a][b] = true;
  s.wars[b][a] = true;
  // 宣战打破停战约与附庸关系
  if (s.pacts?.[a]) delete s.pacts[a][b];
  if (s.pacts?.[b]) delete s.pacts[b][a];
  if (s.factions[a].vassalOf === b) s.factions[a].vassalOf = null;
  if (s.factions[b].vassalOf === a) s.factions[b].vassalOf = null;
  if (s.relations?.[a] && s.relations?.[b]) {
    s.relations[a][b] = clamp((s.relations[a][b] || 0) - 35, -100, 100);
    s.relations[b][a] = s.relations[a][b];
  }
  return !was;
}

function makePeace(s, a, b, truceTurns = 8) {
  if (!a || !b || a === b) return;
  if (s.wars?.[a]) delete s.wars[a][b];
  if (s.wars?.[b]) delete s.wars[b][a];
  if (truceTurns > 0) {
    s.pacts ??= {};
    s.pacts[a] ??= {};
    s.pacts[b] ??= {};
    s.pacts[a][b] = Math.max(s.pacts[a][b] || 0, s.t + truceTurns);
    s.pacts[b][a] = s.pacts[a][b];
  }
}

// --- 职务与能力 ---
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

// --- 双层动态政治派系（按在籍人物标签每季自动演进） ---
function wingSpecForClique(fid, clique) {
  const spec = CLIQUE_CATALOG[clique] || {
    key: clique || '其他',
    name: (clique || '地方') + '派',
    baseCat: 'local',
    demand: '按时发饷与保全权柄',
  };
  let cat = spec.baseCat;
  if (cat === 'mil') {
    cat = FACTION_MAIN_CLIQUES[fid]?.includes(clique) ? 'mil' : 'local';
  }
  return { id: 'clq_' + spec.key, key: spec.key, name: spec.name, cat, demand: spec.demand };
}

function wingOfPerson(f, p) {
  if (!f?.wings?.length || !p) return null;
  for (const w of f.wings) {
    if (w.cliques?.includes(p.clique)) return w.id;
  }
  const spec = wingSpecForClique(f.id, p.clique);
  if (f.wings.some(w => w.id === spec.id)) return spec.id;
  return f.wings[f.wings.length - 1]?.id || null;
}

function wingById(f, wid) {
  return f?.wings?.find(w => w.id === wid) || null;
}

function computeWingMetrics(s, fid) {
  const f = s.factions[fid];
  const weights = {};
  const members = {};
  const postCounts = {};
  for (const w of (f?.wings || [])) { weights[w.id] = 0; members[w.id] = []; postCounts[w.id] = 0; }
  const addW = (pid, wt, isPost = false) => {
    const p = s.people[pid];
    if (!enlisted(p, fid)) return;
    const wid = wingOfPerson(f, p);
    if (!wid) return;
    weights[wid] = (weights[wid] || 0) + wt;
    if (isPost) postCounts[wid] = (postCounts[wid] || 0) + 1;
  };
  for (const p of V(s.people)) {
    if (!enlisted(p, fid)) continue;
    const wid = wingOfPerson(f, p);
    if (!wid) continue;
    members[wid].push(p);
    weights[wid] = (weights[wid] || 0) + 0.35;
  }
  for (const pid of V(f?.offices)) if (pid) addW(pid, 2.2, true);
  for (const [cid, pid] of Object.entries(f?.governors || {})) {
    if (pid && s.cities[cid]?.owner === fid) addW(pid, 1.6, true);
  }
  for (const u of V(s.units)) {
    if (u.faction_id !== fid || u.soldiers <= 0) continue;
    if (u.commander) addW(u.commander, Math.max(0.8, u.soldiers / 4500), true);
    if (u.deputy) addW(u.deputy, 0.4, false);
  }
  return { weights, members, postCounts };
}

function syncFactionWings(s, fid, opts = {}) {
  const f = s.factions[fid];
  if (!f || f.isForeign || f.eliminated) return { added: [], removed: [], shifts: [] };
  const members = V(s.people).filter(p => enlisted(p, fid));
  if (!members.length) return { added: [], removed: [], shifts: [] };

  const prevWings = Array.isArray(f.wings) ? f.wings : [];
  const hadDynamic = prevWings.some(w => String(w.id || '').startsWith('clq_'));
  const prevById = new Map();
  const prevByCat = new Map();
  for (const w of prevWings) {
    prevById.set(w.id, w);
    const c = w.cat || (['mil','left','elder','fin','local'].includes(w.id) ? w.id : null);
    if (c && !prevByCat.has(c)) prevByCat.set(c, w);
  }

  const groups = new Map();
  for (const p of members) {
    const spec = wingSpecForClique(fid, p.clique);
    if (!groups.has(spec.id)) {
      groups.set(spec.id, { spec, cliques: new Set(), members: [], weight: 0, postCount: 0 });
    }
    const g = groups.get(spec.id);
    g.cliques.add(p.clique);
    g.members.push(p);
    g.weight += 0.35;
  }

  const addWeight = (pid, wt, isPost = false) => {
    const p = s.people[pid];
    if (!enlisted(p, fid)) return;
    const spec = wingSpecForClique(fid, p.clique);
    const g = groups.get(spec.id);
    if (!g) return;
    g.weight += wt;
    if (isPost) g.postCount += 1;
  };
  for (const pid of V(f.offices)) if (pid) addWeight(pid, 2.2, true);
  for (const [cid, pid] of Object.entries(f.governors || {})) {
    if (pid && s.cities[cid]?.owner === fid) addWeight(pid, 1.6, true);
  }
  for (const u of V(s.units)) {
    if (u.faction_id !== fid || u.soldiers <= 0) continue;
    if (u.commander) addWeight(u.commander, Math.max(0.8, u.soldiers / 4500), true);
    if (u.deputy) addWeight(u.deputy, 0.4, false);
  }

  const totalW = Math.max(0.1, Array.from(groups.values()).reduce((a, g) => a + g.weight, 0));
  const nextWings = Array.from(groups.values()).map(g => {
    const prev = prevById.get(g.spec.id) || prevByCat.get(g.spec.cat);
    const avgLoy = g.members.reduce((a, p) => a + (p.loyalty ?? 60), 0) / Math.max(1, g.members.length);
    const mood = prev ? clamp(Math.round(prev.mood ?? 55), 5, 100) : clamp(Math.round(avgLoy * 0.85 + 8), 45, 78);
    return {
      id: g.spec.id,
      cat: g.spec.cat,
      name: g.spec.name,
      cliques: Array.from(g.cliques).sort(),
      demand: g.spec.demand,
      mood,
      lastDelta: opts.quarterly ? 0 : (prev?.lastDelta || 0),
      deltaNote: opts.quarterly ? '' : (prev?.deltaNote || ''),
      _weight: g.weight,
      _share: g.weight / totalW,
      _members: g.members,
      _postCount: g.postCount,
    };
  });

  nextWings.sort((a, b) => (a.cat === 'mil' ? -1 : 0) - (b.cat === 'mil' ? -1 : 0) || b._weight - a._weight || a.id.localeCompare(b.id));

  const added = [];
  const removed = [];
  if (hadDynamic) {
    for (const w of nextWings) if (!prevById.has(w.id)) added.push(w.name);
    for (const pw of prevWings) if (String(pw.id || '').startsWith('clq_') && !groups.has(pw.id)) removed.push(pw.name);
  }

  const shifts = [];
  if (opts.quarterly) {
    const maxShare = Math.max(...nextWings.map(w => w._share), 0);
    const held = ownCities(s, fid);
    const avgAuto = held.length ? held.reduce((a, cid) => a + (s.cities[cid].autonomy || 20), 0) / held.length : 25;
    const anyShort = V(s.units).some(u => u.faction_id === fid && u.soldiers > 0 && u.short);
    const totalMembers = Math.max(1, members.length);

    for (const w of nextWings) {
      const wMembers = w._members;
      const headcount = wMembers.length;
      const wLoySum = wMembers.reduce((a, p) => {
        const wt = post(s, fid, p.id) ? 2 : 1;
        return a + (p.loyalty ?? 60) * wt;
      }, 0);
      const wLoyDen = wMembers.reduce((a, p) => a + (post(s, fid, p.id) ? 2 : 1), 0) || 1;
      const avgLoy = wLoySum / wLoyDen;
      let delta = 0;
      const reasons = [];

      // 1. 成员拥戴牵引
      const gap = avgLoy - w.mood;
      if (gap >= 8) { delta += 2; reasons.push('成员拥戴牵引+2'); }
      else if (gap >= 4) { delta += 1; reasons.push('拥戴偏稳+1'); }
      else if (gap <= -8) { delta -= 2; reasons.push('成员心怀不满-2'); }
      else if (gap <= -4) { delta -= 1; reasons.push('拥戴滑落-1'); }

      // 2. 权柄分配失衡
      if (headcount >= 3 && w._postCount === 0) {
        delta -= 3; reasons.push('有众无权-3');
      } else if (w._postCount >= 2 && w._share >= (headcount / totalMembers) + 0.12) {
        delta += 2; reasons.push('权柄显赫+2');
      }
      if (maxShare >= 0.62 && w._share < maxShare && w.cat !== 'mil') {
        const pen = hasProject(s, fid, 'P_UNIFY') ? -1 : -2;
        delta += pen; reasons.push(`忌惮独大${pen}`);
      }

      // 3. 人物风骨标签构成
      const nobleCnt = wMembers.filter(p => p.ethos === '民族气节').length;
      const pragmaCnt = wMembers.filter(p => p.ethos === '实利军阀').length;
      const swayPost = wMembers.some(p => p.ethos === '妥协摇摆' && post(s, fid, p.id));
      if (nobleCnt * 2 > headcount) {
        if ((f.nationalism || 50) >= 68) { delta += 2; reasons.push('民气高昂+2'); }
        else if ((f.nationalism || 50) < 42) { delta -= 2; reasons.push('民气低迷-2'); }
      } else if (pragmaCnt * 2 > headcount) {
        if ((f.silver || 0) >= 10000 && !anyShort) { delta += 1; reasons.push('饷银充裕+1'); }
        else if ((f.silver || 0) < 2500 || anyShort) { delta -= 2; reasons.push('库藏吃紧-2'); }
      }
      if (swayPost && (f.stability || 60) < 50) {
        delta -= 2; reasons.push('摇摆暗动-2');
      }

      // 4. 政经宏观敏感度
      if (w.cat === 'fin') {
        if ((f.inflation || 0) >= 18) { delta -= 3; reasons.push('通胀损商-3'); }
        else if ((f.inflation || 0) <= 6 && f.taxRate !== 'high') { delta += 1; reasons.push('币稳商安+1'); }
      } else if (w.cat === 'left') {
        if ((f.nationalism || 50) >= 72) { delta += 2; reasons.push('革命高涨+2'); }
        else if ((f.nationalism || 50) < 40) { delta -= 3; reasons.push('左翼失望-3'); }
      } else if (w.cat === 'local') {
        if (avgAuto < 18 && !hasProject(s, fid, 'P_UNIFY')) { delta -= 1; reasons.push('削藩戒心-1'); }
      }

      delta = clamp(delta, -8, 6);
      w.mood = clamp(Math.round(w.mood + delta), 5, 100);
      w.lastDelta = delta;
      w.deltaNote = reasons.slice(0, 3).join(' · ') || '本季平稳';
      shifts.push({ id: w.id, name: w.name, delta, mood: w.mood, note: w.deltaNote });

      // 派系氛围温和反哺成员拥戴
      for (const p of wMembers) {
        if (w.mood - (p.loyalty ?? 60) >= 15) p.loyalty = clamp((p.loyalty ?? 60) + 1, 10, 100);
        else if ((p.loyalty ?? 60) - w.mood >= 15) p.loyalty = clamp((p.loyalty ?? 60) - 1, 10, 100);
      }
    }
  }

  f.wings = nextWings.map(({ _weight, _share, _members, _postCount, ...clean }) => clean);
  return { added, removed, shifts };
}

function wingSummary(s, fid) {
  const f = s.factions[fid];
  if (!f || !f.wings?.length) return [];
  const { weights, members, postCounts } = computeWingMetrics(s, fid);
  const totalW = Math.max(0.1, Object.values(weights).reduce((a, b) => a + b, 0));
  return f.wings.map(w => {
    const share = (weights[w.id] || 0) / totalW;
    const mood = Math.round(w.mood ?? 55);
    const status = mood >= 70 ? '拥护' : mood >= 45 ? '稳固' : mood >= 35 ? '不满' : '危机';
    const cls = mood >= 70 ? 'ok' : mood >= 45 ? '' : 'warn';
    const mem = members[w.id] || [];
    const avgLoyalty = mem.length ? Math.round(mem.reduce((a, p) => a + (p.loyalty ?? 60), 0) / mem.length) : 0;
    const leaders = mem
      .map(p => ({ p, hasPost: !!post(s, fid, p.id), sc: (p.slots?.将略||0)+(p.slots?.财政||0)+(p.slots?.内政||0)+(p.slots?.统帅||0)+(p.slots?.宣传||0)+(p.slots?.外交||0) }))
      .sort((a, b) => (b.hasPost?1:0)-(a.hasPost?1:0) || b.sc-a.sc)
      .slice(0, 4)
      .map(x => x.p);
    return {
      id: w.id, cat: w.cat || (['mil','left','elder','fin','local'].includes(w.id) ? w.id : 'local'),
      name: w.name, cliques: w.cliques || [], demand: w.demand, mood, status, cls,
      share, weight: Number((weights[w.id] || 0).toFixed(1)),
      headcount: mem.length, postCount: postCounts[w.id] || 0, avgLoyalty,
      lastDelta: w.lastDelta || 0, deltaNote: w.deltaNote || '', leaders,
    };
  });
}

function wingEffects(s, fid) {
  const sum = wingSummary(s, fid);
  if (!sum.length) return { taxMult: 1, localLeak: 0, milMod: 0, unrestWings: [] };
  const finWings = sum.filter(w => w.cat === 'fin');
  const locWings = sum.filter(w => w.cat === 'local');
  const milWings = sum.filter(w => w.cat === 'mil');

  let taxMult = 1.0;
  if (finWings.length) {
    const minFin = Math.min(...finWings.map(w => w.mood));
    const avgFin = finWings.reduce((a, w) => a + w.mood * Math.max(0.2, w.share), 0) / Math.max(0.1, finWings.reduce((a, w) => a + Math.max(0.2, w.share), 0));
    if (minFin < 35) taxMult = 0.78;
    else if (avgFin < 45) taxMult = 0.88;
    else if (avgFin >= 70) taxMult = 1.08;
  }
  const minLoc = locWings.length ? Math.min(...locWings.map(w => w.mood)) : 60;
  const localLeak = minLoc < 30 ? 4 : minLoc < 40 ? 2 : 0;
  let milMod = 0;
  if (milWings.length) {
    const avgMil = milWings.reduce((a, w) => a + w.mood, 0) / milWings.length;
    milMod = avgMil >= 70 ? 0.06 : avgMil < 35 ? -0.10 : 0;
  }
  const unrestWings = sum.filter(w => w.mood < 35);
  return { taxMult, localLeak, milMod, unrestWings };
}

function shiftWingMood(s, fid, deltas = {}) {
  const f = s.factions[fid];
  if (!f?.wings?.length || !deltas) return '';
  const notes = [];
  const touched = new Set();
  for (const [key, val] of Object.entries(deltas)) {
    if (!val) continue;
    const matches = f.wings.filter(x => x.id === key || x.cat === key);
    if (!matches.length) continue;
    for (const w of matches) {
      if (touched.has(w.id)) continue;
      touched.add(w.id);
      w.mood = clamp(Math.round((w.mood ?? 55) + val), 5, 100);
      for (const p of V(s.people)) {
        if (enlisted(p, fid) && wingOfPerson(f, p) === w.id) {
          p.loyalty = clamp(Math.round((p.loyalty || 60) + val * 0.45), 10, 100);
        }
      }
      notes.push(`${w.name}${val >= 0 ? '+' : ''}${val}`);
    }
  }
  return notes.join('、');
}

function cliqueBalance(s, fid) {
  const sum = wingSummary(s, fid);
  if (!sum.length) return { breakdown: [], state: 'normal', label: '常规' };
  const breakdown = sum.map(w => ({ clique: w.name, seats: w.weight, share: w.share, mood: w.mood }));
  if (sum.some(w => w.mood < 35)) return { breakdown, state: 'dominant', label: '暗潮汹涌' };
  const top = Math.max(...sum.map(w => w.share));
  if (sum.length >= 3 && top <= 0.48) return { breakdown, state: 'balanced', label: '群贤毕至' };
  if (top >= 0.65) return { breakdown, state: 'dominant', label: '一家独大' };
  return { breakdown, state: 'normal', label: '派系均衡' };
}

function isMainClique(f, p) {
  if (!f || !p) return false;
  return wingById(f, wingOfPerson(f, p))?.cat === 'mil';
}

function leaderAction(s, fid, pid, act) {
  const f = s.factions[fid];
  const p = s.people[pid];
  if (!f || !enlisted(p, fid)) return '查无此在籍人物';
  const wid = wingOfPerson(f, p);
  if (act === 'bribe') {
    const cost = Math.round(1000 * inflMult(s, fid));
    if (f.silver < cost) return `银元不足（需 ${cost}）`;
    f.silver -= cost;
    const em = ETHOS_META[p.ethos] || ETHOS_META['实利军阀'];
    const gain = Math.round(18 * (em.bribeMult || 1));
    p.loyalty = clamp((p.loyalty || 60) + gain, 10, 100);
    if (wid) shiftWingMood(s, fid, { [wid]: 6 });
    return `拨饷笼络${p.name}（拥戴+${gain}→${p.loyalty}${em.bribeMult>1?'，重饷逐利额外见效':''}，所属派系+6）`;
  }
  if (act === 'purge') {
    if (f.capital && s.people[pid]?.id === 'H001' && fid === 'S_KMT') return '中枢总司令不可免职清洗';
    for (const k of K(f.offices)) if (f.offices[k] === pid) f.offices[k] = null;
    for (const k of K(f.governors)) if (f.governors[k] === pid) f.governors[k] = null;
    for (const u of V(s.units)) {
      if (u.faction_id !== fid) continue;
      if (u.deputy === pid) u.deputy = null;
      if (u.commander === pid) {
        const rep = freePeople(s, fid).find(x => x.id !== pid && (x.slots?.将略 || 0) >= 1 && isMainClique(f, x))
                 || freePeople(s, fid).find(x => x.id !== pid && (x.slots?.将略 || 0) >= 1);
        u.commander = rep ? rep.id : null;
        if (rep) rep.role = u.name + '主官';
      }
    }
    p.loyalty = clamp((p.loyalty || 60) - 25, 5, 100);
    p.role = '赋闲待察';
    if (wid) shiftWingMood(s, fid, { [wid]: -14 });
    f.stability = clamp((f.stability || 60) - 3, 10, 100);
    return `已免职清洗${p.name}，解除其全部权柄（所属派系-14，消除其带兵倒戈隐患）`;
  }
  return '未知手段';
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
    p.loyalty = clamp((p.loyalty || 60) + (type === 'office' ? 6 : 3), 10, 100);
    const wid = wingOfPerson(f, p);
    if (wid) shiftWingMood(s, fid, { [wid]: type === 'office' ? 3 : 1 });
  }
  if (old && s.people[old] && !pid) {
    s.people[old].loyalty = clamp((s.people[old].loyalty || 60) - (type === 'office' ? 8 : 5), 10, 100);
    const wid = wingOfPerson(f, s.people[old]);
    if (wid) shiftWingMood(s, fid, { [wid]: type === 'office' ? -4 : -2 });
  }
  target[field] = pid || null;
  if (old && s.people[old]) s.people[old].role = post(s, fid, old) || '待任';
  if (pid) s.people[pid].role = post(s, fid, pid);
  return '';
}

function setPolicy(s, fid, category, optionName) {
  const f = s.factions[fid];
  const cat = globalThis.DB?.policies?.[category];
  if (!f || !cat || !cat.options?.[optionName]) return '无效法案';
  f.policies ??= {};
  if (f.policies[category] === optionName) return '';
  const cost = Math.round(700 * inflMult(s, fid));
  if (f.silver < cost) return `颁布政令需公告筹办费 ${cost} 银元`;
  f.silver -= cost;
  f.policies[category] = optionName;
  const opt = cat.options[optionName];
  if (opt.cliqueDelta) shiftWingMood(s, fid, opt.cliqueDelta);
  return '';
}

// --- 两档真实军械库存 & 兵工产能 ---
function industrialPower(s, fid) {
  const held = ownCities(s, fid);
  const factories = held.reduce((n, cid) => n + Math.max(0, (s.cities[cid].industry || 1) - 1), 0);
  const arsenal = held.filter(cid => siteMeta(cid).tags?.includes('兵工厂')).length;
  const projMult = hasProject(s, fid, 'P_ARSENAL') ? 2 : 1;
  return factories + arsenal * 2 * projMult + Math.floor(cabinetScore(s, fid, '实业') / 2);
}

function armsOutput(s, fid) {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly || f.footholdLost) return { arms: 0, heavy: 0 };
  const held = ownCities(s, fid);
  let baseArms = 0;
  let highArsenal = 0;
  for (const cid of held) {
    if (s.sieges?.[cid]) continue;
    const c = s.cities[cid];
    const tags = siteMeta(cid).tags || [];
    baseArms += (c.industry || 1) * 4 + (tags.includes('兵工厂') ? 14 : 0);
    if (tags.includes('兵工厂') && (c.industry || 1) >= 2) highArsenal++;
  }
  const mult = (hasProject(s, fid, 'P_ARSENAL') ? 1.45 : 1.0) * (hasProject(s, fid, 'P_LIGHTIND') ? 1.25 : 1.0);
  const arms = Math.round(baseArms * mult);
  const heavy = (hasProject(s, fid, 'P_ARSENAL') ? 4 : 0)
              + (hasProject(s, fid, 'P_INLAND') ? 4 : 0)
              + (highArsenal > 0 ? 2 * Math.min(2, highArsenal) : 0)
              + (f.isForeign ? 6 : 0);
  return { arms, heavy };
}

function buyArms(s, fid, kind = 'arms') {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly) return '不可采购';
  const disc = hasProject(s, fid, 'P_DIPLO') ? 0.75 : 1.0;
  if (kind === 'arms') {
    const cost = Math.round(1500 * disc * inflMult(s, fid));
    if (f.silver < cost) return `银元不足（急购30套常规军械需 ${cost} 银元）`;
    f.silver -= cost;
    f.arms = (f.arms || 0) + 30;
    return '';
  }
  if (kind === 'heavy') {
    const bestForeign = K(s.factions).filter(k => s.factions[k].isForeign && !s.factions[k].eliminated && k !== fid)
      .sort((a, b) => (s.relations?.[fid]?.[b] || 0) - (s.relations?.[fid]?.[a] || 0))[0];
    const rel = bestForeign ? (s.relations?.[fid]?.[bestForeign] || 0) : 0;
    if (!f.isForeign && rel < 15 && !hasProject(s, fid, 'P_ARSENAL')) {
      return '需与任意列强友好度 ≥15（或完成汉阳兵工厂扩建）方可采购重炮/外械';
    }
    const cost = Math.round(2400 * disc * inflMult(s, fid));
    if (f.silver < cost) return `银元不足（采购12套重炮/外械需 ${cost} 银元）`;
    f.silver -= cost;
    f.heavy = (f.heavy || 0) + 12;
    return '';
  }
  return '无效军械类型';
}

// --- 12项项目制国家工程 ---
function canStartProject(s, fid, pid) {
  const f = s.factions[fid];
  const proj = globalThis.DB?.projects?.find(x => x.id === pid);
  if (!f || !proj) return '无效工程项目';
  if (hasProject(s, fid, pid)) return '该工程已完成';
  if (f.activeProjects?.some(x => x.id === pid)) return '该工程正在推进中';
  if ((f.activeProjects?.length || 0) >= 2) return '同时最多推进 2 项国家工程';
  const held = ownCities(s, fid);
  const yr = globalThis.DB.yearOf(s.t);
  if (pid === 'P_ARSENAL' && !held.some(c => (s.cities[c].industry || 1) >= 2 || siteMeta(c).tags?.includes('兵工厂'))) {
    return '需控有至少 1 座实业≥2级或带【兵工厂】标签的城市';
  }
  if (pid === 'P_GERMAN' && (s.relations?.[fid]?.F_DE || 0) < 20) return '需对德意志商团友好度 ≥20';
  if (pid === 'P_ALLIED') {
    const relOk = (s.relations?.[fid]?.F_US || 0) >= 30 || (s.relations?.[fid]?.F_SU || 0) >= 30;
    if (!relOk) return '需对美国或苏联友好度 ≥30';
    if (yr < 1934 && !hasProject(s, fid, 'P_ARSENAL')) return '需 1934 年后或先完成【扩建汉阳/巩县兵工厂】';
  }
  if (pid === 'P_INLAND' && held.length < 3 && yr < 1937) return '需控有 ≥3 座城池或时至 1937 年后';
  if (pid === 'P_BANK') {
    const hasPortOrCap = held.some(c => siteMeta(c).tags?.includes('商埠') || siteMeta(c).tags?.includes('法统都城') || siteMeta(c).is_hub);
    const finW = (f.wings || []).filter(w => w.cat === 'fin' || w.id === 'fin').sort((a, b) => a.mood - b.mood)[0];
    if (!hasPortOrCap) return '需控有商埠、枢纽或法统都城';
    if (finW && finW.mood < 45) return `需【${finW.name}】态度 ≥45（当前 ${finW.mood}）`;
  }
  if (pid === 'P_MOBILIZE' && (f.nationalism || 0) < 60) return '需全国民气 ≥60';
  const cost = Math.round(proj.cost * inflMult(s, fid));
  if (f.silver < cost) return `银元不足（启动需 ${cost} 银元）`;
  return '';
}

function startProject(s, fid, pid) {
  const err = canStartProject(s, fid, pid);
  if (err) return err;
  const f = s.factions[fid];
  const proj = globalThis.DB.projects.find(x => x.id === pid);
  const cost = Math.round(proj.cost * inflMult(s, fid));
  f.silver -= cost;
  f.activeProjects ??= [];
  f.activeProjects.push({ id: pid, left: proj.dur, total: proj.dur });
  return '';
}

function finishProject(s, fid, pid) {
  const f = s.factions[fid];
  const proj = globalThis.DB.projects.find(x => x.id === pid);
  if (!f || !proj) return '';
  f.completedProjects ??= [];
  f.techs ??= [];
  if (!f.completedProjects.includes(pid)) f.completedProjects.push(pid);
  if (!f.techs.includes(pid)) f.techs.push(pid);

  if (pid === 'P_GERMAN') {
    f.heavy = (f.heavy || 0) + 18;
    if (!f.gearUnlocked.includes('德械')) f.gearUnlocked.push('德械');
    shiftWingMood(s, fid, { mil: 6 });
    return `德国顾问团抵华！立获重炮/外械 +18，解锁【德械】精锐编制`;
  }
  if (pid === 'P_ALLIED') {
    f.heavy = (f.heavy || 0) + 28;
    const g = (s.relations?.[fid]?.F_US || 0) >= (s.relations?.[fid]?.F_SU || 0) ? '美械' : '苏械';
    if (!f.gearUnlocked.includes(g)) f.gearUnlocked.push(g);
    shiftWingMood(s, fid, { mil: 8 });
    return `外援重装备抵运！立获重炮/外械 +28，解锁【${g}】机械化精锐`;
  }
  if (pid === 'P_INLAND') {
    let up = 0;
    for (const cid of ownCities(s, fid)) {
      if (up >= 2) break;
      if (s.cities[cid].industry < 3) { s.cities[cid].industry++; up++; }
    }
    f.heavy = (f.heavy || 0) + 8;
    return `工矿西迁完工！${up} 座后方城市实业升级，重炮/外械季产 +4`;
  }
  if (pid === 'P_ARSENAL') {
    f.arms = (f.arms || 0) + 35;
    f.heavy = (f.heavy || 0) + 8;
    return `兵工厂扩建峻工！立得常规军械 +35、重炮 +8，并开启重炮自产`;
  }
  if (pid === 'P_BANK') {
    f.currency = 'fabi';
    f.inflation = Math.max(0, (f.inflation || 0) - 6);
    shiftWingMood(s, fid, { fin: 8 });
    return `中央银行成立并推行【法币统制】，通胀回落，商税关税 +20%`;
  }
  if (pid === 'P_ACADEMY') {
    shiftWingMood(s, fid, { mil: 8 });
    return `陆大与教导班开训！新军熟练提升、整训翻倍，解锁 4 阶教导师`;
  }
  if (pid === 'P_UNIFY') {
    shiftWingMood(s, fid, { elder: 4, mil: 4 });
    return `编遣统筹体系就绪！削藩费降、地方自治消退加速、派系离心减半`;
  }
  if (pid === 'P_MOBILIZE') {
    f.nationalism = clamp((f.nationalism || 50) + 6, 10, 100);
    return `全民抗战总动员成案！部队上限升至 30 支，兵役补充 +35%`;
  }
  return `【${proj.name}】工程竣工生效！`;
}

// --- 铁路与城市容量 ---
function railLevel(s, a, b) {
  const r = globalThis.Kernel?.roadBetween ? globalThis.Kernel.roadBetween(a, b) : globalThis.DB?.roads?.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (!r || r[2] === 'sea') return -1;
  return s.rails?.[railKey(a, b)] || 0;
}

function railCost(s, fid, a, b) {
  const cur = railLevel(s, a, b);
  if (cur < 0 || cur >= 3) return 0;
  const base = cur === 0 ? 1800 : cur === 1 ? 2600 : 3800;
  const disc = hasProject(s, fid, 'P_RAILWAY') ? 0.80 : 1.0;
  return Math.round(base * disc * inflMult(s, fid));
}

function canBuildRail(s, fid, a, b) {
  const f = s.factions[fid];
  const cur = railLevel(s, a, b);
  if (cur < 0) return '海上航线不可筑铁路';
  if (cur >= 3) return '已达 3 级复线满级';
  if (s.cities[a]?.owner !== fid && s.cities[b]?.owner !== fid) return '须至少实控一端城池';
  if (s.sieges?.[a] || s.sieges?.[b]) return '受围战区无法动工';
  const k = railKey(a, b);
  if (s.railBuiltTurn?.[k] === s.t) return '此段本季已扩建';
  if (cur >= 1 && !hasProject(s, fid, 'P_RAILWAY')) return '须先启动并完成【干线铁道会办工程】方可扩展 2–3 级铁路';
  const cost = railCost(s, fid, a, b);
  if (f.silver < cost) return `银元不足（需 ${cost} 银元）`;
  return '';
}

function buildRail(s, fid, a, b) {
  const err = canBuildRail(s, fid, a, b);
  if (err) return err;
  const f = s.factions[fid];
  const cost = railCost(s, fid, a, b);
  const k = railKey(a, b);
  f.silver -= cost;
  s.rails ??= {};
  s.rails[k] = (s.rails[k] || 0) + 1;
  s.railBuiltTurn ??= {};
  s.railBuiltTurn[k] = s.t;
  shiftWingMood(s, fid, { fin: 2 });
  return '';
}

function citySupplyCap(s, cid) {
  const c = s.cities[cid];
  const meta = siteMeta(cid);
  if (!c || !meta) return 3;
  let cap = meta.is_hub ? 5 : 3;
  if ((c.industry || 1) >= 3) cap += 1;
  const adj = globalThis.Kernel?.neighbors ? globalThis.Kernel.neighbors(cid) : [];
  if (adj.some(n => railLevel(s, cid, n) >= 2)) cap += 1;
  return cap;
}

// --- 宏观财政调控 ---
function setTaxRate(s, fid, rate) {
  const f = s.factions[fid];
  if (!f || !['low','normal','high'].includes(rate)) return '无效税率';
  f.taxRate = rate;
  if (rate === 'high') shiftWingMood(s, fid, { fin: -5, left: -4, local: -4 });
  if (rate === 'low') shiftWingMood(s, fid, { fin: 5, left: 4, local: 3 });
  return '';
}

function setCurrency(s, fid, cur) {
  const f = s.factions[fid];
  if (!f || !['silver','fabi','wartime'].includes(cur)) return '无效币制';
  if (cur === 'fabi' && !hasProject(s, fid, 'P_BANK') && globalThis.DB.yearOf(s.t) < 1935) {
    return '须先完成【中央银行与法币改革】工程';
  }
  f.currency = cur;
  if (cur === 'wartime') shiftWingMood(s, fid, { fin: -10 });
  return '';
}

function issueBond(s, fid) {
  const f = s.factions[fid];
  if (!f) return '势力无效';
  if ((f.debt || 0) >= 30000) return '公债总额已达 30,000 银元信用上限，请先偿债';
  const finW = (f.wings || []).filter(w => w.cat === 'fin' || w.id === 'fin').sort((a, b) => a.mood - b.mood)[0];
  const amt = finW && finW.mood < 40 ? 3500 : 5000;
  f.silver += amt;
  f.debt = (f.debt || 0) + 5000;
  f.inflation = clamp((f.inflation || 0) + 6, 0, 80);
  shiftWingMood(s, fid, { fin: -6 });
  return amt < 5000 ? `因财团态度偏低承销打折，仅募得 ${amt} 银元（记债 5,000）` : '';
}

function repayBond(s, fid) {
  const f = s.factions[fid];
  if (!f || (f.debt || 0) <= 0) return '当前无待偿公债';
  if (f.silver < 5000) return '银元不足（偿债需 5,000 银元）';
  f.silver -= 5000;
  f.debt = Math.max(0, f.debt - 5000);
  f.inflation = Math.max(0, (f.inflation || 0) - 9);
  f.stability = clamp((f.stability || 60) + 3, 10, 100);
  shiftWingMood(s, fid, { fin: 7 });
  return '';
}

// --- 属地、编练、实耗补兵补械、重装与四阶晋升 ---
function homeStatus(s, u) {
  if (!u || !u.homeCity) return 'guest';
  if (s.cities[u.homeCity]?.owner !== u.faction_id) return 'lost';
  if (u.location === u.homeCity) return 'local';
  const hp = siteMeta(u.homeCity).prov, lp = siteMeta(u.location).prov;
  if (hp && lp && hp === lp) return 'local';
  const nbs = globalThis.Kernel?.neighbors ? globalThis.Kernel.neighbors(u.homeCity) : [];
  if (nbs.includes(u.location)) return 'local';
  return 'guest';
}

function relocateHome(s, fid, uid) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无此部';
  if (s.cities[u.location]?.owner !== fid) return '仅可在本方实控城池落籍';
  if (u.homeCity === u.location) return '驻地已是该部属地';
  const cost = Math.round(600 * inflMult(s, fid));
  if (f.silver < cost) return `银元不足（整编落籍需 ${cost}）`;
  f.silver -= cost;
  u.homeCity = u.location;
  u.xp = Math.min(100, u.xp + 2);
  return '';
}

function raiseUnit(s, fid, cid, name, commanderPid) {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly) return '不可编练';
  const cap = unitCap(s, fid);
  if (V(s.units).filter(u => u.faction_id === fid && u.soldiers > 0).length >= cap) {
    return `部队编制已达上限 ${cap} 部（完成【全民抗战总动员体制】可升至 30 部）`;
  }
  const c = s.cities[cid];
  if (!c || c.owner !== fid) return '须在本方实控城池编练';
  if (s.sieges?.[cid]) return '受围城池无法编练';
  const cmd = s.people[commanderPid];
  if (!enlisted(cmd, fid) || post(s, fid, commanderPid) || (cmd.slots?.将略 || 0) < 1) {
    return '须选待任且具将略槽位的将领';
  }
  const price = Math.round(1800 * inflMult(s, fid));
  if (f.silver < price) return `银元不足（编练需 ${price} 银元）`;
  if (c.reserve < 4000) return '当地兵役不足 4,000 人';

  // 真实消耗常规军械：4000 人需 40 套
  const needArms = 40;
  const givenArms = Math.min(f.arms || 0, needArms);
  f.arms = (f.arms || 0) - givenArms;
  const eqRatio = Math.max(0.45, Number((givenArms / needArms).toFixed(2)));

  f.silver -= price;
  c.reserve -= 4000;
  f.reserve = ownCities(s, fid).reduce((a, k) => a + s.cities[k].reserve, 0);
  const id = 'U_' + fid.slice(2) + '_' + (Math.max(0, ...K(s.units).map(k => +k.split('_').pop() || 0)) + 1);
  const nm = (name || '').trim() || (siteMeta(cid).name || '') + '新编旅';
  const hasLocalAcademy = siteMeta(cid).tags?.includes('军校');
  const baseXp = (hasProject(s, fid, 'P_ACADEMY') ? 46 : 32) + (hasLocalAcademy ? 6 : 0);
  s.units[id] = {
    id, name: nm, faction_id: fid, location: cid, homeCity: cid, tier: 2,
    soldiers: 4000, capacity: UNIT_TIERS[2].cap, xp: baseXp,
    commander: cmd.id, deputy: null, doctrineGear: null, attachments: [],
    eqRatio, heavyLvl: 0, muster_turn: s.t, attachment_turn: -1, short: false, campaign_seasons: 0,
  };
  cmd.role = nm + '主官';
  shiftWingMood(s, fid, { mil: 2 });
  return eqRatio < 0.99 ? `WARN:已成军【${nm}】，因常规军械库存不足仅配发 ${givenArms}/${needArms} 套（齐装 ${Math.round(eqRatio*100)}%）` : '';
}

function refillUnit(s, fid, uid, delta) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无此部';
  const c = s.cities[u.location];
  if (!c || c.owner !== fid) return '须在本方城池补缩编';
  if (s.sieges?.[u.location]) return '受围城池无法补缩编';
  const d = Math.round(delta);
  if (d === 0) return '';
  if (d > 0) {
    const add = Math.min(d, u.capacity - u.soldiers, c.reserve);
    if (add <= 0) return '已满编或当地兵役不足';
    const cost = Math.round(add * 0.16 * inflMult(s, fid));
    if (f.silver < cost) return `银元不足（补兵需 ${cost} 银元）`;
    // 实耗常规军械：每 100 兵 = 1 套
    const needArms = Math.ceil(add / 100);
    const givenArms = Math.min(f.arms || 0, needArms);
    f.arms = (f.arms || 0) - givenArms;
    const oldEquip = u.soldiers * (u.eqRatio ?? 1);
    const newEquip = oldEquip + (givenArms * 100);
    const totalSol = u.soldiers + add;
    u.eqRatio = Math.max(0.40, Math.min(1.0, Number((newEquip / Math.max(1, totalSol)).toFixed(2))));

    c.reserve -= add;
    f.silver -= cost;
    const isLocal = homeStatus(s, u) === 'local';
    u.xp = Math.max(10, Math.round(u.xp * (u.soldiers + add * (isLocal ? 0.55 : 0.30)) / totalSol));
    u.soldiers = totalSol;
    f.reserve = ownCities(s, fid).reduce((a, k) => a + s.cities[k].reserve, 0);
    return givenArms < needArms ? `WARN:已补兵 ${add} 人，因库存缺械齐装度降至 ${Math.round(u.eqRatio*100)}%` : '';
  }
  const cut = Math.min(-d, u.soldiers - 1200);
  if (cut <= 0) return '每部至少保留 1,200 骨干';
  u.soldiers -= cut;
  const refundArms = Math.floor(cut / 140);
  f.arms = (f.arms || 0) + refundArms;
  c.reserve = Math.min(c.reserve_cap, c.reserve + Math.round(cut * 0.85));
  f.reserve = ownCities(s, fid).reduce((a, k) => a + s.cities[k].reserve, 0);
  return '';
}

function resupplyUnit(s, fid, uid) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无此部';
  const cur = u.eqRatio ?? 1;
  if (cur >= 0.99) return '该部常规军械已满装';
  const need = Math.max(1, Math.ceil((1 - cur) * u.soldiers / 100));
  const give = Math.min(f.arms || 0, need);
  if (give <= 0) return '常规军械库存已空，请扩建实业或急购军械';
  f.arms = (f.arms || 0) - give;
  u.eqRatio = Math.min(1.0, Number((cur + (give * 100) / Math.max(1, u.soldiers)).toFixed(2)));
  return '';
}

function equipHeavy(s, fid, uid, targetLvl = 1, docGear = null) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无此部';
  if (s.sieges?.[u.location]) return '受围部队无法换装';
  const info = HEAVY_LEVELS[targetLvl];
  if (!info || targetLvl < 1) return '无效重装级别';
  if ((u.heavyLvl || 0) >= targetLvl && !docGear) return '已达该重装级别';
  if (targetLvl === 2 && !f.gearUnlocked?.length && !hasProject(s, fid, 'P_GERMAN') && !hasProject(s, fid, 'P_ALLIED')) {
    return '须先完成【德国顾问团/美苏军援】工程或向列强解锁外械制式';
  }
  const needH = (u.heavyLvl || 0) === 1 && targetLvl === 2 ? Math.max(8, info.heavy - 10) : info.heavy;
  const cost = Math.round(info.cost * inflMult(s, fid));
  if ((f.heavy || 0) < needH) return `重炮/外械库存不足（需 ${needH} 套，当前 ${f.heavy || 0}）`;
  if (f.silver < cost) return `银元不足（整备费需 ${cost} 银元）`;
  f.heavy -= needH;
  f.silver -= cost;
  u.heavyLvl = Math.max(u.heavyLvl || 0, targetLvl);
  if (targetLvl >= 1 && !u.attachments?.includes('山野炮兵营')) {
    u.attachments = [...(u.attachments || []), '山野炮兵营'].slice(0, 3);
  }
  if (targetLvl === 2) {
    u.doctrineGear = docGear || f.gearUnlocked?.[0] || '德械';
  }
  shiftWingMood(s, fid, { mil: 2 });
  return '';
}

function upgradeUnit(s, fid, uid) {
  const f = s.factions[fid];
  const u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无本方部队';
  const cur = u.tier || 2;
  if (cur >= 4) return '已达最高建制【教导师】';
  const next = cur + 1;
  if (next === 4 && !hasProject(s, fid, 'P_ACADEMY')) {
    return '晋升【教导师】须先完成【陆大与黄埔教导班】工程';
  }
  const curInfo = UNIT_TIERS[cur];
  const nextInfo = UNIT_TIERS[next];
  if (u.xp < curInfo.reqXp) return `熟练度不足（需 ≥${curInfo.reqXp}，当前 ${u.xp}）`;
  const needH = curInfo.upHeavy || 0;
  if (needH > 0 && (f.heavy || 0) < needH) {
    return `重炮/外械库存不足（晋升${nextInfo.name}需 ${needH} 套重炮/外械）`;
  }
  const cost = Math.round(curInfo.upCost * inflMult(s, fid));
  if (f.silver < cost) return `银元不足（晋升${nextInfo.name}需 ${cost} 银元）`;
  f.silver -= cost;
  f.heavy = Math.max(0, (f.heavy || 0) - needH);
  u.tier = next;
  u.capacity = nextInfo.cap;
  if (next >= 3 && (u.heavyLvl || 0) < 1) u.heavyLvl = 1;
  if (!u.name.endsWith(nextInfo.name)) {
    u.name = u.name.replace(/(保安团|整理旅|独立旅|守备旅|调整师|教导师|团|旅|师)$/, '') + nextInfo.name;
  }
  shiftWingMood(s, fid, { mil: 3 });
  return '';
}

function commissionOfficer() {
  return '已取消随机将领拔擢，历史军事人才充裕，请任用在籍名将或在野延揽';
}

// --- v2.1 随机性风险与全岗位适配引擎 ---
function gradeFromScore(sc) {
  if (sc >= 85) return { grade: 'S', gradeLabel: 'S绝配', cls: 'ok' };
  if (sc >= 70) return { grade: 'A', gradeLabel: 'A胜任', cls: 'info' };
  if (sc >= 50) return { grade: 'B', gradeLabel: 'B可用', cls: '' };
  return { grade: 'C', gradeLabel: 'C勉强', cls: 'warn' };
}

function personVolatility(s, fid, p) {
  if (!p) return { level: 'safe', label: '稳健可靠', passiveProb: 0, defectProb: 0, subvertProb: 0, tip: '' };
  const f = s.factions[fid];
  const em = ETHOS_META[p.ethos] || ETHOS_META['实利军阀'];
  if (f?.isForeign) {
    return { level: 'safe', label: '军令严明', passiveProb: 0, defectProb: 0, subvertProb: 0, tip: '外邦驻军不受派系倒戈影响。' };
  }
  const wid = f ? wingOfPerson(f, p) : null;
  const w = wid ? wingById(f, wid) : null;
  const wMood = w ? (w.mood ?? 55) : 60;
  const loy = p.loyalty ?? 60;

  let passiveProb = 0;
  let defectProb = 0;
  if (loy < em.defectLine || wMood < 20) {
    defectProb = clamp(Math.round(52 * em.defectMult), 15, 80);
    passiveProb = clamp(Math.round(70 * em.defectMult), 25, 90);
  } else if (loy < em.passiveLine || wMood < 32) {
    passiveProb = clamp(Math.round(42 * em.defectMult), 15, 75);
  }
  const rawSub = (0.32 + Math.max(0, 58 - loy) * 0.02 + em.subvertMod);
  const subvertProb = loy > 58 ? 0 : clamp(Math.round(rawSub * 100), 8, 92);

  if (defectProb > 0) {
    return {
      level: 'danger', label: '倒戈高危', passiveProb, defectProb, subvertProb,
      tip: `拥戴(${loy})或派系(${w?.name||'本派'}${wMood})濒危，带兵出战恐临阵倒戈(${defectProb}%)！建议先笼络或撤职清洗。`,
    };
  }
  if (passiveProb > 0 || subvertProb >= 35) {
    return {
      level: 'watch', label: '观望波动', passiveProb, defectProb: 0, subvertProb,
      tip: `受【${p.ethos}】特性与当前拥戴影响，出战观望或被策反存在随机风险，建议补饷笼络稳盘。`,
    };
  }
  return {
    level: 'safe', label: '稳健可靠', passiveProb: 0, defectProb: 0, subvertProb,
    tip: `风骨【${p.ethos}】且拥戴稳固，可放心委以主力师旅长或中枢要职。`,
  };
}

function scoreForRole(s, fid, p, type, key) {
  if (!p) return { score: 0, grade: 'C', gradeLabel: 'C勉强', cls: 'warn', effectText: '', riskWarn: '' };
  const sl = p.slots || {};
  const val = k => Number(sl[k]) || 0;
  const vol = p.faction_id ? personVolatility(s, p.faction_id, p) : { level: 'safe', label: '待招揽' };
  const riskWarn = vol.level === 'danger' ? '倒戈高危·慎掌重兵' : (vol.level === 'watch' && type === 'commander' ? '观望波动' : '');

  if (type === 'commander') {
    if (val('将略') < 1) {
      return { score: 0, grade: 'C', gradeLabel: '不可任', cls: 'warn', effectText: '缺【将略】槽位，无法任主官', riskWarn: '' };
    }
    const tac = Math.max(val('攻坚'), val('固守'), val('机动'));
    const tacName = val('攻坚') >= val('固守') && val('攻坚') >= val('机动') ? '攻坚' : (val('固守') >= val('机动') ? '固守' : '机动');
    let sc = Math.min(100, Math.round(val('将略') * 13 + val('统帅') * 5 + tac * 5 + val('整编') * 3));
    if (vol.level === 'danger') sc = Math.max(18, sc - 18);
    const pwrPct = Math.round((val('将略') * 3.6 + val('统帅') * 1.5));
    const g = gradeFromScore(sc);
    return {
      score: sc, ...g,
      effectText: `基础战力 +${pwrPct}%${tac > 0 ? ` · ${tacName}${tac}特长` : ''}`,
      riskWarn,
    };
  }

  if (type === 'office') {
    const sk = CAB_SKILL[key];
    let pt = 0;
    let eff = '';
    if (sk) {
      pt = val(sk);
      if (key === '财政总长') eff = `全境实收 +${Math.round(pt * 3)}%`;
      else if (key === '实业总长') eff = `实收 +${Math.round(pt * 2)}% · 军工 +${Math.floor(pt / 2)}`;
      else if (key === '内政总长') eff = pt >= 4 ? `全境自治 -1%/季` : `辅助压低自治（达4生效）`;
      else if (key === '外交总长') eff = `交好+${pt} · 停战/附庸成率+${pt * 3}%`;
      else if (key === '宣传总长') eff = `延揽竞争+${pt * 4}${pt >= 4 ? ' · 稳民气' : ''}`;
      else if (key === '参谋总长') eff = `全军协同战力 +${(Math.min(6, pt) * 1.5).toFixed(1)}%`;
    } else if (key === '军需副长') {
      pt = Math.max(val('财政'), val('实业'), val('整编'));
      eff = `折半叠加财/实/整（当前+${(pt * 0.5).toFixed(1)}）`;
    } else if (key === '参谋次长') {
      pt = Math.max(val('参谋'), val('外交'), val('整编'));
      eff = `折半叠加参/外/整（当前+${(pt * 0.5).toFixed(1)}）`;
    }
    const sc = pt >= 5 ? 96 : pt === 4 ? 82 : pt === 3 ? 64 : pt === 2 ? 46 : pt === 1 ? 30 : 12;
    const g = gradeFromScore(sc);
    return { score: sc, ...g, effectText: eff || `${sk || key}能力 ${pt}`, riskWarn: '' };
  }

  if (type === 'governor') {
    const meta = siteMeta(key);
    const tags = meta.tags || [];
    const bonusSet = new Set(tags.flatMap(t => TAG_BONUS[t] || []));
    const matched = ['内政','财政','实业','宣传','整编'].filter(k => bonusSet.has(k) && val(k) >= 2);
    const raw = ['内政','财政','实业','宣传','整编'].reduce((acc, k) => acc + val(k) * (bonusSet.has(k) ? 2 : 1), 0) / 3;
    const sc = Math.min(98, Math.round(raw * 11));
    const taxAdd = Math.round(raw * 5.5);
    const g = gradeFromScore(sc);
    return {
      score: sc, ...g,
      effectText: `该城实收 +${taxAdd}%${matched.length ? `（契合：${matched.join('/')}）` : ''}`,
      riskWarn: vol.level === 'danger' ? '低忠风险' : '',
    };
  }
  return { score: 0, grade: 'C', gradeLabel: 'C勉强', cls: 'warn', effectText: '', riskWarn: '' };
}

function roleSuitability(s, fid, p) {
  if (!p) return { top: [], best: null, all: [] };
  const rows = [];
  if ((p.slots?.将略 || 0) >= 1) {
    const r = scoreForRole(s, fid, p, 'commander', '');
    rows.push({ type: 'commander', key: '', label: '师旅主官', ...r });
  }
  const offices = officesFor(s, fid);
  const offList = offices.length ? offices : CABINET;
  for (const role of offList) {
    const r = scoreForRole(s, fid, p, 'office', role);
    rows.push({ type: 'office', key: role, label: role, ...r });
  }
  const cities = ownCities(s, fid);
  let bestGov = null;
  for (const cid of cities) {
    const r = scoreForRole(s, fid, p, 'governor', cid);
    if (!bestGov || r.score > bestGov.score) {
      bestGov = { type: 'governor', key: cid, label: `${siteMeta(cid).name || cid}督办`, ...r };
    }
  }
  if (bestGov) rows.push(bestGov);
  rows.sort((a, b) => b.score - a.score);
  return { top: rows.slice(0, 3), best: rows[0] || null, all: rows };
}

function rankCandidatesFor(s, fid, type, key, includeAssigned = false) {
  return V(s.people)
    .filter(p => enlisted(p, fid) && (includeAssigned || !post(s, fid, p.id)) && (type !== 'commander' || (p.slots?.将略 || 0) >= 1))
    .map(p => ({ p, fit: scoreForRole(s, fid, p, type, key), vol: personVolatility(s, fid, p), curPost: post(s, fid, p.id) }))
    .sort((a, b) => b.fit.score - a.fit.score || (b.p.loyalty || 0) - (a.p.loyalty || 0));
}

function pacifyPerson(s, fid, pid) {
  return leaderAction(s, fid, pid, 'bribe').startsWith('拨饷') ? '' : leaderAction(s, fid, pid, 'bribe');
}

function reformCity(s, fid, cid, action) {
  const f = s.factions[fid];
  const c = s.cities[cid];
  if (!f || !c || c.owner !== fid) return '非本方城池';
  if (s.sieges?.[cid]) return '受围不可兴办';
  const im = inflMult(s, fid);
  if (action === 'integrate') {
    const cost = Math.round((hasProject(s, fid, 'P_UNIFY') ? 1150 : 1600) * im);
    if (f.silver < cost) return `银元不足（需 ${cost} 银元）`;
    if (c.autonomy <= 5) return '自治已达最低';
    f.silver -= cost;
    c.autonomy = Math.max(5, c.autonomy - (hasProject(s, fid, 'P_UNIFY') ? 22 : 16));
    shiftWingMood(s, fid, { local: -4 });
    return '';
  }
  if (action === 'industry') {
    if (c.industry >= 3) return '已达 III 级满级';
    const base = c.industry === 1 ? 3000 : 5200;
    const disc = hasProject(s, fid, 'P_LIGHTIND') ? 0.85 : 1.0;
    const cost = Math.round(base * disc * (globalThis.DB.systems[f.system]?.ind_cost || 1) * im);
    if (f.silver < cost) return `银元不足（需 ${cost} 银元）`;
    f.silver -= cost;
    c.industry += 1;
    f.arms = (f.arms || 0) + 12;
    shiftWingMood(s, fid, { fin: 4 });
    return '';
  }
  if (action === 'fortify') {
    const maxF = hasProject(s, fid, 'P_FORT') ? 4 : 3;
    if (c.fort_level >= maxF) return `工事已达 ${maxF} 级上限`;
    const cost = Math.round(1400 * im);
    if (f.silver < cost) return `银元不足（需 ${cost} 银元）`;
    f.silver -= cost;
    c.fort_level += 1;
    c.defense_bonus += hasProject(s, fid, 'P_FORT') ? 11 : 8;
    return '';
  }
  return '无效举措';
}

const eligiblePool = s => V(s.people).filter(p => p.alive && !p.faction_id && globalThis.DB.yearOf(s.t) >= p.start_year);

// --- v2.1 透明礼聘与派系归属预告 ---
function hireProfile(s, fid, pid) {
  const f = s.factions[fid];
  const p = s.people[pid];
  const baseFail = reason => ({
    canHire: false, blockReason: reason, cost: 0, probeFee: 0, prob: 0,
    targetWingId: null, targetWingName: '', isNewWing: false, targetWingShare: 0, targetWingMood: null,
    initLoyalty: 50, factors: [],
  });
  if (!f || f.eliminated || f.offmapOnly || f.isForeign) return baseFail('外邦或已退出势力不可延揽');
  if (!p || !p.alive || p.faction_id || globalThis.DB.yearOf(s.t) < p.start_year) return baseFail('此人当前不在可延揽在野名册');

  const spec = wingSpecForClique(fid, p.clique);
  const wSum = wingSummary(s, fid);
  const existing = wSum.find(w => w.id === spec.id);
  const totalSlots = Object.values(p.slots || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  const ownsOrigin = s.cities[p.origin]?.owner === fid;
  const sameProv = !ownsOrigin && ownCities(s, fid).some(c => siteMeta(c).prov && siteMeta(c).prov === siteMeta(p.origin).prov);
  const cost = Math.round((500 + totalSlots * 90) * (ownsOrigin ? 0.80 : 1.0) * inflMult(s, fid));
  const probeFee = Math.round(cost * 0.25);

  let blockReason = '';
  if (p.ethos === '民族气节' && (fid === 'S_WANG' || f.vassalOf === 'F_JP')) blockReason = '民族气节之士拒仕附逆政权';
  else if (p.ethos === '民族气节' && (f.nationalism || 50) < 45) blockReason = '民族气节之士不仕民气低迷(<45)之政权';
  else if (p.clique === '中共' && fid !== 'S_CPC' && !(s.unitedFront?.includes(fid) && (s.relations?.[fid]?.S_CPC || 0) >= 20)) blockReason = '政见殊途，非抗日统战友好期间难以延揽';
  else if (['CC系','元老派'].includes(p.clique) && fid === 'S_CPC' && !s.unitedFront?.includes('S_CPC')) blockReason = '党政路线分歧，非统战期间拒受聘电';

  let prob = 35;
  const factors = [];
  const pushF = (label, delta) => { if (delta) { prob += delta; factors.push({ label, delta }); } };

  pushF('法统声望', Math.round(((f.legitimacy || 50) - 50) * 0.45));
  pushF('民气感召', Math.round(((f.nationalism || 50) - 50) * (p.ethos === '民族气节' ? 0.70 : 0.25)));
  const dProp = Math.round(cabinetScore(s, fid, '宣传') * 3.5);
  if (dProp > 0) pushF('宣传总长', dProp);

  if (ownsOrigin) pushF('籍贯实控', 18);
  else if (sameProv) pushF('同省乡谊', 8);

  if (existing) {
    if (existing.mood >= 65) pushF(`${existing.name}拥护`, 12);
    else if (existing.mood < 40) pushF(`${existing.name}受冷落`, -18);
  }
  if (f.policies?.regime === '宪政筹备' || f.policies?.press === '兴学开言') pushF('开明纳贤', 8);
  if (f.policies?.regime === '军政戒严' && p.kind === '文') pushF('戒严掣肘文士', -10);

  if (p.ethos === '实利军阀') {
    if ((f.silver || 0) >= 10000) pushF('银库丰厚', 10);
    else if ((f.silver || 0) < 3500) pushF('银库拮据', -12);
  } else if (p.ethos === '妥协摇摆') {
    pushF('重聘易致', 8);
  } else if (p.ethos === '民族气节' && f.system === '督军武人制') {
    pushF('不喜武人割据', -8);
  }

  prob = clamp(prob, 12, 95);
  const initLoyalty = p.ethos === '民族气节' ? 74 : p.ethos === '妥协摇摆' ? 48 : 62;
  return {
    canHire: !blockReason,
    blockReason,
    cost,
    probeFee,
    prob: blockReason ? 0 : prob,
    targetWingId: spec.id,
    targetWingName: existing ? existing.name : spec.name,
    isNewWing: !existing,
    targetWingShare: existing ? Math.round(existing.share * 100) : 0,
    targetWingMood: existing ? existing.mood : null,
    initLoyalty,
    factors,
  };
}

// --- 阶段战略目标（让玩家永远知道“当下在玩什么”） ---
function getStageObjective(s, fid) {
  const f = s.factions[fid];
  if (!f) return null;
  const held = ownCities(s, fid);
  const yr = globalThis.DB.yearOf(s.t);
  const idx = f.stageIdx || 0;

  if (fid === 'S_KMT') {
    const stages = [
      {
        stageNo: 1, title: '第一阶段 · 巩固粤境·筹备北伐',
        summary: '整顿广东大本营、充实军械库存与兵工基础，待北伐誓师挥师北上。',
        items: [
          { label: '控制城池 ≥3 座（或东征拓土）', cur: `${held.length}/3`, done: held.length >= 3 },
          { label: '常规军械库存 ≥100 或完成 1 项国家工程', cur: `械${f.arms||0}/工${f.completedProjects?.length||0}`, done: (f.arms||0) >= 100 || (f.completedProjects?.length||0) >= 1 },
          { label: '推进至 1926夏 或向直系/联军正式开战', cur: yr >= 1926 && s.t >= 6 ? '已到' : `${globalThis.DB.shortDate(s.t)}`, done: s.t >= 6 || isAtWar(s, fid, 'S_ZHI') || isAtWar(s, fid, 'S_SUN') },
        ],
        reward: { silver: 3500, arms: 40, heavy: 8, nationalism: 6 },
        rewardNote: '银元+3,500 · 常规军械+40 · 重炮+8 · 民气+6',
      },
      {
        stageNo: 2, title: '第二阶段 · 誓师北伐·会师长江',
        summary: '打倒直系与五省联军，光复武汉、南昌或南京/上海，奠定中央正朔。',
        items: [
          { label: '实控长江核心（武汉/南昌/南京/上海任二）', cur: `${['C31','C32','C27','C28'].filter(c=>s.cities[c]?.owner===fid).length}/2`, done: ['C31','C32','C27','C28'].filter(c=>s.cities[c]?.owner===fid).length >= 2 },
          { label: '控制城池 ≥10 座', cur: `${held.length}/10`, done: held.length >= 10 },
          { label: '完成【扩建汉阳/巩县兵工厂】或【陆大教导班】', cur: `${['P_ARSENAL','P_ACADEMY'].filter(p=>hasProject(s,fid,p)).length}/1`, done: hasProject(s,fid,'P_ARSENAL') || hasProject(s,fid,'P_ACADEMY') },
        ],
        reward: { silver: 5500, heavy: 16, legitimacy: 10, nationalism: 6 },
        rewardNote: '银元+5,500 · 重炮+16 · 法统+10 · 民气+6',
      },
      {
        stageNo: 3, title: '第三阶段 · 削藩建国·黄金十年',
        summary: '妥善平衡党内派系与地方实力派，推进法币、德械与干线铁路建设。',
        items: [
          { label: '控制城池 ≥18 座', cur: `${held.length}/18`, done: held.length >= 18 },
          { label: '完成至少 4 项国家工程', cur: `${f.completedProjects?.length||0}/4`, done: (f.completedProjects?.length||0) >= 4 },
          { label: '无派系处于态度<35 的危机状态', cur: `${wingEffects(s,fid).unrestWings.length} 危机`, done: wingEffects(s,fid).unrestWings.length === 0 },
        ],
        reward: { silver: 7000, heavy: 20, arms: 50, stability: 8 },
        rewardNote: '银元+7,000 · 重炮+20 · 常规军械+50 · 稳定+8',
      },
      {
        stageNo: 4, title: '第四阶段 · 国难当头·全民族抗战',
        summary: '凝聚统一战线、扩编精锐重装，驱逐日寇光复失地，达成统一神州。',
        items: [
          { label: '拥有 ≥2 支配备重炮/外械的主力师', cur: `${V(s.units).filter(u=>u.faction_id===fid&&(u.heavyLvl||0)>=1).length}/2`, done: V(s.units).filter(u=>u.faction_id===fid&&(u.heavyLvl||0)>=1).length >= 2 },
          { label: '控制 ≥35 座城池或光复北平/奉天', cur: `${held.length}/35`, done: held.length >= 35 || (s.cities.C08?.owner===fid && s.cities.C01?.owner===fid) },
          { label: '将全国民气推升至 ≥75', cur: `${f.nationalism}/75`, done: f.nationalism >= 75 },
        ],
        reward: { silver: 9000, heavy: 25, legitimacy: 15, nationalism: 10 },
        rewardNote: '银元+9,000 · 重炮+25 · 法统+15 · 民气+10',
      },
    ];
    const st = stages[Math.min(idx, stages.length - 1)];
    return Object.assign({}, st, { allDone: st.items.every(x => x.done) });
  }

  // 其他本土势力自适应 3 阶段目标
  const stages = [
    {
      stageNo: 1, title: '第一阶段 · 固守地盘·整军兴业',
      summary: '扩充军械储备、稳定内部派系，并着手推进首项国家工程。',
      items: [
        { label: `控制城池 ≥${Math.min(10, Math.max(3, held.length + 1))} 座`, cur: `${held.length}`, done: held.length >= Math.max(3, 4) },
        { label: '完成 1 项国家工程', cur: `${f.completedProjects?.length||0}/1`, done: (f.completedProjects?.length||0) >= 1 },
        { label: '拥有 ≥1 支重炮/外械主力', cur: `${V(s.units).filter(u=>u.faction_id===fid&&(u.heavyLvl||0)>=1).length}/1`, done: V(s.units).filter(u=>u.faction_id===fid&&(u.heavyLvl||0)>=1).length >= 1 },
      ],
      reward: { silver: 3500, arms: 40, heavy: 10, legitimacy: 6 },
      rewardNote: '银元+3,500 · 常规军械+40 · 重炮+10 · 法统+6',
    },
    {
      stageNo: 2, title: '第二阶段 · 逐鹿中原·执掌大局',
      summary: '连横合纵扩大版图，建成稳固兵工与财税中枢。',
      items: [
        { label: '控制城池 ≥14 座', cur: `${held.length}/14`, done: held.length >= 14 },
        { label: '完成 ≥3 项国家工程', cur: `${f.completedProjects?.length||0}/3`, done: (f.completedProjects?.length||0) >= 3 },
      ],
      reward: { silver: 6000, heavy: 18, nationalism: 8 },
      rewardNote: '银元+6,000 · 重炮+18 · 民气+8',
    },
    {
      stageNo: 3, title: '第三阶段 · 问鼎神州·统一建国',
      summary: '控制全国 45 座重镇，成就民国一统之业。',
      items: [
        { label: '控制城池 ≥45 座', cur: `${held.length}/45`, done: held.length >= 45 },
      ],
      reward: { silver: 10000, legitimacy: 20 },
      rewardNote: '大结局胜利',
    },
  ];
  const st = stages[Math.min(idx, stages.length - 1)];
  return Object.assign({}, st, { allDone: st.items.every(x => x.done) });
}

// 兼容旧引用函数签名
function equipUnit(s, fid, uid, slotIdx, item) {
  if (item === '山野炮兵营' || item === '铁甲汽车队') return equipHeavy(s, fid, uid, item === '铁甲汽车队' ? 2 : 1);
  const f = s.factions[fid], u = s.units[uid];
  if (!f || !u || u.faction_id !== fid) return '查无此部';
  const cost = Math.round((TACTICAL_GEARS[item]?.cost || 1200) * inflMult(s, fid));
  if (f.silver < cost) return `银元不足（需 ${cost}）`;
  f.silver -= cost;
  u.attachments = [...new Set([...(u.attachments || []), item])].slice(0, 3);
  return '';
}

function setDoctrineGear(s, fid, uid, doc) {
  return equipHeavy(s, fid, uid, 2, doc);
}

const researchOutput = (s, fid) => armsOutput(s, fid).arms;
const gearCap = () => 99;
const gearCost = (item, s, fid) => Math.round((TACTICAL_GEARS[item]?.cost || 1200) * (s && fid ? inflMult(s, fid) : 1));
const boostTech = () => '已升级为项目制工程，无需消耗抽象 RP';
const setActiveTech = (s, fid, pid) => startProject(s, fid, pid);
const pickNextAutoTech = () => null;

globalThis.Rules = Object.freeze({
  CABINET, CAB_SKILL, SLOT_META, ETHOS_META, FACTION_MAIN_CLIQUES, CLIQUE_CATALOG, TAG_BONUS, ROLES, MAX_UNITS, UNIT_TIERS, TACTICAL_GEARS, DOCTRINE_GEARS, GEAR_ITEMS, HEAVY_LEVELS,
  grade, unitCap, hasProject, hasTech,
  isAtWar, declareWar, makePeace,
  officesFor, post, freePeople, slotScore, cabinetScore,
  personVolatility, scoreForRole, roleSuitability, rankCandidatesFor,
  wingSpecForClique, syncFactionWings, wingOfPerson, wingById, wingSummary, wingEffects, shiftWingMood, cliqueBalance, isMainClique, leaderAction,
  setPost, setPolicy,
  industrialPower, armsOutput, buyArms,
  canStartProject, startProject, finishProject,
  railKey, railLevel, railCost, canBuildRail, buildRail, citySupplyCap,
  setTaxRate, setCurrency, issueBond, repayBond,
  homeStatus, relocateHome, raiseUnit, refillUnit, resupplyUnit, equipHeavy, upgradeUnit,
  commissionOfficer, pacifyPerson, reformCity, eligiblePool, hireProfile,
  getStageObjective,
  // 兼容别名
  equipUnit, setDoctrineGear, researchOutput, gearCap, gearCost, boostTech, setActiveTech, pickNextAutoTech,
});
})();
