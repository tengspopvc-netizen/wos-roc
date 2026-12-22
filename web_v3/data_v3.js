/* WOS-ROC v3.0 (民国无双式精简高清版) 1925《北伐风云》核心设定与数据适配层
   复用既有高清矢量舆图、56座据点、94张写实肖像与17张城市横幅；
   机制严格回归《民国无双》核心：AP行动点 + 据点设施 + 政体改革 + 六格三翼手动回合战斗。 */
(() => {
'use strict';

const APP_VERSION = '3.0';
const SAVE_SCHEMA = 'wos-roc-v3-0';
const MONTHS = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];

const TERRAIN_LABEL = {
  urban: '都市',
  plain: '平原',
  hill: '山地',
  plateau: '高原',
  port: '港口',
};

// 6大经典兵种（参考《民国无双》兵种手感）
const UNIT_TYPES = {
  militia: {
    id: 'militia', name: '民兵', short: '民',
    cost: 40, supply: 20, maxHp: 100,
    atk: 6, def: 6, fire: 4, ini: 6, morale: 2,
    reqBuilding: null, canRecruitAnywhere: true, isRanged: false,
    desc: '廉价易募，山地与都市守备尚可，适合填线。',
    terrain: { urban: 5, plain: -5, hill: 10, plateau: 5, port: 0 },
  },
  infantry: {
    id: 'infantry', name: '步兵', short: '步',
    cost: 90, supply: 40, maxHp: 100,
    atk: 11, def: 10, fire: 8, ini: 8, morale: 3,
    reqBuilding: 'academy', canRecruitAnywhere: false, isRanged: false,
    desc: '全能主力，攻守兼备，适应各种地形。',
    terrain: { urban: 5, plain: 5, hill: 0, plateau: 0, port: 5 },
  },
  cavalry: {
    id: 'cavalry', name: '骑兵', short: '骑',
    cost: 120, supply: 45, maxHp: 100,
    atk: 14, def: 7, fire: 6, ini: 13, morale: 3,
    reqBuilding: 'cav_school', canRecruitAnywhere: false, isRanged: false,
    desc: '先手高速，平原冲锋极强，都市攻城受限。',
    terrain: { urban: -20, plain: 25, hill: -10, plateau: 10, port: -15 },
  },
  artillery: {
    id: 'artillery', name: '炮兵', short: '炮',
    cost: 160, supply: 55, maxHp: 100,
    atk: 5, def: 5, fire: 15, ini: 5, morale: 2,
    reqBuilding: 'arsenal', canRecruitAnywhere: false, isRanged: true,
    desc: '后排核心！【炮击】可轰击敌方全体并压低士气。',
    terrain: { urban: 5, plain: 10, hill: 0, plateau: -5, port: 5 },
  },
  armored: {
    id: 'armored', name: '装甲车', short: '甲',
    cost: 210, supply: 65, maxHp: 100,
    atk: 14, def: 13, fire: 11, ini: 11, morale: 3,
    reqBuilding: 'armor_school', canRecruitAnywhere: false, isRanged: false,
    desc: '机动突破利器，兼顾防护与火力，畏险峻地形。',
    terrain: { urban: -15, plain: 22, hill: -20, plateau: -15, port: -10 },
  },
  tank: {
    id: 'tank', name: '坦克', short: '坦',
    cost: 300, supply: 80, maxHp: 100,
    atk: 19, def: 17, fire: 14, ini: 9, morale: 4,
    reqBuilding: 'armor_school', canRecruitAnywhere: false, isRanged: false,
    desc: '陆战巨槌，平原横扫一切；山地与巷战受挫。',
    terrain: { urban: -30, plain: 28, hill: -30, plateau: -25, port: -20 },
  },
};

// 12种经典据点设施
const BUILDINGS = {
  academy:      { id: 'academy',      name: '军校',     cost: 120, desc: '可招【步兵】；步兵战力+3%，每回合步/民兵+4' },
  cav_school:   { id: 'cav_school',   name: '骑兵学校', cost: 130, reqTag: '产马', desc: '可招【骑兵】；骑兵战力+5%，每回合骑兵+6' },
  arsenal:      { id: 'arsenal',      name: '兵工厂',   cost: 180, desc: '可招【炮兵】；炮兵战力+5%，每回合炮兵+4' },
  armor_school: { id: 'armor_school', name: '装甲学校', cost: 240, reqUrban: true, desc: '可招【装甲车/坦克】；机械战力+5%' },
  factory:      { id: 'factory',      name: '工厂',     cost: 110, desc: '资金收入+18，补给上限+3，工业力+1' },
  police:       { id: 'police',       name: '警局',     cost: 80,  desc: '每回合治安+6，显著降低动荡风险' },
  court:        { id: 'court',        name: '法院',     cost: 110, desc: '治安上限120%，腐败-2%' },
  university:   { id: 'university',   name: '大学',     cost: 140, desc: '改革力+3，腐败-1%' },
  gov_office:   { id: 'gov_office',   name: '政府机构', cost: 120, desc: '政治力+1（提升行动点AP）' },
  road:         { id: 'road',         name: '公路',     cost: 90,  desc: '投资效果+1，治安恢复+2，补给+2' },
  fort:         { id: 'fort',         name: '防御工事', cost: 100, desc: '守城失败时摧毁工事抵挡一次丢城！' },
  radio:        { id: 'radio',        name: '电台',     cost: 100, desc: '全境治安+1，每回合民兵补充+3' },
};

// 政体国策（4大经典栏位，每回合剩余AP自动推进改革进度）
const POLICIES = {
  power: {
    label: '权力架构',
    options: {
      warlord: { id: 'warlord', name: '军阀割据', cost: 2, minAp: 4, slots: 3, corruptMod: 4, reformMod: -1, desc: '行动点保底 4，腐败+4%，改革略慢' },
      party:   { id: 'party',   name: '训政党国', cost: 4, minAp: 2, slots: 3, polBonus: 2, corruptMod: 1, reformMod: 1, desc: '政治力+2，兼顾动员与改革' },
      demo:    { id: 'demo',    name: '宪政民主', cost: 6, minAp: 2, slots: 4, corruptMod: -4, reformMod: 2, desc: '据点可建 4 格，腐败-4%，改革加速' },
      soviet:  { id: 'soviet',  name: '工农民主', cost: 5, minAp: 2, slots: 3, supplyMult: 1.25, corruptMod: -2, reformMod: 1, desc: '补给上限+25%，腐败-2%' },
    },
  },
  economy: {
    label: '经济政策',
    options: {
      trad:   { id: 'trad',   name: '传统经济', cost: 2, taxMult: 1.00, investBonus: 0, desc: '平稳收税，无额外副作用' },
      market: { id: 'market', name: '自由市场', cost: 4, taxMult: 1.18, investBonus: 1, desc: '贸易收入+18%，投资效果+1' },
      plan:   { id: 'plan',   name: '统制工业', cost: 5, taxMult: 1.08, indBonus: 1, costMult: 0.85, desc: '建设费用-15%，军工补充强化' },
      opium:  { id: 'opium',  name: '地下筹饷', cost: 2, taxMult: 1.32, secDelta: -3, corruptMod: 5, desc: '暴敛收入+32%，治安每回合-3、腐败+5%' },
    },
  },
  ideology: {
    label: '意识形态',
    options: {
      old:    { id: 'old',    name: '传统礼教', cost: 2, atkMod: 0, defMod: 0.04, secDelta: 1, desc: '防守+4%，治安微升' },
      nat:    { id: 'nat',    name: '国族主义', cost: 4, atkMod: 0.05, defMod: 0.08, moraleAdd: 0, desc: '高治安防守+8%，进攻+5%' },
      soc:    { id: 'soc',    name: '社会主义', cost: 4, atkMod: 0.08, supplyMult: 1.12, desc: '攻势+8%，低治安城进攻有奇效' },
      empire: { id: 'empire', name: '海洋强权', cost: 5, atkMod: 0.08, portBonus: 0.15, desc: '港口作战+15%，攻势+8%' },
    },
  },
  military: {
    label: '军事政策',
    options: {
      defense:  { id: 'defense',  name: '防御建军', cost: 2, defMod: 0.10, defRecover: true, desc: '守城防御+10%，守败保留更多兵力' },
      human:    { id: 'human',    name: '人海战术', cost: 3, recruitMult: 0.72, atkMod: 0.03, desc: '征募费用-28%，适合民兵步兵海' },
      firepow:  { id: 'firepow',  name: '火力压制', cost: 5, fireMod: 0.18, moraleHit: 0.18, desc: '全军火力+18%，射击易震溃敌士气' },
      mobility: { id: 'mobility', name: '机动战术', cost: 4, iniAdd: 2, atkMod: 0.07, desc: '先手机动+2，进攻战力+7%' },
    },
  },
};

const SKILL_DEFS = {
  inf_pro:   { name: '步兵专家', desc: '步兵攻防+12%' },
  cav_pro:   { name: '骑兵专家', desc: '骑兵攻防+14%' },
  art_pro:   { name: '炮兵专家', desc: '炮兵火力+16%' },
  arm_pro:   { name: '装甲专家', desc: '机械化攻防+14%' },
  siege:     { name: '攻坚专家', desc: '都市/堡垒进攻+12%' },
  guard:     { name: '守城专家', desc: '防守战+14%' },
  speed:     { name: '机动奇兵', desc: '机动+2，先手优势' },
  trainer:   { name: '练兵名将', desc: '每回合多回3点兵力' },
  diplo:     { name: '外交家',   desc: '外交成率+15%' },
  admin:     { name: '民政能臣', desc: '全境收入+6%，腐败-1%' },
  wushuang:  { name: '民国无双', desc: '全属性+10%，士气+1' },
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
    const supplyMax = Math.min(14, Math.max(4, (meta.is_hub ? 8 : 5) + (meta.tags?.includes('粮仓') ? 2 : 0)));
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
      funds: isForeign ? 650 : fid === 'S_KMT' ? 420 : Math.min(600, 260 + held.length * 40),
      ap: 3,
      maxAp: 3,
      corruption: isForeign ? 6 : 8,
      policies: defaultPolicyFor(fid),
      reform: null, // { cat, target, progress, needed }
      generals: [],
      pool: [],
      relations: {},
      wars: {},
      allies: {},
    };
  }

  // 外交关系与初始交战（1925春：各派整备待发，局部对峙，不乱砍）
  for (const a of activeFids) {
    for (const b of activeFids) {
      if (a === b) continue;
      let rel = 0;
      if (a === 'S_KMT' && b === 'S_GUX' || a === 'S_GUX' && b === 'S_KMT') rel = 35;
      if (a === 'S_KMT' && b === 'F_SU' || a === 'F_SU' && b === 'S_KMT') rel = 30;
      if (a === 'S_FENG' && b === 'S_ZHI' || a === 'S_ZHI' && b === 'S_FENG') rel = -50;
      if (a === 'S_KMT' && (b === 'S_ZHI' || b === 'S_SUN') || (a === 'S_ZHI' || a === 'S_SUN') && b === 'S_KMT') rel = -30;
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

  // 人物与部队：优先选用带真实肖像的历史名将
  const generals = {};
  const freePool = [];
  const allPeople = Object.values(globalThis.DB.peopleMeta)
    .filter(p => p.start_year <= 1926 && p.end_year >= 1925)
    .sort((a, b) => (globalThis.DB.imgP.has(b.id) ? 1 : 0) - (globalThis.DB.imgP.has(a.id) ? 1 : 0) || a.id.localeCompare(b.id));

  const byFac = {};
  for (const fid of activeFids) byFac[fid] = [];
  for (const p of allPeople) {
    if (p.init_fac && byFac[p.init_fac]) byFac[p.init_fac].push(p);
    else freePool.push(p);
  }

  const COMMANDER_NAMES = ['蒋中正','张作霖','吴佩孚','孙传芳','张宗昌','冯玉祥','阎锡山','李宗仁','刘湘','龙云','马步芳','杨增新','毛泽东','朱德','陈炯明','唐继尧','陆荣廷','段祺瑞'];
  const makeGeneralObj = (p, fid, unitType, lv = 1, hp = 100) => {
    const ut = UNIT_TYPES[unitType] || UNIT_TYPES.infantry;
    const isCommander = COMMANDER_NAMES.includes(p.name) && (
      (fid === 'S_KMT' && p.name === '蒋中正') ||
      (fid === 'S_FENG' && p.name === '张作霖') ||
      (fid === 'S_ZHI' && p.name === '吴佩孚') ||
      (fid === 'S_SUN' && p.name === '孙传芳') ||
      (fid === 'S_LU' && p.name === '张宗昌') ||
      (fid === 'S_GMJ' && p.name === '冯玉祥') ||
      (fid === 'S_JIN' && p.name === '阎锡山') ||
      (fid === 'S_GUX' && p.name === '李宗仁') ||
      (fid === 'S_CHUAN' && p.name === '刘湘') ||
      (fid === 'S_DIAN' && p.name === '龙云') ||
      (fid === 'S_MA' && p.name === '马步芳') ||
      (fid === 'S_XJ' && p.name === '杨增新') ||
      (fid === 'S_CPC' && p.name === '毛泽东')
    );
    const statSum = Object.values(p.slots || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    const statBonus = Math.min(3, Math.floor(((p.slots?.将略 || 0) + (p.slots?.统帅 || 0)) / 3));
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
      atkBonus: statBonus,
      defBonus: Math.min(3, Math.floor(((p.slots?.固守 || 0) + (p.slots?.内政 || 0)) / 2)),
      fireBonus: Math.min(3, Math.floor(((p.slots?.攻坚 || 0) + (p.slots?.参谋 || 0)) / 2)),
      iniBonus: Math.min(3, Math.floor((p.slots?.机动 || 0) / 2)),
      assignedCity: null,
      alive: true,
      _sum: statSum,
    };
  };

  const scoreForStart = (p, fid) => {
    const isCmd = COMMANDER_NAMES.includes(p.name) && (
      (fid === 'S_KMT' && p.name === '蒋中正') ||
      (fid === 'S_FENG' && p.name === '张作霖') ||
      (fid === 'S_ZHI' && p.name === '吴佩孚') ||
      (fid === 'S_SUN' && p.name === '孙传芳') ||
      (fid === 'S_LU' && p.name === '张宗昌') ||
      (fid === 'S_GMJ' && p.name === '冯玉祥') ||
      (fid === 'S_JIN' && p.name === '阎锡山') ||
      (fid === 'S_GUX' && p.name === '李宗仁') ||
      (fid === 'S_CHUAN' && p.name === '刘湘') ||
      (fid === 'S_DIAN' && p.name === '龙云') ||
      (fid === 'S_MA' && p.name === '马步芳') ||
      (fid === 'S_XJ' && p.name === '杨增新')
    );
    const hasImg = globalThis.DB.imgP.has(p.id) ? 100 : 0;
    const isMil = p.kind === '武' ? 40 : 0;
    const sum = Object.values(p.slots || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    return (isCmd ? 1000 : 0) + hasImg + isMil + sum;
  };

  for (const fid of activeFids) {
    const fac = factions[fid];
    const held = Object.keys(cities).filter(cid => cities[cid].owner === fid);
    const roster = (byFac[fid] || []).slice().sort((a, b) => scoreForStart(b, fid) - scoreForStart(a, fid) || a.id.localeCompare(b.id));
    // 前 5–8 名直接成军编入现役，其余进入本势力待征召名册（遵循《民国无双》势力将领池）
    const activeCount = Math.min(roster.length, fid === 'S_KMT' ? 6 : Math.max(4, Math.min(8, held.length + 2)));
    for (let i = 0; i < roster.length; i++) {
      const p = roster[i];
      if (i < activeCount) {
        const uType = initUnitTypeFor(p, fid, i);
        const lv = i < 2 ? 2 : 1;
        const g = makeGeneralObj(p, fid, uType, lv, 100);
        delete g._sum;
        g.assignedCity = held[i % held.length];
        generals[g.id] = g;
        fac.generals.push(g.id);
        if (g.isCommander && !fac.commanderId) fac.commanderId = g.id;
      } else {
        const uType = p.kind === '武' ? 'infantry' : 'militia';
        const g = makeGeneralObj(p, null, uType, 1, 100);
        delete g._sum;
        generals[g.id] = g;
        fac.pool.push(g.id);
      }
    }
    if (!fac.commanderId && fac.generals.length) {
      fac.commanderId = fac.generals[0];
      generals[fac.commanderId].isCommander = true;
      generals[fac.commanderId].loyalty = 200;
    }
    // 特别保证国府开局有步/骑/炮混编（都在广州可一键北伐体验六格三翼战斗）
    if (fid === 'S_KMT' && fac.generals.length >= 5) {
      const gList = fac.generals.map(id => generals[id]);
      gList[0].unitType = 'infantry';  gList[0].lv = 2; gList[0].assignedCity = fac.capital;
      gList[1].unitType = 'infantry';  gList[1].lv = 2; gList[1].assignedCity = fac.capital;
      gList[2].unitType = 'cavalry';   gList[2].lv = 1; gList[2].assignedCity = fac.capital;
      gList[3].unitType = 'artillery'; gList[3].lv = 1; gList[3].assignedCity = fac.capital;
      gList[4].unitType = 'infantry';  gList[4].lv = 1; gList[4].assignedCity = fac.capital;
    }
  }

  const globalPool = freePool.slice(0, 36).map(p => {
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
    playerFid,
    cities,
    factions,
    generals,
    globalPool,
    logs: ['民国十四年一月（1925）：北伐风云渐起！选定据点建设、整军，点击红色邻城即可开战。'],
    winner: null,
  };
}

const formatDateV3 = t => {
  const yr = 1925 + Math.floor(t / 12);
  const m = MONTHS[t % 12];
  return `民国${yr - 1911}年${m}（${yr}）`;
};

const shortDateV3 = t => `${1925 + Math.floor(t / 12)}.${String((t % 12) + 1).padStart(2, '0')}`;

globalThis.V3Data = Object.freeze({
  APP_VERSION,
  SAVE_SCHEMA,
  TERRAIN_LABEL,
  UNIT_TYPES,
  BUILDINGS,
  POLICIES,
  SKILL_DEFS,
  formatDateV3,
  shortDateV3,
  buildScenario1925,
});
})();
