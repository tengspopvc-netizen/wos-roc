/* WORLD OS · 民国沙盘 (WOS-ROC v1.0) 主交互逻辑
   包含：游戏手册、75+可点击专业词典、56城插画与454人物肖像、无河有机舆图与铁路层、
   反选/高亮切换、政经法案与公债通胀、16项科技树、25支编制与5v5/属地/加装槽。 */
(() => {
'use strict';

const $ = id => document.getElementById(id);
const q = sel => Array.from(document.querySelectorAll(sel));
const V = o => Object.values(o || {});
const K = o => Object.keys(o || {});
const copy = x => JSON.parse(JSON.stringify(x));
const esc = x => String(x ?? '').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n || 0).toLocaleString('zh-CN');
const pct = p => Math.round((p || 0) * 100) + '%';
const sumSoldiers = us => us.reduce((a, u) => a + (u.soldiers || 0), 0);
const T = (k, label) => Glossary.term(k, label);
const imgBase = () => DB.IMG_BASE || './img/';
const avatar = (p, sm = false) => p
  ? `<div class="avatar${sm ? ' sm' : ''}">${Art.personSVG(p)}${DB.imgP?.has(p.id) ? `<img src="${imgBase()}p/${esc(p.id)}.webp" loading="lazy" alt="" onerror="this.remove()">` : ''}</div>`
  : `<div class="avatar${sm ? ' sm' : ''}" style="display:grid;place-items:center;font-size:11px;color:#806f50">空缺</div>`;

const ICONS = {
  舆图: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15',
  政经: 'M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 18h20M12 3l9 7H3z',
  科技: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3',
  军务: 'M12 2l3 7h7l-5.5 4.5L18.5 21 12 16.5 5.5 21l2-7.5L2 9h7z',
  人事: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6',
  电报: 'M4 5h16v14H4zM4 7l8 6 8-6',
};
const ico = k => `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="${ICONS[k] || ICONS.电报}"/></svg>`;
const btn = (act, html, cls = '', extra = '') => `<button type="button" data-a="${esc(act)}" class="${cls}" ${extra}>${html}</button>`;
const badge = (txt, cls = '') => `<span class="badge ${cls}">${txt}</span>`;
const stats = arr => `<div class="stats">${arr.map(([a, b]) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`).join('')}</div>`;
const optHtml = (v, label, sel = false) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;

const TABS = ['舆图','政经','科技','军务','人事','电报'];
const APP_VERSION = DB.VERSION || '1.0';
const STORE_KEY = 'wos.roc.save';
const canStore = (() => {
  try { const k = '__wos_probe__'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; }
  catch { return false; }
})();

const newSave = (t = 0, me = 'S_KMT') => {
  const s = DB.buildStart(t, me);
  return { schema: 'wos-roc-save-v2', appVersion: APP_VERSION, s, orders: [], edits: [], report: [], highlights: [], changedCities: {}, eventDone: false, startT: t, pendingOverrides: null };
};

function migrateSave(obj) {
  if (!obj || typeof obj !== 'object' || !obj.s?.cities || !obj.s?.factions || !obj.s.factions[obj.s.me]) return null;
  const oldVer = obj.appVersion || '0.1';
  const st = obj.s;
  // 若玩家留存的是未操作过的 v0.1 初始第0回合档，自动升级至崭新的当前版本开局
  if (oldVer === '0.1' && (st.t || 0) === (obj.startT || 0) && !(obj.orders?.length) && !(obj.edits?.length) && !obj.eventDone) {
    return newSave(st.t || 0, st.me || 'S_KMT');
  }
  obj.schema = 'wos-roc-save-v2';
  obj.appVersion = APP_VERSION;
  obj.orders = Array.isArray(obj.orders) ? obj.orders : [];
  obj.edits = Array.isArray(obj.edits) ? obj.edits : [];
  obj.report = Array.isArray(obj.report) ? obj.report : [];
  obj.highlights = Array.isArray(obj.highlights) ? obj.highlights : [];
  obj.changedCities = obj.changedCities && typeof obj.changedCities === 'object' ? obj.changedCities : {};
  obj.eventDone = !!obj.eventDone;
  obj.startT = Number.isInteger(obj.startT) ? obj.startT : (st.t || 0);
  st.sieges ??= {}; st.relations ??= {}; st.pacts ??= {};
  st.unitedFront ??= []; st.firedEvents ??= []; st.worldBook ??= []; st.telegrams ??= [];
  st.railBuiltTurn ??= {};
  if (!st.rails) {
    const fresh = DB.buildStart(st.t || 0, st.me);
    st.rails = fresh.rails;
  }
  for (const f of V(st.factions)) {
    f.gearUnlocked ??= []; f.offices ??= {}; f.governors ??= {};
    f.footholdLost = !!f.footholdLost;
    f.sortieThreshold = typeof f.sortieThreshold === 'number' ? f.sortieThreshold : 0.45;
    f.policies ??= { regime: '训政集权', land: '维持旧赋', press: '新闻检查', conscript: '募兵常制' };
    f.taxRate ??= 'normal';
    f.currency ??= 'silver';
    f.debt = Number.isFinite(f.debt) ? f.debt : 0;
    f.inflation = Number.isFinite(f.inflation) ? f.inflation : 4;
    f.techs ??= [];
    f.activeTech = f.activeTech || Rules.pickNextAutoTech(f);
    f.techProg = Number.isFinite(f.techProg) ? f.techProg : 0;
    f.techBoostTurn = Number.isFinite(f.techBoostTurn) ? f.techBoostTurn : -1;
    f.academyTurn = Number.isFinite(f.academyTurn) ? f.academyTurn : -1;
    f.academyCount = Number.isFinite(f.academyCount) ? f.academyCount : 0;
  }
  for (const u of V(st.units)) {
    u.homeCity = u.homeCity || u.location || st.factions[u.faction_id]?.capital || 'C43';
    if (!u.tier) {
      u.tier = u.capacity >= 12000 ? 4 : u.capacity >= 9000 ? 3 : u.capacity >= 5000 ? 2 : 1;
      u.capacity = Rules.UNIT_TIERS[u.tier].cap;
    }
    if (Array.isArray(u.attachments)) {
      const nextAtt = [];
      for (const g of u.attachments) {
        if (Rules.DOCTRINE_GEARS.includes(g)) u.doctrineGear = u.doctrineGear || g;
        else if (Rules.TACTICAL_GEARS[g]) nextAtt.push(g);
      }
      u.attachments = nextAtt;
    } else u.attachments = [];
    u.doctrineGear = u.doctrineGear || null;
  }
  return obj;
}

const loadLocal = () => {
  if (!canStore) return null;
  try {
    const raw = localStorage.getItem(STORE_KEY) || localStorage.getItem('wos.roc.v1.save');
    return raw ? migrateSave(JSON.parse(raw)) : null;
  } catch { return null; }
};

let game = loadLocal() || newSave(0, 'S_KMT');
let s = game.s, me = s.me, f = s.factions[me];
let page = 0, sub = 0, layer = 0, folded = false, expanded = false;
let selected = f.capital || 'C43', filterFaction = null, unitPick = '', unitFilter = 'all';
let toastTimer = null, tipTimer = null, hbChapter = 0;
let gatewayUrl = '', gatewayToken = '', questionText = '';
let undoStack = [];

const siteName = k => DB.sites[k]?.name || k;
const facName = k => s.factions[k]?.name || '无主';
const ownerOf = k => s.cities[k]?.owner;
const myCities = () => K(s.cities).filter(c => ownerOf(c) === me);
const unitsAt = (cid, fid) => V(s.units).filter(u => (!cid || u.location === cid) && (!fid || u.faction_id === fid) && u.soldiers > 0);
const orderUsed = uid => game.orders.some(o => o.units?.includes(uid));
const actionCount = () => game.orders.length + game.edits.length;

function toast(msg) {
  $('toast').textContent = msg;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3200);
}
function showTip(key) {
  const txt = Glossary.DICT[key];
  if (!txt) return;
  $('tip-pop').innerHTML = `<div class="tip-hd"><span>${esc(key)}</span>${btn('closeTip', '×', 'ghost xs')}</div><div class="tip-bd">${esc(txt)}</div>`;
  $('tip-pop').hidden = false;
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => { $('tip-pop').hidden = true; }, 7500);
}
function hideTip() { $('tip-pop').hidden = true; }
function saveLocal() {
  if (!canStore) return;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(game)); } catch { /* silent fallback */ }
}
function modal(title, html) {
  $('heading').textContent = title;
  $('content').innerHTML = html;
  $('content').scrollTop = 0;
  $('veil').hidden = false;
}
function closeModal() { $('veil').hidden = true; }
function checkpoint() { undoStack.push(copy(game)); if (undoStack.length > 12) undoStack.shift(); }
function setGame(next) {
  game = next; s = game.s; me = s.me; f = s.factions[me];
  if (selected && !s.cities[selected]) selected = f.capital || null;
  saveLocal();
}

$('toggleFrame').onclick = () => {
  const isPhone = document.body.classList.contains('phone-mode');
  document.body.classList.toggle('phone-mode', !isPhone);
  document.body.classList.toggle('wide-mode', isPhone);
  $('toggleFrame').textContent = isPhone ? '手机竖屏' : '切换宽屏';
  setTimeout(() => centerMap(false), 60);
};

// --- 地图平移缩放与反选 ---
const mapEl = $('map');
mapEl.innerHTML = DB.atlas;
let z = 0.95, X = 0, Y = 0;
function clampTransform() {
  const w = mapEl.clientWidth || 400, h = mapEl.clientHeight || 600;
  const minZ = Math.min(w / DB.atlasW, h / DB.atlasH) * 0.96;
  z = Math.max(minZ, Math.min(4.2, z));
  if (w > DB.atlasW * z) X = (w - DB.atlasW * z) / 2;
  else X = Math.min(0, Math.max(w - DB.atlasW * z, X));
  if (h > DB.atlasH * z) Y = (h - DB.atlasH * z) / 2;
  else Y = Math.min(0, Math.max(h - DB.atlasH * z, Y));
  $('atlas').style.transform = `translate(${X}px, ${Y}px) scale(${z})`;
}
function centerMap(fitAll = false) {
  if (page !== 0) return;
  const w = mapEl.clientWidth || 400, h = mapEl.clientHeight || 600;
  if (fitAll || !selected) {
    z = Math.min(w / DB.atlasW, h / DB.atlasH) * 0.98;
    X = (w - DB.atlasW * z) / 2;
    Y = (h - DB.atlasH * z) / 2;
  } else {
    const pt = DB.sites[selected] || DB.sites.C27;
    const fillZ = Math.max(0.95, (h + 20) / DB.atlasH);
    if (z < fillZ) z = fillZ;
    X = w / 2 - pt.x * z;
    Y = h / 2 - (document.body.classList.contains('wide-mode') ? 0 : 65) - pt.y * z;
  }
  clampTransform();
}
function zoomAt(factor, cx, cy) {
  const nz = z * factor;
  X = cx - (cx - X) * (nz / z);
  Y = cy - (cy - Y) * (nz / z);
  z = nz;
  clampTransform();
}

let pointers = new Map(), dragStart = null, lastPinch = 0, didDrag = false;
mapEl.addEventListener('pointerdown', e => {
  if (!pointers.size) { dragStart = { x: e.clientX, y: e.clientY, id: e.target.closest('[data-id]')?.dataset.id || null }; didDrag = false; }
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  mapEl.setPointerCapture(e.pointerId);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    lastPinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
    didDrag = true;
  }
});
mapEl.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const rect = mapEl.getBoundingClientRect();
    if (lastPinch > 0) zoomAt(d / lastPinch, (a[0] + b[0]) / 2 - rect.left, (a[1] + b[1]) / 2 - rect.top);
    lastPinch = d; return;
  }
  if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 5) didDrag = true;
  if (didDrag) { X += e.clientX - prev[0]; Y += e.clientY - prev[1]; clampTransform(); }
});
mapEl.addEventListener('pointerup', e => {
  pointers.delete(e.pointerId);
  if (!didDrag) {
    const hit = dragStart?.id;
    if (!hit || hit === selected) {
      // 反选：点击已选城池或点击空白海域/边框，取消选中与势力高亮
      selected = null;
      if (!hit && filterFaction) filterFaction = null;
    } else {
      selected = hit;
      folded = false;
    }
    paintMap();
    renderCityDrawer();
  }
});
mapEl.addEventListener('pointercancel', () => { pointers.clear(); didDrag = true; });
mapEl.addEventListener('wheel', e => {
  e.preventDefault();
  const rect = mapEl.getBoundingClientRect();
  zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - rect.left, e.clientY - rect.top);
}, { passive: false });
window.addEventListener('resize', () => clampTransform());

function paintMap() {
  const isRail = layer === 3;
  // 1. 领土色块 + 势力高亮反选
  for (const el of q('#counties [data-id]')) {
    const cid = el.dataset.id, h = ownerOf(cid);
    const col = isRail ? '#ece2c8' : (s.factions[h]?.color || '#dfd1b1');
    const dim = filterFaction && h !== filterFaction;
    el.setAttribute('fill', col);
    el.setAttribute('fill-opacity', isRail ? '0.9' : (dim ? '0.16' : (h === me ? '0.9' : '0.76')));
    el.setAttribute('stroke', cid === selected ? '#9f3020' : (isRail ? '#a89676' : 'none'));
    el.setAttribute('stroke-width', cid === selected ? '2.2' : (isRail ? '0.5' : '0'));
  }
  // 城池徽章：内圈着所属势力色
  for (const el of q('#sites use[data-id]')) {
    const h = ownerOf(el.dataset.id);
    el.setAttribute('fill', s.factions[h]?.color || '#b8a482');
    el.style.opacity = (filterFaction && h !== filterFaction && el.dataset.id !== selected) ? '0.5' : '1';
  }
  // 2. 动态无缝势力国界（同势力内部弱化融为一体，异势力外边界粗线勾勒）
  for (const el of q('#frontiers path')) {
    const oa = ownerOf(el.dataset.a), ob = ownerOf(el.dataset.b);
    if (isRail) {
      el.setAttribute('stroke', '#b5a687');
      el.setAttribute('stroke-width', '0.55');
      el.setAttribute('stroke-opacity', '0.45');
    } else if (oa === ob) {
      el.setAttribute('stroke', '#fffaf0');
      el.setAttribute('stroke-width', '0.5');
      el.setAttribute('stroke-opacity', '0.38');
    } else {
      const selTouch = (el.dataset.a === selected || el.dataset.b === selected);
      const filtTouch = filterFaction && (oa === filterFaction || ob === filterFaction);
      el.setAttribute('stroke', selTouch ? '#9f3020' : (filtTouch ? '#6e2417' : '#2b2418'));
      el.setAttribute('stroke-width', selTouch ? '2.2' : (filtTouch ? '1.9' : '1.15'));
      el.setAttribute('stroke-opacity', '0.9');
    }
  }
  // 3. 动态多级铁路与陆路图层
  for (const g of q('#landlinks .link-g')) {
    const ek = g.dataset.edge, x1 = +g.dataset.x1, y1 = +g.dataset.y1, x2 = +g.dataset.x2, y2 = +g.dataset.y2;
    const lv = s.rails?.[ek] || 0;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    let html = '';
    if (lv === 0) {
      html = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${isRail ? '#b49468' : '#9f6c47'}" stroke-width="${isRail ? 1.5 : 1.0}" stroke-dasharray="3 2.5" opacity="${isRail ? 0.72 : 0.45}"/>`;
    } else if (lv === 1) {
      html = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#2f271f" stroke-width="${isRail ? 3.2 : 2.1}" opacity="0.88"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f6ebd2" stroke-width="1.1" stroke-dasharray="3 3" opacity="0.9"/>`;
    } else if (lv === 2) {
      html = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1c302c" stroke-width="${isRail ? 4.4 : 3.1}" opacity="0.94"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f2cf7e" stroke-width="${isRail ? 2.0 : 1.4}" stroke-dasharray="4 2.5" opacity="0.95"/>`;
    } else {
      html = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#8c261b" stroke-width="${isRail ? 5.6 : 4.2}" opacity="0.95"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff0c0" stroke-width="${isRail ? 2.3 : 1.6}" stroke-dasharray="5 2.5" opacity="0.98"/>`;
    }
    if (isRail && lv > 0) {
      html += `<rect x="${mx-6.5}" y="${my-5.5}" width="13" height="11" rx="2.5" fill="${lv===3?'#8c261b':lv===2?'#19453e':'#443a2f'}" stroke="#fff2cf" stroke-width="0.6"/><text class="rail-lbl" x="${mx}" y="${my+2.8}" text-anchor="middle" font-size="7.5" fill="#fff6da">${lv}</text>`;
    }
    g.innerHTML = html;
  }
  // 4. 动态战报特效层（新占/易帜脉冲环 + 围城标识）
  let fxHtml = '';
  for (const [cid, info] of Object.entries(game.changedCities || {})) {
    const pt = DB.sites[cid];
    if (!pt) continue;
    const col = info.reason === '攻克' ? '#ffdd72' : '#ff7b61';
    fxHtml += `<circle class="pulse-ring" cx="${pt.x}" cy="${pt.y}" r="8" fill="none" stroke="${col}" stroke-width="2.4"/><text class="fx-tag" x="${pt.x}" y="${pt.y-12}" text-anchor="middle" font-size="8.2" font-weight="700" fill="#fff4cf" stroke="#1e1b16" stroke-width="1.8" paint-order="stroke">${info.reason==='攻克'?'★新占':'⚡'+info.reason}</text>`;
  }
  for (const [cid, ring] of Object.entries(s.sieges || {})) {
    const pt = DB.sites[cid];
    if (!pt) continue;
    fxHtml += `<circle cx="${pt.x}" cy="${pt.y}" r="9" fill="none" stroke="#b52d1d" stroke-width="1.8" stroke-dasharray="2.5 2"/><text class="fx-tag" x="${pt.x}" y="${pt.y+18}" text-anchor="middle" font-size="8" font-weight="700" fill="#ffdfbe" stroke="#7d1f14" stroke-width="2" paint-order="stroke">⚔围${ring.round}</text>`;
  }
  const fxEl = $('fx');
  if (fxEl) fxEl.innerHTML = fxHtml;

  // 5. 铭牌更新
  for (const g of q('#names g[data-id]')) {
    const cid = g.dataset.id, h = ownerOf(cid), c = s.cities[cid];
    const isMine = h === me, isSel = cid === selected;
    const bg = g.querySelector('.bg'), stripe = g.querySelector('.stripe');
    const nameTxt = g.querySelector('.city'), subTxt = g.querySelector('.owner');
    const tot = sumSoldiers(unitsAt(cid));
    let subStr = s.factions[h]?.short || '无主';
    if (layer === 1) subStr = tot ? (tot >= 10000 ? (tot / 10000).toFixed(1) + '万' : String(tot)) : '空';
    else if (layer === 2) subStr = `自${c.autonomy}%·工${c.industry}`;
    else if (layer === 3) {
      const mx = Math.max(0, ...Kernel.neighbors(cid).map(n => Rules.railLevel(s, cid, n)));
      subStr = mx > 0 ? `铁${mx}级·容${Rules.citySupplyCap(s, cid)}` : `土路·容${Rules.citySupplyCap(s, cid)}`;
    }
    subTxt.textContent = subStr;
    g.style.opacity = (filterFaction && h !== filterFaction && !isSel) ? '0.45' : '1';
    const fc = s.factions[h]?.color || '#b8a482';
    stripe.setAttribute('fill', fc);
    if (isSel) {
      bg.setAttribute('fill', '#9f3020'); bg.setAttribute('fill-opacity', '1'); bg.setAttribute('stroke', '#f0cf86'); bg.setAttribute('stroke-width', '1.1');
      nameTxt.setAttribute('fill', '#fff3d4'); nameTxt.setAttribute('stroke', '#9f3020');
      stripe.setAttribute('stroke', '#f0cf86'); subTxt.setAttribute('fill', '#1d170e');
    } else if (isMine) {
      bg.setAttribute('fill', '#fbf3dc'); bg.setAttribute('fill-opacity', '0.94'); bg.setAttribute('stroke', '#b08840'); bg.setAttribute('stroke-width', '0.9');
      nameTxt.setAttribute('fill', '#163632'); nameTxt.setAttribute('stroke', '#fbf3dc');
      stripe.setAttribute('stroke', '#163632'); subTxt.setAttribute('fill', '#1d170e');
    } else {
      bg.setAttribute('fill', 'none'); bg.setAttribute('stroke', 'none');
      nameTxt.setAttribute('fill', '#221b12'); nameTxt.setAttribute('stroke', '#fbf5e3');
      stripe.setAttribute('stroke', '#4a3a22'); subTxt.setAttribute('fill', '#1d170e');
    }
  }

  const hasEvt = !game.eventDone;
  $('tools').innerHTML = `
    <div class="orders-bar">
      ${btn('review', `电令 ${actionCount()}`)}
      ${hasEvt ? btn('openEvent', '时局待批', 'event-pill') : btn('report', '《申报》')}
    </div>
    <div class="toptools">
      ${btn('layer', ['势力','兵力','实业','铁路'][layer], layer ? 'toggle' : '')}
      ${btn('search', '查城')}
    </div>
    ${filterFaction ? `<div class="filter-bar">${btn('clearFilter', `高亮：${esc(s.factions[filterFaction]?.short || '')} ×`, 'toggle')}</div>` : ''}
    <div class="zoom" style="bottom:${selected ? (folded ? '64px' : '205px') : '16px'}">
      ${btn('zin', '+', '', 'aria-label="放大"')}
      ${btn('zout', '−', '', 'aria-label="缩小"')}
      ${btn('zcenter', '⊙', '', 'aria-label="定位"')}
      ${btn('zall', '□', '', 'aria-label="全图"')}
    </div>`;
  clampTransform();
}

function renderCityDrawer() {
  if (!selected || !s.cities[selected]) { $('info').hidden = true; return; }
  $('info').hidden = false;
  const cid = selected, meta = DB.sites[cid], c = s.cities[cid], h = ownerOf(cid);
  const mine = h === me;
  const g = unitsAt(cid), myHere = unitsAt(cid, me);
  const adj = Kernel.neighbors(cid);
  const supCap = Rules.citySupplyCap(s, cid);
  const canAttackFrom = adj.filter(n => unitsAt(n, me).length > 0);
  const gov = s.factions[h]?.governors?.[cid];
  const indCost = Math.round((c.industry === 1 ? 3600 : 6200) * (DB.systems[f.system]?.ind_cost || 1) * Rules.inflMult(s, me));
  const maxFort = f.techs?.includes('T_TRA4') ? 4 : 3;

  $('info').className = (expanded ? 'expand ' : '') + (folded ? 'folded' : '');
  $('info').innerHTML = `
    <div class="city-banner-wrap">
      ${Art.citySVG(cid)}
      ${DB.imgC?.has(cid) ? `<img class="city-photo" src="${imgBase()}c/${esc(cid)}.webp" loading="lazy" alt="" onerror="this.remove()">` : ''}
      <div class="city-banner-shade">
        <div class="over">${esc(meta.region)} · ${esc(meta.prov)}${s.sieges?.[cid] ? ` · 受围第${s.sieges[cid].round}季` : ''}</div>
        <div class="row">
          <h1>${esc(meta.name)}</h1>
          ${btn('faction|' + h, `<i class="dot" style="background:${s.factions[h]?.color || '#aaa'}"></i>${esc(facName(h))}`, 'btn-chip')}
          ${c.fort_level > 0 ? badge(`工事${c.fort_level}级`) : ''}
        </div>
      </div>
      <div class="banner-ctrls">
        ${btn('fold', folded ? '展开' : '收起')}
        ${btn('deselect', '✕', '', 'aria-label="取消选中"')}
      </div>
    </div>
    ${stats([
      [T('驻军容量', '驻军'), `${g.length}/${supCap}部`],
      [T('自治度'), c.autonomy + '%'],
      [T('兴办实业', '实业'), 'I'.repeat(c.industry) + '级'],
      ['督办', gov ? esc(s.people[gov]?.name || '—') : '空缺'],
    ])}
    <div class="inside">
      <div class="chips">${meta.tags.map(t => `<span class="chip">${T(t)}</span>`).join('')}</div>
      <div class="row" style="margin-top:4px"><h3>驻防部队 (${fmt(sumSoldiers(g))}人)</h3><small class="hint end">${T('城防')}+${c.defense_bonus}% · ${T('兵役')}${fmt(c.reserve)}</small></div>
      ${g.length ? g.map(u => {
        const hs = Rules.homeStatus(s, u);
        return `<div class="unitrow">
          <span class="mark">${(Rules.UNIT_TIERS[u.tier||2]?.name||'旅')[0]}</span>
          <div class="grow">
            <b>${esc(u.name)}</b> ${hs==='local'?badge('本土','ok'):hs==='lost'?badge('故土沦陷','warn'):''}
            <div class="hint">${esc(s.people[u.commander]?.name || '无主官')} · 熟${u.xp}${u.doctrineGear?' · '+esc(u.doctrineGear):''}${u.attachments?.length ? ' · ' + esc(u.attachments.join('/')) : ''}</div>
          </div>
          <b>${fmt(u.soldiers)}</b>
        </div>`;
      }).join('') : '<p class="hint">此城暂无驻军</p>'}
      <div class="line"></div>
      <div class="hint" style="margin-bottom:4px">连通通道（点击跳转 · 陆路可筑/扩铁路）：</div>
      <div class="stack" style="gap:5px">${adj.map(n => {
        const lv = Rules.railLevel(s, cid, n);
        const canErr = lv >= 0 ? Rules.canBuildRail(s, me, cid, n) : 'sea';
        const rc = lv >= 0 && lv < 3 ? Rules.railCost(s, me, cid, n) : 0;
        const lbl = lv === -1 ? '海航' : lv === 0 ? '土路' : `铁${lv}级`;
        return `<div class="row">
          ${btn('focus|' + n, `${siteName(n)} · ${lbl}`, 'sm grow')}
          ${lv >= 0 && lv < 3 ? btn(`buildRail|${cid}|${n}`, `${lv===0?'筑路':'扩'+(lv+1)+'级'}(${fmt(rc)})`, 'xs', canErr ? `disabled title="${esc(canErr)}"` : '') : (lv === 3 ? badge('满级','ok') : '')}
        </div>`;
      }).join('')}</div>
      ${mine ? `<div class="actions">
        ${btn('reform|' + cid + '|integrate', '削藩整编', 'sm', c.autonomy <= 5 ? 'disabled' : '')}
        ${btn('reform|' + cid + '|industry', `实业(${fmt(indCost)})`, 'sm', c.industry >= 3 ? 'disabled' : '')}
        ${btn('reform|' + cid + '|fortify', `工事(${c.fort_level}/${maxFort})`, 'sm', c.fort_level >= maxFort ? 'disabled' : '')}
      </div>` : ''}
    </div>
    <div class="actions foot">
      ${btn('expand', expanded ? '简览' : '详情', 'sm')}
      ${mine ? btn('raise|' + cid, '编练新军', 'sm') : btn('dip|' + h, '电报外交', 'sm')}
      ${myHere.length ? btn('march|' + cid, '调兵出击', 'primary sm') : canAttackFrom.length ? btn('march|' + canAttackFrom[0] + '|' + cid, '进军此城', 'primary sm') : btn('go|3', '军务', 'primary sm')}
    </div>`;
}

// --- 顶部栏与 6 大主视图 ---
function renderHeaderAndNav() {
  const b = Kernel.budget(s, me, game.orders);
  const myUCnt = unitsAt(null, me).length;
  const maxU = Rules.unitCap(s, me);
  $('top').innerHTML = `
    ${btn('menu', `<span class="seal" style="background:${f.color}">${esc(f.short[0])}</span><span><b>${esc(f.name)}</b><small>${esc(f.system)}${f.vassalOf ? ' · 附' + s.factions[f.vassalOf].short : ''}</small></span>`, 'ghost', 'id="brand" aria-label="势力与云存档"')}
    <div id="date">
      <div><b>${esc(DB.shortDate(s.t))}</b><small>第${s.t + 1}季 · v${esc(APP_VERSION)}</small></div>
      ${btn('handbook', '📘手册', 'hb-btn')}
      ${btn('review', s.winner ? '已终局' : '封令结季', 'hot')}
    </div>
    <div class="res">
      <span>城<b>${myCities().length}</b></span>
      <span>${T('交战正面', '部队')}<b>${myUCnt}/${maxU}</b></span>
      <span>${T('银元')}<b>${fmt(f.silver)}</b></span>
      <span>${T('民气')}<b>${f.nationalism}</b></span>
      <span>${T('科研点', '科研')}<b>+${b.rp}</b></span>
      <span>${T('通胀')}<b class="${(f.inflation||0)>=20?'warn':''}">${f.inflation||0}%</b></span>
    </div>`;
  $('nav').innerHTML = TABS.map((t, i) => btn('go|' + i, `${ico(t)}${t}`, page === i ? 'active' : '')).join('');
}

function renderGovPage() {
  const held = myCities();
  const offices = Rules.officesFor(s, me);
  const sysList = K(DB.systems).filter(k => k !== '租界驻军制');
  const b = Kernel.budget(s, me, game.orders);
  const bal = Rules.cliqueBalance(s, me);
  const im = Rules.inflMult(s, me);
  const palColors = ['#2f5f9e','#9f3020','#8c6d38','#447a4d','#5c7696','#7c6178'];

  // 汇总本方可控/相邻可筑路列表
  const railRows = [];
  const seen = new Set();
  for (const a of held) {
    for (const n of Kernel.neighbors(a)) {
      const lv = Rules.railLevel(s, a, n);
      if (lv < 0) continue;
      const k = Rules.railKey(a, n);
      if (seen.has(k)) continue;
      seen.add(k);
      railRows.push({ a, b: n, lv, cost: Rules.railCost(s, me, a, n), err: Rules.canBuildRail(s, me, a, n) });
    }
  }
  railRows.sort((x, y) => (x.err ? 1 : 0) - (y.err ? 1 : 0) || x.lv - y.lv);

  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>政经与铁道实业</h1><p>预收 ${fmt(b.income)} · 支出 ${fmt(b.upkeep)} · 净额 ${b.net>=0?'+':''}${fmt(b.net)} · ${T('军工产能')} ${Rules.industrialPower(s, me)}</p></div>${btn('undo', '撤回', 'sm', undoStack.length ? '' : 'disabled')}</div>
    <div class="tabs">${['内阁派系','政治法案','财政金融','铁道实业'].map((t, i) => btn('sub|' + i, t, sub === i ? 'active' : '')).join('')}</div>
    ${sub === 0 ? `
      <div class="panel">
        <div class="row"><h3>${T('派系平衡')}：${T(bal.label)}</h3>${badge(bal.label, bal.state==='balanced'?'ok':bal.state==='dominant'?'warn':'')}</div>
        <div class="clique-bar">${bal.breakdown.map((x, i) => `<div class="clique-seg" style="width:${Math.round(x.share*100)}%;background:${palColors[i%palColors.length]}" title="${esc(x.clique)} ${Math.round(x.share*100)}%"></div>`).join('')}</div>
        <div class="chips">${bal.breakdown.map(x => `<span class="chip">${esc(x.clique)} ${Math.round(x.share*100)}%</span>`).join('')}</div>
        <div class="chips" style="margin-top:6px">
          <span class="chip">${T('法统')} ${f.legitimacy}</span>
          <span class="chip">${T('民气')} ${f.nationalism}</span>
          <span class="chip">${T('稳定')} ${f.stability}</span>
          <span class="chip">制度：${T(f.system)}</span>
        </div>
      </div>
      <div class="grid2">${offices.map(ok => {
        const pid = f.offices[ok], p = s.people[pid];
        return `<button type="button" class="card-btn" data-a="seat|office|${esc(ok)}">
          ${avatar(p, true)}
          <div class="grow" style="min-width:0">
            <div class="hint">${esc(ok)}</div>
            <div class="row"><b>${p ? esc(p.name) : '空缺'}</b></div>
            ${p ? `<div class="hint">${esc(p.clique)} · 忠${p.loyalty}${p.loyalty<45?' ⚠️':''}</div>` : '<div class="hint">点选委任</div>'}
          </div>
        </button>`;
      }).join('')}</div>
      <div class="panel"><h3>省主席 / 驻埠督办</h3><div class="grid2">${held.map(cid => {
        const pid = f.governors[cid], p = s.people[pid];
        return `<button type="button" class="card-btn" data-a="seat|governor|${cid}">
          ${avatar(p, true)}
          <div class="grow" style="min-width:0">
            <div class="hint">${siteName(cid)} · 自${s.cities[cid].autonomy}%</div>
            <b>${p ? esc(p.name) : '空缺'}</b>
            ${p ? `<div class="hint">忠${p.loyalty}${p.loyalty<45?' ⚠️':''}</div>` : ''}
          </div>
        </button>`;
      }).join('')}</div></div>
    ` : sub === 1 ? `
      <div class="panel"><p class="hint">颁布或更换任一政治法案耗费 <b>${fmt(Math.round(1500 * im))}</b> 银元（随${T('通胀')}浮动）。点击虚线词条可查明具体效用。</p></div>
      <div class="stack">${Object.entries(DB.policies).map(([cat, cfg]) => `
        <div class="panel stack">
          <h3>${esc(cfg.label)}</h3>
          <div class="stack" style="gap:6px">${Object.entries(cfg.options).map(([val, opt]) => {
            const cur = f.policies?.[cat] === val;
            return `<div class="entry" style="padding:5px 0">
              <div class="row"><b>${T(val)}</b>${cur ? badge('现行','ok') : btn(`policy|${cat}|${val}`, `颁布(${fmt(Math.round(1500*im))})`, 'xs primary end')}</div>
              <div class="hint" style="margin-top:2px">${esc(opt.desc)}</div>
            </div>`;
          }).join('')}</div>
        </div>`).join('')}
      </div>
      <div class="panel stack">
        <h3>社会制度改组（现行：${T(f.system)}）</h3>
        <div class="stack" style="gap:6px">${sysList.map(sk => {
          const sd = DB.systems[sk], cur = f.system === sk;
          return `<div class="entry" style="padding:5px 0">
            <div class="row"><b>${T(sk)}</b>${cur ? badge('现行','ok') : btn('sys|' + sk, `改组(${fmt(Math.round(4500*im))})`, 'xs end')}</div>
            <div class="hint">${esc(sd.desc)}</div>
          </div>`;
        }).join('')}</div>
      </div>
    ` : sub === 2 ? `
      <div class="panel stack">
        <h3>本季财政总账（明细）</h3>
        <div class="ledger-row"><span>${T('田赋丁粮')}</span><b class="okc">+${fmt(b.landTax)}</b></div>
        <div class="ledger-row"><span>${T('工商统税')}</span><b class="okc">+${fmt(b.indTax)}</b></div>
        <div class="ledger-row"><span>铁路货运收入</span><b class="okc">+${fmt(b.railIncome)}</b></div>
        <div class="ledger-row"><span>${T('海关关余')}</span><b class="okc">+${fmt(b.customsIncome)}</b></div>
        <div class="ledger-row"><span>中枢保底与协饷净额</span><b>+${fmt(b.baseGrant + b.tribute)}</b></div>
        <div class="line" style="margin:4px 0"></div>
        <div class="ledger-row"><span>常规军饷与行军耗费</span><b class="red">-${fmt(b.armyUpkeep)}</b></div>
        <div class="ledger-row"><span>${T('驻军容量', '拥挤超载费')}</span><b class="${b.overcrowdingFee?'red':''}">-${fmt(b.overcrowdingFee)}</b></div>
        <div class="ledger-row"><span>${T('公债')}利息（4%/季）</span><b class="${b.debtInterest?'red':''}">-${fmt(b.debtInterest)}</b></div>
        <div class="ledger-row"><span>高${T('通胀')}物价损耗</span><b class="${b.inflationCost?'red':''}">-${fmt(b.inflationCost)}</b></div>
        <div class="line" style="margin:4px 0"></div>
        <div class="ledger-row"><b>本季预计净结余</b><b class="${b.net>=0?'okc':'red'}">${b.net>=0?'+':''}${fmt(b.net)} 银元</b></div>
      </div>
      <div class="panel stack">
        <h3>田商税率档位</h3>
        <div class="tabs">${[['low','轻赋(×0.85)'],['normal','常税(标准)'],['high','重征(×1.18)']].map(([k, lb]) => btn('tax|' + k, lb, f.taxRate===k?'active':'')).join('')}</div>
      </div>
      <div class="panel stack">
        <h3>币制与公债调控（余额 ${fmt(f.debt||0)} / 30,000 · ${T('通胀')} ${f.inflation||0}%）</h3>
        <div class="tabs">
          ${btn('cur|silver', `${T('银本位')}`, f.currency==='silver'?'active':'')}
          ${btn('cur|fabi', `${T('法币统制')}`, f.currency==='fabi'?'active':'')}
          ${btn('cur|wartime', `${T('战时金圆券')}`, f.currency==='wartime'?'active':'')}
        </div>
        <div class="actions">
          ${btn('issueBond', '发债 +5,000(胀+6%)', 'sm', (f.debt||0)>=30000?'disabled':'')}
          ${btn('repayBond', '偿债 -5,000(胀-9%)', 'primary sm', (f.debt||0)<5000||f.silver<5000?'disabled':'')}
        </div>
      </div>
    ` : `
      <div class="panel stack">
        <h3>全国铁道建设局</h3>
        <p class="hint">${T('单线铁路')} / ${T('标准干线')} / ${T('复线动脉')} · 2级及以上铁路支持本方部队跨 2–3 城<b>${T('战略铁运')}</b>，并大幅降低军饷倍率与提高货运收入。可在舆图切换【铁路】图层直观查看。</p>
        ${railRows.map(r => `<div class="entry row">
          <div class="grow">
            <b>${siteName(r.a)} ↔ ${siteName(r.b)}</b>
            <div class="hint">${r.lv===0?'土路(0级)':r.lv===1?'单线铁路(1级)':r.lv===2?'标准干线(2级)':'复线动脉(3级)'}${r.err && r.lv<3 ? ` · ${esc(r.err)}` : ''}</div>
          </div>
          ${r.lv < 3 ? btn(`buildRail|${r.a}|${r.b}`, `${r.lv===0?'铺1级':'升'+(r.lv+1)+'级'}(${fmt(r.cost)})`, 'xs primary', r.err ? 'disabled' : '') : badge('满级','ok')}
        </div>`).join('') || '<p class="hint">暂无可施工陆路</p>'}
      </div>
      <div class="stack">${held.map(cid => {
        const c = s.cities[cid], meta = DB.sites[cid];
        const indCost = Math.round((c.industry === 1 ? 3600 : 6200) * (DB.systems[f.system]?.ind_cost || 1) * (f.techs?.includes('T_IND1')?0.88:1) * im);
        const maxFort = f.techs?.includes('T_TRA4') ? 4 : 3;
        return `<div class="panel">
          <div class="row"><h3>${siteName(cid)}</h3>${badge('自'+c.autonomy+'%', c.autonomy>35?'warn':'')}${badge('工'+'I'.repeat(c.industry))}${badge(`防${c.fort_level}/${maxFort}`)}</div>
          <div class="chips">${meta.tags.map(t => `<span class="chip">${T(t)}</span>`).join('')}</div>
          <div class="actions">
            ${btn('reform|' + cid + '|integrate', `${f.techs?.includes('T_POL3')?'整编(1300)':'整编(1800)'}`, 'sm', c.autonomy <= 5 ? 'disabled' : '')}
            ${btn('reform|' + cid + '|industry', `实业(${fmt(indCost)})`, 'sm', c.industry >= 3 ? 'disabled' : '')}
            ${btn('reform|' + cid + '|fortify', `工事(${fmt(Math.round((2200+c.fort_level*800)*im))})`, 'sm', c.fort_level >= maxFort ? 'disabled' : '')}
          </div>
        </div>`;
      }).join('')}</div>
    `}
  </div>`;
}

function renderTechPage() {
  const b = Kernel.budget(s, me);
  const owned = new Set(f.techs || []);
  const cur = DB.techs.find(x => x.id === f.activeTech);
  const branches = ['军制战术','实业兵工','交通工程','政训财经'];
  const boostCost = Math.round(2000 * Rules.inflMult(s, me));
  const pctDone = cur ? Math.min(100, Math.round((f.techProg || 0) / cur.cost * 100)) : 100;

  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>中央研究院 · 科技树</h1><p>已掌握 ${owned.size}/${DB.techs.length} 项 · 每季产出 ${T('科研点', `+${b.rp} RP`)}</p></div></div>
    <div class="panel stack">
      ${cur ? `
        <div class="row"><h3>在研：${esc(cur.name)}</h3>${badge(`${f.techProg||0}/${cur.cost} RP`, 'info')}</div>
        <div class="prog"><i style="width:${pctDone}%"></i></div>
        <div class="row"><span class="hint grow">${esc(cur.desc)}</span>${btn('boostTech', `特批攻关 +22RP(${fmt(boostCost)})`, 'hot sm', f.techBoostTurn===s.t?'disabled':'')}</div>
      ` : '<h3>全部 16 项科技已研发完毕！</h3>'}
      <p class="hint">提示：点击下方任意已解锁科技即可切换在研项目（当前已累计的 RP 进度不会丢失）。</p>
    </div>
    ${branches.map(br => {
      const nodes = DB.techs.filter(x => x.branch === br).sort((a, b) => a.tier - b.tier);
      return `<div class="panel stack">
        <h3>${esc(br)}</h3>
        <div class="tech-grid">${nodes.map(t => {
          const isDone = owned.has(t.id), isAct = f.activeTech === t.id;
          const locked = !isDone && t.req && !owned.has(t.req);
          const reqName = t.req ? DB.techs.find(x => x.id === t.req)?.name : '';
          return `<button type="button" class="tech-node ${isDone?'done':isAct?'active':locked?'locked':''}" data-a="pickTech|${t.id}" ${isDone||locked?'disabled':''}>
            <div class="row"><b>T${t.tier} · ${esc(t.name)}</b><span class="end">${isDone?badge('已完研','ok'):isAct?badge('研发中','warn'):badge(t.cost+' RP')}</span></div>
            <div class="hint" style="margin-top:2px">${esc(t.desc)}${locked?`（前置：${esc(reqName)}）`:''}</div>
          </button>`;
        }).join('')}</div>
      </div>`;
    }).join('')}
  </div>`;
}

function renderMilPage() {
  let us = unitsAt(null, me);
  const maxU = Rules.unitCap(s, me);
  const totalU = us.length;
  if (unitFilter === 'front') us = us.filter(u => Kernel.neighbors(u.location).some(n => !Kernel.isFriendly(s, me, ownerOf(n))));
  else if (unitFilter === 'local') us = us.filter(u => Rules.homeStatus(s, u) === 'local');
  else if (unitFilter === 'away') us = us.filter(u => Rules.homeStatus(s, u) !== 'local');
  if (!us.find(u => u.id === unitPick)) unitPick = us[0]?.id || '';
  const u = s.units[unitPick];
  const tierInfo = u ? (Rules.UNIT_TIERS[u.tier || 2] || Rules.UNIT_TIERS[2]) : null;
  const cmdP = u ? s.people[u.commander] : null;
  const hs = u ? Rules.homeStatus(s, u) : 'guest';
  const nextTier = u && (u.tier || 2) < 4 ? Rules.UNIT_TIERS[(u.tier || 2) + 1] : null;
  const reqXp = u && (u.tier === 2 && f.techs?.includes('T_MIL3') ? 36 : tierInfo?.reqXp);
  const upCost = u ? Math.round((tierInfo?.upCost || 0) * Rules.inflMult(s, me)) : 0;

  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>军委会与整编</h1><p>编制 ${totalU}/${maxU} 部 · 总兵力 ${fmt(sumSoldiers(unitsAt(null, me)))} · ${T('交战正面')} 5v5</p></div>${btn('raise|' + (f.capital || ''), '编练新军', 'primary sm', totalU>=maxU?'disabled':'')}</div>
    <div class="tabs">${[['all','全部('+totalU+')'],['front','前线主力'],['local','本土子弟'],['away','客军/失地']].map(([k, lb]) => btn('uFilt|' + k, lb, unitFilter===k?'active':'')).join('')}</div>
    <div class="panel row">
      <div class="grow hint">已解锁外械制式：${f.gearUnlocked?.length ? f.gearUnlocked.map(g => T(g)).join('、') : '暂无（可赴【电报】建交购械）'}</div>
      ${btn('commission', '军校拔擢军官', 'sm')}
    </div>
    ${!us.length ? '<div class="panel"><p class="hint">当前筛选暂无部队。</p></div>' : `
      <select id="pickUnit">${us.map(x => {
        const ti = Rules.UNIT_TIERS[x.tier||2];
        const htag = Rules.homeStatus(s,x)==='local'?'·本':Rules.homeStatus(s,x)==='lost'?'·失':'';
        return optHtml(x.id, `${siteName(x.location)} · ${x.name}[${ti.name}${htag}] (${fmt(x.soldiers)}人·熟${x.xp})`, x.id === unitPick);
      }).join('')}</select>
      ${u ? `<div class="panel stack">
        <div class="row">
          ${avatar(cmdP)}
          <div class="grow">
            <div class="row"><h2>${esc(u.name)}</h2>${badge(T(tierInfo.name), 'info')}${orderUsed(u.id) ? badge('已领命', 'warn') : ''}</div>
            <div class="hint" style="margin-top:3px">
              ${T('部队属地', '属地')}：<b>${siteName(u.homeCity)}</b> ${hs==='local'?badge(T('本土子弟'),'ok'):hs==='lost'?badge(T('誓复故土'),'warn'):badge(T('客军远征'))}
              ${u.location!==u.homeCity && ownerOf(u.location)===me ? btn('relocate|' + u.id, '整编落籍(600)', 'xs') : ''}
            </div>
          </div>
        </div>
        ${stats([['实员', fmt(u.soldiers)], ['满编', fmt(u.capacity)], ['熟练', u.xp], ['驻地', siteName(u.location)]])}
        <div class="actions">
          ${btn('refill|' + u.id, '补编/缩编', 'sm')}
          ${btn('train|' + u.id, '就地整训', 'sm', orderUsed(u.id) ? 'disabled' : '')}
          ${nextTier ? btn('upgrade|' + u.id, `晋升${nextTier.name}(熟≥${reqXp}·${fmt(upCost)})`, 'hot sm') : badge('已满阶教导师','ok')}
        </div>
        <div class="actions" style="margin-top:2px">
          ${btn('march|' + u.location + '||' + u.id, '调兵出击 / 战略铁运', 'primary sm')}
        </div>
        <div class="grid2">
          <button type="button" class="card-btn col" data-a="seat|commander|${u.id}"><div class="hint">师旅长</div><b>${esc(cmdP?.name || '空缺')}</b>${cmdP?`<div class="hint">将略${cmdP.slots?.将略||0}</div>`:''}</button>
          <button type="button" class="card-btn col" data-a="seat|deputy|${u.id}"><div class="hint">副官</div><b>${esc(s.people[u.deputy]?.name || '空缺')}</b></button>
          <button type="button" class="card-btn col" data-a="doctrine|${u.id}" style="grid-column:1/-1"><div class="hint">全军制式栏位（德/美/苏/日/英/法械）</div><b>${u.doctrineGear ? T(u.doctrineGear) : '国产常规步枪编制'}</b></button>
          ${Array.from({ length: tierInfo.slots }, (_, i) => `
            <button type="button" class="card-btn col" data-a="gear|${u.id}|${i}">
              <div class="hint">战术加装槽 ${i + 1}/${tierInfo.slots}</div>
              <b>${u.attachments?.[i] ? T(u.attachments[i]) : '点击加装'}</b>
            </button>`).join('')}
        </div>
      </div>` : ''}
    `}
  </div>`;
}

function renderHrPage() {
  const allMine = V(s.people).filter(p => p.alive && p.faction_id === me);
  const milList = allMine.filter(p => p.kind === '武').sort((a, b) => (b.slots?.将略||0) - (a.slots?.将略||0) || a.loyalty - b.loyalty);
  const civList = allMine.filter(p => p.kind === '文').sort((a, b) => a.loyalty - b.loyalty);
  const pool = Rules.eligiblePool(s);
  const list = sub === 0 ? milList : sub === 1 ? civList : pool;

  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>人事与派系名册</h1><p>本方在籍 ${allMine.length} 人（武${milList.length}/文${civList.length}）· 在野 ${pool.length} 人 · 延揽 ${game.orders.filter(o=>o.kind==='hire').length}/${Kernel.hireLimit(s, me)}</p></div>${btn('commission', '军校拔擢', 'primary sm')}</div>
    <div class="tabs">${[`武将(${milList.length})`,`文官(${civList.length})`,`在野(${pool.length})`].map((t, i) => btn('sub|' + i, t, sub === i ? 'active' : '')).join('')}</div>
    <div class="stack">${list.slice(0, 60).map(p => {
      const low = sub < 2 && p.loyalty < 45;
      return `<div class="panel row" style="align-items:flex-start;gap:9px">
        ${avatar(p)}
        <div class="grow" style="min-width:0">
          <div class="row wrap">
            <b>${esc(p.name)}</b>${badge(esc(p.clique))}${badge(T(p.ethos), p.ethos==='妥协摇摆'?'warn':p.ethos==='民族气节'?'ok':'')}
            ${sub < 2 ? badge(`${T('拥戴度','拥戴')}${p.loyalty}`, low?'warn':'') : ''}
          </div>
          <div class="chips">${Object.entries(p.slots).map(([k, v]) => `<span class="chip">${T(k)}${v}</span>`).join('')}</div>
          <div class="row">
            <span class="hint grow">${sub < 2 ? esc(Rules.post(s, me, p.id) || '待任幕僚') : `籍贯：${siteName(p.origin)}`}</span>
            ${sub < 2 ? (p.loyalty < 95 ? btn('pacify|' + p.id, '拨饷安抚', low ? 'hot xs' : 'xs') : '') : (game.orders.some(o => o.kind==='hire' && o.pid===p.id) ? badge('已发聘电','ok') : btn('hire|' + p.id, '延揽', 'primary xs'))}
          </div>
        </div>
      </div>`;
    }).join('') || '<p class="hint">当前名册暂无人员</p>'}</div>
  </div>`;
}

function renderDipPage() {
  const foreigns = V(s.factions).filter(x => x.isForeign);
  const chinese = V(s.factions).filter(x => !x.isForeign && x.id !== me && !x.eliminated);
  const trio = Council.plans(s);
  const advice = Council.meet(s, questionText);

  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>电报外交与中枢军议</h1><p>含美利坚/失地${T('纯外交席')}、${T('抗日统战')}、参谋三策与跨端云存档</p></div></div>
    <div class="tabs">${['外交电报','参谋军议与云存档'].map((t, i) => btn('sub|' + i, t, sub === i ? 'active' : '')).join('')}</div>
    ${sub === 0 ? `
      <div class="panel"><h3>近期通电往来</h3>${(s.telegrams || []).slice(0, 4).map(m => `<div class="entry"><b>${esc(facName(m.from))} → ${esc(facName(m.to))}（${esc(m.action)}）</b><div class="hint">${esc(m.text)}${m.reply ? ` / 复电：${esc(m.reply)}` : ''}</div></div>`).join('') || '<p class="hint">暂无往来电报</p>'}</div>
      <h3>域外列强（外交 / 外械 / 贷款）</h3>
      <div class="grid2">${foreigns.map(g => {
        const n = K(s.cities).filter(c => ownerOf(c) === g.id).length;
        const pure = g.offmapOnly || g.footholdLost;
        return `<div class="panel">
          <div class="row"><i class="dot" style="background:${g.color}"></i><b>${esc(g.short)}</b>${badge(pure ? T('纯外交席') : `驻${n}埠`, pure ? 'ok' : '')}</div>
          <div class="hint">友好 ${s.relations[me]?.[g.id] || 0} · 制式：${DB.factionsMeta[g.id].gear ? T(DB.factionsMeta[g.id].gear) : '无'}</div>
          <div class="actions">${btn('dip|' + g.id, '拍发电报', 'primary sm')}</div>
        </div>`;
      }).join('')}</div>
      <h3>国内各系势力</h3>
      <div class="grid2">${chinese.map(g => {
        const n = K(s.cities).filter(c => ownerOf(c) === g.id).length;
        const uf = s.unitedFront?.includes(g.id) && s.unitedFront?.includes(me);
        return `<div class="panel">
          <div class="row"><i class="dot" style="background:${g.color}"></i><b>${esc(g.name)}</b>${uf ? badge(T('抗日统战','统战'), 'ok') : (g.vassalOf === me ? badge('附庸', 'ok') : '')}</div>
          <div class="hint">${n}城 · 友好 ${s.relations[me]?.[g.id] || 0} · ${esc(g.system)}</div>
          <div class="actions">${btn('dip|' + g.id, '密电 / 外交', 'sm')}</div>
        </div>`;
      }).join('')}</div>
      ${f.vassalOf ? `<div class="panel">${btn('declareIndep', `通电脱离【${facName(f.vassalOf)}】独立！`, 'hot')}</div>` : ''}
    ` : `
      <div class="panel stack">
        <h3>本季三策（最优解一键采纳）</h3>
        ${trio.map((p, i) => `<div class="entry">
          <div class="row"><b>${esc(p.title)}</b>${btn('adopt|' + i, '一键采纳', 'primary xs end', p.ops.length + p.orders.length ? '' : 'disabled')}</div>
          <div class="hint" style="margin-top:3px">${esc(p.text)}</div>
        </div>`).join('')}
      </div>
      <div class="panel stack">
        <h3>特别军议问询</h3>
        <textarea id="qInput" rows="2" placeholder="例如：当前兵力能否攻克相邻枢纽？通胀与派系有何风险？">${esc(questionText)}</textarea>
        <div class="actions">
          ${btn('askLocal', '参谋本地答议', 'primary sm')}
          ${btn('connectGw', gatewayUrl ? '已连外接网关' : '外接 Subagent 网关', 'sm')}
        </div>
        ${advice.map(a => `<div class="entry row" style="align-items:flex-start">${avatar(a.pid ? s.people[a.pid] : null, true)}<div class="grow"><b>${badge(a.role)} ${esc(a.name)}</b><p class="hint" style="margin-top:2px">${esc(a.text)}</p></div></div>`).join('')}
      </div>
      <div class="panel stack">
        <h3>云存档与独立 Subagent</h3>
        <div class="actions">${btn('exportPack', '导出 Subagent 任务包', 'sm')}${btn('importOverrides', '导入各势力决策结季', 'primary sm')}</div>
        <div class="actions">${btn('exportSave', '导出 JSON 存档', 'sm')}${btn('importSave', '导入 JSON 存档', 'sm')}</div>
        <div class="actions">${btn('copySave', '复制存档码', 'sm')}${btn('pasteSave', '粘贴恢复存档', 'sm')}</div>
      </div>
      <div class="panel"><h3>《世界书》时局记忆</h3>${(s.worldBook || []).slice(0, 8).map(l => `<div class="entry hint">${esc(l)}</div>`).join('')}</div>
    `}
  </div>`;
}

function renderAll() {
  renderHeaderAndNav();
  $('field').hidden = page !== 0;
  $('page').hidden = page === 0;
  if (page === 0) { paintMap(); renderCityDrawer(); }
  else {
    $('page').innerHTML = [null, renderGovPage, renderTechPage, renderMilPage, renderHrPage, renderDipPage][page]();
    const pu = $('pickUnit');
    if (pu) pu.onchange = () => { unitPick = pu.value; renderAll(); };
  }
}

// --- 弹窗与手册 ---
function openHandbookModal(chIdx = hbChapter) {
  hbChapter = chIdx;
  const ch = Glossary.HANDBOOK[chIdx] || Glossary.HANDBOOK[0];
  modal('民国沙盘 · 游览与规则手册', `
    <div class="tabs">${Glossary.HANDBOOK.map((x, i) => btn('hb|' + i, (['入门流程','政治派系','财政铁道','军制属地','科技外交'][i] || ('第'+(i+1)+'章')), i === chIdx ? 'active' : '')).join('')}</div>
    <div class="panel hb-sec"><h3>${esc(ch.title)}</h3>${ch.body}</div>
    <div class="panel"><div class="hint">常用词速查（点击弹窗详解）：</div><div class="chips">${['策略面','行动面','交战正面','部队属地','本土子弟','战略铁运','通胀','科研点','重机枪连','骑兵侦察营','拥戴度','纯外交席'].map(k => `<span class="chip">${T(k)}</span>`).join('')}</div></div>
    <div class="actions">${btn('close', '返归沙盘', 'primary')}</div>`);
}

function openEventModal() {
  const evt = Stories.getTurnEvent(s);
  modal(`${evt.layer} · ${evt.title}`, `
    <div class="shenbao">
      <div class="shenbao-mast"><b>申 報 号 外</b><small>${esc(DB.formatDate(s.t))} · ${esc(evt.layer)}</small></div>
      <p style="font-size:13px;line-height:1.6">${esc(evt.desc)}</p>
    </div>
    <div class="stack">${evt.opts.map((o, i) => `
      <button type="button" class="card-btn col" data-a="pickEvt|${i}">
        <b>${esc(o.label)}</b>
        <div class="hint" style="color:#8d2c1d;margin-top:3px">${esc(o.note)}</div>
      </button>`).join('')}
    </div>
    ${game.eventDone ? `<div class="line"></div>${badge('本季事件已裁定', 'ok')}` : ''}`);
}

function openReportModal() {
  const hls = game.highlights || [];
  const cc = Object.entries(game.changedCities || {});
  modal('《申报》时局季报', `
    <div class="shenbao">
      <div class="shenbao-mast"><b>申 報</b><small>${esc(DB.formatDate(s.t))} · 最新时局总览</small></div>
      ${cc.length ? `<div class="chips" style="margin-bottom:6px">${cc.map(([cid, info]) => `<span class="chip"><b>${siteName(cid)}</b>：${esc(s.factions[info.from]?.short||'?')}→${esc(s.factions[info.to]?.short||'?')}（${esc(info.reason)}）</span>`).join('')}</div>` : ''}
      ${hls.length ? hls.map((h, i) => `<div class="hl-item" style="animation-delay:${i * 70}ms">${esc(h)}</div>`).join('') : '<p class="hint">各防区暂告平静，新令待发。</p>'}
    </div>
    <h3>详细公报</h3>
    ${(game.report || []).map(r => `<div class="entry">${esc(r)}</div>`).join('') || '<p class="hint">尚未结季，拟好电令并点击右上角【封令结季】即可统一结算。</p>'}
    <div class="actions">${btn('closeToMap', '返回舆图', 'primary')}</div>`);
}

function openReviewModal() {
  const b = Kernel.budget(s, me, game.orders);
  modal(`${DB.shortDate(s.t)} · 封令前复核`, `
    ${stats([['库藏银元', fmt(f.silver)], ['预计收入', fmt(b.income)], ['预计支出', fmt(b.upkeep)], ['季余', fmt(f.silver + b.net)]])}
    <h3 style="margin-top:9px">已拟电令 · ${actionCount()}</h3>
    ${game.edits.map(t => `<div class="entry">${esc(t)}</div>`).join('')}
    ${game.orders.map((o, i) => `<div class="row entry"><span class="grow">${esc(describeOrder(o))}</span>${btn('delOrd|' + i, '撤销', 'xs')}</div>`).join('')}
    ${!actionCount() ? '<p class="hint">本季尚未下令。结季后各部留驻戒备，科研与财政自动推进。</p>' : ''}
    <div class="actions">
      ${btn('clearOrd', '清空草案', 'sm', actionCount() ? '' : 'disabled')}
      ${btn('go|5', '参谋三策', 'sm')}
    </div>
    <div class="line"></div>
    <div class="actions">
      ${btn('commit', '拍发封令 · 立即结季', 'hot')}
      ${gatewayUrl ? btn('commitGw', '并发外接 Subagent 结季', 'primary') : ''}
    </div>`);
}

function describeOrder(o) {
  if (o.kind === 'hire') return `延揽 · ${s.people[o.pid]?.name || o.pid}`;
  if (o.kind === 'train') return `整训 · ${(o.units || []).map(u => s.units[u]?.name || u).join('、')}`;
  if (o.kind === 'diplomacy') return `电报 · ${o.action} → ${facName(o.to)}`;
  const reach = Kernel.reachableTargets(s, me, o.from).find(x => x.to === o.to);
  const tag = reach?.mode === 'rail_express' ? '(战略铁运)' : reach?.mode === 'rail' ? `(铁${reach.minRail}级)` : reach?.mode === 'sea' ? '(海航)' : '(陆路)';
  return `出兵${tag} · ${siteName(o.from)}→${siteName(o.to)}（${(o.units || []).length}部）`;
}

function openMenuModal() {
  modal(`民国沙盘 v${APP_VERSION} · 中枢菜单`, `
    <h3>${esc(f.name)} · ${esc(DB.formatDate(s.t))}</h3>
    <p class="hint">无剧本限制：可随时切换 1925春（民国十四年）至 1945秋（民国三十四年）共 83 季任意开局。</p>
    <p class="hint" style="margin-top:4px">版本规范：当前 v${esc(APP_VERSION)}；正式上线 v1.0；完局反馈+Grill升级次版本（1.1）；大改升主版本（2.0）；局中阻断热修升小版本（1.0.1），存档自动向后兼容。</p>
    <div class="actions">${btn('handbook', '📘 游戏手册', 'primary')}${btn('newPick|' + s.t + '|' + me, '重选年份与势力')}</div>
    <div class="actions">${btn('report', '《申报》季报')}${btn('rollback', '回到上季封令前', '', game.previous ? '' : 'disabled')}</div>
    <div class="actions">${btn('exportSave', '导出云存档')}${btn('importSave', '导入云存档')}</div>
    <div class="actions">${btn('copySave', '复制存档码', 'sm')}${btn('pasteSave', '粘贴恢复', 'sm')}</div>`);
}

function openNewGameModal(t = 0, pickFac = 'S_KMT') {
  const preview = DB.buildStart(t, pickFac);
  const avail = V(preview.factions).filter(x => !x.eliminated && !x.isForeign);
  if (!avail.some(x => x.id === pickFac)) pickFac = avail[0]?.id || 'S_KMT';
  modal('任意时点开局（1925–1945）', `
    <div class="stack">
      <label><b>开局时点：</b><span id="tLabel">${esc(DB.formatDate(t))}</span>
        <input id="tSlider" type="range" min="0" max="${DB.MAX_T}" value="${t}" style="width:100%">
      </label>
      <div class="wrap">${[[0,'1925春'],[6,'1926夏'],[14,'1928夏'],[26,'1931秋'],[43,'1935冬'],[50,'1937秋'],[60,'1940春'],[68,'1942春'],[82,'1945秋']].map(([vt, lb]) => btn('newPick|' + vt + '|' + pickFac, lb, vt === t ? 'primary sm' : 'sm')).join('')}</div>
      <label><b>执掌势力：</b>
        <select id="fPick" style="width:100%;margin-top:4px">${avail.map(x => optHtml(x.id, `${x.name}（${K(preview.cities).filter(c => preview.cities[c].owner === x.id).length}城 · ${x.system}）`, x.id === pickFac)).join('')}</select>
      </label>
      <p class="hint">注：本时点美利坚为无地纯外交席；${(() => { const lost = K(preview.factions).filter(fid => preview.factions[fid].footholdLost && !preview.factions[fid].offmapOnly).map(fid => preview.factions[fid].short); return lost.length ? lost.join('、') + '处于失地纯外交态' : '其余列强均有驻点'; })()}。</p>
      <div class="actions">${btn('newConfirm', '即刻开局', 'hot')}</div>
    </div>`);
  $('tSlider').oninput = () => { $('tLabel').textContent = DB.formatDate(+$('tSlider').value); };
  $('tSlider').onchange = () => openNewGameModal(+$('tSlider').value, $('fPick').value);
}

function openMarchModal(from, to = '', onlyUnit = '') {
  const myHere = unitsAt(from, me);
  const targets = Kernel.reachableTargets(s, me, from);
  modal(`${siteName(from)} · 调兵出击`, `
    <div class="stack">
      <label>目标重镇（含连续 2级+ 铁路战略直达）：<select id="mDest" style="width:100%;margin-top:4px">${targets.map(tr => {
        const lbl = tr.mode === 'rail_express' ? `战略铁运${tr.hops}程` : tr.mode === 'rail' ? `铁${tr.minRail}级` : tr.mode === 'sea' ? '航线' : '土路';
        return optHtml(tr.to, `${siteName(tr.to)}（${facName(ownerOf(tr.to))} · ${lbl}）`, tr.to === to);
      }).join('')}</select></label>
      <div class="hint">提示：单场会战双方${T('交战正面')}最多各投入 <b>5 部主力</b>，多余兵力自动列为${T('预备梯队')}。</div>
      <div>${myHere.map(u => {
        const dis = orderUsed(u.id) || u.muster_turn === s.t || s.sieges?.[from];
        const chk = !dis && (onlyUnit ? u.id === onlyUnit : myHere.length === 1 || u.id !== myHere[myHere.length - 1]);
        return `<label class="check"><input type="checkbox" name="mUnit" value="${u.id}" ${dis ? 'disabled' : (chk ? 'checked' : '')}><span class="grow">${esc(u.name)}（${fmt(u.soldiers)}人）</span>${badge(Rules.UNIT_TIERS[u.tier||2].name)}</label>`;
      }).join('')}</div>
      <div id="mEst" class="panel hint"></div>
      <div class="actions">${btn('marchOK|' + from, '列入电令', 'primary')}</div>
    </div>`);
  const refresh = () => {
    const dest = $('mDest').value;
    const ids = q('[name="mUnit"]:checked').map(el => el.value);
    const o = { kind: 'march', from, to: dest, units: ids };
    const err = Kernel.validate(s, me, o, game.orders);
    const b = Kernel.budget(s, me, [...game.orders, o]);
    const enemy = !Kernel.isFriendly(s, me, ownerOf(dest));
    const winP = enemy && ids.length ? Kernel.odds(s, from, dest, me, ids) : null;
    $('mEst').innerHTML = `${err ? `<span class="red">${esc(err)}</span>` : `预计季余银元 <b>${fmt(f.silver + b.net)}</b>${winP !== null ? ` · 5v5 野战估胜 <b>${pct(winP)}</b>` : ' · 友军调防'}`}`;
  };
  $('mDest').onchange = refresh;
  q('[name="mUnit"]').forEach(el => el.onchange = refresh);
  refresh();
}

function openDipModal(to) {
  const tgt = s.factions[to];
  if (!tgt) return;
  const acts = tgt.isForeign ? ['通电交好','采购外械','商请贷款','缔结停战'] : ['通电交好','商请贷款','缔结停战','邀入统战','奉正朔附庸','密电策反'];
  const enemyPeople = !tgt.isForeign ? V(s.people).filter(p => p.alive && p.faction_id === to).sort((a, b) => a.loyalty - b.loyalty) : [];
  modal(`电报致 ${tgt.name}`, `
    <div class="stack">
      <div class="hint">当前友好度：${s.relations[me]?.[to] || 0}${tgt.isForeign ? ` · 可售军械：${DB.factionsMeta[to].gear ? T(DB.factionsMeta[to].gear) : '无'}` : ''}</div>
      <select id="dAct">${acts.map(a => optHtml(a, a)).join('')}</select>
      ${enemyPeople.length ? `<label id="subvertBox" hidden>策反目标：<select id="dPid" style="width:100%">${enemyPeople.slice(0, 40).map(p => optHtml(p.id, `${p.name}（${p.clique}·${p.ethos}·拥戴${p.loyalty}）`)).join('')}</select></label>` : ''}
      <textarea id="dText" rows="3" maxlength="200" placeholder="电文附言（明码通电或密电照会内容）"></textarea>
      <div class="actions">${btn('dipOK|' + to, '拍入本季电令', 'primary')}</div>
    </div>`);
  $('dAct').onchange = () => { if ($('subvertBox')) $('subvertBox').hidden = $('dAct').value !== '密电策反'; };
}

function doCommit(overrides = {}, extraNote = '') {
  const prev = copy(game); delete prev.previous;
  const res = Kernel.resolve(s, game.orders, overrides);
  const nextReport = extraNote ? [extraNote, ...res.report] : res.report;
  setGame({
    schema: 'wos-roc-save-v2', appVersion: APP_VERSION, s: res.state, orders: [], edits: [],
    report: nextReport, highlights: res.highlights, changedCities: res.changedCities || {},
    eventDone: false, startT: game.startT, previous: prev,
  });
  undoStack = [];
  closeModal();
  renderAll();
  openReportModal();
}

function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// 统一点击事件委托（先拦截专业词条 .term，防关闭外层弹窗）
document.addEventListener('click', e => {
  const termEl = e.target.closest('[data-term]');
  if (termEl) {
    e.stopPropagation();
    return showTip(termEl.dataset.term);
  }
  const el = e.target.closest('[data-a]');
  if (!el) {
    if (!$('tip-pop').hidden && !e.target.closest('#tip-pop')) hideTip();
    return;
  }
  const [act, a1, a2, a3] = el.dataset.a.split('|');

  if (act === 'closeTip') return hideTip();
  if (act === 'close') return closeModal();
  if (act === 'closeToMap') { closeModal(); page = 0; renderAll(); centerMap(false); return; }
  if (act === 'handbook') return openHandbookModal(hbChapter);
  if (act === 'hb') return openHandbookModal(+a1);
  if (act === 'go') { page = +a1; sub = 0; renderAll(); if (page === 0) centerMap(false); return; }
  if (act === 'sub') { sub = +a1; return renderAll(); }
  if (act === 'uFilt') { unitFilter = a1; return renderAll(); }
  if (act === 'fold') { folded = !folded; paintMap(); return renderCityDrawer(); }
  if (act === 'expand') { expanded = !expanded; return renderCityDrawer(); }
  if (act === 'deselect') { selected = null; paintMap(); return renderCityDrawer(); }
  if (act === 'clearFilter') { filterFaction = null; return paintMap(); }
  if (act === 'toggleFilter') { filterFaction = filterFaction === a1 ? null : a1; closeModal(); page = 0; renderAll(); return toast(filterFaction ? `已高亮 ${s.factions[a1]?.short}` : '已取消势力高亮'); }
  if (act === 'layer') { layer = (layer + 1) % 4; return paintMap(); }
  if (act === 'zin') return zoomAt(1.25, mapEl.clientWidth / 2, mapEl.clientHeight / 2);
  if (act === 'zout') return zoomAt(0.8, mapEl.clientWidth / 2, mapEl.clientHeight / 2);
  if (act === 'zcenter') return centerMap(false);
  if (act === 'zall') return centerMap(true);
  if (act === 'focus') { selected = a1; page = 0; folded = false; expanded = false; renderAll(); return centerMap(false); }
  if (act === 'search') {
    modal('检索五十重镇与外埠', `<input class="search" id="sBox" placeholder="输入城名、省份或势力"><div id="sRes"></div>`);
    const draw = () => {
      const kw = $('sBox').value.trim();
      $('sRes').innerHTML = V(DB.sites).filter(m => (m.name + m.prov + facName(ownerOf(m.id))).includes(kw))
        .map(m => btn('focus|' + m.id, `<b>${m.name}</b><span class="grow hint">${m.prov} · ${facName(ownerOf(m.id))}</span>${fmt(sumSoldiers(unitsAt(m.id)))}`, 'unitrow')).join('');
    };
    $('sBox').oninput = draw; draw(); return;
  }
  if (act === 'menu') return openMenuModal();
  if (act === 'review') return openReviewModal();
  if (act === 'report') return openReportModal();
  if (act === 'openEvent') return openEventModal();
  if (act === 'newPick') return openNewGameModal(+a1, a2);
  if (act === 'newConfirm') {
    setGame(newSave(+$('tSlider').value, $('fPick').value));
    selected = f.capital || 'C43'; filterFaction = null; page = 0; closeModal(); renderAll(); z = 0.95; centerMap(false);
    return toast(`已开启 ${DB.formatDate(s.t)} · ${f.name}`);
  }
  if (act === 'rollback' && game.previous) { setGame(game.previous); closeModal(); renderAll(); centerMap(false); return toast('已回退至上季封令前'); }
  if (act === 'undo' && undoStack.length) { setGame(undoStack.pop()); renderAll(); return toast('已撤回上一步'); }
  if (act === 'clearOrd') { checkpoint(); game.orders = []; saveLocal(); return openReviewModal(); }
  if (act === 'delOrd') { checkpoint(); game.orders.splice(+a1, 1); saveLocal(); renderAll(); return openReviewModal(); }
  if (act === 'faction') {
    const h = s.factions[a1]; if (!h) return;
    const held = K(s.cities).filter(c => ownerOf(c) === a1);
    modal(h.name, `${stats([['城池', held.length], ['兵力', fmt(sumSoldiers(unitsAt(null, a1)))], ['民气', h.nationalism], ['友好', a1 === me ? '本方' : (s.relations[me]?.[a1] || 0)]])}
      <div class="hint" style="margin:8px 0">制度：${h.system}${h.footholdLost ? ' · 失尽据点（纯外交席）' : ''}</div>
      <div class="wrap">${held.map(c => btn('focus|' + c, siteName(c), 'sm')).join('')}</div>
      <div class="actions">
        ${btn('toggleFilter|' + a1, filterFaction === a1 ? '取消版图高亮' : '高亮该势力版图', 'sm')}
        ${a1 !== me ? btn('dip|' + a1, '电报外交', 'primary sm') : btn('go|1', '政经中枢', 'primary sm')}
      </div>`);
    return;
  }
  if (act === 'pickEvt') {
    if (game.eventDone) return toast('本季事件已批复');
    checkpoint();
    const evt = Stories.getTurnEvent(s);
    const res = Stories.chooseEvent(s, evt, +a1);
    game.eventDone = true;
    game.edits.push(`事件批复《${evt.title}》→ ${res}`);
    saveLocal(); closeModal(); renderAll(); return toast(res);
  }
  if (act === 'reform') {
    checkpoint();
    const err = Rules.reformCity(s, me, a1, a2);
    if (err) { undoStack.pop(); return toast(err); }
    const label = { integrate:'削藩整编', industry:'兴办实业', fortify:'修筑工事' }[a2];
    game.edits.push(`${siteName(a1)}${label}`);
    saveLocal(); renderAll(); return toast(`${siteName(a1)}${label}完成`);
  }
  if (act === 'buildRail') {
    checkpoint();
    const err = Rules.buildRail(s, me, a1, a2);
    if (err) { undoStack.pop(); return toast(err); }
    const lv = Rules.railLevel(s, a1, a2);
    game.edits.push(`筑路 ${siteName(a1)}—${siteName(a2)} 至 ${lv}级铁路`);
    saveLocal(); renderAll(); return toast(`${siteName(a1)}—${siteName(a2)} 已通 ${lv}级铁路！`);
  }
  if (act === 'policy') {
    checkpoint();
    const err = Rules.setPolicy(s, me, a1, a2);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`颁布法案【${a2}】`);
    saveLocal(); renderAll(); return toast(`已颁布【${a2}】`);
  }
  if (act === 'tax') {
    checkpoint(); Rules.setTaxRate(s, me, a1); saveLocal(); renderAll(); return toast('税率已调整');
  }
  if (act === 'cur') {
    checkpoint();
    const err = Rules.setCurrency(s, me, a1);
    if (err) { undoStack.pop(); return toast(err); }
    const nm = { silver:'银本位', fabi:'法币统制', wartime:'战时金圆券' }[a1];
    game.edits.push(`币制改行【${nm}】`);
    saveLocal(); renderAll(); return toast(`已改行【${nm}】`);
  }
  if (act === 'issueBond') {
    checkpoint();
    const err = Rules.issueBond(s, me);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push('发行内债 +5,000银元');
    saveLocal(); renderAll(); return toast('已发行公债 +5,000 银元（通胀 +6%）');
  }
  if (act === 'repayBond') {
    checkpoint();
    const err = Rules.repayBond(s, me);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push('偿债平准 -5,000银元');
    saveLocal(); renderAll(); return toast('已偿还公债，通胀 -9%、稳定 +3');
  }
  if (act === 'pickTech') {
    const err = Rules.selectTech(s, me, a1);
    if (err) return toast(err);
    saveLocal(); renderAll(); return toast('已切换在研科技（原进度保留）');
  }
  if (act === 'boostTech') {
    checkpoint();
    const res = Rules.boostTech(s, me);
    if (res.err) { undoStack.pop(); return toast(res.err); }
    game.edits.push(res.completed ? `科研突破【${res.completed}】` : '科研特批攻关 +22RP');
    saveLocal(); renderAll(); return toast(res.completed ? `突破完成！【${res.completed}】` : '已拨款攻关 +22 RP');
  }
  if (act === 'pacify') {
    checkpoint();
    const err = Rules.pacifyPerson(s, me, a1);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`拨饷安抚 ${s.people[a1].name}`);
    saveLocal(); renderAll(); return toast(`已安抚 ${s.people[a1].name}，拥戴升至 ${s.people[a1].loyalty}`);
  }
  if (act === 'sys') {
    checkpoint();
    const err = Rules.changeSystem(s, me, a1);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`改组政治制度为【${a1}】`);
    saveLocal(); renderAll(); return toast(`已改组为【${a1}】`);
  }
  if (act === 'commission') {
    checkpoint();
    const res = Rules.commissionOfficer(s, me, selected || f.capital);
    if (res.err) { undoStack.pop(); return toast(res.err); }
    game.edits.push(`军校拔擢 ${res.person.name}`);
    saveLocal(); renderAll(); return toast(`新锐校官【${res.person.name}】（将略${res.person.slots.将略}）入列！`);
  }
  if (act === 'seat') {
    const cands = Rules.freePeople(s, me);
    modal(`委任 · ${a2}`, `<div class="stack">${cands.slice(0, 50).map(p => btn(`setPost|${a1}|${a2}|${p.id}`, `${avatar(p, true)}<div class="grow"><b>${esc(p.name)}</b><div class="hint">${esc(p.clique)} · 忠${p.loyalty} · ${Object.entries(p.slots).slice(0,2).map(([k,v])=>k+v).join(' ')}</div></div>${badge(p.kind)}`, 'unitrow')).join('') || '<p class="hint">暂无待任人员，可点【军校拔擢】或赴【人事 → 在野】延揽</p>'}${btn(`setPost|${a1}|${a2}|`, '留空 / 免职', 'sm')}</div>`);
    return;
  }
  if (act === 'setPost') {
    checkpoint();
    const err = Rules.setPost(s, me, a1, a2, a3 || null);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`任免 ${a2} → ${a3 ? s.people[a3].name : '空缺'}`);
    saveLocal(); closeModal(); renderAll(); return toast('委任已生效');
  }
  if (act === 'upgrade') {
    checkpoint();
    const err = Rules.upgradeUnit(s, me, a1);
    if (err) { undoStack.pop(); return toast(err); }
    const u = s.units[a1];
    game.edits.push(`${u.name}晋升【${Rules.UNIT_TIERS[u.tier].name}】`);
    saveLocal(); renderAll(); return toast(`${u.name} 已晋升为【${Rules.UNIT_TIERS[u.tier].name}】！`);
  }
  if (act === 'relocate') {
    checkpoint();
    const err = Rules.relocateHome(s, me, a1);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`${s.units[a1].name}落籍${siteName(s.units[a1].homeCity)}`);
    saveLocal(); renderAll(); return toast(`已落籍【${siteName(s.units[a1].homeCity)}】，享受本土子弟加成`);
  }
  if (act === 'doctrine') {
    const u = s.units[a1];
    modal(`全军制式换装 · ${u.name}`, `<div class="stack">${Rules.DOCTRINE_GEARS.map(g => {
      const cap = Rules.gearCap(s, me, g);
      const used = V(s.units).filter(x => x.faction_id === me && x.doctrineGear === g).length;
      return btn(`setDoc|${a1}|${g}`, `<b>${esc(g)}</b><span class="grow hint">配额 ${used}/${cap} · ${fmt(Rules.gearCost(g, s, me))}银元</span>`, 'unitrow');
    }).join('')}${btn(`setDoc|${a1}|`, '切回国产常规编制', 'sm')}</div>`);
    return;
  }
  if (act === 'setDoc') {
    checkpoint();
    const err = Rules.setDoctrineGear(s, me, a1, a2 || null);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`${s.units[a1].name}制式→${a2 || '国产'}`);
    saveLocal(); closeModal(); renderAll(); return toast(a2 ? `已换装【${a2}】制式` : '已切回国产常规编制');
  }
  if (act === 'gear') {
    const u = s.units[a1];
    modal(`战术加装槽 ${+a2 + 1} · ${u.name}`, `<div class="stack">${Rules.GEAR_ITEMS.map(g => {
      const cap = Rules.gearCap(s, me, g);
      const used = V(s.units).filter(x => x.faction_id === me && x.attachments?.includes(g)).length;
      return btn(`setGear|${a1}|${a2}|${g}`, `<div class="grow"><b>${esc(g)}</b><div class="hint">${esc(Rules.TACTICAL_GEARS[g].desc)}</div></div><span class="hint">${used}/${cap} · ${fmt(Rules.gearCost(g, s, me))}</span>`, 'unitrow');
    }).join('')}${btn(`setGear|${a1}|${a2}|`, '卸下加装', 'sm')}</div>`);
    return;
  }
  if (act === 'setGear') {
    checkpoint();
    const err = Rules.equipUnit(s, me, a1, +a2, a3 || null);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`${s.units[a1].name}加装${a3 || '卸装'}`);
    saveLocal(); closeModal(); renderAll(); return toast(a3 ? `已加装【${a3}】` : '已卸下');
  }
  if (act === 'raise') {
    const cands = Rules.freePeople(s, me).filter(p => (p.slots?.将略 || 0) >= 1);
    const held = myCities().filter(c => !s.sieges?.[c]);
    if (!held.length) return toast('须有未被围的实控城池');
    if (!cands.length) return toast('暂无待任武将，请先点击【军校拔擢军官】！');
    modal('编练新军（属地随成军城绑定）', `<div class="stack">
      <label>成军驻地：<select id="rCity" style="width:100%">${held.map(c => optHtml(c, siteName(c), c === a1)).join('')}</select></label>
      <label>主官：<select id="rPid" style="width:100%">${cands.map(p => optHtml(p.id, `${p.name}（将略${p.slots.将略}·${p.clique}）`)).join('')}</select></label>
      <label>编制阶次：<select id="rTier" style="width:100%">${Object.values(Rules.UNIT_TIERS).map(t => optHtml(t.tier, `${t.name} · ${fmt(t.cap)}人 · ${t.slots}加装槽（约${fmt(Math.round(t.cap*0.36*Rules.inflMult(s,me)))}银元）`, t.tier===2)).join('')}</select></label>
      <div class="actions">${btn('raiseOK', '下达编练令', 'primary')}</div>
    </div>`);
    return;
  }
  if (act === 'raiseOK') {
    checkpoint();
    const tr = +$('rTier').value;
    const cap = Rules.UNIT_TIERS[tr].cap;
    const err = Rules.raiseUnit(s, me, $('rCity').value, $('rPid').value, cap, tr);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`编练${siteName($('rCity').value)}${Rules.UNIT_TIERS[tr].name}`);
    saveLocal(); closeModal(); renderAll(); return toast('新军已成军，下季即可调动');
  }
  if (act === 'refill') {
    const u = s.units[a1];
    const keep = Rules.reinforceMax(s, me, a1, true), full = Rules.reinforceMax(s, me, a1, false);
    modal(`整编补充 · ${u.name}`, `${stats([['实员', fmt(u.soldiers)], ['满编', fmt(u.capacity)], ['熟练', u.xp], ['军阶', Rules.grade(u.xp)]])}
      <div class="stack" style="margin-top:10px">
        ${btn(`refillDo|${a1}|${keep}`, `保档补充（+${fmt(keep)}人，不降军阶）`, 'primary', keep ? '' : 'disabled')}
        ${btn(`refillDo|${a1}|${full}`, `急补至上限（+${fmt(full)}人，略降熟练）`, '', full ? '' : 'disabled')}
        ${btn(`refillDo|${a1}|${-Math.min(u.soldiers - 500, 1500)}`, '裁汰缩编（-1,500人，返还兵役）', 'sm', u.soldiers > 1000 ? '' : 'disabled')}
      </div>`);
    return;
  }
  if (act === 'refillDo') {
    checkpoint();
    const err = Rules.reinforceUnit(s, me, a1, +a2);
    if (err) { undoStack.pop(); return toast(err); }
    saveLocal(); closeModal(); renderAll(); return toast('部队人数已调整');
  }
  if (act === 'train') {
    const o = { kind: 'train', units: [a1] };
    const err = Kernel.validate(s, me, o, game.orders);
    if (err) return toast(err);
    checkpoint(); game.orders.push(o); saveLocal(); renderAll(); return toast('已列入整训电令');
  }
  if (act === 'hire') {
    const o = { kind: 'hire', pid: a1 };
    const err = Kernel.validate(s, me, o, game.orders);
    if (err) return toast(err);
    checkpoint(); game.orders.push(o); saveLocal(); renderAll(); return toast(`已向${s.people[a1].name}发出延揽聘电`);
  }
  if (act === 'march') return openMarchModal(a1, a2 || '', a3 || '');
  if (act === 'marchOK') {
    const ids = q('[name="mUnit"]:checked').map(el => el.value);
    const o = { kind: 'march', from: a1, to: $('mDest').value, units: ids };
    const err = Kernel.validate(s, me, o, game.orders);
    if (err) return toast(err);
    checkpoint(); game.orders.push(o); saveLocal(); closeModal(); renderAll(); return toast('出击电令已签发');
  }
  if (act === 'dip') return openDipModal(a1);
  if (act === 'dipOK') {
    const action = $('dAct').value;
    const o = { kind: 'diplomacy', to: a1, action, text: $('dText').value.trim(), pid: $('dPid')?.value };
    const err = Kernel.validate(s, me, o, game.orders);
    if (err) return toast(err);
    checkpoint(); game.orders.push(o); saveLocal(); closeModal(); renderAll(); return toast('外交电报已入待发匣');
  }
  if (act === 'declareIndep') {
    checkpoint();
    game.orders.push({ kind: 'diplomacy', to: f.vassalOf, action: '通电独立', text: '兹声明脱离节制，自主自强！' });
    saveLocal(); renderAll(); return toast('独立通电已入本季电令');
  }
  if (act === 'adopt') {
    const p = Council.plans(s)[+a1]; if (!p) return;
    checkpoint();
    for (const op of p.ops) {
      if (op.kind === 'reform') Rules.reformCity(s, me, op.city, op.action);
      if (op.kind === 'pacify') Rules.pacifyPerson(s, me, op.pid);
      if (op.kind === 'rail') Rules.buildRail(s, me, op.a, op.b);
      if (op.kind === 'repayBond') Rules.repayBond(s, me);
      if (op.kind === 'boostTech') Rules.boostTech(s, me);
      if (op.kind === 'upgradeUnit') Rules.upgradeUnit(s, me, op.uid);
    }
    for (const o of p.orders) if (!Kernel.validate(s, me, o, game.orders)) game.orders.push(o);
    game.edits.push(`采纳${p.title}`);
    saveLocal(); renderAll(); return toast(`已采纳【${p.title}】`);
  }
  if (act === 'askLocal') { questionText = $('qInput')?.value || ''; renderAll(); return toast('参谋已更新答议'); }
  if (act === 'commit') return doCommit({});
  if (act === 'exportSave') { downloadJson(game, `WOS民国_v${APP_VERSION}_${f.short}_${DB.shortDate(s.t)}.json`); return toast('已导出标准云存档'); }
  if (act === 'copySave') {
    const txt = JSON.stringify(game);
    const done = () => toast('存档码已复制，可跨端粘贴恢复');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(txt).then(done).catch(() => modal('复制存档码', `<p class="hint">请全选复制：</p><textarea rows="8" readonly onclick="this.select()">${esc(txt)}</textarea><div class="actions">${btn('close', '关闭', 'primary')}</div>`));
    } else modal('复制存档码', `<p class="hint">请全选复制：</p><textarea rows="8" readonly onclick="this.select()">${esc(txt)}</textarea><div class="actions">${btn('close', '关闭', 'primary')}</div>`);
    return;
  }
  if (act === 'pasteSave') return modal('粘贴恢复存档', `<div class="stack"><p class="hint">粘贴 JSON 存档文本（自动向后兼容迁移）：</p><textarea id="pasteBox" rows="8"></textarea><div class="actions">${btn('pasteSaveOK', '恢复进度', 'primary')}</div></div>`);
  if (act === 'pasteSaveOK') {
    try {
      const migrated = migrateSave(JSON.parse($('pasteBox').value.trim()));
      if (!migrated) throw new Error();
      setGame(migrated); closeModal(); renderAll(); z = 0.95; centerMap(false);
      return toast(`存档已迁移并恢复至 v${APP_VERSION}`);
    } catch { return toast('存档文本格式无效'); }
  }
  if (act === 'exportPack') { downloadJson(Council.exportSubagentPack(s), `WOS民国_v${APP_VERSION}_Subagent任务包_${DB.shortDate(s.t)}.json`); return toast('已导出 Subagent 任务包'); }
  if (act === 'importSave') return $('upload').click();
  if (act === 'importOverrides') return $('uploadOverrides').click();
  if (act === 'connectGw') {
    return modal('外接并发 Subagent 网关', `<div class="stack"><p class="hint">连接 gateway.py，每势力并发独立思考。</p><input id="gwUrl" placeholder="https://你的网关地址" value="${esc(gatewayUrl)}"><input id="gwTok" type="password" placeholder="会话口令" value="${esc(gatewayToken)}"><div class="actions">${btn('saveGw', '保存并启用', 'primary')}</div></div>`);
  }
  if (act === 'saveGw') { gatewayUrl = $('gwUrl').value.trim().replace(/\/+$/, ''); gatewayToken = $('gwTok').value.trim(); closeModal(); renderAll(); return toast(gatewayUrl ? '已配置外接网关' : '已切回离线本地推演'); }
  if (act === 'commitGw') {
    if (!gatewayUrl) return toast('请先配置网关');
    const targets = K(s.factions).filter(fid => fid !== me && !s.factions[fid].eliminated);
    modal('正在并发调用独立 Subagent', `<p id="gwProg">已完成 0 / ${targets.length}</p>`);
    let done = 0; const ov = {};
    Promise.all(targets.map(async fid => {
      try {
        const res = await fetch(`${gatewayUrl}/advice`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gatewayToken}` },
          body: JSON.stringify({ mode: s.factions[fid].isForeign && (s.factions[fid].offmapOnly || s.factions[fid].footholdLost) ? 'foreign' : 'plan', view: Council.viewOf(s, fid) }),
        });
        if (res.ok) { const j = await res.json(); if (Array.isArray(j.orders)) ov[fid] = j.orders; }
      } catch { /* fallback */ }
      done++; if ($('gwProg')) $('gwProg').textContent = `已完成 ${done} / ${targets.length}`;
    })).then(() => doCommit(ov, `独立 Subagent 返回 ${K(ov).length}/${targets.length} 方`));
  }
});

$('upload').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const migrated = migrateSave(JSON.parse(await file.text()));
    if (!migrated) throw new Error();
    setGame(migrated); closeModal(); renderAll(); z = 0.95; centerMap(false); toast(`云存档已恢复至 v${APP_VERSION}`);
  } catch { toast('存档格式无效'); }
  e.target.value = '';
};
$('uploadOverrides').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const ov = JSON.parse(await file.text());
    if (typeof ov !== 'object' || Array.isArray(ov)) throw new Error();
    doCommit(ov, `已导入外部独立 Subagent 决策（${K(ov).length} 方）并结算`);
  } catch { toast('决策 JSON 格式无效'); }
  e.target.value = '';
};

renderAll();
setTimeout(() => { z = 0.95; centerMap(false); }, 40);
})();
