/* WORLD OS · 民国沙盘 (WOS-ROC v0.2) 城市插画、人物肖像、可点击词典与游戏手册 */
(() => {
'use strict';

function h32(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0);
}
const pick = (arr, h, shift = 0) => arr[(h >>> shift) % arr.length];

const _cityCache = {};
const _personCache = {};

const REGION_PALETTES = {
  '东北': ['#243f4f', '#5d7f90', '#d7e2e4', '#394f56', '#213136', '#e6edf0'],
  '华北': ['#3d4a4e', '#8e7d63', '#e9d6ad', '#625641', '#383024', '#f8ebd0'],
  '西北': ['#593c2f', '#b27a4d', '#f1cfa0', '#875c39', '#4a3020', '#ffe4b8'],
  '边疆': ['#2e3d52', '#6f859b', '#e6ddd0', '#5e6166', '#33363b', '#fff5e6'],
  '华东': ['#1e4246', '#56807c', '#e6dec2', '#2c4f49', '#1b312d', '#fff0ca'],
  '华中': ['#2c4240', '#6d8270', '#e9dcb8', '#425245', '#253127', '#f7e6bd'],
  '华南': ['#1e4747', '#4e8a7f', '#dff0d8', '#2a5a4d', '#18362d', '#fff2c2'],
  '西南': ['#2b3f4a', '#647d7a', '#dfd9c0', '#3d5048', '#202d28', '#f5e8c4'],
  '东南': ['#1c3e52', '#4c7c92', '#d7e8eb', '#2a4a57', '#172b35', '#fff0c8'],
};

function citySVG(cid) {
  if (_cityCache[cid]) return _cityCache[cid];
  const st = globalThis.DB?.sites?.[cid] || { id: cid, name: cid, region: '华东', tags: [], is_hub: false, is_foreign_base: false };
  const h = h32(cid + ':' + st.name);
  const [sky0, sky1, sky2, hill1, hill2, sunCol] = REGION_PALETTES[st.region] || REGION_PALETTES['华东'];
  const tags = st.tags || [];
  const hasPort = tags.includes('军港') || st.is_foreign_base || ['C28','C30','C41','C42','C46','C08'].includes(cid);
  const hasArsenal = tags.includes('兵工厂');
  const hasRail = tags.includes('铁路枢纽');
  const hasCustoms = tags.includes('商埠') || tags.includes('海关');
  const hasAcademy = tags.includes('军校');
  const hasCapital = tags.includes('法统都城') || tags.includes('法统旧都') || tags.includes('古都');
  const hasFort = tags.includes('关隘') || tags.includes('要塞') || tags.includes('山岳') || tags.includes('边防');
  const hasPlateau = tags.includes('高原') || tags.includes('产马');

  const sunX = 48 + (h % 260);
  const sunY = 20 + ((h >>> 4) % 24);
  const sunR = 10 + ((h >>> 8) % 8);
  const y0 = 56 + ((h >>> 10) % 6);
  const y1 = 44 + ((h >>> 13) % 10);
  const gid = `cg_${cid}`;

  let far = `<path d="M0 92 L0 ${y1+10} Q60 ${y1-10} 120 ${y1+4} T240 ${y1-6} T360 ${y1+8} L360 92 Z" fill="${hill1}" opacity="0.62"/>`;
  let mid = `<path d="M0 92 L0 ${y0+4} Q85 ${y0-8} 170 ${y0+6} T360 ${y0-2} L360 92 Z" fill="${hill2}" opacity="0.88"/>`;
  if (hasPlateau) {
    mid += `<path d="M120 62 L145 48 L215 48 L236 62 Z" fill="#efe2c4" opacity="0.88"/><rect x="150" y="38" width="60" height="12" fill="#8b3b2c" opacity="0.9"/><rect x="156" y="34" width="48" height="5" fill="#d9b26f"/>`;
  }

  let fg = '';
  if (hasCapital) {
    // Memorial / Republic Gate Tower
    const gx = cid === 'C27' ? 176 : 162;
    fg += `<g fill="#1d2b28" opacity="0.94">
      <rect x="${gx-42}" y="62" width="84" height="26"/>
      <path d="M${gx-48} 62 L${gx} 46 L${gx+48} 62 Z" fill="#2c3e45"/>
      <rect x="${gx-26}" y="49" width="52" height="13" fill="#21312e"/>
      <path d="M${gx-31} 49 L${gx} 35 L${gx+31} 49 Z" fill="#2c4f6e"/>
      <rect x="${gx-6}" y="70" width="12" height="18" fill="#101a18"/>
      <rect x="${gx-72}" y="68" width="30" height="20"/><rect x="${gx+42}" y="68" width="30" height="20"/>
    </g>`;
  }
  if (hasCustoms) {
    // Art-Deco Customs Clocktower & Concession Arcades
    const cx = hasCapital ? 268 : 110 + (h % 40);
    fg += `<g fill="#1d2b29">
      <rect x="${cx-48}" y="58" width="24" height="32"/><rect x="${cx-24}" y="50" width="18" height="40"/>
      <rect x="${cx}" y="30" width="22" height="60"/><path d="M${cx-2} 30 L${cx+11} 16 L${cx+24} 30 Z" fill="#8b3a2b"/>
      <circle cx="${cx+11}" cy="40" r="5" fill="#f7e3ab"/>
      <rect x="${cx+22}" y="52" width="28" height="38"/><rect x="${cx+50}" y="60" width="24" height="30"/>
      <g fill="#f5d996" opacity="0.55">
        <rect x="${cx-43}" y="63" width="4" height="4"/><rect x="${cx-35}" y="63" width="4" height="4"/>
        <rect x="${cx+28}" y="57" width="4" height="5"/><rect x="${cx+36}" y="57" width="4" height="5"/><rect x="${cx+44}" y="57" width="4" height="5"/>
      </g>
    </g>`;
  }
  if (hasArsenal) {
    const ax = 228 + (h % 35);
    fg += `<g fill="#232220">
      <rect x="${ax}" y="60" width="46" height="30"/>
      <polygon points="${ax},60 ${ax+12},52 ${ax+12},60 ${ax+24},52 ${ax+24},60 ${ax+36},52 ${ax+36},60" fill="#2e2b27"/>
      <rect x="${ax+50}" y="26" width="7" height="64"/><rect x="${ax+62}" y="36" width="6" height="54"/>
      <circle cx="${ax+57}" cy="21" r="6" fill="#d9cbb3" opacity="0.45"/>
      <circle cx="${ax+66}" cy="15" r="8" fill="#e6d9c2" opacity="0.32"/>
      <circle cx="${ax+76}" cy="11" r="10" fill="#f2e7d4" opacity="0.20"/>
    </g>`;
  }
  if (hasAcademy) {
    fg += `<g fill="#243833">
      <rect x="34" y="62" width="38" height="28"/>
      <path d="M30 62 L53 50 L76 62 Z"/>
      <rect x="48" y="72" width="10" height="18" fill="#0d1715"/>
      <line x1="80" y1="36" x2="80" y2="88" stroke="#1d2b28" stroke-width="1.6"/>
      <polygon points="80,36 96,40 80,45" fill="#9f3020"/>
    </g>`;
  }
  if (hasFort && !hasCapital) {
    fg += `<g fill="#272c28">
      <rect x="132" y="54" width="96" height="36"/>
      <rect x="134" y="49" width="10" height="5"/><rect x="150" y="49" width="10" height="5"/>
      <rect x="166" y="49" width="10" height="5"/><rect x="182" y="49" width="10" height="5"/>
      <rect x="198" y="49" width="10" height="5"/><rect x="214" y="49" width="10" height="5"/>
      <rect x="158" y="38" width="44" height="16"/><path d="M152 38 L180 28 L208 38 Z" fill="#3a332a"/>
      <rect x="174" y="70" width="12" height="20" fill="#101311"/>
    </g>`;
  }
  if (hasRail) {
    fg += `<g opacity="0.92">
      <rect x="0" y="76" width="360" height="4" fill="#23201c"/>
      <path d="M10 76 L26 62 L42 76 L58 62 L74 76 L90 62 L106 76" fill="none" stroke="#302b24" stroke-width="1.4"/>
      <rect x="288" y="64" width="30" height="12" rx="2" fill="#191918"/>
      <rect x="309" y="56" width="6" height="8" fill="#191918"/>
      <rect x="280" y="67" width="8" height="9" fill="#5e2a1e"/>
      <circle cx="315" cy="49" r="4" fill="#eee5d2" opacity="0.5"/>
      <circle cx="325" cy="43" r="6" fill="#eee5d2" opacity="0.32"/>
      <circle cx="294" cy="76" r="3" fill="#b3925d"/><circle cx="304" cy="76" r="3" fill="#b3925d"/><circle cx="313" cy="76" r="3" fill="#b3925d"/>
    </g>`;
  }
  if (hasPort) {
    // Sea horizon & Republic gunboat/steamship (only for coastal ports / foreign bases!)
    fg += `<rect x="0" y="74" width="360" height="18" fill="#143b42"/>
      <path d="M0 78 Q30 75 60 78 T120 78 T180 78 T240 78 T300 78 T360 78" fill="none" stroke="#9fc7c4" stroke-width="0.7" opacity="0.5"/>
      <g transform="translate(${240 + (h % 55)},74)">
        <path d="M-26 0 L26 0 L20 6 L-20 6 Z" fill="#2d3b3f" stroke="#d9cbb0" stroke-width="0.5"/>
        <rect x="-10" y="-8" width="18" height="8" fill="#d9cbb0"/>
        <rect x="-4" y="-16" width="5" height="8" fill="#8b3426"/>
        <rect x="4" y="-13" width="3" height="5" fill="#2a2d2f"/>
      </g>`;
  }
  if (!fg) {
    // Default charming Republic town wall & roofscape
    fg = `<g fill="#263834"><rect x="65" y="64" width="230" height="28"/>
      <path d="M128 64 L162 46 L196 64 Z"/><path d="M210 64 L236 52 L262 64 Z"/>
      <rect x="155" y="71" width="14" height="18" fill="#0f1816"/></g>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 92" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${st.name}城市风貌">
<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${sky0}"/><stop offset="56%" stop-color="${sky1}"/><stop offset="100%" stop-color="${sky2}"/></linearGradient></defs>
<rect width="360" height="92" fill="url(#${gid})"/>
<circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${sunCol}" opacity="0.72"/>
${far}${mid}${fg}
<rect x="0" y="0" width="360" height="92" fill="url(#${gid})" opacity="0.06"/>
<rect x="2.5" y="2.5" width="355" height="87" fill="none" stroke="#e4c37f" stroke-width="0.9" opacity="0.65"/>
</svg>`;
  _cityCache[cid] = svg;
  return svg;
}

const FEMALE_NAMES = new Set(['宋庆龄', '何香凝', '赵一曼', '宋美龄']);
const CLIQUE_TONES = {
  '黄埔系':   ['#35536b', '#233b4f', '#d9b56f'],
  'CC系':     ['#2d4a57', '#1d333d', '#c9b07a'],
  '政学系':   ['#3f5156', '#283538', '#cbb27f'],
  '元老派':   ['#4a443b', '#302b24', '#d4b572'],
  '改组派':   ['#3a4d5c', '#25333f', '#cfc29e'],
  '财阀学界': ['#2e3b47', '#1b242c', '#dfc487'],
  '留美学界': ['#314b59', '#1e313c', '#dfc487'],
  '外交学界': ['#31404f', '#1e2833', '#d8be85'],
  '实业学界': ['#3e4d42', '#263129', '#cbb37c'],
  '中共':     ['#5b6873', '#3f4a53', '#b83226'],
  '奉新派':   ['#4f5a44', '#333b2c', '#d5b268'],
  '奉旧派':   ['#5c4d35', '#3c3221', '#d9b468'],
  '直系':     ['#4c5c4a', '#303b2f', '#ccb276'],
  '联军系':   ['#3c5956', '#253a38', '#d1b578'],
  '直鲁系':   ['#5c403c', '#3d2825', '#caa46e'],
  '西北系':   ['#544b3d', '#363026', '#ccb37b'],
  '晋绥系':   ['#5e553b', '#3d3625', '#d9b66c'],
  '桂系':     ['#3b5941', '#243a29', '#d2b470'],
  '粤系':     ['#305261', '#1d343e', '#d2b470'],
  '川康系':   ['#574657', '#382c38', '#cab07a'],
  '滇黔系':   ['#3f4a63', '#272f40', '#d1b470'],
  '马家军':   ['#5e4a35', '#3d2f20', '#d9b26a'],
  '新疆系':   ['#3d544f', '#263632', '#d2b472'],
  '藏系':     ['#6e3e2d', '#49271b', '#e2bc6b'],
  '日军':     ['#5f5838', '#3e3a23', '#a63428'],
  '英方':     ['#57503f', '#383328', '#c8a760'],
  '法方':     ['#36496b', '#222f47', '#b53a2e'],
  '德方':     ['#3f4542', '#262b29', '#aeb8b2'],
  '苏方':     ['#524d3b', '#353125', '#a62a22'],
  '美方':     ['#4b533e', '#2f3526', '#d9bd79'],
};

function personSVG(p) {
  const key = (p?.id || p?.name || 'anon') + ':' + (p?.clique || '');
  if (_personCache[key]) return _personCache[key];
  const h = h32(key + ':' + (p?.name || ''));
  const isFemale = FEMALE_NAMES.has(p?.name);
  const isMil = p?.kind === '武' && !isFemale;
  const clq = p?.clique || '实业学界';
  const [uni, dark, accent] = CLIQUE_TONES[clq] || CLIQUE_TONES['实业学界'];

  const skin = pick(['#edd2b3', '#e5c5a1', '#dcba94', '#f0d7ba', '#d7b28a'], h, 0);
  const hairCol = pick(['#1e1a18', '#2a231e', '#1a1a1c', '#3c3631'], h, 3);
  const bg = pick(['#efe4ca', '#e8dcc0', '#f3ead4', '#e3d6b8'], h, 5);
  const faceW = 11.5 + ((h >>> 7) % 3) * 0.7;
  const faceH = 14 + ((h >>> 9) % 3) * 0.8;
  const browY = 27.5 + ((h >>> 11) % 2) * 0.7;
  const glasses = !isMil && ((h >>> 13) % 3 === 0 || ['胡适','蔡元培','宋子文','孔祥熙','李四光','翁文灏','钱学森','丁文江','陈光甫'].includes(p?.name));
  const facialHair = isFemale ? 0 : ((h >>> 15) % 6);
  const old = (p?.start_year || 1925) <= 1925 && (p?.end_year || 1945) <= 1938;

  let head = '';
  if (isFemale) {
    head += `<path d="M18 32 Q18 14 32 13 Q46 14 46 32 L47 41 L42 40 L41 25 Q32 19 23 25 L22 40 L17 41 Z" fill="${hairCol}"/>`;
  } else if (isMil) {
    if (clq === '中共') {
      // Octagonal cap with red star
      head += `<path d="M17 24 L21 12 L32 10 L43 12 L47 24 Z" fill="${uni}" stroke="${dark}" stroke-width="0.9"/>
        <path d="M19 23 L45 23 L44 26 L20 26 Z" fill="${dark}"/>
        <polygon points="32,14 33.1,17.2 36.4,17.2 33.7,19.1 34.7,22.2 32,20.2 29.3,22.2 30.3,19.1 27.6,17.2 30.9,17.2" fill="#c73225"/>`;
    } else if (clq === '奉旧派' || clq === '马家军' || clq === '新疆系') {
      // Northern officer fur/marshal cap
      head += `<path d="M19 23 L22 11 Q32 8 42 11 L45 23 Z" fill="${uni}" stroke="${dark}" stroke-width="0.8"/>
        <rect x="18" y="21" width="28" height="4.5" rx="1.5" fill="#43382c"/>
        <circle cx="32" cy="17" r="2.7" fill="${accent}"/>`;
    } else if (clq === '德方') {
      head += `<path d="M18 24 Q19 11 32 11 Q45 11 46 24 Z" fill="${uni}" stroke="${dark}" stroke-width="0.8"/>
        <path d="M18 23 Q32 27 46 23 L44 26 Q32 29 20 26 Z" fill="#1d1e1f"/>
        <circle cx="32" cy="17.5" r="2.3" fill="#d9e0dc"/>`;
    } else {
      // Classic Republic peaked visor cap (大檐帽)
      head += `<path d="M15 17 Q32 9 49 17 L45 23 L19 23 Z" fill="${uni}" stroke="${dark}" stroke-width="0.8"/>
        <rect x="19" y="21.5" width="26" height="3.2" fill="${dark}"/>
        <path d="M18 24.2 Q32 27.8 46 24.2 L44 26.2 Q32 29.2 20 26.2 Z" fill="#161918"/>
        <circle cx="32" cy="17" r="3" fill="${clq === '黄埔系' ? '#244b7a' : accent}" stroke="#fff1cf" stroke-width="0.6"/>
        <circle cx="32" cy="17" r="1.4" fill="#fff6da"/>`;
    }
  } else {
    // Civilian parted hair
    head += `<path d="M19 26 Q19 12 32 12 Q45 12 45 26 L43 27 Q39 19 32 19 Q24 19 21 27 Z" fill="${old ? '#57524c' : hairCol}"/>`;
  }

  // Shoulders & Uniform/Suit
  let body = `<path d="M6 64 Q8 46 24 44 L40 44 Q56 46 58 64 Z" fill="${uni}"/>`;
  if (isFemale) {
    body += `<path d="M25 44 L32 49 L39 44 L40 50 L32 54 L24 50 Z" fill="#f7eed6" stroke="${accent}" stroke-width="0.7"/>`;
  } else if (isMil) {
    body += `<rect x="25" y="42" width="14" height="5" rx="1" fill="${dark}"/>
      <rect x="26" y="43.2" width="4" height="2.4" fill="${accent}"/><rect x="34" y="43.2" width="4" height="2.4" fill="${accent}"/>
      <rect x="11" y="46" width="10" height="3" transform="rotate(-10 16 47)" fill="${accent}"/>
      <rect x="43" y="46" width="10" height="3" transform="rotate(10 48 47)" fill="${accent}"/>
      <line x1="17" y1="45" x2="39" y2="64" stroke="#5c3d22" stroke-width="2.6" opacity="0.85"/>`;
  } else if (['财阀学界','外交学界','留美学界'].includes(clq)) {
    body += `<polygon points="24,44 32,60 40,44" fill="#f7f2e4"/>
      <polygon points="31,46 33,46 34.2,59 32,62 29.8,59" fill="#8f2f23"/>
      <path d="M24 44 L31 58 L20 64 Z M40 44 L33 58 L44 64 Z" fill="${dark}"/>`;
  } else {
    // Zhongshan tunic (中山装)
    body += `<rect x="26" y="43" width="12" height="4.5" fill="${dark}"/>
      <line x1="32" y1="47.5" x2="32" y2="64" stroke="${dark}" stroke-width="1"/>
      <circle cx="32" cy="51.5" r="1.1" fill="${accent}"/><circle cx="32" cy="57" r="1.1" fill="${accent}"/>`;
  }

  let hairFace = '';
  if (facialHair === 1 || (facialHair === 2 && !old)) {
    hairFace = `<path d="M26.5 38.2 Q32 36.2 37.5 38.2 Q32 39.2 26.5 38.2 Z" fill="${old ? '#5f5951' : '#241e1a'}"/>`;
  } else if (facialHair === 3 && old) {
    hairFace = `<path d="M25.5 38 Q32 35.8 38.5 38 Q36 39.2 32 38.4 Q28 39.2 25.5 38 Z" fill="#635c54"/>
      <path d="M29.5 42 Q32 46.5 34.5 42 Z" fill="#635c54"/>`;
  } else if (facialHair === 4 && isMil) {
    hairFace = `<path d="M25 38.5 Q29 36.5 32 37.8 Q35 36.5 39 38.5 Q35 39.2 32 38.6 Q29 39.2 25 38.5 Z" fill="#231d19"/>`;
  }

  const eyeSvg = `<circle cx="27.2" cy="31" r="1.35" fill="#1d1815"/><circle cx="36.8" cy="31" r="1.35" fill="#1d1815"/>
    <path d="M23.5 ${browY} Q27.2 ${browY-1.6} 30 ${browY}" fill="none" stroke="${old ? '#5c554d' : hairCol}" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M34 ${browY} Q36.8 ${browY-1.6} 40.5 ${browY}" fill="none" stroke="${old ? '#5c554d' : hairCol}" stroke-width="1.2" stroke-linecap="round"/>`;
  const glassSvg = glasses ? `<circle cx="27.2" cy="31" r="3.6" fill="none" stroke="#473a2c" stroke-width="0.95"/>
    <circle cx="36.8" cy="31" r="3.6" fill="none" stroke="#473a2c" stroke-width="0.95"/>
    <line x1="30.8" y1="31" x2="33.2" y2="31" stroke="#473a2c" stroke-width="0.9"/>` : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${p?.name || '人物'}肖像">
<rect width="64" height="64" fill="${bg}"/>
<circle cx="32" cy="28" r="26" fill="${uni}" opacity="0.10"/>
<rect x="28" y="39" width="8" height="8" fill="${skin}"/>
<ellipse cx="32" cy="31" rx="${faceW}" ry="${faceH}" fill="${skin}" stroke="#8d6f52" stroke-width="0.55"/>
<circle cx="${32 - faceW}" cy="31.5" r="2.2" fill="${skin}"/><circle cx="${32 + faceW}" cy="31.5" r="2.2" fill="${skin}"/>
${head}
${eyeSvg}${glassSvg}
<path d="M32 31.5 L31 35.6 L33.2 35.8" fill="none" stroke="#9d7b5b" stroke-width="0.85" stroke-linecap="round"/>
<path d="M28.2 40.2 Q32 ${isFemale ? '41.8' : '40.8'} 35.8 40.2" fill="none" stroke="${isFemale ? '#a14338' : '#7b5342'}" stroke-width="1.05" stroke-linecap="round"/>
${hairFace}
${body}
<rect x="1" y="1" width="62" height="62" rx="4" fill="none" stroke="#b5965e" stroke-width="1.6"/>
<rect x="3" y="3" width="58" height="58" rx="2.5" fill="none" stroke="#fff7e2" stroke-width="0.6" opacity="0.6"/>
</svg>`;
  _personCache[key] = svg;
  return svg;
}

const DICT = {
  // 资源与指标
  '银元': '民国主货币与国库资金。用于编练新军、换装军械、兴办实业、筑路、颁布法案及科技攻关。',
  '兵役': '辖区适龄可征壮丁池。各城按季恢复（受兵役法案与制度影响），编练或补编部队时扣除。',
  '民气': '民族主义与民众支持度（10–100）。越高越利于野战鼓舞（最高+20%）、延揽名士与光复外埠；低于35将拉低人物拥戴。',
  '法统': '政权在法理与舆论上的正统性（10–100）。影响外交签约成功率、延揽竞争与战时凝聚力。',
  '稳定': '国内治安与行政秩序（10–100）。过低易受工潮罢工及政局动荡困扰。',
  '通胀': '物价膨胀指数（%）。超发法币、金圆券、高税率或频繁举债会推高通胀；高于15%将显著推升军费、基建与换装成本。',
  '公债': '内债余额（上限 30,000 银元）。发行公债可立得 5,000 银元救急，但每季须付 4% 利息并推高通胀 6%。',
  '科研点': '每季积累的学术与兵工研发进度（RP），源自实业等级、学界重镇、内阁实业/宣传总长及教育法案。',
  '军工产能': '反映本方兵工厂、实业等级与实业总长能力的综合工业指数，直接决定战术加装与外械配额上限。',
  '自治度': '地方军绅截留税权的程度（5–80%）。自治度越高实收税赋越低，可通过【削藩整编】或训政法案逐季压低。',
  '城防': '守军依托城垣工事获得的攻城防御加成（%）。可通过【修筑工事】及科技【永备国防工事学】强化。',
  '驻军容量': '单城可舒适驻扎而不触发拥挤超载费的部队数（枢纽5部/普通3部，3级实业或2级铁路各+1部）。超额每部加收18%补给费。',
  // 回合与战斗
  '策略面': '《三国志9》式双相回合的第一阶段：各方冻结季初信息、独立拟定电令并调整内政科技，此时互不可见行动。',
  '行动面': '点击【封令结季】后进入统一结算：依序处理财政、科研、外交、遭遇战、野战预判、攻城围困及派系异动，100%确定性可复现。',
  '交战正面': '单次会战双方最多各投入 5 支精锐主力进入正面战场展开对决；超出 5 部的兵力自动列为预备梯队。',
  '预备梯队': '超过 5 支交战正面的友军，提供有限火力/士气支援（每多1部+4%，封顶+20%）且承受极少直接伤亡。',
  '野战预判': '攻军抵城前，守军会自评出城野战胜率；高于阈值即主动出城迎击，否则凭工事闭城死守。',
  '围困': '攻城未破但攻方兵力优势显著时，留军就地封锁围城。被围城池暂停税收、兵役恢复与市政施工。',
  '部队属地': '每支部队永久绑定一座成军或落籍的属地城池，体现民国部队的地方乡土根基与补给归属。',
  '本土子弟': '部队驻防在属地本城、同省或邻城时触发：军饷-12%，防御+12%，补员时熟练度稀释减半。',
  '客军远征': '部队远离属地跨省作战的常态，享受正常补给与战力，无乡土防守加成。',
  '誓复故土': '部队的属地城池沦陷敌手时自动激发：进攻或反攻敌方城池时攻击战力+15%！',
  '整编落籍': '花费 600 银元将客军改籍至当前自治度≤30%的实控城池，转化为新的本土子弟兵。',
  // 编制与军械
  '保安团': '1阶地方武装编制，满编 4,000 人、1 个战术加装槽，战力系数 ×0.88，造价低廉适合守备。',
  '整理旅': '2阶野战旅级编制，满编 6,000 人、2 个加装槽，战力系数 ×1.00，民国初期主力中坚。',
  '调整师': '3阶标准国防师，满编 10,000 人、2 个加装槽，战力系数 ×1.16，兼具强悍攻防实力。',
  '教导师': '4阶王牌精锐师（需【摩托化教导师】科技或外械配额），满编 14,000 人、3 个加装槽，战力系数 ×1.34。',
  '重机枪连': '步兵常规战术加装：守城/防御战力+12%，压制敌军冲锋，配额充裕性价比极高。',
  '骑兵侦察营': '机动战术加装：野战进攻+12%、行军耗饷降低；拥有【产马】城池可大幅增加配额。',
  '迫击炮营': '轻量曲射火力：野战+7%且攻城+10%，是步兵旅团突破防线的利器。',
  '山野炮兵营': '师属重火力：攻城攻坚+26%并强化野战火力，是拔除要塞与外埠军港的关键。',
  '工兵通信营': '辅助战术加装：攻防与地形协同+9%，显著加快围城消耗效率。',
  '铁甲汽车队': '近代机械化突击单位：野战突击+24%并大幅减免陆路行军损耗，需较高工业产能。',
  '德械': '德国顾问团与克虏伯制式军械：全军制式栏位，战力+18%，可通过对德外交或事件解锁。',
  '美械': '美国租借法案与驼峰援华制式：全军制式栏位，战力+18%，后期反攻核心力量。',
  '苏械': '苏联远东援华步炮制式：全军制式栏位，战力+15%。',
  '日械': '日式三八式/野炮制式：全军制式栏位，战力+15%。',
  '英械': '英式司登/野战火炮制式：全军制式栏位，战力+15%。',
  '法械': '法式滇越渠道步炮制式：全军制式栏位，战力+15%。',
  // 政治制度与法案
  '训政党国制': '国民政府典型体制：税权集中、重视实业与党务整合，民气每季+1，需防范党内派系摩擦。',
  '督军武人制': '北洋传统武人割据体制：军饷略省、兵役尚可，但商税与实业建设较弱且民气微降。',
  '工农民主制': '革命根据地动员体制：兵役+35%、军饷极省（×0.72）、民气+2/季，初期税源相对有限。',
  '联省实业制': '粤桂晋滇等地方自强模式：商税×1.15、实业费用×0.88，重商兴学但扩张略缓。',
  '租界驻军制': '列强驻点或伪府体制：外贸税源丰厚，但本土动员受限且易激发周边民族情绪反弹。',
  '派系平衡': '统计内阁与省主席督办的派系构成。多派共存呈现【群贤毕至】，单一派系占75%以上呈【一家独大】。',
  '群贤毕至': '各派均衡入阁（无单一派系超60%），全员每季拥戴度额外+2、科研+3。',
  '一家独大': '某单一派系独占75%以上要职，短期行政顺畅但异派人物每季拥戴度额外-2，须留意安抚。',
  '军政戒严': '党政法案：战时集权，稳定+1/季、战力+4%，代价是民气-1/季、科研-2。',
  '训政集权': '党政法案：中枢统筹，法统+1/季、工商税+6%、加速压低自治度。',
  '宪政筹备': '党政法案：开放议政，民气+1/季、稳定+1/季、法统+1/季、科研+4。',
  '维持旧赋': '土地法案：沿袭包税旧例，税收+5%，民气与兵役偏弱。',
  '二五减租': '土地法案：减免租息惠及农工，民气+1/季、稳定+1/季、兵役+15%。',
  '清丈田赋': '土地法案：重新测量地籍防隐田，税收+16%，但绅豪抵触致稳定-1/季。',
  '新闻检查': '舆论法案：管控报界，稳定+1/季并抑制异派叛乱，代价是科研-2、民气-1/季。',
  '兴学开言': '舆论法案：扶植高校报业，科研+5、民气+1/季、法统+1/季。',
  '募兵常制': '兵役法案：职业募兵，税收+2%、兵役恢复维持常规。',
  '义务兵役': '兵役法案：按丁抽签轮训，兵役恢复+25%、税收微降3%。',
  '总动员令': '兵役法案：战时全民动员，兵役+50%、战力+5%，但通胀每季+2%。',
  // 经济与铁路
  '银本位': '传统现银流通制度：币值稳固、自然通胀极低，但无法印钞应急。',
  '法币统制': '统一纸币发行权（需1935年或【法币改革】科技）：税收+12%、关税加厚，但每季通胀+2%。',
  '战时金圆券': '极端战时财政手段：短期税收与筹饷+28%，但每季通胀剧增+10%，须慎用防崩溃！',
  '田赋丁粮': '农业与地籍税收科目，受城市人口基础、自治度与土地法案影响。',
  '工商统税': '城市近代工业与商埠税收，随实业等级（I–III级）和轻重工科技迅速跃升。',
  '海关关余': '拥有【海关】或【商埠】重镇的外贸关税盈余，受对列强友好度及关税自主科技加持。',
  '单线铁路': '1级铁路：行军军饷倍率由陆路 1.65× 大幅降至 1.22×，每段按季创收货运银元。',
  '标准干线': '2级标准轨距铁路：军饷仅 1.05×，且支持本方部队经连续2级铁道单季跨 2 城战略转运！',
  '复线动脉': '3级双轨钢铁动脉：军饷低至 0.92×（甚至省于留守！），支持跨 3 城极速调防并每段额外创收+650银元。',
  '战略铁运': '部队沿连续本方/友军 2 级及以上铁路网，可在单季内直达 2 至 3 城外的后方或前线重镇（仅限友方城池间调防）。',
  '削藩整编': '市政指令：降低城池自治度、提高实控税收率并稳固军籍。',
  '兴办实业': '市政指令：升级城池工业（I→II→III级），大幅拉动工商统税、科研点与军工产能。',
  '修筑工事': '市政指令：升级城池永备防线，每级+8%城防（掌握【永备国防工事学】后上限4级且每级+12%）。',
  // 人事与外交
  '拥戴度': '人物对本方领袖的忠诚指标（5–100）。低于 28 时，非首都督办极易通电易帜甚至落水附逆！',
  '民族气节': '人物操守特征：天然拥戴度高，极难被敌方策反或附逆投敌。',
  '实利军阀': '人物操守特征：看重军饷实利，拨饷安抚效果显著，欠饷时易动摇。',
  '妥协摇摆': '人物操守特征：低拥戴时极易被敌方密电策反或投靠日军伪府，须严加防范或安抚。',
  '将略': '军事主官核心能力：直接提升所统部队野战与攻城基础战力。',
  '统帅': '大兵团协调能力：进一步强化师旅长带兵效率与战局统御。',
  '攻坚': '强攻城垣与防线的战术专长，在攻城战中大幅加成。',
  '固守': '依托工事死守要隘的专长，守城战中极具价值。',
  '机动': '快速穿插与野外追击专长，配合骑兵或铁甲队威力倍增。',
  '整编': '练兵与军纪整顿专长，加速就地整训经验获取。',
  '参谋': '筹划与军机参议能力，任职参谋总长可统筹全局。',
  '内政': '治理地方与降低自治度专长，宜任内政总长或督办。',
  '财政': '理财与筹饷能力，任财政总长显著提升全境银元实收。',
  '实业': '兴办工厂与技术工程专长，直接扩大军工产能与科研产出。',
  '外交': '交涉列强与纵横捭阖能力，提高外械采购及贷款成功率。',
  '宣传': '报纸舆论与民众鼓动专长，加快延揽竞争与民气提振。',
  '拨饷安抚': '花费 1,200 银元快速拉升单一人物拥戴度（+14至+22），是防止派系叛变的简单最优解。',
  '军校拔擢': '花费银元（有【军校】重镇更便宜）在黄埔/讲武堂紧急毕业新锐校官，确保 25 支部队皆有良将统率。',
  '纯外交席': '未在中国本土拥有据点的外邦（如美利坚，或失尽驻点后的英法德苏日）：无兵权，但保留外交电报、贷款与军械协定选项。',
  '抗日统战': '共同抵御日军与伪府的防御同盟。成员间互不侵犯且允许增援彼此受围城池。',
  '奉正朔附庸': '向强势力称臣附庸以换取庇护，每季上缴 15% 协饷，日后可随时【通电独立】。',
  '密电策反': '向敌方低拥戴或摇摆派人物发送密电，成功则携密档或驻城倒戈归我。',
  // 城市标签
  '铁路枢纽': '民国干线交汇重镇，自带筑路与工业优势，驻军容量+2。',
  '商埠': '近代工商业繁荣口岸，提供额外商税与海关关税加成。',
  '海关': '关余财源丰沛，受对外友好度与关税自主科技加成显著。',
  '兵工厂': '可自行造枪铸炮的工业重镇（如沈阳、太原、汉口、重庆），显著提高军工产能与加装上限。',
  '煤矿': '近代能源基地，配合【近代煤化】科技每季产出丰厚额外银元。',
  '矿产': '钨锡铁等战略矿藏，利于换汇、实业与外械谈判。',
  '军港': '海军与海运支点，可走海上航线快速跨省调兵。',
  '军校': '如广州黄埔、保定军校，驻此【军校拔擢】军官费用大减。',
  '法统都城': '全国政令中枢，大幅强化内政与宣传表现。',
  '法统旧都': '北平旧都，学界荟萃且具深厚正朔象征意义。',
  '学界': '高校与报业中心，显著提升每季科研点（RP）产出。',
  '外侨': '租界外商聚集，有利对外交涉与银元贸易。',
  '边贸': '西北/边疆国际商道，提供财政与外交加成。',
  '产马': '优良战马产地（如西北、塞北），显著提升【骑兵侦察营】配额。',
  '粮仓': '丰饶产粮大省，助益人口恢复与内政稳固。',
  '关隘': '险要山川隘口，天然城防加成极高。',
  '要塞': '咽喉堡垒阵地，适合集结主力梯次防御。',
  '山岳': '地形崎岖易守难攻，游击与固守皆宜。',
  '高原': '高海拔边陲屏障，补给艰难但防御极强。',
  '古都': '历史名城，具极高声望与关防价值。',
  '边防': '拱卫国门的前哨重镇。',
};

const HANDBOOK = [
  {
    title: '一、入门与双相回合流程',
    body: `
      <p><b>《WORLD OS · 民国沙盘》</b>是一款跨越 1925春（民国十四年）至 1945秋（民国三十四年）共 <b>83 季</b> 的大战略沙盘手游，无固定剧本限制，可任意选年开局。</p>
      <p><b>双相回合（三国志9模式）：</b>每季分为「策略面」（自由调整内政、法案、科技、筑路、编军与拟定行军/外交电令，可随时撤回）和「行动面」（点击右上角 <b>【封令结季】</b>，所有势力同时结算并刊出《申报》季报）。</p>
      <p><b>操作速查：</b>点击任意带虚线下划线的<b>专业名词</b>即可弹出简释。在舆图上<b>再次点击已选城池、点空白海域或点抽屉右上角 ✕</b>，即可取消选中并欣赏全图。</p>
      <p><b>胜利与终局：</b>本土势力控制 ≥45 座城池即统一神州；外国势力失尽所有在华驻点后会<b>清空全部部队并转为纯外交席</b>（美利坚开局即在场外纯外交）。</p>
    `,
  },
  {
    title: '二、政治制度与派系博弈',
    body: `
      <p><b>党外有党，党内有派：</b>内阁总长与省主席督办各自归属不同派系（如黄埔系、CC系、政学系、改组派等）。维持<b>【群贤毕至】</b>可全员提忠+科研，若<b>【一家独大】</b>则须留心异派低拥戴风险。</p>
      <p><b>拥戴度警戒：</b>人物拥戴度低于 45 会出现 ⚠️ 警示；低于 28 且非首都督办，可能触发<b>通电易帜</b>甚至<b>落水附逆</b>！点击【人事 → 拨饷安抚(1,200)】是最直接的稳盘解。</p>
      <p><b>四大政治法案：</b>进入【政经 → 政治法案】可随时颁布/调整<b>党政体制、土地民生、舆论学界、兵役动员</b>，自由组合出偏重扩张、科研、财税或抗战动员的国家路线。</p>
    `,
  },
  {
    title: '三、财政经济与铁道建设',
    body: `
      <p><b>财政总账：</b>收入由<b>田赋丁粮、工商统税、铁路货运、海关关余</b>构成；支出含军饷、<b>拥挤超载费</b>（单城超驻军容量时加收）、公债利息及高通胀损耗。</p>
      <p><b>币制与公债：</b>缺钱时可在【政经 → 财政金融】紧急发行公债（+5,000银元、通胀+6%），但切记适时偿债压低通胀！1935年后或点出科技可切至【法币统制】。</p>
      <p><b>三级铁路网：</b>陆路初始为 0 级土路（已打通广州↔海口等陆海通道），可在舆图切换 <b>【铁路】图层</b> 或进入【政经 → 铁道实业】逐级兴建 <b>1级单线 → 2级标准干线 → 3级复线动脉</b>。2级及以上铁路不仅大幅节省行军军饷，还支持单季跨 2–3 城<b>战略铁运</b>！</p>
    `,
  },
  {
    title: '四、25支编制、5v5正面与属地',
    body: `
      <p><b>部队编制上限：</b>每方默认最多统率 <b>25 支部队</b>（点出【全民国防总动员】后升至 <b>30 支</b>），并配备 450+ 历史人物与【军校拔擢】保证处处有将可用。</p>
      <p><b>四阶升级与战术加装槽：</b>每部按经验可逐级晋升 <b>保安团(4千·1槽) → 整理旅(6千·2槽) → 调整师(1万·2槽) → 教导师(1.4万·3槽)</b>；装备栏独立为<b>全军制式（德/美/苏/日/英/法械）</b>+<b>战术加装（重机枪连、骑兵侦察营、迫击炮营、山野炮兵营、工兵通信营、铁甲汽车队）</b>。</p>
      <p><b>5v5 交战正面：</b>单场野战或攻城双方最多各排 <b>5 支主力部队</b> 进入交战正面（按建制与将略自动择优），多余兵力列为预备梯队。</p>
      <p><b>部队属地概念：</b>驻扎本城/同省/邻城为<b>【本土子弟】</b>（军饷-12%、防+12%、补员少掉熟练）；属地沦陷激发<b>【誓复故土】</b>（攻+15%）；远征后可在【军务】花费 600 银元<b>【整编落籍】</b>。</p>
    `,
  },
  {
    title: '五、科技树、外交与云存档',
    body: `
      <p><b>四系 16 项科技树：</b>【科技】页覆盖<b>军制战术、实业兵工、交通工程、政训财经</b>四条支线。随时可切换在研项目（保留进度），也可花 2,000 银元执行每季一次的<b>【特批攻关 +22 RP】</b>。</p>
      <p><b>外交电报与纯外交席：</b>可向列强购械、借贷，向国内势力缔约、邀入抗日统战或密电策反。美利坚及失地外邦虽无兵马，仍是核心外援与制式军械渠道。</p>
      <p><b>离线推演 / 独立 Subagent 与跨端存档：</b>【电报 → 参谋军议与云存档】内置「本季三策」简单最优解，也可导出视野隔离的 Subagent 任务包交由 AI 并发推演；手机与电脑间可用<b>【复制存档码 / 粘贴恢复】</b>或 JSON 文件无缝迁移。</p>
    `,
  },
];

function term(key, label = '') {
  const show = label || key;
  if (!DICT[key]) return show;
  return `<span role="button" tabindex="0" class="term" data-term="${key}">${show}</span>`;
}

globalThis.Art = Object.freeze({ citySVG, personSVG });
globalThis.Glossary = Object.freeze({ DICT, HANDBOOK, term });
})();
