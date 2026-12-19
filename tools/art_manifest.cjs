// Build art generation manifest (portrait + city prompts) for WOS-ROC v0.3.
// Usage: node tools/art_manifest.cjs  -> writes tools/art/manifest.json + batch files
const fs = require('fs'), vm = require('vm'), path = require('path');
const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Object, Array, JSON, Date, Number, String, Set, Map, RegExp };
ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'web/data.js'), 'utf8'), ctx);
const DB = ctx.DB;

const STYLE = 'Authentic Republic of China era photo-studio portrait, hand-tinted vintage photograph look, photorealistic, sharp natural facial detail, real skin texture and pores, soft studio window light, subtle film grain, gently faded warm sepia-cream tones with delicate hand-colored accents. NOT a painting, NOT oil paint, NOT illustration, NOT CGI.';
const TAIL = 'Plain neutral warm grey-cream studio backdrop, empty. No hat unless specified. No frame, no border, no text, no watermark. Head-and-shoulders bust, centered, face in upper-middle, shoulders cropped at bottom edge, looking at camera.';

const U = {
  beiyangSenior: 'a period-accurate early-1920s Beiyang Army general\'s dress uniform: dark blue-black wool tunic with high stand collar embroidered with gold leaf pattern, braided gold epaulettes with bullion fringe, brass buttons, two or three Beiyang orders of merit (Golden Grain / Striped Tiger style medals) on the chest',
  beiyangField: 'a period-accurate 1920s Beiyang Army officer uniform: khaki-grey wool tunic with high closed stand collar, red-piped collar tabs, plain stiff shoulder boards, five brass buttons',
  provincial: 'a period-accurate 1920s Chinese provincial army officer uniform in the Beiyang style: khaki wool tunic with high closed stand collar, simple collar tabs, shoulder boards, brass buttons',
  nra: 'a period-accurate 1920s Canton revolutionary army (National Revolutionary Army) officer uniform: plain khaki cotton tunic with low stand-and-fall collar, four buttoned patch pockets, brass buttons, brown leather Sam Browne cross strap',
  guominjun: 'a period-accurate 1920s Guominjun (Northwest Army) officer uniform: austere plain grey coarse cotton tunic with high stand collar, cloth-covered buttons, no decorations, cloth belt',
  red: 'a period-accurate Chinese Workers\' and Peasants\' Red Army uniform: faded grey-blue coarse homespun cotton tunic with stand collar, cloth buttons, no insignia, worn and patched',
  ma: 'a period-accurate 1920s-30s Northwest Hui Muslim warlord general uniform in the Beiyang style: khaki-grey wool tunic with high stand collar, gold-edged shoulder boards, a medal or two; he is a Hui Chinese Muslim man',
  tibetMil: 'early 20th-century Tibetan army officer attire: maroon-and-gold brocade official robe (chuba) over a yellow silk shirt, long hair tied in a topknot with a small turquoise gau amulet; he is a Tibetan man',
  japanese: 'a period-accurate 1930s Imperial Japanese Army officer uniform: khaki wool tunic with closed stand collar, red collar rank tabs with gold stars, brass buttons; he is a Japanese man, close-cropped hair',
  soviet: 'a period-accurate 1920s-30s Soviet Red Army commander uniform: khaki gymnastyorka tunic with collar rank tabs bearing small enamel rhombuses; he is a Russian man',
  german: 'a period-accurate Weimar-era German military adviser uniform: field-grey wool Reichswehr tunic with collar patches and plaited shoulder boards; he is a German man',
  british: 'a period-accurate 1920s-30s British Army officer khaki service dress with collar and tie, Sam Browne belt, ribbon bar; he is an Englishman',
  french: 'a period-accurate 1920s-30s French colonial army officer uniform: khaki tunic with stand collar and gold buttons, kepi not worn; he is a Frenchman',
  american: 'a period-accurate 1930s-40s United States Army officer olive-drab service coat with collar insignia, shirt and tie; he is an American man',
};
const C = {
  gown: 'a traditional dark silk changpao long gown with a black magua riding jacket fastened with knotted cloth buttons',
  zhongshan: 'a period-accurate 1920s grey wool Zhongshan suit (Sun Yat-sen tunic) with turn-down collar, four buttoned pockets and five buttons',
  suit: 'a 1920s Western three-piece wool suit with a high white turn-down collar shirt and a dark tie',
  scholar: 'a plain dark blue cotton changshan scholar\'s gown',
  student: 'a plain dark cotton student tunic (xueshengzhuang) with stand collar',
  tibet: 'Tibetan aristocratic official attire: gold-and-maroon silk brocade chuba robe, hair in a topknot with a turquoise gau amulet; he is a Tibetan man',
  western: 'a 1920s-30s Western three-piece suit, white shirt and tie',
};
const FEMALE = {
  宋庆龄: 'She is a 33-year-old elegant Chinese woman in 1926, hair parted in the middle and pulled into a low bun, wearing a simple dark silk high-collar qipao, calm and dignified.',
  何香凝: 'She is a 47-year-old Chinese woman revolutionary and painter in 1925, hair pulled back neatly, wearing a dark cotton ao jacket with high stand collar and knotted buttons.',
  赵一曼: 'She is a 30-year-old Chinese woman resistance fighter in 1935, short bobbed hair, wearing a plain dark padded cotton jacket with stand collar.',
  宋美龄: 'She is a 30-year-old elegant Chinese woman in 1928, glossy dark hair in a neat chignon, wearing a dark silk qipao with high collar and a small jade brooch.',
};
const FOREIGN = { 日军: 'japanese', 苏方: 'soviet', 德方: 'german', 英方: 'british', 法方: 'french', 美方: 'american' };
const FOREIGN_CIV = { 日军: 'Japanese', 苏方: 'Russian', 德方: 'German', 英方: 'English', 法方: 'French', 美方: 'American' };
const BEIYANG = new Set(['奉旧派', '奉新派', '直系', '直鲁系', '联军系', '晋绥系', '新疆系']);
const PROVINCIAL = new Set(['川康系', '滇系', '滇黔系', '湘系']);
const NRA = new Set(['黄埔系', '粤系', '桂系', '改组派', '元老派', '留美学界', 'CC系']);

const h32 = s => { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

function personPrompt(p) {
  const s = p.slots || {};
  const lead = Math.max(s.将略 || 0, s.统帅 || 0);
  const h = h32(p.id + p.name);
  const year = Math.min(1945, Math.max(1925, p.start_year + 2));
  const ageHint = p.start_year >= 1931 ? 30 + (h % 8) : lead >= 5 ? 44 + (h % 10) : lead >= 4 ? 40 + (h % 10) : 34 + (h % 12);
  if (FEMALE[p.name]) return `${STYLE} Portrait of the historical Chinese figure ${p.name}. ${FEMALE[p.name]} ${TAIL}`;
  let who, attire;
  const fk = FOREIGN[p.clique];
  if (fk) {
    who = `a ${ageHint + 4}-year-old ${FOREIGN_CIV[p.clique]} man in ${year}`;
    attire = p.kind === '武' ? U[fk] : `${C.western}; he is a ${FOREIGN_CIV[p.clique]} diplomat or adviser`;
  } else if (p.clique === '藏系') {
    who = `a ${ageHint + 6}-year-old Tibetan man in ${year}`;
    attire = p.kind === '武' ? U.tibetMil : C.tibet;
  } else if (p.kind === '武') {
    who = `a ${ageHint}-year-old Chinese military commander in ${year}`;
    if (p.clique === '中共') attire = U.red;
    else if (p.clique === '西北系') attire = U.guominjun;
    else if (p.clique === '马家军') attire = U.ma;
    else if (BEIYANG.has(p.clique)) attire = lead >= 4 ? U.beiyangSenior : U.beiyangField;
    else if (PROVINCIAL.has(p.clique)) attire = lead >= 5 ? U.beiyangSenior : U.provincial;
    else if (NRA.has(p.clique)) attire = U.nra;
    else attire = U.provincial;
  } else {
    who = `a ${ageHint + 6}-year-old Chinese ${p.clique === '中共' ? 'revolutionary intellectual' : 'statesman or scholar'} in ${year}`;
    if (p.clique === '中共') attire = h % 2 ? C.scholar : C.student;
    else if (['改组派', 'CC系'].includes(p.clique)) attire = C.zhongshan;
    else if (['财阀学界', '留美学界', '外交学界', '政学系'].includes(p.clique)) attire = C.suit;
    else if (p.clique === '实业学界') attire = [C.suit, C.gown, C.scholar][h % 3];
    else if (p.clique === '元老派') attire = h % 2 ? C.gown : C.zhongshan;
    else attire = C.gown;
  }
  const face = p.kind === '武' ? ['short cropped hair', 'shaved head', 'short side-parted hair'][h % 3] : ['short side-parted hair', 'short cropped hair', 'slicked-back hair'][h % 3];
  const glasses = p.kind === '武' ? (h >> 3) % 10 === 0 : (h >> 3) % 4 === 0;
  const extra = [glasses ? 'small round wire spectacles' : '', (h >> 5) % 3 === 0 ? 'a neat mustache' : (h >> 5) % 5 === 1 ? 'a mustache and thin goatee' : 'clean shaven'].filter(Boolean).join(', ');
  const look = LOOKS[p.name];
  const desc = look ? `depicted as a ${look[0]}-year-old ${fk ? FOREIGN_CIV[p.clique] : p.clique === '藏系' ? 'Tibetan' : 'Chinese'} man in ${year}, ${look[1]}` : `depicted as ${who}, ${face}, ${extra}`;
  return `${STYLE} Portrait of ${p.name} (${p.clique}), ${desc}. He wears ${attire}. Clothing strictly period-accurate for China 1920s, nothing modern or anachronistic. ${TAIL}`;
}

// Likeness hints for well-known figures: [age, features]
const LOOKS = {
  蒋中正: [40, 'lean angular face, shaved head, short neat dark mustache, deep-set stern eyes, thin lips, upright military bearing, no spectacles'],
  汪精卫: [42, 'strikingly handsome refined face, thick wavy side-parted black hair, clean shaven, gentle expressive eyes'],
  胡汉民: [46, 'thin scholarly face, round wire spectacles, short mustache, receding short hair'],
  廖仲恺: [48, 'oval face, short mustache, short side-parted hair, earnest expression'],
  谭延闿: [45, 'heavy-set round face, full mustache, short hair, calm genial look'],
  宋子文: [31, 'round full face, slicked-back black hair, round tortoiseshell spectacles, clean shaven'],
  孔祥熙: [46, 'plump round face, round spectacles, short mustache, thinning hair'],
  何应钦: [35, 'round chubby face, short cropped hair, clean shaven, mild expression'],
  张作霖: [50, 'small slight build, thin sharp face, sparse drooping mustache, keen narrow eyes, short hair'],
  张学良: [27, 'youthful round face, clean shaven, slicked-back hair, confident look'],
  吴佩孚: [51, 'long face, thick mustache, short cropped grey-flecked hair, stern scholar-general look'],
  孙传芳: [40, 'square face, short mustache, short cropped hair'],
  冯玉祥: [43, 'very large burly man, broad round face, shaved head, clean shaven, plain peasant look'],
  阎锡山: [42, 'round head, short cropped hair, bushy mustache, shrewd eyes'],
  李宗仁: [34, 'broad round face, short cropped hair, clean shaven, steady gaze'],
  白崇禧: [32, 'slender narrow face, shaved head, clean shaven, sharp intelligent eyes'],
  毛泽东: [32, 'smooth broad face, long black hair parted in the middle reaching the ears, clean shaven, mole on the chin'],
  周恩来: [27, 'handsome face, very thick dark eyebrows, short side-parted hair, clean shaven'],
  朱德: [39, 'kind round weathered face, short cropped hair, clean shaven'],
  彭德怀: [27, 'rugged square face, short cropped hair, clean shaven, blunt stern look'],
  林彪: [20, 'very young thin pale face, short hair, clean shaven, intense eyes'],
  段祺瑞: [60, 'elderly long face, drooping white-flecked mustache, short grey hair'],
  张宗昌: [44, 'enormous burly man, big fleshy face, shaved head, short mustache'],
  杨宇霆: [40, 'thin intelligent face, short mustache, short side-parted hair'],
  郭松龄: [42, 'oval face, short hair, clean shaven, resolute look'],
  宋哲元: [40, 'broad face, short cropped hair, short mustache'],
  韩复榘: [35, 'round face, shaved head, clean shaven'],
  杨虎城: [32, 'tall long face, short cropped hair, clean shaven'],
  刘湘: [35, 'round plump face, short hair, short mustache'],
  龙云: [41, 'Yi ethnic angular face, short hair, clean shaven'],
  陈济棠: [35, 'round face, short side-parted hair, short mustache'],
  陈炯明: [47, 'oval face, short mustache, short side-parted hair'],
  唐继尧: [42, 'oval face, upturned waxed mustache, short hair'],
  盛世才: [33, 'narrow face, short mustache, short slicked hair'],
  马鸿逵: [33, 'heavy-set round face, short black beard, shaved head'],
  马步芳: [26, 'young round face, short mustache, shaved head'],
  孙科: [34, 'round face, round spectacles, slicked hair, clean shaven'],
  胡适: [34, 'boyish face, round spectacles, slicked side-parted hair, clean shaven'],
  蔡元培: [57, 'elderly scholar, round spectacles, white mustache and goatee'],
  戴季陶: [34, 'thin face, round spectacles, short mustache'],
  陈诚: [27, 'small slim young officer, narrow face, short cropped hair, clean shaven'],
  胡宗南: [29, 'round face, short cropped hair, clean shaven'],
  杜聿明: [21, 'young square face, short hair, clean shaven'],
  薛岳: [29, 'compact face, short cropped hair, clean shaven'],
  张发奎: [29, 'sturdy face, short cropped hair, clean shaven'],
  黄绍竑: [30, 'lean face, short hair, short mustache'],
  唐生智: [36, 'oval face, short hair, short mustache'],
  曹锟: [63, 'elderly plump face, white walrus mustache'],
  徐世昌: [70, 'elderly scholar, long white beard and mustache'],
  黎元洪: [61, 'heavy-set round face, thick mustache'],
  溥仪: [19, 'very young thin face, round spectacles, slicked hair, clean shaven'],
};

const CITY_STYLE = 'Chinese Republic-era 1920s "yuefenpai" calendar poster style landscape illustration, warm gongbi meticulous painting with soft airbrushed gradients, muted warm palette of cinnabar red, ochre, jade green, cream and dusk gold. Wide cinematic panoramic banner composition, horizon low, period-accurate 1920s-30s details only. No text, no letters, no signs with writing, no watermark, no frame.';
const CITY = {
  C01: 'Mukden (Shenyang) in 1928: the Qing imperial palace golden-tiled roofs beside the new Japanese-built railway station, Fengtian arsenal chimneys, horse carts in snow-dusted streets',
  C02: 'Changchun in 1930: wide boulevards, the South Manchuria Railway station, endless golden sorghum and soybean fields on the outskirts, steam locomotive',
  C03: 'Harbin in 1928: onion-domed St. Sophia Orthodox church, Russian art nouveau buildings on Zhongyang Street, Songhua river with ice, droshky carriages',
  C04: 'Qiqihar in 1925: frontier town on the vast northeast grassland, herds of horses, low brick walls, distant Greater Khingan hills, cold clear sky',
  C05: 'Jinzhou in 1930: walled city at the Liaoxi corridor between mountains and sea, railway line passing the old gate tower, autumn sorghum',
  C06: 'Chengde in 1925: the Chengde Mountain Resort and Putuo Zongcheng temple on rugged hills, Qingchui peak rock pillar, misty valleys',
  C07: 'Peking in 1925: the Forbidden City golden roofs and Zhengyangmen gate tower, camel caravans and rickshaws along the old city wall, autumn sky',
  C08: 'Tianjin in 1928: the Hai river lined with European concession buildings, the Jiefang iron bridge, cargo steamers and junks, gas lamps',
  C09: 'Baoding in 1925: the old provincial governor\'s yamen, Baoding Military Academy drill ground with cadets, Lotus Pond garden, northern plain',
  C10: 'Shijiazhuang in 1930: busy railway junction town with the Zhengtai railway, coal wagons and steam locomotives, low brick warehouses, flat north China plain',
  C11: 'Taiyuan in 1930: walled Shanxi capital with Taiyuan arsenal chimneys, the twin pagodas of Yongzuo temple, loess hills, mule carts',
  C12: 'Datong in 1925: Yungang grottoes giant Buddha carved in sandstone cliffs, the old city walls and Nine Dragon Screen, coal carts',
  C13: 'Jinan in 1928: Daming lake with willows, Baotu spring, German-built railway station with clock tower, Mount Qianfo in the background',
  C14: 'Kalgan (Zhangjiakou) in 1925: the Dajingmen gate in the Great Wall, camel caravans of the tea road to Mongolia, rocky mountains',
  C15: 'Guisui (Hohhot) in 1925: Dazhao lamasery with golden roofs, Mongolian yurts and horse herds on the grassland, Yinshan mountains',
  C16: 'Ningxia (Yinchuan) in 1930: Haibao pagoda, Yellow river irrigation canals and green paddies, Helan mountains, desert edge',
  C17: 'Xi\'an in 1930: the massive Ming city wall and Bell Tower, Big Wild Goose Pagoda, loess plateau, ox carts on dusty roads',
  C18: 'Yan\'an in 1937: Baota pagoda on the hill above the Yan river, loess cliffs with cave dwellings (yaodong), terraced fields',
  C19: 'Lanzhou in 1930: the Zhongshan iron bridge across the Yellow river, sheepskin rafts, Baita mountain white pagoda, waterwheels',
  C20: 'Xining in 1930: Kumbum (Ta\'er) monastery golden roofs, Tibetan and Hui traders with yaks and horses, high plateau mountains',
  C21: 'Suzhou (Jiuquan) in 1930: Jiayuguan fortress at the western end of the Great Wall, Gobi desert, snow-capped Qilian mountains, camel caravan',
  C22: 'Tihwa (Urumqi) in 1930: Red Mountain pagoda, Uyghur bazaar with domed mosque, snow-capped Bogda peak, poplar trees',
  C23: 'Tachienlu (Kangding) in 1930: mountain town in a deep gorge with rushing stream, Tibetan-style houses, tea porters, snow peaks of Gongga',
  C24: 'Lhasa in 1930: the Potala Palace on Red Hill, prayer flags, Tibetan pilgrims and yaks, barley fields, deep blue high-altitude sky',
  C25: 'Xuzhou in 1930: strategic railway crossroads of the Jinpu and Longhai lines, Yunlong hill, ancient battlefield plains, troop trains',
  C26: 'Bengbu in 1930: Huai river railway bridge of the Tianjin-Pukou line, grain barges, flat fertile plains',
  C27: 'Nanking in 1930: Sun Yat-sen Mausoleum on Purple Mountain, the Ming city wall and Xuanwu lake, Zhongshan road with plane trees',
  C28: 'Shanghai Bund in 1930: neoclassical bank buildings and the Customs House clock tower, Huangpu river with steamships and sampans, trams',
  C29: 'Hangzhou in 1930: West Lake with Leifeng pagoda and Baoshu pagoda, Su causeway willows, small boats, misty hills',
  C30: 'Ningbo in 1925: Tianyi pavilion library, Yong river wharves crowded with junks and coastal steamers, merchant houses',
  C31: 'Anking in 1930: Zhenfeng pagoda overlooking the Yangtze river, fortified riverbank, junks under sail',
  C32: 'Nanchang in 1927: Tengwang pavilion on the Gan river, old city gates, rice fields and boats',
  C33: 'Ruijin in 1932: red-earth hills of southern Jiangxi, Hakka village with ancestral hall, terraced paddies and camphor trees, misty mountains',
  C34: 'Kaifeng in 1930: the Iron pagoda and Dragon pavilion, the old Song capital walls, Yellow river dikes, ox carts',
  C35: 'Chengchow (Zhengzhou) in 1930: crossing of the Peking-Hankow and Longhai railways, the Erqi area, cotton warehouses, steam trains',
  C36: 'Loyang in 1925: Longmen grottoes giant Buddha by the Yi river, White Horse temple, ancient capital hills',
  C37: 'Hankow in 1930: the Hankow Bund with the Customs House clock tower, Yangtze river steamers, Hanyang arsenal chimneys across the river',
  C38: 'Ichang (Yichang) in 1930: gateway to the Yangtze Three Gorges, steep limestone cliffs, river steamers and trackers hauling junks',
  C39: 'Changsha in 1925: Yuelu mountain and Aiwan pavilion with red maples, Orange Isle in the Xiang river, junks',
  C40: 'Hengyang in 1930: Huiyan peak above the Xiang river, Mount Heng in the distance, railway bridge, rice terraces',
  C41: 'Foochow in 1925: Min river with Mawei naval shipyard, Wushan white and black pagodas, banyan trees, sampans',
  C42: 'Amoy (Xiamen) in 1930: Gulangyu island colonial villas, harbor with steamers and fishing junks, Nanputuo temple, granite hills',
  C43: 'Canton in 1925: Pearl River waterfront with Cantonese qilou arcade buildings, Haizhu iron bridge, junks and steam launches, banyan trees',
  C44: 'Kweilin in 1930: dramatic karst limestone peaks along the Li river, bamboo rafts with cormorant fishermen, misty green',
  C45: 'Nanning in 1930: Yong river with stilt houses and boats, tropical banana groves, low hills of southern Guangxi',
  C46: 'Hoihow (Haikou) in 1930: tropical port with coconut palms, Xiuying fort cannons, qilou arcade streets, junks in turquoise sea',
  C47: 'Chungking in 1938: mountain city of stilted houses climbing steep cliffs at the confluence of the Yangtze and Jialing rivers, river steamers, fog',
  C48: 'Chengtu in 1930: Wuhou shrine and Qingyang temple, teahouses and bamboo, Funan river, fertile Sichuan plain',
  C49: 'Kweiyang in 1930: Jiaxiu pavilion on the Nanming river, green karst hills, Miao villagers, misty plateau',
  C50: 'Kunming in 1930: Dian lake with sailboats, Western Hills, Jinma Biji memorial archways, the Yunnan-Haiphong narrow-gauge railway train',
  F01: 'Port Arthur and Dairen in 1930: Japanese-administered naval harbor with warships, Dairen\'s Western-style central square buildings, rocky coast',
  F02: 'Taihoku (Taipei) in 1935: Japanese colonial Governor-General\'s office tower, palm-lined boulevards, rickshaws, green mountains',
  F03: 'Hong Kong in 1930: Victoria Harbour with steamships and junks, colonial buildings on the waterfront, Victoria Peak, Star Ferry',
  F04: 'Kwangchowan (Zhanjiang) in 1930: French concession port with colonial villas, palm trees, French gunboat in the bay',
  F05: 'Tsingtao in 1925: red-roofed German colonial houses, St. Michael\'s cathedral twin spires, Zhanqiao pier into the sea, Laoshan hills',
  F06: 'Vladivostok in 1930: Golden Horn bay with Soviet naval ships, hillside Russian buildings, Trans-Siberian railway terminus station',
};

const ppl = Object.values(DB.peopleMeta).sort((a, b) => a.id.localeCompare(b.id));
const people = ppl.map(p => ({ id: p.id, name: p.name, clique: p.clique, kind: p.kind, prompt: personPrompt(p) }));
const cities = Object.values(DB.sites).map(s => ({ id: s.id, name: s.name, prompt: `${CITY_STYLE} ${CITY[s.id] || s.name}.` }));
const outDir = path.join(ROOT, 'tools/art');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({ people, cities }, null, 1));
const N = +process.argv[2] || 8;
const size = Math.ceil(people.length / N);
for (let i = 0; i < N; i++) {
  const part = people.slice(i * size, (i + 1) * size);
  fs.writeFileSync(path.join(outDir, `batch_p${i + 1}.json`), JSON.stringify(part, null, 1));
}
fs.writeFileSync(path.join(outDir, 'batch_c1.json'), JSON.stringify(cities, null, 1));
console.log(`people=${people.length} cities=${cities.length} batches=${N} size=${size}`);
console.log(people[0].prompt);
console.log(people.find(p => p.name === '张作霖')?.prompt);
