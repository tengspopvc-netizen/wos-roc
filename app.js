/* WORLD OS · 民国沙盘 (WOS-ROC V1) 主交互逻辑 */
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

const ICONS = {
  舆图: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15',
  政务: 'M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 18h20M12 3l9 7H3z',
  军务: 'M12 2l3 7h7l-5.5 4.5L18.5 21 12 16.5 5.5 21l2-7.5L2 9h7z',
  人事: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6',
  电报: 'M4 5h16v14H4zM4 7l8 6 8-6',
  中枢: 'M4 6h16M4 12h16M4 18h10',
};
const ico = k => `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="${ICONS[k] || ICONS.中枢}"/></svg>`;
const btn = (act, html, cls = '', extra = '') => `<button data-a="${esc(act)}" class="${cls}" ${extra}>${html}</button>`;
const badge = (txt, cls = '') => `<span class="badge ${cls}">${esc(txt)}</span>`;
const stats = arr => `<div class="stats">${arr.map(([a, b]) => `<div class="stat"><small>${esc(a)}</small><b>${esc(b)}</b></div>`).join('')}</div>`;
const optHtml = (v, label, sel = false) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;

const TABS = ['舆图','政务','军务','人事','电报','中枢'];
const APP_VERSION = DB.VERSION || '0.1';
const STORE_KEY = 'wos.roc.save';
const canStore = (() => {
  try {
    const k = '__wos_probe__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch { return false; }
})();
function migrateSave(obj) {
  if (!obj || typeof obj !== 'object' || !obj.s?.cities || !obj.s?.factions || !obj.s.factions[obj.s.me]) return null;
  obj.schema = 'wos-roc-save-v1';
  obj.appVersion = APP_VERSION;
  obj.orders = Array.isArray(obj.orders) ? obj.orders : [];
  obj.edits = Array.isArray(obj.edits) ? obj.edits : [];
  obj.report = Array.isArray(obj.report) ? obj.report : [];
  obj.highlights = Array.isArray(obj.highlights) ? obj.highlights : [];
  obj.eventDone = !!obj.eventDone;
  obj.startT = Number.isInteger(obj.startT) ? obj.startT : (obj.s.t || 0);
  const st = obj.s;
  st.sieges ??= {}; st.relations ??= {}; st.pacts ??= {};
  st.unitedFront ??= []; st.firedEvents ??= []; st.worldBook ??= []; st.telegrams ??= [];
  for (const f of V(st.factions)) {
    f.gearUnlocked ??= [];
    f.offices ??= {};
    f.governors ??= {};
    f.footholdLost = !!f.footholdLost;
    f.sortieThreshold = typeof f.sortieThreshold === 'number' ? f.sortieThreshold : 0.45;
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
const newSave = (t = 0, me = 'S_KMT') => {
  const s = DB.buildStart(t, me);
  return { schema: 'wos-roc-save-v1', appVersion: APP_VERSION, s, orders: [], edits: [], report: [], highlights: [], eventDone: false, startT: t, pendingOverrides: null };
};

let game = loadLocal() || newSave(0, 'S_KMT');
let s = game.s, me = s.me, f = s.factions[me];
let page = 0, sub = 0, layer = 0, folded = false, expanded = false;
let selected = f.capital || 'C43', unitPick = '', toastTimer = null;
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
function saveLocal() {
  if (!canStore) return;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(game)); } catch { /* sandbox/quota silent fallback */ }
}
function modal(title, html) {
  $('heading').textContent = title;
  $('content').innerHTML = html;
  $('content').scrollTop = 0;
  $('veil').hidden = false;
}
function closeModal() { $('veil').hidden = true; }
function checkpoint() {
  undoStack.push(copy(game));
  if (undoStack.length > 12) undoStack.shift();
}
function setGame(next) {
  game = next; s = game.s; me = s.me; f = s.factions[me];
  if (!myCities().includes(selected) && !s.cities[selected]) selected = f.capital || 'C43';
  saveLocal();
}

// 桌面竖屏仿真框 / 宽屏模式切换
$('toggleFrame').onclick = () => {
  const isPhone = document.body.classList.contains('phone-mode');
  document.body.classList.toggle('phone-mode', !isPhone);
  document.body.classList.toggle('wide-mode', isPhone);
  $('toggleFrame').textContent = isPhone ? '手机竖屏' : '切换宽屏';
  setTimeout(() => centerMap(false), 60);
};

// --- 地图平移缩放 ---
const mapEl = $('map');
mapEl.innerHTML = DB.atlas;
let z = 1.0, X = 0, Y = 0;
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
  if (fitAll) {
    z = Math.min(w / DB.atlasW, h / DB.atlasH) * 0.98;
    X = (w - DB.atlasW * z) / 2;
    Y = (h - DB.atlasH * z) / 2;
  } else {
    const pt = DB.sites[selected] || DB.sites.C27;
    if (z < 1.1) z = 1.25;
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
  if (!pointers.size) { dragStart = { x: e.clientX, y: e.clientY, id: e.target.closest('[data-id]')?.dataset.id }; didDrag = false; }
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
    lastPinch = d;
    return;
  }
  if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 5) didDrag = true;
  if (didDrag) { X += e.clientX - prev[0]; Y += e.clientY - prev[1]; clampTransform(); }
});
mapEl.addEventListener('pointerup', e => {
  pointers.delete(e.pointerId);
  if (!didDrag && dragStart?.id) {
    selected = dragStart.id;
    folded = false;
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
  for (const el of q('#counties [data-id]')) {
    const cid = el.dataset.id, h = ownerOf(cid);
    const col = s.factions[h]?.color || '#dfd1b1';
    el.setAttribute('fill', col);
    el.setAttribute('fill-opacity', h === me ? '0.94' : '0.78');
    el.setAttribute('stroke', cid === selected ? '#ffe987' : (h === me ? '#fff0c4' : '#534736'));
    el.setAttribute('stroke-width', cid === selected ? '2.6' : (h === me ? '1.15' : '0.65'));
  }
  for (const g of q('#names g[data-id]')) {
    const cid = g.dataset.id, h = ownerOf(cid), c = s.cities[cid];
    const isMine = h === me, isSel = cid === selected;
    const bg = g.querySelector('.bg'), stripe = g.querySelector('.stripe');
    const nameTxt = g.querySelector('.city'), subTxt = g.querySelector('.owner');
    const tot = sumSoldiers(unitsAt(cid));
    let subStr = s.factions[h]?.short || '无主';
    if (layer === 1) subStr = tot ? (tot >= 10000 ? (tot / 10000).toFixed(1) + '万' : String(tot)) : '空';
    else if (layer === 2) subStr = `自${c.autonomy}%·工${c.industry}`;
    subTxt.textContent = subStr;
    if (isSel) {
      bg.setAttribute('fill', '#ffe285'); bg.setAttribute('stroke', '#7a3316'); bg.setAttribute('stroke-width', '1.8');
      stripe.setAttribute('fill', '#cf933c'); nameTxt.setAttribute('fill', '#17312c'); subTxt.setAttribute('fill', '#1e2c26');
    } else if (isMine) {
      bg.setAttribute('fill', '#173b36'); bg.setAttribute('stroke', '#f5d288'); bg.setAttribute('stroke-width', '1.1');
      stripe.setAttribute('fill', s.factions[h]?.color || '#2f5f9e'); nameTxt.setAttribute('fill', '#fff3d4'); subTxt.setAttribute('fill', '#ffffff');
    } else {
      bg.setAttribute('fill', '#fcf3dc'); bg.setAttribute('stroke', '#364a44'); bg.setAttribute('stroke-width', '0.7');
      stripe.setAttribute('fill', s.factions[h]?.color || '#b8a482'); nameTxt.setAttribute('fill', '#193530'); subTxt.setAttribute('fill', '#fff9ea');
    }
  }
  const hasEvt = !game.eventDone;
  $('tools').innerHTML = `
    <div class="orders-bar">
      ${btn('review', `电令 ${actionCount()}`)}
      ${hasEvt ? btn('openEvent', '时局待批', 'event-pill') : btn('report', '《申报》')}
    </div>
    <div class="toptools">
      ${btn('layer', ['势力','兵力','自·工'][layer], layer ? 'toggle' : '')}
      ${btn('search', '查城')}
    </div>
    <div class="zoom">
      ${btn('zin', '+', '', 'aria-label="放大"')}
      ${btn('zout', '−', '', 'aria-label="缩小"')}
      ${btn('zcenter', '⊙', '', 'aria-label="定位"')}
      ${btn('zall', '□', '', 'aria-label="全图"')}
    </div>`;
  clampTransform();
}

function renderCityDrawer() {
  const cid = selected, meta = DB.sites[cid], c = s.cities[cid], h = ownerOf(cid);
  const mine = h === me;
  const g = unitsAt(cid), myHere = unitsAt(cid, me);
  const adj = Kernel.neighbors(cid);
  const canAttackFrom = adj.filter(n => unitsAt(n, me).length > 0);
  const gov = s.factions[h]?.governors?.[cid];
  const indCost = Math.round((c.industry === 1 ? 3600 : 6200) * (DB.systems[f.system]?.ind_cost || 1));

  $('info').className = (expanded ? 'expand ' : '') + (folded ? 'folded' : '');
  $('info').innerHTML = `
    <div class="hero">
      <div class="over">${esc([meta.region, meta.prov, ...meta.tags, s.sieges?.[cid] ? `受围第${s.sieges[cid].round}季` : ''].filter(Boolean).join(' · '))}</div>
      <div class="row">
        <h1>${esc(meta.name)}</h1>
        ${btn('faction|' + h, `<i class="dot" style="background:${s.factions[h]?.color || '#aaa'}"></i>${esc(facName(h))}`, 'sm ghost')}
        ${c.fort_level > 0 ? badge(`工事${c.fort_level}级`) : ''}
      </div>
      ${btn('fold', folded ? '展开' : '收起', 'sm fold-btn')}
    </div>
    ${stats([
      ['驻军', fmt(sumSoldiers(g))],
      ['自治度', c.autonomy + '%'],
      ['实业', 'I'.repeat(c.industry) + '级'],
      ['督办', gov ? esc(s.people[gov]?.name || '—') : '空缺'],
    ])}
    <div class="inside">
      <div class="row"><h3>驻防部队</h3><small class="hint end">城防+${c.defense_bonus}% · 兵役 ${fmt(c.reserve)}</small></div>
      ${g.length ? g.map(u => `
        <div class="unitrow">
          <span class="mark">${u.capacity === 10000 ? '师' : '旅'}</span>
          <div class="grow">
            <b>${esc(u.name)}</b>
            <div class="hint">${esc(s.people[u.commander]?.name || '无主官')} · ${Rules.grade(u.xp)}(${u.xp}) ${u.attachments?.length ? '· ' + esc(u.attachments.join('/')) : ''}</div>
          </div>
          <b>${fmt(u.soldiers)}</b>
        </div>`).join('') : '<p class="hint">此城暂无驻军</p>'}
      <div class="line"></div>
      <div class="wrap">${adj.map(n => {
        const rt = Kernel.roadBetween(cid, n)?.[2];
        return btn('focus|' + n, `${siteName(n)}${rt === 'rail' ? '·铁' : rt === 'sea' ? '·海' : ''}`, 'sm');
      }).join('')}</div>
      ${mine ? `<div class="actions">
        ${btn('reform|' + cid + '|integrate', '整编 -自治(1800)', 'sm')}
        ${btn('reform|' + cid + '|industry', `实业(${indCost})`, 'sm', c.industry >= 3 ? 'disabled' : '')}
        ${btn('reform|' + cid + '|fortify', '工事', 'sm', c.fort_level >= 3 ? 'disabled' : '')}
      </div>` : ''}
    </div>
    <div class="actions foot">
      ${btn('expand', expanded ? '简览' : '详情', 'sm')}
      ${mine ? btn('raise|' + cid, '编练新军', 'sm') : btn('dip|' + h, '电报外交', 'sm')}
      ${myHere.length ? btn('march|' + cid, '调兵出击', 'primary sm') : canAttackFrom.length ? btn('march|' + canAttackFrom[0] + '|' + cid, '进军此城', 'primary sm') : btn('go|2', '军务', 'primary sm')}
    </div>`;
}

// --- 6 个主视图渲染 ---
function renderHeaderAndNav() {
  const b = Kernel.budget(s, me, game.orders);
  $('top').innerHTML = `
    ${btn('menu', `<span class="seal" style="background:${f.color}">${esc(f.short[0])}</span><span><b>${esc(f.name)}</b><small>${esc(f.system)}${f.vassalOf ? ' · 附庸' + s.factions[f.vassalOf].short : ''}</small></span>`, 'ghost', 'id="brand" aria-label="势力与云存档"')}
    <div id="date">
      <div><b>${esc(DB.shortDate(s.t))}</b><small>第 ${s.t + 1} 季 · v${esc(APP_VERSION)}</small></div>
      ${btn('review', game.s.winner ? '已终局' : '封令结季', 'hot')}
    </div>
    <div class="res">
      <span>城池<b>${myCities().length}</b></span>
      <span>兵力<b>${fmt(sumSoldiers(unitsAt(null, me)))}</b></span>
      <span>银元<b>${fmt(f.silver)}</b></span>
      <span>民气<b>${f.nationalism}</b></span>
    </div>`;
  $('nav').innerHTML = TABS.map((t, i) => btn('go|' + i, `${ico(t)}${t}`, page === i ? 'active' : '')).join('');
}

function renderGovPage() {
  const held = myCities();
  const offices = Rules.officesFor(s, me);
  const sysList = K(DB.systems).filter(k => k !== '租界驻军制');
  const b = Kernel.budget(s, me, game.orders);
  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>政务院与实业</h1><p>本季预收 ${fmt(b.income)} · 军饷 ${fmt(b.upkeep)} · 军工产能 ${Rules.industrialPower(s, me)}</p></div>${btn('undo', '撤回', 'sm', undoStack.length ? '' : 'disabled')}</div>
    <div class="tabs">${['内阁委任','地方整编','制度改组'].map((t, i) => btn('sub|' + i, t, sub === i ? 'active' : '')).join('')}</div>
    ${sub === 0 ? `
      <div class="grid2">${offices.map(ok => {
        const pid = f.offices[ok], p = s.people[pid];
        return `<button class="card-btn" data-a="seat|office|${esc(ok)}">
          <div class="hint">${esc(ok)}</div>
          <div class="row"><b>${p ? esc(p.name) : '空缺'}</b>${p ? badge(p.clique) : ''}</div>
          ${p ? `<div class="hint">拥戴 ${p.loyalty} · ${esc(p.ethos)}</div>` : '<div class="hint">点选委任</div>'}
        </button>`;
      }).join('')}</div>
      <div class="panel"><h3>省主席 / 驻埠督办</h3><div class="grid2">${held.map(cid => {
        const pid = f.governors[cid], p = s.people[pid];
        return `<button class="card-btn" data-a="seat|governor|${cid}">
          <div class="hint">${siteName(cid)} · 自治${s.cities[cid].autonomy}%</div>
          <b>${p ? esc(p.name) : '空缺'}</b>
          ${p ? `<div class="hint">拥戴 ${p.loyalty}${p.loyalty < 45 ? ' ⚠️' : ''}</div>` : ''}
        </button>`;
      }).join('')}</div></div>
    ` : sub === 1 ? `
      <div class="stack">${held.map(cid => {
        const c = s.cities[cid], meta = DB.sites[cid];
        const indCost = Math.round((c.industry === 1 ? 3600 : 6200) * (DB.systems[f.system]?.ind_cost || 1));
        return `<div class="panel">
          <div class="row"><h3>${siteName(cid)}</h3>${badge('自治 ' + c.autonomy + '%', c.autonomy > 35 ? 'warn' : '')}${badge('实业 ' + 'I'.repeat(c.industry) + '级')}</div>
          <div class="chips">${meta.tags.map(t => `<span class="chip">${t}</span>`).join('')}</div>
          <div class="actions">
            ${btn('reform|' + cid + '|integrate', '削藩整编(1800)', 'sm', c.autonomy <= 5 ? 'disabled' : '')}
            ${btn('reform|' + cid + '|industry', `兴办实业(${indCost})`, 'sm', c.industry >= 3 ? 'disabled' : '')}
            ${btn('reform|' + cid + '|fortify', `工事(${2200 + c.fort_level * 800})`, 'sm', c.fort_level >= 3 ? 'disabled' : '')}
          </div>
        </div>`;
      }).join('')}</div>
    ` : `
      <div class="panel"><h3>现行制度：${esc(f.system)}</h3><p class="hint">多社会制度并存乃民国特色。改组政治制度耗费 4,500 银元（稳定 -8），切换后即刻生效。</p></div>
      <div class="stack">${sysList.map(sk => {
        const sd = DB.systems[sk], cur = f.system === sk;
        return `<div class="panel">
          <div class="row"><h3>${esc(sk)}</h3>${cur ? badge('现行', 'ok') : ''}</div>
          <p class="hint">${esc(sd.desc)}</p>
          <div class="chips">
            <span class="chip">商税×${sd.tax}</span><span class="chip">兵役×${sd.reserve}</span>
            <span class="chip">军饷×${sd.upkeep}</span><span class="chip">民气${sd.nat_delta >= 0 ? '+' : ''}${sd.nat_delta}/季</span>
          </div>
          ${cur ? '' : btn('sys|' + sk, '改组为此制度（4,500 银元）', 'primary sm')}
        </div>`;
      }).join('')}</div>
    `}
  </div>`;
}

function renderMilPage() {
  const us = unitsAt(null, me);
  if (!us.find(u => u.id === unitPick)) unitPick = us[0]?.id || '';
  const u = s.units[unitPick];
  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>军委会与军械</h1><p>${us.length} 部 · 总兵力 ${fmt(sumSoldiers(us))} · 可征兵役 ${fmt(Rules.availReserve(s, me))}</p></div>${btn('raise|' + (f.capital || ''), '编练新军', 'primary sm')}</div>
    <div class="panel"><div class="row"><b>已解锁外械：</b>${f.gearUnlocked?.length ? f.gearUnlocked.map(g => badge(g, 'ok')).join(' ') : '<span class="hint">暂无（请赴【电报】建交采购）</span>'}</div></div>
    ${!us.length ? '<div class="panel"><p class="hint">暂无部队，请点击右上角编练新军。</p></div>' : `
      <select id="pickUnit">${us.map(x => optHtml(x.id, `${siteName(x.location)} · ${x.name}（${fmt(x.soldiers)}人·${Rules.grade(x.xp)}）`, x.id === unitPick)).join('')}</select>
      ${u ? `<div class="panel stack">
        <div class="row"><h2>${esc(u.name)}</h2>${badge(Rules.grade(u.xp))}${orderUsed(u.id) ? badge('已领命', 'warn') : ''}</div>
        ${stats([['实员', fmt(u.soldiers)], ['满编', fmt(u.capacity)], ['熟练', u.xp], ['驻地', siteName(u.location)]])}
        <div class="actions">
          ${btn('refill|' + u.id, '保档补编/缩编', 'sm')}
          ${btn('train|' + u.id, '就地整训', 'sm', orderUsed(u.id) ? 'disabled' : '')}
          ${btn('march|' + u.location + '||' + u.id, '调兵出击', 'primary sm')}
        </div>
        <div class="grid2">
          <button class="card-btn" data-a="seat|commander|${u.id}"><div class="hint">师旅长</div><b>${esc(s.people[u.commander]?.name || '空缺')}</b></button>
          <button class="card-btn" data-a="seat|deputy|${u.id}"><div class="hint">副官</div><b>${esc(s.people[u.deputy]?.name || '空缺')}</b></button>
          ${[0, 1].map(i => `<button class="card-btn" data-a="gear|${u.id}|${i}"><div class="hint">军械槽 ${i + 1}</div><b>${esc(u.attachments?.[i] || '待换装')}</b></button>`).join('')}
        </div>
      </div>` : ''}
    `}
  </div>`;
}

function renderHrPage() {
  const enlisted = V(s.people).filter(p => p.alive && p.faction_id === me).sort((a, b) => a.loyalty - b.loyalty);
  const pool = Rules.eligiblePool(s);
  const list = sub === 0 ? enlisted : pool;
  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>人事与派系</h1><p>本方 ${enlisted.length} 人 · 在野可延揽 ${pool.length} 人 · 延揽名额 ${game.orders.filter(o => o.kind === 'hire').length}/${Kernel.hireLimit(s, me)}</p></div></div>
    <div class="tabs">${['在职与派系','在野延揽'].map((t, i) => btn('sub|' + i, t, sub === i ? 'active' : '')).join('')}</div>
    <div class="stack">${list.map(p => {
      const low = sub === 0 && p.loyalty < 45;
      return `<div class="panel">
        <div class="row">
          <b>${esc(p.name)}</b>${badge(p.kind)}${badge(p.clique)}${badge(p.ethos, p.ethos === '妥协摇摆' ? 'warn' : (p.ethos === '民族气节' ? 'ok' : ''))}
          ${sub === 0 ? badge(`拥戴 ${p.loyalty}`, low ? 'warn' : '') : ''}
        </div>
        <div class="chips">${Object.entries(p.slots).map(([k, v]) => `<span class="chip">${k} ${v}</span>`).join('')}</div>
        <div class="row">
          <span class="hint grow">${sub === 0 ? esc(Rules.post(s, me, p.id) || '待任幕僚') : `籍贯：${siteName(p.origin)}`}</span>
          ${sub === 0 ? (p.loyalty < 95 ? btn('pacify|' + p.id, '拨饷安抚(1200)', low ? 'hot sm' : 'sm') : '') : (game.orders.some(o => o.kind === 'hire' && o.pid === p.id) ? badge('已发聘电', 'ok') : btn('hire|' + p.id, '发函延揽', 'primary sm'))}
        </div>
      </div>`;
    }).join('') || '<p class="hint">当前名册暂无人员</p>'}</div>
  </div>`;
}

function renderDipPage() {
  const foreigns = V(s.factions).filter(x => x.isForeign);
  const chinese = V(s.factions).filter(x => !x.isForeign && x.id !== me && !x.eliminated);
  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>电报局与列强外交</h1><p>美利坚无驻地纯外交；外邦失尽驻点即清空部队、转为纯外交席位。</p></div></div>
    <div class="panel"><h3>近期通电往来</h3>${(s.telegrams || []).slice(0, 4).map(m => `<div class="entry"><b>${esc(facName(m.from))} → ${esc(facName(m.to))}（${esc(m.action)}）</b><div class="hint">${esc(m.text)}${m.reply ? ` / 复电：${esc(m.reply)}` : ''}</div></div>`).join('') || '<p class="hint">暂无往来电报</p>'}</div>
    <h3>域外列强（外交 / 军械 / 贷款）</h3>
    <div class="grid2">${foreigns.map(g => {
      const n = K(s.cities).filter(c => ownerOf(c) === g.id).length;
      const pure = g.offmapOnly || g.footholdLost;
      return `<div class="panel">
        <div class="row"><i class="dot" style="background:${g.color}"></i><b>${esc(g.short)}</b>${badge(pure ? '纯外交席' : `驻${n}埠`, pure ? 'ok' : '')}</div>
        <div class="hint">友好 ${s.relations[me]?.[g.id] || 0} · 制式：${esc(DB.factionsMeta[g.id].gear || '无')}</div>
        <div class="actions">${btn('dip|' + g.id, '拍发电报', 'primary sm')}</div>
      </div>`;
    }).join('')}</div>
    <h3>国内各系势力</h3>
    <div class="grid2">${chinese.map(g => {
      const n = K(s.cities).filter(c => ownerOf(c) === g.id).length;
      const uf = s.unitedFront?.includes(g.id) && s.unitedFront?.includes(me);
      return `<div class="panel">
        <div class="row"><i class="dot" style="background:${g.color}"></i><b>${esc(g.name)}</b>${uf ? badge('统战', 'ok') : (g.vassalOf === me ? badge('附庸', 'ok') : '')}</div>
        <div class="hint">${n}城 · 友好 ${s.relations[me]?.[g.id] || 0} · ${esc(g.system)}</div>
        <div class="actions">${btn('dip|' + g.id, '密电 / 外交', 'sm')}</div>
      </div>`;
    }).join('')}</div>
    ${f.vassalOf ? `<div class="panel">${btn('declareIndep', `通电脱离【${facName(f.vassalOf)}】独立！`, 'hot')}</div>` : ''}
  </div>`;
}

function renderCouncilPage() {
  const trio = Council.plans(s);
  const advice = Council.meet(s, questionText);
  return `<div class="paper stack">
    <div class="row pagehead"><div class="grow"><h1>中枢军议与 AI 接驳</h1><p>简单最优解一键采纳 · 支持离线推演、每势力独立 Subagent 网关及云存档</p></div></div>
    <div class="panel stack">
      <h3>本季三策（最优解推荐）</h3>
      ${trio.map((p, i) => `<div class="entry">
        <div class="row"><b>${esc(p.title)}</b>${btn('adopt|' + i, '一键采纳', 'primary sm end', p.ops.length + p.orders.length ? '' : 'disabled')}</div>
        <div class="hint" style="margin-top:3px">${esc(p.text)}</div>
      </div>`).join('')}
    </div>
    <div class="panel stack">
      <h3>特别军议问询</h3>
      <textarea id="qInput" rows="2" placeholder="例如：当前兵力能否攻克相邻铁路枢纽？派系有无叛变隐患？">${esc(questionText)}</textarea>
      <div class="actions">
        ${btn('askLocal', '参谋本地答议', 'primary sm')}
        ${btn('connectGw', gatewayUrl ? '已连外接网关' : '外接 Subagent 网关', 'sm')}
      </div>
      ${advice.map(a => `<div class="entry"><b>${badge(a.role)} ${esc(a.name)}</b><p class="hint" style="margin-top:3px">${esc(a.text)}</p></div>`).join('')}
    </div>
    <div class="panel stack">
      <h3>Google Drive 云存档与多端独立 Subagent</h3>
      <p class="hint">可导出本季视野隔离的【多势力 Subagent 议策包 JSON】交由桌面 Antigravity / ChatGPT 或手机 Gemini 并发独立思考，再回填结果结季。</p>
      <div class="actions">
        ${btn('exportPack', '导出 Subagent 任务包', 'sm')}
        ${btn('importOverrides', '导入各势力决策结季', 'primary sm')}
      </div>
      <div class="actions">
        ${btn('exportSave', '导出云存档 JSON', 'sm')}
        ${btn('importSave', '导入云存档 JSON', 'sm')}
      </div>
      <div class="actions">
        ${btn('copySave', '复制存档码', 'sm')}
        ${btn('pasteSave', '粘贴恢复存档', 'sm')}
      </div>
    </div>
    <div class="panel"><h3>《世界书》时局记忆（供 AI 防失忆）</h3>${(s.worldBook || []).slice(0, 8).map(l => `<div class="entry hint">${esc(l)}</div>`).join('')}</div>
  </div>`;
}

function renderAll() {
  renderHeaderAndNav();
  $('field').hidden = page !== 0;
  $('page').hidden = page === 0;
  if (page === 0) { paintMap(); renderCityDrawer(); }
  else {
    $('page').innerHTML = [null, renderGovPage, renderMilPage, renderHrPage, renderDipPage, renderCouncilPage][page]();
    const pu = $('pickUnit');
    if (pu) pu.onchange = () => { unitPick = pu.value; renderAll(); };
  }
}

// --- 弹窗交互 ---
function openEventModal() {
  const evt = Stories.getTurnEvent(s);
  modal(`${evt.layer} · ${evt.title}`, `
    <div class="shenbao">
      <div class="shenbao-mast"><b>申 報 号 外</b><small>${esc(DB.formatDate(s.t))} · ${esc(evt.layer)}</small></div>
      <p style="font-size:13.5px;line-height:1.6">${esc(evt.desc)}</p>
    </div>
    <div class="stack">${evt.opts.map((o, i) => `
      <button class="card-btn" data-a="pickEvt|${i}">
        <b>${esc(o.label)}</b>
        <div class="hint" style="color:#8d2c1d;margin-top:3px">${esc(o.note)}</div>
      </button>`).join('')}
    </div>
    ${game.eventDone ? `<div class="line"></div>${badge('本季事件已裁定', 'ok')}` : ''}`);
}

function openReportModal() {
  const hls = game.highlights || [];
  modal('《申报》时局季报', `
    <div class="shenbao">
      <div class="shenbao-mast"><b>申 報</b><small>${esc(DB.formatDate(s.t))} · 最新时局总览</small></div>
      ${hls.length ? hls.map((h, i) => `<div class="hl-item" style="animation-delay:${i * 70}ms">${esc(h)}</div>`).join('') : '<p class="hint">各防区暂告平静，新令待发。</p>'}
    </div>
    <h3>详细公报</h3>
    ${(game.report || []).map(r => `<div class="entry">${esc(r)}</div>`).join('') || '<p class="hint">尚未结季，拍发本季电令并点击右上角【封令结季】即可推进时局。</p>'}
    <div class="actions">${btn('close', '返回舆图', 'primary')}</div>`);
}

function openReviewModal() {
  const b = Kernel.budget(s, me, game.orders);
  modal(`${DB.shortDate(s.t)} · 封令前复核`, `
    ${stats([['库藏银元', fmt(f.silver)], ['预计收入', fmt(b.income)], ['军饷支出', fmt(b.upkeep)], ['季余', fmt(f.silver + b.net)]])}
    <h3 style="margin-top:10px">已拟电令 · ${actionCount()}</h3>
    ${game.edits.map(t => `<div class="entry">${esc(t)}</div>`).join('')}
    ${game.orders.map((o, i) => `<div class="row entry"><span class="grow">${esc(describeOrder(o))}</span>${btn('delOrd|' + i, '撤销', 'sm')}</div>`).join('')}
    ${!actionCount() ? '<p class="hint">本季尚未下令。结季后各部留驻戒备，围城部队自动续攻。</p>' : ''}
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
  const rt = Kernel.roadBetween(o.from, o.to)?.[2];
  return `出兵${rt === 'rail' ? '(铁)' : rt === 'sea' ? '(海)' : ''} · ${siteName(o.from)}→${siteName(o.to)}（${(o.units || []).length}部）`;
}

function openMenuModal() {
  modal(`民国沙盘 v${APP_VERSION} · 中枢菜单`, `
    <h3>${esc(f.name)} · ${esc(DB.formatDate(s.t))}</h3>
    <p class="hint">无剧本限制：可随时切换 1925春（民国十四年）至 1945秋（民国三十四年）共 83 季任意开局。</p>
    <p class="hint" style="margin-top:4px">版本规范：当前 v${esc(APP_VERSION)}（内测）；正式上线 v1.0；局后反馈+Grill迭代升次版本（1.1）；大改升主版本（2.0）；局中阻断热修升小版本（1.0.1），存档自动向后兼容迁移。</p>
    <div class="actions">
      ${btn('newPick|' + s.t + '|' + me, '重选年份与势力', 'primary')}
      ${btn('report', '《申报》季报')}
    </div>
    <div class="actions">
      ${btn('exportSave', '导出云存档')}
      ${btn('importSave', '导入云存档')}
    </div>
    <div class="actions">
      ${btn('copySave', '复制存档码', 'sm')}
      ${btn('pasteSave', '粘贴恢复', 'sm')}
    </div>
    <div class="actions">
      ${btn('rollback', '回到上季封令前', '', game.previous ? '' : 'disabled')}
      ${btn('close', '继续统帅')}
    </div>`);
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
  const nbs = Kernel.neighbors(from);
  modal(`${siteName(from)} · 调兵出击`, `
    <div class="stack">
      <label>目标重镇：<select id="mDest" style="width:100%;margin-top:4px">${nbs.map(n => {
        const rt = Kernel.roadBetween(from, n)?.[2];
        return optHtml(n, `${siteName(n)}（${facName(ownerOf(n))} · ${rt === 'rail' ? '铁路省饷' : rt === 'sea' ? '航线' : '陆路'}）`, n === to);
      }).join('')}</select></label>
      <div>${myHere.map(u => {
        const dis = orderUsed(u.id) || u.muster_turn === s.t || s.sieges?.[from];
        const chk = !dis && (onlyUnit ? u.id === onlyUnit : myHere.length === 1 || u.id !== myHere[myHere.length - 1]);
        return `<label class="check"><input type="checkbox" name="mUnit" value="${u.id}" ${dis ? 'disabled' : (chk ? 'checked' : '')}><span class="grow">${esc(u.name)}（${fmt(u.soldiers)}人）</span>${badge(Rules.grade(u.xp))}</label>`;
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
    $('mEst').innerHTML = `${err ? `<span class="red">${esc(err)}</span>` : `预计季余银元 <b>${fmt(f.silver + b.net)}</b>${winP !== null ? ` · 野战估胜 <b>${pct(winP)}</b>` : ' · 友军调防'}`}`;
  };
  $('mDest').onchange = refresh;
  q('[name="mUnit"]').forEach(el => el.onchange = refresh);
  refresh();
}

function openDipModal(to) {
  const tgt = s.factions[to];
  if (!tgt) return;
  const acts = tgt.isForeign
    ? ['通电交好','采购外械','商请贷款','缔结停战']
    : ['通电交好','商请贷款','缔结停战','邀入统战','奉正朔附庸','密电策反'];
  const enemyPeople = !tgt.isForeign ? V(s.people).filter(p => p.alive && p.faction_id === to).sort((a, b) => a.loyalty - b.loyalty) : [];
  modal(`电报致 ${tgt.name}`, `
    <div class="stack">
      <div class="hint">当前友好度：${s.relations[me]?.[to] || 0}${tgt.isForeign ? ` · 可售军械：${esc(DB.factionsMeta[to].gear || '无')}` : ''}</div>
      <select id="dAct">${acts.map(a => optHtml(a, a)).join('')}</select>
      ${enemyPeople.length ? `<label id="subvertBox" hidden>策反目标：<select id="dPid" style="width:100%">${enemyPeople.map(p => optHtml(p.id, `${p.name}（${p.clique}·${p.ethos}·拥戴${p.loyalty}）`)).join('')}</select></label>` : ''}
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
    schema: 'wos-roc-save-v1', appVersion: APP_VERSION, s: res.state, orders: [], edits: [],
    report: nextReport, highlights: res.highlights, eventDone: false,
    startT: game.startT, previous: prev,
  });
  undoStack = [];
  closeModal();
  renderAll();
  openReportModal();
}

function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// 统一事件委托
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  const [act, a1, a2, a3] = el.dataset.a.split('|');

  if (act === 'close') return closeModal();
  if (act === 'go') { page = +a1; sub = 0; renderAll(); if (page === 0) centerMap(false); return; }
  if (act === 'sub') { sub = +a1; return renderAll(); }
  if (act === 'fold') { folded = !folded; return renderCityDrawer(); }
  if (act === 'expand') { expanded = !expanded; return renderCityDrawer(); }
  if (act === 'layer') { layer = (layer + 1) % 3; return paintMap(); }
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
    selected = f.capital || 'C43'; page = 0; closeModal(); renderAll(); centerMap(true);
    return toast(`已开启 ${DB.formatDate(s.t)} · ${f.name}`);
  }
  if (act === 'rollback' && game.previous) {
    setGame(game.previous); closeModal(); renderAll(); centerMap(false); return toast('已回退至上季封令前');
  }
  if (act === 'undo' && undoStack.length) {
    setGame(undoStack.pop()); renderAll(); return toast('已撤回上一步');
  }
  if (act === 'clearOrd') { checkpoint(); game.orders = []; saveLocal(); return openReviewModal(); }
  if (act === 'delOrd') { checkpoint(); game.orders.splice(+a1, 1); saveLocal(); renderAll(); return openReviewModal(); }
  if (act === 'faction') {
    const h = s.factions[a1];
    if (!h) return;
    const held = K(s.cities).filter(c => ownerOf(c) === a1);
    modal(h.name, `${stats([['城池', held.length], ['兵力', fmt(sumSoldiers(unitsAt(null, a1)))], ['民气', h.nationalism], ['友好', a1 === me ? '本方' : (s.relations[me]?.[a1] || 0)]])}
      <div class="hint" style="margin:8px 0">制度：${h.system}${h.footholdLost ? ' · 失尽据点（纯外交席）' : ''}</div>
      <div class="wrap">${held.map(c => btn('focus|' + c, siteName(c), 'sm')).join('')}</div>
      <div class="actions">${a1 !== me ? btn('dip|' + a1, '电报外交', 'primary') : btn('go|1', '政务院', 'primary')}</div>`);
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
  if (act === 'pacify') {
    checkpoint();
    const err = Rules.pacifyPerson(s, me, a1);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`拨饷安抚 ${s.people[a1].name}`);
    saveLocal(); renderAll(); return toast(`已安抚 ${s.people[a1].name}，拥戴度升至 ${s.people[a1].loyalty}`);
  }
  if (act === 'sys') {
    checkpoint();
    const err = Rules.changeSystem(s, me, a1);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`改组政治制度为【${a1}】`);
    saveLocal(); renderAll(); return toast(`已改组为【${a1}】`);
  }
  if (act === 'seat') {
    const cands = Rules.freePeople(s, me);
    modal(`委任 · ${a2}`, `<div class="stack">${cands.map(p => btn(`setPost|${a1}|${a2}|${p.id}`, `<b>${esc(p.name)}</b><span class="grow hint">${esc(p.clique)}·拥戴${p.loyalty}</span>${badge(p.kind)}`, 'unitrow')).join('') || '<p class="hint">暂无待任人员</p>'}${btn(`setPost|${a1}|${a2}|`, '留空 / 免职', 'sm')}</div>`);
    return;
  }
  if (act === 'setPost') {
    checkpoint();
    const err = Rules.setPost(s, me, a1, a2, a3 || null);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`任免 ${a2} → ${a3 ? s.people[a3].name : '空缺'}`);
    saveLocal(); closeModal(); renderAll(); return toast('委任已生效');
  }
  if (act === 'gear') {
    const u = s.units[a1];
    modal(`军械换装 · ${u.name}`, `<div class="stack">${Rules.GEAR_ITEMS.map(g => {
      const cap = Rules.gearCap(s, me, g);
      return btn(`setGear|${a1}|${a2}|${g}`, `<b>${g}</b><span class="grow hint">配额 ${cap} · ${fmt(Rules.gearCost(g))}银元</span>`, 'unitrow');
    }).join('')}${btn(`setGear|${a1}|${a2}|`, '卸下军械', 'sm')}</div>`);
    return;
  }
  if (act === 'setGear') {
    checkpoint();
    const err = Rules.equipUnit(s, me, a1, +a2, a3 || null);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`${s.units[a1].name}换装${a3 || '卸装'}`);
    saveLocal(); closeModal(); renderAll(); return toast(a3 ? `已换装【${a3}】` : '已卸装');
  }
  if (act === 'raise') {
    const cands = Rules.freePeople(s, me).filter(p => (p.slots?.将略 || 0) >= 1);
    const held = myCities().filter(c => !s.sieges?.[c]);
    if (!cands.length || !held.length) return toast('须有待任武将及未被围城池');
    modal('编练新军', `<div class="stack">
      <label>驻地：<select id="rCity" style="width:100%">${held.map(c => optHtml(c, siteName(c), c === a1)).join('')}</select></label>
      <label>主官：<select id="rPid" style="width:100%">${cands.map(p => optHtml(p.id, `${p.name}（将略${p.slots.将略}·${p.clique}）`)).join('')}</select></label>
      <label>编制：<select id="rCap" style="width:100%">${optHtml(5000, '独立旅 · 5,000人（2,100银元）')}${optHtml(10000, '步兵师 · 10,000人（4,200银元）')}</select></label>
      <div class="actions">${btn('raiseOK', '下达编练令', 'primary')}</div>
    </div>`);
    return;
  }
  if (act === 'raiseOK') {
    checkpoint();
    const cap = +$('rCap').value;
    const err = Rules.raiseUnit(s, me, $('rCity').value, $('rPid').value, cap, cap);
    if (err) { undoStack.pop(); return toast(err); }
    game.edits.push(`编练${siteName($('rCity').value)}${cap === 10000 ? '步兵师' : '独立旅'}`);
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
    saveLocal(); renderAll(); return toast('独立通电已入本季电令，结季即生效');
  }
  if (act === 'adopt') {
    const p = Council.plans(s)[+a1];
    if (!p) return;
    checkpoint();
    for (const op of p.ops) {
      if (op.kind === 'reform') Rules.reformCity(s, me, op.city, op.action);
      if (op.kind === 'pacify') Rules.pacifyPerson(s, me, op.pid);
    }
    for (const o of p.orders) {
      if (!Kernel.validate(s, me, o, game.orders)) game.orders.push(o);
    }
    game.edits.push(`采纳${p.title}`);
    saveLocal(); renderAll(); return toast(`已采纳【${p.title}】`);
  }
  if (act === 'askLocal') { questionText = $('qInput')?.value || ''; renderAll(); return toast('参谋已更新答议'); }
  if (act === 'commit') return doCommit({});
  if (act === 'exportSave') {
    downloadJson(game, `WOS民国_v${APP_VERSION}_${f.short}_${DB.shortDate(s.t)}.json`);
    return toast('已导出标准云存档，可上传至 Google Drive');
  }
  if (act === 'copySave') {
    const txt = JSON.stringify(game);
    const done = () => toast('存档码已复制，可粘贴到云文档或跨端恢复');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(txt).then(done).catch(() => {
        modal('复制存档码', `<p class="hint">当前预览框禁用自动剪贴板，请全选复制下方存档文本：</p><textarea rows="8" readonly onclick="this.select()">${esc(txt)}</textarea><div class="actions">${btn('close', '关闭', 'primary')}</div>`);
      });
    } else {
      modal('复制存档码', `<p class="hint">请全选复制下方存档文本：</p><textarea rows="8" readonly onclick="this.select()">${esc(txt)}</textarea><div class="actions">${btn('close', '关闭', 'primary')}</div>`);
    }
    return;
  }
  if (act === 'pasteSave') {
    modal('粘贴恢复存档', `<div class="stack"><p class="hint">粘贴之前复制或下载的 JSON 存档文本（自动向后兼容小版本迁移）：</p><textarea id="pasteBox" rows="8" placeholder='{"schema":"wos-roc-save-v1",...}'></textarea><div class="actions">${btn('pasteSaveOK', '恢复进度', 'primary')}</div></div>`);
    return;
  }
  if (act === 'pasteSaveOK') {
    try {
      const migrated = migrateSave(JSON.parse($('pasteBox').value.trim()));
      if (!migrated) throw new Error();
      setGame(migrated); closeModal(); renderAll(); centerMap(true);
      return toast(`存档已迁移并恢复至 v${APP_VERSION}`);
    } catch { return toast('存档文本格式无效'); }
  }
  if (act === 'exportPack') {
    downloadJson(Council.exportSubagentPack(s), `WOS民国_v${APP_VERSION}_Subagent任务包_${DB.shortDate(s.t)}.json`);
    return toast('已导出多势力独立 Subagent 任务包 JSON');
  }
  if (act === 'importSave') return $('upload').click();
  if (act === 'importOverrides') return $('uploadOverrides').click();
  if (act === 'connectGw') {
    modal('外接并发 Subagent 网关', `<div class="stack">
      <p class="hint">连接随源码包提供的 gateway.py（支持 OpenAI / Gemini / DeepSeek 兼容接口），每势力并发独立思考。</p>
      <input id="gwUrl" placeholder="https://你的网关地址" value="${esc(gatewayUrl)}">
      <input id="gwTok" type="password" placeholder="会话口令（仅留内存）" value="${esc(gatewayToken)}">
      <div class="actions">${btn('saveGw', '保存并启用', 'primary')}</div>
    </div>`);
    return;
  }
  if (act === 'saveGw') {
    gatewayUrl = $('gwUrl').value.trim().replace(/\/+$/, '');
    gatewayToken = $('gwTok').value.trim();
    closeModal(); renderAll(); return toast(gatewayUrl ? '已配置外接网关，结季时可启用并发 Subagent' : '已切回离线本地推演');
  }
  if (act === 'commitGw') {
    if (!gatewayUrl) return toast('请先配置网关');
    const targets = K(s.factions).filter(fid => fid !== me && !s.factions[fid].eliminated);
    modal('正在并发调用独立 Subagent', `<p id="gwProg">已完成 0 / ${targets.length}</p>`);
    let done = 0; const ov = {};
    Promise.all(targets.map(async fid => {
      try {
        const res = await fetch(`${gatewayUrl}/advice`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gatewayToken}` },
          body: JSON.stringify({ mode: s.factions[fid].isForeign && (s.factions[fid].offmapOnly || s.factions[fid].footholdLost) ? 'foreign' : 'plan', view: Council.viewOf(s, fid) }),
        });
        if (res.ok) { const j = await res.json(); if (Array.isArray(j.orders)) ov[fid] = j.orders; }
      } catch { /* fallback to local doctrine AI */ }
      done++; if ($('gwProg')) $('gwProg').textContent = `已完成 ${done} / ${targets.length}`;
    })).then(() => doCommit(ov, `独立 Subagent 返回 ${K(ov).length}/${targets.length} 方`));
  }
});

$('upload').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const migrated = migrateSave(JSON.parse(await file.text()));
    if (!migrated) throw new Error();
    setGame(migrated); closeModal(); renderAll(); centerMap(true); toast(`云存档已迁移并恢复至 v${APP_VERSION}`);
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

// 初始化渲染与地图居中
renderAll();
setTimeout(() => centerMap(true), 40);
})();
