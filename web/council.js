/* WORLD OS · 民国沙盘 (WOS-ROC v0.2) 参谋核与独立 Subagent 视野裁剪器
   覆盖政经筑路、科研攻关、派系安抚、四阶整编、5v5军略与单势力隔离视野。 */
(() => {
'use strict';

const V = o => Object.values(o || {});
const K = o => Object.keys(o || {});
const fmt = n => Math.round(n || 0).toLocaleString('zh-CN');
const pct = p => p > 0.99 ? '逾99%' : p < 0.01 ? '不足1%' : Math.round(p * 100) + '%';
const siteName = k => globalThis.DB.sites[k]?.name || k;

function plans(s) {
  const me = s.me;
  const f = s.factions[me];
  if (!f || f.eliminated) return [];
  const held = K(s.cities).filter(c => s.cities[c].owner === me);
  const myUnits = V(s.units).filter(u => u.faction_id === me && u.soldiers > 0);
  const baseBudget = globalThis.Kernel.budget(s, me);

  // 策一：政经与铁道实业最优策
  const govPlan = { title: '政经铁道策', text: '财政与路网运转平稳，暂留银元备战。', ops: [], orders: [] };
  const highAuto = held.filter(c => !s.sieges?.[c] && s.cities[c].autonomy > 22)
    .sort((a, b) => s.cities[b].autonomy - s.cities[a].autonomy)[0];
  let railPair = null;
  for (const a of held) {
    for (const b of globalThis.Kernel.neighbors(a)) {
      if (s.cities[b]?.owner !== me) continue;
      if (globalThis.Rules.railLevel(s, a, b) < 2 && !globalThis.Rules.canBuildRail(s, me, a, b)) {
        const c = globalThis.Rules.railCost(s, me, a, b);
        if (f.silver >= c + 1500 && (!railPair || c < railPair.cost)) railPair = { a, b, cost: c, nextLv: globalThis.Rules.railLevel(s, a, b) + 1 };
      }
    }
  }
  const lowInd = held.filter(c => !s.sieges?.[c] && s.cities[c].industry < 3)
    .sort((a, b) => (globalThis.DB.sites[b].is_hub ? 1 : 0) - (globalThis.DB.sites[a].is_hub ? 1 : 0))[0];

  if ((f.inflation || 0) >= 22 && (f.debt || 0) >= 5000 && f.silver >= 5000) {
    govPlan.text = `通胀高达 ${f.inflation}%，宜立即【偿债平准】（耗 5,000 银元，通胀 -9%、稳定 +3）。`;
    govPlan.ops.push({ kind: 'repayBond' });
  } else if (highAuto && f.silver >= 1800) {
    govPlan.text = `${siteName(highAuto)}自治度高达 ${s.cities[highAuto].autonomy}%，宜先行【削藩整编】充实实收税源。`;
    govPlan.ops.push({ kind: 'reform', city: highAuto, action: 'integrate' });
  } else if (railPair) {
    govPlan.text = `打通${siteName(railPair.a)}—${siteName(railPair.b)} ${railPair.nextLv}级铁路（耗 ${fmt(railPair.cost)} 银元），省饷且可战略铁运。`;
    govPlan.ops.push({ kind: 'rail', a: railPair.a, b: railPair.b });
  } else if (lowInd && f.silver >= 3800) {
    const cost = Math.round((s.cities[lowInd].industry === 1 ? 3600 : 6200) * (globalThis.DB.systems[f.system]?.ind_cost || 1));
    if (f.silver >= cost) {
      govPlan.text = `${siteName(lowInd)}实业仅 ${s.cities[lowInd].industry} 级，宜【兴办实业】（耗 ${fmt(cost)} 银元）扩充科研与军工产能。`;
      govPlan.ops.push({ kind: 'reform', city: lowInd, action: 'industry' });
    }
  }

  // 策二：人事派系与科研攻关策
  const hrPlan = { title: '派系科研策', text: '派系稳固，科技按部就班推进中。', ops: [], orders: [] };
  const shaky = V(s.people).filter(p => p.alive && p.faction_id === me && p.loyalty < 45 && globalThis.Rules.post(s, me, p.id))
    .sort((a, b) => a.loyalty - b.loyalty)[0];
  const pool = globalThis.Rules.eligiblePool(s);
  const curTech = globalThis.DB.techs.find(x => x.id === f.activeTech);
  if (shaky && f.silver >= 1200) {
    hrPlan.text = `预警！${shaky.name}（${shaky.clique}·${shaky.ethos}）拥戴度仅 ${shaky.loyalty}，宜立即【拨饷安抚】。`;
    hrPlan.ops.push({ kind: 'pacify', pid: shaky.id });
  } else if (curTech && f.techBoostTurn !== s.t && f.silver >= 4800 && (curTech.cost - (f.techProg || 0)) <= 24) {
    hrPlan.text = `【${curTech.name}】临近突破，可【特批攻关】(+22 RP) 提前完研！`;
    hrPlan.ops.push({ kind: 'boostTech' });
  } else if (pool.length) {
    const best = pool.slice().sort((a, b) =>
      Object.values(b.slots).reduce((x, y) => x + y, 0) - Object.values(a.slots).reduce((x, y) => x + y, 0)
    )[0];
    if (best) {
      const topSlot = Object.entries(best.slots).sort((a, b) => b[1] - a[1])[0];
      hrPlan.text = `在野名士【${best.name}】（${best.clique}，${topSlot[0]} ${topSlot[1]}）尚未归属，宜发函延揽入幕。`;
      hrPlan.orders.push({ kind: 'hire', pid: best.id });
    }
  }

  // 策三：军略、整编与外交策
  const milPlan = { title: '军略外交策', text: '各部就地戒备，积蓄兵力与军械配额。', ops: [], orders: [] };
  let bestAttack = null;
  for (const cid of held) {
    if (s.sieges?.[cid]) continue;
    const grp = myUnits.filter(u => u.location === cid && u.commander && u.muster_turn !== s.t).sort((a, b) => b.soldiers - a.soldiers);
    if (!grp.length) continue;
    const mobile = grp.slice(0, Math.min(grp.length, 5));
    const nbs = globalThis.Kernel.neighbors(cid);
    const hasEnemyNb = nbs.some(k => !globalThis.Kernel.isFriendly(s, me, s.cities[k].owner));
    if (mobile.length > 1 && mobile.length === grp.length && hasEnemyNb) mobile.pop();
    for (const dest of nbs) {
      const bo = s.cities[dest].owner;
      if (globalThis.Kernel.isFriendly(s, me, bo) || globalThis.Kernel.hasPact(s, me, bo)) continue;
      if (dest.startsWith('F') && f.nationalism < 75) continue;
      const order = { kind: 'march', from: cid, to: dest, units: mobile.map(u => u.id) };
      if (globalThis.Kernel.validate(s, me, order)) continue;
      const p = globalThis.Kernel.odds(s, cid, dest, me, order.units);
      if (p >= 0.65 && (!bestAttack || p > bestAttack.p)) {
        bestAttack = { order, p, lv: globalThis.Rules.railLevel(s, cid, dest) };
      }
    }
  }
  if (bestAttack && f.silver + baseBudget.net > 0) {
    const o = bestAttack.order;
    const via = bestAttack.lv > 0 ? `经${bestAttack.lv}级铁路` : bestAttack.lv === -1 ? '航海' : '循陆路';
    milPlan.text = `自${siteName(o.from)}${via}进取${siteName(o.to)}（${o.units.length}部出击），预计野战胜率 ${pct(bestAttack.p)}。`;
    milPlan.orders.push(o);
  } else {
    const upgradable = myUnits.find(u => {
      const tr = u.tier || 2;
      const req = tr === 2 && f.techs?.includes('T_MIL3') ? 36 : (globalThis.Rules.UNIT_TIERS[tr]?.reqXp || 999);
      return tr < 3 && u.xp >= req && f.silver >= (globalThis.Rules.UNIT_TIERS[tr]?.upCost || 99999);
    });
    const weakUnit = myUnits.filter(u => u.xp < 70 && !globalThis.Kernel.validate(s, me, { kind: 'train', units: [u.id] }))
      .sort((a, b) => a.xp - b.xp)[0];
    if (upgradable) {
      const nextName = globalThis.Rules.UNIT_TIERS[(upgradable.tier || 2) + 1].name;
      milPlan.text = `${upgradable.name}熟练已达标，宜【晋升建制】为【${nextName}】，扩大满编与加装槽。`;
      milPlan.ops.push({ kind: 'upgradeUnit', uid: upgradable.id });
    } else if (weakUnit) {
      milPlan.text = `${weakUnit.name}（${siteName(weakUnit.location)}）熟练仅 ${weakUnit.xp}，宜就地整训备战。`;
      milPlan.orders.push({ kind: 'train', units: [weakUnit.id] });
    } else if (!f.gearUnlocked?.length) {
      milPlan.text = '本方尚无外械制式配额，建议拍发电报至【美/德/苏/英】交好购械。';
      milPlan.orders.push({ kind: 'diplomacy', to: 'F_DE', action: '通电交好', text: '盼与贵国建立通商与军工技术互惠。' });
    }
  }
  return [govPlan, hrPlan, milPlan];
}

function meet(s, question = '') {
  const me = s.me;
  const f = s.factions[me];
  const held = K(s.cities).filter(c => s.cities[c].owner === me);
  const myUnits = V(s.units).filter(u => u.faction_id === me && u.soldiers > 0);
  const b = globalThis.Kernel.budget(s, me);
  const ind = globalThis.Rules.industrialPower(s, me);
  const bal = globalThis.Rules.cliqueBalance(s, me);
  const shaky = V(s.people).filter(p => p.alive && p.faction_id === me && p.loyalty < 48);
  const p = plans(s);
  const pname = role => s.people[f.offices?.[role]]?.name || '代理幕僚';
  const pidOf = role => f.offices?.[role] || null;
  const curTech = globalThis.DB.techs.find(x => x.id === f.activeTech);

  return [
    { role: '财政总长', pid: pidOf('财政总长'), name: pname('财政总长'), text: `库藏 ${fmt(f.silver)} 银元；预收 ${fmt(b.income)}（铁运 ${fmt(b.railIncome)}），总支出 ${fmt(b.upkeep)}，通胀 ${f.inflation || 0}%，公债 ${fmt(f.debt || 0)}。${b.net < 0 ? '入不敷出，须防欠饷或适度发行公债！' : '银根尚稳。'}` },
    { role: '实业总长', pid: pidOf('实业总长'), name: pname('实业总长'), text: `军工产能 ${ind}，科研 +${b.rp} RP/季，在研【${curTech?.name || '全部完研'}】。${p[0].text}` },
    { role: '内政总长', pid: pidOf('内政总长'), name: pname('内政总长'), text: `现行【${f.system}】· 派系格局【${bal.label}】，民气 ${f.nationalism}、法统 ${f.legitimacy}、稳定 ${f.stability}。${shaky.length ? `警戒：${shaky.slice(0, 4).map(x => `${x.name}(${x.loyalty})`).join('、')} 拥戴偏低。` : '党内尚称团结。'}` },
    { role: '外交总长', pid: pidOf('外交总长'), name: pname('外交总长'), text: `美利坚及失地外邦维持纯外交席位，可随时电报交好购械与借贷。建议兼顾德、苏、美三线获取军械与财政支持。` },
    { role: '参谋总长', pid: pidOf('参谋总长'), name: pname('参谋总长'), text: `${question ? `谨就「${question.slice(0, 48)}」呈议：` : ''}实控 ${held.length} 城、编成 ${myUnits.length}/${globalThis.Rules.unitCap(s, me)} 部（交战正面 5v5）。${p[2].text}` },
  ];
}

function viewOf(s, fid) {
  const f = s.factions[fid];
  if (!f) return null;
  const held = K(s.cities).filter(c => s.cities[c].owner === fid);
  const myUnits = V(s.units).filter(u => u.faction_id === fid && u.soldiers > 0);
  const borderSet = new Set(held.flatMap(c => globalThis.Kernel.neighbors(c)));
  const visibleSites = [...new Set([...held, ...borderSet])];
  return {
    fid, name: f.name, t: s.t, date: globalThis.DB.formatDate(s.t),
    system: f.system, doctrine: f.doctrine, isForeign: !!f.isForeign,
    pureDiplomacy: !!f.offmapOnly || !!f.footholdLost,
    silver: f.silver, inflation: f.inflation || 0, debt: f.debt || 0,
    nationalism: f.nationalism, legitimacy: f.legitimacy, stability: f.stability,
    vassalOf: f.vassalOf, gearUnlocked: f.gearUnlocked, techs: f.techs || [],
    unitCount: myUnits.length, unitCap: globalThis.Rules.unitCap(s, fid),
    worldBook: (s.worldBook || []).slice(0, 8),
    ownCities: held.map(c => ({ id: c, name: siteName(c), autonomy: s.cities[c].autonomy, industry: s.cities[c].industry, reserve: s.cities[c].reserve })),
    ownUnits: myUnits.map(u => ({ id: u.id, name: u.name, tier: u.tier || 2, homeCity: u.homeCity, location: u.location, soldiers: u.soldiers, xp: u.xp, doctrineGear: u.doctrineGear || null, gear: u.attachments, commander: s.people[u.commander]?.name || null, adjacent: globalThis.Kernel.neighbors(u.location) })),
    visibleBoard: visibleSites.map(c => ({ id: c, name: siteName(c), owner: s.cities[c].owner, ownerName: s.factions[s.cities[c].owner]?.name, estSoldiers: V(s.units).filter(u => u.location === c).reduce((a, u) => a + u.soldiers, 0) })),
    relations: s.relations?.[fid] || {},
    recentTelegrams: (s.telegrams || []).filter(m => m.from === fid || m.to === fid).slice(0, 6),
    hiringPool: f.isForeign ? [] : globalThis.Rules.eligiblePool(s).slice(0, 12).map(p => ({ id: p.id, name: p.name, clique: p.clique, ethos: p.ethos, slots: p.slots })),
  };
}

function exportSubagentPack(s) {
  const activeFids = K(s.factions).filter(fid => fid !== s.me && !s.factions[fid].eliminated);
  return {
    schema: 'wos-roc-subagent-pack-v2',
    date: globalThis.DB.formatDate(s.t), t: s.t,
    instructions: '请为 tasks 中的每一个势力分别拉起独立 Subagent（互不共享其他势力的决策），根据其 view 拟定本季合法命令 JSON，汇总成 { "<fid>": [orders...] } 回填导入游戏。',
    tasks: activeFids.map(fid => ({
      fid, name: s.factions[fid].name,
      role: s.factions[fid].isForeign ? '列强公使/指挥官' : '中国军政首脑',
      pureDiplomacy: !!s.factions[fid].offmapOnly || !!s.factions[fid].footholdLost,
      view: viewOf(s, fid),
    })),
  };
}

globalThis.Council = Object.freeze({ plans, meet, viewOf, exportSubagentPack });
})();
