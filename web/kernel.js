/* WORLD OS · 民国沙盘 (WOS-ROC v2.1) 双相结算与常识战役叙事引擎
   彻底修复 v1 无法触发战斗（移除 mustGuard 硬阻断、多路攻同城不静默退兵）、
   引入明确外交交战态（告别首季全图乱打）、实耗两档军械与派系观战/倒戈、
   透明礼聘成率与派系预告、历史人才出山与按人物标签每季自动派系演进。 */
(() => {
'use strict';

const COMBAT_WIDTH = 5;
const V = o => Object.values(o || {});
const K = o => Object.keys(o || {});
const E = o => Object.entries(o || {});
const sum = (arr, fn) => arr.reduce((a, b) => a + fn(b), 0);
const head = us => sum(us, u => u.soldiers || 0);
const clip = (x, l, h) => Math.max(l, Math.min(h, x));
const round = Math.round;

const siteName = k => globalThis.DB.sites[k]?.name || k;
const facName = (s, f) => s.factions[f]?.name || '无主';
const facShort = (s, f) => s.factions[f]?.short || '无主';
const ownerOf = (s, k) => s.cities[k]?.owner || null;
const live = (s, f) => !!s.factions[f] && !s.factions[f].eliminated;
const onMap = (s, f) => live(s, f) && !s.factions[f].offmapOnly && !s.factions[f].footholdLost;
const activeOnMap = s => K(s.factions).filter(f => onMap(s, f)).sort();
const ownUnits = (s, f) => V(s.units).filter(u => u.faction_id === f && u.soldiers > 0);
const garrison = (s, k) => V(s.units).filter(u => u.location === k && u.soldiers > 0);
const ownCities = (s, f) => K(s.cities).filter(c => s.cities[c].owner === f);
const hasProj = (s, fid, pid) => globalThis.Rules.hasProject(s, fid, pid);

function roadBetween(a, b) {
  return globalThis.DB.roads.find(([x, y]) => (x === a && y === b) || (x === b && y === a)) || null;
}
function neighbors(k) {
  return globalThis.DB.roads.filter(([x, y]) => x === k || y === k).map(([x, y]) => x === k ? y : x);
}
function isFriendly(s, a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (s.factions[a]?.vassalOf === b || s.factions[b]?.vassalOf === a) return true;
  if (s.factions[a]?.vassalOf && s.factions[a].vassalOf === s.factions[b]?.vassalOf) return true;
  if (s.unitedFront?.includes(a) && s.unitedFront?.includes(b)) return true;
  return false;
}
function hasPact(s, a, b) {
  return (s.pacts?.[a]?.[b] ?? -1) > s.t;
}
function draw(s, ...parts) {
  let h = 2166136261;
  for (const ch of [s.seed, s.t, ...parts].join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function reachableTargets(s, fid, from) {
  const out = [];
  const seen = new Set([from]);
  for (const n of neighbors(from)) {
    const r = roadBetween(from, n);
    const lv = r && r[2] !== 'sea' ? globalThis.Rules.railLevel(s, from, n) : -1;
    out.push({ to: n, hops: 1, mode: r?.[2] === 'sea' ? 'sea' : lv > 0 ? 'rail' : 'road', minRail: lv, path: [from, n] });
    seen.add(n);
  }
  // 2–3 hop strategic railway redeployment along friendly unsieged cities with railLevel >= 2
  const maxHops = hasProj(s, fid, 'P_RAILWAY') ? 3 : 2;
  if (!isFriendly(s, fid, ownerOf(s, from)) || s.sieges?.[from]) return out;
  const q = [{ cur: from, hops: 0, minRail: 3, path: [from] }];
  while (q.length) {
    const { cur, hops, minRail, path } = q.shift();
    if (hops >= maxHops) continue;
    for (const n of neighbors(cur)) {
      if (path.includes(n)) continue;
      if (!isFriendly(s, fid, ownerOf(s, n)) || s.sieges?.[n]) continue;
      const lv = globalThis.Rules.railLevel(s, cur, n);
      if (lv < 2) continue;
      const nextMin = Math.min(minRail, lv);
      const nextHops = hops + 1;
      if (nextHops === 3 && !hasProj(s, fid, 'P_RAILWAY')) continue;
      const nPath = [...path, n];
      if (nextHops >= 2 && !seen.has(n)) {
        seen.add(n);
        out.push({ to: n, hops: nextHops, mode: 'rail_express', minRail: nextMin, path: nPath });
      }
      q.push({ cur: n, hops: nextHops, minRail: nextMin, path: nPath });
    }
  }
  return out;
}

function hireLimit(s, fid) {
  if (!onMap(s, fid)) return 0;
  const f = s.factions[fid];
  return Math.min(3, 1 + ((f.nationalism || 50) >= 65 ? 1 : 0) + (ownCities(s, fid).length >= 5 ? 1 : 0));
}

function unitHeavyFactor(u, wall = false, def = false) {
  const hl = u.heavyLvl || 0;
  if (hl >= 2) return wall && !def ? 0.28 : 0.24;
  if (hl === 1) return wall && !def ? 0.20 : 0.10;
  if (u.attachments?.includes('山野炮兵营')) return wall && !def ? 0.18 : 0.06;
  if (u.attachments?.includes('迫击炮营')) return wall && !def ? 0.10 : 0.05;
  return 0;
}

function unitReadiness(s, u) {
  const tier = globalThis.Rules.UNIT_TIERS[u.tier || 2]?.mult || 1;
  const cmd = s.people[u.commander]?.slots || {};
  const eq = u.eqRatio ?? 1;
  return u.soldiers * eq * tier * (1 + (u.heavyLvl || 0) * 0.14 + (cmd.将略 || 0) * 0.05 + u.xp * 0.004);
}

function splitFrontage(s, units) {
  const sorted = units.filter(u => u.soldiers > 0).slice().sort((a, b) => unitReadiness(s, b) - unitReadiness(s, a));
  return { vanguard: sorted.slice(0, COMBAT_WIDTH), reserve: sorted.slice(COMBAT_WIDTH) };
}

function loyaltyState(s, u) {
  const f = s.factions[u.faction_id];
  const p = s.people[u.commander];
  if (!f || !p || f.isForeign) return { state: 'loyal', mod: 1.0, defectProb: 0, passiveProb: 0, note: '' };
  const v = globalThis.Rules.personVolatility(s, u.faction_id, p);
  if (v.level === 'danger') return { state: 'defect', mod: 0.3, defectProb: v.defectProb, passiveProb: v.passiveProb, note: `${p.name}（${p.ethos}）临阵倒戈风险 ${v.defectProb}%！` };
  if (v.level === 'watch' && v.passiveProb > 0) return { state: 'passive', mod: 0.55, defectProb: 0, passiveProb: v.passiveProb, note: `${p.name}（${p.ethos}）消极观望风险 ${v.passiveProb}%` };
  return { state: 'loyal', mod: 1.0, defectProb: 0, passiveProb: 0, note: '' };
}

function isFortifiedCity(city) {
  return !!city && ((city.fort_level || 0) >= 1 || (city.defense_bonus || 0) >= 22);
}

function calcSidePower(s, units, opts = {}) {
  const { def = false, wall = false, city = null, supplyMode = 'road', minRail = 0, ignoreLoyalty = false } = opts;
  const { vanguard, reserve } = splitFrontage(s, units);
  if (!vanguard.length) return { power: 0, vanguard, reserve, avgEq: 0, hasHeavy: false, passiveNames: [], noHeavyPen: false };
  const fid = vanguard[0].faction_id;
  const f = s.factions[fid];
  const wingEff = globalThis.Rules.wingEffects(s, fid);

  let totalP = 0;
  let eqSum = 0;
  let hasHeavy = false;
  const passiveNames = [];

  for (const u of vanguard) {
    const cmd = s.people[u.commander]?.slots || {};
    const dep = s.people[u.deputy]?.slots || {};
    const sk = k => Math.max(cmd[k] || 0, (dep[k] || 0) * 0.5);
    const tierMult = globalThis.Rules.UNIT_TIERS[u.tier || 2]?.mult || 1.0;
    const eq = clip(u.eqRatio ?? 1.0, 0.35, 1.0);
    eqSum += eq;
    const hf = unitHeavyFactor(u, wall, def);
    if ((u.heavyLvl || 0) >= 1 || u.attachments?.includes('山野炮兵营')) hasHeavy = true;

    let mod = (cmd.将略 || 0) * 0.036 + (cmd.统帅 || 0) * 0.015;
    if (wall) mod += (def ? sk('固守') : sk('攻坚')) * 0.038;
    else mod += (def ? sk('固守') : sk('机动')) * 0.028;

    const natBonus = ((f?.nationalism || 50) - 50) * 0.004;
    const polAtk = !def ? ((globalThis.DB.policies?.regime?.options?.[f?.policies?.regime]?.atk || 0) + (globalThis.DB.policies?.conscript?.options?.[f?.policies?.conscript]?.atk || 0)) : 0;
    const projMod = (hasProj(s, fid, 'P_GERMAN') ? 0.12 : 0)
                  + (!wall && !def && hasProj(s, fid, 'P_ALLIED') ? 0.16 : 0)
                  + (wall && def && hasProj(s, fid, 'P_FORT') ? 0.15 : 0)
                  + (hasProj(s, fid, 'P_MOBILIZE') ? 0.10 : 0);
    const hs = globalThis.Rules.homeStatus(s, u);
    const homeMod = hs === 'local' && def ? 0.12 : (hs === 'lost' && !def ? 0.15 : 0);
    const supplyMod = def ? 0 : (supplyMode === 'rail_express' || minRail >= 2 ? 0.12 : minRail === 1 ? 0.05 : supplyMode === 'sea' ? -0.10 : 0);
    const loyInfo = ignoreLoyalty ? { state: 'loyal', mod: 1.0 } : loyaltyState(s, u);
    if (loyInfo.state !== 'loyal' && s.people[u.commander]) passiveNames.push(s.people[u.commander].name);
    const shortPen = u.short ? 0.78 : 1.0;

    totalP += u.soldiers * (0.45 + 0.55 * eq) * tierMult * (0.76 + u.xp * 0.0055 + mod + natBonus + polAtk + projMod + homeMod + supplyMod + hf + wingEff.milMod) * loyInfo.mod * shortPen;
  }

  const staffMod = Math.min(0.09, globalThis.Rules.cabinetScore(s, fid, '参谋') * 0.015);
  totalP *= (1 + staffMod);
  let noHeavyPen = false;
  if (!def && wall && isFortifiedCity(city) && !hasHeavy) {
    totalP *= 0.78; // 攻坚城全无重炮：实打实受挫
    noHeavyPen = true;
  }
  if (def && wall && city) {
    const fortBoost = 1 + (city.defense_bonus || 12) / 100;
    totalP *= fortBoost;
  }
  const resBoost = 1 + Math.min(0.20, reserve.length * 0.04);
  return {
    power: totalP * resBoost,
    vanguard, reserve,
    avgEq: eqSum / vanguard.length,
    hasHeavy, passiveNames, noHeavyPen,
  };
}

const winProb = (a, b) => !a ? 0 : !b ? 1 : 1 / (1 + (b / a) ** 2.1);

function frontPower(s, units, def = false, wall = false) {
  return calcSidePower(s, units, { def, wall }).power;
}

function odds(s, from, to, fid, unitIds) {
  const atk = ownUnits(s, fid).filter(u => u.location === from && u.muster_turn !== s.t && (!unitIds || unitIds.includes(u.id)));
  const def = garrison(s, to).filter(u => !isFriendly(s, u.faction_id, fid));
  const reach = reachableTargets(s, fid, from).find(x => x.to === to);
  const city = s.cities[to];
  const aInfo = calcSidePower(s, atk, { def: false, wall: true, city, supplyMode: reach?.mode || 'road', minRail: reach?.minRail || 0 });
  const dInfo = calcSidePower(s, def, { def: true, wall: true, city });
  return winProb(aInfo.power, dInfo.power);
}

// 供地图底部部署条直接呈现的透明常识对比清单
function forecastBattle(s, from, to, fid, unitIds) {
  const city = s.cities[to];
  const destOwner = city?.owner;
  const reach = reachableTargets(s, fid, from).find(x => x.to === to);
  const friendly = isFriendly(s, fid, destOwner);
  const atk = ownUnits(s, fid).filter(u => u.location === from && u.muster_turn !== s.t && (!unitIds || unitIds.includes(u.id)));
  const def = garrison(s, to).filter(u => !isFriendly(s, u.faction_id, fid));
  const totalAtFrom = ownUnits(s, fid).filter(u => u.location === from).length;
  const leaveEmpty = totalAtFrom > 0 && atk.length >= totalAtFrom;
  const willDeclareWar = !friendly && destOwner && !globalThis.Rules.isAtWar(s, fid, destOwner);

  const aInfo = calcSidePower(s, atk, { def: false, wall: true, city, supplyMode: reach?.mode || 'road', minRail: reach?.minRail || 0 });
  const dInfo = calcSidePower(s, def, { def: true, wall: true, city });
  const prob = friendly ? 1 : (!def.length ? 1 : winProb(aInfo.power, dInfo.power));

  const atkCmd = atk[0]?.commander ? s.people[atk[0].commander] : null;
  const defCmd = def[0]?.commander ? s.people[def[0].commander] : null;
  const risks = [];
  if (aInfo.noHeavyPen) risks.push('无重炮攻坚城（战力-22%）');
  if (aInfo.avgEq < 0.80) risks.push(`常规军械不足（齐装${round(aInfo.avgEq * 100)}%）`);
  if (reach?.mode === 'sea') risks.push('跨海抢滩补给受限（-10%）');
  for (const u of atk) {
    const ls = loyaltyState(s, u);
    if (ls.state !== 'loyal') risks.push(ls.note);
  }
  const bonuses = [];
  if (aInfo.hasHeavy) bonuses.push('配备重炮/外械火力');
  if (reach?.mode === 'rail_express' || (reach?.minRail || 0) >= 2) bonuses.push('2级+铁道补给充沛（+12%）');
  else if ((reach?.minRail || 0) === 1) bonuses.push('单线铁道补给（+5%）');
  if (aInfo.avgEq >= 0.95 && atk.length) bonuses.push('军械齐整');

  return {
    friendly, willDeclareWar, leaveEmpty,
    mode: reach?.mode || 'road', minRail: reach?.minRail || 0, hops: reach?.hops || 1,
    destOwner, destOwnerName: facShort(s, destOwner),
    atkCount: atk.length, atkSoldiers: head(atk), atkEq: round((aInfo.avgEq || 0) * 100), atkHeavy: aInfo.hasHeavy,
    atkCmd: atkCmd?.name || '无主官', atkSkill: atkCmd?.slots?.将略 || 0,
    defCount: def.length, defSoldiers: head(def), defFort: city?.fort_level || 0, defBonus: city?.defense_bonus || 0,
    defCmd: defCmd?.name || '空城无将', defSkill: defCmd?.slots?.将略 || 0,
    winProb: prob,
    bonuses, risks,
  };
}

function budget(s, fid, orders = []) {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly || f.footholdLost) {
    return { landTax: 0, indTax: 0, railIncome: 0, customsIncome: 0, baseGrant: 0, tribute: 0, income: 0, armyUpkeep: 0, overcrowdingFee: 0, debtInterest: 0, inflationCost: 0, upkeep: 0, net: 0, armsProd: 0, heavyProd: 0, taxWingMult: 1 };
  }
  const sys = globalThis.DB.systems[f.system] || { tax: 1, upkeep: 1 };
  const wingEff = globalThis.Rules.wingEffects(s, fid);
  const finSkill = globalThis.Rules.cabinetScore(s, fid, '财政');
  const indSkill = globalThis.Rules.cabinetScore(s, fid, '实业');
  const pol = f.policies || {};
  const polTax = (globalThis.DB.policies?.regime?.options?.[pol.regime]?.tax || 1) *
                 (globalThis.DB.policies?.land?.options?.[pol.land]?.tax || 1) *
                 (globalThis.DB.policies?.conscript?.options?.[pol.conscript]?.tax || 1);
  const taxRateMult = f.taxRate === 'low' ? 0.85 : f.taxRate === 'high' ? 1.18 : 1.0;
  const curMult = f.currency === 'fabi' ? 1.12 : f.currency === 'wartime' ? 1.28 : 1.0;

  const baseGrant = 2000;
  let landTax = 0, indTax = 0, customsIncome = 0, railIncome = 0;
  const held = ownCities(s, fid);
  for (const cid of held) {
    const c = s.cities[cid];
    if (s.sieges?.[cid]) continue;
    const meta = globalThis.DB.sites[cid];
    const autoPen = (c.autonomy || 0) * (hasProj(s, fid, 'P_UNIFY') ? 0.0068 : 0.0085);
    const autoEff = Math.max(0.25, 1 - autoPen);
    const gov = f.governors?.[cid];
    const govBoost = gov ? globalThis.Rules.slotScore(s, gov, '督办', cid) * 0.055 : 0;
    const mult = autoEff * (c.tax_pct / 100) * sys.tax * polTax * taxRateMult * curMult * wingEff.taxMult * (1 + finSkill * 0.03 + indSkill * 0.02 + govBoost);
    landTax += round(1050 * mult);
    let indBase = (c.industry || 1) * 850;
    if (hasProj(s, fid, 'P_LIGHTIND')) indBase = round(indBase * 1.14);
    indTax += round(indBase * mult);
    let cusBase = (meta.tags?.includes('商埠') ? 650 : 0) + (meta.tags?.includes('海关') ? 680 : 0);
    if (hasProj(s, fid, 'P_BANK')) cusBase = round(cusBase * 1.20);
    customsIncome += round(cusBase * mult);
  }
  const countedEdge = new Set();
  for (const cid of held) {
    for (const n of neighbors(cid)) {
      const ek = globalThis.Rules.railKey(cid, n);
      if (countedEdge.has(ek)) continue;
      const lv = globalThis.Rules.railLevel(s, cid, n);
      if (lv > 0 && isFriendly(s, fid, ownerOf(s, n))) {
        countedEdge.add(ek);
        railIncome += lv === 1 ? 180 : lv === 2 ? 420 : 1000;
      }
    }
  }
  let tribute = 0;
  for (const [ofid, ofac] of E(s.factions)) {
    if (ofac.vassalOf === fid && onMap(s, ofid)) tribute += round(ownCities(s, ofid).length * 750);
  }
  const gross = baseGrant + landTax + indTax + customsIncome + railIncome;
  const paidTribute = f.vassalOf && onMap(s, f.vassalOf) ? round(gross * 0.15) : 0;
  const netIncome = gross + tribute - paidTribute;

  const marchInfoByUnit = {};
  for (const o of orders) {
    if (o?.kind === 'march') {
      const opts = reachableTargets(s, fid, o.from).find(x => x.to === o.to);
      for (const uid of (o.units || [])) marchInfoByUnit[uid] = opts || { mode: 'road', minRail: 0, hops: 1 };
    }
  }
  let armyUpkeep = 0;
  const countAt = {};
  for (const u of ownUnits(s, fid)) {
    countAt[u.location] = (countAt[u.location] || 0) + 1;
    const mi = marchInfoByUnit[u.id];
    const hasCav = u.attachments?.includes('骑兵侦察营');
    const hasArm = u.attachments?.includes('铁甲汽车队');
    let mult = 1.0;
    if (mi) {
      if (mi.mode === 'rail_express') mult = mi.minRail >= 3 ? 0.92 : 1.06;
      else if (mi.mode === 'rail') mult = mi.minRail >= 3 ? 0.92 : mi.minRail === 2 ? 1.04 : 1.20;
      else if (mi.mode === 'sea') mult = 1.32;
      else mult = hasArm ? 1.28 : hasCav ? 1.38 : 1.50;
    }
    const homeDisc = !mi && globalThis.Rules.homeStatus(s, u) === 'local' ? 0.88 : 1.0;
    armyUpkeep += round(u.soldiers * 0.19 * sys.upkeep * mult * homeDisc);
  }
  let overcrowdingFee = 0;
  for (const [cid, cnt] of E(countAt)) {
    const cap = globalThis.Rules.citySupplyCap(s, cid);
    if (cnt > cap) overcrowdingFee += round((cnt - cap) * 280);
  }
  const debtInterest = round((f.debt || 0) * 0.04);
  const inflationCost = (f.inflation || 0) > 15 ? round((armyUpkeep + overcrowdingFee) * ((f.inflation - 15) * 0.008)) : 0;
  const totalUpkeep = armyUpkeep + overcrowdingFee + debtInterest + inflationCost;
  const ao = globalThis.Rules.armsOutput(s, fid);
  return {
    landTax, indTax, railIncome, customsIncome, baseGrant, tribute: tribute - paidTribute, income: netIncome,
    armyUpkeep, overcrowdingFee, debtInterest, inflationCost, upkeep: totalUpkeep,
    net: netIncome - totalUpkeep, armsProd: ao.arms, heavyProd: ao.heavy, rp: ao.arms, taxWingMult: wingEff.taxMult,
  };
}

function validate(s, fid, o, prior = []) {
  if (!live(s, fid)) return '该势力已退出时局';
  if (!o || typeof o !== 'object') return '命令格式有误';

  if (o.kind === 'hire') {
    if (!onMap(s, fid)) return '无据点势力不可延揽人物';
    if (!globalThis.Rules.eligiblePool(s).some(p => p.id === o.pid)) return '此人不在当前在野名册';
    const priorHires = (prior || []).filter(x => x.kind === 'hire');
    if (priorHires.some(x => x.pid === o.pid)) return '本季已向该人发出聘电';
    const lim = hireLimit(s, fid);
    if (priorHires.length >= lim) return `本季延揽名额已满（上限 ${lim} 人/季）`;
    const prof = globalThis.Rules.hireProfile(s, fid, o.pid);
    if (!prof.canHire) return prof.blockReason;
    const reserved = priorHires.reduce((acc, x) => acc + (globalThis.Rules.hireProfile(s, fid, x.pid)?.cost || 0), 0);
    if ((s.factions[fid].silver || 0) < reserved + prof.cost) return `银元不足（礼聘需 ${prof.cost} 银元）`;
    return '';
  }

  if (o.kind === 'diplomacy') {
    if (!['通电交好','采购外械','商请贷款','缔结停战','奉正朔附庸','通电独立','密电策反','邀入统战','通电宣战'].includes(o.action)) return '未知外交令';
    if (o.action === '通电独立') return s.factions[fid].vassalOf ? '' : '本方并非附庸，无需独立';
    if (!o.to || o.to === fid || !live(s, o.to)) return '请选择存续的目标势力';
    const tgt = s.factions[o.to];
    if (o.action === '采购外械' && !tgt.isForeign) return '外械采购须发往列强公使馆';
    if (o.action === '商请贷款' && !tgt.isForeign && ownCities(s, o.to).length < 2) return '请向列强或大势力商借银元';
    if (o.action === '密电策反') {
      if (tgt.isForeign) return '难以策反外国驻军指挥官';
      if (!o.pid || s.people[o.pid]?.faction_id !== o.to) return '请指定敌方目标将领';
    }
    return '';
  }

  if (['march','train'].includes(o.kind)) {
    if (!onMap(s, fid)) return '无据点势力已无兵权，仅可外交';
    if (!Array.isArray(o.units) || !o.units.length) return '须选定至少一支部队';
    if (new Set(o.units).size !== o.units.length) return '同一部队不可重复下令';
    for (const uid of o.units) {
      const u = s.units[uid];
      if (!u || u.faction_id !== fid || u.soldiers <= 0) return '军籍不符';
      if (u.muster_turn === s.t) return `${u.name}本季新编，留守整备`;
      if (s.sieges?.[u.location]) return `${siteName(u.location)}被围，无法出动或整训`;
      if (o.kind === 'march' && u.location !== o.from) return `${u.name}不在出发地`;
    }
    if (o.kind === 'march') {
      const reach = reachableTargets(s, fid, o.from).find(x => x.to === o.to);
      if (!reach) return '仅可沿邻接路/航线推进，或经友方2级+铁路跨2–3城调防';
      const b = ownerOf(s, o.to);
      if (b && !isFriendly(s, fid, b) && hasPact(s, fid, b)) return '双方停战约尚在，不可冒进';
      // 移除 mustGuard 硬阻断——玩家拥有完全自由决策权，前端部署条给出空城黄色提醒！
      if (prior && prior.some(x => x.kind === 'march' && x.units?.some(id => o.units.includes(id)))) {
        return '所选部队本季已有出击部署，请先撤销原箭头';
      }
    }
    return '';
  }

  return '无效指令类型';
}

// 克制理性的 AI 拟令（严格遵守外交交战态，告别首季全图乱砍！）
function plan(s, fid) {
  if (!live(s, fid)) return [];
  const f = s.factions[fid];
  const ord = [];

  if (f.offmapOnly || f.footholdLost) {
    const chn = activeOnMap(s).filter(k => !s.factions[k].isForeign && k !== 'S_WANG');
    if (chn.length) {
      const target = chn.slice().sort((a, b) => (s.relations[fid]?.[b] || 0) - (s.relations[fid]?.[a] || 0))[0];
      if (target) ord.push({ kind: 'diplomacy', to: target, action: '通电交好', text: `${f.short}愿与贵方通商互利。` });
    }
    return ord;
  }

  const yr = globalThis.DB.yearOf(s.t);
  const us = ownUnits(s, fid);
  const tied = new Set(V(s.sieges).flatMap(r => r.units || []));
  let spare = f.silver + budget(s, fid).net;
  const westPassive = ['F_UK','F_FR','F_DE','F_SU'].includes(fid);

  for (const cid of [...new Set(us.map(u => u.location))].sort()) {
    if (s.sieges?.[cid]) continue;
    const group = us.filter(u => u.location === cid && !tied.has(u.id) && u.commander && u.muster_turn !== s.t)
      .sort((a, b) => unitReadiness(s, b) - unitReadiness(s, a));
    if (!group.length) continue;

    if (westPassive) {
      if (group.some(u => u.xp < 70)) ord.push({ kind: 'train', units: group.map(u => u.id) });
      continue;
    }

    const mobile = group.slice(0, Math.min(group.length, 5));
    if (mobile.length > 1 && group.length === mobile.length) mobile.pop(); // AI 自留 1 部守城

    const nbs = neighbors(cid);
    let bestScore = -1, bestTo = null;
    for (const dest of nbs) {
      const b = ownerOf(s, dest);
      if (b && isFriendly(s, fid, b)) {
        if (s.sieges?.[dest] && head(mobile) > 2500) {
          const sc = 1.6 + draw(s, 'aid', fid, cid, dest) * 0.4;
          if (sc > bestScore) { bestScore = sc; bestTo = dest; }
        }
        continue;
      }
      if (!b || hasPact(s, fid, b)) continue;
      // 关键：AI 仅对已正式交战的敌人主动出击！（九一八后日本可伺机宣战奉系）
      const atWar = globalThis.Rules.isAtWar(s, fid, b);
      const jpTrigger = fid === 'F_JP' && s.t >= 26 && !s.factions[b]?.isForeign && b !== 'S_WANG';
      if (!atWar && !jpTrigger) continue;
      if (fid === 'F_JP' && s.factions[b]?.isForeign && !(b === 'F_UK' && s.t >= 68)) continue;
      if (fid === 'F_JP' && s.factions[b]?.vassalOf === 'F_JP') continue;

      const p = odds(s, cid, dest, fid, mobile.map(u => u.id));
      const threshold = f.doctrine === 'imperial' ? 0.56 : 0.64;
      if (p >= threshold && head(mobile) >= 2400) {
        const sc = p + (globalThis.DB.sites[dest]?.is_hub ? 0.25 : 0) + draw(s, 'atk', fid, cid, dest) * 0.2;
        if (sc > bestScore) { bestScore = sc; bestTo = dest; }
      }
    }

    if (bestTo && spare > 1000 && !validate(s, fid, { kind: 'march', from: cid, to: bestTo, units: mobile.map(u => u.id) }, ord)) {
      ord.push({ kind: 'march', from: cid, to: bestTo, units: mobile.map(u => u.id) });
      spare -= 1000;
    } else if (group.some(u => u.xp < 72)) {
      ord.push({ kind: 'train', units: group.slice(0, 5).map(u => u.id) });
    }
  }

  if (!f.isForeign && draw(s, 'hire', fid) < 0.35 && hireLimit(s, fid) > 0) {
    const pool = globalThis.Rules.eligiblePool(s)
      .map(p => ({ p, prof: globalThis.Rules.hireProfile(s, fid, p.id) }))
      .filter(x => x.prof.canHire && x.prof.prob >= 45 && spare >= x.prof.cost + 1500);
    if (pool.length) {
      const pick = pool.sort((a, b) => (b.prof.prob + draw(s, 'h', fid, b.p.id) * 15) - (a.prof.prob + draw(s, 'h', fid, a.p.id) * 15))[0];
      if (pick) ord.push({ kind: 'hire', pid: pick.p.id });
    }
  }
  return ord;
}

// 构筑 2–3 句讲透成败因果的战役叙事文案
function buildNarrative({ cityName, atkName, defName, atkCmd, defCmd, atkLoss, defLoss, capture, stayed, supplyMode, atkInfo, defInfo, passiveEvent, defectEvent, roundNo }) {
  const parts = [];
  const reasons = [];

  if (defectEvent) {
    parts.push(`${defectEvent}，战局骤变。`);
    reasons.push('临阵倒戈');
  } else if (passiveEvent) {
    parts.push(`${passiveEvent}，致使攻势协同大打折扣。`);
    reasons.push('派系观望');
  }

  if (supplyMode === 'rail_express') {
    reasons.push('铁道急运');
    parts.push(`${atkName}依托干线铁路高速投送，粮弹补给充沛。`);
  } else if (supplyMode === 'rail') {
    reasons.push('铁路补给');
  } else if (supplyMode === 'sea') {
    reasons.push('跨海抢滩');
  }

  if (atkInfo.hasHeavy) {
    reasons.push('重炮破城');
    parts.push(`${atkCmd}部集中山野炮火压制城垣工事，步炮协同猛烈突击。`);
  } else if (atkInfo.noHeavyPen) {
    reasons.push('缺炮受阻');
    parts.push(`攻方缺乏重炮掩护，面对${cityName}坚固工事推进艰难。`);
  }

  if (atkInfo.avgEq < 0.78) {
    reasons.push('攻方缺械');
    parts.push(`攻军常规军械齐装度仅 ${round(atkInfo.avgEq * 100)}%，火力明显吃亏。`);
  }
  if (defInfo.avgEq < 0.78 && defInfo.vanguard.length) {
    reasons.push('守军缺械');
    parts.push(`${defName}守军补给缺械，难支久战。`);
  }

  const endLine = capture
    ? `激战过后（${atkName}损 ${atkLoss}，${defName}损 ${defLoss}），${cityName}城破易帜，${defCmd === '无将' ? '残部溃散' : defCmd + '率残部退走'}！`
    : stayed
      ? `第 ${roundNo} 季攻守拉锯（${atkName}损 ${atkLoss}，${defName}损 ${defLoss}），${atkName}就地筑垒围困${cityName}。`
      : `激战一场（${atkName}损 ${atkLoss}，${defName}损 ${defLoss}），${defName}依托防线死守，${atkName}暂行撤回整补。`;
  parts.push(endLine);

  return { text: parts.join(''), tags: [...new Set(reasons)].slice(0, 4) };
}

function resolve(input, playerOrders = [], overrides = {}) {
  const s = JSON.parse(JSON.stringify(input));
  const me = s.me;
  const report = [], highlights = [], changedCities = {}, battles = [];
  const note = (text, hl = false) => { report.push(text); if (hl) highlights.push(text); };
  const rnd = (...parts) => draw(input, ...parts);
  const markCityChange = (cid, fromFid, toFid, reason) => {
    changedCities[cid] = { from: fromFid, to: toFid, reason };
  };

  s.battleHistory ??= [];
  const allOrders = {};
  for (const fid of K(s.factions).sort()) {
    if (!live(s, fid)) continue;
    const raw = fid === me ? playerOrders : (Array.isArray(overrides[fid]) ? overrides[fid] : plan(s, fid));
    const ok = [];
    for (const o of (raw || [])) {
      const err = validate(s, fid, o, ok);
      if (!err) ok.push(o);
      else if (fid === me) note(`指令未执行：${err}`);
    }
    allOrders[fid] = ok;
  }

  // 1. 预算结算与两档军械季产
  const budgets = {};
  for (const fid of activeOnMap(s)) {
    const f = s.factions[fid];
    const b = budget(s, fid, allOrders[fid]);
    budgets[fid] = b;
    f.silver = round(f.silver + b.net);
    f.arms = Math.min(999, (f.arms || 0) + b.armsProd);
    f.heavy = Math.min(300, (f.heavy || 0) + b.heavyProd);
    if (f.silver < 0) {
      f.silver = 0;
      for (const u of ownUnits(s, fid)) { u.short = true; u.xp = Math.max(8, u.xp - 3); }
      globalThis.Rules.shiftWingMood(s, fid, { mil: -6, local: -4 });
      if (fid === me) note(`【欠饷告警】国库告罄！全军缺饷士气受挫，军系与地方派不满`, true);
    } else {
      for (const u of ownUnits(s, fid)) u.short = false;
    }
    if (fid === me) {
      note(`财政军工 · 实收 ${b.income}（铁运 ${b.railIncome}），支出 ${b.upkeep}，结余 ${f.silver} 银元；军械 +${b.armsProd}、重炮/外械 +${b.heavyProd}`);
    }
  }

  // 2. 国家工程推进与竣工
  for (const fid of activeOnMap(s)) {
    const f = s.factions[fid];
    if (!f.activeProjects?.length) continue;
    const nextActive = [];
    for (const ap of f.activeProjects) {
      ap.left -= 1;
      if (ap.left <= 0) {
        const msg = globalThis.Rules.finishProject(s, fid, ap.id);
        if (fid === me) note(`【工程竣工】${msg}`, true);
      } else {
        nextActive.push(ap);
      }
    }
    f.activeProjects = nextActive;
  }

  // 3. 收集整训、延揽、外交与出兵
  const hires = [], marches = [];
  for (const fid of K(allOrders).sort()) {
    const f = s.factions[fid];
    for (const o of allOrders[fid]) {
      if (o.kind === 'hire') hires.push([fid, o.pid]);
      if (o.kind === 'train') {
        const gain = hasProj(s, fid, 'P_ACADEMY') ? 14 : 8;
        let hasLocalAcad = false;
        o.units.forEach(id => {
          const u = s.units[id];
          if (!u) return;
          const bonus = globalThis.DB.sites[u.location]?.tags?.includes('军校') ? 3 : 0;
          if (bonus) hasLocalAcad = true;
          u.xp = Math.min(100, u.xp + gain + bonus);
        });
        if (fid === me) note(`整训 · ${o.units.map(id => s.units[id]?.name).join('、')} 熟练 +${gain}${hasLocalAcad ? '（军校驻地+3）' : ''}`);
      }
      if (o.kind === 'march') {
        const reach = reachableTargets(s, fid, o.from).find(x => x.to === o.to);
        const rt = reach?.mode || 'road';
        const minRail = reach?.minRail || 0;
        const tgtOwner = ownerOf(s, o.to);
        // 进攻非友军且未交战 → 自动正式宣战！
        if (tgtOwner && !isFriendly(s, fid, tgtOwner) && !globalThis.Rules.isAtWar(s, fid, tgtOwner)) {
          globalThis.Rules.declareWar(s, fid, tgtOwner);
          note(`【宣战通电】${f.name}出兵${siteName(o.to)}，正式向${facName(s, tgtOwner)}宣战！`, fid === me || tgtOwner === me);
        }
        const found = marches.find(m => m.f === fid && m.from === o.from && m.to === o.to);
        if (found) found.us.push(...o.units.map(id => s.units[id]));
        else marches.push({ f: fid, from: o.from, to: o.to, us: o.units.map(id => s.units[id]).filter(Boolean), rt, minRail });
      }
      if (o.kind === 'diplomacy') {
        const tgt = s.factions[o.to];
        if (!tgt) continue;
        s.relations[fid] ??= {}; s.relations[o.to] ??= {};
        const rel = s.relations[fid][o.to] || 0;
        const logMsg = (txt) => {
          s.telegrams.unshift({ t: s.t, from: fid, to: o.to, action: o.action, text: o.text || txt, reply: txt });
          if (s.telegrams.length > 48) s.telegrams.length = 48;
          if (fid === me || o.to === me) note(`电报 · ${f.name}致${tgt.name}${o.action}，${txt}`, o.action === '通电独立' || o.action === '密电策反' || o.action === '通电宣战');
        };
        if (o.action === '通电宣战') {
          if (globalThis.Rules.declareWar(s, fid, o.to)) logMsg(`双方进入正式交战状态！`);
          else logMsg(`双方已在交战中。`);
        } else if (o.action === '通电独立') {
          const oldM = f.vassalOf; f.vassalOf = null;
          f.nationalism = clip(f.nationalism + 10, 10, 100);
          if (oldM) globalThis.Rules.declareWar(s, fid, oldM);
          logMsg(`正式脱离节制自立，民气大振（+10）。`);
        } else if (o.action === '通电交好') {
          const dipSk = globalThis.Rules.cabinetScore(s, fid, '外交');
          const gain = 14 + Math.min(6, Math.round(dipSk)) + Math.floor(rnd('dip', fid, o.to) * 8);
          s.relations[fid][o.to] = clip(rel + gain, -100, 100);
          s.relations[o.to][fid] = s.relations[fid][o.to];
          logMsg(`对方复电致意，友好度提升至 ${s.relations[fid][o.to]}${dipSk >= 1 ? `（外交总长+${Math.min(6, Math.round(dipSk))}）` : ''}。`);
        } else if (o.action === '采购外械') {
          const gear = globalThis.DB.factionsMeta[o.to]?.gear;
          const disc = hasProj(s, fid, 'P_DIPLO') ? 0.75 : 1.0;
          const cost = round(2400 * disc);
          if (!gear) logMsg(`该方暂不对外军售。`);
          else if (rel < 10) logMsg(`对方嫌交谊尚浅（需友好≥10），暂拒售械。`);
          else if (f.silver < cost) logMsg(`国库不足 ${cost} 银元，未能成交。`);
          else {
            f.silver -= cost;
            f.heavy = (f.heavy || 0) + 12;
            if (!f.gearUnlocked.includes(gear)) f.gearUnlocked.push(gear);
            logMsg(`成交！耗银 ${cost}，购得重炮/外械 +12 并解锁【${gear}】。`);
          }
        } else if (o.action === '商请贷款') {
          const amt = hasProj(s, fid, 'P_DIPLO') ? 6000 : 4500;
          if (rel < 15) logMsg(`对方婉拒垫款（需友好≥15）。`);
          else {
            f.silver += amt; f.debt = (f.debt || 0) + 4000;
            f.inflation = clip((f.inflation || 0) + 4, 0, 80);
            s.relations[fid][o.to] = clip(rel - 6, -100, 100);
            s.relations[o.to][fid] = s.relations[fid][o.to];
            logMsg(`获批外债贷款 ${amt} 银元（记债 4,000，通胀 +4%）。`);
          }
        } else if (o.action === '缔结停战') {
          const dipSk = globalThis.Rules.cabinetScore(s, fid, '外交');
          const prob = clip(0.45 + rel * 0.008 + f.legitimacy * 0.003 + dipSk * 0.03, 0.2, 0.95);
          if (rnd('truce', fid, o.to) < prob) {
            globalThis.Rules.makePeace(s, fid, o.to, 8);
            logMsg(`达成 8 季停战协定！`);
          } else logMsg(`对方条件苛刻，暂拒停战。`);
        } else if (o.action === '邀入统战') {
          if (rel >= 10 || s.factions.F_JP?.nationalism >= 50 || globalThis.DB.yearOf(s.t) >= 1936) {
            if (!s.unitedFront.includes(fid)) s.unitedFront.push(fid);
            if (!s.unitedFront.includes(o.to)) s.unitedFront.push(o.to);
            globalThis.Rules.makePeace(s, fid, o.to, 12);
            logMsg(`达成共御外侮默契，加入抗日民族统一战线！`);
          } else logMsg(`对方尚存疑虑（需友好≥10）。`);
        } else if (o.action === '奉正朔附庸') {
          const dipSk = globalThis.Rules.cabinetScore(s, fid, '外交');
          if (f.legitimacy + rel + dipSk * 3 > 68 && ownCities(s, fid) >= ownCities(s, o.to)) {
            tgt.vassalOf = fid;
            globalThis.Rules.makePeace(s, fid, o.to, 16);
            logMsg(`通电服从节制，奉正朔为附庸！`);
          } else logMsg(`对方未肯俯首。`);
        } else if (o.action === '密电策反') {
          const p = s.people[o.pid];
          if (!p || p.faction_id !== o.to) logMsg(`目标人物已变动。`);
          else if (p.loyalty > 58) logMsg(`${p.name}拒不听信，密电无功。`);
          else {
            const em = globalThis.Rules.ETHOS_META?.[p.ethos] || { subvertMod: 0 };
            const subProb = clip(0.32 + (58 - p.loyalty) * 0.02 + (em.subvertMod || 0), 0.08, 0.92);
            if (rnd('subvert', fid, o.pid) < subProb) {
              const oldF = p.faction_id;
              p.faction_id = fid; p.loyalty = 64; p.role = '待任';
              for (const u of V(s.units)) if (u.commander === p.id && u.faction_id === oldF) u.faction_id = fid;
              globalThis.Rules.syncFactionWings(s, oldF);
              globalThis.Rules.syncFactionWings(s, fid);
              logMsg(`策反成功！${p.name}（${p.clique}）率部倒戈归附！`);
            } else logMsg(`${p.name}尚在观望，未敢轻动（策反估率 ${round(subProb*100)}%）。`);
          }
        }
      }
    }
  }

  // 4. 延揽结算（礼聘费 + 成率校验 + 竞争排序 + 入籍自动归入/新立派系）
  const hireByPid = {};
  for (const [fid, pid] of hires) (hireByPid[pid] ??= []).push(fid);
  for (const [pid, fids] of E(hireByPid)) {
    const p = s.people[pid];
    if (!p || p.faction_id) continue;
    const bidders = fids
      .map(fid => ({ fid, prof: globalThis.Rules.hireProfile(s, fid, pid) }))
      .filter(x => x.prof.canHire && (s.factions[x.fid].silver || 0) >= x.prof.cost);
    if (!bidders.length) continue;
    const bidScore = x => x.prof.prob + (s.factions[x.fid].legitimacy + s.factions[x.fid].nationalism) * 0.25 + globalThis.Rules.cabinetScore(s, x.fid, '宣传') * 4;
    bidders.sort((a, b) => bidScore(b) - bidScore(a) || a.fid.localeCompare(b.fid));
    const { fid: best, prof } = bidders[0];
    const ok = rnd('hire_ok', pid, best) < (prof.prob / 100);
    if (ok) {
      s.factions[best].silver = Math.max(0, (s.factions[best].silver || 0) - prof.cost);
      p.faction_id = best; p.status = '在职'; p.role = '待任'; p.loyalty = prof.initLoyalty;
      globalThis.Rules.syncFactionWings(s, best);
      globalThis.Rules.shiftWingMood(s, best, { [prof.targetWingId]: 2 });
      if (best === me) note(`延揽成功 · 耗银 ${prof.cost} 礼聘【${p.name}】（${p.clique} → ${prof.isNewWing ? '新立' : '归入'}「${prof.targetWingName}」）入幕！`, true);
    } else {
      s.factions[best].silver = Math.max(0, (s.factions[best].silver || 0) - prof.probeFee);
      if (best === me) note(`延揽未果 · 【${p.name}】婉拒聘电（成率 ${prof.prob}%，耗礼使费 ${prof.probeFee} 银元）`);
    }
  }

  // 5. 续围军自动延续
  for (const [dest, ring] of E(input.sieges || {})) {
    const us = (ring.units || []).map(id => s.units[id]).filter(u => u && u.soldiers > 0 && !marches.some(m => m.us.some(x => x.id === id)));
    if (!us.length) continue;
    const from = us[0].location || dest;
    marches.push({ f: ring.by, from, to: dest, us, cont: true, rt: 'road', minRail: 0 });
  }

  // 6. 伤亡与军械真实消耗辅助
  const loseSoldiers = (us, frac, fid) => {
    let lost = 0;
    const f = s.factions[fid];
    for (const u of us) {
      const d = Math.min(u.soldiers, round(u.soldiers * clip(frac, 0.02, 0.65)));
      u.soldiers -= d;
      lost += d;
      // 战斗真实消耗常规军械：若库存有余由后方补充，否则齐装率下滑
      const armWear = Math.max(1, round(d / 180));
      if (f && (f.arms || 0) >= armWear) {
        f.arms -= armWear;
      } else {
        const deficit = f ? armWear - (f.arms || 0) : armWear;
        if (f) f.arms = 0;
        u.eqRatio = clip(Number(((u.eqRatio ?? 1) - deficit * 0.025).toFixed(2)), 0.35, 1.0);
      }
      if (u.soldiers <= 0) delete s.units[u.id];
    }
    return lost;
  };

  // 7. 战场结算：玩家出兵永远优先且多路攻同城绝不静默折返！
  const orderedMarches = marches.slice().sort((a, b) => (a.f === me ? -1 : b.f === me ? 1 : 0));
  const attacks = {}, rings = {}, displaced = [];

  for (const m of orderedMarches) {
    if (isFriendly(input, m.f, ownerOf(input, m.to)) && !attacks[m.to]) {
      m.us.forEach(u => { if (s.units[u.id]) u.location = m.to; });
      if (m.f === me) note(`调防 · ${head(m.us)} 人${m.rt === 'rail_express' ? '经干线战略铁运' : m.rt === 'rail' ? '乘铁路' : '抵'}${siteName(m.to)}`);
      continue;
    }
    m.us.forEach(u => { if (s.units[u.id]) u.location = null; });
    (attacks[m.to] ??= []).push(m);
  }

  for (const [dest, ms] of E(attacks)) {
    const city = s.cities[dest];
    const oldRing = input.sieges?.[dest];
    // 按先后顺序依次结算每一路军团（绝不因为先到者已占城而静默退回后到者！）
    for (const m of ms) {
      const us = m.us.filter(u => s.units[u.id] && u.soldiers > 0);
      if (!us.length) continue;
      const curOwner = city.owner;
      const atkFid = m.f;
      if (isFriendly(s, atkFid, curOwner)) {
        us.forEach(u => { u.location = dest; });
        if (atkFid === me) note(`会师 · ${head(us)} 人进驻友城${siteName(dest)}`);
        continue;
      }

      const relevant = atkFid === me || curOwner === me;
      const guards = garrison(s, dest).filter(u => !isFriendly(s, u.faction_id, atkFid));
      const cont = !!m.cont && !!oldRing;
      const roundNo = cont ? oldRing.round + 1 : 1;

      const atkLead = us[0];
      const defLead = guards[0] || null;
      const atkCmdObj = atkLead?.commander ? s.people[atkLead.commander] : null;
      const defCmdObj = defLead?.commander ? s.people[defLead.commander] : null;
      const atkSolBefore = head(us);
      const defSolBefore = head(guards);

      // 检查攻方低忠诚观望 / 临阵倒戈事件
      let passiveEvent = '', defectEvent = '';
      if (!s.factions[atkFid]?.isForeign && atkCmdObj) {
        const ls = loyaltyState(s, atkLead);
        if (ls.state === 'defect' && rnd('def', dest, atkFid) < (ls.defectProb / 100)) {
          defectEvent = `${atkCmdObj.name}因不满中枢临阵率部倒戈投向${facName(s, curOwner)}`;
          atkLead.faction_id = curOwner;
          atkLead.location = dest;
          atkCmdObj.faction_id = curOwner;
          atkCmdObj.loyalty = 62;
          globalThis.Rules.syncFactionWings(s, atkFid);
          globalThis.Rules.syncFactionWings(s, curOwner);
          note(`【惊变】${defectEvent}！`, true);
        } else if (ls.state === 'passive') {
          passiveEvent = `${atkCmdObj.name}心怀不满、按兵观望`;
        }
      }

      const aliveAtk = us.filter(u => u.faction_id === atkFid && u.soldiers > 0);
      if (!aliveAtk.length) {
        if (relevant) {
          battles.push({
            id: `B_${s.t}_${dest}_${atkFid}`, cityId: dest, cityName: siteName(dest),
            atkFid, atkName: facShort(s, atkFid), defFid: curOwner, defName: facShort(s, curOwner),
            atkCmd: atkCmdObj?.name || '无将', atkCmdId: atkCmdObj?.id || null,
            defCmd: defCmdObj?.name || '无将', defCmdId: defCmdObj?.id || null,
            atkSoldiers: atkSolBefore, defSoldiers: defSolBefore, atkLoss: 0, defLoss: 0,
            win: false, capture: false, involvedMe: relevant, tags: ['临阵倒戈'],
            narrative: `${defectEvent}，进攻${siteName(dest)}之役不战而溃。`,
          });
        }
        continue;
      }

      let capture = !head(guards);
      let atkLoss = 0, defLoss = 0, stayed = false;
      const aInfo = calcSidePower(s, aliveAtk, { def: false, wall: true, city, supplyMode: m.rt, minRail: m.minRail });
      const dInfo = calcSidePower(s, guards, { def: true, wall: true, city });

      if (capture) {
        // 空城直取
        const narr = { text: `${siteName(dest)}守备空虚，${facShort(s, atkFid)}军团长驱直入，不战而下！`, tags: ['乘虚直取'] };
        city.owner = atkFid;
        markCityChange(dest, curOwner, atkFid, '光复');
        city.autonomy = Math.min(68, (city.autonomy || 20) + 22);
        if (curOwner && s.factions[curOwner]?.governors?.[dest]) delete s.factions[curOwner].governors[dest];
        aliveAtk.forEach(u => { u.location = dest; u.xp = Math.min(100, u.xp + 4); });
        note(`【战报】${facName(s, atkFid)}兵不血刃进占${siteName(dest)}`, relevant);
        battles.push({
          id: `B_${s.t}_${dest}_${atkFid}`, cityId: dest, cityName: siteName(dest),
          atkFid, atkName: facShort(s, atkFid), defFid: curOwner, defName: facShort(s, curOwner),
          atkCmd: atkCmdObj?.name || '无将', atkCmdId: atkCmdObj?.id || null,
          defCmd: '空城无将', defCmdId: null,
          atkSoldiers: atkSolBefore, defSoldiers: 0, atkLoss: 0, defLoss: 0,
          win: true, capture: true, involvedMe: relevant, tags: narr.tags, narrative: narr.text,
        });
      } else {
        const ratio = aInfo.power / Math.max(1, dInfo.power);
        const capProb = clip(1 / (1 + ((1.15 / Math.max(0.15, ratio)) ** 2.3) * (0.78 ** (roundNo - 1))), 0.04, 0.96);
        capture = rnd('btl', dest, atkFid, curOwner) < capProb;
        const fortPenalty = hasProj(s, curOwner, 'P_FORT') ? 1.2 : 1.0;
        const atkFrac = clip((capture ? 0.08 : 0.16) * (1 / Math.max(0.55, ratio)) * fortPenalty, 0.05, 0.36);
        const defFrac = clip((capture ? 0.32 : 0.12) * Math.min(1.6, ratio), 0.06, 0.42);

        atkLoss = loseSoldiers(aliveAtk, atkFrac, atkFid);
        defLoss = loseSoldiers(guards, defFrac, curOwner);
        const remAtk = aliveAtk.filter(u => s.units[u.id] && u.soldiers > 0);
        const remDef = guards.filter(u => s.units[u.id] && u.soldiers > 0);
        if (!head(remAtk)) capture = false;
        else if (!head(remDef)) capture = true;

        remAtk.forEach(u => { u.xp = Math.min(100, u.xp + (capture ? 8 : 4)); });
        remDef.forEach(u => { u.xp = Math.min(100, u.xp + (capture ? 2 : 6)); });
        stayed = !capture && head(remAtk) > 0 && ratio >= (cont ? 0.92 : 1.20);

        const narr = buildNarrative({
          cityName: siteName(dest), atkName: facShort(s, atkFid), defName: facShort(s, curOwner),
          atkCmd: atkCmdObj?.name || '无将', defCmd: defCmdObj?.name || '无将',
          atkLoss, defLoss, capture, stayed, supplyMode: m.rt, aInfo, dInfo, atkInfo: aInfo, defInfo: dInfo,
          passiveEvent, defectEvent, roundNo,
        });

        note(`【${capture ? '破城' : stayed ? '围困' : '激战'}】${siteName(dest)}：${narr.text}`, relevant || capture);
        battles.push({
          id: `B_${s.t}_${dest}_${atkFid}`, cityId: dest, cityName: siteName(dest),
          atkFid, atkName: facShort(s, atkFid), defFid: curOwner, defName: facShort(s, curOwner),
          atkCmd: atkCmdObj?.name || '无将', atkCmdId: atkCmdObj?.id || null,
          defCmd: defCmdObj?.name || '无将', defCmdId: defCmdObj?.id || null,
          atkSoldiers: atkSolBefore, defSoldiers: defSolBefore, atkLoss, defLoss,
          win: capture, capture, stayed, involvedMe: relevant, tags: narr.tags, narrative: narr.text,
        });

        if (capture) {
          city.owner = atkFid;
          markCityChange(dest, curOwner, atkFid, '攻克');
          city.autonomy = Math.min(72, (city.autonomy || 20) + 24);
          if (curOwner && s.factions[curOwner]?.governors?.[dest]) delete s.factions[curOwner].governors[dest];
          if (dest.startsWith('F') && !s.factions[atkFid]?.isForeign) {
            s.factions[atkFid].nationalism = clip(s.factions[atkFid].nationalism + 12, 10, 100);
            s.factions[atkFid].legitimacy = clip(s.factions[atkFid].legitimacy + 10, 10, 100);
            note(`【号外】光复国门！${facName(s, atkFid)}收复${siteName(dest)}，全国民气大振（+12）！`, true);
          }
          globalThis.Rules.shiftWingMood(s, atkFid, { mil: 5 });
          for (const u of remDef) { u.location = null; displaced.push([u, dest]); }
          remAtk.forEach(u => { u.location = dest; });
          delete rings[dest];
        } else if (stayed) {
          rings[dest] = { by: atkFid, units: remAtk.map(u => u.id), round: roundNo };
        }
      }
    }
  }

  // 退回未入城部队 & 转移败退守军
  for (const m of marches) {
    for (const u of m.us) {
      if (s.units[u.id] && u.soldiers > 0 && !u.location) u.location = m.from;
    }
  }
  for (const [u, from] of displaced) {
    if (!s.units[u.id] || u.soldiers <= 0) continue;
    const ret = neighbors(from).find(n => isFriendly(s, u.faction_id, ownerOf(s, n)));
    if (ret) u.location = ret;
    else delete s.units[u.id];
  }

  // 8. 领土归属、列强失地转纯外交与胜利判定
  for (const fid of K(s.factions)) {
    const f = s.factions[fid];
    if (f.offmapOnly) continue;
    const held = ownCities(s, fid);
    if (!held.includes(f.capital)) f.capital = held[0] || null;
    if (!held.length) {
      for (const u of V(s.units)) if (u.faction_id === fid) delete s.units[u.id];
      if (f.isForeign) {
        if (!f.footholdLost) {
          f.footholdLost = true; f.eliminated = false;
          note(`【号外】${f.name}尽失驻华据点，部队全部撤空！此后仅保留外交电报席位。`, true);
        }
      } else if (!f.eliminated) {
        f.eliminated = true;
        for (const p of V(s.people)) if (p.faction_id === fid) { p.faction_id = null; p.role = '在野'; p.status = '在野'; }
        f.offices = {}; f.governors = {}; f.vassalOf = null;
        note(`【号外】${f.name}尽失城池，退出历史舞台，旗下人才流散在野。`, true);
      }
    } else if (f.isForeign && f.footholdLost) {
      f.footholdLost = false;
    }
    if (!f.isForeign && held.length >= 45) {
      s.winner = fid;
      note(`【大结局】${f.name}光复并统一神州大部（控 ${held.length} 城），成就千秋伟业！`, true);
    }
  }

  // 9. 政令、派系漂移、通胀与城市兵役自治恢复
  s.sieges = rings;
  for (const fid of activeOnMap(s)) {
    const f = s.factions[fid];
    const pol = f.policies || {};
    const sys = globalThis.DB.systems[f.system] || { nat_delta: 0, reserve: 1 };
    const rOpt = globalThis.DB.policies?.regime?.options?.[pol.regime] || {};
    const lOpt = globalThis.DB.policies?.land?.options?.[pol.land] || {};
    const pOpt = globalThis.DB.policies?.press?.options?.[pol.press] || {};
    const cOpt = globalThis.DB.policies?.conscript?.options?.[pol.conscript] || {};

    const propSk = globalThis.Rules.cabinetScore(s, fid, '宣传');
    const intSk = globalThis.Rules.cabinetScore(s, fid, '内政');
    f.nationalism = clip((f.nationalism || 50) + (sys.nat_delta || 0) + (rOpt.nat || 0) + (lOpt.nat || 0) + (pOpt.nat || 0) + (cOpt.nat || 0) + (propSk >= 4 ? 1 : 0), 10, 100);
    f.stability = clip((f.stability || 60) + (rOpt.stab || 0) + (lOpt.stab || 0) + (pOpt.stab || 0) + (cOpt.stab || 0), 10, 100);
    f.legitimacy = clip((f.legitimacy || 50) + (rOpt.legit || 0) + (pOpt.legit || 0) + (hasProj(s, fid, 'P_DIPLO') ? 2 : 0), 10, 100);

    let inflDelta = (cOpt.infl || 0) + (f.currency === 'wartime' ? 3 : f.currency === 'fabi' ? -1 : -1);
    if (f.taxRate === 'high') inflDelta += 1;
    if (hasProj(s, fid, 'P_BANK')) inflDelta -= 2;
    f.inflation = clip((f.inflation || 0) + inflDelta, 0, 80);

    const wingEff = globalThis.Rules.wingEffects(s, fid);
    const autoDrift = (rOpt.auto || 0) + (lOpt.auto || 0) + (hasProj(s, fid, 'P_UNIFY') ? -2 : 0) + (intSk >= 4 ? -1 : 0) + wingEff.localLeak;
    const resMult = sys.reserve * (rOpt.res || 1) * (lOpt.res || 1) * (cOpt.res || 1) * (hasProj(s, fid, 'P_MOBILIZE') ? 1.35 : 1);
    for (const cid of ownCities(s, fid)) {
      const c = s.cities[cid];
      if (!s.sieges[cid]) {
        c.reserve = Math.min(c.reserve_cap, c.reserve + round(1400 * resMult));
        c.autonomy = clip(c.autonomy + autoDrift, 5, 80);
      }
    }
    f.reserve = ownCities(s, fid).reduce((a, k) => a + s.cities[k].reserve, 0);
  }

  // 记录本季玩家战役史
  for (const b of battles.filter(x => x.involvedMe)) {
    s.battleHistory.unshift({ t: s.t, city: b.cityName, vs: b.atkFid === me ? b.defName : b.atkName, win: b.atkFid === me ? b.win : !b.win, text: b.narrative });
  }
  if (s.battleHistory.length > 20) s.battleHistory.length = 20;

  s.t += 1;

  // 9.5 历史人物适龄出山 + 按在籍人物标签每季自动演进势力内派系
  const newYr = globalThis.DB.yearOf(s.t);
  for (const p of V(s.people)) {
    if (!p.alive || p.status !== '未出山' || newYr < p.start_year) continue;
    const pm = globalThis.DB.peopleMeta[p.id];
    if (pm?.init_fac && s.factions[pm.init_fac] && !s.factions[pm.init_fac].eliminated && !s.factions[pm.init_fac].offmapOnly) {
      p.faction_id = pm.init_fac;
      p.status = '在职';
      p.role = '待任';
      p.loyalty = p.ethos === '妥协摇摆' ? 46 : p.ethos === '实利军阀' ? 64 : 78;
      if (pm.init_fac === me) note(`人才出山 · 【${p.name}】（${p.clique}·${p.ethos}）归入本方名册`, true);
    } else {
      p.status = '在野';
      p.role = '在野';
    }
  }
  for (const fid of activeOnMap(s)) {
    if (s.factions[fid].isForeign) continue;
    const wSync = globalThis.Rules.syncFactionWings(s, fid, { quarterly: true });
    if (fid === me) {
      if (wSync.added.length) note(`派系演进 · 因在籍人物变动，势力内新立派系：${wSync.added.join('、')}`, true);
      if (wSync.removed.length) note(`派系演进 · ${wSync.removed.join('、')}已无在籍代表，自行消散`);
      for (const w of (s.factions[me].wings || [])) {
        if (w.mood < 35) note(`【派系告警】${w.name}态度跌至 ${w.mood}（${w.deltaNote}），慎防通电发难`, true);
      }
    }
  }

  // 10. 阶段目标达标自动授奖与推进
  const stage = globalThis.Rules.getStageObjective(s, me);
  if (stage && stage.allDone && (s.factions[me].stageIdx || 0) < 3) {
    const rw = stage.reward || {};
    const f = s.factions[me];
    if (rw.silver) f.silver += rw.silver;
    if (rw.arms) f.arms = (f.arms || 0) + rw.arms;
    if (rw.heavy) f.heavy = (f.heavy || 0) + rw.heavy;
    if (rw.nationalism) f.nationalism = clip(f.nationalism + rw.nationalism, 10, 100);
    if (rw.legitimacy) f.legitimacy = clip(f.legitimacy + rw.legitimacy, 10, 100);
    if (rw.stability) f.stability = clip(f.stability + rw.stability, 10, 100);
    f.stageIdx = (f.stageIdx || 0) + 1;
    note(`【阶段达成】已完成「${stage.title}」！获颁嘉奖：${stage.rewardNote}`, true);
  }

  // 11. 历史节点自动更新世界状态
  if (s.t === 49 && !s.unitedFront.length) {
    for (const fid of ['S_KMT','S_CPC','S_JIN','S_GUX','S_YUE','S_CHUAN','S_DIAN','S_MA','S_FENG']) {
      if (live(s, fid)) {
        s.unitedFront.push(fid);
        globalThis.Rules.declareWar(s, 'F_JP', fid);
      }
    }
    note(`【号外】卢沟桥事变爆发！抗日民族统一战线成立，全国一致对日抗战！`, true);
  }

  if (s.t > globalThis.DB.MAX_T && !s.winner) {
    const rank = activeOnMap(s).filter(fid => !s.factions[fid].isForeign).sort((a, b) => ownCities(s, b).length - ownCities(s, a).length);
    s.winner = rank[0] || me;
    note(`【终局】民国三十四年秋，抗战胜利！${facName(s, s.winner)}居中执政（控 ${ownCities(s, s.winner).length} 城）。`, true);
  }

  return { state: s, report, highlights, changedCities, battles };
}

globalThis.Kernel = Object.freeze({
  COMBAT_WIDTH,
  roadBetween, neighbors, isFriendly, hasPact, reachableTargets, hireLimit,
  frontPower, odds, forecastBattle, budget, validate, plan, resolve,
});
})();
