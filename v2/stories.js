/* WORLD OS · 民国沙盘 (WOS-ROC v2.0) 强因果强制急电与历史事件引擎
   每季开局强制弹出 1 份核心急电：
   1. 玩家势力旗舰历史主线（国民政府 22+ 强实效事件，真实宣战、易帜、分裂、统战、授械）
   2. 政治派系与低拥戴将领危机动态急电（党外有党、党内有派、忠奸倒戈有因可循）
   3. 时代背景大事件（1925–1945 全覆盖）
   4. 民国时局特报（工潮、商绅、外洋军火商、报界社论） */
(() => {
'use strict';

const clamp = (x, l, h) => Math.max(l, Math.min(h, x));
const siteName = k => globalThis.DB?.sites?.[k]?.name || k;

function applyEffects(s, fid, eff = {}) {
  const f = s.factions[fid];
  if (!f) return '势力无效';
  const notes = [];

  if (eff.silver) { f.silver = Math.max(0, Math.round(f.silver + eff.silver)); notes.push(`银元 ${eff.silver >= 0 ? '+' : ''}${eff.silver}`); }
  if (eff.arms) { f.arms = clamp(Math.round((f.arms || 0) + eff.arms), 0, 999); notes.push(`常规军械 ${eff.arms >= 0 ? '+' : ''}${eff.arms}`); }
  if (eff.heavy) { f.heavy = clamp(Math.round((f.heavy || 0) + eff.heavy), 0, 300); notes.push(`重炮/外械 ${eff.heavy >= 0 ? '+' : ''}${eff.heavy}`); }
  if (eff.nationalism) { f.nationalism = clamp(Math.round(f.nationalism + eff.nationalism), 10, 100); notes.push(`民气 ${eff.nationalism >= 0 ? '+' : ''}${eff.nationalism}`); }
  if (eff.legitimacy) { f.legitimacy = clamp(Math.round(f.legitimacy + eff.legitimacy), 10, 100); notes.push(`法统 ${eff.legitimacy >= 0 ? '+' : ''}${eff.legitimacy}`); }
  if (eff.stability) { f.stability = clamp(Math.round(f.stability + eff.stability), 10, 100); notes.push(`稳定 ${eff.stability >= 0 ? '+' : ''}${eff.stability}`); }
  if (eff.inflation) { f.inflation = clamp(Math.round((f.inflation || 0) + eff.inflation), 0, 80); notes.push(`通胀 ${eff.inflation >= 0 ? '+' : ''}${eff.inflation}%`); }

  if (eff.wingDelta && typeof eff.wingDelta === 'object' && globalThis.Rules?.shiftWingMood) {
    const wn = globalThis.Rules.shiftWingMood(s, fid, eff.wingDelta);
    if (wn) notes.push(`派系：${wn}`);
  }
  if (eff.reserve) {
    const cap = f.capital || Object.keys(s.cities).find(c => s.cities[c].owner === fid);
    if (cap && s.cities[cap]) {
      s.cities[cap].reserve = clamp(s.cities[cap].reserve + eff.reserve, 0, s.cities[cap].reserve_cap);
      f.reserve = Object.values(s.cities).filter(c => c.owner === fid).reduce((a, c) => a + c.reserve, 0);
      notes.push(`兵役 ${eff.reserve >= 0 ? '+' : ''}${eff.reserve}`);
    }
  }
  if (eff.autonomy) {
    for (const c of Object.values(s.cities)) if (c.owner === fid) c.autonomy = clamp(c.autonomy + eff.autonomy, 5, 80);
    notes.push(`全境自治 ${eff.autonomy >= 0 ? '+' : ''}${eff.autonomy}%`);
  }
  if (eff.industry) {
    const cand = Object.values(s.cities).find(c => c.owner === fid && c.industry < 3);
    if (cand) { cand.industry += 1; notes.push(`${siteName(cand.id)}实业升至 ${cand.industry} 级`); }
  }
  if (eff.policy && typeof eff.policy === 'object') {
    f.policies ??= {};
    for (const [k, v] of Object.entries(eff.policy)) { f.policies[k] = v; notes.push(`颁布【${v}】`); }
  }
  if (eff.loyalty) {
    for (const p of Object.values(s.people)) if (p.faction_id === fid && p.alive) p.loyalty = clamp((p.loyalty || 60) + eff.loyalty, 10, 100);
    notes.push(`全员拥戴 ${eff.loyalty >= 0 ? '+' : ''}${eff.loyalty}`);
  }
  if (eff.rel && typeof eff.rel === 'object') {
    for (const [to, val] of Object.entries(eff.rel)) {
      if (!s.factions[to]) continue;
      s.relations[fid] ??= {}; s.relations[to] ??= {};
      s.relations[fid][to] = clamp((s.relations[fid][to] || 0) + val, -100, 100);
      s.relations[to][fid] = s.relations[fid][to];
      notes.push(`${s.factions[to].short}友好 ${val >= 0 ? '+' : ''}${val}`);
    }
  }
  if (eff.gear && !f.gearUnlocked.includes(eff.gear)) {
    f.gearUnlocked.push(eff.gear);
    notes.push(`解锁【${eff.gear}】`);
  }
  if (eff.xp) {
    for (const u of Object.values(s.units)) if (u.faction_id === fid) u.xp = clamp(u.xp + eff.xp, 0, 100);
    notes.push(`全军熟练 ${eff.xp >= 0 ? '+' : ''}${eff.xp}`);
  }
  // --- v2.0 真实世界结构变化 ---
  if (Array.isArray(eff.declareWar)) {
    const names = [];
    for (const tgt of eff.declareWar) {
      if (s.factions[tgt] && !s.factions[tgt].eliminated && globalThis.Rules?.declareWar?.(s, fid, tgt)) {
        names.push(s.factions[tgt].short);
      }
    }
    if (names.length) notes.push(`正式宣战：${names.join('、')}`);
  }
  if (Array.isArray(eff.truce)) {
    const [tgt, turns] = eff.truce;
    if (s.factions[tgt]) {
      globalThis.Rules?.makePeace?.(s, fid, tgt, turns || 8);
      notes.push(`与${s.factions[tgt].short}停战 ${turns || 8} 季`);
    }
  }
  if (eff.ally && s.factions[eff.ally] && !s.factions[eff.ally].eliminated) {
    globalThis.Rules?.makePeace?.(s, fid, eff.ally, 12);
    s.relations[fid] ??= {}; s.relations[eff.ally] ??= {};
    s.relations[fid][eff.ally] = clamp((s.relations[fid][eff.ally] || 0) + 25, -100, 100);
    s.relations[eff.ally][fid] = s.relations[fid][eff.ally];
    notes.push(`结好停战：${s.factions[eff.ally].short}`);
  }
  if (eff.vassal && s.factions[eff.vassal] && !s.factions[eff.vassal].eliminated && !s.factions[eff.vassal].isForeign) {
    s.factions[eff.vassal].vassalOf = fid;
    globalThis.Rules?.makePeace?.(s, fid, eff.vassal, 16);
    notes.push(`${s.factions[eff.vassal].name}奉正朔归附！`);
  }
  if (eff.unitedFront) {
    s.unitedFront ??= [];
    for (const k of ['S_KMT','S_CPC','S_JIN','S_GUX','S_YUE','S_CHUAN','S_DIAN','S_MA','S_FENG']) {
      if (s.factions[k] && !s.factions[k].eliminated && !s.unitedFront.includes(k)) s.unitedFront.push(k);
    }
    for (let i = 0; i < s.unitedFront.length; i++) {
      for (let j = i + 1; j < s.unitedFront.length; j++) {
        globalThis.Rules?.makePeace?.(s, s.unitedFront[i], s.unitedFront[j], 16);
      }
      globalThis.Rules?.declareWar?.(s, 'F_JP', s.unitedFront[i]);
    }
    notes.push('全国抗日民族统一战线成立！');
  }
  if (Array.isArray(eff.transferCity)) {
    const [cid, toFid] = eff.transferCity;
    if (s.cities[cid] && s.factions[toFid] && !s.factions[toFid].eliminated) {
      s.cities[cid].owner = toFid;
      notes.push(`${siteName(cid)}易帜归${s.factions[toFid].short}`);
    }
  }
  if (eff.spawnUnit) {
    const { name, city, soldiers = 4000, heavyLvl = 0, xp = 50 } = eff.spawnUnit;
    const loc = s.cities[city]?.owner === fid ? city : (f.capital || Object.keys(s.cities).find(c => s.cities[c].owner === fid));
    if (loc) {
      const cmd = Object.values(s.people).find(p => p.alive && p.faction_id === fid && !globalThis.Rules.post(s, fid, p.id) && (p.slots?.将略 || 0) >= 1)
               || Object.values(s.people).find(p => p.alive && p.faction_id === fid && (p.slots?.将略 || 0) >= 1);
      const id = 'U_' + fid.slice(2) + '_' + (Math.max(0, ...Object.keys(s.units).map(k => +k.split('_').pop() || 0)) + 1);
      s.units[id] = {
        id, name: name || '新编教导旅', faction_id: fid, location: loc, homeCity: loc, tier: 2,
        soldiers, capacity: 6000, xp, commander: cmd?.id || null, deputy: null,
        doctrineGear: null, attachments: heavyLvl >= 1 ? ['山野炮兵营'] : ['重机枪连'],
        eqRatio: 1.0, heavyLvl, muster_turn: -1, attachment_turn: -1, short: false, campaign_seasons: 0,
      };
      notes.push(`新编成军：${name}（驻${siteName(loc)}）`);
    }
  }
  if (eff.purgeLowest) {
    const shaky = Object.values(s.people).filter(p => p.alive && p.faction_id === fid && globalThis.Rules.post(s, fid, p.id)).sort((a, b) => a.loyalty - b.loyalty)[0];
    if (shaky) notes.push(globalThis.Rules.leaderAction(s, fid, shaky.id, 'purge'));
  }
  if (eff.bribeWing && f.wings?.length) {
    const w = f.wings.find(x => x.id === eff.bribeWing);
    if (w) { globalThis.Rules.shiftWingMood(s, fid, { [w.id]: 14 }); notes.push(`安抚【${w.name}】态度+14`); }
  }
  return notes.join(' · ') || '已留档备考';
}

// 1. 国民政府旗舰强主线历史事件（1925–1945 全流程 22 件）
const KMT_EVENTS = [
  { id:'KMT_00', t0:0, t1:0, title:'总理病逝北平·广州大本营定策', desc:'民国十四年三月十二日，孙中山先生逝世于北平，“革命尚未成功，同志仍需努力”。广州大本营急议今后大计：是依托黄埔军校与苏联军援加快整军北伐，还是先安抚元老、江浙财团与地方实力派？',
    opts:[
      { label:'秉承遗训·扩军备战', note:'黄埔军系+10 · 常规军械+25 · 重炮+6 · 民气+6 · 元老-6', eff:{ wingDelta:{mil:10, elder:-6}, arms:25, heavy:6, nationalism:6 } },
      { label:'联俄容共·广泛动员', note:'改组派+12 · 苏联友好+15 · 兵役+4000 · 财团-6', eff:{ wingDelta:{left:12, fin:-6}, rel:{F_SU:15}, reserve:4000, nationalism:8 } },
      { label:'稳健护商·平衡各派', note:'财团+10 · 元老+8 · 地方派+6 · 银元+3000', eff:{ wingDelta:{fin:10, elder:8, local:6}, silver:3000, stability:4 } },
    ]},
  { id:'KMT_01', t0:1, t1:1, title:'五卅惨案与省港大罢工', desc:'上海租界巡捕枪杀罢工工人与学生，粤港十余万工友誓起声援，反帝浪潮席卷珠江两岸！如何定调直接考验革命民气与商埠税源。',
    opts:[
      { label:'力挺工潮·抵制洋货', note:'民气+12 · 改组派+8 · 常规军械+15 · 英国友好-16 · 财团-6', eff:{ nationalism:12, wingDelta:{left:8, fin:-6}, arms:15, rel:{F_UK:-16} } },
      { label:'斡旋复工·保全税源', note:'银元+3200 · 财团+8 · 英国友好+10 · 民气-6 · 改组派-8', eff:{ silver:3200, wingDelta:{fin:8, left:-8}, rel:{F_UK:10}, nationalism:-6 } },
    ]},
  { id:'KMT_02', t0:2, t1:2, title:'廖仲恺遇刺·广州政局大震荡', desc:'财政部长廖仲恺于党部遇刺，党内左右派系猜忌瞬间白热化！黄埔与改组派力主追查元老右翼，中枢面临首次洗牌。',
    opts:[
      { label:'彻查右翼·巩固党军大权', note:'黄埔+8 · 改组+6 · 法统+6 · 元老-14 · 稳定-4', eff:{ wingDelta:{mil:8, left:6, elder:-14}, legitimacy:6, stability:-4 } },
      { label:'从宽息事·力保党内团结', note:'元老+8 · 财团+6 · 地方派+6 · 改组派-8', eff:{ wingDelta:{elder:8, fin:6, local:6, left:-8}, stability:5 } },
    ]},
  { id:'KMT_03', t0:3, t1:3, title:'东征肃清粤东与新军成编', desc:'陈炯明残部盘踞粤东惠潮，黄埔教导团请缨东征。一举肃清后方可高枕无忧准备北伐。',
    opts:[
      { label:'亲督东征·就地整编降军', note:'新编【东征独立旅】驻广州 · 常规军械+25 · 黄埔+8 · 银元-1400', eff:{ spawnUnit:{name:'东征独立旅', city:'C43', soldiers:4200, xp:56}, arms:25, wingDelta:{mil:8}, silver:-1400 } },
      { label:'收抚地方·充实后方银库', note:'银元+3600 · 地方派+8 · 重炮+6', eff:{ silver:3600, wingDelta:{local:8}, heavy:6, autonomy:-6 } },
    ]},
  { id:'KMT_04', t0:4, t1:5, title:'中山舰事件·军权与党权摊牌', desc:'广州暗流涌动，黄埔军系与改组派及苏联顾问摩擦加剧。“党外有党、党内有派”的裂痕摆在台面。',
    opts:[
      { label:'铁腕整饬·收拢军权于黄埔', note:'黄埔+12 · 元老+6 · 改组派-14 · 苏联友好-12 · 熟练+5', eff:{ wingDelta:{mil:12, elder:6, left:-14}, rel:{F_SU:-12}, xp:5 } },
      { label:'调停妥协·留用苏联顾问与军援', note:'改组+10 · 重炮+10 · 常规军械+20 · 苏联友好+12 · 黄埔-8', eff:{ wingDelta:{left:10, mil:-8}, heavy:10, arms:20, rel:{F_SU:12} } },
    ]},
  { id:'KMT_05', t0:6, t1:7, title:'北伐誓师·讨伐吴孙两系！', desc:'“打倒列强，除军阀！”国民革命军十万健儿誓师出关，剑指两湖直系与东南五省联军。请即下达宣战通电并筹措北伐前锋重装！',
    opts:[
      { label:'誓师北伐·电邀新桂系合流', note:'正式宣战【直系/五省联军】· 与桂系结好停战 · 重炮+12 · 常规军械+35 · 民气+10', eff:{ declareWar:['S_ZHI','S_SUN'], ally:'S_GUX', heavy:12, arms:35, nationalism:10, wingDelta:{mil:8, local:6} } },
      { label:'全线出击·号召全国工农声援', note:'正式宣战【直系/五省联军】· 兵役+5000 · 常规军械+30 · 改组+10 · 民气+12', eff:{ declareWar:['S_ZHI','S_SUN'], reserve:5000, arms:30, nationalism:12, wingDelta:{left:10, fin:-4} } },
    ]},
  { id:'KMT_06', t0:8, t1:9, title:'两湖捷报与收回汉口英租界', desc:'北伐军势如破竹，长江民众群起响应，英租界交涉爆发。是强硬收回主权，还是暂顾外商财团？',
    opts:[
      { label:'据理力争·收回租界主权', note:'民气+12 · 法统+8 · 改组+8 · 英国友好-15', eff:{ nationalism:12, legitimacy:8, wingDelta:{left:8}, rel:{F_UK:-15} } },
      { label:'折中接管·稳住外贸银根', note:'银元+3800 · 财团+8 · 英国友好+10', eff:{ silver:3800, wingDelta:{fin:8}, rel:{F_UK:10} } },
    ]},
  { id:'KMT_07', t0:9, t1:11, title:'宁汉分合·江浙财团与清党抉择', desc:'北伐军逼近沪宁，江浙财团允诺大笔军费与公债承销，条件是清肃激进工潮、与苏联及左翼划清界限。',
    opts:[
      { label:'倚重江浙财团·奠都南京', note:'银元+6000 · 财团+14 · 元老+10 · 改组派-18 · 苏联友好-25', eff:{ silver:6000, wingDelta:{fin:14, elder:10, left:-18}, rel:{F_SU:-25, F_US:14}, legitimacy:8 } },
      { label:'坚持联工护农·维持改组路线', note:'改组+14 · 兵役+5000 · 常规军械+30 · 财团-16 · 银元-1500', eff:{ wingDelta:{left:14, fin:-16}, reserve:5000, arms:30, silver:-1500 } },
    ]},
  { id:'KMT_08', t0:12, t1:14, title:'二次北伐与济南惨案', desc:'日军借口护侨在济南制造惨案阻挠北伐，举国震怒！',
    opts:[
      { label:'暂避日锋·集中兵力直捣平津', note:'宣战【直鲁联军】· 法统+8 · 黄埔+6 · 民气-5', eff:{ declareWar:['S_LU'], legitimacy:8, wingDelta:{mil:6}, nationalism:-5 } },
      { label:'通电抗日·誓雪国耻', note:'民气+14 · 熟练+6 · 日本友好-25 · 改组+8', eff:{ nationalism:14, xp:6, rel:{F_JP:-25}, wingDelta:{left:8} } },
    ]},
  { id:'KMT_09', t0:14, t1:16, title:'皇姑屯惊变·东北易帜大局', desc:'张作霖遇害，关外群龙无首。张学良暗通南京，只要条件得宜即可改旗易帜、形式统一！',
    opts:[
      { label:'优礼拉拢·促成东北易帜', note:'奉系正式归附奉正朔！· 法统+14 · 民气+10 · 银元-2000', eff:{ vassal:'S_FENG', legitimacy:14, nationalism:10, silver:-2000, wingDelta:{elder:6, local:6} } },
      { label:'施压收权·另作关外谋划', note:'常规军械+25 · 黄埔+6 · 奉系友好-15', eff:{ arms:25, wingDelta:{mil:6}, rel:{S_FENG:-15} } },
    ]},
  { id:'KMT_10', t0:17, t1:20, title:'全国编遣会议·削藩还是妥协？', desc:'军阀混战虽暂歇，百万大军拖垮财政。强行裁军恐逼迫晋绥、西北、桂系联手倒戈，妥协则国库难支！',
    opts:[
      { label:'保留各系番号·厚饷安抚', note:'地方派+14 · 稳定+8 · 银元-2500 · 自治+4%', eff:{ wingDelta:{local:14}, stability:8, silver:-2500, autonomy:4 } },
      { label:'强推编遣·裁汰地方私军', note:'银元+4500 · 财团+10 · 地方派-20（恐引爆中原大战！）', eff:{ silver:4500, wingDelta:{fin:10, local:-20}, autonomy:-8 } },
    ]},
  { id:'KMT_11', t0:21, t1:23, title:'中原大战风云骤起', desc:'反蒋各派沿陇海、津浦线集结，电报交驰，中央正朔遭遇空前挑战！',
    opts:[
      { label:'重赏决战·巩固中枢军威', note:'宣战【晋绥/西北】· 常规军械+40 · 重炮+12 · 银元-2500', eff:{ declareWar:['S_JIN','S_GMJ'], arms:40, heavy:12, silver:-2500, wingDelta:{mil:10} } },
      { label:'电报分化·许利瓦解联盟', note:'与晋绥停战结好 · 地方派+12 · 法统+6 · 银元-2000', eff:{ ally:'S_JIN', wingDelta:{local:12}, legitimacy:6, silver:-2000 } },
    ]},
  { id:'KMT_12', t0:25, t1:28, title:'九一八事变·白山黑水告急', desc:'关东军突袭沈阳北大营，东三省告急！全国青年呼吁停止内战一致对外。',
    opts:[
      { label:'通电谴责·厉兵秣马备战', note:'民气+16 · 兵役+5000 · 重炮+10 · 日本友好-30', eff:{ nationalism:16, reserve:5000, heavy:10, rel:{F_JP:-30}, wingDelta:{left:8, mil:6} } },
      { label:'诉诸国联·先安内后攘外', note:'美国友好+12 · 财团+6 · 民气-10 · 改组派-12', eff:{ rel:{F_US:12, F_UK:8}, wingDelta:{fin:6, left:-12}, nationalism:-10 } },
    ]},
  { id:'KMT_13', t0:29, t1:32, title:'一·二八淞沪抗战', desc:'十九路军在上海闸北奋起抗敌，全国捐资慰劳，海内外华人同仇敌忾。',
    opts:[
      { label:'拨饷援沪·振奋全国民气', note:'民气+12 · 熟练+6 · 常规军械+25 · 银元-1800', eff:{ nationalism:12, xp:6, arms:25, silver:-1800, wingDelta:{local:6, mil:6} } },
      { label:'借重英美斡旋停火', note:'银元+2600 · 英国友好+10 · 民气-6', eff:{ silver:2600, rel:{F_UK:10}, nationalism:-6 } },
    ]},
  { id:'KMT_14', t0:33, t1:37, title:'中德易货·德械整军开端', desc:'德国军事顾问团与资源委员会接洽，愿以钨砂矿产换取德制山野炮与全套步兵装备。',
    opts:[
      { label:'签约引进德械重炮', note:'重炮/外械+22 · 解锁【德械】 · 德国友好+20 · 银元-2600', eff:{ heavy:22, gear:'德械', rel:{F_DE:20}, silver:-2600, wingDelta:{mil:10} } },
      { label:'兼顾财政·先稳币制与轻工', note:'银元+4000 · 财团+10 · 德国友好+8', eff:{ silver:4000, wingDelta:{fin:10}, rel:{F_DE:8} } },
    ]},
  { id:'KMT_15', t0:38, t1:42, title:'白银风潮与法币改革', desc:'美国白银法案致使国内现银外流，钱庄挤兑！孔祥熙与宋子文力主统制币制稳定金融。',
    opts:[
      { label:'发行法币·集中全国银根', note:'银元+5500 · 财团+12 · 通胀-5% · 美国友好+10', eff:{ silver:5500, wingDelta:{fin:12}, inflation:-5, rel:{F_US:10}, legitimacy:6 } },
      { label:'严禁白银外流·稳住地方商帮', note:'地方派+8 · 自治-5% · 银元+2400', eff:{ wingDelta:{local:8}, autonomy:-5, silver:2400 } },
    ]},
  { id:'KMT_16', t0:44, t1:48, title:'西安事变·停战联合抗日', desc:'张学良、杨虎城发动兵谏，全国各界恳请停止内战、共赴国难！这一抉择将决定全民族命运。',
    opts:[
      { label:'接受倡议·组成抗日民族统一战线', note:'全国统一战线成立！全线对日宣战 · 民气+18 · 重炮+14 · 全员拥戴+10', eff:{ unitedFront:true, nationalism:18, heavy:14, loyalty:10, wingDelta:{left:12, local:12} } },
      { label:'暂缓全面摊牌·秘密整备防线', note:'常规军械+35 · 银元+2500 · 民气-8', eff:{ arms:35, silver:2500, nationalism:-8 } },
    ]},
  { id:'KMT_17', t0:49, t1:53, title:'卢沟桥事变·全民族抗战爆发', desc:'“地无分南北，人无分老幼，皆有守土抗战之责！”大时代铁血考验全面开启。',
    opts:[
      { label:'全国总动员·死守国门！', note:'抗日统战全线开战 · 兵役+6000 · 常规军械+45 · 重炮+16 · 民气+16', eff:{ unitedFront:true, reserve:6000, arms:45, heavy:16, nationalism:16, wingDelta:{mil:10, left:10, local:10} } },
      { label:'以空间换时间·统筹内迁', note:'抗日统战开启 · 实业升级1城 · 银元+4000 · 民气+10', eff:{ unitedFront:true, industry:1, silver:4000, nationalism:10 } },
    ]},
  { id:'KMT_18', t0:54, t1:58, title:'工矿内迁与苏联援华', desc:'民生公司抢运沿海机器入川，中苏易货协定运来大量步炮军械。',
    opts:[
      { label:'优先保障兵工内迁与苏械', note:'重炮/外械+20 · 解锁【苏械】 · 实业升级1城 · 苏联友好+16', eff:{ heavy:20, gear:'苏械', industry:1, rel:{F_SU:16} } },
      { label:'扩建西南学界与后方粮仓', note:'稳定+8 · 民气+12 · 兵役+4500', eff:{ stability:8, nationalism:12, reserve:4500 } },
    ]},
  { id:'KMT_19', t0:59, t1:63, title:'河内艳电·汪系叛逃危机', desc:'主和派摇摆人物秘密通日脱党，“忠奸之辨”震惊中外！',
    opts:[
      { label:'通电开除·严惩附逆分子', note:'清洗拥戴最低将官 · 民气+14 · 法统+10', eff:{ purgeLowest:true, nationalism:14, legitimacy:10 } },
      { label:'稳抚观望各系·防备连锁哗变', note:'全员拥戴+10 · 地方派+10 · 银元-2000', eff:{ loyalty:10, wingDelta:{local:10}, silver:-2000 } },
    ]},
  { id:'KMT_20', t0:64, t1:69, title:'太平洋战争与美械援华', desc:'珍珠港事变爆发，美国全面参战，驼峰航线与租借法案为大后方输血！',
    opts:[
      { label:'全力争取美械重装与贷款', note:'解锁【美械】 · 重炮/外械+28 · 银元+6000 · 美国友好+20', eff:{ gear:'美械', heavy:28, silver:6000, rel:{F_US:20} } },
      { label:'借机推进废除不平等条约', note:'民气+16 · 法统+14 · 英国友好+12', eff:{ nationalism:16, legitimacy:14, rel:{F_UK:12} } },
    ]},
  { id:'KMT_21', t0:70, t1:76, title:'中英美平等新约签署', desc:'百年屈辱条约终告废除，中国列席四强，战后建国蓝图展开。',
    opts:[
      { label:'筹备战后重工业与铁路网', note:'实业升级1城 · 常规军械+40 · 法统+12', eff:{ industry:1, arms:40, legitimacy:12 } },
      { label:'扩训反攻远征军主力', note:'熟练+10 · 重炮+16 · 民气+10', eff:{ xp:10, heavy:16, nationalism:10 } },
    ]},
  { id:'KMT_22', t0:77, t1:82, title:'黎明前夜·全线大反攻', desc:'反法西斯同盟势如破竹，神州大地迎来胜利曙光！',
    opts:[
      { label:'全线反攻光复失地', note:'民气+18 · 常规军械+50 · 重炮+20 · 熟练+10', eff:{ nationalism:18, arms:50, heavy:20, xp:10 } },
      { label:'通电筹开战后建国会议', note:'法统+18 · 稳定+12 · 全员拥戴+10', eff:{ legitimacy:18, stability:12, loyalty:10 } },
    ]},
];

// 2. 通用时代大事件（非国府势力或节点补位）
const ERA_EVENTS = [
  { id:'E1925_0', t0:0, t1:1, title:'总理遗嘱·北上逝世', desc:'孙中山先生逝世北平，举国震动，各派竞相借大义争取民气与正朔。',
    opts:[
      { label:'通电致哀·明示护法', note:'民气+8 · 法统+6 · 银元-1000', eff:{ nationalism:8, legitimacy:6, silver:-1000 } },
      { label:'保境安民·充实军备', note:'常规军械+25 · 银元+1200', eff:{ arms:25, silver:1200 } },
    ]},
  { id:'E1925_1', t0:1, t1:3, title:'五卅惨案与民族醒觉', desc:'上海租界惨案引发全国反帝罢工浪潮，民气空前高涨。',
    opts:[
      { label:'通电声援·号召抵制洋货', note:'民气+10 · 兵役+2500 · 英国友好-12', eff:{ nationalism:10, reserve:2500, rel:{F_UK:-12} } },
      { label:'斡旋商埠·稳固税源', note:'银元+2600 · 财团/商派+8', eff:{ silver:2600, wingDelta:{fin:8} } },
    ]},
  { id:'E1926_1', t0:6, t1:8, title:'北伐风云席卷长江', desc:'革命军挥师北上，全国各实力派面临战和站队的关键时刻。',
    opts:[
      { label:'扩编军备·静观其变', note:'常规军械+30 · 兵役+3000 · 银元-1200', eff:{ arms:30, reserve:3000, silver:-1200 } },
      { label:'整饬商税·以财养军', note:'银元+3200 · 稳定+5', eff:{ silver:3200, stability:5 } },
    ]},
  { id:'E1931_0', t0:25, t1:29, title:'九一八事变·关外告急', desc:'关东军夜袭沈阳北大营，抗日救亡浪潮席卷神州！',
    opts:[
      { label:'通电抗战·扩充军械', note:'民气+15 · 常规军械+35 · 日本友好-25', eff:{ nationalism:15, arms:35, rel:{F_JP:-25} } },
      { label:'稳固内部·整训劲旅', note:'熟练+8 · 银元+2000', eff:{ xp:8, silver:2000 } },
    ]},
  { id:'E1937_0', t0:49, t1:54, title:'卢沟桥事变·全面抗战', desc:'全面抗战爆发，全国各派系捐弃前嫌共赴国难！',
    opts:[
      { label:'共御外侮·加入统一战线', note:'加入抗日统战 · 民气+16 · 重炮+10', eff:{ unitedFront:true, nationalism:16, heavy:10 } },
      { label:'固守防区·蓄力备战', note:'兵役+4500 · 常规军械+35', eff:{ reserve:4500, arms:35 } },
    ]},
  { id:'E1945_0', t0:78, t1:82, title:'黎明前夜·大反攻时刻', desc:'反法西斯战争胜利在望，神州迎来战后新局！',
    opts:[
      { label:'誓师反攻收复失地', note:'民气+15 · 熟练+10 · 常规军械+40', eff:{ nationalism:15, xp:10, arms:40 } },
      { label:'筹备建国休养生息', note:'法统+15 · 稳定+10 · 银元+4000', eff:{ legitimacy:15, stability:10, silver:4000 } },
    ]},
];

// 3. 民国社会时局特报（填补非大节点季度）
const DYNAMIC_EVENTS = [
  { id:'D_STRIKE', title:'纱厂与铁路工人罢工', desc:'工潮与反欠饷呼声交织，沿线运输受阻，商埠各报连发社论。',
    opts:[
      { label:'拨款加薪·安抚工团', note:'银元-1200 · 民气+6 · 稳定+5 · 改组/左派+6', eff:{ silver:-1200, nationalism:6, stability:5, wingDelta:{left:6} } },
      { label:'强令复工·保住税源', note:'银元+1400 · 财团+5 · 改组/左派-6 · 民气-5', eff:{ silver:1400, wingDelta:{fin:5, left:-6}, nationalism:-5 } },
    ]},
  { id:'D_ARMS_SHIP', title:'外洋军火商秘密抵港', desc:'一批崭新步枪与山野炮滞留口岸，中间人开价公道，机会难得。',
    opts:[
      { label:'购入重炮/外械一批', note:'重炮/外械+10 · 常规军械+15 · 银元-2000', eff:{ heavy:10, arms:15, silver:-2000 } },
      { label:'只购常规步枪弹药', note:'常规军械+30 · 银元-1100', eff:{ arms:30, silver:-1100 } },
      { label:'谢绝军售·留银兴业', note:'银元+800 · 财团+4', eff:{ silver:800, wingDelta:{fin:4} } },
    ]},
  { id:'D_MERCHANT', title:'民族实业家捐资兴办兵工', desc:'本土商绅与留洋工程师上书，愿集资扩建机器厂与面粉厂。',
    opts:[
      { label:'减税扶持·扩建实业', note:'实业升级1城 · 常规军械+20 · 财团+6 · 银元-1500', eff:{ industry:1, arms:20, wingDelta:{fin:6}, silver:-1500 } },
      { label:'抽调捐输·先充军费', note:'银元+3200 · 财团-6 · 民气-3', eff:{ silver:3200, wingDelta:{fin:-6}, nationalism:-3 } },
    ]},
  { id:'D_PRESS', title:'《申报》社论直批苛政', desc:'租界报界发表长文抨击厘金截留与派系倾轧，引发舆论震荡。',
    opts:[
      { label:'虚心纳谏·整顿吏治', note:'全境自治-5% · 民气+6 · 法统+4 · 地方派-4', eff:{ autonomy:-5, nationalism:6, legitimacy:4, wingDelta:{local:-4} } },
      { label:'发表通电稳住各系', note:'地方派+6 · 元老+4 · 民气-3', eff:{ wingDelta:{local:6, elder:4}, nationalism:-3 } },
    ]},
  { id:'D_CADETS', title:'青年学子踊跃投笔从戎', desc:'各地大学与中学发起救国讲演，大批热血青年赴军校报名。',
    opts:[
      { label:'择优编训·补充精锐', note:'兵役+3200 · 全军熟练+4 · 民气+5', eff:{ reserve:3200, xp:4, nationalism:5 } },
      { label:'倡导工学救国·充实兵工', note:'常规军械+22 · 银元+1000', eff:{ arms:22, silver:1000 } },
    ]},
];

const FACTION_EVENTS = { S_KMT: KMT_EVENTS };

function buildWingCrisisEvent(s) {
  const me = s.me;
  const f = s.factions[me];
  if (!f?.wings?.length) return null;
  const crisisWing = f.wings.filter(w => (w.mood ?? 55) < 35).sort((a, b) => a.mood - b.mood)[0];
  if (!crisisWing) return null;
  return {
    id: `CRISIS_${crisisWing.id}_t${s.t}`,
    layer: '派系危机急电',
    title: `【急电】${crisisWing.name}公开通电抗议！`,
    desc: `${crisisWing.name}当前对中枢态度仅 ${crisisWing.mood}（诉求：${crisisWing.demand}）。代表人物暗中串联，声称若中枢不予答复，将截留税款或令部属在战场上保存实力！`,
    opts: [
      { label: '妥协让步·许诺分权拨饷', note: `银元-1500 · ${crisisWing.name}+18 · 法统-4`, eff: { silver: -1500, bribeWing: crisisWing.id, legitimacy: -4 } },
      { label: '强硬清洗·撤换为首人员', note: `清洗拥戴最低官员 · 稳定-4 · 黄埔/军系+6`, eff: { purgeLowest: true, stability: -4, wingDelta: { mil: 6 } } },
      { label: '暂作安抚·刊文申明大义', note: `${crisisWing.name}+8 · 民气-3`, eff: { wingDelta: { [crisisWing.id]: 8 }, nationalism: -3 } },
    ],
  };
}

function getTurnEvent(s) {
  const fired = new Set(s.firedEvents || []);
  const t = s.t;
  const me = s.me;

  // 1. 若有派系态度<35 的紧急危机，且开局第 0 季主线已过 → 优先弹派系危机急电！
  if (t > 0) {
    const crisis = buildWingCrisisEvent(s);
    if (crisis && !fired.has(crisis.id)) return crisis;
  }

  // 2. 玩家势力专属旗舰事件（时间窗精确匹配）
  const facPool = FACTION_EVENTS[me] || [];
  const exact = facPool.find(e => e.t0 !== undefined && t >= e.t0 && t <= e.t1 && !fired.has(e.id));
  if (exact) return Object.assign({ layer: `${s.factions[me]?.short || ''}主线` }, exact);

  // 3. 时代大事件
  const era = ERA_EVENTS.find(e => t >= e.t0 && t <= e.t1 && !fired.has(e.id));
  if (era) return Object.assign({ layer: '时代大事' }, era);

  // 4. 补位未触发的过期主线事件
  const overdue = facPool.find(e => !fired.has(e.id) && (e.t0 === undefined || t >= e.t0));
  if (overdue) return Object.assign({ layer: `${s.factions[me]?.short || ''}主线` }, overdue);

  // 5. 动态民国时局特报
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
  s.worldBook.unshift(`[${globalThis.DB.shortDate(s.t)}] 《${evt.title}》选「${opt.label}」→ ${summary}`);
  if (s.worldBook.length > 30) s.worldBook.length = 30;
  return summary;
}

globalThis.Stories = Object.freeze({
  KMT_EVENTS,
  ERA_EVENTS,
  DYNAMIC_EVENTS,
  FACTION_EVENTS,
  getTurnEvent,
  chooseEvent,
  applyEffects,
});
})();
