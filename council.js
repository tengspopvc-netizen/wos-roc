/* WORLD OS · 民国沙盘 (WOS-ROC V1) 参谋核与独立 Subagent 视野裁剪器
   核心理念：每个小问题直接给出“简单最优解”，离线推演近似大模型参议；
   同时提供严格单势力隔离的 viewOf(s, fid) 与多 Subagent 议策包导出。 */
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

  // 策一：政务整编与实业（简单最优解：高自治先削藩，否则升实业）
  const govPlan = { title: '政务最优策', text: '各城秩序井然，暂留银元备战。', ops: [], orders: [] };
  const highAuto = held.filter(c => !s.sieges?.[c] && s.cities[c].autonomy > 20)
    .sort((a, b) => s.cities[b].autonomy - s.cities[a].autonomy)[0];
  const lowInd = held.filter(c => !s.sieges?.[c] && s.cities[c].industry < 3)
    .sort((a, b) => (globalThis.DB.sites[b].is_hub ? 1 : 0) - (globalThis.DB.sites[a].is_hub ? 1 : 0))[0];
  if (highAuto && f.silver >= 1800) {
    govPlan.text = `${siteName(highAuto)}自治度高达 ${s.cities[highAuto].autonomy}%，宜先行【削藩整编】（耗 1,800 银元）以充实税源。`;
    govPlan.ops.push({ kind: 'reform', city: highAuto, action: 'integrate' });
  } else if (lowInd && f.silver >= 3800) {
    const cost = Math.round((s.cities[lowInd].industry === 1 ? 3600 : 6200) * (globalThis.DB.systems[f.system]?.ind_cost || 1));
    if (f.silver >= cost) {
      govPlan.text = `${siteName(lowInd)}实业仅 ${s.cities[lowInd].industry} 级，宜【兴办实业】（耗 ${fmt(cost)} 银元）提升财税与军工配额。`;
      govPlan.ops.push({ kind: 'reform', city: lowInd, action: 'industry' });
    }
  }

  // 策二：人事派系与延揽（简单最优解：优先安抚拥戴度 <45 的掌兵/督办异派，其次延揽在野名士）
  const hrPlan = { title: '人事派系策', text: '派系暂时稳固，可留意在野名士动向。', ops: [], orders: [] };
  const shaky = V(s.people).filter(p => p.alive && p.faction_id === me && p.loyalty < 45 && globalThis.Rules.post(s, me, p.id))
    .sort((a, b) => a.loyalty - b.loyalty)[0];
  const pool = globalThis.Rules.eligiblePool(s);
  if (shaky && f.silver >= 1200) {
    hrPlan.text = `预警！${shaky.name}（${shaky.clique}·${shaky.ethos}）拥戴度仅 ${shaky.loyalty}，有通电异动风险，宜立即【拨饷安抚】（耗 1,200 银元）。`;
    hrPlan.ops.push({ kind: 'pacify', pid: shaky.id });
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

  // 策三：军略与列强外交（简单最优解：高胜率出击 > 援救围城 > 整训低练度主力 > 列强交好购械）
  const milPlan = { title: '军略外交策', text: '各部就地戒备，积蓄兵力与外械配额。', ops: [], orders: [] };
  let bestAttack = null;
  for (const cid of held) {
    if (s.sieges?.[cid]) continue;
    const grp = myUnits.filter(u => u.location === cid && u.commander && u.muster_turn !== s.t).sort((a, b) => b.soldiers - a.soldiers);
    if (!grp.length) continue;
    const mobile = grp.slice();
    const nbs = globalThis.Kernel.neighbors(cid);
    const hasEnemyNb = nbs.some(k => !globalThis.Kernel.isFriendly(s, me, s.cities[k].owner));
    if (mobile.length > 1 && hasEnemyNb) mobile.pop();
    for (const dest of nbs) {
      const bo = s.cities[dest].owner;
      if (globalThis.Kernel.isFriendly(s, me, bo) || globalThis.Kernel.hasPact(s, me, bo)) continue;
      if (dest.startsWith('F') && f.nationalism < 75) continue;
      const order = { kind: 'march', from: cid, to: dest, units: mobile.map(u => u.id) };
      if (globalThis.Kernel.validate(s, me, order)) continue;
      const p = globalThis.Kernel.odds(s, cid, dest, me, order.units);
      if (p >= 0.65 && (!bestAttack || p > bestAttack.p)) {
        bestAttack = { order, p, rt: globalThis.Kernel.roadBetween(cid, dest)?.[2] || 'road' };
      }
    }
  }
  if (bestAttack && f.silver + baseBudget.net > 0) {
    const o = bestAttack.order;
    const via = bestAttack.rt === 'rail' ? '经铁路快速' : bestAttack.rt === 'sea' ? '航海' : '循陆路';
    milPlan.text = `自${siteName(o.from)}${via}进取${siteName(o.to)}，预计野战胜率 ${pct(bestAttack.p)}，可一举扩张。`;
    milPlan.orders.push(o);
  } else {
    const weakUnit = myUnits.filter(u => u.xp < 70 && !globalThis.Kernel.validate(s, me, { kind: 'train', units: [u.id] }))
      .sort((a, b) => a.xp - b.xp)[0];
    if (weakUnit) {
      milPlan.text = `${weakUnit.name}（${siteName(weakUnit.location)}）熟练仅 ${weakUnit.xp}（${globalThis.Rules.grade(weakUnit.xp)}），宜就地整训备战。`;
      milPlan.orders.push({ kind: 'train', units: [weakUnit.id] });
    } else if (!f.gearUnlocked?.length) {
      milPlan.text = '本方尚无外械制式配额，建议拍发外交电报至【美/德/苏/英】交好购械。';
      milPlan.orders.push({ kind: 'diplomacy', to: 'F_US', action: '通电交好', text: '盼与贵国建立通商与技术互惠。' });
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
  const shaky = V(s.people).filter(p => p.alive && p.faction_id === me && p.loyalty < 48);
  const p = plans(s);
  const pname = role => s.people[f.offices?.[role]]?.name || '代理幕僚';

  const lines = [
    { role: '财政总长', name: pname('财政总长'), text: `库藏 ${fmt(f.silver)} 银元；本季预收 ${fmt(b.income)}，军饷支出 ${fmt(b.upkeep)}，净余 ${b.net >= 0 ? '+' : ''}${fmt(b.net)}。${b.net < 0 ? '入不敷出，须防欠饷哗变！' : '银根尚稳。'}` },
    { role: '实业总长', name: pname('实业总长'), text: `当前军工产能 ${ind}，已解锁外械：${f.gearUnlocked?.length ? f.gearUnlocked.join('、') : '暂无（待建交购械）'}。${p[0].text}` },
    { role: '内政总长', name: pname('内政总长'), text: `现行【${f.system}】，全境民气 ${f.nationalism}、法统 ${f.legitimacy}。${shaky.length ? `注意派系预警：${shaky.map(x => `${x.name}(拥戴${x.loyalty})`).join('、')} 心存疑虑。` : '党内派系尚称团结。'}` },
    { role: '外交总长', name: pname('外交总长'), text: `外邦对峙中，美国为无地纯外交席位，其余驻华列强若失尽据点亦转为纯外交。建议拉拢美、苏、德获取贷款与制式军械。` },
    { role: '参谋总长', name: pname('参谋总长'), text: `${question ? `谨就「${question.slice(0, 48)}」呈议：` : ''}实控 ${held.length} 城、驻军 ${myUnits.length} 部（${fmt(myUnits.reduce((a, u) => a + u.soldiers, 0))} 人）。${p[2].text}` },
  ];
  return lines;
}

// 严格单势力隔离视野构造器（绝不包含其他势力未公开命令）
function viewOf(s, fid) {
  const f = s.factions[fid];
  if (!f) return null;
  const held = K(s.cities).filter(c => s.cities[c].owner === fid);
  const myUnits = V(s.units).filter(u => u.faction_id === fid && u.soldiers > 0);
  const borderSet = new Set(held.flatMap(c => globalThis.Kernel.neighbors(c)));
  const visibleSites = [...new Set([...held, ...borderSet])];
  return {
    fid,
    name: f.name,
    t: s.t,
    date: globalThis.DB.formatDate(s.t),
    system: f.system,
    doctrine: f.doctrine,
    isForeign: !!f.isForeign,
    pureDiplomacy: !!f.offmapOnly || !!f.footholdLost,
    silver: f.silver,
    nationalism: f.nationalism,
    legitimacy: f.legitimacy,
    vassalOf: f.vassalOf,
    gearUnlocked: f.gearUnlocked,
    worldBook: (s.worldBook || []).slice(0, 8),
    ownCities: held.map(c => ({ id: c, name: siteName(c), autonomy: s.cities[c].autonomy, industry: s.cities[c].industry, reserve: s.cities[c].reserve })),
    ownUnits: myUnits.map(u => ({ id: u.id, name: u.name, location: u.location, soldiers: u.soldiers, xp: u.xp, gear: u.attachments, commander: s.people[u.commander]?.name || null, adjacent: globalThis.Kernel.neighbors(u.location) })),
    visibleBoard: visibleSites.map(c => ({ id: c, name: siteName(c), owner: s.cities[c].owner, ownerName: s.factions[s.cities[c].owner]?.name, estSoldiers: V(s.units).filter(u => u.location === c).reduce((a, u) => a + u.soldiers, 0) })),
    relations: s.relations?.[fid] || {},
    recentTelegrams: (s.telegrams || []).filter(m => m.from === fid || m.to === fid).slice(0, 6),
    hiringPool: f.isForeign ? [] : globalThis.Rules.eligiblePool(s).slice(0, 12).map(p => ({ id: p.id, name: p.name, clique: p.clique, ethos: p.ethos, slots: p.slots })),
  };
}

// 导出供 Google Drive + 桌面 Antigravity / ChatGPT / 手机 Gemini 拉起“每势力一个独立 Subagent”的任务包
function exportSubagentPack(s) {
  const activeFids = K(s.factions).filter(fid => fid !== s.me && !s.factions[fid].eliminated);
  return {
    schema: 'wos-roc-subagent-pack-v1',
    date: globalThis.DB.formatDate(s.t),
    t: s.t,
    instructions: '请为 tasks 中的每一个势力分别拉起独立 Subagent（互不共享其他势力的决策），根据其 view 拟定本季合法命令 JSON，汇总成 { "<fid>": [orders...] } 回填导入游戏。',
    tasks: activeFids.map(fid => ({
      fid,
      name: s.factions[fid].name,
      role: s.factions[fid].isForeign ? '列强公使/指挥官' : '中国军政首脑',
      pureDiplomacy: !!s.factions[fid].offmapOnly || !!s.factions[fid].footholdLost,
      view: viewOf(s, fid),
    })),
  };
}

globalThis.Council = Object.freeze({ plans, meet, viewOf, exportSubagentPack });
})();
