/* WOS-ROC v3.0 · 民国无双式精简高清前端
   特点：零冗长弹窗、单手大拇指触控、红色呼吸环点城即打、六格三翼全屏手动回合战斗。 */
(() => {
'use strict';

const D = () => globalThis.V3Data;
const E = () => globalThis.V3Engine;
const DB = () => globalThis.DB;
const ART = () => globalThis.Art;
const SAVE_KEY = 'wos.roc.save.v3';

const UI = {
  state: null,
  tab: 'map',
  pickedStartFid: 'S_KMT',
  selectedCityId: null,
  mapBuilt: false,
  mapScale: 0.62,
  mapX: 0,
  mapY: 0,
  battle: null,
  battleCmd: 'assault', // assault | shoot
  battleBusy: false,
  formationDraft: null, // { cityId, defFid, form, pickedGid }
  toastTimer: null,
  lastFloatHits: [],
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, ms = 2200) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  clearTimeout(UI.toastTimer);
  root.innerHTML = `<div class="toast">${esc(msg)}</div>`;
  UI.toastTimer = setTimeout(() => { root.innerHTML = ''; }, ms);
}

function saveGame() {
  if (!UI.state) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(UI.state)); } catch (_) {}
}

function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && obj.schema === D().SAVE_SCHEMA && obj.cities && obj.factions) return obj;
  } catch (_) {}
  return null;
}

function portraitHTML(g) {
  if (!g) return '';
  const meta = DB().peopleMeta[g.id] || { id: g.id, name: g.name, kind: g.kind || '武' };
  const facColor = UI.state?.factions[g.factionId]?.color || '#3c5a52';
  const svgFallback = ART().personSVG ? ART().personSVG(meta, facColor) : `<div style="padding:8px;font-weight:900">${esc(g.name[0])}</div>`;
  if (DB().imgP.has(g.id)) {
    return `<div style="position:relative;width:100%;height:100%;">${svgFallback}<img src="${esc(DB().IMG_BASE)}p/${esc(g.id)}.webp" alt="${esc(g.name)}" loading="lazy" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 15%;" onerror="this.remove()"></div>`;
  }
  return svgFallback;
}

function cityBannerHTML(city) {
  const color = UI.state?.factions[city.owner]?.color || '#22453d';
  const meta = DB().sites[city.id] || { id: city.id, name: city.name, tags: city.tags };
  const svgFallback = ART().citySVG ? ART().citySVG(meta, color) : '';
  if (DB().imgC.has(city.id)) {
    return `<div style="position:relative;width:100%;height:100%;">${svgFallback}<img src="${esc(DB().IMG_BASE)}c/${esc(city.id)}.webp" alt="${esc(city.name)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;" onerror="this.remove()"></div>`;
  }
  return svgFallback;
}

function unitBadgeClass(ut) {
  if (ut === 'artillery') return 'art';
  if (ut === 'cavalry') return 'cav';
  if (ut === 'armored' || ut === 'tank') return 'arm';
  return '';
}

// ─── 开局势力选择页 ───────────────────────────────────────────
function renderStartScreen() {
  const el = document.getElementById('start-screen');
  const tmp = D().buildScenario1925('S_KMT', 19250101);
  const fList = Object.values(tmp.factions)
    .filter(f => !f.isForeign)
    .sort((a, b) => {
      if (a.id === 'S_KMT') return -1;
      if (b.id === 'S_KMT') return 1;
      return E().factionCities(tmp, b.id).length - E().factionCities(tmp, a.id).length;
    });

  const diffLabel = fid => {
    if (fid === 'S_KMT') return ['北伐主角', 'hot'];
    if (['S_SUN', 'S_ZHI', 'S_FENG'].includes(fid)) return ['雄厚', 'easy'];
    if (['S_JIN', 'S_GMJ', 'S_MA'].includes(fid)) return ['稳健', ''];
    return ['挑战', 'hot'];
  };

  el.innerHTML = `
    <div class="start-hero">
      <div class="start-badge">WORLD OS · 民国沙盘 v${esc(D().APP_VERSION)}</div>
      <h1 class="start-title">民国无双 · 北伐风云</h1>
      <p class="start-sub">1925年1月 · AP行动点 · 政体改革 · 六格三翼回合战斗</p>
    </div>
    <div class="fac-list" id="start-fac-list">
      ${fList.map(f => {
        const cCount = E().factionCities(tmp, f.id).length;
        const gCount = f.generals.length;
        const capName = tmp.cities[f.capital]?.name || '';
        const [dTxt, dCls] = diffLabel(f.id);
        const sel = f.id === UI.pickedStartFid ? 'selected' : '';
        return `
          <button type="button" class="fac-card ${sel}" data-fid="${esc(f.id)}">
            <div class="fac-seal" style="background:${esc(f.color)}">${esc(f.short[0] || f.name[0])}</div>
            <div class="fac-card-body">
              <div class="fac-card-top">
                <span class="fac-card-name">${esc(f.name)}</span>
                <span class="fac-diff ${dCls}">${esc(dTxt)}</span>
              </div>
              <div class="fac-card-meta">都城：${esc(capName)} · ${cCount}城 · 现役${gCount}部 · 资金${f.funds}</div>
            </div>
          </button>`;
      }).join('')}
    </div>
    <div class="start-footer">
      <button type="button" id="btn-start-game" class="btn-primary">开始北伐（${esc(tmp.factions[UI.pickedStartFid]?.name || '国民政府')}）</button>
    </div>
  `;
  el.classList.remove('hidden');

  el.querySelectorAll('.fac-card').forEach(btn => {
    btn.addEventListener('click', () => {
      UI.pickedStartFid = btn.dataset.fid;
      renderStartScreen();
    });
  });

  document.getElementById('btn-start-game').addEventListener('click', () => {
    const s = D().buildScenario1925(UI.pickedStartFid, Date.now() & 0xffffff);
    const st = E().calcStats(s, s.playerFid);
    s.factions[s.playerFid].ap = st.maxAp;
    s.factions[s.playerFid].maxAp = st.maxAp;
    UI.state = s;
    UI.tab = 'map';
    UI.mapBuilt = false;
    saveGame();
    el.classList.add('hidden');
    renderAll();
    centerMapOnCity(s.factions[s.playerFid].capital, 0.85);
    showToast(`开局：${s.factions[s.playerFid].name}，点击红色呼吸环邻城即可出兵！`, 2800);
  });
}

// ─── 顶部精简状态栏 ───────────────────────────────────────────
function renderTopbar() {
  const s = UI.state;
  if (!s) return;
  const fac = s.factions[s.playerFid];
  const st = E().calcStats(s, s.playerFid);
  fac.maxAp = st.maxAp;
  const pipsMax = Math.min(10, Math.max(st.maxAp, fac.ap));
  const pips = Array.from({ length: pipsMax }, (_, i) => `<i class="ap-pip ${i < fac.ap ? 'on' : ''}"></i>`).join('');
  const netCls = st.net >= 0 ? 'pos' : 'neg';
  const netStr = st.net >= 0 ? `+${st.net}` : `${st.net}`;

  document.getElementById('topbar').innerHTML = `
    <div class="topbar-row1">
      <div class="tb-fac">
        <div class="tb-seal" style="background:${esc(fac.color)}">${esc(fac.short[0] || fac.name[0])}</div>
        <div class="tb-title-wrap">
          <div class="tb-fac-name">${esc(fac.name)} · ${st.cities}城</div>
          <div class="tb-date">${esc(D().formatDateV3(s.turn))}</div>
        </div>
      </div>
      <div class="tb-right-btns">
        <button type="button" class="tb-icon-btn" id="btn-menu" title="菜单与手册">≡</button>
        <button type="button" class="tb-end-btn" id="btn-end-turn">回合结束</button>
      </div>
    </div>
    <div class="topbar-row2">
      <div class="ap-pill">
        <span class="ap-label">AP</span>
        <span class="ap-pips">${pips}</span>
        <span class="ap-num">${fac.ap}/${st.maxAp}</span>
      </div>
      <div class="tb-stats">
        <div class="tb-stat"><span>资金</span>${fac.funds} <b class="${netCls}">(${netStr})</b></div>
        <div class="tb-stat"><span>补给</span>${st.supplyUsed}/${st.supplyMax}</div>
      </div>
    </div>
  `;

  document.getElementById('btn-menu').addEventListener('click', openMenuModal);
  document.getElementById('btn-end-turn').addEventListener('click', () => {
    const res = E().endTurn(UI.state);
    saveGame();
    renderAll();
    showToast(res.msg, 2300);
    if (UI.state.winner) openWinnerModal();
  });
}

// ─── 舆图渲染（高清矢量图 + 平移缩放 + 红环可攻敌城） ──────────
function ensureMapDOM() {
  const pane = document.getElementById('tab-map');
  if (UI.mapBuilt && pane.querySelector('#map-svg-layer')) return;
  UI.mapBuilt = true;
  pane.innerHTML = `
    <div class="map-hint-bar">
      <div class="map-chip" id="map-hint-chip">红圈为可攻敌城 · 点城操作</div>
      <button type="button" class="map-chip" id="btn-map-home">回都城</button>
    </div>
    <div class="map-viewport" id="map-viewport">
      <div class="map-stage" id="map-stage">
        <div id="map-atlas-base">${DB().atlas}</div>
        <svg id="map-svg-layer" width="${DB().atlasW}" height="${DB().atlasH}" viewBox="0 0 ${DB().atlasW} ${DB().atlasH}" style="position:absolute;inset:0;"></svg>
      </div>
    </div>
    <div class="map-log-pill" id="map-log-pill"></div>
    <div class="map-zoom-controls">
      <button type="button" class="map-z-btn" id="btn-z-in">＋</button>
      <button type="button" class="map-z-btn" id="btn-z-out">－</button>
    </div>
  `;

  const stage = document.getElementById('map-stage');
  stage.style.width = `${DB().atlasW}px`;
  stage.style.height = `${DB().atlasH}px`;

  document.getElementById('btn-z-in').addEventListener('click', () => zoomMap(1.25));
  document.getElementById('btn-z-out').addEventListener('click', () => zoomMap(0.8));
  document.getElementById('btn-map-home').addEventListener('click', () => {
    const cap = UI.state?.factions[UI.state.playerFid]?.capital;
    if (cap) centerMapOnCity(cap, 0.9);
  });

  bindMapPanZoom(document.getElementById('map-viewport'));
}

function mapMinScale(vp) {
  if (!vp) return 0.5;
  const r = vp.getBoundingClientRect();
  if (!r.width || !r.height) return 0.72;
  return Math.max(r.width / DB().atlasW, r.height / DB().atlasH);
}

function clampMapTransform() {
  const vp = document.getElementById('map-viewport');
  if (!vp) return;
  const r = vp.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const minS = mapMinScale(vp);
  UI.mapScale = Math.max(minS, Math.min(2.2, UI.mapScale));
  const w = DB().atlasW * UI.mapScale;
  const h = DB().atlasH * UI.mapScale;
  const minX = Math.min(0, r.width - w);
  const minY = Math.min(0, r.height - h);
  UI.mapX = Math.max(minX, Math.min(0, UI.mapX));
  UI.mapY = Math.max(minY, Math.min(0, UI.mapY));
}

function applyMapTransform() {
  const stage = document.getElementById('map-stage');
  if (!stage) return;
  clampMapTransform();
  stage.style.transform = `translate3d(${UI.mapX}px, ${UI.mapY}px, 0) scale(${UI.mapScale})`;
}

function zoomMap(factor) {
  const vp = document.getElementById('map-viewport');
  if (!vp) return;
  const rect = vp.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  const oldS = UI.mapScale;
  const newS = Math.max(mapMinScale(vp), Math.min(2.2, oldS * factor));
  UI.mapX = cx - (cx - UI.mapX) * (newS / oldS);
  UI.mapY = cy - (cy - UI.mapY) * (newS / oldS);
  UI.mapScale = newS;
  applyMapTransform();
}

function centerMapOnCity(cid, scale = 0.92) {
  const vp = document.getElementById('map-viewport');
  const site = DB().sites[cid];
  if (!vp || !site) return;
  const rect = vp.getBoundingClientRect();
  UI.mapScale = Math.max(mapMinScale(vp), scale);
  UI.mapX = rect.width / 2 - site.x * UI.mapScale;
  UI.mapY = rect.height / 2 - site.y * UI.mapScale;
  applyMapTransform();
}

function bindMapPanZoom(vp) {
  let dragging = false;
  let moved = false;
  let sx = 0, sy = 0, bx = 0, by = 0;
  let pinchDist = 0, pinchScale = 1, pinchMid = null;

  vp.addEventListener('pointerdown', e => {
    if (e.target.closest('.map-node')) return;
    dragging = true; moved = false;
    sx = e.clientX; sy = e.clientY; bx = UI.mapX; by = UI.mapY;
    vp.setPointerCapture?.(e.pointerId);
  });
  vp.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.hypot(dx, dy) > 4) moved = true;
    if (moved) {
      UI.mapX = bx + dx;
      UI.mapY = by + dy;
      applyMapTransform();
    }
  });
  vp.addEventListener('pointerup', () => { dragging = false; });
  vp.addEventListener('pointercancel', () => { dragging = false; });

  vp.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      dragging = false;
      const [t1, t2] = e.touches;
      pinchDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      pinchScale = UI.mapScale;
      const rect = vp.getBoundingClientRect();
      pinchMid = { x: (t1.clientX + t2.clientX) / 2 - rect.left, y: (t1.clientY + t2.clientY) / 2 - rect.top };
    }
  }, { passive: true });
  vp.addEventListener('touchmove', e => {
    if (e.touches.length === 2 && pinchDist > 0) {
      const [t1, t2] = e.touches;
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const oldS = UI.mapScale;
      const newS = Math.max(0.36, Math.min(2.2, pinchScale * (dist / pinchDist)));
      UI.mapX = pinchMid.x - (pinchMid.x - UI.mapX) * (newS / oldS);
      UI.mapY = pinchMid.y - (pinchMid.y - UI.mapY) * (newS / oldS);
      UI.mapScale = newS;
      applyMapTransform();
    }
  }, { passive: true });
  vp.addEventListener('touchend', e => {
    if (e.touches.length < 2) pinchDist = 0;
  }, { passive: true });
}

function renderMap() {
  ensureMapDOM();
  const s = UI.state;
  if (!s) return;
  const svg = document.getElementById('map-svg-layer');
  const atkSet = new Set(E().attackableTargets(s, s.playerFid));
  const ownSet = new Set(E().factionCities(s, s.playerFid).map(c => c.id));

  // 路网线
  const roadLines = DB().roads.map(([a, b, type]) => {
    const sa = DB().sites[a], sb = DB().sites[b];
    if (!sa || !sb) return '';
    const isFront = (ownSet.has(a) && atkSet.has(b)) || (ownSet.has(b) && atkSet.has(a));
    if (isFront) {
      return `<line x1="${sa.x}" y1="${sa.y}" x2="${sb.x}" y2="${sb.y}" stroke="#c93628" stroke-width="2.8" stroke-dasharray="5 3" opacity="0.82"/>`;
    }
    if (type === 'sea') {
      return `<line x1="${sa.x}" y1="${sa.y}" x2="${sb.x}" y2="${sb.y}" stroke="#4e798c" stroke-width="1.3" stroke-dasharray="4 4" opacity="0.55"/>`;
    }
    return `<line x1="${sa.x}" y1="${sa.y}" x2="${sb.x}" y2="${sb.y}" stroke="${type === 'rail' ? '#514436' : '#857762'}" stroke-width="${type === 'rail' ? '2.1' : '1.3'}" opacity="0.48"/>`;
  }).join('');

  // 据点节点
  const nodes = Object.values(s.cities).map(c => {
    const meta = DB().sites[c.id];
    if (!meta) return '';
    const fac = s.factions[c.owner];
    const color = fac?.color || '#777';
    const isOwn = c.owner === s.playerFid;
    const isAtk = atkSet.has(c.id);
    const isCap = fac?.capital === c.id;
    const r = isCap ? 10.5 : c.isHub ? 8.5 : 6.8;
    const lx = meta.x + (meta.dx || 0);
    const ly = meta.y + (meta.dy || (r + 12));
    const fortMark = c.buildings.includes('fort') ? `<circle cx="${meta.x}" cy="${meta.y}" r="${r + 4}" fill="none" stroke="#1f201c" stroke-width="1.8" stroke-dasharray="3 2"/>` : '';
    const pulse = isAtk ? `<circle class="atk-pulse" cx="${meta.x}" cy="${meta.y}" r="${r + 5}" fill="none" stroke="#e03a2b" stroke-width="3"/>` : '';
    const ownRing = isOwn ? `<circle cx="${meta.x}" cy="${meta.y}" r="${r + 3.2}" fill="none" stroke="#f6c95e" stroke-width="2.2"/>` : '';

    return `
      <g class="map-node" data-cid="${esc(c.id)}">
        ${pulse}${ownRing}${fortMark}
        <circle cx="${meta.x}" cy="${meta.y}" r="${r + 9}" fill="transparent"/>
        <circle cx="${meta.x}" cy="${meta.y}" r="${r}" fill="${esc(color)}" stroke="#fcf7ea" stroke-width="2"/>
        ${isCap ? `<circle cx="${meta.x}" cy="${meta.y}" r="3.2" fill="#ffe180"/>` : ''}
        <text class="map-label" x="${lx}" y="${ly}" text-anchor="middle" font-size="${isOwn || isAtk || isCap ? 12.5 : 10.5}" fill="${isAtk ? '#a82216' : '#1f201c'}">${esc(c.name)}</text>
      </g>`;
  }).join('');

  svg.innerHTML = `<g>${roadLines}</g><g>${nodes}</g>`;
  svg.querySelectorAll('.map-node').forEach(node => {
    node.addEventListener('click', e => {
      e.stopPropagation();
      openCitySheet(node.dataset.cid);
    });
  });

  const logPill = document.getElementById('map-log-pill');
  if (logPill) logPill.textContent = s.logs[0] || '';
  const hint = document.getElementById('map-hint-chip');
  if (hint) hint.textContent = `红圈可攻城：${atkSet.size} 座 · 点城操作`;
  applyMapTransform();
}

// ─── 据点底部抽屉（投资/治安/建设/征兵/出兵） ──────────────────
function openCitySheet(cid) {
  const s = UI.state;
  const city = s.cities[cid];
  if (!city) return;
  UI.selectedCityId = cid;
  const fac = s.factions[city.owner];
  const isOwn = city.owner === s.playerFid;
  const atkSet = new Set(E().attackableTargets(s, s.playerFid));
  const canAtk = !isOwn && atkSet.has(cid);
  const st = E().calcStats(s, s.playerFid);
  const maxS = E().cityMaxSecurity(city);

  const slotsHtml = isOwn ? `
    <div style="font-size:12px;font-weight:800;color:var(--ink-muted);margin-bottom:5px;">
      据点设施（${city.buildings.length}/${st.maxSlots}格，点已建设施可拆除）
    </div>
    <div class="bldg-slots ${st.maxSlots >= 4 ? 'cols-4' : ''}">
      ${Array.from({ length: st.maxSlots }, (_, i) => {
        const bId = city.buildings[i];
        if (!bId) return `<button type="button" class="bldg-slot" data-open-build="1">＋ 建设</button>`;
        const b = D().BUILDINGS[bId];
        return `<button type="button" class="bldg-slot built" data-demo-idx="${i}">${esc(b?.name || bId)}</button>`;
      }).join('')}
    </div>` : `
    <div style="font-size:12px;font-weight:800;color:var(--ink-muted);margin-bottom:5px;">敌方防御与设施</div>
    <div class="bldg-slots">
      ${city.buildings.length ? city.buildings.map(bId => `<div class="bldg-slot built">${esc(D().BUILDINGS[bId]?.name || bId)}</div>`).join('') : `<div class="bldg-slot">无特殊设施</div>`}
    </div>`;

  const garrison = (fac?.generals || []).filter(id => s.generals[id]?.assignedCity === cid).length;

  const actionsHtml = isOwn ? `
    <div class="action-grid">
      <button type="button" class="action-tile" id="act-invest">
        <strong>投资商业</strong><span>1 AP · 资金40（+${1 + (city.buildings.includes('road') ? 1 : 0) + (st.investBonus || 0)}）</span>
      </button>
      <button type="button" class="action-tile" id="act-sec">
        <strong>整顿治安</strong><span>1 AP · 资金25（+20%）</span>
      </button>
      <button type="button" class="action-tile" id="act-build">
        <strong>建设设施</strong><span>1 AP · 空位 ${Math.max(0, st.maxSlots - city.buildings.length)} 格</span>
      </button>
      <button type="button" class="action-tile" id="act-recruit">
        <strong>征募部队</strong><span>1 AP · 兵种 ${E().availableUnitTypesInCity(city).length} 种</span>
      </button>
    </div>` : `
    <div class="action-grid">
      ${canAtk ? `
        <button type="button" class="action-tile war" id="act-attack" style="grid-column:span 2;">
          <strong>出兵进攻 ${esc(city.name)}</strong><span>1 AP · 六格三翼手动回合战${city.buildings.includes('fort') ? '（含防御工事！）' : ''}</span>
        </button>` : `
        <div class="empty-note" style="grid-column:span 2;padding:8px 0;">未与我方据点接壤，暂无法直接进攻</div>`}
      <button type="button" class="action-tile" id="act-diplo" style="grid-column:span 2;">
        <strong>前往外交（${esc(fac?.name || '中立')}）</strong><span>当前状态：${s.factions[s.playerFid].wars[city.owner] ? '交战中' : s.factions[s.playerFid].allies[city.owner] ? '同盟' : `关系 ${s.factions[s.playerFid].relations[city.owner] || 0}`}</span>
      </button>
    </div>`;

  const root = document.getElementById('sheet-root');
  root.innerHTML = `
    <div class="sheet-backdrop" id="city-sheet-bg">
      <div class="sheet">
        <div class="sheet-handle"></div>
        <div class="sheet-banner">
          ${cityBannerHTML(city)}
          <div class="sheet-banner-scrim">
            <div>
              <div class="sheet-city-title">${esc(city.name)}</div>
              <div class="sheet-city-sub">${esc(fac?.name || '')} · ${esc(D().TERRAIN_LABEL[city.terrain] || city.terrain)} ${city.tags.length ? '· ' + esc(city.tags.slice(0,2).join('/')) : ''}</div>
            </div>
            <div class="sheet-city-sub">驻军 ${garrison} 部</div>
          </div>
          <button type="button" class="sheet-close" id="city-sheet-close">×</button>
        </div>
        <div class="sheet-body">
          <div class="stat-strip">
            <div class="stat-box"><div class="stat-box-k">商业</div><div class="stat-box-v">${city.trade}/12</div></div>
            <div class="stat-box"><div class="stat-box-k">治安</div><div class="stat-box-v">${city.security}%</div></div>
            <div class="stat-box"><div class="stat-box-k">补给</div><div class="stat-box-v">${city.supplyMax}</div></div>
            <div class="stat-box"><div class="stat-box-k">政治力</div><div class="stat-box-v">${city.pol}${fac?.capital === cid ? '×2' : ''}</div></div>
          </div>
          ${city.security < maxS && isOwn && city.security < 55 ? `<div style="font-size:11.5px;color:var(--crimson);margin-bottom:8px;font-weight:700;">提示：治安偏低会影响税收，建议整顿治安。</div>` : ''}
          ${slotsHtml}
          ${actionsHtml}
        </div>
      </div>
    </div>
  `;

  const close = () => { root.innerHTML = ''; };
  document.getElementById('city-sheet-close').addEventListener('click', close);
  document.getElementById('city-sheet-bg').addEventListener('click', e => { if (e.target.id === 'city-sheet-bg') close(); });

  if (isOwn) {
    document.getElementById('act-invest').addEventListener('click', () => {
      const r = E().doInvest(s, s.playerFid, cid);
      showToast(r.msg); saveGame(); renderTopbar(); renderMap(); if (r.ok) openCitySheet(cid);
    });
    document.getElementById('act-sec').addEventListener('click', () => {
      const r = E().doSecurity(s, s.playerFid, cid);
      showToast(r.msg); saveGame(); renderTopbar(); renderMap(); if (r.ok) openCitySheet(cid);
    });
    document.getElementById('act-build').addEventListener('click', () => openBuildModal(cid));
    document.getElementById('act-recruit').addEventListener('click', () => openRecruitModal(cid));
    root.querySelectorAll('[data-open-build]').forEach(b => b.addEventListener('click', () => openBuildModal(cid)));
    root.querySelectorAll('[data-demo-idx]').forEach(b => b.addEventListener('click', () => {
      const idx = Number(b.dataset.demoIdx);
      const bName = D().BUILDINGS[city.buildings[idx]]?.name || '';
      if (!confirm(`确定拆除【${bName}】以腾出栏位？`)) return;
      const r = E().demolishStructure(s, s.playerFid, cid, idx);
      showToast(r.msg); saveGame(); renderTopbar(); renderMap(); openCitySheet(cid);
    }));
  } else {
    document.getElementById('act-attack')?.addEventListener('click', () => {
      if (s.factions[s.playerFid].ap < 1) { showToast('行动点不足，请先结束回合'); return; }
      const ready = s.factions[s.playerFid].generals.filter(id => s.generals[id]?.hp > 0);
      if (!ready.length) { showToast('无可用出战部队'); return; }
      close();
      openFormationModal(cid, city.owner);
    });
    document.getElementById('act-diplo')?.addEventListener('click', () => {
      close();
      switchTab('pol');
    });
  }
}

function openBuildModal(cid) {
  const s = UI.state;
  const city = s.cities[cid];
  const st = E().calcStats(s, s.playerFid);
  const root = document.getElementById('modal-root');
  const rows = Object.values(D().BUILDINGS).map(b => {
    const chk = E().canBuildInCity(s, s.playerFid, cid, b.id);
    const cost = Math.round(b.cost * (st.costMult || 1));
    return `
      <div class="diplo-row">
        <div style="min-width:0;flex:1;">
          <div class="diplo-name">${esc(b.name)} <small style="color:var(--gold);font-weight:700;">资金${cost}</small></div>
          <div class="diplo-sub">${esc(b.desc)}${!chk.ok ? ` · <span style="color:var(--crimson)">${esc(chk.msg)}</span>` : ''}</div>
        </div>
        <button type="button" class="pill-btn" data-build-id="${esc(b.id)}" ${chk.ok ? '' : 'disabled'}>建造</button>
      </div>`;
  }).join('');

  root.innerHTML = `
    <div class="modal-backdrop" id="build-bg">
      <div class="modal-box">
        <div class="modal-head">
          <h3 class="modal-title">${esc(city.name)} · 建设设施（${city.buildings.length}/${st.maxSlots}）</h3>
          <button type="button" class="mini-btn" id="build-close">关闭</button>
        </div>
        <div class="modal-body">${rows}</div>
      </div>
    </div>`;

  const close = () => { root.innerHTML = ''; };
  document.getElementById('build-close').addEventListener('click', close);
  document.getElementById('build-bg').addEventListener('click', e => { if (e.target.id === 'build-bg') close(); });
  root.querySelectorAll('[data-build-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      const r = E().buildStructure(s, s.playerFid, cid, btn.dataset.buildId);
      showToast(r.msg);
      if (r.ok) { saveGame(); close(); renderTopbar(); renderMap(); openCitySheet(cid); }
    });
  });
}

function openRecruitModal(cid) {
  const s = UI.state;
  const fac = s.factions[s.playerFid];
  const city = s.cities[cid];
  const st = E().calcStats(s, s.playerFid);
  const availTypes = E().availableUnitTypesInCity(city);
  const poolIds = [...fac.pool.slice(0, 12), ...s.globalPool.slice(0, 8)];
  let selectedType = availTypes.includes('infantry') ? 'infantry' : availTypes[0];

  const render = () => {
    const root = document.getElementById('modal-root');
    const typeBtns = Object.values(D().UNIT_TYPES).map(ut => {
      const ok = availTypes.includes(ut.id);
      const cost = Math.round(ut.cost * (st.recruitMult || 1));
      return `<button type="button" class="mini-btn ${selectedType === ut.id ? 'accent' : ''}" data-ut="${esc(ut.id)}" ${ok ? '' : 'disabled'}>${esc(ut.name)} ${cost}${ok ? '' : ' (缺设施)'}</button>`;
    }).join('');

    const poolHtml = poolIds.length ? poolIds.map(pid => {
      const g = s.generals[pid];
      if (!g) return '';
      const from = fac.pool.includes(pid) ? '本系' : '在野';
      return `
        <div class="diplo-row">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
            <div class="gen-portrait" style="width:40px;height:50px;">${portraitHTML(g)}</div>
            <div style="min-width:0;">
              <div class="diplo-name">${esc(g.name)} <small style="color:var(--jade)">[${from}]</small></div>
              <div class="diplo-sub">${esc(g.kind)} · 技：${g.skills.map(k => D().SKILL_DEFS[k]?.name || k).join('/') || '无'}</div>
            </div>
          </div>
          <button type="button" class="pill-btn" data-pid="${esc(pid)}">招募</button>
        </div>`;
    }).join('') : `<div class="empty-note">暂无待召将领</div>`;

    root.innerHTML = `
      <div class="modal-backdrop" id="rec-bg">
        <div class="modal-box">
          <div class="modal-head">
            <h3 class="modal-title">${esc(city.name)} · 征募部队（1 AP）</h3>
            <button type="button" class="mini-btn" id="rec-close">关闭</button>
          </div>
          <div class="modal-body">
            <div style="font-size:12px;font-weight:800;color:var(--ink-muted);margin-bottom:6px;">① 选择兵种</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">${typeBtns}</div>
            <div style="font-size:12px;font-weight:800;color:var(--ink-muted);margin-bottom:4px;">② 选择将领</div>
            ${poolHtml}
          </div>
        </div>
      </div>`;

    const close = () => { root.innerHTML = ''; };
    document.getElementById('rec-close').addEventListener('click', close);
    document.getElementById('rec-bg').addEventListener('click', e => { if (e.target.id === 'rec-bg') close(); });
    root.querySelectorAll('[data-ut]').forEach(btn => btn.addEventListener('click', () => {
      selectedType = btn.dataset.ut; render();
    }));
    root.querySelectorAll('[data-pid]').forEach(btn => btn.addEventListener('click', () => {
      const r = E().recruitUnit(s, s.playerFid, cid, selectedType, btn.dataset.pid);
      showToast(r.msg);
      if (r.ok) { saveGame(); close(); renderTopbar(); renderArmy(); openCitySheet(cid); }
    }));
  };
  render();
}

// ─── 军备页 ───────────────────────────────────────────────────
function renderArmy() {
  const s = UI.state;
  if (!s) return;
  const fac = s.factions[s.playerFid];
  const pane = document.getElementById('tab-army');
  const gens = fac.generals.map(id => s.generals[id]).filter(Boolean);

  const cards = gens.map(g => {
    const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.infantry;
    const hpPct = Math.round((g.hp / g.maxHp) * 100);
    const hpCls = hpPct < 40 ? 'low' : hpPct < 75 ? 'warn' : '';
    const cityName = s.cities[g.assignedCity]?.name || '机动';
    const skills = (g.skills || []).map(k => {
      const sk = D().SKILL_DEFS[k];
      return `<span class="skill-tag ${k === 'wushuang' ? 'gold' : ''}" title="${esc(sk?.desc || '')}">${esc(sk?.name || k)}</span>`;
    }).join('');
    const missing = g.maxHp - g.hp;
    const rCost = Math.max(10, Math.round((missing / 100) * ut.cost * 0.6));

    return `
      <div class="gen-card">
        <div class="gen-portrait">
          ${portraitHTML(g)}
          <div class="gen-ut-tag">${esc(ut.name)}</div>
        </div>
        <div class="gen-body">
          <div class="gen-top">
            <span class="gen-name">${esc(g.name)} ${g.isCommander ? '<small style="color:var(--crimson)">帅</small>' : ''}</span>
            <span class="gen-lv">Lv.${g.lv}</span>
          </div>
          <div class="gen-meta">驻防：${esc(cityName)} · 兵力 ${g.hp}/${g.maxHp} · 忠 ${g.isCommander ? 'MAX' : g.loyalty}</div>
          <div class="hp-bar"><div class="hp-fill ${hpCls}" style="width:${hpPct}%"></div></div>
          <div class="gen-stats">
            <span>攻 ${ut.atk + (g.atkBonus || 0) + g.lv - 1}</span>
            <span>防 ${ut.def + (g.defBonus || 0) + g.lv - 1}</span>
            <span>火 ${ut.fire + (g.fireBonus || 0) + g.lv - 1}</span>
            <span>机 ${ut.ini + (g.iniBonus || 0)}</span>
          </div>
          ${skills ? `<div class="gen-skills">${skills}</div>` : ''}
          <div class="gen-actions">
            ${missing > 0 ? `<button type="button" class="mini-btn accent" data-reinf="${esc(g.id)}">补兵 (${rCost})</button>` : ''}
            <button type="button" class="mini-btn" data-swap="${esc(g.id)}">换兵种</button>
            ${!g.isCommander ? `<button type="button" class="mini-btn danger" data-fire="${esc(g.id)}">解编</button>` : ''}
          </div>
        </div>
      </div>`;
  }).join('');

  pane.innerHTML = `
    <div class="page-pad">
      <div class="section-card">
        <div class="section-head">
          <h2 class="section-title">现役部队（${gens.length} 支）</h2>
          <button type="button" class="pill-btn" id="btn-army-recruit">招贤纳士</button>
        </div>
        <div class="gen-list">${cards || '<div class="empty-note">暂无部队，点击右上角招贤</div>'}</div>
      </div>
      <div class="section-card">
        <h3 class="section-title" style="margin-bottom:6px;">待召将领池</h3>
        <div style="font-size:12.5px;color:var(--ink-muted);">
          本势力待召：<b>${fac.pool.length}</b> 人 · 在野名士：<b>${s.globalPool.length}</b> 人。在任意本方据点点击【征募部队】即可成军上阵。
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-army-recruit').addEventListener('click', () => {
    const cap = fac.capital;
    if (cap) openRecruitModal(cap);
  });
  pane.querySelectorAll('[data-reinf]').forEach(btn => btn.addEventListener('click', () => {
    const r = E().reinforceUnit(s, s.playerFid, btn.dataset.reinf);
    showToast(r.msg); saveGame(); renderTopbar(); renderArmy();
  }));
  pane.querySelectorAll('[data-swap]').forEach(btn => btn.addEventListener('click', () => openSwapUnitModal(btn.dataset.swap)));
  pane.querySelectorAll('[data-fire]').forEach(btn => btn.addEventListener('click', () => {
    const g = s.generals[btn.dataset.fire];
    if (!g || !confirm(`确定将 ${g.name} 解编返回名册？`)) return;
    const r = E().fireGeneral(s, s.playerFid, g.id);
    showToast(r.msg); saveGame(); renderTopbar(); renderArmy();
  }));
}

function openSwapUnitModal(uid) {
  const s = UI.state;
  const g = s.generals[uid];
  if (!g) return;
  const root = document.getElementById('modal-root');
  const rows = Object.values(D().UNIT_TYPES).map(ut => {
    const hasB = !ut.reqBuilding || E().factionCities(s, s.playerFid).some(c => c.buildings.includes(ut.reqBuilding));
    const st = E().calcStats(s, s.playerFid);
    const cost = Math.round(ut.cost * 0.65 * (st.recruitMult || 1));
    const cur = g.unitType === ut.id;
    return `
      <div class="diplo-row">
        <div style="flex:1;min-width:0;">
          <div class="diplo-name">${esc(ut.name)} ${cur ? '<small style="color:var(--jade)">（当前）</small>' : `<small style="color:var(--gold)">资金${cost}</small>`}</div>
          <div class="diplo-sub">${esc(ut.desc)}</div>
        </div>
        <button type="button" class="pill-btn" data-new-ut="${esc(ut.id)}" ${cur || !hasB ? 'disabled' : ''}>${cur ? '已装' : hasB ? '换装' : '缺设施'}</button>
      </div>`;
  }).join('');

  root.innerHTML = `
    <div class="modal-backdrop" id="swap-bg">
      <div class="modal-box">
        <div class="modal-head">
          <h3 class="modal-title">${esc(g.name)} · 更换兵种</h3>
          <button type="button" class="mini-btn" id="swap-close">关闭</button>
        </div>
        <div class="modal-body">${rows}</div>
      </div>
    </div>`;

  const close = () => { root.innerHTML = ''; };
  document.getElementById('swap-close').addEventListener('click', close);
  document.getElementById('swap-bg').addEventListener('click', e => { if (e.target.id === 'swap-bg') close(); });
  root.querySelectorAll('[data-new-ut]').forEach(btn => btn.addEventListener('click', () => {
    const r = E().changeUnitType(s, s.playerFid, uid, btn.dataset.newUt);
    showToast(r.msg);
    if (r.ok) { saveGame(); close(); renderTopbar(); renderArmy(); }
  }));
}

// ─── 政体与外交页 ─────────────────────────────────────────────
function renderPol() {
  const s = UI.state;
  if (!s) return;
  const fac = s.factions[s.playerFid];
  const st = E().calcStats(s, s.playerFid);
  const pane = document.getElementById('tab-pol');

  const reformBanner = fac.reform ? (() => {
    const catDef = D().POLICIES[fac.reform.cat];
    const opt = catDef.options[fac.reform.target];
    const pct = Math.min(100, Math.round((fac.reform.progress / fac.reform.needed) * 100));
    return `
      <div class="reform-banner">
        <div class="reform-top">
          <span>正在改革：${esc(catDef.label)} → 【${esc(opt.name)}】</span>
          <button type="button" class="mini-btn" id="btn-cancel-reform">中止</button>
        </div>
        <div class="reform-bar"><div class="reform-fill" style="width:${pct}%"></div></div>
        <div style="font-size:11px;color:var(--ink-muted);">进度 ${fac.reform.progress}/${fac.reform.needed}（每回合结算 = 剩余AP×2 + 改革力${st.reformPower}）</div>
      </div>`;
  })() : `<div style="font-size:12px;color:var(--ink-muted);margin-bottom:10px;">点选任意国策即可开启改革，每回合剩余行动点（AP）会自动推进进度。</div>`;

  const polHtml = Object.entries(D().POLICIES).map(([cat, def]) => `
    <div class="pol-cat">
      <div class="pol-cat-label">${esc(def.label)}</div>
      <div class="pol-grid">
        ${Object.values(def.options).map(opt => {
          const isCur = fac.policies[cat] === opt.id;
          const isTgt = fac.reform?.cat === cat && fac.reform?.target === opt.id;
          return `
            <button type="button" class="pol-opt ${isCur ? 'active' : ''} ${isTgt ? 'target' : ''}" data-cat="${esc(cat)}" data-opt="${esc(opt.id)}">
              <div class="pol-opt-name">
                <span>${esc(opt.name)}</span>
                <small style="color:${isCur ? 'var(--jade)' : isTgt ? 'var(--crimson)' : 'var(--ink-soft)'};">${isCur ? '实施中' : isTgt ? '改革中' : `耗${opt.cost}`}</small>
              </div>
              <div class="pol-opt-desc">${esc(opt.desc)}</div>
            </button>`;
        }).join('')}
      </div>
    </div>`).join('');

  const others = Object.values(s.factions)
    .filter(f => f.id !== s.playerFid && !f.eliminated)
    .sort((a, b) => (fac.wars[b.id] ? 1 : 0) - (fac.wars[a.id] ? 1 : 0) || (fac.allies[b.id] ? 1 : 0) - (fac.allies[a.id] ? 1 : 0));

  const diploRows = others.map(f => {
    const isWar = !!fac.wars[f.id];
    const isAlly = !!fac.allies[f.id];
    const rel = fac.relations[f.id] || 0;
    const cCount = E().factionCities(s, f.id).length;
    return `
      <div class="diplo-row">
        <div class="diplo-info">
          <div class="diplo-dot" style="background:${esc(f.color)}"></div>
          <div>
            <div class="diplo-name">${esc(f.short)} <small style="color:var(--ink-muted);font-weight:600;">${cCount}城</small></div>
            <div class="diplo-sub" style="color:${isWar ? 'var(--crimson)' : isAlly ? 'var(--jade)' : 'var(--ink-muted)'};">
              ${isWar ? '交战中' : isAlly ? '同盟国' : `关系 ${rel}`}
            </div>
          </div>
        </div>
        <div class="diplo-btns">
          ${isWar
            ? `<button type="button" class="mini-btn accent" data-dp="peace" data-to="${esc(f.id)}">议和</button>`
            : `<button type="button" class="mini-btn" data-dp="improve" data-to="${esc(f.id)}">修好</button>
               ${!isAlly ? `<button type="button" class="mini-btn accent" data-dp="ally" data-to="${esc(f.id)}">结盟</button>` : ''}
               <button type="button" class="mini-btn danger" data-dp="declareWar" data-to="${esc(f.id)}">宣战</button>`}
        </div>
      </div>`;
  }).join('');

  pane.innerHTML = `
    <div class="page-pad">
      <div class="section-card">
        <div class="section-head">
          <h2 class="section-title">政体国策</h2>
          <span style="font-size:11.5px;color:var(--ink-muted);font-weight:700;">腐败 ${st.corruption}% · 改革力 ${st.reformPower}</span>
        </div>
        ${reformBanner}
        ${polHtml}
      </div>
      <div class="section-card">
        <div class="section-head">
          <h2 class="section-title">列强与各派外交</h2>
          <span style="font-size:11.5px;color:var(--ink-muted);">修好50资金 · 1 AP</span>
        </div>
        ${diploRows}
      </div>
    </div>
  `;

  document.getElementById('btn-cancel-reform')?.addEventListener('click', () => {
    const r = E().cancelReform(s, s.playerFid);
    showToast(r.msg); saveGame(); renderPol();
  });
  pane.querySelectorAll('.pol-opt').forEach(btn => btn.addEventListener('click', () => {
    const { cat, opt } = btn.dataset;
    const r = E().startReform(s, s.playerFid, cat, opt);
    showToast(r.msg); saveGame(); renderPol();
  }));
  pane.querySelectorAll('[data-dp]').forEach(btn => btn.addEventListener('click', () => {
    const r = E().diplomacyAction(s, s.playerFid, btn.dataset.to, btn.dataset.dp);
    showToast(r.msg); saveGame(); renderTopbar(); renderMap(); renderPol();
  }));
}

// ─── 战前六格布阵弹层 ──────────────────────────────────────────
function openFormationModal(cityId, defFid) {
  const s = UI.state;
  const ready = s.factions[s.playerFid].generals.filter(id => s.generals[id]?.hp > 0);
  const autoForm = E().autoFillFormation(s, ready.slice(0, 6));
  UI.formationDraft = { cityId, defFid, form: autoForm, pickedGid: ready[0] || null };
  renderFormationModal();
}

function renderFormationModal() {
  const s = UI.state;
  const dr = UI.formationDraft;
  if (!dr) return;
  const city = s.cities[dr.cityId];
  const defFac = s.factions[dr.defFid];
  const ready = s.factions[s.playerFid].generals.filter(id => s.generals[id]?.hp > 0);
  const placedSet = new Set(Object.values(dr.form).filter(Boolean));
  const slotLabel = { LF: '左前', CF: '中前', RF: '右前', LB: '左后', CB: '中后', RB: '右后' };

  const renderSlot = sl => {
    const gid = dr.form[sl];
    const g = gid ? s.generals[gid] : null;
    const ut = g ? D().UNIT_TYPES[g.unitType] : null;
    return `
      <button type="button" class="form-slot ${g ? 'filled' : ''}" data-slot="${sl}">
        <span class="form-slot-tag">${slotLabel[sl]}</span>
        ${g ? `<span class="form-slot-name">${esc(g.name)}</span><span class="form-slot-ut">${esc(ut?.name || '')} · ${g.hp}</span>` : `<span style="font-size:11px;color:var(--ink-soft);">空位</span>`}
      </button>`;
  };

  const chips = ready.map(id => {
    const g = s.generals[id];
    const ut = D().UNIT_TYPES[g.unitType];
    const sel = dr.pickedGid === id ? 'selected' : '';
    const plc = placedSet.has(id) ? 'placed' : '';
    return `<button type="button" class="pick-chip ${sel} ${plc}" data-pick="${esc(id)}">${esc(g.name)}·${esc(ut?.short || '')}</button>`;
  }).join('');

  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="form-bg">
      <div class="modal-box">
        <div class="modal-head">
          <h3 class="modal-title">进攻 ${esc(city.name)}（${esc(defFac.short)} · ${esc(D().TERRAIN_LABEL[city.terrain])}）</h3>
          <button type="button" class="mini-btn" id="form-close">取消</button>
        </div>
        <div class="modal-body">
          <div style="font-size:12px;color:var(--ink-muted);margin-bottom:6px;">
            先点下方将领，再点格子布阵（<b>炮兵建议置后排，【炮击】全屏轰炸</b>）。${city.buildings.includes('fort') ? '<b style="color:var(--crimson)">注意：该城建有防御工事，首胜先破工事！</b>' : ''}
          </div>
          <div class="form-grid-wrap">
            <div class="form-row-label"><span>前排（承受近战 / 掩护后排）</span><span>左 · 中 · 右</span></div>
            <div class="form-grid">${['LF', 'CF', 'RF'].map(renderSlot).join('')}</div>
            <div class="form-row-label" style="margin-top:8px;"><span>后排（炮兵安全轰击）</span><button type="button" class="mini-btn" id="btn-auto-fill" style="padding:2px 8px;">一键布阵</button></div>
            <div class="form-grid">${['LB', 'CB', 'RB'].map(renderSlot).join('')}</div>
          </div>
          <div style="font-size:11.5px;font-weight:800;color:var(--ink-muted);">可用部队（${placedSet.size}/6 已布阵）</div>
          <div class="pick-chips">${chips}</div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn-secondary" id="btn-fight-auto" style="flex:0.8;">自动战斗</button>
          <button type="button" class="btn-primary" id="btn-fight-manual" style="flex:1.2;">手动战斗</button>
        </div>
      </div>
    </div>`;

  const close = () => { UI.formationDraft = null; root.innerHTML = ''; };
  document.getElementById('form-close').addEventListener('click', close);
  document.getElementById('form-bg').addEventListener('click', e => { if (e.target.id === 'form-bg') close(); });
  document.getElementById('btn-auto-fill').addEventListener('click', () => {
    dr.form = E().autoFillFormation(s, ready.slice(0, 6));
    renderFormationModal();
  });
  root.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => {
    dr.pickedGid = b.dataset.pick;
    renderFormationModal();
  }));
  root.querySelectorAll('[data-slot]').forEach(b => b.addEventListener('click', () => {
    const sl = b.dataset.slot;
    if (!dr.pickedGid) return;
    // 从原有格子移出该将领
    for (const k of E().BATTLE_SLOTS) {
      if (dr.form[k] === dr.pickedGid) dr.form[k] = null;
    }
    if (dr.form[sl] === dr.pickedGid) dr.form[sl] = null;
    else dr.form[sl] = dr.pickedGid;
    renderFormationModal();
  }));

  const launch = isAuto => {
    if (!Object.values(dr.form).some(Boolean)) { showToast('请至少部署一支部队'); return; }
    s.factions[s.playerFid].ap = Math.max(0, s.factions[s.playerFid].ap - 1);
    const battle = E().createBattle(s, s.playerFid, dr.defFid, dr.cityId, { ...dr.form });
    close();
    if (isAuto) {
      E().resolveAutoBattle(battle);
      const res = E().applyBattleResult(s, battle);
      saveGame(); renderAll(); openBattleResultModal(battle, res);
    } else {
      UI.battle = battle;
      UI.battleCmd = 'assault';
      UI.lastFloatHits = [];
      UI.battleBusy = false;
      renderBattleScreen();
      maybeRunEnemyBattleTurn();
    }
  };
  document.getElementById('btn-fight-manual').addEventListener('click', () => launch(false));
  document.getElementById('btn-fight-auto').addEventListener('click', () => launch(true));
}

// ─── 六格三翼全屏手动回合战斗界面 ──────────────────────────────
function renderBattleScreen() {
  const root = document.getElementById('battle-root');
  const b = UI.battle;
  if (!b) { root.innerHTML = ''; return; }

  const actor = E().getCurrentActor(b);
  const isPlayerTurn = !!(actor && actor.side === 'atk' && !UI.battleBusy && !b.winner);
  if (isPlayerTurn && actor.unit.isRanged) UI.battleCmd = 'shoot';
  const validTargets = isPlayerTurn ? new Set(E().getValidTargets(b, actor)) : new Set();

  const slotLabel = { LF: '左前', CF: '中前', RF: '右前', LB: '左后', CB: '中后', RB: '右后' };

  const renderSlot = (side, sl) => {
    const u = b[side][sl];
    const isActor = !!(actor && actor.side === side && actor.slot === sl);
    const isTarget = !!(isPlayerTurn && side === 'def' && validTargets.has(sl));
    const floats = (UI.lastFloatHits || []).filter(h => h.side === side && h.slot === sl);
    const shake = floats.some(h => h.kind !== 'buff') ? 'hit-shake' : '';

    if (!u) {
      return `<div class="b-slot"><span class="b-pos-tag">${slotLabel[sl]}</span></div>`;
    }

    const hpPct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
    const mPips = Array.from({ length: u.maxMorale }, (_, i) => `<i class="m-pip ${i < u.morale ? 'on' : ''}"></i>`).join('');
    const floatHtml = floats.map(h =>
      h.kind === 'buff'
        ? `<div class="float-num buff">${esc(h.text || '防御')}</div>`
        : `<div class="float-num">-${h.dmg}${h.killed ? '!' : ''}</div>`
    ).join('');

    return `
      <div class="b-slot has-unit ${u.alive ? '' : 'dead'} ${isActor ? 'actor' : ''} ${isTarget ? 'targetable' : ''} ${shake}" data-bside="${side}" data-bslot="${sl}">
        ${floatHtml}
        <span class="b-pos-tag">${slotLabel[sl]}</span>
        <div class="b-slot-top">
          <div class="b-face">${portraitHTML(UI.state.generals[u.id] || u)}</div>
          <div class="b-id-wrap">
            <div class="b-name">${esc(u.name)}</div>
            <span class="b-ut ${unitBadgeClass(u.unitType)}">${esc(u.unitShort)} Lv${u.lv}</span>
          </div>
        </div>
        <div class="b-bars">
          <div class="b-hp-row"><span>兵力</span><span>${u.hp}</span></div>
          <div class="b-hp-track"><div class="b-hp-fill ${hpPct < 35 ? 'low' : ''}" style="width:${hpPct}%"></div></div>
          <div class="b-morale-row">
            <span class="m-pips">${mPips}</span>
            ${u.defending ? '<span class="b-def-tag">守</span>' : `<span>机${u.ini}</span>`}
          </div>
        </div>
      </div>`;
  };

  const promptTxt = !actor ? '战斗结算中……'
    : isPlayerTurn
      ? (actor.unit.isRanged
          ? `轮到【${actor.unit.name}·炮兵】：点【炮击】全屏轰炸敌军！`
          : `轮到【${actor.unit.name}·${actor.unit.unitName}】：选指令后点击红框敌军！`)
      : `敌方【${actor.unit.name}】行动中……`;

  root.innerHTML = `
    <div class="battle-screen">
      <div class="battle-head">
        <div>
          <div class="battle-title">${esc(b.cityName)}争夺战 · ${esc(b.terrainLabel)}</div>
          <div class="battle-sub">${esc(b.atkName)} ⚔ ${esc(b.defName)}${b.hasFort ? ' · 敌有防御工事' : ''}</div>
        </div>
        <div class="battle-round-badge">第 ${b.round} / ${E().MAX_BATTLE_ROUNDS} 回合</div>
      </div>

      <div class="battle-field">
        <div class="army-side">
          <div class="army-label"><span>敌军 · ${esc(b.defName)}</span><span>后排在上 · 前排在下</span></div>
          <div class="b-grid">${['LB', 'CB', 'RB'].map(sl => renderSlot('def', sl)).join('')}</div>
          <div class="b-grid">${['LF', 'CF', 'RF'].map(sl => renderSlot('def', sl)).join('')}</div>
        </div>

        <div class="battle-center-bar">${esc(b.logs[0] || '')}</div>

        <div class="army-side">
          <div class="b-grid">${['LF', 'CF', 'RF'].map(sl => renderSlot('atk', sl)).join('')}</div>
          <div class="b-grid">${['LB', 'CB', 'RB'].map(sl => renderSlot('atk', sl)).join('')}</div>
          <div class="army-label"><span>我军 · ${esc(b.atkName)}</span><span>前排在上 · 后排在下</span></div>
        </div>
      </div>

      <div class="battle-deck">
        <div class="battle-actor-prompt">${esc(promptTxt)}</div>
        <div class="battle-cmds">
          <button type="button" class="b-cmd ${UI.battleCmd === 'assault' ? 'selected' : ''}" id="cmd-assault" ${!isPlayerTurn || actor?.unit.isRanged ? 'disabled' : ''}>
            突击<small>高伤近战</small>
          </button>
          <button type="button" class="b-cmd ${UI.battleCmd === 'shoot' ? 'selected' : ''}" id="cmd-shoot" ${!isPlayerTurn ? 'disabled' : ''}>
            ${actor?.unit.isRanged ? '炮击' : '射击'}<small>${actor?.unit.isRanged ? '轰击全军' : '无反击'}</small>
          </button>
          <button type="button" class="b-cmd" id="cmd-defend" ${!isPlayerTurn ? 'disabled' : ''}>
            防御<small>减伤+士气</small>
          </button>
          <button type="button" class="b-cmd" id="cmd-quick" ${!isPlayerTurn ? 'disabled' : ''}>
            速攻<small>自动打一轮</small>
          </button>
        </div>
        <div class="battle-sub-row">
          <button type="button" class="battle-auto-btn" id="btn-battle-finish">一键自动打完</button>
          <button type="button" class="battle-retreat-btn" id="btn-battle-retreat">撤退</button>
        </div>
      </div>
    </div>`;

  // 绑定指令
  document.getElementById('cmd-assault')?.addEventListener('click', () => {
    UI.battleCmd = 'assault';
    renderBattleScreen();
  });
  document.getElementById('cmd-shoot')?.addEventListener('click', () => {
    if (isPlayerTurn && actor.unit.isRanged) {
      performBattleAction('shoot', E().getValidTargets(b, actor)[0]);
    } else {
      UI.battleCmd = 'shoot';
      renderBattleScreen();
    }
  });
  document.getElementById('cmd-defend')?.addEventListener('click', () => {
    if (isPlayerTurn) performBattleAction('defend');
  });
  document.getElementById('cmd-quick')?.addEventListener('click', () => {
    if (!isPlayerTurn) return;
    const tList = E().getValidTargets(b, actor);
    const act = actor.unit.isRanged ? 'shoot' : UI.battleCmd;
    performBattleAction(act, tList[0]);
  });
  document.getElementById('btn-battle-finish')?.addEventListener('click', () => {
    E().resolveAutoBattle(b);
    finishBattle();
  });
  document.getElementById('btn-battle-retreat')?.addEventListener('click', () => {
    if (!confirm('确认撤退？将保留现存主力返回据点。')) return;
    E().executeAction(b, 'retreat');
    finishBattle();
  });

  // 点击红框敌军目标直接出手
  root.querySelectorAll('.b-slot.targetable').forEach(slotEl => {
    slotEl.addEventListener('click', () => {
      if (!isPlayerTurn) return;
      const act = actor.unit.isRanged ? 'shoot' : UI.battleCmd;
      performBattleAction(act, slotEl.dataset.bslot);
    });
  });
}

function performBattleAction(action, targetSlot) {
  const b = UI.battle;
  if (!b || UI.battleBusy || b.winner) return;
  const res = E().executeAction(b, action, targetSlot);
  UI.lastFloatHits = res.hits || [];
  if (b.winner) {
    renderBattleScreen();
    setTimeout(finishBattle, 550);
    return;
  }
  UI.battleBusy = true;
  renderBattleScreen();
  setTimeout(() => {
    UI.lastFloatHits = [];
    UI.battleBusy = false;
    maybeRunEnemyBattleTurn();
  }, 420);
}

function maybeRunEnemyBattleTurn() {
  const b = UI.battle;
  if (!b) return;
  if (b.winner) { finishBattle(); return; }
  const actor = E().getCurrentActor(b);
  if (!actor) { finishBattle(); return; }
  if (actor.side === 'atk') {
    UI.battleCmd = actor.unit.isRanged ? 'shoot' : 'assault';
    renderBattleScreen();
    return;
  }
  // 敌军回合自动执行
  UI.battleBusy = true;
  renderBattleScreen();
  setTimeout(() => {
    const res = E().stepBattleAI(b);
    UI.lastFloatHits = res?.hits || [];
    if (b.winner) {
      renderBattleScreen();
      setTimeout(finishBattle, 550);
      return;
    }
    renderBattleScreen();
    setTimeout(() => {
      UI.lastFloatHits = [];
      UI.battleBusy = false;
      maybeRunEnemyBattleTurn();
    }, 440);
  }, 300);
}

function finishBattle() {
  const b = UI.battle;
  if (!b) return;
  const res = E().applyBattleResult(UI.state, b);
  UI.battle = null;
  UI.battleBusy = false;
  UI.lastFloatHits = [];
  saveGame();
  renderBattleScreen();
  renderAll();
  openBattleResultModal(b, res);
}

function openBattleResultModal(b, res) {
  const win = res.winner === 'atk';
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-box">
        <div class="modal-head">
          <h3 class="modal-title" style="color:${win ? 'var(--jade)' : 'var(--crimson)'}">
            ${win ? (res.fortBroken ? '突破工事！' : '大获全胜！') : (b.retreated ? '撤退整补' : '攻势受挫')}
          </h3>
        </div>
        <div class="modal-body">
          <p style="font-size:14px;font-weight:800;margin:0 0 8px;">${esc(res.msg)}</p>
          <p style="font-size:12.5px;color:var(--ink-muted);margin:0 0 8px;">
            ${esc(b.cityName)}争夺战共激战 ${b.round} 回合。${res.levelUps?.length ? `<br><b style="color:var(--gold)">升级：${esc(res.levelUps.join('、'))}</b>` : ''}
          </p>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn-primary" id="btn-bres-ok">返回舆图</button>
        </div>
      </div>
    </div>`;
  document.getElementById('btn-bres-ok').addEventListener('click', () => {
    root.innerHTML = '';
    if (UI.state.winner) openWinnerModal();
  });
}

// ─── 菜单 / 简明手册 / 胜负结算 ────────────────────────────────
function openMenuModal() {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="menu-bg">
      <div class="modal-box">
        <div class="modal-head">
          <h3 class="modal-title">民国沙盘 v${esc(D().APP_VERSION)} · 简明手册</h3>
          <button type="button" class="mini-btn" id="menu-close">关闭</button>
        </div>
        <div class="modal-body">
          <div class="guide-item"><strong>① 行动点（AP）：</strong>每回合可做内政/建设/征兵/出兵。由政治力开方计算，<b>都城政治力×2</b>。剩余AP自动推进政体改革！</div>
          <div class="guide-item"><strong>② 六格三翼战斗：</strong>点击地图<b>红色呼吸环敌城</b>即可出兵。前排掩护后排，同翼破空后可包抄侧翼；<b>炮兵放后排，【炮击】可轰击敌军全体！</b></div>
          <div class="guide-item"><strong>③ 防御工事：</strong>据点建造防御工事后，守败只摧毁工事，抵挡一次丢城！</div>
          <div class="guide-item"><strong>④ 政体改革：</strong>四大栏位（权力/经济/意识形态/军事），<b>宪政民主</b>解锁 4 格设施位。</div>
          <div style="display:flex;gap:8px;margin-top:12px;">
            <button type="button" class="btn-secondary" id="btn-export-save" style="flex:1;">复制存档码</button>
            <button type="button" class="btn-secondary" id="btn-restart" style="flex:1;color:var(--crimson);">重新开局</button>
          </div>
          <div style="text-align:center;font-size:11px;color:var(--ink-soft);margin-top:10px;">
            <a href="./v2/" style="color:var(--jade);font-weight:700;text-decoration:none;">访问 v2.1 旧版</a> · 专为 iPhone 17/18 Pro Max 竖屏优化
          </div>
        </div>
      </div>
    </div>`;

  const close = () => { root.innerHTML = ''; };
  document.getElementById('menu-close').addEventListener('click', close);
  document.getElementById('menu-bg').addEventListener('click', e => { if (e.target.id === 'menu-bg') close(); });
  document.getElementById('btn-export-save').addEventListener('click', async () => {
    const code = btoa(unescape(encodeURIComponent(JSON.stringify(UI.state))));
    try { await navigator.clipboard.writeText(code); showToast('存档码已复制到剪贴板'); }
    catch (_) { prompt('请手动复制以下存档码：', code); }
  });
  document.getElementById('btn-restart').addEventListener('click', () => {
    if (!confirm('确定清除当前进度并重新选择势力？')) return;
    localStorage.removeItem(SAVE_KEY);
    UI.state = null;
    close();
    renderStartScreen();
  });
}

function openWinnerModal() {
  const w = UI.state?.winner;
  if (!w) return;
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-box">
        <div class="modal-head"><h3 class="modal-title">大局已定</h3></div>
        <div class="modal-body">
          <p style="font-size:16px;font-weight:900;text-align:center;margin:12px 0;">${esc(w.text)}</p>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn-secondary" id="btn-win-cont" style="flex:1;">继续游览</button>
          <button type="button" class="btn-primary" id="btn-win-new" style="flex:1;">再开一局</button>
        </div>
      </div>
    </div>`;
  document.getElementById('btn-win-cont').addEventListener('click', () => { UI.state.winner = null; root.innerHTML = ''; });
  document.getElementById('btn-win-new').addEventListener('click', () => {
    localStorage.removeItem(SAVE_KEY); UI.state = null; root.innerHTML = ''; renderStartScreen();
  });
}

// ─── 标签切换与启动 ───────────────────────────────────────────
function switchTab(tab) {
  UI.tab = tab;
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('tab-map').classList.toggle('hidden', tab !== 'map');
  document.getElementById('tab-army').classList.toggle('hidden', tab !== 'army');
  document.getElementById('tab-pol').classList.toggle('hidden', tab !== 'pol');
  if (tab === 'map') renderMap();
  if (tab === 'army') renderArmy();
  if (tab === 'pol') renderPol();
}

function renderAll() {
  if (!UI.state) return;
  renderTopbar();
  renderMap();
  if (UI.tab === 'army') renderArmy();
  if (UI.tab === 'pol') renderPol();
}

function boot() {
  document.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  const saved = loadGame();
  if (saved) {
    UI.state = saved;
    renderAll();
    const cap = saved.factions[saved.playerFid]?.capital;
    if (cap) setTimeout(() => centerMapOnCity(cap, 0.85), 60);
  } else {
    renderStartScreen();
  }
}

window.addEventListener('DOMContentLoaded', boot);
})();
