/* WORLD OS · 民国沙盘 (WOS-ROC v0.2) 双相结算核心引擎
   策略面（冻结快照、并发拟令）-> 行动面（确定性哈希统一结算）
   新增：5v5 交战正面、四阶编制与战术加装、部队属地、多级铁路战略铁运、
   宏观财税通胀公债、科技树研发推进、changedCities 易帜追踪。 */
(() => {
'use strict';

const COMBAT_WIDTH = 5;
const V = o => Object.values(o || {});
const K = o => Object.keys(o || {});
const E = o => Object.entries(o || {});
const sum = (arr, fn) => arr.reduce((a, b) => a + fn(b), 0);
const head = us => sum(us, u => u.soldiers);
const clip = (x, l, h) => Math.max(l, Math.min(h, x));
const round = Math.round;

const siteName = k => globalThis.DB.sites[k]?.name || k;
const facName = (s, f) => s.factions[f]?.name || '无主';
const ownerOf = (s, k) => s.cities[k]?.owner || null;
const live = (s, f) => !!s.factions[f] && !s.factions[f].eliminated;
const onMap = (s, f) => live(s, f) && !s.factions[f].offmapOnly && !s.factions[f].footholdLost;
const activeOnMap = s => K(s.factions).filter(f => onMap(s, f)).sort();
const ownUnits = (s, f) => V(s.units).filter(u => u.faction_id === f && u.soldiers > 0);
const garrison = (s, k) => V(s.units).filter(u => u.location === k && u.soldiers > 0);
const ownCities = (s, f) => K(s.cities).filter(c => s.cities[c].owner === f);
const hasTech = (s, fid, tid) => !!s.factions[fid]?.techs?.includes(tid);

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
  const maxHops = hasTech(s, fid, 'T_TRA3') ? 3 : 2;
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
      if (nextHops === 3 && nextMin < 3 && !hasTech(s, fid, 'T_TRA3')) continue;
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

function gearPowerMod(s, u, def = false, wall = false) {
  const fid = u.faction_id;
  let m = 0;
  const dg = u.doctrineGear;
  if (dg === '德械' || dg === '美械') m += 0.18;
  else if (dg) m += 0.15;
  for (const g of (u.attachments || [])) {
    if (g === '重机枪连') m += def ? 0.12 : 0.04;
    else if (g === '骑兵侦察营') m += !wall && !def ? 0.12 : 0.05;
    else if (g === '迫击炮营') m += wall ? 0.10 : 0.07;
    else if (g === '山野炮兵营') m += wall && !def ? (0.26 + (hasTech(s, fid, 'T_MIL3') ? 0.15 : 0)) : 0.06;
    else if (g === '工兵通信营') m += 0.09;
    else if (g === '铁甲汽车队') m += !wall ? (0.24 + (hasTech(s, fid, 'T_MIL4') ? 0.20 : 0)) : 0.06;
    // Backward compatibility if a legacy v0.1 save had foreign gear inside attachments
    else if (g === '德械' || g === '美械') m += 0.18;
    else if (g === '日械' || g === '苏械' || g === '英械' || g === '法械') m += 0.15;
  }
  return m;
}

function unitReadiness(s, u) {
  const tier = globalThis.Rules.UNIT_TIERS[u.tier || 2]?.mult || 1;
  const cmd = s.people[u.commander]?.slots || {};
  return u.soldiers * tier * (1 + (cmd.将略 || 0) * 0.05 + u.xp * 0.004);
}

function splitFrontage(s, units) {
  const sorted = units.filter(u => u.soldiers > 0).slice().sort((a, b) => unitReadiness(s, b) - unitReadiness(s, a));
  return { vanguard: sorted.slice(0, COMBAT_WIDTH), reserve: sorted.slice(COMBAT_WIDTH) };
}

function forcePower(s, us, def = false, wall = false) {
  return sum(us, u => {
    const f = s.factions[u.faction_id];
    const cmd = s.people[u.commander]?.slots || {};
    const dep = s.people[u.deputy]?.slots || {};
    const sk = k => Math.max(cmd[k] || 0, (dep[k] || 0) * 0.5);
    const tierMult = globalThis.Rules.UNIT_TIERS[u.tier || 2]?.mult || 1.0;
    let mod = (cmd.将略 || 0) * 0.032 + (cmd.统帅 || 0) * 0.015;
    if (wall) mod += (def ? sk('固守') : sk('攻坚')) * 0.035;
    else mod += (def ? sk('固守') : sk('机动')) * 0.028;
    const natBonus = ((f?.nationalism || 50) - 50) * 0.004;
    const polAtk = !def ? ((globalThis.DB.policies?.regime?.options?.[f?.policies?.regime]?.atk || 0) + (globalThis.DB.policies?.conscript?.options?.[f?.policies?.conscript]?.atk || 0)) : 0;
    const techMod = (hasTech(s, u.faction_id, 'T_MIL1') && !wall ? 0.06 : 0) + (hasTech(s, u.faction_id, 'T_MIL2') && def && wall ? 0.10 : 0);
    const hs = globalThis.Rules.homeStatus(s, u);
    const homeMod = hs === 'local' && def ? 0.12 : (hs === 'lost' && !def ? 0.15 : 0);
    const gearMod = gearPowerMod(s, u, def, wall);
    const shortPen = u.short ? 0.78 : 1.0;
    return u.soldiers * tierMult * (0.76 + u.xp * 0.0055 + mod + natBonus + polAtk + techMod + homeMod + gearMod) * shortPen;
  });
}

function frontPower(s, units, def = false, wall = false) {
  const { vanguard, reserve } = splitFrontage(s, units);
  if (!vanguard.length) return 0;
  const fid = vanguard[0].faction_id;
  const syn = hasTech(s, fid, 'T_MIL3') && vanguard.length >= 3 ? 1.08 : 1.0;
  const resBoost = 1 + Math.min(0.20, reserve.length * 0.04);
  return forcePower(s, vanguard, def, wall) * resBoost * syn;
}

const winProb = (a, b) => !a ? 0 : !b ? 1 : 1 / (1 + (b / a) ** 2.2);

function odds(s, from, to, fid, unitIds) {
  const atk = ownUnits(s, fid).filter(u => u.location === from && u.muster_turn !== s.t && (!unitIds || unitIds.includes(u.id)));
  const def = garrison(s, to).filter(u => u.muster_turn !== s.t && !isFriendly(s, u.faction_id, fid));
  return winProb(frontPower(s, atk, false, false), frontPower(s, def, true, false));
}

function budget(s, fid, orders = []) {
  const f = s.factions[fid];
  if (!f || f.eliminated || f.offmapOnly || f.footholdLost) {
    return { landTax: 0, indTax: 0, railIncome: 0, customsIncome: 0, baseGrant: 0, tribute: 0, income: 0, armyUpkeep: 0, overcrowdingFee: 0, debtInterest: 0, inflationCost: 0, upkeep: 0, net: 0, rp: 0 };
  }
  const sys = globalThis.DB.systems[f.system] || { tax: 1, upkeep: 1 };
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
    const autoPen = (c.autonomy || 0) * (hasTech(s, fid, 'T_POL1') ? 0.0068 : 0.0085);
    const autoEff = Math.max(0.25, 1 - autoPen);
    const gov = f.governors?.[cid];
    const govBoost = gov ? globalThis.Rules.slotScore(s, gov, '督办', cid) * 0.055 : 0;
    const mult = autoEff * (c.tax_pct / 100) * sys.tax * polTax * taxRateMult * curMult * (1 + finSkill * 0.03 + indSkill * 0.02 + govBoost);
    landTax += round(1050 * mult);
    let indBase = (c.industry || 1) * 850 + (hasTech(s, fid, 'T_IND2') && (meta.tags?.includes('煤矿') || meta.tags?.includes('矿产')) ? 450 : 0) + (hasTech(s, fid, 'T_IND4') && c.industry >= 3 ? 800 : 0);
    if (hasTech(s, fid, 'T_IND1')) indBase = round(indBase * 1.12);
    indTax += round(indBase * mult);
    let cusBase = (meta.tags?.includes('商埠') ? 650 : 0) + (meta.tags?.includes('海关') ? 680 : 0);
    if (hasTech(s, fid, 'T_POL2')) cusBase = round(cusBase * 1.25);
    customsIncome += round(cusBase * mult);
  }
  // Railway freight income for owned/shared rail links
  const countedEdge = new Set();
  for (const cid of held) {
    for (const n of neighbors(cid)) {
      const ek = globalThis.Rules.railKey(cid, n);
      if (countedEdge.has(ek)) continue;
      const lv = globalThis.Rules.railLevel(s, cid, n);
      if (lv > 0 && isFriendly(s, fid, ownerOf(s, n))) {
        countedEdge.add(ek);
        railIncome += lv === 1 ? 180 : lv === 2 ? 420 : 1070;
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

  // March upkeep by actual railway level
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
      if (mi.mode === 'rail_express') mult = mi.minRail >= 3 ? 0.92 : 1.08;
      else if (mi.mode === 'rail') mult = mi.minRail >= 3 ? 0.92 : mi.minRail === 2 ? 1.05 : 1.22;
      else if (mi.mode === 'sea') mult = 1.38;
      else mult = hasArm ? 1.32 : hasCav ? 1.48 : 1.65;
    }
    const homeDisc = !mi && globalThis.Rules.homeStatus(s, u) === 'local' ? 0.88 : 1.0;
    armyUpkeep += round(u.soldiers * 0.20 * sys.upkeep * mult * homeDisc);
  }
  let overcrowdingFee = 0;
  for (const [cid, cnt] of E(countAt)) {
    const cap = globalThis.Rules.citySupplyCap(s, cid);
    if (cnt > cap) overcrowdingFee += round((cnt - cap) * 320);
  }
  const debtInterest = round((f.debt || 0) * 0.04);
  const inflationCost = (f.inflation || 0) > 15 ? round((armyUpkeep + overcrowdingFee) * ((f.inflation - 15) * 0.008)) : 0;
  const totalUpkeep = armyUpkeep + overcrowdingFee + debtInterest + inflationCost;
  const rp = globalThis.Rules.researchOutput(s, fid);
  return {
    landTax, indTax, railIncome, customsIncome, baseGrant, tribute: tribute - paidTribute, income: netIncome,
    armyUpkeep, overcrowdingFee, debtInterest, inflationCost, upkeep: totalUpkeep,
    net: netIncome - totalUpkeep, rp,
  };
}

function mustGuard(s, fid, cid) {
  return ownerOf(s, cid) === fid && neighbors(cid).some(n => {
    const b = ownerOf(s, n);
    return b && !isFriendly(s, fid, b) && !hasPact(s, fid, b);
  });
}

function validate(s, fid, o, prior = []) {
  if (!live(s, fid)) return '该势力已退出时局';
  if (!o || typeof o !== 'object') return '命令格式有误';

  if (o.kind === 'hire') {
    if (!onMap(s, fid)) return '无据点势力不可延揽人物';
    if (!globalThis.Rules.eligiblePool(s).some(p => p.id === o.pid)) return '此人不在当前在野名册';
    return '';
  }

  if (o.kind === 'diplomacy') {
    if (!['通电交好','采购外械','商请贷款','缔结停战','奉正朔附庸','通电独立','密电策反','邀入统战'].includes(o.action)) return '未知外交令';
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
      if (b && !isFriendly(s, fid, b) && hasPact(s, fid, b)) return '互不侵犯约尚在，不可冒进';
      if (o.units.some(id => !s.units[id].commander)) return '出征前须委任师旅长';
      if (mustGuard(s, fid, o.from)) {
        const departing = new Set([...o.units, ...prior.filter(x => x.kind === 'march').flatMap(x => x.units)]);
        if (!garrison(s, o.from).some(u => u.faction_id === fid && !departing.has(u.id))) {
          return `${siteName(o.from)}临敌，须留一支部队守城`;
        }
      }
    }
    return '';
  }

  return '无效指令类型';
}

function plan(s, fid) {
  if (!live(s, fid)) return [];
  const f = s.factions[fid];
  const ord = [];

  if (f.offmapOnly || f.footholdLost) {
    const chn = activeOnMap(s).filter(k => !s.factions[k].isForeign && k !== 'S_WANG');
    if (chn.length) {
      const target = chn.slice().sort((a, b) => (s.relations[fid]?.[b] || 0) - (s.relations[fid]?.[a] || 0))[0];
      if (target) ord.push({ kind: 'diplomacy', to: target, action: '通电交好', text: `${f.short}愿与贵方通商互利，望审时度势。` });
    }
    return ord;
  }

  const yr = globalThis.DB.yearOf(s.t);
  const us = ownUnits(s, fid);
  const tied = new Set(V(s.sieges).flatMap(r => r.units || []));
  let spare = f.silver + budget(s, fid).net;
  const isAgg = ['imperial','aggressive'].includes(f.doctrine);
  const jpQuiet = fid === 'F_JP' && s.t < 26;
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
    const nbs = neighbors(cid);
    const enemyNb = nbs.filter(k => { const b = ownerOf(s, k); return b && !isFriendly(s, fid, b); });
    if (mobile.length > 1 && group.length === mobile.length && (enemyNb.length || cid === f.capital)) mobile.pop();

    // If rear city is overcrowded (> supplyCap), redeploy excess unit toward frontline
    const supCap = globalThis.Rules.citySupplyCap(s, cid);
    if (!enemyNb.length && group.length > supCap) {
      const frontNb = nbs.find(n => isFriendly(s, fid, ownerOf(s, n)) && neighbors(n).some(x => ownerOf(s, x) && !isFriendly(s, fid, ownerOf(s, x))));
      if (frontNb) {
        const moveOne = [group[group.length - 1].id];
        if (!validate(s, fid, { kind: 'march', from: cid, to: frontNb, units: moveOne })) {
          ord.push({ kind: 'march', from: cid, to: frontNb, units: moveOne });
          continue;
        }
      }
    }

    let bestScore = -1, bestTo = null;
    if (!jpQuiet && mobile.length) {
      for (const dest of nbs) {
        const b = ownerOf(s, dest);
        if (b && isFriendly(s, fid, b)) {
          if (s.sieges?.[dest] && head(mobile) > 2500) {
            const sc = 1.6 + draw(s, 'aid', fid, cid, dest) * 0.4;
            if (sc > bestScore) { bestScore = sc; bestTo = dest; }
          }
          continue;
        }
        if (b && hasPact(s, fid, b)) continue;
        if (!f.isForeign && dest.startsWith('F') && yr < 1945 && f.nationalism < 75) continue;
        if (fid === 'F_JP' && s.factions[b]?.isForeign && !(b === 'F_UK' && s.t >= 68)) continue;
        if (fid === 'F_JP' && s.factions[b]?.vassalOf === 'F_JP') continue;
        const p = winProb(frontPower(s, mobile), frontPower(s, garrison(s, dest), true));
        const threshold = isAgg ? 0.56 : (f.doctrine === 'fortify' ? 0.78 : 0.65);
        if (p >= threshold && head(mobile) >= 2200) {
          const sc = p + (dest === 'C01' && fid === 'F_JP' ? 0.6 : 0) + (globalThis.DB.sites[dest]?.is_hub ? 0.25 : 0) + draw(s, 'atk', fid, cid, dest) * 0.25;
          if (sc > bestScore) { bestScore = sc; bestTo = dest; }
        }
      }
    }

    if (bestTo && spare > 1200 && !validate(s, fid, { kind: 'march', from: cid, to: bestTo, units: mobile.map(u => u.id) })) {
      ord.push({ kind: 'march', from: cid, to: bestTo, units: mobile.map(u => u.id) });
      spare -= 1200;
    } else if (group.some(u => u.xp < 70)) {
      ord.push({ kind: 'train', units: group.slice(0, 5).map(u => u.id) });
    }
  }

  if (!f.isForeign) {
    const pool = globalThis.Rules.eligiblePool(s);
    if (pool.length && spare > 1000) {
      const pick = pool.slice().sort((a, b) => draw(s, 'hire', fid, b.id) - draw(s, 'hire', fid, a.id))[0];
      if (pick) ord.push({ kind: 'hire', pid: pick.id });
    }
  }

  if (!f.isForeign && draw(s, 'dip', fid) < 0.45) {
    const tgt = fid === 'S_CPC' ? 'F_SU' : (fid === 'S_KMT' ? (yr >= 1938 ? 'F_US' : 'F_DE') : 'F_US');
    if (live(s, tgt)) {
      ord.push({ kind: 'diplomacy', to: tgt, action: '通电交好', text: '盼贵方支持我国实业自强与和平局势。' });
    }
  }
  return ord;
}

function resolve(input, playerOrders = [], overrides = {}) {
  const s = JSON.parse(JSON.stringify(input));
  const me = s.me;
  const allOnMap = activeOnMap(s);
  const allLive = K(s.factions).filter(f => live(s, f)).sort();
  const report = [];
  const highlights = [];
  const changedCities = {};
  const book = {};
  const ledger = {};
  const trains = new Set();
  const moving = new Set();
  const fielded = new Set();
  const fought = new Set();
  const marches = [];
  const offered = {};
  const rnd = (...k) => draw(input, ...k);

  const note = (text, important = false) => {
    report.push(text);
    if (important && highlights.length < 12) highlights.push(text);
  };
  const markCityChange = (cid, from, to, reason) => {
    if (from !== to) changedCities[cid] = { from, to, reason };
  };

  // 1. 收集并校验各方封令
  for (const fid of allLive) {
    book[fid] = [];
    const req = fid === me ? playerOrders : (Object.prototype.hasOwnProperty.call(overrides, fid) ? overrides[fid] : plan(input, fid));
    const used = new Set();
    const hlim = hireLimit(input, fid);
    let hired = 0;
    for (const o of (Array.isArray(req) ? req : []).slice(0, 64)) {
      let err = validate(input, fid, o, book[fid]);
      if (!err && o.kind === 'hire' && hired >= hlim) err = `本季延揽名额上限 ${hlim}`;
      if (err) {
        if (fid === me) note(`指令驳回 · ${err}`);
        continue;
      }
      const keys = o.kind === 'hire' ? ['H:' + o.pid] : o.kind === 'diplomacy' ? ['D:' + o.to + ':' + o.action] : o.units;
      if (keys.some(k => used.has(k))) {
        if (fid === me) note('指令驳回 · 同季重复使用部队或重复发函');
        continue;
      }
      if (o.kind === 'hire') hired++;
      keys.forEach(k => used.add(k));
      book[fid].push(o);
    }
  }

  for (const fid of allLive) {
    for (const o of book[fid]) {
      if (o.kind === 'train') o.units.forEach(id => trains.add(id));
      if (o.kind === 'march') {
        const reach = reachableTargets(input, fid, o.from).find(x => x.to === o.to);
        const rt = reach?.mode || 'road';
        const found = marches.find(m => m.f === fid && m.from === o.from && m.to === o.to);
        if (found) found.us.push(...o.units.map(id => s.units[id]));
        else marches.push({ f: fid, from: o.from, to: o.to, us: o.units.map(id => s.units[id]), rt });
        o.units.forEach(id => moving.add(id));
      }
      if (o.kind === 'hire') (offered[o.pid] ??= []).push(fid);
    }
  }

  // 既有围军自动续围
  for (const [dest, ring] of E(s.sieges || {})) {
    for (const uid of (ring.units || [])) {
      const u = s.units[uid];
      if (!u || moving.has(uid) || trains.has(uid) || !roadBetween(u.location, dest)) continue;
      if (isFriendly(s, u.faction_id, ownerOf(s, dest)) || hasPact(s, u.faction_id, ownerOf(s, dest))) continue;
      const found = marches.find(m => m.f === u.faction_id && m.from === u.location && m.to === dest);
      if (found) { found.us.push(u); found.cont = true; }
      else marches.push({ f: u.faction_id, from: u.location, to: dest, us: [u], cont: true, rt: roadBetween(u.location, dest)?.[2] || 'road' });
      moving.add(uid);
    }
  }

  // 2. 财政结算 & 科研点推进 & 政策/通胀/派系演化
  for (const fid of allOnMap) {
    const f = s.factions[fid];
    const b = budget(input, fid, book[fid]);
    const start = f.silver;
    const deficit = Math.max(0, -(start + b.net));
    f.silver = Math.max(0, start + b.net);
    ledger[fid] = { start, ...b, deficit };
    if (deficit > 0) {
      let fled = 0;
      for (const u of ownUnits(s, fid)) {
        u.short = true;
        const lossN = Math.floor(u.soldiers * Math.min(0.18, deficit / Math.max(1000, b.upkeep) * 0.16));
        fled += lossN;
        u.soldiers = Math.max(500, u.soldiers - lossN);
      }
      f.nationalism = Math.max(10, f.nationalism - 3);
      if (fid === me) note(`财政欠饷 · 短缺 ${deficit} 银元，部队逃散 ${fled} 人，民气 -3`, true);
    } else {
      for (const u of ownUnits(s, fid)) u.short = false;
    }

    // 科研推进
    if (!f.activeTech) f.activeTech = globalThis.Rules.pickNextAutoTech(f);
    if (f.activeTech) {
      const tech = globalThis.DB.techs.find(x => x.id === f.activeTech);
      if (tech) {
        f.techProg = (f.techProg || 0) + (b.rp || 0);
        if (f.techProg >= tech.cost) {
          f.techProg -= tech.cost;
          f.techs ??= [];
          if (!f.techs.includes(tech.id)) f.techs.push(tech.id);
          f.activeTech = globalThis.Rules.pickNextAutoTech(f);
          if (fid === me) note(`【科研突破】完成【${tech.name}】！${tech.desc}`, true);
        }
      }
    }

    // 宏观通胀与法案自然演进
    let dInfl = f.currency === 'wartime' ? 10 : f.currency === 'fabi' ? 2 : -1;
    if (f.taxRate === 'high') dInfl += 1;
    if (globalThis.DB.policies?.conscript?.options?.[f.policies?.conscript]?.infl) {
      dInfl += globalThis.DB.policies.conscript.options[f.policies.conscript].infl;
    }
    if (hasTech(s, fid, 'T_POL1')) dInfl -= 2;
    f.inflation = clip((f.inflation || 0) + dInfl, 0, 80);

    const pol = f.policies || {};
    const pr = globalThis.DB.policies?.regime?.options?.[pol.regime] || {};
    const pl = globalThis.DB.policies?.land?.options?.[pol.land] || {};
    const pp = globalThis.DB.policies?.press?.options?.[pol.press] || {};
    const pc = globalThis.DB.policies?.conscript?.options?.[pol.conscript] || {};
    f.stability = clip((f.stability || 60) + (pr.stab || 0) + (pl.stab || 0) + (pp.stab || 0) + (pc.stab || 0), 15, 100);
    f.legitimacy = clip((f.legitimacy || 50) + (pr.legit || 0) + (pp.legit || 0), 10, 100);
    f.nationalism = clip((f.nationalism || 50) + (pr.nat || 0) + (pl.nat || 0) + (pp.nat || 0) + (pc.nat || 0), 10, 100);
  }

  // 3. 在野延揽竞争
  for (const [pid, bidders] of E(offered)) {
    const p = s.people[pid];
    if (!p || !p.alive || p.faction_id) continue;
    const scored = bidders.map(fid => {
      const f = s.factions[fid];
      const sc = (f.nationalism || 50) * 0.4 + (f.legitimacy || 50) * 0.3 + globalThis.Rules.cabinetScore(input, fid, '宣传') * 4 + rnd('hire', pid, fid) * 28;
      return [fid, sc];
    }).sort((a, b) => b[1] - a[1]);
    const win = scored[0]?.[0];
    if (win) {
      p.faction_id = win; p.status = '在职'; p.role = '待任'; p.loyalty = p.ethos === '民族气节' ? 76 : 62;
      if (bidders.includes(me)) note(`延揽 · ${p.name}${win === me ? '应聘入幕，归我方任用！' : '婉拒本方，投奔' + facName(s, win)}`, win === me);
    }
  }

  // 4. 外交电报与列强互动
  const relAdd = (a, b, d) => {
    s.relations[a] ??= {}; s.relations[b] ??= {};
    s.relations[a][b] = clip((s.relations[a][b] || 0) + d, -100, 100);
    s.relations[b][a] = clip((s.relations[b][a] || 0) + d, -100, 100);
  };
  const pushTelegram = (from, to, action, text, reply) => {
    s.telegrams ??= [];
    s.telegrams.unshift({ t: s.t, from, to, action, text: text || '', reply: reply || '' });
    if (s.telegrams.length > 40) s.telegrams.length = 40;
  };

  for (const fid of allLive) {
    for (const o of book[fid].filter(x => x.kind === 'diplomacy')) {
      const tgt = o.to;
      if (o.action === '通电独立') {
        const oldLord = s.factions[fid].vassalOf;
        s.factions[fid].vassalOf = null;
        s.factions[fid].nationalism = Math.min(100, s.factions[fid].nationalism + 6);
        relAdd(fid, oldLord, -25);
        note(`【号外】${facName(s, fid)}发表通电，声明脱离${facName(s, oldLord)}节制，自立！`, true);
        pushTelegram(fid, oldLord, '通电独立', o.text || '兹声明即日起独立自治，不再接受节制。', '');
        continue;
      }
      const rel = s.relations?.[fid]?.[tgt] || 0;
      const acceptProb = clip(0.42 + rel * 0.006 + (s.factions[fid].legitimacy - 50) * 0.004, 0.12, 0.94);
      const ok = rnd('dip', fid, tgt, o.action) < acceptProb;

      if (o.action === '通电交好') {
        relAdd(fid, tgt, 14);
        if (fid === me || tgt === me) {
          const rep = `${facName(s, tgt)}复电致意，双方友好度提升（当前 ${s.relations[fid][tgt]}）。`;
          note(`电报 · ${facName(s, fid)}致${facName(s, tgt)}通电交好，${rep}`);
          pushTelegram(fid, tgt, '通电交好', o.text || '愿睦邻通好，共谋实业和平。', rep);
        }
      } else if (o.action === '采购外械') {
        const gearName = globalThis.DB.factionsMeta[tgt]?.gear;
        if (ok || rel >= 25) {
          if (gearName && !s.factions[fid].gearUnlocked.includes(gearName)) s.factions[fid].gearUnlocked.push(gearName);
          relAdd(fid, tgt, 8);
          if (fid === me) note(`军械协定 · ${facName(s, tgt)}允准售予【${gearName}】制式配额，可赴【军务】换装！`, true);
          pushTelegram(fid, tgt, '采购外械', o.text, `允准开放${gearName}采购配额。`);
        } else if (fid === me) note(`采购外械 · ${facName(s, tgt)}婉拒，建议先【通电交好】将友好度提至 25 以上`);
      } else if (o.action === '商请贷款') {
        if (ok) {
          const amt = s.factions[tgt].isForeign ? 5500 : 3200;
          s.factions[fid].silver += amt;
          if (!s.factions[tgt].isForeign) s.factions[tgt].silver = Math.max(0, s.factions[tgt].silver - amt);
          relAdd(fid, tgt, 5);
          if (fid === me) note(`财政贷款 · ${facName(s, tgt)}拨付银元 ${amt}！`, true);
        } else if (fid === me) note(`商请贷款 · ${facName(s, tgt)}以时局未稳婉拒`);
      } else if (o.action === '缔结停战') {
        if (ok) {
          (s.pacts[fid] ??= {})[tgt] = s.t + 3;
          (s.pacts[tgt] ??= {})[fid] = s.t + 3;
          if (fid === me || tgt === me) note(`停战协议 · ${facName(s, fid)}与${facName(s, tgt)}达成两季互不侵犯！`, true);
        } else if (fid === me) note(`缔结停战 · ${facName(s, tgt)}拒不签字`);
      } else if (o.action === '奉正朔附庸') {
        if (!s.factions[fid].isForeign && !s.factions[tgt].vassalOf) {
          s.factions[fid].vassalOf = tgt;
          relAdd(fid, tgt, 20);
          note(`通电奉正朔 · ${facName(s, fid)}归顺为${facName(s, tgt)}之附庸（按季上缴 15% 协饷）`, true);
        }
      } else if (o.action === '邀入统战') {
        if (ok && !s.factions[tgt].isForeign && tgt !== 'S_WANG') {
          s.unitedFront ??= [];
          if (!s.unitedFront.includes(fid)) s.unitedFront.push(fid);
          if (!s.unitedFront.includes(tgt)) s.unitedFront.push(tgt);
          relAdd(fid, tgt, 12);
          note(`统一战线 · ${facName(s, tgt)}应${facName(s, fid)}之邀加入抗日统战同盟！`, true);
        } else if (fid === me) note(`统战电函 · ${facName(s, tgt)}暂持观望`);
      } else if (o.action === '密电策反') {
        const p = s.people[o.pid];
        if (p && p.faction_id === tgt) {
          const defChance = clip((65 - p.loyalty) * 0.018 + (p.ethos === '妥协摇摆' ? 0.25 : p.ethos === '实利军阀' ? 0.1 : -0.1), 0.05, 0.85);
          if (rnd('subvert', fid, o.pid) < defChance) {
            p.faction_id = fid; p.loyalty = 64; p.role = '待任';
            const tf = s.factions[tgt];
            for (const k of K(tf.offices)) if (tf.offices[k] === p.id) delete tf.offices[k];
            for (const k of K(tf.governors)) if (tf.governors[k] === p.id) delete tf.governors[k];
            for (const u of V(s.units)) if (u.commander === p.id) u.commander = null;
            note(`【号外】密电奏效！${facName(s, tgt)}旗下${p.name}携密档通电倒戈，转投${facName(s, fid)}！`, true);
          } else {
            p.loyalty = Math.max(15, p.loyalty - 8);
            if (fid === me) note(`密电策反 · ${p.name}暂未应允，但已心生动摇（对方拥戴度 -8）`);
          }
        }
      }
    }
  }

  // 5. 行动面军事结算（5v5 交战正面，预备梯队支援）
  const loseSoldiers = (us, ratio) => {
    const { vanguard, reserve } = splitFrontage(s, us);
    const total = head(us);
    if (!total) return 0;
    const drop = round(total * clip(ratio, 0, 0.92));
    const applyGroup = (grp, amt) => {
      const gt = head(grp);
      if (!gt || !amt) return 0;
      let paid = 0, seen = 0;
      for (const u of grp) {
        seen += u.soldiers;
        const target = round(amt * seen / gt);
        const d = target - paid;
        u.soldiers = Math.max(0, u.soldiers - d);
        paid = target;
        fought.add(u.id);
      }
      return paid;
    };
    if (!reserve.length) return applyGroup(vanguard, drop);
    const vLoss = Math.min(head(vanguard), round(drop * 0.9));
    const rLoss = drop - vLoss;
    return applyGroup(vanguard, vLoss) + applyGroup(reserve, rLoss);
  };

  const fieldBattle = (a, b, key) => {
    const fa = splitFrontage(s, a), fb = splitFrontage(s, b);
    const p = winProb(frontPower(s, a), frontPower(s, b, true));
    const win = rnd('field', key) < p;
    const x = loseSoldiers(a, (win ? 0.08 : 0.24) + rnd('la', key) * 0.14);
    const y = loseSoldiers(b, (win ? 0.24 : 0.08) + rnd('lb', key) * 0.14);
    [...a, ...b].forEach(u => fielded.add(u.id));
    const tag = `${fa.vanguard.length}v${fb.vanguard.length}`;
    const resNote = (fa.reserve.length || fb.reserve.length) ? `（预备${fa.reserve.length}/${fb.reserve.length}）` : '';
    return { win, x, y, p, tag: `${tag}${resNote}` };
  };

  for (const m of marches) {
    for (const n of marches) {
      if (m.from !== n.to || m.to !== n.from || isFriendly(input, m.f, n.f) || m.stop || n.stop) continue;
      if (m.us.concat(n.us).some(u => fielded.has(u.id))) continue;
      const res = fieldBattle(m.us, n.us, `road:${[m.from, n.from].sort().join('-')}`);
      (res.win ? n : m).stop = true;
      note(`遭遇战(${res.tag}) · ${siteName(m.from)}—${siteName(n.from)}，${facName(s, m.f)}损 ${res.x}，${facName(s, n.f)}损 ${res.y}，${facName(s, res.win ? m.f : n.f)}胜`, m.f === me || n.f === me);
    }
  }

  const attacks = {}, rings = {}, displaced = [], blocked = new Set();
  for (const m of marches) {
    if (m.stop) continue;
    if (isFriendly(input, m.f, ownerOf(input, m.to))) {
      m.us.forEach(u => u.location = m.to);
      if (m.f === me) note(`调防 · ${head(m.us)} 人${m.rt === 'rail_express' ? '经干线战略铁运' : m.rt === 'rail' ? '乘铁路' : '抵'}${siteName(m.to)}`);
      continue;
    }
    m.us.forEach(u => u.location = null);
    (attacks[m.to] ??= {});
    const key = (ownerOf(input, m.to) === 'F_JP' && s.unitedFront?.includes(m.f)) ? 'UF' : m.f;
    (attacks[m.to][key] ??= []).push(m);
  }

  for (const [dest, groups] of E(attacks)) {
    const old = ownerOf(input, dest);
    const city = s.cities[dest];
    const oldRing = input.sieges?.[dest];
    for (const [key, ms] of E(groups)) {
      const us = ms.flatMap(m => m.us).filter(u => u.soldiers > 0);
      if (!us.length) continue;
      const relevant = ms.some(m => m.f === me) || old === me;
      if (city.owner !== old || rings[dest]) {
        if (relevant) note(`${siteName(dest)}已有先军抵临，本路折返`);
        continue;
      }
      const guards = garrison(s, dest);
      const mobileGuards = guards.filter(u => u.muster_turn !== s.t);
      const cont = !!oldRing && us.some(u => oldRing.units?.includes(u.id));
      const roundNo = cont ? oldRing.round + 1 : 1;
      const merit = cont ? { ...oldRing.merit } : {};
      const shares = () => Object.fromEntries([...new Set(us.map(u => u.faction_id))].map(f => [f, head(us.filter(u => u.faction_id === f)) / Math.max(1, head(us))]));
      const credit = (parts, dmg) => { for (const [f, w] of E(parts)) merit[f] = (merit[f] || 0) + w * dmg; };
      const topWinner = () => K(shares()).sort((a, b) => (merit[b] || 0) - (merit[a] || 0) || shares()[b] - shares()[a])[0];
      const sideStr = K(shares()).map(k => facName(s, k)).join('、');

      if (!cont && head(mobileGuards) > 0 && !us.concat(mobileGuards).some(u => fielded.has(u.id))) {
        const dp = 1 - winProb(frontPower(s, us), frontPower(s, mobileGuards, true));
        const thresh = s.factions[old]?.sortieThreshold ?? 0.45;
        if (dp > thresh) {
          const parts = shares(), r = fieldBattle(us, mobileGuards, `city:${dest}:${key}`);
          credit(parts, r.y);
          note(`野战(${r.tag}) · ${siteName(dest)}守军出城（估胜${round(dp * 100)}%），${sideStr}损 ${r.x}，守军损 ${r.y}，${r.win ? '攻方乘胜抵城' : '攻军受挫退回'}`, relevant);
          if (!r.win) continue;
        } else if (relevant) {
          note(`城防 · ${siteName(dest)}守军估胜${round(dp * 100)}%，凭工事闭城坚守`);
        }
      }

      let capture = !head(guards);
      if (!capture) {
        const wallBoost = 1 + (city.defense_bonus || 12) / 100;
        const ua = splitFrontage(s, us), gd = splitFrontage(s, guards);
        const ratio = frontPower(s, us, false, true) / Math.max(1, frontPower(s, guards, true, true) * wallBoost);
        const engBonus = us.some(u => u.attachments?.includes('工兵通信营')) ? 0.56 : 0.65;
        const capProb = 1 / (1 + ((2.1 / ratio) ** 2.8) * (engBonus ** (roundNo - 1)));
        capture = rnd('wall', dest, key) < capProb;
        const parts = shares();
        const x = loseSoldiers(us, (capture ? 0.06 : 0.13) + rnd('wa', dest, key) * 0.12);
        const y = loseSoldiers(guards, (capture ? 0.34 : 0.10) + rnd('wb', dest, key) * 0.15);
        credit(parts, y);
        if (!head(us)) capture = false; else if (!head(guards)) capture = true;
        const stays = !capture && head(us) > 0 && ratio >= (cont ? 1.0 : 1.35);
        note(`攻城战(${ua.vanguard.length}v${gd.vanguard.length}) · ${siteName(dest)}第${roundNo}季：${sideStr}损 ${x}，守军损 ${y}，${capture ? '城破易手！' : stays ? '留军围困' : '攻方暂退'}`, relevant || capture);
        if (stays) { rings[dest] = { by: topWinner(), units: us.map(u => u.id), round: roundNo, merit }; blocked.add(dest); }
      }

      if (capture) {
        const w = topWinner();
        city.owner = w;
        markCityChange(dest, old, w, '攻克');
        city.autonomy = Math.min(72, (city.autonomy || 20) + 28);
        if (old && s.factions[old]?.governors?.[dest]) delete s.factions[old].governors[dest];
        if (dest.startsWith('F') && !s.factions[w]?.isForeign) {
          s.factions[w].nationalism = Math.min(100, s.factions[w].nationalism + 12);
          s.factions[w].legitimacy = Math.min(100, s.factions[w].legitimacy + 10);
          note(`【号外】收复国门！${facName(s, w)}光复${siteName(dest)}，全国民气大振（+12）！`, true);
        } else if (old === 'F_JP' && !s.factions[w]?.isForeign) {
          s.factions[w].nationalism = Math.min(100, s.factions[w].nationalism + 6);
          note(`【捷报】${facName(s, w)}自日军手中克复${siteName(dest)}！`, true);
        } else {
          note(`【战报】${facName(s, w)}攻克${siteName(dest)}（地方自治度升至 ${city.autonomy}%）`, relevant || old === me || w === me);
        }
        for (const u of guards) { u.location = null; displaced.push([u, dest]); }
        us.forEach(u => u.location = dest);
      }
    }
  }

  for (const m of marches) for (const u of m.us) if (u.soldiers > 0 && !u.location) u.location = m.from;

  // 6. 领土归属、外国失地转纯外交铁律、本土势力覆灭判定
  for (const fid of K(s.factions)) {
    const f = s.factions[fid];
    if (f.offmapOnly) continue;
    const held = ownCities(s, fid);
    if (!held.includes(f.capital)) f.capital = held[0] || null;
    if (!held.length) {
      for (const u of V(s.units)) if (u.faction_id === fid) delete s.units[u.id];
      if (f.isForeign) {
        if (!f.footholdLost) {
          f.footholdLost = true;
          f.eliminated = false;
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
      note(`${f.name}重获驻华据点`);
    }
    if (!f.isForeign && held.length >= 45) {
      s.winner = fid;
      note(`【大结局】${f.name}光复并统一神州大部（控 ${held.length} 城），功成名就！`, true);
    }
  }

  // 7. 撤退安置 & 整训经验
  for (const u of V(s.units)) {
    if (u.soldiers <= 0) { delete s.units[u.id]; continue; }
    const fid = u.faction_id;
    const b = ownerOf(s, u.location);
    if (!b || !isFriendly(s, b, fid)) {
      const from = u.location || displaced.find(([x]) => x === u)?.[1];
      const fallback = (from && neighbors(from).find(c => ownerOf(s, c) === fid)) || ownCities(s, fid)[0];
      if (fallback) { u.location = fallback; if (fid === me) note(`撤守 · ${u.name}退至${siteName(fallback)}`); }
      else delete s.units[u.id];
    }
    if (fought.has(u.id)) u.xp = Math.min(100, u.xp + 4);
    if (trains.has(u.id) && !u.short && !fought.has(u.id) && !blocked.has(u.location)) {
      let gain = 6 + Math.floor(globalThis.Rules.cabinetScore(input, fid, '整编') * 0.8);
      if (hasTech(s, fid, 'T_MIL1')) gain = round(gain * 1.35);
      u.xp = Math.min(86, u.xp + gain);
    }
  }

  // 8. 派系忠奸分化与低拥戴易帜
  for (const fid of activeOnMap(s)) {
    const f = s.factions[fid];
    if (f.isForeign) continue;
    const sys = globalThis.DB.systems[f.system] || { nat_delta: 0 };
    f.nationalism = clip(f.nationalism + sys.nat_delta, 10, 100);
    const bal = globalThis.Rules.cliqueBalance(s, fid);
    const pressSafe = f.policies?.press === '新闻检查';

    for (const p of V(s.people)) {
      if (!p.alive || p.faction_id !== fid) continue;
      let dl = f.nationalism >= 65 ? 1 : (f.nationalism < 35 ? -2 : 0);
      if (ledger[fid]?.deficit > 0) dl -= 4;
      if (bal.state === 'balanced') dl += 2;
      if (bal.state === 'dominant' && !globalThis.Rules.isMainClique(f, p)) dl -= 2;
      if (!globalThis.Rules.isMainClique(f, p) && !hasTech(s, fid, 'T_POL3')) dl -= 1;
      p.loyalty = clip((p.loyalty || 60) + dl, 5, 100);
    }

    const held = ownCities(s, fid);
    if (held.length >= 3) {
      const rebelProb = pressSafe ? 0.20 : 0.35;
      for (const [cid, pid] of E(f.governors || {})) {
        const p = s.people[pid];
        if (!p || p.faction_id !== fid || cid === f.capital || p.loyalty >= 28) continue;
        if (rnd('rebel', fid, cid, pid) < rebelProb) {
          if (p.ethos === '妥协摇摆' && onMap(s, 'F_JP') && neighbors(cid).some(n => ownerOf(s, n) === 'F_JP')) {
            const flipTo = onMap(s, 'S_WANG') ? 'S_WANG' : 'F_JP';
            s.cities[cid].owner = flipTo;
            markCityChange(cid, fid, flipTo, '附逆');
            delete f.governors[cid];
            p.faction_id = flipTo; p.loyalty = 55; p.role = '附逆伪官';
            f.nationalism = Math.max(10, f.nationalism - 4);
            note(`【号外】派系叛变！${facName(s, fid)}驻${siteName(cid)}督办${p.name}通电附逆，投向${facName(s, flipTo)}！`, true);
          } else {
            const alt = neighbors(cid).map(n => ownerOf(s, n)).find(k => k && k !== fid && !s.factions[k]?.isForeign && !s.factions[k]?.eliminated);
            if (alt) {
              s.cities[cid].owner = alt;
              markCityChange(cid, fid, alt, '易帜');
              delete f.governors[cid];
              p.faction_id = alt; p.loyalty = 62; p.role = siteName(cid) + '督办';
              note(`【号外】忠奸分化！${p.name}因派系失和通电易帜，率${siteName(cid)}归附${facName(s, alt)}！`, true);
            }
          }
          break;
        }
      }
    }
  }

  // 9. 更新围城与城市兵役/自治恢复
  for (const [dest, ring] of E(rings)) {
    ring.units = ring.units.filter(id => s.units[id] && roadBetween(s.units[id].location, dest) && !isFriendly(s, ownerOf(s, dest), s.units[id].faction_id));
    if (!ring.units.length) delete rings[dest];
  }
  s.sieges = rings;
  for (const [cid, c] of E(s.cities)) {
    if (s.sieges[cid]) continue;
    const f = s.factions[c.owner];
    const sys = globalThis.DB.systems[f?.system] || { reserve: 1 };
    const pol = f?.policies || {};
    const resMult = (globalThis.DB.policies?.regime?.options?.[pol.regime]?.res || 1) *
                    (globalThis.DB.policies?.land?.options?.[pol.land]?.res || 1) *
                    (globalThis.DB.policies?.conscript?.options?.[pol.conscript]?.res || 1) *
                    (hasTech(s, c.owner, 'T_POL4') ? 1.3 : 1);
    const add = round(c.reserve_cap * 0.055 * sys.reserve * resMult);
    c.reserve = Math.min(c.reserve_cap, (c.reserve || 0) + add);
    const autoDrop = 1 + Math.abs(globalThis.DB.policies?.regime?.options?.[pol.regime]?.auto || 0) + Math.abs(globalThis.DB.policies?.land?.options?.[pol.land]?.auto || 0);
    if (c.autonomy > 10 && f && !f.isForeign) c.autonomy = Math.max(10, c.autonomy - Math.min(3, autoDrop));
  }
  for (const fid of activeOnMap(s)) {
    s.factions[fid].reserve = ownCities(s, fid).reduce((a, cid) => a + (s.cities[cid].reserve || 0), 0);
  }

  // 10. 季初总账 & 推进时间
  if (ledger[me]) {
    const lm = ledger[me];
    report.unshift(`财政总账 · 期初 ${lm.start}，实收 ${lm.income}（含铁运 ${lm.railIncome}），支出 ${lm.upkeep}，科研 +${lm.rp} RP，通胀 ${s.factions[me].inflation}%，结余 ${s.factions[me].silver} 银元`);
  }
  s.t += 1;
  report.push(...globalThis.Rules.openTalent(s));

  s.worldBook ??= [];
  if (highlights.length) {
    s.worldBook.unshift(`[${globalThis.DB.shortDate(s.t - 1)}] ${highlights[0]}`);
    if (s.worldBook.length > 24) s.worldBook.length = 24;
  }

  // 11. AI 内政、补员、升级编制、加装机枪/火炮、修筑铁路
  for (const fid of activeOnMap(s)) {
    if (fid === me || Object.prototype.hasOwnProperty.call(overrides, fid)) continue;
    const f = s.factions[fid];
    if (f.silver > 5500) {
      const targetCity = ownCities(s, fid).sort((a, b) => (s.cities[b].autonomy || 0) - (s.cities[a].autonomy || 0))[0];
      if (targetCity && s.cities[targetCity].autonomy > 28) globalThis.Rules.reformCity(s, fid, targetCity, 'integrate');
      else if (targetCity && s.cities[targetCity].industry < 3 && f.silver > 7000) globalThis.Rules.reformCity(s, fid, targetCity, 'industry');
    }
    if (f.silver > 8500) {
      for (const a of ownCities(s, fid)) {
        const b = neighbors(a).find(n => ownCities(s, fid).includes(n) && globalThis.Rules.railLevel(s, a, n) < 2 && !globalThis.Rules.canBuildRail(s, fid, a, n));
        if (b && f.silver >= globalThis.Rules.railCost(s, fid, a, b) + 3000) {
          globalThis.Rules.buildRail(s, fid, a, b);
          break;
        }
      }
    }
    for (const u of ownUnits(s, fid)) {
      if (u.soldiers < u.capacity * 0.8) {
        const add = Math.min(globalThis.Rules.reinforceMax(s, fid, u.id, true), 1500);
        if (add >= 200) globalThis.Rules.reinforceUnit(s, fid, u.id, add);
      }
      if ((u.tier || 2) < 3 && f.silver > 6500 && !globalThis.Rules.upgradeUnit(s, fid, u.id)) continue;
      if ((u.attachments?.length || 0) < (globalThis.Rules.UNIT_TIERS[u.tier || 2]?.slots || 1) && f.silver > 5000) {
        globalThis.Rules.equipUnit(s, fid, u.id, u.attachments?.length || 0, '重机枪连');
      }
    }
  }

  return { state: s, report, highlights, ledger, changedCities };
}

globalThis.Kernel = Object.freeze({
  COMBAT_WIDTH,
  roadBetween,
  neighbors,
  reachableTargets,
  isFriendly,
  hasPact,
  splitFrontage,
  forcePower,
  frontPower,
  odds,
  budget,
  hireLimit,
  validate,
  plan,
  resolve,
});
})();
