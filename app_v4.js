/* WOS-ROC v4.0 · 民国无双完整复刻版前端
   全站虚线可点名词解释 · 所有核心公式/战损/外交成功率透明拆解 · 按月自动弹出 33 张配图历史事件 · 独立百科页 · 六格三翼行动顺序条与攻击预览。 */
(() => {
'use strict';

const D = () => globalThis.V4Data;
const G = () => globalThis.V4Glossary;
const EV = () => globalThis.V4Events;
const E = () => globalThis.V4Engine;
const DB = () => globalThis.DB;
const ART = () => globalThis.Art;
const SAVE_KEY = 'wos.roc.save.v4';

const UI = {
  state: null,
  tab: 'map',
  encySub: 'unit', // unit | terrain | fac | pol | timeline
  pickedStartFid: 'S_KMT',
  mapBuilt: false,
  mapScale: 0.9,
  mapX: 0,
  mapY: 0,
  battle: null,
  battleCmd: 'assault',
  battleBusy: false,
  previewTarget: null, // slot name or 'AOE' when previewMode is ON
  formationDraft: null,
  lastFloatHits: [],
  toastTimer: null,
};

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function termSpan(key, label) {
  return `<button type="button" class="term" data-term="${esc(key)}">${esc(label)}</button>`;
}

function showToast(msg, ms = 2300) {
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
  const svgFallback = ART().personSVG ? ART().personSVG(meta, facColor) : `<div style="padding:6px;font-weight:900">${esc(g.name[0])}</div>`;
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

// ─── 全站词典轻弹卡（Glossary Popover）─────────────────────────
function openTermTip(key) {
  const info = G().getTerm(key);
  if (!info) return;
  const root = document.getElementById('tip-root');
  root.innerHTML = `
    <div class="tip-backdrop" id="tip-bg">
      <div class="tip-card">
        <div class="tip-head">
          <span class="tip-title">${esc(info.title)}</span>
          <span class="tip-tag">${esc(info.tag || '词条')}</span>
        </div>
        <p class="tip-desc">${esc(info.desc)}</p>
        ${info.formula ? `<div class="tip-formula">${esc(info.formula)}</div>` : ''}
        <div class="tip-foot">
          ${info.see ? `<button type="button" class="mini-btn accent" id="tip-go-ency">查看百科</button>` : ''}
          <button type="button" class="mini-btn" id="tip-close">知道了</button>
        </div>
      </div>
    </div>`;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('tip-close').addEventListener('click', close);
  document.getElementById('tip-bg').addEventListener('click', e => { if (e.target.id === 'tip-bg') close(); });
  document.getElementById('tip-go-ency')?.addEventListener('click', () => {
    close();
    if (UI.battle) { showToast('战斗结束后可查看完整百科'); return; }
    UI.encySub = info.see;
    switchTab('ency');
  });
}

// ─── 顶栏数值拆解弹窗（AP / 资金 / 补给）────────────────────────
function openExplainModal(kind) {
  const s = UI.state;
  if (!s) return;
  const fac = s.factions[s.playerFid];
  const st = E().calcStats(s, s.playerFid);
  const root = document.getElementById('modal-root');
  let title = '', formula = '', rows = '';

  if (kind === 'ap') {
    title = `行动点（AP）公式拆解：${fac.ap}/${st.maxAp}`;
    formula = `AP上限 = clamp(max(政体保底${st.minAp}, 2 + ⌊√总政治力${st.pol}⌋=${st.apFromPol}), 2, 10)。\n回合结束时未用完的 AP 会自动按「剩余AP × 2」推进政体改革！`;
    rows = st.cityBreakdown.map(c =>
      `<div class="explain-row"><span>${esc(c.name)}${c.isCap ? '（都城×2）' : ''}</span><b>+${c.polEff}</b></div>`
    ).join('')
    + (st.polBonusPolicy ? `<div class="explain-row"><span>政体加成（${esc(E().policyOpt(fac, 'power').name)}）</span><b>+${st.polBonusPolicy}</b></div>` : '')
    + `<div class="explain-row total"><span>总政治力 → AP 上限</span><span>${st.pol} → ${st.maxAp} AP</span></div>`;
  } else if (kind === 'funds') {
    title = `资金收支与腐败拆解`;
    formula = `毛收入 = Σ(24 + 商业×9 + 工厂×18) × 治安系数；\n净收支 = ⌊毛收入 × 税率(${Math.round(st.taxMult * 100)}%) × 民政(${100 + st.adminBonusPct}%) × (1 - 腐败${st.corruption}%)⌋ - 维护费。`;
    const cp = st.corruptParts;
    const cList = [`基${cp.base}%`];
    if (cp.size) cList.push(`城+${cp.size}%`);
    if (cp.policy) cList.push(`政${cp.policy > 0 ? '+' : ''}${cp.policy}%`);
    if (cp.court) cList.push(`院${cp.court}%`);
    if (cp.uni) cList.push(`大${cp.uni}%`);
    if (cp.admin) cList.push(`民${cp.admin}%`);
    if (cp.event) cList.push(`事${cp.event > 0 ? '+' : ''}${cp.event}%`);
    rows = st.cityBreakdown.map(c =>
      `<div class="explain-row"><span>${esc(c.name)}（商${c.tradeBase}+厂${c.facBonus}）×${Math.round(c.secFactor * 100)}%</span><b>+${c.gross}</b></div>`
    ).join('')
    + `<div class="explain-row"><span>总毛收入 × 税率${Math.round(st.taxMult * 100)}% × 民政+${st.adminBonusPct}%</span><b>${st.grossAfterTax}</b></div>`
    + `<div class="explain-row" style="color:var(--crimson)"><span>腐败扣减（-${st.corruption}%：${cList.join(' ')}）</span><b>-${st.corruptLoss}</b></div>`
    + `<div class="explain-row" style="color:var(--crimson)"><span>现役 ${st.upkeepBreakdown.length} 支部队维护费</span><b>-${st.upkeep}</b></div>`
    + `<div class="explain-row total"><span>每回合预计净收支</span><span>${st.net >= 0 ? '+' : ''}${st.net}</span></div>`;
  } else if (kind === 'supply') {
    title = `补给与超限惩罚明细`;
    formula = `占用：民兵1 / 步·骑·炮2 / 装甲·坦克3。\n超出上限时，每超 1 点全军攻防 -3%（封顶 -24%）、每回合回血 -1！`;
    rows = st.upkeepBreakdown.map(u =>
      `<div class="explain-row"><span>${esc(u.name)}（${esc(u.unit)} Lv.${u.lv}）</span><b>占用 ${u.supU}</b></div>`
    ).join('')
    + `<div class="explain-row"><span>城池补给合计 × 政体系数(${st.supplyMult.toFixed(2)})</span><b>上限 ${st.supplyMax}</b></div>`
    + `<div class="explain-row total" style="color:${st.supplyOver > 0 ? 'var(--crimson)' : 'var(--jade)'}"><span>当前占用 / 上限</span><span>${st.supplyUsed}/${st.supplyMax}${st.supplyOver > 0 ? `（超${st.supplyOver}，战力-${st.supplyPenaltyPct}%）` : '（充足）'}</span></div>`;
  }

  root.innerHTML = `
    <div class="modal-backdrop" id="exp-bg">
      <div class="modal-box">
        <div class="modal-head">
          <h3 class="modal-title">${esc(title)}</h3>
          <button type="button" class="mini-btn" id="exp-close">关闭</button>
        </div>
        <div class="modal-body">
          <div class="explain-formula">${esc(formula).replace(/\n/g, '<br>')}</div>
          ${rows}
        </div>
      </div>
    </div>`;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('exp-close').addEventListener('click', close);
  document.getElementById('exp-bg').addEventListener('click', e => { if (e.target.id === 'exp-bg') close(); });
}

// ─── 月度历史事件弹窗（按真实年月自动弹出，配 img/e/*.webp）─────
function openEventModal(eventId) {
  const ev = EV().getEventById(eventId);
  if (!ev) return;
  const root = document.getElementById('modal-root');
  const dateTxt = ev.turn != null ? D().formatDateV4(ev.turn) : D().formatDateV4(UI.state.turn);
  root.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-box">
        <div class="event-hero">
          <img src="${esc(DB().IMG_BASE)}e/${esc(ev.img)}" alt="${esc(ev.title)}" onerror="this.style.display='none'">
          <span class="event-hero-badge">历史事件 · ${esc(dateTxt)}</span>
        </div>
        <div class="modal-head">
          <h3 class="modal-title">${esc(ev.title)}</h3>
        </div>
        <div class="modal-body">
          <p class="event-desc">${esc(ev.desc)}</p>
          ${ev.opts.map((opt, idx) => `
            <button type="button" class="event-opt" data-ev-choice="${idx}">
              <strong>${esc(opt.label)}</strong>
              <span>效果：${esc(opt.note)}</span>
            </button>`).join('')}
        </div>
      </div>
    </div>`;

  root.querySelectorAll('[data-ev-choice]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.evChoice);
      const r = E().applyEventChoice(UI.state, ev.id, idx);
      root.innerHTML = '';
      saveGame();
      renderAll();
      showToast(r.msg, 3400);
      // 若还有未处理事件则继续
      const nextEv = E().checkAndQueueMonthlyEvent(UI.state);
      if (nextEv && nextEv !== ev.id) setTimeout(() => openEventModal(nextEv), 260);
    });
  });
}

// ─── 开局势力选择页 ───────────────────────────────────────────
function renderStartScreen() {
  const el = document.getElementById('start-screen');
  const tmp = D().buildScenario1925('S_KMT', 19250101);
  const fList = Object.values(tmp.factions).filter(f => !f.isForeign).sort((a, b) => {
    if (a.id === 'S_KMT') return -1;
    if (b.id === 'S_KMT') return 1;
    return E().factionCities(tmp, b.id).length - E().factionCities(tmp, a.id).length;
  });
  const diffLabel = fid => {
    if (fid === 'S_KMT') return ['23件主线剧情', 'hot'];
    if (['S_SUN', 'S_ZHI', 'S_FENG'].includes(fid)) return ['实力雄厚', 'easy'];
    if (['S_JIN', 'S_GMJ', 'S_MA'].includes(fid)) return ['稳健割据', ''];
    return ['挑战局', 'hot'];
  };

  el.innerHTML = `
    <div class="start-hero">
      <div class="start-badge">WORLD OS · 民国沙盘 v${esc(D().APP_VERSION)}</div>
      <h1 class="start-title">民国无双 · 完整复刻版</h1>
      <p class="start-sub">1925《北伐风云》· 按月历史事件 · 词典百科 · 全透明数值</p>
    </div>
    <div class="fac-list">
      ${fList.map(f => {
        const cCount = E().factionCities(tmp, f.id).length;
        const [dTxt, dCls] = diffLabel(f.id);
        return `
          <button type="button" class="fac-card ${f.id === UI.pickedStartFid ? 'selected' : ''}" data-fid="${esc(f.id)}">
            <div class="fac-seal" style="background:${esc(f.color)}">${esc(f.short[0] || f.name[0])}</div>
            <div class="fac-card-body">
              <div class="fac-card-top">
                <span class="fac-card-name">${esc(f.name)}</span>
                <span class="fac-diff ${dCls}">${esc(dTxt)}</span>
              </div>
              <div class="fac-card-meta">都城：${esc(tmp.cities[f.capital]?.name || '')} · ${cCount}城 · 现役${f.generals.length}部 · 资金${f.funds}</div>
            </div>
          </button>`;
      }).join('')}
    </div>
    <div class="start-footer">
      <button type="button" id="btn-start-game" class="btn-primary">开始游戏（${esc(tmp.factions[UI.pickedStartFid]?.name || '国民政府')}）</button>
    </div>`;
  el.classList.remove('hidden');

  el.querySelectorAll('.fac-card').forEach(b => b.addEventListener('click', () => {
    UI.pickedStartFid = b.dataset.fid; renderStartScreen();
  }));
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
    centerMapOnCity(s.factions[s.playerFid].capital, 0.92);
    showToast('点顶栏数字看公式拆解，点虚线词看解释，点红圈城开战！', 2800);
  });
}

// ─── 顶栏 ─────────────────────────────────────────────────────
function renderTopbar() {
  const s = UI.state;
  if (!s) return;
  const fac = s.factions[s.playerFid];
  const st = E().calcStats(s, s.playerFid);
  fac.maxAp = st.maxAp;
  const pips = Array.from({ length: Math.min(10, Math.max(st.maxAp, fac.ap)) }, (_, i) => `<i class="ap-pip ${i < fac.ap ? 'on' : ''}"></i>`).join('');
  const netCls = st.net >= 0 ? 'pos' : 'neg';
  const netStr = st.net >= 0 ? `+${st.net}` : `${st.net}`;

  document.getElementById('topbar').innerHTML = `
    <div class="topbar-row1">
      <div class="tb-fac">
        <div class="tb-seal" style="background:${esc(fac.color)}">${esc(fac.short[0] || fac.name[0])}</div>
        <div class="tb-title-wrap">
          <div class="tb-fac-name">${esc(fac.name)} · ${st.cities}城${st.gearTier ? ` · ${esc(st.gearTier)}` : ''}</div>
          <div class="tb-date">${esc(D().formatDateV4(s.turn))}</div>
        </div>
      </div>
      <div class="tb-right-btns">
        <button type="button" class="tb-icon-btn" id="btn-menu" title="存档与归档">≡</button>
        <button type="button" class="tb-end-btn" id="btn-end-turn">回合结束</button>
      </div>
    </div>
    <div class="topbar-row2">
      <button type="button" class="tb-pill-btn" data-explain="ap">
        <span class="ap-label">AP</span>
        <span class="ap-pips">${pips}</span>
        <span>${fac.ap}/${st.maxAp}</span>
      </button>
      <div class="tb-stats">
        <button type="button" class="tb-pill-btn" data-explain="funds">
          资金 ${fac.funds} <b class="${netCls}">(${netStr})</b>
        </button>
        <button type="button" class="tb-pill-btn ${st.supplyOver > 0 ? 'warn' : ''}" data-explain="supply">
          补给 ${st.supplyUsed}/${st.supplyMax}
        </button>
      </div>
    </div>`;

  document.getElementById('btn-menu').addEventListener('click', openMenuModal);
  document.querySelectorAll('[data-explain]').forEach(b => b.addEventListener('click', () => openExplainModal(b.dataset.explain)));
  document.getElementById('btn-end-turn').addEventListener('click', () => {
    const res = E().endTurn(UI.state);
    saveGame();
    renderAll();
    if (UI.state.winner) { openWinnerModal(); return; }
    if (res.dueEventId) {
      openEventModal(res.dueEventId);
    } else {
      showToast(res.msg, 2200);
    }
  });
}

// ─── 舆图 ─────────────────────────────────────────────────────
function ensureMapDOM() {
  const pane = document.getElementById('tab-map');
  if (UI.mapBuilt && pane.querySelector('#map-svg-layer')) return;
  UI.mapBuilt = true;
  pane.innerHTML = `
    <div class="map-hint-bar">
      <div class="map-chip" id="map-hint-chip">红圈可攻城 · 点城操作</div>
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
    </div>`;
  const stage = document.getElementById('map-stage');
  stage.style.width = `${DB().atlasW}px`;
  stage.style.height = `${DB().atlasH}px`;
  document.getElementById('btn-z-in').addEventListener('click', () => zoomMap(1.25));
  document.getElementById('btn-z-out').addEventListener('click', () => zoomMap(0.8));
  document.getElementById('btn-map-home').addEventListener('click', () => {
    const cap = UI.state?.factions[UI.state.playerFid]?.capital;
    if (cap) centerMapOnCity(cap, 0.92);
  });
  bindMapPanZoom(document.getElementById('map-viewport'));
}

function mapMinScale(vp) {
  if (!vp) return 0.72;
  const r = vp.getBoundingClientRect();
  if (!r.width || !r.height) return 0.72;
  return Math.max(r.width / DB().atlasW, r.height / DB().atlasH);
}

function applyMapTransform() {
  const stage = document.getElementById('map-stage');
  const vp = document.getElementById('map-viewport');
  if (!stage || !vp) return;
  const r = vp.getBoundingClientRect();
  if (r.width && r.height) {
    UI.mapScale = Math.max(mapMinScale(vp), Math.min(2.2, UI.mapScale));
    const minX = Math.min(0, r.width - DB().atlasW * UI.mapScale);
    const minY = Math.min(0, r.height - DB().atlasH * UI.mapScale);
    UI.mapX = Math.max(minX, Math.min(0, UI.mapX));
    UI.mapY = Math.max(minY, Math.min(0, UI.mapY));
  }
  stage.style.transform = `translate3d(${UI.mapX}px, ${UI.mapY}px, 0) scale(${UI.mapScale})`;
}

function zoomMap(factor) {
  const vp = document.getElementById('map-viewport');
  if (!vp) return;
  const r = vp.getBoundingClientRect();
  const cx = r.width / 2, cy = r.height / 2, oldS = UI.mapScale;
  const newS = Math.max(mapMinScale(vp), Math.min(2.2, oldS * factor));
  UI.mapX = cx - (cx - UI.mapX) * (newS / oldS);
  UI.mapY = cy - (cy - UI.mapY) * (newS / oldS);
  UI.mapScale = newS;
  applyMapTransform();
}

function centerMapOnCity(cid, scale = 0.92) {
  const vp = document.getElementById('map-viewport'), site = DB().sites[cid];
  if (!vp || !site) return;
  const r = vp.getBoundingClientRect();
  UI.mapScale = Math.max(mapMinScale(vp), scale);
  UI.mapX = r.width / 2 - site.x * UI.mapScale;
  UI.mapY = r.height / 2 - site.y * UI.mapScale;
  applyMapTransform();
}

function bindMapPanZoom(vp) {
  let dragging = false, sx = 0, sy = 0, bx = 0, by = 0;
  let pinchDist = 0, pinchScale = 1, pinchMid = null;
  vp.addEventListener('pointerdown', e => {
    if (e.target.closest('.map-node')) return;
    dragging = true; sx = e.clientX; sy = e.clientY; bx = UI.mapX; by = UI.mapY;
    vp.setPointerCapture?.(e.pointerId);
  });
  vp.addEventListener('pointermove', e => {
    if (!dragging) return;
    UI.mapX = bx + (e.clientX - sx); UI.mapY = by + (e.clientY - sy);
    applyMapTransform();
  });
  vp.addEventListener('pointerup', () => { dragging = false; });
  vp.addEventListener('pointercancel', () => { dragging = false; });
  vp.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      dragging = false;
      const [t1, t2] = e.touches, rect = vp.getBoundingClientRect();
      pinchDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      pinchScale = UI.mapScale;
      pinchMid = { x: (t1.clientX + t2.clientX) / 2 - rect.left, y: (t1.clientY + t2.clientY) / 2 - rect.top };
    }
  }, { passive: true });
  vp.addEventListener('touchmove', e => {
    if (e.touches.length === 2 && pinchDist > 0) {
      const [t1, t2] = e.touches, d = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const oldS = UI.mapScale, newS = Math.max(mapMinScale(vp), Math.min(2.2, pinchScale * (d / pinchDist)));
      UI.mapX = pinchMid.x - (pinchMid.x - UI.mapX) * (newS / oldS);
      UI.mapY = pinchMid.y - (pinchMid.y - UI.mapY) * (newS / oldS);
      UI.mapScale = newS; applyMapTransform();
    }
  }, { passive: true });
  vp.addEventListener('touchend', e => { if (e.touches.length < 2) pinchDist = 0; }, { passive: true });
}

function renderMap() {
  ensureMapDOM();
  const s = UI.state;
  if (!s) return;
  const svg = document.getElementById('map-svg-layer');
  const atkSet = new Set(E().attackableTargets(s, s.playerFid));
  const ownSet = new Set(E().factionCities(s, s.playerFid).map(c => c.id));

  const roadLines = DB().roads.map(([a, b, type]) => {
    const sa = DB().sites[a], sb = DB().sites[b];
    if (!sa || !sb) return '';
    if ((ownSet.has(a) && atkSet.has(b)) || (ownSet.has(b) && atkSet.has(a))) {
      return `<line x1="${sa.x}" y1="${sa.y}" x2="${sb.x}" y2="${sb.y}" stroke="#c93628" stroke-width="2.8" stroke-dasharray="5 3" opacity="0.82"/>`;
    }
    if (type === 'sea') return `<line x1="${sa.x}" y1="${sa.y}" x2="${sb.x}" y2="${sb.y}" stroke="#4e798c" stroke-width="1.3" stroke-dasharray="4 4" opacity="0.52"/>`;
    return `<line x1="${sa.x}" y1="${sa.y}" x2="${sb.x}" y2="${sb.y}" stroke="${type === 'rail' ? '#514436' : '#857762'}" stroke-width="${type === 'rail' ? '2.0' : '1.2'}" opacity="0.46"/>`;
  }).join('');

  const nodes = Object.values(s.cities).map(c => {
    const meta = DB().sites[c.id];
    if (!meta) return '';
    const fac = s.factions[c.owner];
    const isOwn = c.owner === s.playerFid, isAtk = atkSet.has(c.id), isCap = fac?.capital === c.id;
    const r = isCap ? 10 : c.isHub ? 8.2 : 6.6;
    const lx = meta.x + (meta.dx || 0), ly = meta.y + (meta.dy || (r + 12));
    return `
      <g class="map-node" data-cid="${esc(c.id)}">
        ${isAtk ? `<circle class="atk-pulse" cx="${meta.x}" cy="${meta.y}" r="${r + 5}" fill="none" stroke="#e03a2b" stroke-width="3"/>` : ''}
        ${isOwn ? `<circle cx="${meta.x}" cy="${meta.y}" r="${r + 3}" fill="none" stroke="#f6c95e" stroke-width="2.2"/>` : ''}
        ${c.buildings.includes('fort') ? `<circle cx="${meta.x}" cy="${meta.y}" r="${r + 4}" fill="none" stroke="#1f201c" stroke-width="1.8" stroke-dasharray="3 2"/>` : ''}
        <circle cx="${meta.x}" cy="${meta.y}" r="${r + 9}" fill="transparent"/>
        <circle cx="${meta.x}" cy="${meta.y}" r="${r}" fill="${esc(fac?.color || '#777')}" stroke="#fcf7ea" stroke-width="2"/>
        ${isCap ? `<circle cx="${meta.x}" cy="${meta.y}" r="3" fill="#ffe180"/>` : ''}
        <text class="map-label" x="${lx}" y="${ly}" text-anchor="middle" font-size="${isOwn || isAtk || isCap ? 12 : 10}" fill="${isAtk ? '#a82216' : '#1f201c'}">${esc(c.name)}</text>
      </g>`;
  }).join('');

  svg.innerHTML = `<g>${roadLines}</g><g>${nodes}</g>`;
  svg.querySelectorAll('.map-node').forEach(n => n.addEventListener('click', e => {
    e.stopPropagation(); openCitySheet(n.dataset.cid);
  }));
  document.getElementById('map-log-pill').textContent = s.logs[0] || '';
  document.getElementById('map-hint-chip').textContent = `红圈可攻城：${atkSet.size} 座 · 点城操作`;
  applyMapTransform();
}

// ─── 据点抽屉（标签可点 · 投资回报透明 · 驻军列表与调兵） ───────
function openCitySheet(cid) {
  const s = UI.state, city = s.cities[cid];
  if (!city) return;
  const fac = s.factions[city.owner];
  const isOwn = city.owner === s.playerFid;
  const canAtk = !isOwn && E().attackableTargets(s, s.playerFid).includes(cid);
  const st = E().calcStats(s, s.playerFid);
  const maxS = E().cityMaxSecurity(city);
  const invEx = isOwn ? E().explainInvest(s, s.playerFid, cid) : null;
  const garIds = (fac?.generals || []).filter(id => s.generals[id]?.assignedCity === cid);

  const tagChips = city.tags.map(t => `<button type="button" class="term-chip" data-term="${esc(G().termKeyForTag(t))}">${esc(t)}</button>`).join('');
  const slotsHtml = isOwn ? `
    <div style="font-size:11.5px;font-weight:800;color:var(--ink-muted);margin-bottom:5px;">
      据点设施（${city.buildings.length}/${st.maxSlots}格 · 点空白建设 / 点已建拆或查释义）
    </div>
    <div class="bldg-slots ${st.maxSlots >= 4 ? 'cols-4' : ''}">
      ${Array.from({ length: st.maxSlots }, (_, i) => {
        const bId = city.buildings[i];
        if (!bId) return `<button type="button" class="bldg-slot" data-open-build="1">＋ 建设</button>`;
        return `<button type="button" class="bldg-slot built" data-demo-idx="${i}">${esc(D().BUILDINGS[bId]?.name || bId)}</button>`;
      }).join('')}
    </div>` : `
    <div style="font-size:11.5px;font-weight:800;color:var(--ink-muted);margin-bottom:5px;">敌城防御与设施</div>
    <div class="bldg-slots">${city.buildings.length ? city.buildings.map(bId => `<button type="button" class="bldg-slot built" data-term="b_${esc(bId)}">${esc(D().BUILDINGS[bId]?.name || bId)}</button>`).join('') : `<div class="bldg-slot">无设施</div>`}</div>`;

  const actionsHtml = isOwn ? `
    <div class="action-grid">
      <button type="button" class="action-tile" id="act-invest" ${city.trade >= 12 ? 'disabled' : ''}>
        <strong>投资商业</strong>
        <span>${city.trade >= 12 ? '已满级 12/12' : `1 AP · 资金40<br>商业→${invEx.nextTrade} · 月净+${invEx.estNetAdd}(${invEx.payback}回本)`}</span>
      </button>
      <button type="button" class="action-tile" id="act-sec" ${city.security >= maxS ? 'disabled' : ''}>
        <strong>整顿治安</strong>
        <span>${city.security >= maxS ? `已满 ${maxS}%` : `1 AP · 资金25<br>治安+${20 + (city.buildings.includes('police') ? 6 : 0)}%（上限${maxS}%）`}</span>
      </button>
      <button type="button" class="action-tile" id="act-build">
        <strong>建设设施</strong>
        <span>1 AP · 空位 ${Math.max(0, st.maxSlots - city.buildings.length)} 格<br>${st.costMult < 1 ? '统制工业-15%费用' : '含军校/工厂/工事等'}</span>
      </button>
      <button type="button" class="action-tile" id="act-recruit">
        <strong>征募部队</strong>
        <span>1 AP · 可募 ${E().availableUnitTypesInCity(city).length} 兵种<br>补给 ${st.supplyUsed}/${st.supplyMax}</span>
      </button>
    </div>` : `
    <div class="action-grid">
      ${canAtk ? `
        <button type="button" class="action-tile war" id="act-attack" style="grid-column:span 2;">
          <strong>出兵进攻 ${esc(city.name)}</strong>
          <span>1 AP · 含敌情预览与六格三翼手动战斗${city.buildings.includes('fort') ? '（⚠️ 有防御工事）' : ''}</span>
        </button>` : `<div class="empty-note" style="grid-column:span 2;padding:6px 0;">未与我方接壤，暂无法进攻</div>`}
      <button type="button" class="action-tile" id="act-diplo" style="grid-column:span 2;">
        <strong>前往外交（${esc(fac?.name || '')}）</strong>
        <span>${s.factions[s.playerFid].wars[city.owner] ? '交战中' : s.factions[s.playerFid].allies[city.owner] ? '同盟' : `关系 ${s.factions[s.playerFid].relations[city.owner] || 0}`}</span>
      </button>
    </div>`;

  const garNames = garIds.slice(0, 6).map(id => `${s.generals[id].name}(${D().UNIT_TYPES[s.generals[id].unitType].short})`).join('、') || '暂无常驻';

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
              <div class="sheet-city-sub">${esc(fac?.name || '')} · ${esc(D().TERRAIN_LABEL[city.terrain] || city.terrain)}</div>
            </div>
            <div class="sheet-city-sub">驻军 ${garIds.length} 部</div>
          </div>
          <button type="button" class="sheet-close" id="city-sheet-close">×</button>
        </div>
        <div class="sheet-body">
          ${tagChips ? `<div class="tag-row">${tagChips}</div>` : ''}
          <div class="stat-strip">
            <div class="stat-box" data-term="trade"><div class="stat-box-k">商业</div><div class="stat-box-v">${city.trade}/12</div></div>
            <div class="stat-box" data-term="security"><div class="stat-box-k">治安</div><div class="stat-box-v">${city.security}%</div></div>
            <div class="stat-box" data-term="supply"><div class="stat-box-k">补给</div><div class="stat-box-v">${city.supplyMax}</div></div>
            <div class="stat-box" data-term="pol"><div class="stat-box-k">政治力</div><div class="stat-box-v">${city.pol}${fac?.capital === cid ? '×2' : ''}</div></div>
          </div>
          <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:8px;">驻防：${esc(garNames)}</div>
          ${slotsHtml}
          ${actionsHtml}
        </div>
      </div>
    </div>`;

  const close = () => { root.innerHTML = ''; };
  document.getElementById('city-sheet-close').addEventListener('click', close);
  document.getElementById('city-sheet-bg').addEventListener('click', e => { if (e.target.id === 'city-sheet-bg') close(); });

  if (isOwn) {
    document.getElementById('act-invest')?.addEventListener('click', () => {
      const r = E().doInvest(s, s.playerFid, cid); showToast(r.msg); saveGame(); renderTopbar(); renderMap(); if (r.ok) openCitySheet(cid);
    });
    document.getElementById('act-sec')?.addEventListener('click', () => {
      const r = E().doSecurity(s, s.playerFid, cid); showToast(r.msg); saveGame(); renderTopbar(); renderMap(); if (r.ok) openCitySheet(cid);
    });
    document.getElementById('act-build').addEventListener('click', () => openBuildModal(cid));
    document.getElementById('act-recruit').addEventListener('click', () => openRecruitModal(cid));
    root.querySelectorAll('[data-open-build]').forEach(b => b.addEventListener('click', () => openBuildModal(cid)));
    root.querySelectorAll('[data-demo-idx]').forEach(b => b.addEventListener('click', () => {
      const idx = Number(b.dataset.demoIdx), bId = city.buildings[idx], bName = D().BUILDINGS[bId]?.name || '';
      if (confirm(`【${bName}】${D().BUILDINGS[bId]?.desc}\n\n确定拆除以腾出栏位？`)) {
        const r = E().demolishStructure(s, s.playerFid, cid, idx);
        showToast(r.msg); saveGame(); renderTopbar(); renderMap(); openCitySheet(cid);
      }
    }));
  } else {
    document.getElementById('act-attack')?.addEventListener('click', () => {
      if (s.factions[s.playerFid].ap < 1) { showToast('行动点不足，请先结束回合'); return; }
      if (!s.factions[s.playerFid].generals.some(id => s.generals[id]?.hp > 0)) { showToast('无可用出战部队'); return; }
      close(); openFormationModal(cid, city.owner);
    });
    document.getElementById('act-diplo')?.addEventListener('click', () => { close(); switchTab('pol'); });
  }
}

function openBuildModal(cid) {
  const s = UI.state, city = s.cities[cid], st = E().calcStats(s, s.playerFid), root = document.getElementById('modal-root');
  const rows = Object.values(D().BUILDINGS).map(b => {
    const chk = E().canBuildInCity(s, s.playerFid, cid, b.id);
    const cost = Math.round(b.cost * (st.costMult || 1));
    return `
      <div class="diplo-row">
        <div style="flex:1;min-width:0;">
          <div class="diplo-name">${termSpan('b_' + b.id, b.name)} <small style="color:var(--gold);font-weight:700;">资金${cost}</small></div>
          <div class="diplo-sub">${esc(b.desc)}${!chk.ok ? ` · <span style="color:var(--crimson)">${esc(chk.msg)}</span>` : ''}</div>
        </div>
        <button type="button" class="pill-btn" data-build-id="${esc(b.id)}" ${chk.ok ? '' : 'disabled'}>建造</button>
      </div>`;
  }).join('');
  root.innerHTML = `
    <div class="modal-backdrop" id="build-bg"><div class="modal-box">
      <div class="modal-head"><h3 class="modal-title">${esc(city.name)} · 建设设施（${city.buildings.length}/${st.maxSlots}）</h3><button type="button" class="mini-btn" id="build-close">关闭</button></div>
      <div class="modal-body">${rows}</div>
    </div></div>`;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('build-close').addEventListener('click', close);
  document.getElementById('build-bg').addEventListener('click', e => { if (e.target.id === 'build-bg') close(); });
  root.querySelectorAll('[data-build-id]').forEach(btn => btn.addEventListener('click', () => {
    const r = E().buildStructure(s, s.playerFid, cid, btn.dataset.buildId);
    showToast(r.msg); if (r.ok) { saveGame(); close(); renderTopbar(); renderMap(); openCitySheet(cid); }
  }));
}

function openRecruitModal(cid) {
  const s = UI.state, fac = s.factions[s.playerFid], city = s.cities[cid], st = E().calcStats(s, s.playerFid);
  const avail = E().availableUnitTypesInCity(city), poolIds = [...fac.pool.slice(0, 14), ...s.globalPool.slice(0, 8)];
  let selectedType = avail.includes('infantry') ? 'infantry' : avail[0];
  const render = () => {
    const root = document.getElementById('modal-root');
    const typeBtns = Object.values(D().UNIT_TYPES).map(ut => {
      const ok = avail.includes(ut.id), cost = Math.round(ut.cost * (st.recruitMult || 1));
      return `<button type="button" class="mini-btn ${selectedType === ut.id ? 'accent' : ''}" data-ut="${esc(ut.id)}" ${ok ? '' : 'disabled'}>${esc(ut.name)} ${cost} (补${ut.supplyUse})${ok ? '' : ' 缺设施'}</button>`;
    }).join('');
    root.innerHTML = `
      <div class="modal-backdrop" id="rec-bg"><div class="modal-box">
        <div class="modal-head"><h3 class="modal-title">${esc(city.name)} · 征募部队（1 AP）</h3><button type="button" class="mini-btn" id="rec-close">关闭</button></div>
        <div class="modal-body">
          <div style="font-size:12px;font-weight:800;color:var(--ink-muted);margin-bottom:5px;">① 选择兵种（当前补给 ${st.supplyUsed}/${st.supplyMax}）</div>
          <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:11px;">${typeBtns}</div>
          <div style="font-size:12px;font-weight:800;color:var(--ink-muted);margin-bottom:4px;">② 选择将领</div>
          ${poolIds.length ? poolIds.map(pid => {
            const g = s.generals[pid];
            return `
              <div class="diplo-row">
                <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;">
                  <div class="gen-portrait" style="width:40px;height:50px;">${portraitHTML(g)}</div>
                  <div style="min-width:0;">
                    <div class="diplo-name">${esc(g.name)} <small style="color:var(--jade)">[${fac.pool.includes(pid) ? '本系' : '在野'}]</small></div>
                    <div class="diplo-sub">${esc(g.kind)} · 技：${g.skills.map(k => D().SKILL_DEFS[k]?.name || k).join('/') || '无'}</div>
                  </div>
                </div>
                <button type="button" class="pill-btn" data-pid="${esc(pid)}">招募</button>
              </div>`;
          }).join('') : `<div class="empty-note">暂无待召将领</div>`}
        </div>
      </div></div>`;
    const close = () => { root.innerHTML = ''; };
    document.getElementById('rec-close').addEventListener('click', close);
    document.getElementById('rec-bg').addEventListener('click', e => { if (e.target.id === 'rec-bg') close(); });
    root.querySelectorAll('[data-ut]').forEach(b => b.addEventListener('click', () => { selectedType = b.dataset.ut; render(); }));
    root.querySelectorAll('[data-pid]').forEach(b => b.addEventListener('click', () => {
      const r = E().recruitUnit(s, s.playerFid, cid, selectedType, b.dataset.pid);
      showToast(r.msg); if (r.ok) { saveGame(); close(); renderTopbar(); renderArmy(); openCitySheet(cid); }
    }));
  };
  render();
}

// ─── 军备页（免费调防 / 补兵 / 换兵种 / 技能点击释义）──────────
function renderArmy() {
  const s = UI.state;
  if (!s) return;
  const fac = s.factions[s.playerFid], st = E().calcStats(s, s.playerFid), pane = document.getElementById('tab-army');
  const gens = fac.generals.map(id => s.generals[id]).filter(Boolean);
  pane.innerHTML = `
    <div class="page-pad">
      <div class="section-card">
        <div class="section-head">
          <h2 class="section-title">现役部队（${gens.length} 支）${st.supplyOver > 0 ? `<small style="color:var(--crimson)">超补给-${st.supplyPenaltyPct}%</small>` : ''}</h2>
          <button type="button" class="pill-btn" id="btn-army-rec">招贤纳士</button>
        </div>
        <div class="gen-list">
          ${gens.map(g => {
            const ut = D().UNIT_TYPES[g.unitType] || D().UNIT_TYPES.infantry;
            const hpPct = Math.round((g.hp / g.maxHp) * 100), hpCls = hpPct < 40 ? 'low' : hpPct < 75 ? 'warn' : '';
            const missing = g.maxHp - g.hp, rCost = Math.max(10, Math.round((missing / 100) * ut.cost * 0.6));
            return `
              <div class="gen-card">
                <div class="gen-portrait">${portraitHTML(g)}<div class="gen-ut-tag" data-term="u_${esc(g.unitType)}">${esc(ut.name)}</div></div>
                <div class="gen-body">
                  <div class="gen-top">
                    <span class="gen-name">${esc(g.name)} ${g.isCommander ? '<small style="color:var(--crimson)">帅</small>' : ''}</span>
                    <span class="gen-lv">Lv.${g.lv} · ${g.xp}/${g.lv * 100}XP</span>
                  </div>
                  <div class="gen-meta">驻防：${esc(s.cities[g.assignedCity]?.name || '机动')} · 兵力 ${g.hp}/${g.maxHp} · ${termSpan('loyalty', '忠 ' + (g.isCommander ? 'MAX' : g.loyalty))} · 补${ut.supplyUse}</div>
                  <div class="hp-bar"><div class="hp-fill ${hpCls}" style="width:${hpPct}%"></div></div>
                  <div class="gen-stats">
                    <span>攻 ${ut.atk + (g.atkBonus || 0) + g.lv - 1}</span>
                    <span>防 ${ut.def + (g.defBonus || 0) + g.lv - 1}</span>
                    <span>火 ${ut.fire + (g.fireBonus || 0) + g.lv - 1}</span>
                    <span>${termSpan('ini', '机 ' + (ut.ini + (g.iniBonus || 0)))}</span>
                  </div>
                  ${g.skills?.length ? `<div class="gen-skills">${g.skills.map(k => `<button type="button" class="skill-tag ${k === 'wushuang' ? 'gold' : ''}" data-term="${esc(k)}">${esc(D().SKILL_DEFS[k]?.name || k)}</button>`).join('')}</div>` : ''}
                  <div class="gen-actions">
                    ${missing > 0 ? `<button type="button" class="mini-btn accent" data-reinf="${esc(g.id)}">补兵(${rCost})</button>` : ''}
                    <button type="button" class="mini-btn" data-move="${esc(g.id)}">调防</button>
                    <button type="button" class="mini-btn" data-swap="${esc(g.id)}">换兵种</button>
                    ${!g.isCommander ? `<button type="button" class="mini-btn danger" data-fire="${esc(g.id)}">解编</button>` : ''}
                  </div>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>
      <div class="section-card">
        <div style="font-size:12px;color:var(--ink-muted);">待召名册：本系 <b>${fac.pool.length}</b> 人 · 在野 <b>${s.globalPool.length}</b> 人。点任意兵种或特技标签即可查看词典说明。</div>
      </div>
    </div>`;

  document.getElementById('btn-army-rec').addEventListener('click', () => { if (fac.capital) openRecruitModal(fac.capital); });
  pane.querySelectorAll('[data-reinf]').forEach(b => b.addEventListener('click', () => {
    const r = E().reinforceUnit(s, s.playerFid, b.dataset.reinf); showToast(r.msg); saveGame(); renderTopbar(); renderArmy();
  }));
  pane.querySelectorAll('[data-swap]').forEach(b => b.addEventListener('click', () => openSwapUnitModal(b.dataset.swap)));
  pane.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', () => openMoveCityModal(b.dataset.move)));
  pane.querySelectorAll('[data-fire]').forEach(b => b.addEventListener('click', () => {
    const g = s.generals[b.dataset.fire];
    if (g && confirm(`确定将 ${g.name} 解编返回名册？`)) {
      const r = E().fireGeneral(s, s.playerFid, g.id); showToast(r.msg); saveGame(); renderTopbar(); renderArmy();
    }
  }));
}

function openMoveCityModal(uid) {
  const s = UI.state, g = s.generals[uid], cities = E().factionCities(s, s.playerFid), root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="mv-bg"><div class="modal-box">
      <div class="modal-head"><h3 class="modal-title">${esc(g.name)} · 免费调防</h3><button type="button" class="mini-btn" id="mv-close">取消</button></div>
      <div class="modal-body">
        ${cities.map(c => `<div class="diplo-row"><div><div class="diplo-name">${esc(c.name)}</div><div class="diplo-sub">${esc(D().TERRAIN_LABEL[c.terrain])} · 商业${c.trade} · 治安${c.security}%</div></div><button type="button" class="pill-btn" data-mv-cid="${esc(c.id)}" ${g.assignedCity === c.id ? 'disabled' : ''}>${g.assignedCity === c.id ? '现驻' : '调往'}</button></div>`).join('')}
      </div>
    </div></div>`;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('mv-close').addEventListener('click', close);
  document.getElementById('mv-bg').addEventListener('click', e => { if (e.target.id === 'mv-bg') close(); });
  root.querySelectorAll('[data-mv-cid]').forEach(b => b.addEventListener('click', () => {
    const r = E().assignGeneralCity(s, s.playerFid, uid, b.dataset.mvCid); showToast(r.msg); saveGame(); close(); renderArmy();
  }));
}

function openSwapUnitModal(uid) {
  const s = UI.state, g = s.generals[uid], st = E().calcStats(s, s.playerFid), root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="sw-bg"><div class="modal-box">
      <div class="modal-head"><h3 class="modal-title">${esc(g.name)} · 更换兵种</h3><button type="button" class="mini-btn" id="sw-close">关闭</button></div>
      <div class="modal-body">
        ${Object.values(D().UNIT_TYPES).map(ut => {
          const hasB = !ut.reqBuilding || E().factionCities(s, s.playerFid).some(c => c.buildings.includes(ut.reqBuilding));
          const cost = Math.round(ut.cost * 0.65 * (st.recruitMult || 1)), cur = g.unitType === ut.id;
          return `<div class="diplo-row"><div style="flex:1;min-width:0;"><div class="diplo-name">${termSpan('u_' + ut.id, ut.name)} <small style="color:var(--gold)">资金${cost} · 补给${ut.supplyUse}</small></div><div class="diplo-sub">${esc(ut.desc)}</div></div><button type="button" class="pill-btn" data-new-ut="${esc(ut.id)}" ${cur || !hasB ? 'disabled' : ''}>${cur ? '已装' : hasB ? '换装' : '缺设施'}</button></div>`;
        }).join('')}
      </div>
    </div></div>`;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('sw-close').addEventListener('click', close);
  document.getElementById('sw-bg').addEventListener('click', e => { if (e.target.id === 'sw-bg') close(); });
  root.querySelectorAll('[data-new-ut]').forEach(b => b.addEventListener('click', () => {
    const r = E().changeUnitType(s, s.playerFid, uid, b.dataset.newUt); showToast(r.msg); if (r.ok) { saveGame(); close(); renderTopbar(); renderArmy(); }
  }));
}

// ─── 政体与透明外交页 ─────────────────────────────────────────
function renderPol() {
  const s = UI.state;
  if (!s) return;
  const fac = s.factions[s.playerFid], st = E().calcStats(s, s.playerFid), pane = document.getElementById('tab-pol');

  const reformBanner = fac.reform ? (() => {
    const catDef = D().POLICIES[fac.reform.cat], opt = catDef.options[fac.reform.target];
    const pct = Math.min(100, Math.round((fac.reform.progress / fac.reform.needed) * 100));
    return `
      <div class="reform-banner">
        <div class="reform-top"><span>改革中：${esc(catDef.label)} → 【${esc(opt.name)}】</span><button type="button" class="mini-btn" id="btn-cancel-reform">中止</button></div>
        <div class="reform-bar"><div class="reform-fill" style="width:${pct}%"></div></div>
        <div style="font-size:11px;color:var(--ink-muted);">进度 ${fac.reform.progress}/${fac.reform.needed}（每回合 += ${termSpan('ap', '剩余AP')}×2 + ${termSpan('reformPower', '改革力 ' + st.reformPower)}）</div>
      </div>`;
  })() : `<div style="font-size:12px;color:var(--ink-muted);margin-bottom:9px;">当前 ${termSpan('corrupt', '腐败 ' + st.corruption + '%')} · ${termSpan('reformPower', '改革力 ' + st.reformPower)}（基${st.reformParts.base}+大${st.reformParts.uni}+政${st.reformParts.gov}${st.reformParts.policy >= 0 ? '+' : ''}${st.reformParts.policy}）</div>`;

  const polHtml = Object.entries(D().POLICIES).map(([cat, def]) => `
    <div class="pol-cat">
      <div class="pol-cat-label">${termSpan(cat + '_cat', def.label)}</div>
      <div class="pol-grid">
        ${Object.values(def.options).map(opt => {
          const isCur = fac.policies[cat] === opt.id;
          const isTgt = fac.reform?.cat === cat && fac.reform?.target === opt.id;
          const est = !isCur ? E().estimateReformTurns(s, s.playerFid, cat, opt.id) : null;
          return `
            <button type="button" class="pol-opt ${isCur ? 'active' : ''} ${isTgt ? 'target' : ''}" data-cat="${esc(cat)}" data-opt="${esc(opt.id)}">
              <div class="pol-opt-name"><span>${esc(opt.name)}</span><small style="color:${isCur ? 'var(--jade)' : isTgt ? 'var(--crimson)' : 'var(--ink-soft)'};">${isCur ? '实施中' : isTgt ? '改革中' : `耗${opt.cost}`}</small></div>
              <div class="pol-opt-desc">${esc(opt.desc)}</div>
              ${est ? `<div class="pol-opt-est">需${est.needed}进度 · 约${est.turnsNoAp}回合（留1AP约${est.turnsWith1Ap}回合）</div>` : ''}
            </button>`;
        }).join('')}
      </div>
    </div>`).join('');

  const others = Object.values(s.factions).filter(f => f.id !== s.playerFid && !f.eliminated)
    .sort((a, b) => (fac.wars[b.id] ? 1 : 0) - (fac.wars[a.id] ? 1 : 0) || (fac.allies[b.id] ? 1 : 0) - (fac.allies[a.id] ? 1 : 0));

  const diploRows = others.map(f => {
    const isWar = !!fac.wars[f.id], isAlly = !!fac.allies[f.id], rel = fac.relations[f.id] || 0;
    const peaceEx = isWar ? E().explainDiplomacyChance(s, s.playerFid, f.id, 'peace') : null;
    const allyEx = (!isWar && !isAlly) ? E().explainDiplomacyChance(s, s.playerFid, f.id, 'ally') : null;
    return `
      <div class="diplo-row">
        <div class="diplo-info">
          <div class="diplo-dot" style="background:${esc(f.color)}"></div>
          <div>
            <div class="diplo-name">${esc(f.short)} <small style="color:var(--ink-muted);font-weight:600;">${E().factionCities(s, f.id).length}城</small></div>
            <div class="diplo-sub" style="color:${isWar ? 'var(--crimson)' : isAlly ? 'var(--jade)' : 'var(--ink-muted)'};">${isWar ? '交战中' : isAlly ? '同盟国' : `关系 ${rel}`}</div>
          </div>
        </div>
        <div class="diplo-btns">
          ${isWar
            ? `<button type="button" class="mini-btn accent" data-dp="peace" data-to="${esc(f.id)}">议和 ${peaceEx.chance}%</button><button type="button" class="mini-btn q" data-dpq="peace" data-to="${esc(f.id)}">?</button>`
            : `<button type="button" class="mini-btn" data-dp="improve" data-to="${esc(f.id)}">修好</button>
               ${!isAlly ? `<button type="button" class="mini-btn accent" data-dp="ally" data-to="${esc(f.id)}">结盟 ${allyEx.chance}%</button><button type="button" class="mini-btn q" data-dpq="ally" data-to="${esc(f.id)}">?</button>` : ''}
               <button type="button" class="mini-btn danger" data-dp="declareWar" data-to="${esc(f.id)}">宣战</button>`}
        </div>
      </div>`;
  }).join('');

  pane.innerHTML = `
    <div class="page-pad">
      <div class="section-card">
        <div class="section-head"><h2 class="section-title">${termSpan('reform', '政体国策与改革')}</h2></div>
        ${reformBanner}${polHtml}
      </div>
      <div class="section-card">
        <div class="section-head"><h2 class="section-title">${termSpan('diplo', '外交与列强')}</h2><span style="font-size:11px;color:var(--ink-muted);">点「?」看成功率明细</span></div>
        ${diploRows}
      </div>
    </div>`;

  document.getElementById('btn-cancel-reform')?.addEventListener('click', () => {
    const r = E().cancelReform(s, s.playerFid); showToast(r.msg); saveGame(); renderPol();
  });
  pane.querySelectorAll('.pol-opt').forEach(b => b.addEventListener('click', () => {
    const r = E().startReform(s, s.playerFid, b.dataset.cat, b.dataset.opt); showToast(r.msg); saveGame(); renderPol();
  }));
  pane.querySelectorAll('[data-dp]').forEach(b => b.addEventListener('click', () => {
    const r = E().diplomacyAction(s, s.playerFid, b.dataset.to, b.dataset.dp); showToast(r.msg); saveGame(); renderTopbar(); renderMap(); renderPol();
  }));
  pane.querySelectorAll('[data-dpq]').forEach(b => b.addEventListener('click', () => openDiploExplainModal(b.dataset.to, b.dataset.dpq)));
}

function openDiploExplainModal(toFid, action) {
  const s = UI.state, other = s.factions[toFid], ex = E().explainDiplomacyChance(s, s.playerFid, toFid, action);
  if (!ex || !other) return;
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="dpq-bg"><div class="modal-box">
      <div class="modal-head"><h3 class="modal-title">${esc(other.short)} · ${action === 'peace' ? '议和' : '结盟'}成功率拆解</h3><button type="button" class="mini-btn" id="dpq-close">关闭</button></div>
      <div class="modal-body">
        ${ex.parts.map(p => `<div class="explain-row"><span>${esc(p.label)}</span><b>${esc(p.val)}</b></div>`).join('')}
        <div class="explain-row total"><span>最终成功率</span><span>${ex.chance}%</span></div>
      </div>
    </div></div>`;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('dpq-close').addEventListener('click', close);
  document.getElementById('dpq-bg').addEventListener('click', e => { if (e.target.id === 'dpq-bg') close(); });
}

// ─── 独立「百科 / 图鉴」页（5 个子标签）────────────────────────
function renderEncy() {
  const s = UI.state, pane = document.getElementById('tab-ency');
  const tabs = [['unit', '兵种相克'], ['terrain', '地形矩阵'], ['fac', '设施图鉴'], ['pol', '政体总表'], ['timeline', '历史年表']];
  let body = '';

  if (UI.encySub === 'unit') {
    body = `
      <div class="section-card">
        <h3 class="section-title" style="margin-bottom:8px;">6 大经典兵种属性</h3>
        <div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>兵种</th><th>费</th><th>补</th><th>攻</th><th>防</th><th>火</th><th>机</th><th>士</th></tr></thead>
          <tbody>${Object.values(D().UNIT_TYPES).map(u => `<tr><td><button type="button" class="term" data-term="u_${u.id}">${esc(u.name)}</button></td><td>${u.cost}</td><td>${u.supplyUse}</td><td>${u.atk}</td><td>${u.def}</td><td>${u.fire}</td><td>${u.ini}</td><td>${u.morale}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>
      <div class="section-card">
        <h3 class="section-title" style="margin-bottom:8px;">兵种相克关系（伤害加成）</h3>
        ${D().COUNTER_SUMMARY.map(c => `<div class="explain-row"><span><b>${esc(c.atk)}</b> 克 <b>${esc(c.target)}</b> <small style="color:var(--ink-muted)">(${esc(c.cond)})</small></span><b style="color:var(--jade)">${esc(c.bonus)}</b></div>`).join('')}
      </div>`;
  } else if (UI.encySub === 'terrain') {
    body = `
      <div class="section-card">
        <h3 class="section-title" style="margin-bottom:8px;">兵种 × 地形修正（%）</h3>
        <div style="overflow-x:auto;"><table class="data-table">
          <thead><tr><th>兵种</th>${D().TERRAIN_ORDER.map(t => `<th>${D().TERRAIN_LABEL[t]}</th>`).join('')}</tr></thead>
          <tbody>${Object.values(D().UNIT_TYPES).map(u => `<tr><td><b>${esc(u.name)}</b></td>${D().TERRAIN_ORDER.map(t => {
            const v = u.terrain[t] || 0;
            const cls = v > 0 ? 't-pos' : v < 0 ? 't-neg' : 't-zero';
            return `<td class="${cls}">${v > 0 ? '+' : ''}${v}%</td>`;
          }).join('')}</tr>`).join('')}</tbody>
        </table></div>
        <div style="font-size:11.5px;color:var(--ink-muted);margin-top:8px;">绿色为有利地形，红色为不利地形（如骑兵/坦克严重畏惧都市巷战与险峻山地）。</div>
      </div>`;
  } else if (UI.encySub === 'fac') {
    body = `
      <div class="section-card">
        <h3 class="section-title" style="margin-bottom:8px;">12 种据点设施图鉴</h3>
        ${Object.values(D().BUILDINGS).map(b => `<div class="diplo-row"><div style="flex:1;min-width:0;"><div class="diplo-name">${termSpan('b_' + b.id, b.name)} <small style="color:var(--gold)">资金 ${b.cost}</small></div><div class="diplo-sub">${esc(b.desc)}</div></div></div>`).join('')}
      </div>`;
  } else if (UI.encySub === 'pol') {
    body = Object.entries(D().POLICIES).map(([cat, def]) => `
      <div class="section-card">
        <h3 class="section-title" style="margin-bottom:6px;">${esc(def.label)}</h3>
        ${Object.values(def.options).map(o => `<div class="diplo-row"><div style="flex:1;"><div class="diplo-name">${esc(o.name)} <small style="color:var(--gold)">耗 ${o.cost}</small></div><div class="diplo-sub">${esc(o.desc)}</div></div></div>`).join('')}
      </div>`).join('');
  } else if (UI.encySub === 'timeline') {
    const list = EV().getTimelineForFaction(s.playerFid);
    const histMap = Object.fromEntries((s.eventHistory || []).map(h => [h.id, h]));
    body = `
      <div class="section-card">
        <h3 class="section-title" style="margin-bottom:6px;">历史年表（已触发 ${Object.keys(histMap).length}/${list.length}）</h3>
        ${list.map(ev => {
          const h = histMap[ev.id];
          return `
            <div class="tl-item">
              ${h ? `<div class="tl-thumb"><img src="${esc(DB().IMG_BASE)}e/${esc(ev.img)}" alt="${esc(ev.title)}" loading="lazy" onerror="this.remove()"></div>`
                  : `<div class="tl-thumb locked">${esc(D().shortDateV4(ev.turn))}</div>`}
              <div class="tl-body">
                <div class="tl-date">${esc(D().formatDateV4(ev.turn))} ${h ? '· 已发生' : '· 待发生'}</div>
                <div class="tl-title">${esc(ev.title)}</div>
                <div class="tl-note">${h ? `决议：<b>${esc(h.choiceLabel)}</b>（${esc(h.effText)}）` : '届时将按月自动弹出，附历史配图与透明选择支。'}</div>
              </div>
            </div>`;
        }).join('')}
      </div>`;
  }

  pane.innerHTML = `
    <div class="ency-tabs">${tabs.map(([k, l]) => `<button type="button" class="ency-tab ${UI.encySub === k ? 'active' : ''}" data-ency="${k}">${l}</button>`).join('')}</div>
    <div class="page-pad">${body}</div>`;
  pane.querySelectorAll('[data-ency]').forEach(b => b.addEventListener('click', () => {
    UI.encySub = b.dataset.ency; renderEncy();
  }));
}

// ─── 战前六格布阵（含敌方守军情报对比）──────────────────────────
function openFormationModal(cityId, defFid) {
  const s = UI.state, ready = s.factions[s.playerFid].generals.filter(id => s.generals[id]?.hp > 0);
  UI.formationDraft = { cityId, defFid, form: E().autoFillFormation(s, ready.slice(0, 6)), pickedGid: ready[0] || null };
  renderFormationModal();
}

function renderFormationModal() {
  const s = UI.state, dr = UI.formationDraft;
  if (!dr) return;
  const city = s.cities[dr.cityId], defFac = s.factions[dr.defFid];
  const ready = s.factions[s.playerFid].generals.filter(id => s.generals[id]?.hp > 0);
  const defIntel = E().previewDefenders(s, dr.defFid, dr.cityId);
  const placedSet = new Set(Object.values(dr.form).filter(Boolean));
  const slotLabel = { LF: '左前', CF: '中前', RF: '右前', LB: '左后', CB: '中后', RB: '右后' };

  const renderSlot = sl => {
    const gid = dr.form[sl], g = gid ? s.generals[gid] : null, ut = g ? D().UNIT_TYPES[g.unitType] : null;
    const tp = ut ? (ut.terrain[city.terrain] || 0) : 0;
    return `<button type="button" class="form-slot ${g ? 'filled' : ''}" data-slot="${sl}">
      <span class="form-slot-tag">${slotLabel[sl]}</span>
      ${g ? `<span class="form-slot-name">${esc(g.name)}</span><span class="form-slot-ut">${esc(ut.name)} ${tp ? (tp > 0 ? `+${tp}%` : `${tp}%`) : ''}</span>` : `<span style="font-size:10.5px;color:var(--ink-soft);">空位</span>`}
    </button>`;
  };

  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="form-bg"><div class="modal-box">
      <div class="modal-head"><h3 class="modal-title">进攻 ${esc(city.name)}（${esc(D().TERRAIN_LABEL[city.terrain])}）</h3><button type="button" class="mini-btn" id="form-close">取消</button></div>
      <div class="modal-body">
        <div class="enemy-intel">
          <b style="color:var(--crimson)">敌方情报（${esc(defFac.short)} · ${defIntel.length}部${city.buildings.includes('fort') ? ' · 含防御工事!' : ''}）：</b><br>
          ${defIntel.map(d => `${esc(d.name)}(${esc(d.unitShort)}Lv${d.lv} 血${d.hp})`).join('、') || '无守军'}
        </div>
        <div class="form-row-label"><span>前排（掩护后排）</span><span>${termSpan('flank', '三翼规则')}</span></div>
        <div class="form-grid">${['LF', 'CF', 'RF'].map(renderSlot).join('')}</div>
        <div class="form-row-label"><span>后排（炮兵全屏炮击）</span><button type="button" class="mini-btn" id="btn-auto-fill" style="padding:2px 8px;">一键布阵</button></div>
        <div class="form-grid">${['LB', 'CB', 'RB'].map(renderSlot).join('')}</div>
        <div class="pick-chips">${ready.map(id => {
          const g = s.generals[id];
          return `<button type="button" class="pick-chip ${dr.pickedGid === id ? 'selected' : ''} ${placedSet.has(id) ? 'placed' : ''}" data-pick="${esc(id)}">${esc(g.name)}·${esc(D().UNIT_TYPES[g.unitType].short)}</button>`;
        }).join('')}</div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn-secondary" id="btn-fight-auto" style="flex:0.8;">自动战斗</button>
        <button type="button" class="btn-primary" id="btn-fight-manual" style="flex:1.2;">手动战斗</button>
      </div>
    </div></div>`;

  const close = () => { UI.formationDraft = null; root.innerHTML = ''; };
  document.getElementById('form-close').addEventListener('click', close);
  document.getElementById('form-bg').addEventListener('click', e => { if (e.target.id === 'form-bg') close(); });
  document.getElementById('btn-auto-fill').addEventListener('click', () => { dr.form = E().autoFillFormation(s, ready.slice(0, 6)); renderFormationModal(); });
  root.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => { dr.pickedGid = b.dataset.pick; renderFormationModal(); }));
  root.querySelectorAll('[data-slot]').forEach(b => b.addEventListener('click', () => {
    const sl = b.dataset.slot; if (!dr.pickedGid) return;
    for (const k of E().BATTLE_SLOTS) if (dr.form[k] === dr.pickedGid) dr.form[k] = null;
    dr.form[sl] = dr.form[sl] === dr.pickedGid ? null : dr.pickedGid;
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
      UI.battle = battle; UI.battleCmd = 'assault'; UI.previewTarget = null; UI.lastFloatHits = []; UI.battleBusy = false;
      renderBattleScreen(); maybeRunEnemyBattleTurn();
    }
  };
  document.getElementById('btn-fight-manual').addEventListener('click', () => launch(false));
  document.getElementById('btn-fight-auto').addEventListener('click', () => launch(true));
}

// ─── 六格三翼全屏战斗（含行动顺序条 + 透明攻击预览）─────────────
function renderBattleScreen() {
  const root = document.getElementById('battle-root'), b = UI.battle;
  if (!b) { root.innerHTML = ''; return; }
  const actor = E().getCurrentActor(b);
  const isPlayerTurn = !!(actor && actor.side === 'atk' && !UI.battleBusy && !b.winner);
  if (isPlayerTurn && actor.unit.isRanged) UI.battleCmd = 'shoot';
  const validArr = isPlayerTurn ? E().getValidTargets(b, actor) : [];
  const validSet = new Set(validArr);
  const order = E().getUpcomingOrder(b, 7);
  const slotLabel = { LF: '左前', CF: '中前', RF: '右前', LB: '左后', CB: '中后', RB: '右后' };

  const renderSlot = (side, sl) => {
    const u = b[side][sl];
    const isActor = !!(actor && actor.side === side && actor.slot === sl);
    const isTarget = !!(isPlayerTurn && side === 'def' && validSet.has(sl));
    const isPrevSel = !!(UI.previewTarget && side === 'def' && (UI.previewTarget === sl || UI.previewTarget === 'AOE') && validSet.has(sl));
    const floats = (UI.lastFloatHits || []).filter(h => h.side === side && h.slot === sl);
    const shake = floats.some(h => h.kind !== 'buff') ? 'hit-shake' : '';
    if (!u) return `<div class="b-slot"><span class="b-pos-tag">${slotLabel[sl]}</span></div>`;
    const hpPct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
    const tp = u.breakdown?.terrPct || 0;
    const mPips = Array.from({ length: u.maxMorale }, (_, i) => `<i class="m-pip ${i < u.morale ? 'on' : ''}"></i>`).join('');
    return `
      <div class="b-slot has-unit ${u.alive ? '' : 'dead'} ${isActor ? 'actor' : ''} ${isTarget ? 'targetable' : ''} ${isPrevSel ? 'preview-sel' : ''} ${shake}" data-bside="${side}" data-bslot="${sl}">
        ${floats.map(h => h.kind === 'buff' ? `<div class="float-num buff">${esc(h.text || '防御')}</div>` : `<div class="float-num">-${h.dmg}${h.killed ? '!' : ''}</div>`).join('')}
        ${tp ? `<span class="b-terr-badge ${tp > 0 ? 'pos' : 'neg'}">${tp > 0 ? '+' : ''}${tp}%</span>` : ''}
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
          <div class="b-morale-row"><span class="m-pips">${mPips}</span>${u.defending ? '<span class="b-def-tag">守</span>' : `<span>机${u.ini}</span>`}</div>
        </div>
      </div>`;
  };

  // 中央条：若选中了预览目标，显示透明伤害拆解浮条！
  let centerHtml = `<div class="battle-center-bar">${esc(b.logs[0] || '')}</div>`;
  if (isPlayerTurn && UI.previewTarget) {
    const pv = E().previewAttack(b, actor, actor.unit.isRanged ? 'shoot' : UI.battleCmd, UI.previewTarget === 'AOE' ? validArr[0] : UI.previewTarget);
    if (pv && pv.isAoe) {
      centerHtml = `
        <div class="battle-preview-box">
          <div class="bp-info">
            <div class="bp-head">炮击全军预览（降士气几率 ${pv.moraleChance}%）</div>
            <div class="bp-dmg">${pv.targets.map(t => `${esc(t.name)}:${t.minDmg}~${t.maxDmg}${t.canKill ? '!' : ''}`).join(' · ')}</div>
            <div class="bp-tags">${pv.bonusTags.join(' · ') || '无额外修正'}</div>
          </div>
          <button type="button" class="bp-confirm" id="btn-pv-confirm">确认开炮</button>
        </div>`;
    } else if (pv) {
      centerHtml = `
        <div class="battle-preview-box">
          <div class="bp-info">
            <div class="bp-head">${pv.action === 'assault' ? '突击' : '射击'}预览：${esc(pv.actorName)} → ${esc(pv.targetName)}${pv.ctrPct ? `（${esc(pv.ctrLabel)}+${pv.ctrPct}%）` : ''}</div>
            <div class="bp-dmg">伤害 <b>${pv.minDmg}~${pv.maxDmg}</b>${pv.canKill ? '（有机会击溃!）' : ''} · 反击 ${pv.counterMax ? `${pv.counterMin}~${pv.counterMax}` : '无'}</div>
            <div class="bp-tags">士气×${pv.moraleMult.toFixed(2)}${pv.targetDefending ? ' · 敌防御减半' : ''}${pv.bonusTags.length ? ' · ' + pv.bonusTags.join(' · ') : ''}</div>
          </div>
          <button type="button" class="bp-confirm" id="btn-pv-confirm">确认出手</button>
        </div>`;
    }
  }

  root.innerHTML = `
    <div class="battle-screen">
      <div class="battle-head">
        <div>
          <div class="battle-title">${esc(b.cityName)}争夺战 · ${esc(b.terrainLabel)}</div>
          <div class="battle-sub">${esc(b.atkName)} ⚔ ${esc(b.defName)}${b.hasFort ? ' · 敌有防御工事' : ''}</div>
        </div>
        <div class="battle-round-badge">第 ${b.round}/${E().MAX_BATTLE_ROUNDS} 回合</div>
      </div>
      <div class="order-strip">
        <span class="order-label">出手序:</span>
        ${order.map(o => `<span class="order-chip ${o.side} ${o.isCurrent ? 'now' : ''}">${esc(o.name)}·${esc(o.unitShort)}</span>`).join('')}
      </div>
      <div class="battle-field">
        <div class="army-side">
          <div class="army-label"><span>敌军 · ${esc(b.defName)}</span><span>后排在上 · 前排在下</span></div>
          <div class="b-grid">${['LB', 'CB', 'RB'].map(sl => renderSlot('def', sl)).join('')}</div>
          <div class="b-grid">${['LF', 'CF', 'RF'].map(sl => renderSlot('def', sl)).join('')}</div>
        </div>
        ${centerHtml}
        <div class="army-side">
          <div class="b-grid">${['LF', 'CF', 'RF'].map(sl => renderSlot('atk', sl)).join('')}</div>
          <div class="b-grid">${['LB', 'CB', 'RB'].map(sl => renderSlot('atk', sl)).join('')}</div>
          <div class="army-label"><span>我军 · ${esc(b.atkName)}</span><span>前排在上 · 后排在下</span></div>
        </div>
      </div>
      <div class="battle-deck">
        <div class="battle-actor-prompt">${!actor ? '战斗结算中…' : isPlayerTurn ? `轮到【${actor.unit.name}·${actor.unit.unitName}】${UI.state.previewMode ? '（点敌预览再点确认）' : '（单击直打）'}` : `敌方【${actor.unit.name}】行动中…`}</div>
        <div class="battle-cmds">
          <button type="button" class="b-cmd ${UI.battleCmd === 'assault' ? 'selected' : ''}" id="cmd-assault" ${!isPlayerTurn || actor?.unit.isRanged ? 'disabled' : ''}>突击<small>高伤近战</small></button>
          <button type="button" class="b-cmd ${UI.battleCmd === 'shoot' ? 'selected' : ''}" id="cmd-shoot" ${!isPlayerTurn ? 'disabled' : ''}>${actor?.unit.isRanged ? '炮击' : '射击'}<small>${actor?.unit.isRanged ? '轰击全军' : '无反击'}</small></button>
          <button type="button" class="b-cmd" id="cmd-defend" ${!isPlayerTurn ? 'disabled' : ''}>防御<small>减伤+士气</small></button>
          <button type="button" class="b-cmd" id="cmd-quick" ${!isPlayerTurn ? 'disabled' : ''}>速攻<small>自动出招</small></button>
        </div>
        <div class="battle-sub-row">
          <button type="button" class="battle-auto-btn" id="btn-battle-finish">一键自动打完</button>
          <button type="button" class="battle-mode-btn" id="btn-pv-toggle">${UI.state.previewMode ? '预览确认' : '单击直打'}</button>
          <button type="button" class="battle-retreat-btn" id="btn-battle-retreat">撤退</button>
        </div>
      </div>
    </div>`;

  document.getElementById('cmd-assault')?.addEventListener('click', () => { UI.battleCmd = 'assault'; UI.previewTarget = null; renderBattleScreen(); });
  document.getElementById('cmd-shoot')?.addEventListener('click', () => {
    if (!isPlayerTurn) return;
    if (actor.unit.isRanged) {
      if (UI.state.previewMode && UI.previewTarget !== 'AOE') { UI.previewTarget = 'AOE'; renderBattleScreen(); }
      else performBattleAction('shoot', validArr[0]);
    } else { UI.battleCmd = 'shoot'; UI.previewTarget = null; renderBattleScreen(); }
  });
  document.getElementById('cmd-defend')?.addEventListener('click', () => { if (isPlayerTurn) performBattleAction('defend'); });
  document.getElementById('cmd-quick')?.addEventListener('click', () => {
    if (!isPlayerTurn) return;
    performBattleAction(actor.unit.isRanged ? 'shoot' : UI.battleCmd, validArr[0]);
  });
  document.getElementById('btn-pv-confirm')?.addEventListener('click', () => {
    if (!isPlayerTurn || !UI.previewTarget) return;
    performBattleAction(actor.unit.isRanged ? 'shoot' : UI.battleCmd, UI.previewTarget === 'AOE' ? validArr[0] : UI.previewTarget);
  });
  document.getElementById('btn-pv-toggle')?.addEventListener('click', () => {
    UI.state.previewMode = !UI.state.previewMode; UI.previewTarget = null; saveGame(); renderBattleScreen();
  });
  document.getElementById('btn-battle-finish')?.addEventListener('click', () => { E().resolveAutoBattle(b); finishBattle(); });
  document.getElementById('btn-battle-retreat')?.addEventListener('click', () => {
    if (confirm('确认撤退？保留现存主力返回据点。')) { E().executeAction(b, 'retreat'); finishBattle(); }
  });

  root.querySelectorAll('.b-slot.targetable').forEach(el => el.addEventListener('click', () => {
    if (!isPlayerTurn) return;
    const sl = el.dataset.bslot;
    if (UI.state.previewMode && !(actor.unit.isRanged ? UI.previewTarget === 'AOE' : UI.previewTarget === sl)) {
      UI.previewTarget = actor.unit.isRanged ? 'AOE' : sl;
      renderBattleScreen();
    } else {
      performBattleAction(actor.unit.isRanged ? 'shoot' : UI.battleCmd, sl);
    }
  }));
}

function performBattleAction(action, targetSlot) {
  const b = UI.battle;
  if (!b || UI.battleBusy || b.winner) return;
  UI.previewTarget = null;
  const res = E().executeAction(b, action, targetSlot);
  UI.lastFloatHits = res.hits || [];
  if (b.winner) { renderBattleScreen(); setTimeout(finishBattle, 520); return; }
  UI.battleBusy = true; renderBattleScreen();
  setTimeout(() => { UI.lastFloatHits = []; UI.battleBusy = false; maybeRunEnemyBattleTurn(); }, 400);
}

function maybeRunEnemyBattleTurn() {
  const b = UI.battle;
  if (!b) return;
  if (b.winner) { finishBattle(); return; }
  const actor = E().getCurrentActor(b);
  if (!actor) { finishBattle(); return; }
  if (actor.side === 'atk') {
    UI.battleCmd = actor.unit.isRanged ? 'shoot' : 'assault';
    renderBattleScreen(); return;
  }
  UI.battleBusy = true; renderBattleScreen();
  setTimeout(() => {
    const res = E().stepBattleAI(b);
    UI.lastFloatHits = res?.hits || [];
    if (b.winner) { renderBattleScreen(); setTimeout(finishBattle, 520); return; }
    renderBattleScreen();
    setTimeout(() => { UI.lastFloatHits = []; UI.battleBusy = false; maybeRunEnemyBattleTurn(); }, 420);
  }, 280);
}

function finishBattle() {
  const b = UI.battle;
  if (!b) return;
  const res = E().applyBattleResult(UI.state, b);
  UI.battle = null; UI.battleBusy = false; UI.previewTarget = null; UI.lastFloatHits = [];
  saveGame(); renderBattleScreen(); renderAll(); openBattleResultModal(b, res);
}

function openBattleResultModal(b, res) {
  const win = res.winner === 'atk', root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop"><div class="modal-box">
      <div class="modal-head"><h3 class="modal-title" style="color:${win ? 'var(--jade)' : 'var(--crimson)'}">${win ? (res.fortBroken ? '突破工事！' : '大获全胜！') : (b.retreated ? '撤退整补' : '攻势受挫')}</h3></div>
      <div class="modal-body">
        <p style="font-size:14px;font-weight:800;margin:0 0 8px;">${esc(res.msg)}</p>
        <p style="font-size:12.5px;color:var(--ink-muted);margin:0;">${esc(b.cityName)}争夺战共 ${b.round} 回合。${res.levelUps?.length ? `<br><b style="color:var(--gold)">升级：${esc(res.levelUps.join('、'))}</b>` : ''}</p>
      </div>
      <div class="modal-foot"><button type="button" class="btn-primary" id="btn-bres-ok">返回舆图</button></div>
    </div></div>`;
  document.getElementById('btn-bres-ok').addEventListener('click', () => { root.innerHTML = ''; if (UI.state.winner) openWinnerModal(); });
}

// ─── 菜单与胜负 ───────────────────────────────────────────────
function openMenuModal() {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="menu-bg"><div class="modal-box">
      <div class="modal-head"><h3 class="modal-title">民国沙盘 v${esc(D().APP_VERSION)} · 菜单</h3><button type="button" class="mini-btn" id="menu-close">关闭</button></div>
      <div class="modal-body">
        <p style="font-size:12.5px;line-height:1.55;margin:0 0 12px;">
          本版已完整恢复 <b>按月自动历史事件（33张配图）</b>、<b>全站虚线可点词典</b>、<b>独立 5 子表百科页</b>、<b>公式/外交成功率拆解</b> 以及 <b>六格三翼行动顺序条与战前伤害预览</b>。
        </p>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn-secondary" id="btn-exp" style="flex:1;">复制存档码</button>
          <button type="button" class="btn-secondary" id="btn-rst" style="flex:1;color:var(--crimson);">重新开局</button>
        </div>
        <div style="text-align:center;font-size:11.5px;color:var(--ink-soft);margin-top:12px;">
          历史版本：<a href="./v2/" style="color:var(--jade);font-weight:700;text-decoration:none;">v2.1 归档</a> · <a href="./v3/" style="color:var(--jade);font-weight:700;text-decoration:none;">v3.0 归档</a>
        </div>
      </div>
    </div></div>`;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('menu-close').addEventListener('click', close);
  document.getElementById('menu-bg').addEventListener('click', e => { if (e.target.id === 'menu-bg') close(); });
  document.getElementById('btn-exp').addEventListener('click', async () => {
    const code = btoa(unescape(encodeURIComponent(JSON.stringify(UI.state))));
    try { await navigator.clipboard.writeText(code); showToast('存档码已复制'); } catch (_) { prompt('请手动复制：', code); }
  });
  document.getElementById('btn-rst').addEventListener('click', () => {
    if (!confirm('清除进度并重新选择势力？')) return;
    localStorage.removeItem(SAVE_KEY); UI.state = null; close(); renderStartScreen();
  });
}

function openWinnerModal() {
  const w = UI.state?.winner;
  if (!w) return;
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop"><div class="modal-box">
      <div class="modal-head"><h3 class="modal-title">大局已定</h3></div>
      <div class="modal-body"><p style="font-size:16px;font-weight:900;text-align:center;margin:12px 0;">${esc(w.text)}</p></div>
      <div class="modal-foot">
        <button type="button" class="btn-secondary" id="btn-wc" style="flex:1;">继续游览</button>
        <button type="button" class="btn-primary" id="btn-wn" style="flex:1;">再开一局</button>
      </div>
    </div></div>`;
  document.getElementById('btn-wc').addEventListener('click', () => { UI.state.winner = null; root.innerHTML = ''; });
  document.getElementById('btn-wn').addEventListener('click', () => { localStorage.removeItem(SAVE_KEY); UI.state = null; root.innerHTML = ''; renderStartScreen(); });
}

// ─── 导航与启动 ───────────────────────────────────────────────
function switchTab(tab) {
  UI.tab = tab;
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  for (const t of ['map', 'army', 'pol', 'ency']) document.getElementById('tab-' + t).classList.toggle('hidden', tab !== t);
  if (tab === 'map') renderMap();
  if (tab === 'army') renderArmy();
  if (tab === 'pol') renderPol();
  if (tab === 'ency') renderEncy();
}

function renderAll() {
  if (!UI.state) return;
  renderTopbar();
  renderMap();
  if (UI.tab === 'army') renderArmy();
  if (UI.tab === 'pol') renderPol();
  if (UI.tab === 'ency') renderEncy();
}

function boot() {
  // 全局委托：任意带 data-term 的元素一点即弹名词解释气泡！
  document.body.addEventListener('click', e => {
    const el = e.target.closest?.('[data-term]');
    if (!el) return;
    e.stopPropagation();
    openTermTip(el.dataset.term);
  });
  document.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  const saved = loadGame();
  if (saved) {
    UI.state = saved;
    renderAll();
    const cap = saved.factions[saved.playerFid]?.capital;
    if (cap) setTimeout(() => centerMapOnCity(cap, 0.92), 60);
    if (saved.pendingEvent) setTimeout(() => openEventModal(saved.pendingEvent), 260);
  } else {
    renderStartScreen();
  }
}

window.addEventListener('DOMContentLoaded', boot);
})();
