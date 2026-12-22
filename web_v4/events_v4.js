/* WOS-ROC v4.0 按月自动弹出历史事件库（1925–1945）
   严格对齐真实历史年月与 33 张高清配图（img/e/*.webp）；
   全部选择支效果精确映射到 v4.0 有效机制（资金/治安/商业/腐败/外械/新编部队/关系/宣战/结盟/归附/忠诚/经验/改革加速）。 */
(() => {
'use strict';

const ym = (y, m) => (y - 1925) * 12 + (m - 1);

// 国民政府 23 件主线月度历史事件（全部对应 img/e/KMT_00.webp ~ KMT_22.webp）
const KMT_EVENTS = [
  { id: 'KMT_00', turn: ym(1925, 3), img: 'KMT_00.webp',
    title: '总理病逝北平·广州大本营定策',
    desc: '民国十四年三月十二日，孙中山先生逝世于北平，“革命尚未成功，同志仍需努力”。广州大本营急议今后大计：是依托黄埔军校加快整军北伐，还是联俄广泛动员，抑或稳健护商？',
    opts: [
      { label: '秉承遗训·扩军备战', note: '全军经验+40 · 全员忠诚+5 · 外械加成+3% · 资金+120', eff: { xpAll: 40, loyaltyAll: 5, gearPct: 3, funds: 120 } },
      { label: '联俄容共·广泛动员', note: '苏联关系+20 · 全境治安+8% · 新编民兵1支 · 资金+100', eff: { rel: { F_SU: 20 }, secAll: 8, spawnUnit: { type: 'militia', lv: 1 }, funds: 100 } },
      { label: '稳健护商·充实军库', note: '资金+320 · 都城商业+1 · 全境治安+5%', eff: { funds: 320, tradeCap: 1, secAll: 5 } },
    ] },
  { id: 'KMT_01', turn: ym(1925, 5), img: 'KMT_01.webp',
    title: '五卅惨案与省港大罢工',
    desc: '上海租界巡捕枪杀罢工工人与学生，粤港十余万工友誓起声援，反帝浪潮席卷珠江两岸！如何定调直接考验民气与商埠税源。',
    opts: [
      { label: '力挺工潮·抵制洋货', note: '全军经验+35 · 全境治安+6% · 英国关系-18 · 资金+80', eff: { xpAll: 35, secAll: 6, rel: { F_UK: -18 }, funds: 80 } },
      { label: '斡旋复工·保全税源', note: '资金+300 · 英国关系+12 · 全境治安-4%', eff: { funds: 300, rel: { F_UK: 12 }, secAll: -4 } },
    ] },
  { id: 'KMT_02', turn: ym(1925, 8), img: 'KMT_02.webp',
    title: '廖仲恺遇刺·广州政局大震荡',
    desc: '财政部长廖仲恺于党部遇刺，党内各派猜忌瞬间白热化！黄埔军系力主整肃党务收拢军权，元老则主张从宽息事。',
    opts: [
      { label: '彻查主谋·收拢党军大权', note: '改革进度+8 · 全军经验+30 · 全境治安-4% · 忠诚+4', eff: { reformBoost: 8, xpAll: 30, secAll: -4, loyaltyAll: 4 } },
      { label: '从宽息事·力保内部团结', note: '全境治安+8% · 资金+180 · 全员忠诚+6', eff: { secAll: 8, funds: 180, loyaltyAll: 6 } },
    ] },
  { id: 'KMT_03', turn: ym(1925, 10), img: 'KMT_03.webp',
    title: '东征肃清粤东与新军成编',
    desc: '陈炯明残部盘踞粤东惠潮，黄埔教导团请缨东征。一举肃清后方可高枕无忧准备北伐大业。',
    opts: [
      { label: '亲督东征·整编精锐步兵', note: '新编【步兵 Lv.2】1支驻都城 · 资金-100 · 全军经验+30', eff: { spawnUnit: { type: 'infantry', lv: 2 }, funds: -100, xpAll: 30 } },
      { label: '收抚地方·充实后方银库', note: '资金+320 · 都城补给上限+2 · 全境治安+5%', eff: { funds: 320, supplyCap: 2, secAll: 5 } },
    ] },
  { id: 'KMT_04', turn: ym(1926, 3), img: 'KMT_04.webp',
    title: '中山舰事件·军权与党权摊牌',
    desc: '广州暗流涌动，黄埔军系与苏联顾问摩擦加剧。“党外有党、党内有派”的裂痕正式摆上台面。',
    opts: [
      { label: '铁腕整饬·收拢军权于黄埔', note: '全军经验+45 · 全员忠诚+6 · 苏联关系-14 · 改革进度+6', eff: { xpAll: 45, loyaltyAll: 6, rel: { F_SU: -14 }, reformBoost: 6 } },
      { label: '调停妥协·保留苏联军援', note: '外械加成+4% · 资金+220 · 苏联关系+15 · 全员忠诚-3', eff: { gearPct: 4, funds: 220, rel: { F_SU: 15 }, loyaltyAll: -3 } },
    ] },
  { id: 'KMT_05', turn: ym(1926, 7), img: 'KMT_05.webp',
    title: '北伐誓师·讨伐吴孙两系！',
    desc: '“打倒列强，除军阀！”国民革命军十万健儿誓师出关，剑指两湖直系与东南五省联军。',
    opts: [
      { label: '誓师北伐·电邀新桂系结盟', note: '宣战【直系/五省联军】· 尝试结盟【新桂系】· 外械+3% · 资金+200', eff: { declareWar: ['S_ZHI', 'S_SUN'], ally: 'S_GUX', gearPct: 3, funds: 200, xpAll: 30 } },
      { label: '全线出击·全国总动员', note: '宣战【直系/五省联军】· 新编【步兵 Lv.1】1支 · 全军兵力回满 · 全境治安+6%', eff: { declareWar: ['S_ZHI', 'S_SUN'], spawnUnit: { type: 'infantry', lv: 1 }, healAll: 100, secAll: 6 } },
    ] },
  { id: 'KMT_06', turn: ym(1927, 1), img: 'KMT_06.webp',
    title: '两湖捷报与收回汉口英租界',
    desc: '北伐军势如破竹，长江民众群起响应，英租界交涉爆发。是强硬收回主权，还是暂顾外贸银根？',
    opts: [
      { label: '据理力争·收回租界主权', note: '全境治安+10% · 全员忠诚+6 · 英国关系-16', eff: { secAll: 10, loyaltyAll: 6, rel: { F_UK: -16 } } },
      { label: '折中接管·稳住外贸银根', note: '资金+360 · 都城商业+1 · 英国关系+12', eff: { funds: 360, tradeCap: 1, rel: { F_UK: 12 } } },
    ] },
  { id: 'KMT_07', turn: ym(1927, 4), img: 'KMT_07.webp',
    title: '宁汉分合·江浙财团与清党抉择',
    desc: '北伐军逼近沪宁，江浙财团允诺巨额军费与公债承销，条件是清肃激进工潮、调整联俄路线。',
    opts: [
      { label: '倚重江浙财团·奠都南京', note: '资金+520 · 永久腐败-2% · 苏联关系-25 · 英国关系+10', eff: { funds: 520, corruptPerm: -2, rel: { F_SU: -25, F_UK: 10 } } },
      { label: '坚持联工护农·整编新旅', note: '新编【步兵 Lv.2】1支 · 全境治安+8% · 资金-120', eff: { spawnUnit: { type: 'infantry', lv: 2 }, secAll: 8, funds: -120 } },
    ] },
  { id: 'KMT_08', turn: ym(1928, 5), img: 'KMT_08.webp',
    title: '二次北伐与济南惨案',
    desc: '日军借口护侨在济南制造惨案阻挠北伐，举国震怒！如何取舍将考验北伐战略定力。',
    opts: [
      { label: '暂避日锋·集中兵力直捣平津', note: '宣战【直鲁联军】· 改革进度+6 · 资金+220 · 治安-4%', eff: { declareWar: ['S_LU'], reformBoost: 6, funds: 220, secAll: -4 } },
      { label: '通电抗日·誓雪国耻', note: '全军经验+55 · 全境治安+10% · 日本关系-25', eff: { xpAll: 55, secAll: 10, rel: { F_JP: -25 } } },
    ] },
  { id: 'KMT_09', turn: ym(1928, 12), img: 'KMT_09.webp',
    title: '皇姑屯惊变·东北易帜大局',
    desc: '张作霖遇害，关外群龙无首。张学良暗通中枢，只要条件得宜即可改旗易帜、和平结盟！',
    opts: [
      { label: '优礼拉拢·促成东北易帜', note: '与【奉系】停战结盟 · 全境治安+8% · 资金-150', eff: { ally: 'S_FENG', secAll: 8, funds: -150, loyaltyAll: 5 } },
      { label: '施压收权·强化中央军备', note: '全军经验+40 · 外械+2% · 奉系关系-15', eff: { xpAll: 40, gearPct: 2, rel: { S_FENG: -15 } } },
    ] },
  { id: 'KMT_10', turn: ym(1929, 1), img: 'KMT_10.webp',
    title: '全国编遣会议·削藩还是妥协？',
    desc: '军阀混战暂歇，百万大军拖垮财政。强推裁军恐激起地方反噬，妥协厚饷则国库承压。',
    opts: [
      { label: '厚饷安抚·稳住地方各派', note: '全境治安+10% · 全员忠诚+8 · 资金-220', eff: { secAll: 10, loyaltyAll: 8, funds: -220 } },
      { label: '强推编遣·缩减冗余开支', note: '资金+450 · 永久腐败-2% · 全境治安-6%', eff: { funds: 450, corruptPerm: -2, secAll: -6 } },
    ] },
  { id: 'KMT_11', turn: ym(1930, 5), img: 'KMT_11.webp',
    title: '中原大战风云骤起',
    desc: '反蒋各派沿陇海、津浦线集结，电报交驰，中央正朔遭遇空前挑战！',
    opts: [
      { label: '重赏决战·巩固中枢军威', note: '宣战【晋绥/西北】· 全军回满 · 外械+3% · 资金-200', eff: { declareWar: ['S_JIN', 'S_GMJ'], healAll: 100, gearPct: 3, funds: -200 } },
      { label: '电报分化·许利瓦解联盟', note: '与【晋绥】停战结盟 · 资金-180 · 全境治安+6%', eff: { ally: 'S_JIN', funds: -180, secAll: 6 } },
    ] },
  { id: 'KMT_12', turn: ym(1931, 9), img: 'KMT_12.webp',
    title: '九一八事变·白山黑水告急',
    desc: '关东军突袭沈阳北大营，东三省告急！全国青年呼吁停止内战一致对外。',
    opts: [
      { label: '通电谴责·厉兵秣马备战', note: '新编【炮兵 Lv.1】1支 · 全境治安+10% · 日本关系-30', eff: { spawnUnit: { type: 'artillery', lv: 1 }, secAll: 10, rel: { F_JP: -30 } } },
      { label: '诉诸国联·先安内后攘外', note: '资金+260 · 英国关系+12 · 全境治安-8%', eff: { funds: 260, rel: { F_UK: 12 }, secAll: -8 } },
    ] },
  { id: 'KMT_13', turn: ym(1932, 1), img: 'KMT_13.webp',
    title: '一·二八淞沪抗战',
    desc: '十九路军在上海闸北奋起抗敌，全国捐资慰劳，海内外华人同仇敌忾。',
    opts: [
      { label: '拨饷援沪·振奋全军士气', note: '全军经验+55 · 全境治安+8% · 资金-160', eff: { xpAll: 55, secAll: 8, funds: -160 } },
      { label: '借重英美斡旋停火', note: '资金+280 · 英国关系+10 · 治安-5%', eff: { funds: 280, rel: { F_UK: 10 }, secAll: -5 } },
    ] },
  { id: 'KMT_14', turn: ym(1933, 4), img: 'KMT_14.webp',
    title: '中德易货·德械整军开端',
    desc: '德国军事顾问团与资源委员会接洽，愿以钨砂矿产换取德制山野炮与全套步兵装备。',
    opts: [
      { label: '签约引进【德械】重装', note: '解锁【德械】全军战力+6% · 德国关系+20 · 资金-240', eff: { gearTag: '德械', gearPct: 6, rel: { F_DE: 20 }, funds: -240 } },
      { label: '兼顾财政·先稳金融', note: '资金+380 · 德国关系+8 · 商业都城+1', eff: { funds: 380, rel: { F_DE: 8 }, tradeCap: 1 } },
    ] },
  { id: 'KMT_15', turn: ym(1935, 11), img: 'KMT_15.webp',
    title: '白银风潮与法币改革',
    desc: '国外白银法案致使现银外流、钱庄挤兑！财长力主统一币制、发行法币稳定金融。',
    opts: [
      { label: '发行法币·集中银根', note: '资金+520 · 永久腐败-3% · 全境商业+0（都城+1）', eff: { funds: 520, corruptPerm: -3, tradeCap: 1 } },
      { label: '严禁白银外流·稳住商帮', note: '资金+260 · 全境治安+8%', eff: { funds: 260, secAll: 8 } },
    ] },
  { id: 'KMT_16', turn: ym(1936, 12), img: 'KMT_16.webp',
    title: '西安事变·停战联合抗日',
    desc: '张学良、杨虎城发动兵谏，全国各界恳请停止内战、共赴国难！',
    opts: [
      { label: '一致对外·统一战线成立', note: '对日宣战 · 与国内各派停战 · 全境治安+14% · 全员忠诚+10', eff: { unitedFront: true, secAll: 14, loyaltyAll: 10 } },
      { label: '暂缓摊牌·秘密整备防线', note: '资金+280 · 全军经验+35 · 治安-6%', eff: { funds: 280, xpAll: 35, secAll: -6 } },
    ] },
  { id: 'KMT_17', turn: ym(1937, 7), img: 'KMT_17.webp',
    title: '卢沟桥事变·全民族抗战爆发',
    desc: '“地无分南北，人无分老幼，皆有守土抗战之责！”大时代铁血考验全面开启。',
    opts: [
      { label: '全国总动员·死守国门', note: '统一抗日 · 新编【步兵 Lv.2】1支 · 全军回满 · 治安+12%', eff: { unitedFront: true, spawnUnit: { type: 'infantry', lv: 2 }, healAll: 100, secAll: 12 } },
      { label: '以空间换时间·统筹后方', note: '统一抗日 · 资金+420 · 都城补给上限+3', eff: { unitedFront: true, funds: 420, supplyCap: 3 } },
    ] },
  { id: 'KMT_18', turn: ym(1938, 3), img: 'KMT_18.webp',
    title: '工矿内迁与苏联援华',
    desc: '民生公司抢运沿海机器入川，中苏易货协定运来大量步炮军械与航空援材。',
    opts: [
      { label: '引进【苏械】强化炮火', note: '解锁【苏械】全军战力+6% · 苏联关系+18 · 都城补给+2', eff: { gearTag: '苏械', gearPct: 6, rel: { F_SU: 18 }, supplyCap: 2 } },
      { label: '扩建西南粮仓与治安网', note: '全境治安+10% · 资金+320', eff: { secAll: 10, funds: 320 } },
    ] },
  { id: 'KMT_19', turn: ym(1938, 12), img: 'KMT_19.webp',
    title: '河内艳电·汪系叛逃危机',
    desc: '主和派摇摆人物秘密通日脱党，“忠奸之辨”震惊中外！',
    opts: [
      { label: '通电开除·整肃动摇之辈', note: '全境治安+12% · 全员忠诚+8 · 全军经验+30', eff: { secAll: 12, loyaltyAll: 8, xpAll: 30 } },
      { label: '稳抚观望各系·防止哗变', note: '全员忠诚+10 · 资金-180', eff: { loyaltyAll: 10, funds: -180 } },
    ] },
  { id: 'KMT_20', turn: ym(1941, 12), img: 'KMT_20.webp',
    title: '太平洋战争与美械援华',
    desc: '珍珠港事变爆发，盟军协同反攻，驼峰航线与租借法案为大后方源源输血！',
    opts: [
      { label: '引进【美械】重装与贷款', note: '解锁【美械】全军战力+6% · 资金+600 · 全军回满', eff: { gearTag: '美械', gearPct: 6, funds: 600, healAll: 100 } },
      { label: '借机推进外交平等新约', note: '全境治安+14% · 英国关系+15 · 资金+300', eff: { secAll: 14, rel: { F_UK: 15 }, funds: 300 } },
    ] },
  { id: 'KMT_21', turn: ym(1943, 1), img: 'KMT_21.webp',
    title: '中英美平等新约签署',
    desc: '百年屈辱条约终告废除，中国列席四强，战后建国蓝图徐徐展开。',
    opts: [
      { label: '筹备战后工业与交通', note: '资金+450 · 都城商业+2 · 永久腐败-2%', eff: { funds: 450, tradeCap: 2, corruptPerm: -2 } },
      { label: '扩训反攻精锐主力', note: '全军经验+80 · 全员忠诚+8', eff: { xpAll: 80, loyaltyAll: 8 } },
    ] },
  { id: 'KMT_22', turn: ym(1945, 5), img: 'KMT_22.webp',
    title: '黎明前夜·全线大反攻',
    desc: '反法西斯同盟势如破竹，神州大地迎来胜利曙光！',
    opts: [
      { label: '全线反攻光复失地', note: '全军经验+90 · 全军回满 · 全境治安+14%', eff: { xpAll: 90, healAll: 100, secAll: 14 } },
      { label: '筹开战后建国会议', note: '资金+500 · 永久腐败-3% · 全员忠诚+10', eff: { funds: 500, corruptPerm: -3, loyaltyAll: 10 } },
    ] },
];

// 通用时代大事件（非国民政府势力游玩时按月自动弹出，对应 img/e/E*.webp）
const GENERIC_EVENTS = [
  { id: 'E1925_0', turn: ym(1925, 3), img: 'E1925_0.webp',
    title: '总理遗嘱·北上逝世',
    desc: '孙中山先生逝世北平，举国震动，各派竞相借大义争取民气与正朔。',
    opts: [
      { label: '通电致哀·整饬军纪', note: '全境治安+8% · 全员忠诚+5', eff: { secAll: 8, loyaltyAll: 5 } },
      { label: '借机筹饷·厚积实力', note: '资金+280 · 全军经验+25', eff: { funds: 280, xpAll: 25 } },
    ] },
  { id: 'E1925_1', turn: ym(1925, 5), img: 'E1925_1.webp',
    title: '五卅惨案与民族醒觉',
    desc: '上海租界惨案引发全国反帝罢工浪潮，民气空前高涨。',
    opts: [
      { label: '声援民气·收揽人心', note: '全境治安+8% · 英国关系-12 · 资金+100', eff: { secAll: 8, rel: { F_UK: -12 }, funds: 100 } },
      { label: '严保商路·稳定税源', note: '资金+280 · 治安-3%', eff: { funds: 280, secAll: -3 } },
    ] },
  { id: 'E1926_1', turn: ym(1926, 7), img: 'E1926_1.webp',
    title: '北伐风云席卷长江',
    desc: '南方革命军挥师北上，全国各实力派面临战和站队的关键时刻。',
    opts: [
      { label: '严守防区·蓄势待变', note: '全军回满 · 资金+220 · 改革进度+5', eff: { healAll: 100, funds: 220, reformBoost: 5 } },
      { label: '扩军备战·伺机出击', note: '新编【步兵 Lv.1】1支 · 全军经验+30', eff: { spawnUnit: { type: 'infantry', lv: 1 }, xpAll: 30 } },
    ] },
  { id: 'E1931_0', turn: ym(1931, 9), img: 'E1931_0.webp',
    title: '九一八事变·关外告急',
    desc: '关东军夜袭沈阳北大营，抗日救亡浪潮席卷神州！',
    opts: [
      { label: '厉兵秣马·戒备边防', note: '全境治安+10% · 外械+3% · 日本关系-25', eff: { secAll: 10, gearPct: 3, rel: { F_JP: -25 } } },
      { label: '稳固防区·保境安民', note: '资金+300 · 全员忠诚+6', eff: { funds: 300, loyaltyAll: 6 } },
    ] },
  { id: 'E1937_0', turn: ym(1937, 7), img: 'E1937_0.webp',
    title: '卢沟桥事变·全面抗战',
    desc: '全面抗战爆发，全国各派系捐弃前嫌共赴国难！',
    opts: [
      { label: '共赴国难·联合对日', note: '统一抗日 · 全军回满 · 全境治安+12%', eff: { unitedFront: true, healAll: 100, secAll: 12 } },
      { label: '保境整军·伺机协同', note: '资金+380 · 外械+4%', eff: { funds: 380, gearPct: 4 } },
    ] },
  { id: 'E1945_0', turn: ym(1945, 8), img: 'E1945_0.webp',
    title: '抗战胜利·山河重光',
    desc: '历尽艰辛，神州迎来胜利曙光，各派再度面临和平建国与势力重组的历史抉择。',
    opts: [
      { label: '庆贺胜利·休养生息', note: '全境治安+15% · 资金+450 · 永久腐败-2%', eff: { secAll: 15, funds: 450, corruptPerm: -2 } },
      { label: '整编精锐·巩固防区', note: '全军经验+80 · 全军回满', eff: { xpAll: 80, healAll: 100 } },
    ] },
];

// 4 件条件型决策插曲（低频触发，不刷屏，对应 img/e/D_*.webp）
const DECISION_EVENTS = [
  { id: 'D_ARMS_SHIP', img: 'D_ARMS_SHIP.webp', minTurn: 4,
    cond: (s, f) => Object.keys(f.wars).length > 0 && f.funds >= 180,
    title: '洋行密电·一批外械到港',
    desc: '通商口岸洋行密报：有一批欧洲过剩步炮装备可秘密交易，是否收购充实军备？',
    opts: [
      { label: '购入整备前锋', note: '资金-160 · 外械+3% · 全军回血+25', eff: { funds: -160, gearPct: 3, healAll: 25 } },
      { label: '谢绝交易·留存现金', note: '资金+60（介绍费）', eff: { funds: 60 } },
    ] },
  { id: 'D_CADETS', img: 'D_CADETS.webp', minTurn: 6,
    cond: (s, f) => f.generals.length < 7 && (f.pool.length > 0 || s.globalPool.length > 0),
    title: '军校学员提前结业',
    desc: '一批受训青年军官请求即刻分派前线效力，可低成本补充一支部队。',
    opts: [
      { label: '就地编成步兵连', note: '新编【步兵 Lv.1】1支 · 全员忠诚+3', eff: { spawnUnit: { type: 'infantry', lv: 1 }, loyaltyAll: 3 } },
      { label: '分散充实各营老兵', note: '全军经验+35 · 全军回血+20', eff: { xpAll: 35, healAll: 20 } },
    ] },
  { id: 'D_MERCHANT', img: 'D_MERCHANT.webp', minTurn: 3,
    cond: (s, f) => f.funds < 220,
    title: '商帮呈请·认购短期军需券',
    desc: '地方商会愿垫付一笔周转资金，但要求减免税卡、安抚市面。',
    opts: [
      { label: '允诺护商·接纳垫款', note: '资金+260 · 全境治安-3%', eff: { funds: 260, secAll: -3 } },
      { label: '以政信感召·稳步征税', note: '全境治安+5% · 改革进度+4', eff: { secAll: 5, reformBoost: 4 } },
    ] },
  { id: 'D_STRIKE', img: 'D_STRIKE.webp', minTurn: 7,
    cond: (s, f) => Object.values(s.cities).some(c => c.owner === f.id && c.security < 58),
    title: '市面风潮·工商业停市请愿',
    desc: '部分低治安据点爆发停市风潮，若不妥善应对将影响月度税入。',
    opts: [
      { label: '拨款赈济·平息风波', note: '资金-100 · 全境治安+12%', eff: { funds: -100, secAll: 12 } },
      { label: '派员疏导·整饬巡警', note: '全境治安+6% · 改革进度+4', eff: { secAll: 6, reformBoost: 4 } },
    ] },
];

function getEventById(id) {
  return KMT_EVENTS.find(e => e.id === id)
    || GENERIC_EVENTS.find(e => e.id === id)
    || DECISION_EVENTS.find(e => e.id === id)
    || null;
}

function getTimelineForFaction(fid) {
  return fid === 'S_KMT' ? KMT_EVENTS : GENERIC_EVENTS;
}

// 检查本回合是否有应自动弹出的月度事件
function pickDueEvent(s) {
  const fid = s.playerFid;
  const fac = s.factions[fid];
  if (!fac || fac.eliminated) return null;
  const list = getTimelineForFaction(fid);
  // 1. 严格按月优先触发主线/通用历史事件
  const exact = list.find(ev => !s.firedEvents[ev.id] && ev.turn === s.turn);
  if (exact) return exact;
  // 若玩家读档跳过月份，补弹最近一个未触发的到期事件
  const missed = list.find(ev => !s.firedEvents[ev.id] && ev.turn < s.turn);
  if (missed) return missed;
  // 2. 低频条件决策插曲（每 4 回合最多 1 次，且当月无主线事件）
  if (s.turn >= 4 && s.turn % 4 === 0) {
    const d = DECISION_EVENTS.find(ev => !s.firedEvents[ev.id] && s.turn >= ev.minTurn && ev.cond(s, fac));
    if (d) return d;
  }
  return null;
}

globalThis.V4Events = Object.freeze({
  KMT_EVENTS,
  GENERIC_EVENTS,
  DECISION_EVENTS,
  getEventById,
  getTimelineForFaction,
  pickDueEvent,
});
})();
