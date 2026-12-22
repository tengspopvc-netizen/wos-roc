/* WORLD OS · 民国沙盘 (WOS-ROC v2.0) 参谋核与独立 Subagent 视野裁剪器 */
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

  // 策一：政经与派系稳盘策
  const govPlan = { title: '政局稳盘策', text: '各派系态度与财税尚稳，宜统筹实业筑路。', ops: [], orders: [] };
  const crisisW = (f.wings || []).slice().sort((a, b) => a.mood - b.mood)[0];
  const lowInd = held.filter(c => !s.sieges?.[c] && s.cities[c].industry < 3)
    .sort((a, b) => (globalThis.DB.sites[b].is_hub ? 1 : 0) - (globalThis.DB.sites[a].is_hub ? 1 : 0))[0];
  if (crisisW && crisisW.mood < 42 && f.silver >= 1200) {
    const ld = globalThis.Rules.wingSummary(s, me).find(w => w.id === crisisW.id)?.leaders?.[0];
    govPlan.text = `预警：【${crisisW.name}】态度仅 ${crisisW.mood}，宜先拨饷笼络${ld?.name || '代表人物'}稳住局势。`;
    if (ld) govPlan.ops.push({ kind: 'bribe', pid: ld.id });
  } else if ((f.inflation || 0) >= 20 && (f.debt || 0) >= 5000 && f.silver >= 5000) {
    govPlan.text = `通胀高达 ${f.inflation}%，宜立即【偿债平准】（耗 5,000 银元）。`;
    govPlan.ops.push({ kind: 'repayBond' });
  } else if (lowInd && f.silver >= 3500) {
    govPlan.text = `扩建【${siteName(lowInd)}】实业等级，提高商税与常规军械季产。`;
    govPlan.ops.push({ kind: 'reform', city: lowInd, action: 'industry' });
  }

  // 策二：军工与国家工程策
  const engPlan = { title: '军工工程策', text: '军械与国家工程按部就班推进中。', ops: [], orders: [] };
  const shortU = myUnits.find(u => (u.eqRatio ?? 1) < 0.85);
  if ((f.arms || 0) < 35 && f.silver >= 1500) {
    engPlan.text = `常规军械仅余 ${f.arms || 0} 套，宜急购 30 套防前线缺械。`;
    engPlan.ops.push({ kind: 'buyArms', armsKind: 'arms' });
  } else if (shortU && (f.arms || 0) >= 10) {
    engPlan.text = `【${shortU.name}】齐装率仅 ${Math.round((shortU.eqRatio || 1) * 100)}%，宜立即补械整备。`;
    engPlan.ops.push({ kind: 'resupply', uid: shortU.id });
  } else if ((f.activeProjects?.length || 0) < 2) {
    const pickProj = (globalThis.DB.projects || []).find(p => !globalThis.Rules.canStartProject(s, me, p.id));
    if (pickProj) {
      engPlan.text = `国库充裕，建议立即立项推进【${pickProj.name}】（${pickProj.dur}季）。`;
      engPlan.ops.push({ kind: 'startProj', pid: pickProj.id });
    }
  }

  // 策三：军略推进策
  const milPlan = { title: '军略出击策', text: '各部就地戒备，积蓄兵力与重炮外械。', ops: [], orders: [] };
  let bestAttack = null;
  for (const cid of held) {
    if (s.sieges?.[cid]) continue;
    const grp = myUnits.filter(u => u.location === cid && u.muster_turn !== s.t).sort((a, b) => b.soldiers - a.soldiers);
    if (!grp.length) continue;
    const mobile = grp.slice(0, Math.min(grp.length, 5));
    for (const dest of globalThis.Kernel.neighbors(cid)) {
      const bo = s.cities[dest].owner;
      if (globalThis.Kernel.isFriendly(s, me, bo) || globalThis.Kernel.hasPact(s, me, bo)) continue;
      if (!globalThis.Rules.isAtWar(s, me, bo)) continue;
      const fc = globalThis.Kernel.forecastBattle(s, cid, dest, me, mobile.map(u => u.id));
      if (fc.winProb >= 0.58 && (!bestAttack || fc.winProb > bestAttack.p)) {
        bestAttack = { order: { kind: 'march', from: cid, to: dest, units: mobile.map(u => u.id) }, p: fc.winProb };
      }
    }
  }
  if (bestAttack && f.silver + baseBudget.net > 0) {
    const o = bestAttack.order;
    milPlan.text = `自【${siteName(o.from)}】划箭进攻交战敌城【${siteName(o.to)}】（${o.units.length}部，估胜 ${pct(bestAttack.p)}）。`;
    milPlan.orders.push(o);
  } else {
    const weak = myUnits.find(u => u.xp < 65 && u.muster_turn !== s.t);
    if (weak) {
      milPlan.text = `暂缓冒进，建议整训【${weak.name}】（当前熟练 ${weak.xp}）。`;
      milPlan.orders.push({ kind: 'train', units: [weak.id] });
    }
  }
  return [govPlan, engPlan, milPlan];
}

function meet(s, question = '') {
  const me = s.me;
  const f = s.factions[me];
  const held = K(s.cities).filter(c => s.cities[c].owner === me);
  const myUnits = V(s.units).filter(u => u.faction_id === me && u.soldiers > 0);
  const b = globalThis.Kernel.budget(s, me);
  const bal = globalThis.Rules.cliqueBalance(s, me);
  const p = plans(s);
  const pname = role => s.people[f.offices?.[role]]?.name || '代理幕僚';
  const pidOf = role => f.offices?.[role] || null;
  const wars = K(s.wars?.[me] || {}).filter(k => s.wars[me][k] && !s.factions[k]?.eliminated).map(k => s.factions[k]?.short);
  return [
    { role: '财政总长', pid: pidOf('财政总长'), name: pname('财政总长'), text: `库藏 ${fmt(f.silver)} 银元；预收 ${fmt(b.income)}（财团税效 ${Math.round((b.taxWingMult||1)*100)}%），支出 ${fmt(b.upkeep)}，通胀 ${f.inflation||0}%。` },
    { role: '实业总长', pid: pidOf('实业总长'), name: pname('实业总长'), text: `常规军械 ${f.arms||0}（+${b.armsProd}/季），重炮/外械 ${f.heavy||0}（+${b.heavyProd}/季），在研工程 ${f.activeProjects?.length||0}/2 项。${p[1].text}` },
    { role: '内政总长', pid: pidOf('内政总长'), name: pname('内政总长'), text: `派系态势【${bal.label}】，民气 ${f.nationalism}、法统 ${f.legitimacy}、稳定 ${f.stability}。${p[0].text}` },
    { role: '参谋总长', pid: pidOf('参谋总长'), name: pname('参谋总长'), text: `${question ? `就「${question.slice(0, 40)}」呈议：` : ''}实控 ${held.length} 城、编成 ${myUnits.length}/${globalThis.Rules.unitCap(s, me)} 部。当前交战：${wars.length ? wars.join('、') : '暂无'}。${p[2].text}` },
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
    silver: f.silver, arms: f.arms || 0, heavy: f.heavy || 0,
    inflation: f.inflation || 0, debt: f.debt || 0,
    nationalism: f.nationalism, legitimacy: f.legitimacy, stability: f.stability,
    vassalOf: f.vassalOf, gearUnlocked: f.gearUnlocked,
    wars: K(s.wars?.[fid] || {}).filter(k => s.wars[fid][k]),
    unitCount: myUnits.length, unitCap: globalThis.Rules.unitCap(s, fid),
    worldBook: (s.worldBook || []).slice(0, 8),
    ownCities: held.map(c => ({ id: c, name: siteName(c), autonomy: s.cities[c].autonomy, industry: s.cities[c].industry, reserve: s.cities[c].reserve })),
    ownUnits: myUnits.map(u => ({ id: u.id, name: u.name, tier: u.tier || 2, eqRatio: u.eqRatio ?? 1, heavyLvl: u.heavyLvl || 0, location: u.location, soldiers: u.soldiers, xp: u.xp, commander: s.people[u.commander]?.name || null, adjacent: globalThis.Kernel.neighbors(u.location) })),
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
    instructions: '请为 tasks 中的每个势力拉起独立 Subagent，根据 view 拟定本季合法命令 JSON，汇总成 { "<fid>": [orders...] }。',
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
