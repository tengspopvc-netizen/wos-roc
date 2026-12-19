/* WORLD OS · 民国沙盘 (WOS-ROC v0.2) 三层明牌实效事件引擎
   第一层：时代背景大事件（1925–1945，按时间窗动态触发）
   第二层：动态社会/派系特殊事件（学潮、罢工、哗变、军火密约、摇摆将领警示）
   第三层：玩家势力专属事件链（重点深挖国民政府 22 个历史事件，涵盖广州北伐→南京十年→全面抗战） */
(() => {
'use strict';

function applyEffects(s, fid, eff = {}) {
  const f = s.factions[fid];
  if (!f) return '势力无效';
  const notes = [];
  if (eff.silver) {
    f.silver = Math.max(0, Math.round(f.silver + eff.silver));
    notes.push(`银元 ${eff.silver >= 0 ? '+' : ''}${eff.silver}`);
  }
  if (eff.nationalism) {
    f.nationalism = Math.max(10, Math.min(100, Math.round(f.nationalism + eff.nationalism)));
    notes.push(`民气 ${eff.nationalism >= 0 ? '+' : ''}${eff.nationalism}`);
  }
  if (eff.legitimacy) {
    f.legitimacy = Math.max(10, Math.min(100, Math.round(f.legitimacy + eff.legitimacy)));
    notes.push(`法统 ${eff.legitimacy >= 0 ? '+' : ''}${eff.legitimacy}`);
  }
  if (eff.stability) {
    f.stability = Math.max(10, Math.min(100, Math.round(f.stability + eff.stability)));
    notes.push(`稳定 ${eff.stability >= 0 ? '+' : ''}${eff.stability}`);
  }
  if (eff.inflation) {
    f.inflation = Math.max(0, Math.min(80, Math.round((f.inflation || 0) + eff.inflation)));
    notes.push(`通胀 ${eff.inflation >= 0 ? '+' : ''}${eff.inflation}%`);
  }
  if (eff.rp) {
    f.techProg = Math.max(0, (f.techProg || 0) + eff.rp);
    const cur = globalThis.DB?.techs?.find(x => x.id === f.activeTech);
    if (cur && f.techProg >= cur.cost) {
      f.techProg -= cur.cost;
      f.techs ??= [];
      if (!f.techs.includes(cur.id)) f.techs.push(cur.id);
      f.activeTech = globalThis.Rules?.pickNextAutoTech?.(f) || null;
      notes.push(`科研+${eff.rp}（突破【${cur.name}】）`);
    } else {
      notes.push(`科研 +${eff.rp} RP`);
    }
  }
  if (eff.reserve) {
    const cap = f.capital || Object.keys(s.cities).find(c => s.cities[c].owner === fid);
    if (cap && s.cities[cap]) {
      s.cities[cap].reserve = Math.max(0, Math.min(s.cities[cap].reserve_cap, s.cities[cap].reserve + eff.reserve));
      f.reserve = Object.values(s.cities).filter(c => c.owner === fid).reduce((a, c) => a + c.reserve, 0);
      notes.push(`兵役 ${eff.reserve >= 0 ? '+' : ''}${eff.reserve}`);
    }
  }
  if (eff.autonomy) {
    for (const c of Object.values(s.cities)) {
      if (c.owner === fid) c.autonomy = Math.max(5, Math.min(80, c.autonomy + eff.autonomy));
    }
    notes.push(`全境自治 ${eff.autonomy >= 0 ? '+' : ''}${eff.autonomy}%`);
  }
  if (eff.industry) {
    const cand = Object.values(s.cities).find(c => c.owner === fid && c.industry < 3);
    if (cand) {
      cand.industry += 1;
      notes.push(`${globalThis.DB.sites[cand.id].name}实业升至 ${cand.industry} 级`);
    }
  }
  if (eff.railUpgrade) {
    s.rails ??= {};
    const rk = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
    let pair = Array.isArray(eff.railUpgrade) ? eff.railUpgrade : null;
    if (pair) {
      const k = rk(pair[0], pair[1]);
      if ((s.rails[k] || 0) < 3) {
        s.rails[k] = (s.rails[k] || 0) + 1;
        notes.push(`${globalThis.DB.sites[pair[0]].name}—${globalThis.DB.sites[pair[1]].name}铁道升至${s.rails[k]}级`);
      }
    } else {
      const held = Object.keys(s.cities).filter(c => s.cities[c].owner === fid);
      let done = false;
      for (const a of held) {
        for (const b of (globalThis.Kernel?.neighbors?.(a) || [])) {
          if (s.cities[b]?.owner !== fid) continue;
          const r = globalThis.Kernel?.roadBetween?.(a, b);
          if (!r || r[2] === 'sea') continue;
          const k = rk(a, b);
          if ((s.rails[k] || 0) < 2) {
            s.rails[k] = (s.rails[k] || 0) + 1;
            notes.push(`${globalThis.DB.sites[a].name}—${globalThis.DB.sites[b].name}铁道升至${s.rails[k]}级`);
            done = true; break;
          }
        }
        if (done) break;
      }
    }
  }
  if (eff.tacticalGear) {
    const unit = Object.values(s.units).filter(u => u.faction_id === fid).sort((a, b) => b.xp - a.xp)
      .find(u => {
        const capSlots = globalThis.Rules?.UNIT_TIERS?.[u.tier || 2]?.slots || 1;
        return (u.attachments?.length || 0) < capSlots && !u.attachments?.includes(eff.tacticalGear);
      });
    if (unit) {
      unit.attachments = [...(unit.attachments || []), eff.tacticalGear];
      notes.push(`${unit.name}获配【${eff.tacticalGear}】`);
    } else {
      notes.push(`获颁【${eff.tacticalGear}】嘉奖（军费折现+1200）`);
      f.silver += 1200;
    }
  }
  if (eff.tierUp) {
    const unit = Object.values(s.units).filter(u => u.faction_id === fid && (u.tier || 2) < 4)
      .sort((a, b) => b.xp - a.xp)[0];
    if (unit) {
      unit.tier = (unit.tier || 2) + 1;
      unit.capacity = globalThis.Rules?.UNIT_TIERS?.[unit.tier]?.cap || unit.capacity;
      notes.push(`${unit.name}晋升【${globalThis.Rules?.UNIT_TIERS?.[unit.tier]?.name || unit.tier + '阶'}】`);
    }
  }
  if (eff.policy && typeof eff.policy === 'object') {
    f.policies ??= {};
    for (const [k, v] of Object.entries(eff.policy)) {
      f.policies[k] = v;
      notes.push(`颁布【${v}】`);
    }
  }
  if (eff.loyalty) {
    for (const p of Object.values(s.people)) {
      if (p.faction_id === fid && p.alive) p.loyalty = Math.max(10, Math.min(100, (p.loyalty || 60) + eff.loyalty));
    }
    notes.push(`全员拥戴 ${eff.loyalty >= 0 ? '+' : ''}${eff.loyalty}`);
  }
  if (eff.rel && typeof eff.rel === 'object') {
    for (const [to, val] of Object.entries(eff.rel)) {
      if (!s.factions[to]) continue;
      s.relations[fid] ??= {}; s.relations[to] ??= {};
      s.relations[fid][to] = Math.max(-100, Math.min(100, (s.relations[fid][to] || 0) + val));
      s.relations[to][fid] = s.relations[fid][to];
      notes.push(`${s.factions[to].short}友好 ${val >= 0 ? '+' : ''}${val}`);
    }
  }
  if (eff.gear && !f.gearUnlocked.includes(eff.gear)) {
    f.gearUnlocked.push(eff.gear);
    notes.push(`解锁【${eff.gear}】配额`);
  }
  if (eff.xp) {
    for (const u of Object.values(s.units)) {
      if (u.faction_id === fid) u.xp = Math.max(0, Math.min(100, u.xp + eff.xp));
    }
    notes.push(`全军熟练 ${eff.xp >= 0 ? '+' : ''}${eff.xp}`);
  }
  return notes.join(' · ') || '已留档备考';
}

// 1. 时代背景大事件库（涵盖 1925春 t=0 至 1945秋 t=82，关键历史节点全覆盖）
const ERA_EVENTS = [
  { id:'E1925_0', t0:0, t1:1, title:'总理遗嘱·北上逝世', desc:'民国十四年三月十二日，孙中山先生逝世于北平，“革命尚未成功，同志仍需努力”。举国震动，各派竞相借用遗嘱争夺正朔与民气。',
    opts:[
      { label:'隆重奉安、明示遗训', note:'民气+8 · 法统+6 · 银元-1500', eff:{ nationalism:8, legitimacy:6, silver:-1500 } },
      { label:'通电和平、稳固后方', note:'银元+1200 · 全员拥戴+4', eff:{ silver:1200, loyalty:4 } },
    ]},
  { id:'E1925_1', t0:1, t1:3, title:'五卅惨案与民族醒觉', desc:'上海租界巡捕枪杀罢工工人与学生，反帝浪潮席卷全国商埠与学界。是声援抵制外货，还是先顾海关关税？',
    opts:[
      { label:'通电声援、抵制洋货', note:'民气+10 · 英国友好-12 · 兵役+1800', eff:{ nationalism:10, rel:{F_UK:-12}, reserve:1800 } },
      { label:'斡旋商埠、保全税源', note:'银元+2600 · 英国友好+10 · 民气-5', eff:{ silver:2600, rel:{F_UK:10}, nationalism:-5 } },
    ]},
  { id:'E1925_2', t0:2, t1:4, title:'省港大罢工风潮', desc:'粤港工人大罢工瘫痪华南航运，民族主义空前高涨。',
    opts:[
      { label:'拨款接济罢工工团', note:'民气+7 · 银元-1200 · 兵役+2200', eff:{ nationalism:7, silver:-1200, reserve:2200 } },
      { label:'倡导复工、以商养政', note:'银元+2200 · 稳定+4', eff:{ silver:2200, stability:4 } },
    ]},
  { id:'E1925_3', t0:3, t1:5, title:'郭松龄反奉与关外暗流', desc:'奉系新派将领郭松龄与旧派裂痕公开化，军阀内部“新旧派系”之争白热化。',
    opts:[
      { label:'收拢少壮、整顿新军', note:'全军熟练+5 · 全员拥戴-3', eff:{ xp:5, loyalty:-3 } },
      { label:'厚抚元老、力保稳局', note:'全员拥戴+8 · 银元-1800', eff:{ loyalty:8, silver:-1800 } },
    ]},
  { id:'E1926_0', t0:4, t1:6, title:'中山舰事件与党内暗潮', desc:'广州政局风云骤变，左右派系猜忌日深，“党外有党、党内有派”的矛盾公开浮出水面。',
    opts:[
      { label:'铁腕整合、巩固军权', note:'法统+6 · 全军熟练+4 · 苏联友好-10', eff:{ legitimacy:6, xp:4, rel:{F_SU:-10} } },
      { label:'调和两派、共维合作', note:'全员拥戴+7 · 苏联友好+10 · 稳定+3', eff:{ loyalty:7, rel:{F_SU:10}, stability:3 } },
    ]},
  { id:'E1926_1', t0:6, t1:8, title:'北伐誓师·打破列强军阀', desc:'“打倒列强，除军阀”口号响彻长江流域，各地青年学子纷纷投笔从戎。',
    opts:[
      { label:'扩编青年教导旅', note:'兵役+3500 · 民气+6 · 银元-2000', eff:{ reserve:3500, nationalism:6, silver:-2000 } },
      { label:'整饬军纪、护商安民', note:'自治-6% · 银元+1800 · 法统+4', eff:{ autonomy:-6, silver:1800, legitimacy:4 } },
    ]},
  { id:'E1927_0', t0:8, t1:10, title:'汉口九江收回英租界', desc:'民众冲入英租界引发交涉危机，陈友仁等外交官与英方谈判收回管理权。',
    opts:[
      { label:'据理力争、收回主权', note:'民气+12 · 法统+8 · 英国友好-15', eff:{ nationalism:12, legitimacy:8, rel:{F_UK:-15} } },
      { label:'折中接管、保住贸易', note:'银元+2800 · 英国友好+8 · 民气+3', eff:{ silver:2800, rel:{F_UK:8}, nationalism:3 } },
    ]},
  { id:'E1927_1', t0:9, t1:11, title:'宁汉分流·清党还是联工', desc:'革命阵营在社会路线与政权归属上激烈分歧，多社会制度并存之局自此成型。',
    opts:[
      { label:'倚重江浙财阀建政', note:'银元+4500 · 美国友好+12 · 民气-4', eff:{ silver:4500, rel:{F_US:12}, nationalism:-4 } },
      { label:'坚持农工群众路线', note:'兵役+4000 · 民气+8 · 银元-1500', eff:{ reserve:4000, nationalism:8, silver:-1500 } },
    ]},
  { id:'E1928_0', t0:13, t1:15, title:'济南惨案与对日交涉', desc:'日军借口护侨出兵山东阻碍北伐，制造惨案，举国悲愤。',
    opts:[
      { label:'誓雪国耻、厉兵备战', note:'民气+11 · 全军熟练+6 · 日本友好-20', eff:{ nationalism:11, xp:6, rel:{F_JP:-20} } },
      { label:'忍痛绕行、保留主力', note:'银元+1600 · 日本友好+5 · 民气-6', eff:{ silver:1600, rel:{F_JP:5}, nationalism:-6 } },
    ]},
  { id:'E1928_1', t0:13, t1:15, title:'皇姑屯事件·关外巨变', desc:'关东军策划炸毁奉系专列，东北易帜悬念骤起，英美日苏目光齐聚奉天。',
    opts:[
      { label:'秘不发丧、稳控关外', note:'全员拥戴+8 · 自治-5%', eff:{ loyalty:8, autonomy:-5 } },
      { label:'通电易帜、求援外交', note:'法统+8 · 美国友好+10 · 民气+6', eff:{ legitimacy:8, rel:{F_US:10}, nationalism:6 } },
    ]},
  { id:'E1929_0', t0:16, t1:19, title:'全国编遣会议的难题', desc:'兵多饷重拖垮积贫积弱的财政，各实力派皆担心“削己之兵、强人之势”。',
    opts:[
      { label:'裁汰老弱、精炼骨干', note:'银元+3200 · 全军熟练+5 · 拥戴-5', eff:{ silver:3200, xp:5, loyalty:-5 } },
      { label:'保留番号、抚慰诸将', note:'全员拥戴+9 · 银元-2000', eff:{ loyalty:9, silver:-2000 } },
    ]},
  { id:'E1929_1', t0:18, t1:21, title:'华尔街股灾与大萧条', desc:'世界经济危机波及远东，丝茶生丝滞销，洋纱倾销，民族工业濒临停产。',
    opts:[
      { label:'发行国货公债救实业', note:'实业升级1城 · 银元-2200 · 民气+5', eff:{ industry:1, silver:-2200, nationalism:5 } },
      { label:'暂加厘金关税补亏空', note:'银元+2600 · 自治+4% · 民气-5', eff:{ silver:2600, autonomy:4, nationalism:-5 } },
    ]},
  { id:'E1930_0', t0:20, t1:23, title:'中原大战风云', desc:'中央削藩与地方联省彻底摊牌，百万大军沿陇海、津浦铁路展开对决。',
    opts:[
      { label:'筹饷重赏前线将士', note:'银元-2500 · 全军熟练+6 · 拥戴+6', eff:{ silver:-2500, xp:6, loyalty:6 } },
      { label:'广发电报、策动瓦解', note:'法统+8 · 民气+4 · 银元-1000', eff:{ legitimacy:8, nationalism:4, silver:-1000 } },
    ]},
  { id:'E1931_0', t0:25, t1:28, title:'九一八事变·白山黑水告急', desc:'关东军夜袭沈阳北大营，东三省警钟长鸣，全国抗日救亡运动爆发！',
    opts:[
      { label:'通电抗战、武装民众', note:'民气+15 · 兵役+3800 · 日本友好-25', eff:{ nationalism:15, reserve:3800, rel:{F_JP:-25} } },
      { label:'诉诸国联、积蓄实力', note:'美国友好+10 · 英国友好+8 · 民气-8', eff:{ rel:{F_US:10, F_UK:8}, nationalism:-8 } },
    ]},
  { id:'E1932_0', t0:28, t1:30, title:'一二八淞沪抗战', desc:'十九路军在上海闸北英勇抗击日军海陆空进攻，举国捐款慰劳。',
    opts:[
      { label:'倾力声援、筹募救国捐', note:'民气+10 · 银元+2400 · 全军熟练+4', eff:{ nationalism:10, silver:2400, xp:4 } },
      { label:'借重英美调停停火', note:'英国友好+10 · 银元+1800 · 民气-4', eff:{ rel:{F_UK:10}, silver:1800, nationalism:-4 } },
    ]},
  { id:'E1933_0', t0:32, t1:35, title:'废两改元与中德易货', desc:'国内推进币制统一，德国顾问团提出以钨砂矿产换取德械重炮与兵工设备。',
    opts:[
      { label:'签约购进德械教导团', note:'解锁【德械】 · 德国友好+15 · 银元-2600', eff:{ gear:'德械', rel:{F_DE:15}, silver:-2600 } },
      { label:'优先统一币制兴实业', note:'银元+3800 · 自治-5%', eff:{ silver:3800, autonomy:-5 } },
    ]},
  { id:'E1934_0', t0:36, t1:39, title:'白银风潮与经济保卫战', desc:'美国白银法案引发中国银元大量外流，钱庄银行接连挤兑。',
    opts:[
      { label:'筹备法币改革稳金融', note:'银元+4000 · 法统+6 · 美国友好+8', eff:{ silver:4000, legitimacy:6, rel:{F_US:8} } },
      { label:'严禁现银外运、护民生', note:'自治-5% · 民气+6 · 美国友好-6', eff:{ autonomy:-5, nationalism:6, rel:{F_US:-6} } },
    ]},
  { id:'E1935_0', t0:40, t1:43, title:'一二九学生抗日救亡运动', desc:'北平青年冒雪游行高呼“停止内战，一致对外”，民族觉醒撼动政局。',
    opts:[
      { label:'纳谏停戈、倡言抗日', note:'民气+12 · 全员拥戴+6 · 兵役+2400', eff:{ nationalism:12, loyalty:6, reserve:2400 } },
      { label:'稳住秩序、整军防变', note:'稳定+6 · 全军熟练+3 · 民气-6', eff:{ stability:6, xp:3, nationalism:-6 } },
    ]},
  { id:'E1936_0', t0:44, t1:48, title:'绥远抗战与西安兵谏前夜', desc:'傅作义部百灵庙大捷振奋人心，西北将领呼吁放弃剿共、联合抗日。',
    opts:[
      { label:'赞成联合、筹组统一战线', note:'民气+14 · 法统+8 · 拥戴+8', eff:{ nationalism:14, legitimacy:8, loyalty:8 } },
      { label:'坚持内部统一后再对外', note:'银元+2500 · 自治-6% · 民气-8', eff:{ silver:2500, autonomy:-6, nationalism:-8 } },
    ]},
  { id:'E1937_0', t0:49, t1:52, title:'卢沟桥事变·全面抗战', desc:'“如果战端一开，那就地无分南北，人无分老幼，皆有守土抗战之责！”全民族浴血奋战开启。',
    opts:[
      { label:'发布总动员、死守国门', note:'民气+18 · 兵役+5000 · 全军熟练+6', eff:{ nationalism:18, reserve:5000, xp:6 } },
      { label:'空间换时间、筹备内迁', note:'实业升级1城 · 银元+3200 · 民气+6', eff:{ industry:1, silver:3200, nationalism:6 } },
    ]},
  { id:'E1938_0', t0:52, t1:55, title:'沿海工业与高校西迁', desc:'卢作孚等实业家与教育界抢运机器与师生赴川滇，“留住工业血脉与民族文脉”。',
    opts:[
      { label:'倾资保障内迁实业', note:'实业升级1城 · 民气+9 · 银元-2600', eff:{ industry:1, nationalism:9, silver:-2600 } },
      { label:'鼓励高校西南联大复课', note:'民气+12 · 全员拥戴+6 · 法统+4', eff:{ nationalism:12, loyalty:6, legitimacy:4 } },
    ]},
  { id:'E1938_1', t0:54, t1:57, title:'苏联航空志愿队与援华贷款', desc:'中苏易货协定生效，苏制步炮装备经西北通道抵华。',
    opts:[
      { label:'引进苏械装备主力', note:'解锁【苏械】 · 苏联友好+18 · 全军熟练+4', eff:{ gear:'苏械', rel:{F_SU:18}, xp:4 } },
      { label:'改作工业矿产合作', note:'银元+3600 · 苏联友好+10', eff:{ silver:3600, rel:{F_SU:10} } },
    ]},
  { id:'E1939_0', t0:56, t1:60, title:'河内艳电与汪系叛逃危机', desc:'主和派摇摆政客密谋脱党投日，“忠奸之辨”成为最惨烈的政治考验。',
    opts:[
      { label:'通电开除、严惩附逆', note:'民气+12 · 法统+10 · 摇摆派动摇', eff:{ nationalism:12, legitimacy:10 } },
      { label:'安抚观望派、防备连锁叛变', note:'全员拥戴+10 · 银元-2200', eff:{ loyalty:10, silver:-2200 } },
    ]},
  { id:'E1941_0', t0:64, t1:68, title:'太平洋风暴与租界废约', desc:'珍珠港事件爆发，美国正式参战，中英美并肩作战并协商废除不平等条约。',
    opts:[
      { label:'争取美械与驼峰援华', note:'解锁【美械】 · 美国友好+20 · 银元+4500', eff:{ gear:'美械', rel:{F_US:20}, silver:4500 } },
      { label:'力促废约、重塑主权', note:'民气+16 · 法统+12 · 英国友好+10', eff:{ nationalism:16, legitimacy:12, rel:{F_UK:10} } },
    ]},
  { id:'E1943_0', t0:72, t1:76, title:'中英美平等新约签署', desc:'百年屈辱条约正式废除，中国列席四强，工业化战后蓝图摆上案头。',
    opts:[
      { label:'规划战后重工业建设', note:'实业升级1城 · 法统+10 · 银元+3000', eff:{ industry:1, legitimacy:10, silver:3000 } },
      { label:'整训远征军准备反攻', note:'全军熟练+10 · 兵役+4000 · 民气+8', eff:{ xp:10, reserve:4000, nationalism:8 } },
    ]},
  { id:'E1945_0', t0:80, t1:82, title:'黎明前夜·抗战大反攻', desc:'二战大局已定，反法西斯同盟势如破竹，神州大地迎来光复时刻！',
    opts:[
      { label:'全线反攻收复失地', note:'民气+15 · 全军熟练+10 · 兵役+4500', eff:{ nationalism:15, xp:10, reserve:4500 } },
      { label:'通电筹开战后建国会议', note:'法统+15 · 稳定+10 · 全员拥戴+8', eff:{ legitimacy:15, stability:10, loyalty:8 } },
    ]},
];

// 2. 动态社会/派系特殊事件（根据局势重复/随机触发，营造浓厚民国氛围）
const DYNAMIC_EVENTS = [
  { id:'D_STRIKE', title:'纱厂与铁路工人大罢工', desc:'工潮与反欠饷呼声交织，沿线铁路运输几近停顿，各方报纸争相刊载社论。',
    opts:[
      { label:'允诺加薪、安抚工团', note:'银元-1400 · 民气+6 · 稳定+5', eff:{ silver:-1400, nationalism:6, stability:5 } },
      { label:'戒严复工、保住税源', note:'银元+1200 · 民气-6 · 拥戴-3', eff:{ silver:1200, nationalism:-6, loyalty:-3 } },
    ]},
  { id:'D_MERCHANT', title:'民族实业家捐资兴办兵工', desc:'本土商绅与留洋工程师上书，愿集资扩建新式机器厂与面粉厂，抵制洋货倾销。',
    opts:[
      { label:'减税扶持、共办实业', note:'实业升级1城 · 银元-1800 · 民气+6', eff:{ industry:1, silver:-1800, nationalism:6 } },
      { label:'抽调捐输、先充军饷', note:'银元+3200 · 民气-3', eff:{ silver:3200, nationalism:-3 } },
    ]},
  { id:'D_MUTINY', title:'客军欠饷·夜间鸣枪索饷', desc:'新收编异派旅团对粮饷分配不满，旅长通电“请愿暂驻休整”，隐现离心。',
    opts:[
      { label:'立拨恩饷、安抚军心', note:'银元-1600 · 全员拥戴+10', eff:{ silver:-1600, loyalty:10 } },
      { label:'强硬改编、裁撤首领', note:'自治-5% · 全军熟练+3 · 拥戴-6', eff:{ autonomy:-5, xp:3, loyalty:-6 } },
    ]},
  { id:'D_PRESS', title:'《申报》社论直批时政', desc:'租界报业发表长文抨击厘金苛政与军阀内耗，引发舆论震荡。',
    opts:[
      { label:'虚心纳谏、裁汰厘金', note:'自治-6% · 民气+7 · 银元-800', eff:{ autonomy:-6, nationalism:7, silver:-800 } },
      { label:'发表通电反驳辩护', note:'法统+4 · 民气-2', eff:{ legitimacy:4, nationalism:-2 } },
    ]},
  { id:'D_ARMS_BROKER', title:'外洋军火商秘密抵港', desc:'一批崭新重炮与野战无线电滞留口岸，列强中介开价公道。',
    opts:[
      { label:'购置重炮工兵装备', note:'银元-2400 · 全军熟练+6', eff:{ silver:-2400, xp:6 } },
      { label:'转售换取财政周转', note:'银元+2600 · 民气-2', eff:{ silver:2600, nationalism:-2 } },
    ]},
  { id:'D_STUDENTS', title:'高校学子请愿投军', desc:'一批进步青年赴政务院请愿，要求兴办军校并开放民众救国言论。',
    opts:[
      { label:'广收青年编入教导营', note:'兵役+2600 · 民气+6 · 银元-900', eff:{ reserve:2600, nationalism:6, silver:-900 } },
      { label:'选拔文才充实基层行政', note:'自治-5% · 稳定+4', eff:{ autonomy:-5, stability:4 } },
    ]},
  { id:'D_FAMINE', title:'江淮灾荒与流民涌入', desc:'旱蝗交替，灾民扶老携幼涌入省城，地方治安与税收承压。',
    opts:[
      { label:'开仓赈灾、以工代赈', note:'银元-1800 · 民气+8 · 兵役+1500', eff:{ silver:-1800, nationalism:8, reserve:1500 } },
      { label:'放任地方绅士自救', note:'自治+5% · 民气-5 · 银元+400', eff:{ autonomy:5, nationalism:-5, silver:400 } },
    ]},
];

// 3. 玩家所选势力专属事件链
const FACTION_EVENTS = {
  S_KMT: [
    // 广州建军与北伐期 (1925–1927)
    { id:'FK_01', t0:0, t1:3, title:'黄埔军校扩编与东征教导团', desc:'广东革命根据地亟待肃清陈炯明残部与商团余孽，黄埔军校学生军声望鹊起，但与粤桂客军摩擦日深。', opts:[
      { label:'拔擢黄埔教导团、加装重机枪', note:'配发【重机枪连】 · 全军熟练+6 · 拥戴-3', eff:{ tacticalGear:'重机枪连', xp:6, loyalty:-3 } },
      { label:'兼收并蓄、召开各军联席会', note:'全员拥戴+10 · 银元-1200 · 兵役+2000', eff:{ loyalty:10, silver:-1200, reserve:2000 } },
    ]},
    { id:'FK_02', t0:1, t1:4, title:'廖仲恺财政统一与广东税制整顿', desc:'各军截留广东厘金与盐税积弊甚重，廖仲恺力主将财政与海关关余收归国民政府统筹。', opts:[
      { label:'铁腕统一财政、税权归公', note:'全境自治-8% · 银元+3200 · 稳定+4', eff:{ autonomy:-8, silver:3200, stability:4 } },
      { label:'宽恤粤商侨汇、积蓄民望', note:'银元+1800 · 民气+7 · 科研+12', eff:{ silver:1800, nationalism:7, rp:12 } },
    ]},
    { id:'FK_03', t0:3, t1:6, title:'西山会议与党内左右派系之争', desc:'老同盟会元老与改组派就容共、建制与外交路线激烈争锋，“党外有党、党内有派”暗潮汹涌。', opts:[
      { label:'调和元老与改组派维持平衡', note:'全员拥戴+8 · 法统+6 · 稳定+5', eff:{ loyalty:8, legitimacy:6, stability:5 } },
      { label:'强化中枢党务集权与纪律', note:'颁布【训政集权】 · 自治-5% · 拥戴-4', eff:{ policy:{regime:'训政集权'}, autonomy:-5, loyalty:-4 } },
    ]},
    { id:'FK_04', t0:5, t1:9, title:'北伐总动员与兵站铁道先遣队', desc:'广州誓师北伐，“打倒列强，除军阀”！参谋部急议抢修粤汉路南段并提前组织前线运输梯队。', opts:[
      { label:'集中精锐北上两湖、抢修铁路', note:'科研+15 · 兵役+3600 · 银元-1800', eff:{ rp:15, reserve:3600, silver:-1800 } },
      { label:'兼顾闽赣侧翼、整饬军纪安民', note:'民气+8 · 法统+6 · 银元+1500', eff:{ nationalism:8, legitimacy:6, silver:1500 } },
    ]},
    { id:'FK_05', t0:6, t1:10, title:'汀泗桥贺胜桥血战与“铁军”嘉奖', desc:'北伐军沿粤汉线猛攻吴佩孚主力，第四军浴血攻坚名震天下，各方降军蜂拥归附。', opts:[
      { label:'晋升战功主力建制、表彰铁军', note:'主力部队晋升一阶 · 民气+8 · 银元-1500', eff:{ tierUp:true, nationalism:8, silver:-1500 } },
      { label:'广发抚恤、妥善收编两湖降卒', note:'兵役+4500 · 全军熟练+4 · 银元-1200', eff:{ reserve:4500, xp:4, silver:-1200 } },
    ]},
    { id:'FK_06', t0:7, t1:12, title:'收回汉口九江租界与江汉关税务', desc:'华中商埠民众掀起了收回租界浪潮，外交总长陈友仁正与英方谈判新约条款。', opts:[
      { label:'据理强硬接管、振奋全国法统', note:'民气+12 · 法统+9 · 英国友好-12', eff:{ nationalism:12, legitimacy:9, rel:{F_UK:-12} } },
      { label:'折中通商保住江汉关余税源', note:'银元+3400 · 英国友好+10 · 民气+4', eff:{ silver:3400, rel:{F_UK:10}, nationalism:4 } },
    ]},
    // 南京十年建国与派系纵横期 (1927–1936)
    { id:'FK_07', t0:8, t1:14, title:'定都南京与江浙财团关税库券', desc:'南京国民政府奠都江宁，急需巨额建政与北伐军费，上海金融界愿承销公债库券。', opts:[
      { label:'大额发行关税库券充实国库', note:'银元+5500 · 通胀+5% · 自治+2%', eff:{ silver:5500, inflation:5, autonomy:2 } },
      { label:'节制发债、严控通胀与财政纪律', note:'银元+2600 · 法统+6 · 通胀-3%', eff:{ silver:2600, legitimacy:6, inflation:-3 } },
    ]},
    { id:'FK_08', t0:12, t1:16, title:'二次北伐与胶济铁路绕行交涉', desc:'奉系与直鲁军扼守华北，日军借口护侨横亘山东，是忍辱绕道抢夺平津，还是陈兵齐鲁威慑？', opts:[
      { label:'绕道急进抢占平津、先定统一', note:'法统+10 · 全军熟练+5 · 民气-4', eff:{ legitimacy:10, xp:5, nationalism:-4 } },
      { label:'陈兵齐鲁严正照会胶澳驻军', note:'民气+10 · 兵役+2800 · 日本友好-15', eff:{ nationalism:10, reserve:2800, rel:{F_JP:-15} } },
    ]},
    { id:'FK_09', t0:14, t1:19, title:'东北易帜谈判：名器换统一', desc:'皇姑屯巨变后，东北少帅面临日方高压与南归呼声，愿在保留地方自主前提下易帜归顺。', opts:[
      { label:'许以边防自治、促成形式统一', note:'法统+12 · 民气+8 · 奉系友好+25', eff:{ legitimacy:12, nationalism:8, rel:{S_FENG:25} } },
      { label:'坚持接管关内外路权与税政', note:'银元+2800 · 自治-6% · 奉系友好-10', eff:{ silver:2800, autonomy:-6, rel:{S_FENG:-10} } },
    ]},
    { id:'FK_10', t0:16, t1:23, title:'全国编遣会议：裁兵削藩难题', desc:'北伐后全国拥兵二百万耗尽财政，中央欲推行调整师制裁汰杂牌，地方实力派皆心怀戒备。', opts:[
      { label:'强推中央调整师制、裁汰老弱', note:'银元+3800 · 自治-6% · 拥戴-6', eff:{ silver:3800, autonomy:-6, loyalty:-6 } },
      { label:'拨付协饷安抚各系、换取稳局', note:'全员拥戴+10 · 稳定+6 · 银元-2400', eff:{ loyalty:10, stability:6, silver:-2400 } },
    ]},
    { id:'FK_11', t0:18, t1:26, title:'中央研究院成立与庚款兴学', desc:'蔡元培、丁文江等名士力倡设立中央研究院，以近代科研与地质矿冶夯实国家工业根基。', opts:[
      { label:'重金设立中央研究院物理矿冶所', note:'科研+32 RP · 银元-2000 · 民气+5', eff:{ rp:32, silver:-2000, nationalism:5 } },
      { label:'优先扩办兵工专科与理工学堂', note:'实业升级1城 · 科研+14 RP · 银元-1800', eff:{ industry:1, rp:14, silver:-1800 } },
    ]},
    { id:'FK_12', t0:28, t1:38, title:'塞克特与法肯豪森顾问团：整训德械师', desc:'德国军事顾问团抵华建议以钨砂矿产易货，在南京建立精锐中央教导总队与德国克虏伯制式师。', opts:[
      { label:'签约购进德械、配发师属山野炮', note:'解锁【德械】 · 配发【山野炮兵营】 · 德国友好+16', eff:{ gear:'德械', tacticalGear:'山野炮兵营', rel:{F_DE:16}, silver:-2600 } },
      { label:'引进莱茵兵工机床升级本土军工', note:'实业升级1城 · 科研+20 RP · 德国友好+10', eff:{ industry:1, rp:20, rel:{F_DE:10}, silver:-2200 } },
    ]},
    { id:'FK_13', t0:30, t1:36, title:'废两改元与中央银行独占发行权', desc:'全国银两成色不一严重阻碍商贸与税制，财政部拟统一铸发标准银元，整顿上海钱庄银号。', opts:[
      { label:'推行银本位统一铸币、整饬金库', note:'银元+4000 · 通胀-4% · 自治-5%', eff:{ silver:4000, inflation:-4, autonomy:-5 } },
      { label:'优待地方银号过渡、稳住商情', note:'银元+2400 · 稳定+6 · 科研+10 RP', eff:{ silver:2400, stability:6, rp:10 } },
    ]},
    { id:'FK_14', t0:35, t1:44, title:'民国二十四年法币改革', desc:'美国白银法案抽干华银，宋子文、孔祥熙与英美财界密商废银改用法币，集中白银储备稳固汇兑。', opts:[
      { label:'全面推行法币、统收白银外汇', note:'银元+6000 · 通胀+4% · 英美友好+12', eff:{ silver:6000, inflation:4, rel:{F_US:12, F_UK:12} } },
      { label:'渐进兑换准备金、严防物价剧震', note:'银元+3000 · 稳定+7 · 通胀-3%', eff:{ silver:3000, stability:7, inflation:-3 } },
    ]},
    { id:'FK_15', t0:38, t1:47, title:'国民经济建设运动与抢通粤汉铁路', desc:'战云密布，铁道部急令抢通粤汉铁路株韶段及浙赣、陇海西延线，打通华中直达广东之大动脉。', opts:[
      { label:'倾国库抢通粤汉铁路株韶段', note:'衡阳—广州铁路升级 · 银元-2600 · 民气+6', eff:{ railUpgrade:['C40','C43'], silver:-2600, nationalism:6 } },
      { label:'优先修筑腹地实业铁路支线', note:'随机己方铁道升级 · 科研+16 RP · 银元-1800', eff:{ railUpgrade:true, rp:16, silver:-1800 } },
    ]},
    { id:'FK_16', t0:43, t1:49, title:'两广事变与西南政局斡旋', desc:'粤桂集团借“抗日救国”通电反宁，国府亟须决定以政治怀柔纳其入枢，还是陈兵湘粤威慑。', opts:[
      { label:'政治怀柔、许以副职共谋对外', note:'全员拥戴+9 · 桂粤友好+20 · 稳定+6', eff:{ loyalty:9, rel:{S_GUX:20, S_YUE:20}, stability:6 } },
      { label:'整军震慑、加速推进中央集权', note:'自治-7% · 全军熟练+4 · 银元-1500', eff:{ autonomy:-7, xp:4, silver:-1500 } },
    ]},
    // 全面抗战与大国崛起期 (1937–1945)
    { id:'FK_17', t0:49, t1:53, title:'淞沪铁血：八十八师与四行仓库孤军', desc:'全面抗战爆发，上海鏖战震动世界。在国际九国公约会议前夕，是否死守闸北以彰民族血性？', opts:[
      { label:'誓死坚守、壮我抗战国际视听', note:'民气+16 · 美苏友好+12 · 全军熟练+8', eff:{ nationalism:16, rel:{F_US:12, F_SU:12}, xp:8 } },
      { label:'梯次后撤吴福防线、保全主力师', note:'主力晋升一阶 · 兵役+3600 · 民气+5', eff:{ tierUp:true, reserve:3600, nationalism:5 } },
    ]},
    { id:'FK_18', t0:51, t1:57, title:'移驻陪都重庆与川江实业大内迁', desc:'卢作孚率民生公司抢运汉阳、沪宁兵工设备与高校师生西迁川滇，留住工业与文脉火种。', opts:[
      { label:'倾力护航重工与兵工署内迁', note:'实业升级1城 · 科研+24 RP · 银元-2400', eff:{ industry:1, rp:24, silver:-2400 } },
      { label:'顺势整编川康防区、筑牢大后方', note:'全境自治-8% · 稳定+7 · 兵役+3200', eff:{ autonomy:-8, stability:7, reserve:3200 } },
    ]},
    { id:'FK_19', t0:54, t1:62, title:'资源委员会翁文灏战时重工布局', desc:'资源委员会在西南开发钨锡煤矿、合成汽油与无线电厂，勉力支撑长期抗战消耗。', opts:[
      { label:'扩建西南矿冶重工与兵工产线', note:'实业升级1城 · 民气+8 · 通胀+3%', eff:{ industry:1, nationalism:8, inflation:3 } },
      { label:'扩建川滇铁道公路交通命脉', note:'己方铁道升级 · 银元-2000 · 科研+18 RP', eff:{ railUpgrade:true, silver:-2000, rp:18 } },
    ]},
    { id:'FK_20', t0:56, t1:63, title:'肃清河内艳电附逆暗流', desc:'汪精卫等主和派密谋河内发难投日，朝野震惊，“抗战到底还是妥协求和”迎来最终摊牌。', opts:[
      { label:'铁腕开除附逆、重申抗战国策', note:'民气+14 · 法统+10 · 全军熟练+4', eff:{ nationalism:14, legitimacy:10, xp:4 } },
      { label:'重饷抚慰前线各派、稳住阵脚', note:'全员拥戴+10 · 稳定+6 · 银元-2400', eff:{ loyalty:10, stability:6, silver:-2400 } },
    ]},
    { id:'FK_21', t0:64, t1:74, title:'驼峰航线、史迪威公路与美械驻印军', desc:'太平洋战争爆发，美援物资翻越喜马拉雅山源源抵华，中国远征军亟待换装美式装甲重炮。', opts:[
      { label:'优先换装美械师与铁甲汽车队', note:'解锁【美械】 · 配发【铁甲汽车队】 · 美国友好+18', eff:{ gear:'美械', tacticalGear:'铁甲汽车队', rel:{F_US:18} } },
      { label:'争取黄金外汇贷款平抑后方通胀', note:'银元+6500 · 通胀-12% · 美国友好+12', eff:{ silver:6500, inflation:-12, rel:{F_US:12} } },
    ]},
    { id:'FK_22', t0:75, t1:82, title:'开罗宣言与战后建国宪政纲领', desc:'百年不平等条约废除，中国列席四强，光复东北与台湾已成定局。国民政府须抉择战后宏图。', opts:[
      { label:'筹划宪政建国与战后工业蓝图', note:'颁布【宪政筹备】 · 科研+35 RP · 法统+14', eff:{ policy:{regime:'宪政筹备'}, rp:35, legitimacy:14 } },
      { label:'厉兵秣马准备全面收复东北台湾', note:'主力晋升一阶 · 全军熟练+10 · 民气+14', eff:{ tierUp:true, xp:10, nationalism:14 } },
    ]},
  ],
  S_CPC: [
    { id:'FC_1', title:'土地革命与乡苏动员', desc:'打土豪分田地激发出空前的基层动员力，但地方士绅财源锐减。', opts:[
      { label:'彻底推行分田参军', note:'兵役+4800 · 民气+10 · 银元-600', eff:{ reserve:4800, nationalism:10, silver:-600 } },
      { label:'试行减租减息保商', note:'银元+2200 · 兵役+2000 · 稳定+6', eff:{ silver:2200, reserve:2000, stability:6 } },
    ]},
    { id:'FC_2', title:'兵工厂窑洞造弹与大生产', desc:'在封锁环境下发动军民开荒纺纱、自造边区手榴弹，自力更生。', opts:[
      { label:'扩建根据地实业工坊', note:'实业升级1城 · 民气+6 · 银元-1400', eff:{ industry:1, nationalism:6, silver:-1400 } },
      { label:'开展军民大生产运动', note:'银元+2800 · 全员拥戴+6', eff:{ silver:2800, loyalty:6 } },
    ]},
  ],
  S_FENG: [
    { id:'FF_1', title:'东三省兵工厂扩产计划', desc:'奉天兵工厂已是远东顶尖军火重地，但日方不断在南满铁路沿线挑衅施压。', opts:[
      { label:'举债扩充自主兵工', note:'实业升级1城 · 银元-2600 · 日本友好-8', eff:{ industry:1, silver:-2600, rel:{F_JP:-8} } },
      { label:'购进外械安抚新旧派', note:'解锁【日械】 · 全员拥戴+6', eff:{ gear:'日械', loyalty:6 } },
    ]},
  ],
  S_JIN: [
    { id:'FJ_1', title:'太原造产与山西村本政治', desc:'“存在就是真理”的平衡哲学遇上实业救省理想，修筑同蒲窄轨铁路迫在眉睫。', opts:[
      { label:'扩建西北实业公司', note:'实业升级1城 · 自治-7% · 银元-2200', eff:{ industry:1, autonomy:-7, silver:-2200 } },
      { label:'保境安民、广蓄银元', note:'银元+3500 · 稳定+6', eff:{ silver:3500, stability:6 } },
    ]},
  ],
  S_GUX: [
    { id:'FG_1', title:'广西三自三寓与民团总动员', desc:'“自卫、自治、自给”号角响彻八桂，精兵简政使桂军战斗力享誉全国。', opts:[
      { label:'整训全境精锐民团', note:'全军熟练+8 · 兵役+2600 · 银元-1200', eff:{ xp:8, reserve:2600, silver:-1200 } },
      { label:'整饬省政、广开矿贸', note:'银元+2800 · 自治-6%', eff:{ silver:2800, autonomy:-6 } },
    ]},
  ],
  S_YUE: [
    { id:'FY_1', title:'南天王三年建设规划', desc:'依托珠江商埠与侨汇资本，广东兴办糖厂、水泥厂与大学，实业蒸蒸日上。', opts:[
      { label:'引侨资兴建重工', note:'实业升级1城 · 银元+2000 · 民气+5', eff:{ industry:1, silver:2000, nationalism:5 } },
      { label:'扩建珠江海防军港', note:'银元+1500 · 全军熟练+5 · 英国友好+8', eff:{ silver:1500, xp:5, rel:{F_UK:8} } },
    ]},
  ],
  S_ZHI: [
    { id:'FZ_1', title:'洛阳练兵与京汉铁路税权', desc:'直系握有中原枢纽命脉，旧派元老要求严控铁路税收以稳军费。', opts:[
      { label:'收紧铁路直辖财权', note:'银元+3600 · 自治-5%', eff:{ silver:3600, autonomy:-5 } },
      { label:'重整武学以精兵立威', note:'全军熟练+7 · 拥戴+5', eff:{ xp:7, loyalty:5 } },
    ]},
  ],
  S_GMJ: [
    { id:'FGJ_1', title:'五原誓师与西北开边通道', desc:'与苏联接壤的通道带来新式军械曙光，军中风纪严明备受士民赞誉。', opts:[
      { label:'联苏引械壮大联军', note:'解锁【苏械】 · 苏联友好+15 · 全军熟练+5', eff:{ gear:'苏械', rel:{F_SU:15}, xp:5 } },
      { label:'屯垦修路稳固关中', note:'兵役+3000 · 自治-5% · 银元+1200', eff:{ reserve:3000, autonomy:-5, silver:1200 } },
    ]},
  ],
  S_CHUAN: [
    { id:'FCH_1', title:'打破防区制与川军整编', desc:'川中诸将各自划定防区预征田赋，实业界与民众痛呼亟待统一省政。', opts:[
      { label:'削减防区、整肃财政', note:'自治-10% · 银元+2800 · 拥戴-4', eff:{ autonomy:-10, silver:2800, loyalty:-4 } },
      { label:'许诺出川共谋大局', note:'民气+10 · 兵役+3500 · 全员拥戴+6', eff:{ nationalism:10, reserve:3500, loyalty:6 } },
    ]},
  ],
  S_DIAN: [
    { id:'FDI_1', title:'滇越铁路与锡矿外贸', desc:'滇南个旧大锡畅销海外，依托法越铁路通道换取外汇与新式枪械。', opts:[
      { label:'扩建锡矿冶炼实业', note:'实业升级1城 · 银元+2400', eff:{ industry:1, silver:2400 } },
      { label:'借道法国采购法械', note:'解锁【法械】 · 法国友好+14 · 银元-1800', eff:{ gear:'法械', rel:{F_FR:14}, silver:-1800 } },
    ]},
  ],
  S_MA: [
    { id:'FMA_1', title:'河西骑军整编与边贸盐税', desc:'陇右骏马天下闻名，骑兵机动冠绝西北，需统筹青宁甘三地军需。', opts:[
      { label:'扩编精锐骑兵旅', note:'兵役+3200 · 全军熟练+6 · 银元-1200', eff:{ reserve:3200, xp:6, silver:-1200 } },
      { label:'整顿盐茶边贸充库', note:'银元+3200 · 稳定+5', eff:{ silver:3200, stability:5 } },
    ]},
  ],
};

function getTurnEvent(s) {
  const fired = new Set(s.firedEvents || []);
  const t = s.t;
  const me = s.me;

  // 1. 优先匹配当季时间窗内的玩家势力专属事件（让国民政府玩家深度体验广州→南京→抗战主线）
  const facPool = FACTION_EVENTS[me] || [];
  const winFacEvt = facPool.find(e => e.t0 !== undefined && t >= e.t0 && t <= e.t1 && !fired.has(e.id));
  if (winFacEvt && (t % 2 === 0 || !ERA_EVENTS.find(e => t >= e.t0 && t <= e.t1 && !fired.has(e.id)))) {
    return Object.assign({ layer: `${s.factions[me]?.short || ''}专属` }, winFacEvt);
  }
  // 2. 时代背景大事件
  const era = ERA_EVENTS.find(e => t >= e.t0 && t <= e.t1 && !fired.has(e.id));
  if (era) {
    return Object.assign({ layer: '时代大事件' }, era);
  }
  // 3. 其余未触发的专属事件
  const fEvt = facPool.find(e => !fired.has(e.id) && (e.t0 === undefined || t >= e.t0));
  if (fEvt) {
    return Object.assign({ layer: `${s.factions[me]?.short || ''}专属` }, fEvt);
  }
  // 4. 动态社会/派系特殊事件
  const idx = globalThis.DB.hash32(s.seed || 1, t, 77) % DYNAMIC_EVENTS.length;
  const dyn = DYNAMIC_EVENTS[idx];
  return Object.assign({ layer: '时局特报', id: `${dyn.id}_t${t}` }, dyn);
}

function chooseEvent(s, evt, optIndex) {
  if (!evt || !evt.opts?.[optIndex]) return '选项无效';
  const opt = evt.opts[optIndex];
  const summary = applyEffects(s, s.me, opt.eff);
  s.firedEvents ??= [];
  if (!s.firedEvents.includes(evt.id)) s.firedEvents.push(evt.id);
  s.worldBook ??= [];
  s.worldBook.unshift(`[${globalThis.DB.shortDate(s.t)}] 事件《${evt.title}》选「${opt.label}」→ ${summary}`);
  if (s.worldBook.length > 24) s.worldBook.length = 24;
  return summary;
}

globalThis.Stories = Object.freeze({
  ERA_EVENTS,
  DYNAMIC_EVENTS,
  FACTION_EVENTS,
  getTurnEvent,
  chooseEvent,
  applyEffects,
});
})();
