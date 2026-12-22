/* WOS-ROC v4.0 全站可点击名词词典（60+ 词条）
   涵盖：资源/政令、12设施、政体外交、六格战斗、6兵种、11技能、21城池标签。 */
(() => {
'use strict';

const GLOSSARY = {
  // ── 资源与内政核心 ──
  ap: { title: '行动点（AP）', tag: '内政核心', desc: '每回合用于投资、治安、建设、征募、外交与出兵的行动次数。', formula: 'AP上限 = clamp(max(政体保底, 2 + ⌊√总政治力⌋), 2, 10)。回合结束时未用完的 AP 会自动按 ×2 推进政体改革！', see: 'pol' },
  pol: { title: '政治力', tag: '资源', desc: '衡量政权行政与号召力的汇总值，直接决定每回合 AP 上限。', formula: '单城基础1（枢纽+1、法统都城/旧都+2、学界+1、政府机构+1）。都城政治力 ×2！', see: 'fac' },
  funds: { title: '资金', tag: '资源', desc: '用于城市投资、治安整顿、建设设施、征兵换装与外交修好。', formula: '每回合结算：净收支 = 总税入×(1-腐败率) - 军队维护费。点击顶栏「资金」可查看完整账目。', see: 'fac' },
  upkeep: { title: '维护费', tag: '经济', desc: '维持现役各支部队所需的月度军饷。', formula: '单部维护 = 兵种基础维护(3~24) + Lv×2。', see: 'unit' },
  corrupt: { title: '腐败率', tag: '经济', desc: '侵蚀全国毛税入的损耗比例，城池越多腐败倾向越高。', formula: '6% + max(0,城数-4)×1.1% + 政体修正 - 法院×2% - 大学×1% - 民政能臣×1%（0%~45%）。', see: 'pol' },
  supply: { title: '补给上限', tag: '后勤', desc: '全境粮道与工业能支撑的最大军队规模。', formula: '占用：民兵1 / 步·骑·炮2 / 装甲·坦克3。超出上限时，每超1点全军攻防-3%（封顶-24%）、回血-1！', see: 'fac' },
  trade: { title: '商业等级', tag: '据点', desc: '据点核心税源等级（最高12级），每级增加毛收入+9。', formula: '投资商业（1 AP / 40资金）：商业+1（建有公路+1，自由市场+1）。', see: 'fac' },
  security: { title: '治安度', tag: '据点', desc: '直接影响单城税收效率（治安/80，范围 45%~135%）。', formula: '常规上限100%，建有【法院】可升至120%。整顿治安（1 AP / 25资金）+20%（警局再+6%）。', see: 'fac' },
  invest: { title: '投资商业', tag: '指令', desc: '消耗 1 AP 与 40 资金提升本城商业等级。', formula: '通常约 3~4 回合即可回本，公路与自由市场可大幅加速。', see: 'fac' },
  reformPower: { title: '改革力', tag: '政体', desc: '每回合自动注入政体改革的固定进度值。', formula: '改革力 = 2 + 大学数×3 + (有政府机构?1:0) + 政体修正。', see: 'pol' },
  reform: { title: '政体改革', tag: '政体', desc: '变更四大栏位国策的过程，无需额外花钱。', formula: '总需求 = (旧国策耗+新国策耗)×2；每回合进度 += 剩余AP×2 + 改革力。', see: 'pol' },
  loyalty: { title: '忠诚度', tag: '将领', desc: '主帅固定 200（永不离队/不可解编）；普通将领 0~100。', formula: '低于 60 时仅温和削弱战力（最高 -12%），绝不无端随机叛逃！打胜仗或发饷稳定可回升。', see: 'unit' },
  gear: { title: '外械整军', tag: '事件加成', desc: '通过历史事件（中德易货/苏联援华/太平洋美械）解锁的装备代际加成。', formula: '每次升级提升全军基础攻防与火力（可叠加至 +18%）。', see: 'timeline' },

  // ── 12种据点设施 ──
  b_academy: { title: '军校', tag: '设施', desc: '可在本城招募【步兵】；全境步兵攻防+3%。', formula: '每回合步兵/民兵自动多回复 4 点兵力。', see: 'fac' },
  b_cav_school: { title: '骑兵学校', tag: '设施', desc: '仅限【产马】城建设。可招【骑兵】；全境骑兵攻防+5%。', formula: '每回合骑兵多回复 6 点兵力。', see: 'fac' },
  b_arsenal: { title: '兵工厂', tag: '设施', desc: '可在本城招募【炮兵】；全境炮兵火力+5%。', formula: '每回合炮兵多回复 4 点兵力。', see: 'fac' },
  b_armor_school: { title: '装甲学校', tag: '设施', desc: '仅限都市/枢纽建设。可招【装甲车】【坦克】。', formula: '全境机械化部队攻防+5%。', see: 'fac' },
  b_factory: { title: '工厂', tag: '设施', desc: '本城毛收入+18，补给上限+3，工业力+1。', formula: '最稳健的前中期经济与后勤建筑。', see: 'fac' },
  b_police: { title: '警局', tag: '设施', desc: '每回合本城治安自动 +6%。', formula: '执行「整顿治安」时额外 +6%。', see: 'fac' },
  b_court: { title: '法院', tag: '设施', desc: '本城治安上限提升至 120%，全境腐败率 -2%。', formula: '城池超过 6 座后强烈推荐兴建。', see: 'fac' },
  b_university: { title: '大学', tag: '设施', desc: '全境改革力 +3，全境腐败率 -1%。', formula: '加速切换【宪政民主】等高阶国策的利器。', see: 'fac' },
  b_gov_office: { title: '政府机构', tag: '设施', desc: '本城政治力 +1（建在都城相当于 +2！）。', formula: '全境首个政府机构额外提供改革力 +1。', see: 'fac' },
  b_road: { title: '公路', tag: '设施', desc: '本城投资效果 +1，补给上限 +2，治安每回合 +2%。', formula: '商埠核心城市配合自由市场收益翻倍。', see: 'fac' },
  b_fort: { title: '防御工事', tag: '设施', desc: '《民国无双》经典保城神技！', formula: '本城守军战败时，自动摧毁工事以抵挡一次丢城。', see: 'fac' },
  b_radio: { title: '电台', tag: '设施', desc: '全境所有据点每回合治安 +1%。', formula: '每回合民兵额外多回复 3 点兵力。', see: 'fac' },

  // ── 政体与外交 ──
  power_cat: { title: '权力架构', tag: '政体', desc: '决定 AP 保底、城建设施格数、腐败修正与改革速度。', formula: '切换为【宪政民主】可将全部据点设施格从 3 格扩至 4 格！', see: 'pol' },
  economy_cat: { title: '经济政策', tag: '政体', desc: '决定全国税率、投资回报与建设费用系数。', formula: '地下筹饷短期暴富但会显著损害治安与提高腐败。', see: 'pol' },
  ideology_cat: { title: '意识形态', tag: '政体', desc: '决定全军进攻/防守倾向与港口/补给附加加成。', formula: '可随局势改革，无惩罚。', see: 'pol' },
  military_cat: { title: '军事政策', tag: '政体', desc: '决定全军火力、先手机动、招募费率与守败保留兵力。', formula: '配合炮兵海推荐【火力压制】；配合骑兵推荐【机动战术】。', see: 'pol' },
  diplo: { title: '外交关系', tag: '外交', desc: '势力间友好度（-100~+100）。达到 +20 以上方可尝试结盟。', formula: '「修好」花 1 AP 与 50 资金提升关系；「外交家」技能大幅提高议和与结盟成功率。', see: 'pol' },
  war: { title: '宣战/交战', tag: '外交', desc: '宣战不消耗 AP，且攻击接壤敌城会自动触发宣战。', formula: '失尽全部据点的势力（包括列强）将覆灭或退出武装，不再出兵。', see: 'pol' },

  // ── 六格三翼战斗与兵种 ──
  battle6: { title: '六格三翼阵型', tag: '战斗', desc: '双方各设 左/中/右 三翼 × 前/后 两排，共 6 格。', formula: '前排承担近战并掩护同翼后排；炮兵建议放后排安全全屏轰炸！', see: 'unit' },
  promote: { title: '后排补位', tag: '战斗', desc: '当某翼前排部队被击溃或空缺时，同翼后排会自动前移顶上。', formula: '保证炮兵前排有耐打步兵护卫，避免炮兵被迫顶上前线。', see: 'unit' },
  flank: { title: '侧翼包抄', tag: '战斗', desc: '正常近战只能打对位翼前排；击穿该翼全员后即可自由包抄其他翼！', formula: '集中火力先破敌薄弱一翼，是《民国无双》核心战术。', see: 'unit' },
  assault: { title: '突击（近战）', tag: '指令', desc: '高伤害近战冲击，受对方存活近战单位反击。', formula: '基础伤 = (攻×2.55 - 敌防×0.78 + 9)×士气×克制×防御×浮动。', see: 'unit' },
  shoot: { title: '射击', tag: '指令', desc: '中远程火力打击，不会触发敌方反击。', formula: '基础伤 = (火×1.90 - 敌防×0.65 + 7)×士气×克制×防御×浮动。', see: 'unit' },
  artillery_aoe: { title: '炮击（全屏）', tag: '指令', desc: '炮兵专属核心指令！无视前排掩护轰击全部存活敌军并震溃士气。', formula: '单目标伤 = (火×1.45 - 敌防×0.35 + 6)×系数；38%(+火力压制18%)几率降士气。', see: 'unit' },
  defend: { title: '防御', tag: '指令', desc: '就地构筑掩体，直到下次行动前受到的所有伤害减半，并回复 +1 士气。', formula: '残血前排防御拖回合，等待后排炮兵持续输出极为划算。', see: 'unit' },
  morale: { title: '士气', tag: '战斗', desc: '反映部队战意（0~5）。归零时战力降至 72%！', formula: '士气0→0.72×，1→0.98×，2→1.02×，3→1.06×，4+→1.10×。', see: 'unit' },
  ini: { title: '机动（先手）', tag: '战斗', desc: '决定每回合战场「行动顺序条」的先后次序。', formula: '骑兵(13)与装甲车(11)通常先手制敌；机动战术+2，机动奇兵+2。', see: 'unit' },
  counter: { title: '兵种克制', tag: '战斗', desc: '特定兵种与地形组合可获得 +15% ~ +20% 伤害加成。', formula: '骑克炮+20%、骑克民+15%、步兵山/城反甲+15%、甲/坦平原碾压+15%/20%。', see: 'unit' },
  u_militia: { title: '民兵', tag: '兵种', desc: '任意据点即可招募，造价最低（40资金，补给1），适合守备填线。', formula: '山地 +10%，都市 +5%，平原 -5%。', see: 'terrain' },
  u_infantry: { title: '步兵', tag: '兵种', desc: '需【军校】。攻守均衡主力（90资金，补给2）。', formula: '都市/平原/港口 +5%；都市/山地克装甲/坦克 +15%。', see: 'terrain' },
  u_cavalry: { title: '骑兵', tag: '兵种', desc: '需【骑兵学校】（产马城）。高速先手（120资金，补给2）。', formula: '平原 +25%，高原 +10%，都市 -20%；克炮兵 +20%。', see: 'terrain' },
  u_artillery: { title: '炮兵', tag: '兵种', desc: '需【兵工厂】。后排全屏轰炸核心（160资金，补给2）。', formula: '平原 +10%，都市/港口 +5%，高原 -5%；【炮击】打全军。', see: 'terrain' },
  u_armored: { title: '装甲车', tag: '兵种', desc: '需【装甲学校】（都市）。高机动突破（210资金，补给3）。', formula: '平原 +22%，山地 -20%，都市 -15%；平原克步/民 +15%。', see: 'terrain' },
  u_tank: { title: '坦克', tag: '兵种', desc: '需【装甲学校】（都市）。陆战重锤（300资金，补给3）。', formula: '平原 +28%，山地/都市 -30%；平原克步/骑/民 +20%。', see: 'terrain' },

  // ── 常见城市标签 ──
  t_horse: { title: '产马', tag: '据点标签', desc: '拥有良马资源，是唯一能建造【骑兵学校】并招募骑兵的据点！', see: 'fac' },
  t_arsenal: { title: '兵工厂', tag: '据点标签', desc: '工业军火重镇，开局自带【兵工厂】，可直接招募炮兵。', see: 'fac' },
  t_trade: { title: '商埠', tag: '据点标签', desc: '商业繁荣的通商口岸，初始商业等级更高，适合投资商业与公路。', see: 'fac' },
  t_grain: { title: '粮仓', tag: '据点标签', desc: '丰饶产粮区，初始补给上限额外 +2。', see: 'fac' },
  t_pass: { title: '关隘', tag: '据点标签', desc: '险要山地地形（hill），民兵与步兵守城优势大，骑兵/坦克严重受限。', see: 'terrain' },
  t_edu: { title: '学界', tag: '据点标签', desc: '文教与思想重镇，初始政治力 +1，直接提升 AP 上限。', see: 'pol' },
  t_cap: { title: '法统都城/旧都', tag: '据点标签', desc: '极具号召力的政权核心，初始政治力额外 +2！', see: 'pol' },
  t_port: { title: '军港/海关', tag: '据点标签', desc: '沿海港口地形（port），配合【海洋强权】作战+15%。', see: 'terrain' },
  t_hub: { title: '铁路枢纽', tag: '据点标签', desc: '交通要冲都市，初始政治力、补给上限与商业等级显著更高。', see: 'terrain' },
  t_tag_generic: { title: '据点特色标签', tag: '据点标签', desc: '反映该城在民国时期的经济、交通或地理定位（如矿产、边贸、古都、要塞）。', see: 'terrain' },
};

// 将城池中文标签映射至词典 key
function termKeyForTag(tag) {
  if (tag === '产马') return 't_horse';
  if (tag === '兵工厂') return 't_arsenal';
  if (tag === '商埠') return 't_trade';
  if (tag === '粮仓') return 't_grain';
  if (tag === '关隘' || tag === '山岳' || tag === '要塞' || tag === '高原') return 't_pass';
  if (tag === '学界') return 't_edu';
  if (tag === '法统都城' || tag === '法统旧都') return 't_cap';
  if (tag === '军港' || tag === '海关') return 't_port';
  if (tag === '铁路枢纽') return 't_hub';
  return 't_tag_generic';
}

function getTerm(key) {
  if (GLOSSARY[key]) return GLOSSARY[key];
  const sk = globalThis.V4Data?.SKILL_DEFS?.[key];
  if (sk) return { title: sk.name, tag: '将领特技', desc: sk.desc, see: 'unit' };
  return null;
}

globalThis.V4Glossary = Object.freeze({ GLOSSARY, termKeyForTag, getTerm });
})();
