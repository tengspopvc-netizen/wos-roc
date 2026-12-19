/* WORLD OS · 民国沙盘 (WOS-ROC v2.0) 主交互逻辑
   强叙事政局模拟 × 两档真实军械与12项国家工程 × 舆图直操划箭出兵 × 强制急电与战役叙事卡。 */
(() => {
'use strict';

const $ = id => document.getElementById(id);
const q = sel => Array.from(document.querySelectorAll(sel));
const V = o => Object.values(o || {});
const K = o => Object.keys(o || {});
const copy = x => JSON.parse(JSON.stringify(x));
const esc = x => String(x ?? '').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n || 0).toLocaleString('zh-CN');
const pct = p => p > 0.99 ? '逾99%' : p < 0.01 ? '不足1%' : Math.round((p || 0) * 100) + '%';
const sumSoldiers = us => us.reduce((a, u) => a + (u.soldiers || 0), 0);
const T = (k, label) => Glossary.term(k, label);
const imgBase = () => DB.IMG_BASE || './img/';
const avatar = (p, sm = false) => p
  ? `<div class="avatar${sm ? ' sm' : ''}">${Art.personSVG(p)}${DB.imgP?.has(p.id) ? `<img src="${imgBase()}p/${esc(p.id)}.webp" loading="lazy" alt="" onerror="this.remove()">` : ''}</div>`
  : `<div class="avatar${sm ? ' sm' : ''}" style="display:grid;place-items:center;font-size:11px;color:#806f50">空缺</div>`;

const ICONS = {
  舆图: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15',
  政局: 'M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 18h20M12 3l9 7H3z',
  军工整军: 'M12 2l3 7h7l-5.5 4.5L18.5 21 12 16.5 5.5 21l2-7.5L2 9h7z',
  外交电报: 'M4 5h16v14H4zM4 7l8 6 8-6',
};
const ico = k => `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="${ICONS[k] || ICONS.外交电报}"/></svg>`;
const btn = (act, html, cls = '', extra = '') => `<button type="button" data-a="${esc(act)}" class="${cls}" ${extra}>${html}</button>`;
const badge = (txt, cls = '') => `<span class="badge ${cls}">${txt}</span>`;
const stats = arr => `<div class="stats">${arr.map(([a, b]) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`).join('')}</div>`;
const optHtml = (v, label, sel = false) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;

const TABS = ['舆图','政局','军工整军','外交电报'];
const APP_VERSION = DB.VERSION || '2.0';
const SAVE_SCHEMA = 'wos-roc-save-v2-0';
const STORE_KEY = 'wos.roc.save.v2';
const canStore = (() => {
  try { const k = '__wos_probe__'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; }
  catch { return false; }
})();

const newSave = (t = 0, me = 'S_KMT') => {
  const s = DB.buildStart(t, me);
  return { schema: SAVE_SCHEMA, appVersion: APP_VERSION, s, orders: [], edits: [], report: [], highlights: [], battles: [], changedCities: {}, eventDone: false, startT: t };
};

function migrateSave(obj) {
  if (!obj || typeof obj !== 'object' || obj.schema !== SAVE_SCHEMA || !obj.s?.cities || !obj.s?.factions || !obj.s.factions[obj.s.me]) return null;
  obj.appVersion = APP_VERSION;
  obj.orders = Array.isArray(obj.orders) ? obj.orders : [];
  obj.edits = Array.isArray(obj.edits) ? obj.edits : [];
  obj.report = Array.isArray(obj.report) ? obj.report : [];
  obj.highlights = Array.isArray(obj.highlights) ? obj.highlights : [];
  obj.battles = Array.isArray(obj.battles) ? obj.battles : [];
  obj.changedCities = obj.changedCities && typeof obj.changedCities === 'object' ? obj.changedCities : {};
  obj.eventDone = !!obj.eventDone;
  obj.s.wars ??= {}; obj.s.battleHistory ??= [];
  return obj;
}

const loadLocal = () => {
  if (!canStore) return null;
  try { const raw = localStorage.getItem(STORE_KEY); return raw ? migrateSave(JSON.parse(raw)) : null; }
  catch { return null; }
};
const saveLocal = () => {
  if (!canStore) return;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(game)); } catch {}
};

let game = loadLocal() || newSave(0, 'S_KMT');
let s = game.s, me = s.me, f = s.factions[me];
let page = 0, sub = 0, layer = 0;
let selected = f?.capital || 'C43';
let expanded = false, folded = false, filterFaction = null, stageOpen = false;
let aimFrom = null;        // 划箭出兵起点城池 ID
let deployDraft = null;    // { from, to, unitIds:[] }
let unitPick = '', unitFilter = 'all', hbChapter = 0, questionText = '';
let undoStack = [];
let toastTimer = 0, tipTimer = 0;
let z = 0.95, X = 0, Y = 0;
let activeEvent = null;    // 当前弹出的强制事件对象

// --- 状态辅助 ---
const sync = () => { s = game.s; me = s.me; f = s.factions[me]; };
const setGame = g => { game = g; sync(); saveLocal(); };
const checkpoint = () => { undoStack.push(copy(game)); if (undoStack.length > 20) undoStack.shift(); };
const myCities = () => K(s.cities).filter(c => s.cities[c].owner === me).sort();
const unitsAt = (cid, fid) => V(s.units).filter(u => u.soldiers > 0 && (!cid || u.location === cid) && (!fid || u.faction_id === fid));
const siteName = k => DB.sites[k]?.name || k;
const facName = fid => s.factions[fid]?.name || '无主';
const ownerOf = k => s.cities[k]?.owner;
const orderUsed = uid => game.orders.some(o => o.units?.includes(uid));
const actionCount = () => game.orders.length + game.edits.length;

function toast(msg, ms = 2500) {
  const el = $('toast'); if (!el) return;
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}
function showTip(key) {
  const def = Glossary.DICT[key]; if (!def) return;
  const el = $('tip-pop'); if (!el) return;
  el.innerHTML = `<div class="tip-hd"><span>词释 · ${esc(key)}</span><button type="button" data-a="closeTip" class="ghost" style="min-height:22px;padding:0 5px;color:#ffebc0">×</button></div><div class="tip-bd">${esc(def)}</div>`;
  el.hidden = false;
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => { el.hidden = true; }, 6500);
}
const hideTip = () => { const el = $('tip-pop'); if (el) el.hidden = true; };

function modal(heading, bodyHtml, lockClose = false) {
  hideTip();
  $('heading').textContent = heading;
  $('content').innerHTML = bodyHtml;
  $('x').hidden = lockClose;
  $('veil').dataset.lock = lockClose ? '1' : '';
  $('veil').hidden = false;
  $('content').scrollTop = 0;
}
const closeModal = () => { $('veil').hidden = true; $('x').hidden = false; $('veil').dataset.lock = ''; };

// --- 宽窄屏 ---
$('toggleFrame').onclick = () => {
  const wide = document.body.classList.toggle('wide-mode');
  document.body.classList.toggle('phone-mode', !wide);
  $('toggleFrame').textContent = wide ? '切换手机竖屏' : '切换宽屏';
  setTimeout(() => centerMap(false), 60);
};

// --- 地图挂载与拖拽缩放 ---
const mapEl = $('map');
mapEl.innerHTML = DB.atlas;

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
    X = (w - DB.atlasW * z) / 2; Y = (h - DB.atlasH * z) / 2;
  } else {
    const pt = DB.sites[selected] || DB.sites.C43;
    const fillZ = Math.max(0.95, (h + 20) / DB.atlasH);
    if (z < fillZ) z = fillZ;
    X = w / 2 - pt.x * z;
    Y = h / 2 - (document.body.classList.contains('wide-mode') ? 0 : 40) - pt.y * z;
  }
  clampTransform();
}
function zoomAt(factor, cx, cy) {
  const nz = Math.max(0.35, Math.min(4.2, z * factor));
  X = cx - (cx - X) * (nz / z); Y = cy - (cy - Y) * (nz / z); z = nz;
  clampTransform();
}

let pointers = new Map(), dragStart = null, didDrag = false;
const hitCity = el => el?.closest?.('[data-id]')?.dataset?.id || null;
const hitOrderIdx = el => { const a = el?.closest?.('[data-ord]'); return a ? +a.dataset.ord : -1; };

mapEl.addEventListener('pointerdown', e => {
  mapEl.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 1) {
    didDrag = false;
    dragStart = { x: e.clientX, y: e.clientY, id: hitCity(e.target), ordIdx: hitOrderIdx(e.target) };
  }
});
mapEl.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) {
    const pts = [...pointers.values()];
    const curDist = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
    if (dragStart?.pinchDist) {
      const rect = mapEl.getBoundingClientRect();
      zoomAt(curDist / dragStart.pinchDist, (pts[0][0] + pts[1][0]) / 2 - rect.left, (pts[0][1] + pts[1][1]) / 2 - rect.top);
    }
    dragStart.pinchDist = curDist; didDrag = true; return;
  }
  if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 5) didDrag = true;
  if (didDrag) { X += e.clientX - prev[0]; Y += e.clientY - prev[1]; clampTransform(); }
});
mapEl.addEventListener('pointerup', e => {
  pointers.delete(e.pointerId);
  if (didDrag) return;
  if (dragStart?.ordIdx >= 0) {
    const o = game.orders[dragStart.ordIdx];
    if (o && o.kind === 'march') {
      modal(`已部署箭头 · ${siteName(o.from)} → ${siteName(o.to)}`, `
        <p>${esc(describeOrder(o))}</p>
        <div class="actions">${btn('delOrd|' + dragStart.ordIdx, '撤销此箭头', 'hot')}${btn('close', '保留', 'primary')}</div>`);
      return;
    }
  }
  const hit = dragStart?.id;
  // 若正在【划箭出兵】模式：点击合法高亮目标直接弹出底部部署条！
  if (aimFrom && hit && hit !== aimFrom) {
    const reach = Kernel.reachableTargets(s, me, aimFrom).find(x => x.to === hit);
    if (reach) {
      openDeployBar(aimFrom, hit);
      return;
    }
    return toast('请点击带发光圈的可达目标城池，或点上方「取消划箭」');
  }
  if (!hit || hit === selected) {
    selected = null;
    if (!hit && filterFaction) filterFaction = null;
  } else {
    selected = hit; folded = false; deployDraft = null;
  }
  paintMap(); renderCityDrawer();
});
mapEl.addEventListener('pointercancel', () => { pointers.clear(); didDrag = true; });
mapEl.addEventListener('wheel', e => {
  e.preventDefault();
  const rect = mapEl.getBoundingClientRect();
  zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - rect.left, e.clientY - rect.top);
}, { passive: false });
window.addEventListener('resize', () => clampTransform());

function openDeployBar(from, to, onlyUnit = '') {
  const myHere = unitsAt(from, me).filter(u => u.muster_turn !== s.t && !orderUsed(u.id) && !s.sieges?.[from]);
  if (!myHere.length) return toast('此城暂无可出动部队（本季新编、受围或已另有箭头部署）');
  const ids = onlyUnit ? [onlyUnit] : myHere.slice(0, Math.min(myHere.length, 5)).map(u => u.id);
  deployDraft = { from, to, unitIds: ids };
  aimFrom = null;
  selected = null;
  paintMap(); renderCityDrawer(); renderDeployBar();
}

function curvedArrowSvg(x1, y1, x2, y2, col, markerId, ordAttr = '', dashed = false) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len, ny = dx / len;
  const cx = (x1 + x2) / 2 + nx * Math.min(28, len * 0.16);
  const cy = (y1 + y2) / 2 + ny * Math.min(28, len * 0.16);
  const ex = x2 - (dx / len) * 10, ey = y2 - (dy / len) * 10;
  return `<path class="arrow-path" ${ordAttr} d="M${x1} ${y1} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="${col}" stroke-width="${dashed ? 3.2 : 4.2}" stroke-linecap="round" ${dashed ? 'stroke-dasharray="6 4"' : ''} marker-end="url(#${markerId})" opacity="0.94"/>`;
}

function paintMap() {
  const isRail = layer === 3;
  const aimTargets = aimFrom ? new Map(Kernel.reachableTargets(s, me, aimFrom).map(x => [x.to, x])) : null;

  // 1. 领土色块
  for (const el of q('#counties [data-id]')) {
    const cid = el.dataset.id, h = ownerOf(cid);
    const col = isRail ? '#ece2c8' : (s.factions[h]?.color || '#dfd1b1');
    const dim = (filterFaction && h !== filterFaction) || (aimTargets && cid !== aimFrom && !aimTargets.has(cid));
    el.setAttribute('fill', col);
    el.setAttribute('fill-opacity', isRail ? '0.9' : (dim ? '0.18' : (h === me ? '0.92' : '0.78')));
    el.setAttribute('stroke', cid === selected || cid === aimFrom ? '#9f3020' : (isRail ? '#a89676' : 'none'));
    el.setAttribute('stroke-width', cid === selected || cid === aimFrom ? '2.4' : (isRail ? '0.5' : '0'));
  }
  for (const el of q('#sites use[data-id]')) {
    const h = ownerOf(el.dataset.id);
    el.setAttribute('fill', s.factions[h]?.color || '#b8a482');
    el.style.opacity = (filterFaction && h !== filterFaction && el.dataset.id !== selected) ? '0.5' : '1';
  }
  // 2. 国界线
  for (const el of q('#frontiers path')) {
    const oa = ownerOf(el.dataset.a), ob = ownerOf(el.dataset.b);
    if (isRail) { el.setAttribute('stroke', '#b5a687'); el.setAttribute('stroke-width', '0.55'); el.setAttribute('stroke-opacity', '0.45'); }
    else if (oa === ob) { el.setAttribute('stroke', '#fffaf0'); el.setAttribute('stroke-width', '0.5'); el.setAttribute('stroke-opacity', '0.38'); }
    else {
      const selTouch = (el.dataset.a === selected || el.dataset.b === selected);
      const isWar = Rules.isAtWar(s, oa, ob);
      el.setAttribute('stroke', selTouch ? '#9f3020' : (isWar ? '#a82d1f' : '#2b2418'));
      el.setAttribute('stroke-width', selTouch ? '2.2' : (isWar ? '1.8' : '1.15'));
      el.setAttribute('stroke-opacity', '0.92');
    }
  }
  // 3. 铁路层
  for (const g of q('#landlinks .link-g')) {
    const ek = g.dataset.edge, x1 = +g.dataset.x1, y1 = +g.dataset.y1, x2 = +g.dataset.x2, y2 = +g.dataset.y2;
    const lv = s.rails?.[ek] || 0;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    let html = '';
    if (lv === 0) html = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${isRail ? '#b49468' : '#9f6c47'}" stroke-width="${isRail ? 1.5 : 1.0}" stroke-dasharray="3 2.5" opacity="${isRail ? 0.72 : 0.42}"/>`;
    else if (lv === 1) html = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#2f271f" stroke-width="${isRail ? 3.2 : 2.1}" opacity="0.88"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f6ebd2" stroke-width="1.1" stroke-dasharray="3 3" opacity="0.9"/>`;
    else if (lv === 2) html = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1c302c" stroke-width="${isRail ? 4.4 : 3.1}" opacity="0.94"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f2cf7e" stroke-width="${isRail ? 2.0 : 1.4}" stroke-dasharray="4 2.5" opacity="0.95"/>`;
    else html = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#8c261b" stroke-width="${isRail ? 5.6 : 4.2}" opacity="0.95"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff0c0" stroke-width="${isRail ? 2.3 : 1.6}" stroke-dasharray="5 2.5" opacity="0.98"/>`;
    if (isRail && lv > 0) html += `<rect x="${mx-6.5}" y="${my-5.5}" width="13" height="11" rx="2.5" fill="${lv===3?'#8c261b':lv===2?'#19453e':'#443a2f'}" stroke="#fff2cf" stroke-width="0.6"/><text class="rail-lbl" x="${mx}" y="${my+2.8}" text-anchor="middle" font-size="7.5" fill="#fff6da">${lv}</text>`;
    g.innerHTML = html;
  }
  // 4. 军事箭头层（已锁定电令 + 正在预览的部署草稿）
  let arrHtml = '';
  game.orders.forEach((o, idx) => {
    if (o.kind !== 'march') return;
    const pa = DB.sites[o.from], pb = DB.sites[o.to]; if (!pa || !pb) return;
    const reach = Kernel.reachableTargets(s, me, o.from).find(x => x.to === o.to);
    const enemy = !Kernel.isFriendly(s, me, ownerOf(o.to));
    const col = enemy ? '#a82d1f' : (reach?.mode === 'rail_express' ? '#27579c' : '#1b6d62');
    const mk = enemy ? 'arr-atk' : (reach?.mode === 'rail_express' ? 'arr-rail' : 'arr-move');
    arrHtml += curvedArrowSvg(pa.x, pa.y, pb.x, pb.y, col, mk, `data-ord="${idx}"`, false);
  });
  if (deployDraft) {
    const pa = DB.sites[deployDraft.from], pb = DB.sites[deployDraft.to];
    if (pa && pb) {
      const enemy = !Kernel.isFriendly(s, me, ownerOf(deployDraft.to));
      arrHtml += curvedArrowSvg(pa.x, pa.y, pb.x, pb.y, enemy ? '#b82515' : '#1b6d62', enemy ? 'arr-atk' : 'arr-move', '', true);
    }
  }
  const arrEl = $('arrows');
  if (arrEl) arrEl.innerHTML = arrHtml;

  // 5. 特效与划箭高亮圈
  let fxHtml = '';
  if (aimTargets) {
    for (const [tid, tr] of aimTargets.entries()) {
      const pt = DB.sites[tid]; if (!pt) continue;
      const enemy = !Kernel.isFriendly(s, me, ownerOf(tid));
      const col = enemy ? '#d92f1e' : (tr.mode === 'rail_express' ? '#27579c' : '#1b8a76');
      fxHtml += `<circle class="target-ring" cx="${pt.x}" cy="${pt.y}" r="14" fill="${col}" fill-opacity="0.16" stroke="${col}" stroke-width="2.4"/>`;
    }
  }
  for (const [cid, info] of Object.entries(game.changedCities || {})) {
    const pt = DB.sites[cid]; if (!pt) continue;
    const col = info.reason === '攻克' ? '#ffdd72' : '#ff7b61';
    fxHtml += `<circle class="pulse-ring" cx="${pt.x}" cy="${pt.y}" r="8" fill="none" stroke="${col}" stroke-width="2.4"/><text class="fx-tag" x="${pt.x}" y="${pt.y-12}" text-anchor="middle" font-size="8.2" font-weight="700" fill="#fff4cf" stroke="#1e1b16" stroke-width="1.8" paint-order="stroke">★${info.reason}</text>`;
  }
  for (const [cid, ring] of Object.entries(s.sieges || {})) {
    const pt = DB.sites[cid]; if (!pt) continue;
    fxHtml += `<circle cx="${pt.x}" cy="${pt.y}" r="9" fill="none" stroke="#b52d1d" stroke-width="1.8" stroke-dasharray="2.5 2"/><text class="fx-tag" x="${pt.x}" y="${pt.y+18}" text-anchor="middle" font-size="8" font-weight="700" fill="#ffdfbe" stroke="#7d1f14" stroke-width="2" paint-order="stroke">⚔围${ring.round}</text>`;
  }
  const fxEl = $('fx'); if (fxEl) fxEl.innerHTML = fxHtml;

  // 6. 城名铭牌
  for (const g of q('#names g[data-id]')) {
    const cid = g.dataset.id, h = ownerOf(cid), c = s.cities[cid];
    const isMine = h === me, isSel = cid === selected || cid === aimFrom;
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
    g.style.opacity = (filterFaction && h !== filterFaction && !isSel) || (aimTargets && cid !== aimFrom && !aimTargets.has(cid)) ? '0.42' : '1';
    stripe.setAttribute('fill', s.factions[h]?.color || '#b8a482');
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

  // 7. 地图顶部阶段目标卡 / 划箭提示条 + 工具条
  const stg = Rules.getStageObjective(s, me);
  const doneCnt = stg ? stg.items.filter(x => x.done).length : 0;
  const pendingEvt = !game.eventDone;
  $('tools').className = stageOpen && !aimFrom ? 'stage-open' : '';
  $('tools').innerHTML = `
    ${aimFrom ? `
      <div class="aim-banner">
        <span class="grow"><b>划箭出兵</b>：点击发光目标城（红=进攻 · 绿=调防 · 蓝=铁运）</span>
        ${btn('cancelAim', '取消', 'xs')}
      </div>
    ` : stg ? `
      <div id="stage-card">
        <div class="sc-hd" data-a="toggleStage">
          <span>⚑ ${esc(stg.title)}</span>
          <small>${doneCnt}/${stg.items.length} ${stageOpen ? '▲' : '▼'}</small>
        </div>
        ${stageOpen ? `<div class="sc-bd">
          <div class="hint">${esc(stg.summary)}</div>
          ${stg.items.map(it => `<div class="sc-item ${it.done ? 'done' : ''}"><span>${it.done ? '✔' : '○'} ${esc(it.label)}</span><b>${esc(it.cur)}</b></div>`).join('')}
          <div class="hint" style="margin-top:2px">达成嘉奖：${esc(stg.rewardNote)}</div>
        </div>` : ''}
      </div>
    ` : ''}
    ${!aimFrom ? `
      <div class="orders-bar">
        ${btn('review', `部署 ${actionCount()}`)}
        ${pendingEvt ? btn('openEvent', '急电待批', 'event-pill') : btn('report', '《申报》')}
      </div>
      <div class="toptools">
        ${btn('layer', ['势力','兵力','实业','铁路'][layer], layer ? 'toggle' : '')}
        ${btn('search', '查城')}
      </div>
      ${filterFaction ? `<div class="filter-bar">${btn('clearFilter', `高亮：${esc(s.factions[filterFaction]?.short || '')} ×`, 'toggle')}</div>` : ''}
    ` : ''}
    <div class="zoom" style="bottom:${deployDraft ? '265px' : selected ? (folded ? '64px' : '215px') : '16px'}">
      ${btn('zin', '+', '', 'aria-label="放大"')}
      ${btn('zout', '−', '', 'aria-label="缩小"')}
      ${btn('zcenter', '⊙', '', 'aria-label="定位"')}
      ${btn('zall', '□', '', 'aria-label="全图"')}
    </div>`;
  clampTransform();
}

function renderCityDrawer() {
  if (deployDraft || aimFrom || !selected || !s.cities[selected]) { $('info').hidden = true; return; }
  $('info').hidden = false;
  const cid = selected, meta = DB.sites[cid], c = s.cities[cid], h = ownerOf(cid);
  const mine = h === me;
  const g = unitsAt(cid), myHere = unitsAt(cid, me);
  const adj = Kernel.neighbors(cid);
  const supCap = Rules.citySupplyCap(s, cid);
  const attackableFrom = adj.filter(n => unitsAt(n, me).some(u => u.muster_turn !== s.t && !orderUsed(u.id)));
  const gov = s.factions[h]?.governors?.[cid];
  const indCost = Math.round((c.industry === 1 ? 3000 : 5200) * (Rules.hasProject(s, me, 'P_LIGHTIND') ? 0.85 : 1) * (DB.systems[f.system]?.ind_cost || 1));
  const maxFort = Rules.hasProject(s, me, 'P_FORT') ? 4 : 3;
  const atWarWithOwner = !mine && !Kernel.isFriendly(s, me, h) && Rules.isAtWar(s, me, h);

  $('info').className = (expanded ? 'expand ' : '') + (folded ? 'folded' : '');
  $('info').innerHTML = `
    <div class="city-banner-wrap">
      ${Art.citySVG(cid)}
      ${DB.imgC?.has(cid) ? `<img class="city-photo" src="${imgBase()}c/${esc(cid)}.webp" loading="lazy" alt="" onerror="this.remove()">` : ''}
      <div class="city-banner-shade">
        <div class="over">${esc(meta.region)} · ${esc(meta.prov)}${s.sieges?.[cid] ? ` · 受围第${s.sieges[cid].round}季` : ''}${atWarWithOwner ? ' · 交战敌城' : ''}</div>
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
      ['城防', `+${c.defense_bonus}%`],
    ])}
    <div class="inside">
      <div class="chips">${meta.tags.map(t => `<span class="chip">${T(t)}</span>`).join('')}</div>
      <div class="row" style="margin-top:4px"><h3>驻防部队 (${fmt(sumSoldiers(g))}人)</h3><small class="hint end">${gov ? '督办:' + esc(s.people[gov]?.name || '—') : '无督办'} · ${T('兵役')}${fmt(c.reserve)}</small></div>
      ${g.length ? g.map(u => `
        <div class="unitrow">
          <span class="mark">${(Rules.UNIT_TIERS[u.tier||2]?.name||'旅')[0]}</span>
          <div class="grow">
            <b>${esc(u.name)}</b> ${(u.heavyLvl||0)>=2 ? badge('外械精锐','ok') : (u.heavyLvl||0)===1 ? badge('配重炮','info') : ''} ${(u.eqRatio??1)<0.85 ? badge(`缺械${Math.round((u.eqRatio||1)*100)}%`,'warn') : ''}
            <div class="hint">${esc(s.people[u.commander]?.name || '无主官')} · 熟${u.xp}</div>
          </div>
          <b>${fmt(u.soldiers)}</b>
        </div>`).join('') : '<p class="hint">此城暂无驻军（空城）</p>'}
      <div class="line"></div>
      <div class="stack" style="gap:5px">${adj.map(n => {
        const lv = Rules.railLevel(s, cid, n);
        const canErr = lv >= 0 ? Rules.canBuildRail(s, me, cid, n) : 'sea';
        const rc = lv >= 0 && lv < 3 ? Rules.railCost(s, me, cid, n) : 0;
        const lbl = lv === -1 ? '海航' : lv === 0 ? '土路' : `铁${lv}级`;
        return `<div class="row">
          ${btn('focus|' + n, `${siteName(n)} · ${lbl}`, 'sm grow')}
          ${lv >= 0 && lv < 3 ? btn(`buildRail|${cid}|${n}`, `${lv===0?'筑路':'扩'+(lv+1)+'级'}(${fmt(rc)})`, 'xs', canErr ? `disabled title="${esc(canErr)}"` : '') : ''}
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
      ${mine ? btn('raise|' + cid, '编练新军', 'sm') : btn('dip|' + h, '外交电报', 'sm')}
      ${mine && myHere.length ? btn('startAim|' + cid, '划箭出兵 →', 'hot sm') : (!mine && attackableFrom.length ? btn(`quickDeploy|${attackableFrom[0]}|${cid}`, `立即出兵攻打`, 'hot sm') : btn('go|2', '军工整军', 'primary sm'))}
    </div>`;
}

function renderDeployBar() {
  let bar = $('deploy-bar');
  if (!deployDraft) { if (bar) bar.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'deploy-bar'; $('field').appendChild(bar); }
  const { from, to, unitIds } = deployDraft;
  const myHere = unitsAt(from, me).filter(u => u.muster_turn !== s.t && !orderUsed(u.id));
  const fc = Kernel.forecastBattle(s, from, to, me, unitIds);
  const modeTxt = fc.mode === 'rail_express' ? `战略铁运${fc.hops}程` : fc.mode === 'rail' ? `铁${fc.minRail}级` : fc.mode === 'sea' ? '跨海航线' : '陆路推进';

  bar.innerHTML = `
    <div class="db-hd">
      <span class="grow">${siteName(from)} → ${siteName(to)}（${fc.friendly ? '调防' : '进攻' + fc.destOwnerName} · ${modeTxt}）</span>
      <button type="button" data-a="cancelDeploy" class="ghost" style="min-height:24px;color:#ffebc2;font-size:18px;padding:0 4px">×</button>
    </div>
    <div class="db-bd">
      <div class="fc-grid">
        <div>
          <b>我方 ${fmt(fc.atkSoldiers)}人</b>
          <div class="hint">${esc(fc.atkCmd)}(将略${fc.atkSkill}) · 齐装${fc.atkEq}%${fc.atkHeavy ? ' · 重炮' : ''}</div>
        </div>
        <div class="fc-vs">${fc.friendly ? '⇢' : `估胜<br>${pct(fc.winProb)}`}</div>
        <div>
          <b>${fc.friendly ? '友城接收' : `敌方 ${fmt(fc.defSoldiers)}人`}</b>
          <div class="hint">${fc.friendly ? '安全进驻' : `${esc(fc.defCmd)}(将略${fc.defSkill}) · 工事${fc.defFort}级(+${fc.defBonus}%)`}</div>
        </div>
      </div>
      ${fc.willDeclareWar ? `<div class="warn-strip">⚔ 注意：与【${esc(fc.destOwnerName)}】尚未交战，确认出兵将自动<b>通电宣战</b>！</div>` : ''}
      ${fc.leaveEmpty ? `<div class="warn-strip">⚠ 提醒：勾选了本城全部兵力，出征后【${siteName(from)}】将留为空城（允许执行）。</div>` : ''}
      <div class="fc-tags">
        ${fc.bonuses.map(t => badge('✔ ' + t, 'ok')).join('')}
        ${fc.risks.map(t => badge('⚠ ' + t, 'warn')).join('')}
      </div>
      <div class="stack" style="gap:3px">${myHere.map(u => `
        <label class="check" style="padding:2px 0">
          <input type="checkbox" data-dunit="${u.id}" ${unitIds.includes(u.id) ? 'checked' : ''}>
          <span class="grow"><b>${esc(u.name)}</b> · ${fmt(u.soldiers)}人 · 齐装${Math.round((u.eqRatio??1)*100)}%</span>
          ${(u.heavyLvl||0)>=1 ? badge((u.heavyLvl||0)>=2?'外械':'重炮','info') : ''}
        </label>`).join('')}
      </div>
      <div class="actions" style="margin-top:2px">
        ${btn('cancelDeploy', '取消', 'sm')}
        ${btn('confirmDeploy', fc.friendly ? '确认调防箭头' : '确认进攻箭头', 'hot sm', unitIds.length ? '' : 'disabled')}
      </div>
    </div>`;
}

// --- 顶部栏与 4 栏底导航 ---
function renderHeaderAndNav() {
  const myUCnt = unitsAt(null, me).length;
  const maxU = Rules.unitCap(s, me);
  $('top').innerHTML = `
    ${btn('menu', `<span class="seal" style="background:${f.color}">${esc(f.short[0])}</span><span><b>${esc(f.name)}</b><small>${esc(f.system)}${f.vassalOf ? ' · 附' + s.factions[f.vassalOf].short : ''}</small></span>`, 'ghost', 'id="brand" aria-label="势力与云存档"')}
    <div id="date">
      <div><b>${esc(DB.shortDate(s.t))}</b><small>第${s.t + 1}季 · v${esc(APP_VERSION)}</small></div>
      ${btn('handbook', '手册', 'hb-btn')}
      ${btn('advanceTurn', s.winner ? '已终局' : '推进下季', 'hot')}
    </div>
    <div class="res">
      <span>城<b>${myCities().length}</b></span>
      <span>部队<b>${myUCnt}/${maxU}</b></span>
      <span>${T('银元')}<b>${fmt(f.silver)}</b></span>
      <span>${T('常规军械','军械')}<b>${f.arms || 0}</b></span>
      <span>${T('重炮/外械','重炮')}<b>${f.heavy || 0}</b></span>
      <span>${T('民气')}<b>${f.nationalism}</b></span>
    </div>`;
  $('nav').innerHTML = TABS.map((t, i) => btn('go|' + i, `${ico(t)}${t}`, page === i ? 'active' : '')).join('');
}

// --- 【政局】页（派系与大佬 / 内阁与法案 / 财政金融） ---
function renderGovPage() {
  const held = myCities();
  const b = Kernel.budget(s, me, game.orders);
  const wSum = Rules.wingSummary(s, me);
  const wEff = Rules.wingEffects(s, me);
  const pal = ['#3d658c','#9f3020','#8c6d38','#447a4d','#7c6178'];
  const offices = Rules.officesFor(s, me);

  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>政局与派系权柄</h1><p>民气 ${f.nationalism} · 法统 ${f.legitimacy} · 稳定 ${f.stability} · 财团税效 ${Math.round(wEff.taxMult*100)}%</p></div>${btn('undo', '撤回', 'sm', undoStack.length ? '' : 'disabled')}</div>
    <div class="tabs">${['派系与大佬','内阁与法案','财政金融'].map((t, i) => btn('sub|' + i, t, sub === i ? 'active' : '')).join('')}</div>
    ${sub === 0 ? `
      <div class="panel">
        <div class="row"><h3>${T('派系权柄')}分布</h3>${wEff.unrestWings.length ? badge(`${wEff.unrestWings.length} 派系危机`, 'warn') : badge('政局尚稳', 'ok')}</div>
        <div class="clique-bar">${wSum.map((w, i) => `<div class="clique-seg" style="width:${Math.max(4, Math.round(w.share*100))}%;background:${pal[i%pal.length]}" title="${esc(w.name)}"></div>`).join('')}</div>
        <div class="chips">${wSum.map((w, i) => `<span class="chip"><i class="dot" style="background:${pal[i%pal.length]};margin-right:4px"></i>${esc(w.name)} ${Math.round(w.share*100)}%</span>`).join('')}</div>
      </div>
      <div class="stack">${wSum.map((w, i) => `
        <div class="wing-card ${w.mood < 35 ? 'crisis' : ''}">
          <div class="row">
            <i class="dot" style="background:${pal[i%pal.length]}"></i>
            <b>${esc(w.name)}</b>
            ${badge(`态度 ${w.mood} · ${w.status}`, w.cls)}
            <span class="hint end">权柄 ${Math.round(w.share*100)}%</span>
          </div>
          <div class="hint">诉求：${esc(w.demand)}</div>
          <div class="eq-bar"><i class="${w.mood < 40 ? 'low' : ''}" style="width:${w.mood}%"></i></div>
          <div class="stack" style="gap:5px;margin-top:3px">${w.leaders.map(p => `
            <div class="row" style="gap:7px">
              ${avatar(p, true)}
              <div class="grow" style="min-width:0">
                <b>${esc(p.name)}</b> ${badge(`拥戴${p.loyalty}`, p.loyalty<35?'warn':'')}
                <div class="hint">${esc(Rules.post(s, me, p.id) || '待任幕僚')}</div>
              </div>
              ${btn(`leaderAct|${p.id}|bribe`, '笼络', 'xs')}
              ${p.id !== 'H001' ? btn(`leaderAct|${p.id}|purge`, '清洗', 'xs') : ''}
            </div>`).join('')}
          </div>
        </div>`).join('')}
      </div>
    ` : sub === 1 ? `
      <div class="panel stack">
        <h3>政治法案（颁布筹办费 700 银元 · 实时影响派系态度）</h3>
        ${Object.entries(DB.policies).map(([cat, cfg]) => {
          const cur = f.policies?.[cat];
          return `<div class="entry">
            <div class="row"><b>${esc(cfg.label)}</b><span class="hint end">当前：${esc(cur)}</span></div>
            <div class="stack" style="gap:5px;margin-top:5px">${Object.entries(cfg.options).map(([nm, opt]) => {
              const deltas = Object.entries(opt.cliqueDelta || {}).filter(([,v]) => v !== 0).map(([wid, v]) => {
                const wName = f.wings?.find(x => x.id === wid)?.name || wid;
                return `<span class="${v>0?'delta-pos':'delta-neg'}">${esc(wName.slice(0,2))}${v>0?'+':''}${v}</span>`;
              }).join(' ');
              return `<button type="button" class="card-btn col" data-a="setPolicy|${cat}|${nm}" ${nm===cur?'disabled':''} style="${nm===cur?'border:1.8px solid #163632;background:#e8f3ea':''}">
                <div class="row"><b>${esc(nm)}</b>${nm===cur?badge('现行','ok'):''}</div>
                <div class="hint">${esc(opt.desc)}</div>
                <div class="hint" style="margin-top:2px">派系反应：${deltas || '无明显波动'}</div>
              </button>`;
            }).join('')}</div>
          </div>`;
        }).join('')}
      </div>
      <div class="panel stack">
        <h3>中枢内阁任免</h3>
        <div class="grid2">${offices.map(role => {
          const p = s.people[f.offices?.[role]];
          return `<button type="button" class="card-btn col" data-a="seat|office|${role}">
            <div class="hint">${esc(role)}</div>
            <b>${esc(p?.name || '空缺')}</b>
            ${p ? `<div class="hint">${esc(p.clique)} · 拥戴${p.loyalty}</div>` : ''}
          </button>`;
        }).join('')}</div>
      </div>
    ` : `
      <div class="panel stack">
        <h3>本季财政明细（结余预计 ${b.net >= 0 ? '+' : ''}${fmt(b.net)}）</h3>
        <div class="ledger-row"><span>基础厘金与盐税</span><b>+${fmt(b.baseGrant)}</b></div>
        <div class="ledger-row"><span>田赋丁粮</span><b>+${fmt(b.landTax)}</b></div>
        <div class="ledger-row"><span>工商实业税</span><b>+${fmt(b.indTax)}</b></div>
        <div class="ledger-row"><span>海关商埠税</span><b>+${fmt(b.customsIncome)}</b></div>
        <div class="ledger-row"><span>铁路货运收入</span><b>+${fmt(b.railIncome)}</b></div>
        <div class="ledger-row"><span>全军粮饷维护</span><b class="red">-${fmt(b.armyUpkeep)}</b></div>
        <div class="ledger-row"><span>公债利息（债${fmt(f.debt||0)}）</span><b class="red">-${fmt(b.debtInterest)}</b></div>
        <div class="ledger-row"><span>高通胀损耗（${f.inflation||0}%）</span><b class="red">-${fmt(b.inflationCost)}</b></div>
      </div>
      <div class="panel stack">
        <h3>税率、币制与公债</h3>
        <div class="wrap">${[['low','轻税安商(-15%税/稳财团)'],['normal','常税均衡'],['high','重税筹饷(+18%税/损派系)']].map(([k, lb]) => btn('setTax|' + k, lb, f.taxRate===k?'primary sm':'sm')).join('')}</div>
        <div class="wrap">${[['silver','银本位'],['fabi','法币统制(+12%税)'],['wartime','战时金圆(+28%税/高通胀)']].map(([k, lb]) => btn('setCur|' + k, lb, f.currency===k?'primary sm':'sm')).join('')}</div>
        <div class="actions">
          ${btn('issueBond', '发行公债(得5000·通胀+6)', 'hot sm')}
          ${btn('repayBond', '偿债平准(-5000·通胀-9)', 'primary sm', (f.debt||0)>0?'':'disabled')}
        </div>
      </div>
    `}
  </div>`;
}

// --- 【军工整军】页（军械与部队 / 国家工程 / 名册延揽） ---
function renderMilPage() {
  const b = Kernel.budget(s, me);
  let us = unitsAt(null, me);
  const maxU = Rules.unitCap(s, me);
  const totalU = us.length;
  if (unitFilter === 'front') us = us.filter(u => Kernel.neighbors(u.location).some(n => !Kernel.isFriendly(s, me, ownerOf(n))));
  else if (unitFilter === 'low') us = us.filter(u => (u.eqRatio ?? 1) < 0.9);
  if (!us.find(u => u.id === unitPick)) unitPick = us[0]?.id || '';
  const allMine = V(s.people).filter(p => p.alive && p.faction_id === me);
  const pool = Rules.eligiblePool(s);
  const disc = Rules.hasProject(s, me, 'P_DIPLO') ? 0.75 : 1.0;

  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>军工整军与国家工程</h1><p>编制 ${totalU}/${maxU} 部 · 总兵力 ${fmt(sumSoldiers(unitsAt(null, me)))}</p></div>${btn('raise|' + (f.capital || ''), '编练新军', 'primary sm', totalU>=maxU?'disabled':'')}</div>
    <div class="tabs">${['军械与部队','国家工程','名册延揽'].map((t, i) => btn('sub|' + i, t, sub === i ? 'active' : '')).join('')}</div>
    ${sub === 0 ? `
      <div class="stock-grid">
        <div class="stock-box">
          <small>${T('常规军械')}（季产 +${b.armsProd}）</small>
          <b>${f.arms || 0} 套</b>
          <div style="margin-top:5px">${btn('buyArms|arms', `急购+30(${fmt(1500*disc)})`, 'xs')}</div>
        </div>
        <div class="stock-box">
          <small>${T('重炮/外械')}（季产 +${b.heavyProd}）</small>
          <b>${f.heavy || 0} 套</b>
          <div style="margin-top:5px">${btn('buyArms|heavy', `外购+12(${fmt(2400*disc)})`, 'xs')}</div>
        </div>
      </div>
      <div class="wrap">${[['all','全部('+totalU+')'],['front','前线'],['low','缺械']].map(([k, lb]) => btn('uFilt|' + k, lb, unitFilter===k?'primary xs':'xs')).join('')}</div>
      <div class="stack">${us.map(u => {
        const ti = Rules.UNIT_TIERS[u.tier||2];
        const nextT = (u.tier||2) < 4 ? Rules.UNIT_TIERS[(u.tier||2)+1] : null;
        const cmdP = s.people[u.commander];
        const eqP = Math.round((u.eqRatio ?? 1) * 100);
        const hl = u.heavyLvl || 0;
        const used = orderUsed(u.id);
        return `<div class="panel stack" style="gap:6px">
          <div class="row" style="align-items:flex-start;gap:9px">
            ${avatar(cmdP)}
            <div class="grow" style="min-width:0">
              <div class="row wrap"><b>${esc(u.name)}</b>${badge(ti.name,'info')}${hl>=2?badge(u.doctrineGear||'外械精锐','ok'):hl===1?badge('山野重炮','info'):badge('无重炮')}${used?badge('已划箭','warn'):''}</div>
              <div class="hint">${siteName(u.location)} · 主官：<b>${esc(cmdP?.name||'空缺')}</b>${cmdP?`(忠${cmdP.loyalty}${cmdP.loyalty<35?'⚠':''})`:''} · 熟${u.xp}</div>
              <div class="row" style="margin-top:3px"><small class="hint">${fmt(u.soldiers)}/${fmt(u.capacity)} · 齐装${eqP}%</small></div>
              <div class="eq-bar"><i class="${eqP<80?'low':''}" style="width:${eqP}%"></i></div>
            </div>
          </div>
          <div class="wrap" style="gap:5px">
            ${btn('startAimMap|' + u.location, '划箭出击', 'hot xs', used || u.muster_turn===s.t ? 'disabled' : '')}
            ${btn('refill|' + u.id, '补兵', 'xs')}
            ${eqP < 99 ? btn('resupply|' + u.id, '补械', 'primary xs') : ''}
            ${hl < 1 ? btn(`equipHeavy|${u.id}|1`, '配重炮(10)', 'xs') : (hl < 2 ? btn(`equipHeavy|${u.id}|2`, '换外械(18)', 'xs') : '')}
            ${nextT ? btn('upgrade|' + u.id, `升${nextT.name}`, 'xs') : ''}
            ${btn('train|' + u.id, '整训', 'xs', used?'disabled':'')}
            ${btn('seat|commander|' + u.id, '换将', 'xs')}
          </div>
        </div>`;
      }).join('') || '<div class="panel hint">当前筛选暂无部队。</div>'}</div>
    ` : sub === 1 ? `
      <div class="panel stack">
        <div class="row"><h3>在研 ${T('国家工程')}</h3>${badge(`${f.activeProjects?.length||0}/2 项`, 'info')}</div>
        ${(f.activeProjects||[]).map(ap => {
          const pj = DB.projects.find(x => x.id === ap.id);
          const donePct = pj ? Math.round(((ap.total - ap.left) / ap.total) * 100) : 0;
          return `<div><div class="row"><b>${esc(pj?.name)}</b><span class="end hint">余 ${ap.left} 季完工</span></div><div class="prog"><i style="width:${Math.max(15, donePct)}%"></i></div></div>`;
        }).join('') || '<p class="hint">当前无进行中工程。点击下方任意可立项工程即可动工。</p>'}
      </div>
      ${['兵工军制','实业交通','政训财经'].map(br => `
        <div class="panel stack">
          <h3>${br}</h3>
          ${DB.projects.filter(x => x.branch === br).map(pj => {
            const done = Rules.hasProject(s, me, pj.id);
            const active = f.activeProjects?.some(x => x.id === pj.id);
            const err = !done && !active ? Rules.canStartProject(s, me, pj.id) : '';
            return `<div class="tech-node ${done?'done':active?'active':err?'locked':''}">
              <div class="row"><b>${esc(pj.name)}</b><span class="end">${done?badge('已竣工','ok'):active?badge('推进中','warn'):badge(`${fmt(pj.cost)}银·${pj.dur}季`)}</span></div>
              <div class="hint" style="margin-top:2px">${esc(pj.desc)}</div>
              <div class="row" style="margin-top:4px"><small class="hint grow">条件：${esc(pj.reqText)}</small>${!done&&!active?btn('startProj|' + pj.id, '立项动工', 'primary xs', err?`disabled title="${esc(err)}"`:''):''}</div>
              ${err&&!done&&!active?`<div class="hint red">${esc(err)}</div>`:''}
            </div>`;
          }).join('')}
        </div>`).join('')}
    ` : `
      <div class="panel row"><div class="grow hint">本方在籍 ${allMine.length} 人 · 在野 ${pool.length} 人</div>${btn('commission', '军校拔擢军官', 'primary sm')}</div>
      <div class="stack">${pool.slice(0, 35).map(p => `
        <div class="panel row" style="gap:9px">
          ${avatar(p, true)}
          <div class="grow">
            <b>${esc(p.name)}</b> ${badge(esc(p.clique))} ${badge(esc(p.ethos))}
            <div class="hint">${Object.entries(p.slots).map(([k,v])=>k+v).join(' ')} · 籍贯${siteName(p.origin)}</div>
          </div>
          ${game.orders.some(o=>o.kind==='hire'&&o.pid===p.id) ? badge('已发聘电','ok') : btn('hire|' + p.id, '延揽', 'primary xs')}
        </div>`).join('') || '<p class="hint">暂无在野名士</p>'}</div>
    `}
  </div>`;
}

// --- 【外交电报】页 ---
function renderDipPage() {
  const foreigns = V(s.factions).filter(x => x.isForeign);
  const chinese = V(s.factions).filter(x => !x.isForeign && x.id !== me && !x.eliminated);
  const trio = Council.plans(s);
  const advice = Council.meet(s, questionText);
  const statusOf = x => {
    if (x.offmapOnly || x.footholdLost) return badge('纯外交席', 'info');
    if (Rules.isAtWar(s, me, x.id)) return badge('交战中', 'warn');
    if (Kernel.hasPact(s, me, x.id)) return badge('停战', 'ok');
    if (x.vassalOf === me) return badge('我方附庸', 'ok');
    if (s.unitedFront?.includes(me) && s.unitedFront?.includes(x.id)) return badge('抗日统战', 'ok');
    return badge('对峙');
  };
  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>外交电报与中枢军议</h1><p>明确交战态、外械采购、停战统战与跨端云存档</p></div></div>
    <div class="tabs">${['列强与诸侯','军议与存档'].map((t, i) => btn('sub|' + i, t, sub === i ? 'active' : '')).join('')}</div>
    ${sub === 0 ? `
      <div class="panel stack">
        <h3>列强公使馆（购重炮/外械 · 外债贷款）</h3>
        ${foreigns.map(x => `<div class="row entry">
          <i class="dot" style="background:${x.color}"></i>
          <div class="grow"><b>${esc(x.name)}</b> ${statusOf(x)}<div class="hint">友好 ${s.relations[me]?.[x.id]||0} · 售：${DB.factionsMeta[x.id].gear||'无'}</div></div>
          ${btn('dip|' + x.id, '发电报', 'primary xs')}
        </div>`).join('')}
      </div>
      <div class="panel stack">
        <h3>国内各实力派</h3>
        ${chinese.map(x => `<div class="row entry">
          <i class="dot" style="background:${x.color}"></i>
          <div class="grow"><b>${esc(x.name)}</b> ${statusOf(x)}<div class="hint">${K(s.cities).filter(c=>s.cities[c].owner===x.id).length}城 · 友好 ${s.relations[me]?.[x.id]||0}</div></div>
          ${btn('dip|' + x.id, '发电报', 'xs')}
        </div>`).join('')}
      </div>
      ${f.vassalOf ? `<div class="panel">${btn('declareIndep', `通电脱离【${facName(f.vassalOf)}】独立`, 'hot sm')}</div>` : ''}
    ` : `
      <div class="panel stack">
        <h3>参谋三策（一键采纳最优解）</h3>
        <div class="grid2">${trio.map((p, i) => `<button type="button" class="card-btn col" data-a="adopt|${i}"><b>${esc(p.title)}</b><div class="hint" style="margin-top:3px">${esc(p.text)}</div></button>`).join('')}</div>
      </div>
      <div class="panel stack">
        <h3>军委会简议</h3>
        ${advice.map(a => `<div class="entry row" style="align-items:flex-start">${avatar(a.pid ? s.people[a.pid] : null, true)}<div class="grow"><b>${badge(a.role)} ${esc(a.name)}</b><p class="hint" style="margin-top:2px">${esc(a.text)}</p></div></div>`).join('')}
      </div>
      <div class="panel stack">
        <h3>历史记事簿 & 云存档</h3>
        ${(s.worldBook || []).slice(0, 6).map(w => `<div class="entry hint">${esc(w)}</div>`).join('')}
        <div class="actions">${btn('exportSave', '导出JSON', 'sm')}${btn('importSave', '导入JSON', 'sm')}${btn('copySave', '复制存档码', 'sm')}${btn('pasteSave', '粘贴恢复', 'sm')}</div>
      </div>
    `}
  </div>`;
}

function renderAll() {
  renderHeaderAndNav();
  $('field').hidden = page !== 0;
  $('page').hidden = page === 0;
  if (page === 0) { paintMap(); renderCityDrawer(); renderDeployBar(); }
  else {
    const db = $('deploy-bar'); if (db) db.remove();
    const fn = [null, renderGovPage, renderMilPage, renderDipPage][page];
    $('page').innerHTML = fn ? fn() : '';
  }
}

// --- 强制急电、战役叙事卡、《申报》与复核弹窗 ---
function openEventModal() {
  if (game.eventDone) { toast('本季急电已批复'); return; }
  activeEvent = Stories.getTurnEvent(s);
  modal(`${activeEvent.layer} · 急电批复`, `
    <div class="shenbao">
      <div class="shenbao-mast"><b>申 報 号 外</b><small>${esc(DB.formatDate(s.t))} · ${esc(activeEvent.layer)}</small></div>
      <h3 style="margin-bottom:6px;color:#1b1713">${esc(activeEvent.title)}</h3>
      <p style="font-size:13px;line-height:1.62">${esc(activeEvent.desc)}</p>
    </div>
    <div class="stack">${activeEvent.opts.map((o, i) => `
      <button type="button" class="card-btn col" data-a="pickEvt|${i}">
        <b>${esc(o.label)}</b>
        <div class="hint" style="color:#8d2c1d;margin-top:3px">${esc(o.note)}</div>
      </button>`).join('')}
    </div>`, true);
}

function openBattlesModal() {
  const myB = (game.battles || []).filter(b => b.involvedMe);
  if (!myB.length) return openReportModal();
  modal(`战况快报 · 本季 ${myB.length} 场战役`, `
    ${myB.map(b => {
      const aP = b.atkCmdId ? s.people[b.atkCmdId] : null;
      const dP = b.defCmdId ? s.people[b.defCmdId] : null;
      const myWin = b.atkFid === me ? b.win : !b.win;
      return `<div class="battle-card ${myWin ? 'win' : ''}">
        <div class="bc-hd"><b>${esc(b.cityName)}之役</b>${badge(myWin ? (b.capture ? '破城大捷' : '坚守克敌') : '战局受挫', myWin ? 'ok' : 'warn')}</div>
        <div class="bc-vs">
          <div class="bc-side">${avatar(aP, true)}<div><b>${esc(b.atkName)}</b><div class="hint">${esc(b.atkCmd)} · ${fmt(b.atkSoldiers)}人<br><span class="red">损${fmt(b.atkLoss)}</span></div></div></div>
          <div class="fc-vs">VS</div>
          <div class="bc-side right">${avatar(dP, true)}<div><b>${esc(b.defName)}</b><div class="hint">${esc(b.defCmd)} · ${fmt(b.defSoldiers)}人<br><span class="red">损${fmt(b.defLoss)}</span></div></div></div>
        </div>
        <div class="chips" style="margin-bottom:5px">${(b.tags || []).map(t => badge(t, myWin ? 'ok' : 'warn')).join('')}</div>
        <div class="bc-txt">${esc(b.narrative)}</div>
      </div>`;
    }).join('')}
    <div class="actions">${btn('reportFromBattle', '阅览《申报》天下季报', 'primary')}</div>`);
}

function openReportModal() {
  const hls = game.highlights || [];
  const cc = Object.entries(game.changedCities || {});
  modal('《申报》时局季报', `
    <div class="shenbao">
      <div class="shenbao-mast"><b>申 報</b><small>${esc(DB.formatDate(s.t))} · 最新时局总览</small></div>
      ${cc.length ? `<div class="chips" style="margin-bottom:6px">${cc.map(([cid, info]) => `<span class="chip"><b>${siteName(cid)}</b>：${esc(s.factions[info.from]?.short||'?')}→${esc(s.factions[info.to]?.short||'?')}</span>`).join('')}</div>` : ''}
      ${hls.length ? hls.map((h, i) => `<div class="hl-item" style="animation-delay:${i * 60}ms">${esc(h)}</div>`).join('') : '<p class="hint">各防区暂告平静，新令待发。</p>'}
    </div>
    <h3>详细公报</h3>
    ${(game.report || []).map(r => `<div class="entry">${esc(r)}</div>`).join('') || '<p class="hint">推进下季后生成详细政经军工战报。</p>'}
    <div class="actions">${btn('closeAfterReport', game.eventDone ? '返回舆图' : '批阅本季急电 →', 'hot')}</div>`);
}

function openReviewModal() {
  const b = Kernel.budget(s, me, game.orders);
  modal(`${DB.shortDate(s.t)} · 待发部署复核`, `
    ${stats([['银元', fmt(f.silver)], ['预计净额', (b.net>=0?'+':'')+fmt(b.net)], ['常规军械', `${f.arms||0}(+${b.armsProd})`], ['重炮', `${f.heavy||0}(+${b.heavyProd})`]])}
    <h3 style="margin-top:9px">已部署命令 · ${actionCount()}</h3>
    ${game.edits.map(t => `<div class="entry">${esc(t)}</div>`).join('')}
    ${game.orders.map((o, i) => `<div class="row entry"><span class="grow">${esc(describeOrder(o))}</span>${btn('delOrd|' + i, '撤销', 'xs')}</div>`).join('')}
    ${!actionCount() ? '<p class="hint">本季尚未划箭部署。</p>' : ''}
    <div class="actions">${btn('clearOrd', '清空草案', 'sm', actionCount()?'':'disabled')}${btn('advanceTurn', '立即推进下季', 'hot')}</div>`);
}

function describeOrder(o) {
  if (o.kind === 'hire') return `延揽 · ${s.people[o.pid]?.name || o.pid}`;
  if (o.kind === 'train') return `整训 · ${(o.units || []).map(u => s.units[u]?.name || u).join('、')}`;
  if (o.kind === 'diplomacy') return `电报 · ${o.action} → ${facName(o.to)}`;
  return `划箭 · ${siteName(o.from)}→${siteName(o.to)}（${(o.units || []).length}部）`;
}

function openHandbookModal(chIdx = hbChapter) {
  hbChapter = chIdx;
  const ch = Glossary.HANDBOOK[chIdx] || Glossary.HANDBOOK[0];
  modal('民国沙盘 v2.0 · 玩法手册', `
    <div class="tabs">${Glossary.HANDBOOK.map((x, i) => btn('hb|' + i, ['核心闭环','派系大佬','军工工程','划箭作战'][i], i === chIdx ? 'active' : '')).join('')}</div>
    <div class="panel hb-sec"><h3>${esc(ch.title)}</h3>${ch.body}</div>
    <div class="panel"><div class="hint">点击词条查释义：</div><div class="chips">${['常规军械','重炮/外械','国家工程','派系权柄','齐装率','划箭出兵','消极观战'].map(k => `<span class="chip">${T(k)}</span>`).join('')}</div></div>
    <div class="actions">${btn('close', '返回沙盘', 'primary')}</div>`);
}

function openMenuModal() {
  modal(`民国沙盘 v${APP_VERSION} · 中枢菜单`, `
    <h3>${esc(f.name)} · ${esc(DB.formatDate(s.t))}</h3>
    <div class="actions">${btn('handbook', '玩法手册', 'primary')}${btn('newPick|' + s.t + '|' + me, '重选年份与势力')}</div>
    <div class="actions">${btn('report', '《申报》季报')}${btn('rollback', '回到上季前', '', game.previous ? '' : 'disabled')}</div>
    <div class="actions">${btn('exportSave', '导出JSON')}${btn('importSave', '导入JSON')}</div>`);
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
      <div class="wrap">${[[0,'1925春'],[6,'1926夏'],[14,'1928夏'],[26,'1931秋'],[49,'1937春'],[64,'1941春'],[82,'1945秋']].map(([vt, lb]) => btn('newPick|' + vt + '|' + pickFac, lb, vt === t ? 'primary sm' : 'sm')).join('')}</div>
      <label><b>执掌势力：</b>
        <select id="fPick" style="width:100%;margin-top:4px">${avail.map(x => optHtml(x.id, `${x.name}（${K(preview.cities).filter(c => preview.cities[c].owner === x.id).length}城）`, x.id === pickFac)).join('')}</select>
      </label>
      <div class="actions">${btn('newConfirm', '即刻开局', 'hot')}</div>
    </div>`);
  $('tSlider').oninput = () => { $('tLabel').textContent = DB.formatDate(+$('tSlider').value); };
  $('tSlider').onchange = () => openNewGameModal(+$('tSlider').value, $('fPick').value);
}

function openDipModal(to) {
  const tgt = s.factions[to]; if (!tgt) return;
  const acts = tgt.isForeign
    ? ['通电交好','采购外械','商请贷款','缔结停战']
    : (Rules.isAtWar(s, me, to) ? ['缔结停战','通电交好','密电策反','邀入统战'] : ['通电交好','通电宣战','缔结停战','邀入统战','奉正朔附庸','密电策反']);
  const enemyPeople = !tgt.isForeign ? V(s.people).filter(p => p.alive && p.faction_id === to).sort((a, b) => a.loyalty - b.loyalty) : [];
  modal(`电报致 ${tgt.name}`, `
    <div class="stack">
      <div class="hint">友好度：${s.relations[me]?.[to] || 0}${tgt.isForeign ? ` · 军售：${DB.factionsMeta[to].gear || '无'}` : ''} · 状态：${Rules.isAtWar(s, me, to) ? '交战中' : '未交战'}</div>
      <select id="dAct">${acts.map(a => optHtml(a, a)).join('')}</select>
      ${enemyPeople.length ? `<label id="subvertBox" hidden>策反目标：<select id="dPid" style="width:100%">${enemyPeople.slice(0, 40).map(p => optHtml(p.id, `${p.name}（忠${p.loyalty}）`)).join('')}</select></label>` : ''}
      <textarea id="dText" rows="2" maxlength="160" placeholder="电文附言"></textarea>
      <div class="actions">${btn('dipOK|' + to, '列入本季电令', 'primary')}</div>
    </div>`);
  $('dAct').onchange = () => { if ($('subvertBox')) $('subvertBox').hidden = $('dAct').value !== '密电策反'; };
}

function doAdvanceTurn() {
  if (s.winner) return toast('本局已终局，可重选年份开局');
  if (!game.eventDone) return openEventModal();
  const prev = copy(game); delete prev.previous;
  const res = Kernel.resolve(s, game.orders, {});
  setGame({
    schema: SAVE_SCHEMA, appVersion: APP_VERSION, s: res.state, orders: [], edits: [],
    report: res.report, highlights: res.highlights, battles: res.battles || [], changedCities: res.changedCities || {},
    eventDone: false, startT: game.startT, previous: prev,
  });
  undoStack = []; aimFrom = null; deployDraft = null;
  closeModal(); renderAll();
  if ((res.battles || []).some(b => b.involvedMe)) openBattlesModal();
  else openReportModal();
}

function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// --- 统一事件委托 ---
document.addEventListener('change', e => {
  if (e.target.dataset?.dunit && deployDraft) {
    const id = e.target.dataset.dunit;
    if (e.target.checked && !deployDraft.unitIds.includes(id)) deployDraft.unitIds.push(id);
    if (!e.target.checked) deployDraft.unitIds = deployDraft.unitIds.filter(x => x !== id);
    renderDeployBar();
  }
});

document.addEventListener('click', e => {
  const termEl = e.target.closest('[data-term]');
  if (termEl) { e.stopPropagation(); return showTip(termEl.dataset.term); }
  const b = e.target.closest('[data-a]');
  if (!b) {
    if (e.target === $('veil') && !$('veil').dataset.lock) closeModal();
    return;
  }
  const [act, a1, a2, a3] = b.dataset.a.split('|');

  if (act === 'closeTip') return hideTip();
  if (act === 'close') return $('veil').dataset.lock ? toast('请先批复本季《号外急电》') : closeModal();
  if (act === 'reportFromBattle') return openReportModal();
  if (act === 'closeAfterReport') {
    closeModal(); page = 0; renderAll(); centerMap(false);
    if (!game.eventDone) setTimeout(openEventModal, 120);
    return;
  }
  if (act === 'go') { page = +a1; sub = 0; aimFrom = null; deployDraft = null; renderAll(); if (page === 0) centerMap(false); return; }
  if (act === 'sub') { sub = +a1; return renderAll(); }
  if (act === 'uFilt') { unitFilter = a1; return renderAll(); }
  if (act === 'toggleStage') { stageOpen = !stageOpen; return paintMap(); }
  if (act === 'handbook') return openHandbookModal(hbChapter);
  if (act === 'hb') return openHandbookModal(+a1);
  if (act === 'menu') return openMenuModal();
  if (act === 'report') return openReportModal();
  if (act === 'review') return openReviewModal();
  if (act === 'advanceTurn') return doAdvanceTurn();
  if (act === 'openEvent') return openEventModal();
  if (act === 'pickEvt') {
    if (!activeEvent) activeEvent = Stories.getTurnEvent(s);
    const sum = Stories.chooseEvent(s, activeEvent, +a1);
    game.eventDone = true; game.edits.push(`急电《${activeEvent.title}》→ ${sum}`);
    activeEvent = null; saveLocal(); closeModal(); renderAll(); return toast(sum, 3200);
  }
  if (act === 'fold') { folded = !folded; paintMap(); return renderCityDrawer(); }
  if (act === 'expand') { expanded = !expanded; folded = false; return renderCityDrawer(); }
  if (act === 'deselect') { selected = null; paintMap(); return renderCityDrawer(); }
  if (act === 'clearFilter') { filterFaction = null; return paintMap(); }
  if (act === 'faction') { filterFaction = (filterFaction === a1) ? null : a1; paintMap(); return toast(filterFaction ? `已高亮【${facName(filterFaction)}】` : '已取消高亮'); }
  if (act === 'layer') { layer = (layer + 1) % 4; return paintMap(); }
  if (act === 'zin') return zoomAt(1.28, mapEl.clientWidth / 2, mapEl.clientHeight / 2);
  if (act === 'zout') return zoomAt(1 / 1.28, mapEl.clientWidth / 2, mapEl.clientHeight / 2);
  if (act === 'zcenter') return centerMap(false);
  if (act === 'zall') return centerMap(true);
  if (act === 'focus') { selected = a1; page = 0; folded = false; expanded = false; renderAll(); return centerMap(false); }
  if (act === 'search') {
    modal('检索重镇', `<input id="cSearch" class="search" placeholder="输入城名或省份"><div id="cList" class="stack"></div>`);
    const fill = () => {
      const kw = ($('cSearch').value || '').trim();
      $('cList').innerHTML = Object.values(DB.sites).filter(x => !kw || x.name.includes(kw) || x.prov.includes(kw)).slice(0, 30)
        .map(x => btn('closeFocus|' + x.id, `<b>${x.name}</b><span class="hint end">${facName(ownerOf(x.id))}</span>`, 'card-btn')).join('');
    };
    $('cSearch').oninput = fill; fill(); return;
  }
  if (act === 'closeFocus') { closeModal(); selected = a1; page = 0; folded = false; renderAll(); return centerMap(false); }

  // 直操划箭出兵
  if (act === 'startAim') {
    if (!unitsAt(a1, me).some(u => u.muster_turn !== s.t && !orderUsed(u.id))) return toast('此城暂无可出动部队');
    aimFrom = a1; deployDraft = null; selected = null; paintMap(); renderCityDrawer(); return;
  }
  if (act === 'startAimMap') {
    page = 0; aimFrom = a1; deployDraft = null; selected = null; renderAll(); centerMap(false); return;
  }
  if (act === 'quickDeploy') { return openDeployBar(a1, a2); }
  if (act === 'cancelAim') { aimFrom = null; paintMap(); renderCityDrawer(); return; }
  if (act === 'cancelDeploy') { deployDraft = null; paintMap(); renderDeployBar(); return; }
  if (act === 'confirmDeploy' && deployDraft) {
    const o = { kind: 'march', from: deployDraft.from, to: deployDraft.to, units: deployDraft.unitIds.slice() };
    const err = Kernel.validate(s, me, o, game.orders);
    if (err) return toast(err);
    checkpoint(); game.orders.push(o); saveLocal(); deployDraft = null; renderAll();
    return toast('出击箭头已锁定！点右上角【推进下季】即刻开战');
  }

  if (act === 'undo' && undoStack.length) { setGame(undoStack.pop()); renderAll(); return toast('已撤回'); }
  if (act === 'clearOrd') { checkpoint(); game.orders = []; saveLocal(); closeModal(); renderAll(); return toast('已清空部署'); }
  if (act === 'delOrd') { checkpoint(); game.orders.splice(+a1, 1); saveLocal(); closeModal(); renderAll(); return toast('已撤销箭头'); }
  if (act === 'rollback' && game.previous) { setGame(game.previous); closeModal(); renderAll(); return toast('已回退上季'); }

  if (act === 'newPick') return openNewGameModal(+a1, a2);
  if (act === 'newConfirm') {
    const tVal = +$('tSlider').value, fid = $('fPick').value;
    setGame(newSave(tVal, fid));
    selected = f.capital || 'C43'; page = 0; sub = 0; aimFrom = null; deployDraft = null;
    closeModal(); renderAll(); z = 0.95; centerMap(false);
    setTimeout(openEventModal, 120); return;
  }

  // 政局操作
  if (act === 'leaderAct') {
    checkpoint(); const msg = Rules.leaderAction(s, me, a1, a2);
    if (!msg.includes('已') && !msg.includes('拨饷')) { undoStack.pop(); return toast(msg); }
    game.edits.push(msg); saveLocal(); renderAll(); return toast(msg, 3200);
  }
  if (act === 'setPolicy') {
    checkpoint(); const err = Rules.setPolicy(s, me, a1, a2);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`颁布法案【${a2}】`); saveLocal(); renderAll(); return toast(`已颁布【${a2}】，派系态度已更新`);
  }
  if (act === 'setTax') { checkpoint(); Rules.setTaxRate(s, me, a1); saveLocal(); renderAll(); return toast('税率已调整'); }
  if (act === 'setCur') { checkpoint(); const err = Rules.setCurrency(s, me, a1); if (err) { undoStack.pop(); return toast(err); } saveLocal(); renderAll(); return toast('币制已变更'); }
  if (act === 'issueBond') { checkpoint(); const m = Rules.issueBond(s, me); if (m && !m.startsWith('因')) { undoStack.pop(); return toast(m); } game.edits.push('发行公债'); saveLocal(); renderAll(); return toast(m || '已发行公债 +5,000 银元'); }
  if (act === 'repayBond') { checkpoint(); const err = Rules.repayBond(s, me); if (err) { undoStack.pop(); return toast(err); } game.edits.push('偿还公债'); saveLocal(); renderAll(); return toast('已偿债平准，通胀-9%'); }
  if (act === 'seat') {
    const taken = new Set(a1 === 'commander' ? [] : []);
    const cands = V(s.people).filter(p => p.alive && p.faction_id === me && !Rules.post(s, me, p.id) && (a1 !== 'commander' || (p.slots?.将略||0)>=1));
    modal(`委任 · ${a1==='commander'?'部队主官':a2}`, `<div class="stack">${cands.slice(0, 45).map(p => btn(`setPost|${a1}|${a2}|${p.id}`, `${avatar(p, true)}<div class="grow"><b>${esc(p.name)}</b><div class="hint">${esc(p.clique)} · 忠${p.loyalty}</div></div>${badge(p.kind)}`, 'unitrow')).join('') || '<p class="hint">暂无待任人员</p>'}${a1!=='commander'?btn(`setPost|${a1}|${a2}|`, '免职留空', 'sm'):''}</div>`);
    return;
  }
  if (act === 'setPost') { checkpoint(); const err = Rules.setPost(s, me, a1, a2, a3 || null); if (err) { undoStack.pop(); return toast(err); } saveLocal(); closeModal(); renderAll(); return toast('委任已更新'); }

  // 军工整军操作
  if (act === 'buyArms') { checkpoint(); const err = Rules.buyArms(s, me, a1); if (err) { undoStack.pop(); return toast(err); } game.edits.push(a1==='arms'?'急购常规军械+30':'采购重炮外械+12'); saveLocal(); renderAll(); return toast(a1==='arms'?'已急购常规军械 +30 套':'已采购重炮/外械 +12 套'); }
  if (act === 'startProj') { checkpoint(); const err = Rules.startProject(s, me, a1); if (err) { undoStack.pop(); return toast(err); } const pj = DB.projects.find(x=>x.id===a1); game.edits.push(`立项【${pj?.name}】`); saveLocal(); renderAll(); return toast(`已立项【${pj?.name}】`); }
  if (act === 'refill') { checkpoint(); const r = Rules.refillUnit(s, me, a1, 1500); if (r && !r.startsWith('WARN:')) { undoStack.pop(); return toast(r); } saveLocal(); renderAll(); return toast(r ? r.slice(5) : '已补兵 1,500（实耗军械）'); }
  if (act === 'resupply') { checkpoint(); const err = Rules.resupplyUnit(s, me, a1); if (err) { undoStack.pop(); return toast(err); } saveLocal(); renderAll(); return toast('已补齐常规军械至满装'); }
  if (act === 'equipHeavy') { checkpoint(); const err = Rules.equipHeavy(s, me, a1, +a2); if (err) { undoStack.pop(); return toast(err); } saveLocal(); renderAll(); return toast(+a2>=2?'已换装外械精锐！':'已配属山野重炮！'); }
  if (act === 'upgrade') { checkpoint(); const err = Rules.upgradeUnit(s, me, a1); if (err) { undoStack.pop(); return toast(err); } saveLocal(); renderAll(); return toast('编制已晋升！'); }
  if (act === 'train') { const o = { kind:'train', units:[a1] }; const err = Kernel.validate(s, me, o, game.orders); if (err) return toast(err); checkpoint(); game.orders.push(o); saveLocal(); renderAll(); return toast('已列入整训'); }
  if (act === 'commission') { checkpoint(); const r = Rules.commissionOfficer(s, me); if (!r.startsWith('G')) { undoStack.pop(); return toast(r); } saveLocal(); renderAll(); return toast(`军校拔擢【${s.people[r].name}】入籍`); }
  if (act === 'hire') { const o = { kind:'hire', pid:a1 }; const err = Kernel.validate(s, me, o, game.orders); if (err) return toast(err); checkpoint(); game.orders.push(o); saveLocal(); renderAll(); return toast(`已发聘电予${s.people[a1].name}`); }
  if (act === 'raise') {
    const cid = a1 || f.capital || myCities()[0];
    const free = Rules.freePeople(s, me).filter(p => (p.slots?.将略||0)>=1);
    modal(`编练新军 · ${siteName(cid)}`, `<div class="stack">
      <div class="hint">需银元 1,800 · 兵役 4,000 · 常规军械 40 套（当前库存 ${f.arms||0}，不足则缺械成军）。</div>
      <input id="rName" value="${siteName(cid)}新编旅" maxlength="14">
      <select id="rCmd">${free.map(p => optHtml(p.id, `${p.name}（将略${p.slots?.将略||0}·忠${p.loyalty}）`)).join('')}</select>
      <div class="actions">${btn('raiseOK|' + cid, '即刻成军', 'primary', free.length?'':'disabled')}</div>
    </div>`);
    return;
  }
  if (act === 'raiseOK') {
    checkpoint(); const r = Rules.raiseUnit(s, me, a1, $('rName').value, $('rCmd').value);
    if (r && !r.startsWith('WARN:')) { undoStack.pop(); return toast(r); }
    closeModal(); saveLocal(); renderAll(); return toast(r ? r.slice(5) : '新军成编！');
  }
  if (act === 'reform') { checkpoint(); const err = Rules.reformCity(s, me, a1, a2); if (err) { undoStack.pop(); return toast(err); } game.edits.push(`${siteName(a1)}·${a2}`); saveLocal(); renderAll(); return toast('城政已施行'); }
  if (act === 'buildRail') { checkpoint(); const err = Rules.buildRail(s, me, a1, a2); if (err) { undoStack.pop(); return toast(err); } saveLocal(); renderAll(); return toast('铁道已升级！'); }

  // 外交与军议
  if (act === 'dip') return openDipModal(a1);
  if (act === 'dipOK') {
    const o = { kind:'diplomacy', to:a1, action:$('dAct').value, text:$('dText').value.trim(), pid:$('dPid')?.value };
    const err = Kernel.validate(s, me, o, game.orders); if (err) return toast(err);
    checkpoint(); game.orders.push(o); saveLocal(); closeModal(); renderAll(); return toast('电报已入待发匣');
  }
  if (act === 'declareIndep') { checkpoint(); game.orders.push({ kind:'diplomacy', to:f.vassalOf, action:'通电独立', text:'声明自立！' }); saveLocal(); renderAll(); return toast('独立通电已入匣'); }
  if (act === 'adopt') {
    const p = Council.plans(s)[+a1]; if (!p) return;
    checkpoint();
    for (const op of p.ops) {
      if (op.kind === 'bribe') Rules.leaderAction(s, me, op.pid, 'bribe');
      if (op.kind === 'repayBond') Rules.repayBond(s, me);
      if (op.kind === 'reform') Rules.reformCity(s, me, op.city, op.action);
      if (op.kind === 'buyArms') Rules.buyArms(s, me, op.armsKind);
      if (op.kind === 'resupply') Rules.resupplyUnit(s, me, op.uid);
      if (op.kind === 'startProj') Rules.startProject(s, me, op.pid);
    }
    for (const o of p.orders) if (!Kernel.validate(s, me, o, game.orders)) game.orders.push(o);
    saveLocal(); renderAll(); return toast(`已采纳【${p.title}】`);
  }
  if (act === 'exportSave') return downloadJson(game, `WOS民国_v${APP_VERSION}_${f.short}_${DB.shortDate(s.t)}.json`);
  if (act === 'importSave') return $('upload').click();
  if (act === 'copySave') {
    const txt = JSON.stringify(game);
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(txt).then(() => toast('存档码已复制')).catch(() => modal('存档码', `<textarea rows="8" readonly>${esc(txt)}</textarea>`));
    else modal('存档码', `<textarea rows="8" readonly>${esc(txt)}</textarea>`);
    return;
  }
  if (act === 'pasteSave') {
    modal('粘贴恢复云存档', `<textarea id="pBox" rows="8"></textarea><div class="actions">${btn('pasteSaveOK', '校验恢复', 'primary')}</div>`);
    return;
  }
  if (act === 'pasteSaveOK') {
    try { const m = migrateSave(JSON.parse($('pBox').value)); if (!m) return toast('存档版本不兼容 v2.0'); setGame(m); closeModal(); renderAll(); z=0.95; centerMap(false); return toast('已恢复'); }
    catch { return toast('格式有误'); }
  }
});

$('upload').onchange = e => {
  const file = e.target.files?.[0]; if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try { const m = migrateSave(JSON.parse(r.result)); if (!m) return toast('存档不兼容 v2.0'); setGame(m); closeModal(); renderAll(); z=0.95; centerMap(false); toast('云存档已导入'); }
    catch { toast('文件无效'); }
  };
  r.readAsText(file); e.target.value = '';
};

// 初始化渲染 + 开局强制弹出首季《号外急电》
renderAll();
setTimeout(() => {
  z = 0.95; centerMap(false);
  if (!game.eventDone) openEventModal();
}, 60);
})();
