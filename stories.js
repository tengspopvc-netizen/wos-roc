/* WORLD OS · 民国沙盘 (WOS-ROC V1) 三层明牌实效事件引擎
   第一层：时代背景大事件（1925–1945，按时间窗与局势条件动态触发，改写历史自动转架空变体）
   第二层：动态社会/派系特殊事件（学潮、罢工、哗变、军火密约、摇摆将领警示）
   第三层：玩家所选势力专属事件链（涵盖各主要势力，贴合党外有党、党内有派） */
(() => {
'use strict';

// effect 应用器：所有数值明牌可见，无暗坑，安全夹紧防 NaN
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
    { id:'FK_1', title:'黄埔校风与派系分流', desc:'黄埔军校毕业生日众，但与粤军、桂军及改组派政见摩擦频生。', opts:[
      { label:'厚植黄埔嫡系骨干', note:'全军熟练+6 · 全员拥戴-4', eff:{ xp:6, loyalty:-4 } },
      { label:'推行兼收并蓄联席会', note:'全员拥戴+10 · 银元-1200', eff:{ loyalty:10, silver:-1200 } },
    ]},
    { id:'FK_2', title:'江浙财阀与中央银行公债', desc:'上海金融巨头愿承销关税库券，但要求财政部长由财界信赖之人出任。', opts:[
      { label:'发行公债充实国库', note:'银元+5200 · 自治+3%', eff:{ silver:5200, autonomy:3 } },
      { label:'强化国库监管限额发行', note:'银元+2400 · 民气+5 · 法统+4', eff:{ silver:2400, nationalism:5, legitimacy:4 } },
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

  // 1. 优先匹配时代背景大事件
  const era = ERA_EVENTS.find(e => t >= e.t0 && t <= e.t1 && !fired.has(e.id));
  if (era) {
    return Object.assign({ layer: '时代大事件' }, era);
  }
  // 2. 其次匹配玩家势力专属事件
  const facPool = FACTION_EVENTS[me] || [];
  const fEvt = facPool.find(e => !fired.has(e.id));
  if (fEvt && t % 2 === 1) {
    return Object.assign({ layer: `${s.factions[me]?.short || ''}专属` }, fEvt);
  }
  // 3. 再次按确定性哈希选取动态特殊事件（每季 1 张保持体验感与丰富度）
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
