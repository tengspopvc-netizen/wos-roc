/* WOS-ROC v4.0 (民国无双完整复刻版) 数据与平衡设定层
   特点：100% 透明的兵种属性、补给占用、兵种相克、地形矩阵、设施参数与政体国策。
   复用最新 56 据点高清矢量舆图、454 历史人物元数据、103 肖像、17 城市横幅与 33 事件配图。 */
(() => {
'use strict';

const APP_VERSION = '4.0';
const SAVE_SCHEMA = 'wos-roc-v4-0';
const MONTHS = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];

const TERRAIN_LABEL = {
  urban: '都市',
  plain: '平原',
  hill: '山地',
  plateau: '高原',
  port: '港口',
};

const TERRAIN_ORDER = ['urban', 'plain', 'hill', 'plateau', 'port'];

// 6大经典兵种（严格对齐规格书 3.6 节：补给占用、属性、地形修正与克制关系）
const UNIT_TYPES = {
  militia: {
    id: 'militia', name: '民兵', short: '民',
    cost: 40, supplyUse: 1, upkeepBase: 3, maxHp: 100,
    atk: 6, def: 6, fire: 4, ini: 6, morale: 2,
    reqBuilding: null, canRecruitAnywhere: true, isRanged: false,
    desc: '廉价易募，山地与都市守备尚可，适合填线。',
    terrain: { urban: 5, plain: -5, hill: 10, plateau: 5, port: 0 },
  },
  infantry: {
    id: 'infantry', name: '步兵', short: '步',
    cost: 90, supplyUse: 2, upkeepBase: 7, maxHp: 100,
    atk: 11, def: 10, fire: 8, ini: 8, morale: 3,
    reqBuilding: 'academy', canRecruitAnywhere: false, isRanged: false,
    desc: '全能主力，攻守兼备；巷战与山地可有效克制装甲。',
    terrain: { urban: 5, plain: 5, hill: 0, plateau: 0, port: 5 },
  },
  cavalry: {
    id: 'cavalry', name: '骑兵', short: '骑',
    cost: 120, supplyUse: 2, upkeepBase: 10, maxHp: 100,
    atk: 14, def: 7, fire: 6, ini: 13, morale: 3,
    reqBuilding: 'cav_school', canRecruitAnywhere: false, isRanged: false,
    desc: '先手高速，平原冲锋极强；奇袭炮兵与民兵有高额克制。',
    terrain: { urban: -20, plain: 25, hill: -10, plateau: 10, port: -15 },
  },
  artillery: {
    id: 'artillery', name: '炮兵', short: '炮',
    cost: 160, supplyUse: 2, upkeepBase: 13, maxHp: 100,
    atk: 5, def: 5, fire: 15, ini: 5, morale: 2,
    reqBuilding: 'arsenal', canRecruitAnywhere: false, isRanged: true,
    desc: '后排核心！【炮击】可轰击敌方全体并压低士气。',
    terrain: { urban: 5, plain: 10, hill: 0, plateau: -5, port: 5 },
  },
  armored: {
    id: 'armored', name: '装甲车', short: '甲',
    cost: 210, supplyUse: 3, upkeepBase: 17, maxHp: 100,
    atk: 14, def: 13, fire: 11, ini: 11, morale: 3,
    reqBuilding: 'armor_school', canRecruitAnywhere: false, isRanged: false,
    desc: '机动突破利器，平原横扫步/民兵；畏惧险峻山地与巷战。',
    terrain: { urban: -15, plain: 22, hill: -20, plateau: -15, port: -10 },
  },
  tank: {
    id: 'tank', name: '坦克', short: '坦',
    cost: 300, supplyUse: 3, upkeepBase: 24, maxHp: 100,
    atk: 19, def: 17, fire: 14, ini: 9, morale: 4,
    reqBuilding: 'armor_school', canRecruitAnywhere: false, isRanged: false,
    desc: '陆战巨槌，平原碾压一切；山地与都市巷战大幅受限。',
    terrain: { urban: -30, plain: 28, hill: -30, plateau: -25, port: -20 },
  },
};

// 兵种相克判定（返回 { pct, label }，预览与结算共用）
function getCounterBonus(atkType, defType, terrain) {
  if (atkType === 'cavalry' && defType === 'artillery') return { pct: 20, label: '骑袭炮兵' };
  if (atkType === 'cavalry' && defType === 'militia') return { pct: 15, label: '骑破民兵' };
  if (atkType === 'infantry' && (defType === 'armored' || defType === 'tank') && (terrain === 'urban' || terrain === 'hill')) {
    return { pct: 15, label: '步兵巷/山反甲' };
  }
  if (atkType === 'armored' && (defType === 'infantry' || defType === 'militia') && terrain === 'plain') {
    return { pct: 15, label: '装甲平原突破' };
  }
  if (atkType === 'tank' && (defType === 'infantry' || defType === 'cavalry' || defType === 'militia') && terrain === 'plain') {
    return { pct: 20, label: '坦克平原碾压' };
  }
  return { pct: 0, label: '' };
}

const COUNTER_SUMMARY = [
  { atk: '骑兵', target: '炮兵', cond: '任意地形', bonus: '+20%', note: '高速穿插直捣炮阵' },
  { atk: '骑兵', target: '民兵', cond: '任意地形', bonus: '+15%', note: '冲锋瓦解松散阵线' },
  { atk: '步兵', target: '装甲车/坦克', cond: '都市 / 山地', bonus: '+15%', note: '伏击爆破限制重甲' },
  { atk: '装甲车', target: '步兵/民兵', cond: '平原', bonus: '+15%', note: '机枪铁甲突破阵地' },
  { atk: '坦克', target: '步/骑/民', cond: '平原', bonus: '+20%', note: '重甲火力全面碾压' },
  { atk: '炮兵', target: '敌全军', cond: '【炮击】指令', bonus: '全屏AoE', note: '无视前排掩护并压制士气' },
];

// 12种经典据点设施
const BUILDINGS = {
  academy:      { id: 'academy',      name: '军校',     cost: 120, desc: '可招【步兵】；全境步兵攻防+3%，每回合步/民兵+4兵力' },
  cav_school:   { id: 'cav_school',   name: '骑兵学校', cost: 130, reqTag: '产马', desc: '仅限【产马】城；可招【骑兵】；全境骑兵攻防+5%，每回合骑兵+6' },
  arsenal:      { id: 'arsenal',      name: '兵工厂',   cost: 180, desc: '可招【炮兵】；全境炮兵火力+5%，每回合炮兵+4兵力' },
  armor_school: { id: 'armor_school', name: '装甲学校', cost: 240, reqUrban: true, desc: '仅限都市/枢纽；可招【装甲车/坦克】；全境机械攻防+5%' },
  factory:      { id: 'factory',      name: '工厂',     cost: 110, desc: '本城毛收入+18，补给上限+3，工业力+1' },
  police:       { id: 'police',       name: '警局',     cost: 80,  desc: '每回合治安+6%，整顿治安额外+6%' },
  court:        { id: 'court',        name: '法院',     cost: 110, desc: '本城治安上限升至120%，全境腐败-2%' },
  university:   { id: 'university',   name: '大学',     cost: 140, desc: '全境改革力+3，全境腐败-1%' },
  gov_office:   { id: 'gov_office',   name: '政府机构', cost: 120, desc: '本城政治力+1（提升AP上限），全境改革力+1（首个）' },
  road:         { id: 'road',         name: '公路',     cost: 90,  desc: '本城投资效果+1，每回合治安+2%，补给上限+2' },
  fort:         { id: 'fort',         name: '防御工事', cost: 100, desc: '守城战败时自动摧毁工事，抵挡一次丢城！' },
  radio:        { id: 'radio',        name: '电台',     cost: 100, desc: '全境每回合治安+1%，民兵每回合额外+3兵力' },
};

// 政体国策（4大栏位，16个国策）
const POLICIES = {
  power: {
    label: '权力架构',
    options: {
      warlord: { id: 'warlord', name: '军阀割据', cost: 2, minAp: 4, slots: 3, corruptMod: 4, reformMod: -1, desc: 'AP保底 4，腐败+4%，改革力-1' },
      party:   { id: 'party',   name: '训政党国', cost: 4, minAp: 2, slots: 3, polBonus: 2, corruptMod: 1, reformMod: 1, desc: '政治力+2，腐败+1%，改革力+1' },
      demo:    { id: 'demo',    name: '宪政民主', cost: 6, minAp: 2, slots: 4, corruptMod: -4, reformMod: 2, desc: '据点可建 4 格，腐败-4%，改革力+2' },
      soviet:  { id: 'soviet',  name: '工农民主', cost: 5, minAp: 2, slots: 3, supplyMult: 1.25, corruptMod: -2, reformMod: 1, desc: '补给上限+25%，腐败-2%，改革力+1' },
    },
  },
  economy: {
    label: '经济政策',
    options: {
      trad:   { id: 'trad',   name: '传统经济', cost: 2, taxMult: 1.00, investBonus: 0, desc: '税率 100%，平稳无副作用' },
      market: { id: 'market', name: '自由市场', cost: 4, taxMult: 1.18, investBonus: 1, desc: '税率 +18%，投资商业额外+1' },
      plan:   { id: 'plan',   name: '统制工业', cost: 5, taxMult: 1.08, indBonus: 1, costMult: 0.85, desc: '税率+8%，建设费用-15%' },
      opium:  { id: 'opium',  name: '地下筹饷', cost: 2, taxMult: 1.32, secDelta: -3, corruptMod: 5, desc: '税率+32%，治安每回合-3%、腐败+5%' },
    },
  },
  ideology: {
    label: '意识形态',
    options: {
      old:    { id: 'old',    name: '传统礼教', cost: 2, atkMod: 0, defMod: 0.04, secDelta: 1, desc: '防守+4%，全境治安每回合+1%' },
      nat:    { id: 'nat',    name: '国族主义', cost: 4, atkMod: 0.05, defMod: 0.08, desc: '进攻+5%，防守+8%' },
      soc:    { id: 'soc',    name: '社会主义', cost: 4, atkMod: 0.08, supplyMult: 1.12, desc: '进攻+8%，补给上限+12%' },
      empire: { id: 'empire', name: '海洋强权', cost: 5, atkMod: 0.08, portBonus: 0.15, desc: '进攻+8%，港口作战额外+15%' },
    },
  },
  military: {
    label: '军事政策',
    options: {
      defense:  { id: 'defense',  name: '防御建军', cost: 2, defMod: 0.10, defRecover: true, desc: '防守+10%，守败保留更多兵力' },
      human:    { id: 'human',    name: '人海战术', cost: 3, recruitMult: 0.72, atkMod: 0.03, desc: '征募/换装-28%，进攻+3%' },
      firepow:  { id: 'firepow',  name: '火力压制', cost: 5, fireMod: 0.18, moraleHit: 0.18, desc: '全军火力+18%，射击/炮击更易震溃士气' },
      mobility: { id: 'mobility', name: '机动战术', cost: 4, iniAdd: 2, atkMod: 0.07, desc: '全军机动+2，进攻+7%' },
    },
  },
};

const SKILL_DEFS = {
  inf_pro:   { name: '步兵专家', desc: '统率步兵时攻防+12%' },
  cav_pro:   { name: '骑兵专家', desc: '统率骑兵时攻防+14%' },
  art_pro:   { name: '炮兵专家', desc: '统率炮兵时火力+16%' },
  arm_pro:   { name: '装甲专家', desc: '统率装甲/坦克时攻防+14%' },
  siege:     { name: '攻坚专家', desc: '进攻都市地形时攻防+12%' },
  guard:     { name: '守城专家', desc: '防守作战时攻防+14%' },
  speed:     { name: '机动奇兵', desc: '机动+2，更容易抢占先手' },
  trainer:   { name: '练兵名将', desc: '每回合额外回复3点兵力' },
  diplo:     { name: '外交家',   desc: '议和/结盟成功率+15%，修好效果提升' },
  admin:     { name: '民政能臣', desc: '全境总收入+6%，腐败-1%' },
  wushuang:  { name: '民国无双', desc: '全属性+10%，士气上限+1' },
};

function terrainOfSite(meta) {
  const tags = meta?.tags || [];
  if (tags.includes('高原')) return 'plateau';
  if (tags.includes('关隘') || tags.includes('山岳') || tags.includes('要塞')) return 'hill';
  if (meta?.is_foreign_base || tags.includes('军港') || tags.includes('海关')) return 'port';
  if (meta?.is_hub || tags.includes('商埠') || tags.includes('法统都城') || tags.includes('法统旧都')) return 'urban';
  return 'plain';
}

function skillsFromSlots(p) {
  const sl = p.slots || {};
  const out = [];
  const total = Object.values(sl).reduce((a, b) => a + (Number(b) || 0), 0);
  if (['蒋中正','吴佩孚','张作霖','毛泽东','朱德','李宗仁','白崇禧','孙传芳','彭德怀','林彪','薛岳','冯玉祥','板垣征四郎','岗村宁次'].includes(p.name) || total >= 16) {
    out.push('wushuang');
  }
  if ((sl.将略 || 0) >= 4) out.push('inf_pro');
  if ((sl.机动 || 0) >= 4) out.push(out.length < 2 ? 'cav_pro' : 'speed');
  if ((sl.攻坚 || 0) >= 4) out.push('siege');
  if ((sl.固守 || 0) >= 4) out.push('guard');
  if ((sl.整编 || 0) >= 4) out.push('trainer');
  if ((sl.外交 || 0) >= 4) out.push('diplo');
  if ((sl.财政 || 0) >= 4 || (sl.内政 || 0) >= 4) out.push('admin');
  if ((sl.参谋 || 0) >= 4 && !out.includes('art_pro')) out.push('art_pro');
  if (['杜聿明','邱清泉','孙立人','石原莞尔','塞克特'].includes(p.name)) out.push('arm_pro');
  return [...new Set(out)].slice(0, 2);
}

function initUnitTypeFor(p, fid, idx) {
  if (fid === 'S_MA' && idx % 2 === 0) return 'cavalry';
  if (fid === 'F_JP' && idx === 2) return 'artillery';
  if (fid === 'F_DE' && idx === 1) return 'armored';
  if (p.kind === '文') {
    if ((p.slots?.参谋 || 0) >= 3 || (p.slots?.实业 || 0) >= 4) return 'artillery';
    return 'militia';
  }
  if ((p.slots?.机动 || 0) >= 4 && idx > 0) return 'cavalry';
  if ((p.slots?.参谋 || 0) >= 4 && idx >= 2) return 'artillery';
  if ((p.slots?.攻坚 || 0) >= 4 && idx >= 3) return 'artillery';
  return 'infantry';
}

function defaultPolicyFor(fid) {
  if (fid === 'S_KMT') return { power: 'party', economy: 'trad', ideology: 'nat', military: 'mobility' };
  if (fid === 'S_CPC') return { power: 'soviet', economy: 'plan', ideology: 'soc', military: 'human' };
  if (fid === 'F_JP' || fid === 'F_UK') return { power: 'demo', economy: 'market', ideology: 'empire', military: 'firepow' };
  if (fid === 'F_DE') return { power: 'party', economy: 'plan', ideology: 'nat', military: 'firepow' };
  if (fid === 'F_SU') return { power: 'soviet', economy: 'plan', ideology: 'soc', military: 'firepow' };
  if (fid === 'S_JIN' || fid === 'S_SUN' || fid === 'S_GUX') return { power: 'warlord', economy: 'market', ideology: 'nat', military: 'defense' };
  return { power: 'warlord', economy: 'trad', ideology: 'old', military: 'defense' };
}

const COMMANDER_MAP = {
  S_KMT: '蒋中正', S_FENG: '张作霖', S_ZHI: '吴佩孚', S_SUN: '孙传芳',
  S_LU: '张宗昌', S_GMJ: '冯玉祥', S_JIN: '阎锡山', S_GUX: '李宗仁',
  S_CHUAN: '刘湘', S_DIAN: '龙云', S_MA: '马步芳', S_XJ: '杨增新', S_CPC: '毛泽东',
};

function buildScenario1925(playerFid = 'S_KMT', seed = 19250101) {
  const base = globalThis.DB.buildStart(0, playerFid, seed);
  const cities = {};
  for (const [cid, c] of Object.entries(base.cities)) {
    const meta = globalThis.DB.sites[cid];
    const terrain = terrainOfSite(meta);
    const buildings = [];
    if (meta.is_hub || cid === base.factions[c.owner]?.capital) buildings.push('academy');
    if (meta.tags?.includes('兵工厂')) buildings.push('arsenal');
    else if (meta.tags?.includes('商埠') || meta.tags?.includes('海关')) buildings.push('factory');
    if (meta.tags?.includes('产马')) buildings.push('cav_school');
    if (cid === base.factions[c.owner]?.capital) buildings.push('gov_office');
    if (c.owner === 'F_JP' || c.owner === 'F_DE') {
      if (!buildings.includes('arsenal')) buildings.push('arsenal');
      if (meta.is_foreign_base && !buildings.includes('armor_school')) buildings.push('armor_school');
    }
    if (meta.is_foreign_base && !buildings.includes('fort')) buildings.push('fort');

    const trade = Math.min(10, Math.max(2, (meta.base_ind || 1) * 2 + (meta.is_hub ? 3 : 0) + (meta.tags?.includes('商埠') ? 2 : 0)));
    const supplyMax = Math.min(14, Math.max(5, (meta.is_hub ? 8 : 5) + (meta.tags?.includes('粮仓') ? 2 : 0)));
    const pol = (meta.is_hub ? 2 : 1) + (meta.tags?.includes('法统都城') || meta.tags?.includes('法统旧都') ? 2 : 0) + (meta.tags?.includes('学界') ? 1 : 0);

    cities[cid] = {
      id: cid,
      name: meta.name,
      prov: meta.prov,
      owner: c.owner,
      terrain,
      tags: (meta.tags || []).slice(),
      isHub: !!meta.is_hub,
      isForeignBase: !!meta.is_foreign_base,
      trade,
      security: meta.is_hub ? 80 : 72,
      supply: supplyMax,
      supplyMax,
      pol,
      ind: meta.base_ind || 1,
      buildings: [...new Set(buildings)].slice(0, 3),
    };
  }

  const factions = {};
  const activeFids = [];
  for (const [fid, fm] of Object.entries(base.factions)) {
    const held = Object.keys(cities).filter(cid => cities[cid].owner === fid);
    const alive = held.length > 0 && !fm.offmapOnly;
    if (!alive) continue;
    activeFids.push(fid);
    const capital = held.includes(fm.capital) ? fm.capital : (held.find(c => cities[c].isHub) || held[0]);
    const isForeign = !!fm.isForeign;
    factions[fid] = {
      id: fid,
      name: fm.name,
      short: fm.short,
      color: fm.color,
      isForeign,
      eliminated: false,
      capital,
      commanderId: null,
      funds: isForeign ? 650 : fid === 'S_KMT' ? 450 : Math.min(620, 280 + held.length * 40),
      ap: 3,
      maxAp: 3,
      corruption: isForeign ? 6 : 8,
      policies: defaultPolicyFor(fid),
      reform: null,
      generals: [],
      pool: [],
      relations: {},
      wars: {},
      allies: {},
      gearTier: null,       // 历史事件可解锁：'德械' | '苏械' | '美械'（全军火力/攻防额外加成）
      gearBonusPct: 0,      // 可叠加上限 18%
      corruptEventMod: 0,   // 事件（如法币改革）带来的永久腐败修正
    };
  }

  // 外交初始关系
  for (const a of activeFids) {
    for (const b of activeFids) {
      if (a === b) continue;
      let rel = 0;
      if ((a === 'S_KMT' && b === 'S_GUX') || (a === 'S_GUX' && b === 'S_KMT')) rel = 35;
      if ((a === 'S_KMT' && b === 'F_SU') || (a === 'F_SU' && b === 'S_KMT')) rel = 30;
      if ((a === 'S_FENG' && b === 'S_ZHI') || (a === 'S_ZHI' && b === 'S_FENG')) rel = -50;
      if ((a === 'S_KMT' && (b === 'S_ZHI' || b === 'S_SUN')) || ((a === 'S_ZHI' || a === 'S_SUN') && b === 'S_KMT')) rel = -30;
      if ((a === 'F_JP' && !factions[b].isForeign) || (b === 'F_JP' && !factions[a].isForeign)) rel = -25;
      factions[a].relations[b] = rel;
    }
  }
  const setWar = (a, b) => {
    if (factions[a] && factions[b]) {
      factions[a].wars[b] = true;
      factions[b].wars[a] = true;
    }
  };
  setWar('S_KMT', 'S_ZHI');
  setWar('S_FENG', 'S_ZHI');

  // 人物与部队：优先带真实肖像的历史将领
  const generals = {};
  const freePool = [];
  const allPeople = Object.values(globalThis.DB.peopleMeta)
    .filter(p => p.start_year <= 1926 && p.end_year >= 1925);

  const byFac = {};
  for (const fid of activeFids) byFac[fid] = [];
  for (const p of allPeople) {
    if (p.init_fac && byFac[p.init_fac]) byFac[p.init_fac].push(p);
    else freePool.push(p);
  }

  const scoreForStart = (p, fid) => {
    const isCmd = COMMANDER_MAP[fid] === p.name;
    const hasImg = globalThis.DB.imgP.has(p.id) ? 120 : 0;
    const isMil = p.kind === '武' ? 45 : 0;
    const sum = Object.values(p.slots || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    return (isCmd ? 1000 : 0) + hasImg + isMil + sum;
  };

  const makeGeneralObj = (p, fid, unitType, lv = 1, hp = 100) => {
    const ut = UNIT_TYPES[unitType] || UNIT_TYPES.infantry;
    const isCommander = !!fid && COMMANDER_MAP[fid] === p.name;
    return {
      id: p.id,
      name: p.name,
      kind: p.kind,
      origin: p.origin,
      factionId: fid,
      isCommander,
      loyalty: isCommander ? 200 : (p.ethos === '民族气节' ? 88 : p.ethos === '实利军阀' ? 74 : 66),
      skills: skillsFromSlots(p),
      unitType,
      lv,
      xp: 0,
      hp,
      maxHp: ut.maxHp,
      atkBonus: Math.min(3, Math.floor(((p.slots?.将略 || 0) + (p.slots?.统帅 || 0)) / 3)),
      defBonus: Math.min(3, Math.floor(((p.slots?.固守 || 0) + (p.slots?.内政 || 0)) / 2)),
      fireBonus: Math.min(3, Math.floor(((p.slots?.攻坚 || 0) + (p.slots?.参谋 || 0)) / 2)),
      iniBonus: Math.min(3, Math.floor((p.slots?.机动 || 0) / 2)),
      assignedCity: null,
      alive: true,
    };
  };

  for (const fid of activeFids) {
    const fac = factions[fid];
    const held = Object.keys(cities).filter(cid => cities[cid].owner === fid);
    const roster = (byFac[fid] || []).slice().sort((a, b) => scoreForStart(b, fid) - scoreForStart(a, fid) || a.id.localeCompare(b.id));
    const activeCount = Math.min(roster.length, fid === 'S_KMT' ? 6 : Math.max(4, Math.min(8, held.length + 2)));
    for (let i = 0; i < roster.length; i++) {
      const p = roster[i];
      if (i < activeCount) {
        const uType = initUnitTypeFor(p, fid, i);
        const lv = i < 2 ? 2 : 1;
        const g = makeGeneralObj(p, fid, uType, lv, 100);
        g.assignedCity = held[i % held.length];
        generals[g.id] = g;
        fac.generals.push(g.id);
        if (g.isCommander && !fac.commanderId) fac.commanderId = g.id;
      } else {
        const g = makeGeneralObj(p, null, p.kind === '武' ? 'infantry' : 'militia', 1, 100);
        generals[g.id] = g;
        fac.pool.push(g.id);
      }
    }
    if (!fac.commanderId && fac.generals.length) {
      fac.commanderId = fac.generals[0];
      generals[fac.commanderId].isCommander = true;
      generals[fac.commanderId].loyalty = 200;
    }
    // 保证国府开局有步/骑/炮混编于广州，可立即体验完整六格三翼战斗
    if (fid === 'S_KMT' && fac.generals.length >= 6) {
      const gList = fac.generals.map(id => generals[id]);
      gList[0].unitType = 'infantry';  gList[0].lv = 2; gList[0].assignedCity = fac.capital;
      gList[1].unitType = 'infantry';  gList[1].lv = 2; gList[1].assignedCity = fac.capital;
      gList[2].unitType = 'cavalry';   gList[2].lv = 1; gList[2].assignedCity = fac.capital;
      gList[3].unitType = 'artillery'; gList[3].lv = 1; gList[3].assignedCity = fac.capital;
      gList[4].unitType = 'infantry';  gList[4].lv = 1; gList[4].assignedCity = fac.capital;
      gList[5].unitType = 'artillery'; gList[5].lv = 1; gList[5].assignedCity = fac.capital;
    }
  }

  freePool.sort((a, b) => (globalThis.DB.imgP.has(b.id) ? 1 : 0) - (globalThis.DB.imgP.has(a.id) ? 1 : 0) || a.id.localeCompare(b.id));
  const globalPool = freePool.slice(0, 40).map(p => {
    const g = makeGeneralObj(p, null, p.kind === '武' ? 'infantry' : 'militia', 1, 100);
    generals[g.id] = g;
    return g.id;
  });

  if (!factions[playerFid]) playerFid = 'S_KMT';

  return {
    schema: SAVE_SCHEMA,
    version: APP_VERSION,
    turn: 0, // 0 = 1925年1月
    seed,
    _rng: seed >>> 0,
    playerFid,
    cities,
    factions,
    generals,
    globalPool,
    firedEvents: {},    // { [eventId]: true }
    eventHistory: [],   // [{ id, turn, title, choiceLabel, effText, img }]
    pendingEvent: null, // 当月待弹出的历史事件 ID
    previewMode: true,  // 默认开启「先预览再确认出手」
    logs: ['民国十四年一月（1925）：点击任意带虚线术语可查看释义；点击顶栏数字可查看公式拆解；点击红色呼吸环邻城即可出兵。'],
    winner: null,
  };
}

const yearOfV4 = t => 1925 + Math.floor(t / 12);
const monthOfV4 = t => (t % 12) + 1;
const formatDateV4 = t => `民国${yearOfV4(t) - 1911}年${MONTHS[t % 12]}（${yearOfV4(t)}）`;
const shortDateV4 = t => `${yearOfV4(t)}.${String(monthOfV4(t)).padStart(2, '0')}`;
const turnOfYM = (year, month) => (year - 1925) * 12 + (month - 1);

globalThis.V4Data = Object.freeze({
  APP_VERSION,
  SAVE_SCHEMA,
  TERRAIN_LABEL,
  TERRAIN_ORDER,
  UNIT_TYPES,
  COUNTER_SUMMARY,
  getCounterBonus,
  BUILDINGS,
  POLICIES,
  SKILL_DEFS,
  yearOfV4,
  monthOfV4,
  formatDateV4,
  shortDateV4,
  turnOfYM,
  buildScenario1925,
});
})();
