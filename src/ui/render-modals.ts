import { BUILDINGS, BUILD_CATEGORIES, BUILD_ORDER, RESOURCES, TECHS, TECH_BY_ID, loc } from '../game/data';
import type { BuildCategory } from '../game/data';
import { formatTime, t } from '../game/i18n';
import type { AdPlacement, BuildableType, Lang } from '../game/types';
import type { UISnapshot } from '../ui-contract';
import { ic } from './icons';
import { TOOLS, bar, buildCostHtml, clampPct, esc, techForBuilding } from './render-parts';

export type ModalId = 'research' | 'rewards' | 'settings' | 'help' | 'pause' | 'leaderboard' | 'log' | 'goals';
export type ConfirmKind = 'new' | 'restart' | 'menu';

export interface UiLocalState {
  stack: ModalId[];
  confirm: ConfirmKind | null;
  adConfirm: AdPlacement | null;
  buildOpen: boolean;
  buildCat: BuildCategory;
}

export function renderTutorialHtml(s: UISnapshot): string {
  if (s.screen !== 'playing') return '';
  const tip = s.tutorial;
  if (!tip) return '';
  const L = s.lang;
  const btn = tip.action
    ? `<button class="tut-go" data-action="tutorial-go" data-target="${tip.action}">${esc(t(L, tip.action === 'build' ? 'goal.actionBuild' : 'goal.actionResearch'))}</button>`
    : '';
  return `<span class="tut-ic">${ic('target', 'ic-sm')}</span><span class="tut-body"><span class="tut-step">${esc(t(L, 'goal.title'))} · ${esc(t(L, 'goal.step', { n: tip.step, total: tip.total }))}</span><b>${esc(tip.title)}</b><span class="tut-how">${esc(tip.how)}</span></span>${btn}`;
}

export function renderRaidHtml(s: UISnapshot): string {
  const L = s.lang;
  if (s.raid.active) {
    return `${ic('swords', 'ic-sm')}<span>${esc(t(L, 'hud.raidActive', { n: s.raid.raiders }))}</span>`;
  }
  if (s.beacon.active && s.beacon.timeLeft > 0) {
    return `${ic('radio-tower', 'ic-sm')}<span>${esc(t(L, 'hud.beaconTimer', { time: formatTime(s.beacon.timeLeft) }))}</span>`;
  }
  if (s.raid.warning && s.raid.secondsToNext <= 45) {
    return `${ic('triangle-alert', 'ic-sm')}<span>${esc(t(L, 'hud.raidIncoming', { time: formatTime(Math.max(0, s.raid.secondsToNext)) }))}</span>`;
  }
  return '';
}

export function renderBottomHtml(s: UISnapshot, st: UiLocalState): string {
  const L = s.lang;
  const parts: string[] = [];
  const toolActive = s.activeTool !== 'select';
  if (toolActive) {
    let text: string;
    if (s.activeTool === 'build' && s.activeBuild) {
      const def = BUILDINGS[s.activeBuild];
      text = `${t(L, 'tool.buildMode', { name: loc(def.name, L) })} — ${t(L, 'tool.buildHint')}`;
    } else {
      text = t(L, `tool.${s.activeTool}.desc`);
    }
    parts.push(`<div class="tool-desc">${ic('info', 'ic-sm')}<span>${esc(text)}</span></div>`);
  }
  if (st.buildOpen) parts.push(renderBuildSheet(s, st));
  const tools = TOOLS.map((tl) => {
    const active = s.activeTool === tl.tool;
    return `<button class="tool-btn ${active ? 'active' : ''}" data-action="tool" data-tool="${tl.tool}" aria-pressed="${active}" title="${esc(t(L, tl.key))}">
      ${ic(tl.icon)}<span>${esc(t(L, tl.key))}</span>${tl.hotkey && active ? '' : ''}
    </button>`;
  }).join('');
  const buildActive = st.buildOpen || s.activeTool === 'build';
  const buildBtn = `<button class="tool-btn ${buildActive ? 'active' : ''}" data-action="toggle-build" aria-pressed="${buildActive}" aria-expanded="${st.buildOpen}" title="${esc(t(L, 'tool.build'))}">
    ${ic('hammer')}<span>${esc(t(L, 'tool.build'))}</span>
  </button>`;
  parts.push(`<div class="tool-bar" role="toolbar" aria-label="${esc(t(L, 'hud.tasks'))}">${tools}<div class="tool-sep"></div>${buildBtn}</div>`);
  return parts.join('');
}

export function renderBuildSheet(s: UISnapshot, st: UiLocalState): string {
  const L = s.lang;
  const unlocked = new Set<BuildableType>(s.unlockedBuildings);
  const cats = BUILD_CATEGORIES.filter((c) => BUILD_ORDER.some((b) => BUILDINGS[b].buildable && BUILDINGS[b].category === c.id));
  const activeCat = cats.some((c) => c.id === st.buildCat) ? st.buildCat : (cats[0]?.id ?? 'base');
  const tabs = cats
    .map((c) => `<button class="bs-tab ${c.id === activeCat ? 'active' : ''}" data-action="bs-cat" data-cat="${c.id}">${ic(c.icon, 'ic-sm')}${esc(loc(c.name, L))}</button>`)
    .join('');
  const items = BUILD_ORDER.filter((b) => BUILDINGS[b].buildable && BUILDINGS[b].category === activeCat)
    .sort((a, b) => BUILDINGS[a].order - BUILDINGS[b].order)
    .map((b) => {
      const def = BUILDINGS[b];
      const isUnlocked = unlocked.has(b);
      const techId = techForBuilding(b);
      const tech = techId ? TECH_BY_ID[techId] : null;
      const active = s.activeTool === 'build' && s.activeBuild === b;
      if (!isUnlocked) {
        return `<button class="build-card locked ${active ? 'active' : ''}" data-action="build" data-build="${b}">
          <div class="bc-top"><span class="bc-icon">${ic('lock')}</span><span class="bc-name">${esc(loc(def.name, L))}</span></div>
          <span class="bc-lock">${ic('flask-conical', 'ic-sm')}${esc(t(L, 'tool.techLocked', { tech: tech ? loc(tech.name, L) : '' }))}</span>
        </button>`;
      }
      return `<button class="build-card ${active ? 'active' : ''}" data-action="build" data-build="${b}">
        <div class="bc-top"><span class="bc-icon">${ic(def.icon)}</span><span class="bc-name">${esc(loc(def.name, L))}</span></div>
        <span class="bc-desc">${esc(loc(def.desc, L))}</span>
        <span class="bc-cost">${buildCostHtml(def, s.resources, L)}</span>
      </button>`;
    })
    .join('');
  return `<div class="build-sheet" role="dialog" aria-label="${esc(t(L, 'tool.build'))}">
    <div class="bs-head">
      <span class="bs-title">${esc(t(L, 'tool.build'))}</span>
      <button class="sp-close" data-action="bs-close" aria-label="${esc(t(L, 'common.close'))}">${ic('x', 'ic-sm')}</button>
    </div>
    <div class="bs-tabs" role="tablist">${tabs}</div>
    <div class="bs-grid">${items}</div>
  </div>`;
}

function modalShell(opts: {
  icon?: string; iconCls?: string; title: string; sub?: string; body: string; foot?: string; cls?: string; closable?: boolean; lang: Lang;
}): string {
  const close = opts.closable === false ? '' : `<button class="sp-close" data-action="close-top" aria-label="${esc(t(opts.lang, 'common.close'))}">${ic('x')}</button>`;
  return `<div class="modal-backdrop">
    <div class="modal ${opts.cls ?? ''}" role="dialog" aria-modal="true" aria-label="${esc(opts.title)}">
      <div class="modal-head">
        ${opts.icon ? `<span class="mh-icon ${opts.iconCls ?? ''}">${ic(opts.icon)}</span>` : ''}
        <div style="flex:1;min-width:0">
          <h2>${esc(opts.title)}</h2>
          ${opts.sub ? `<div class="mh-sub">${esc(opts.sub)}</div>` : ''}
        </div>
        ${close}
      </div>
      <div class="modal-body">${opts.body}</div>
      ${opts.foot ? `<div class="modal-foot">${opts.foot}</div>` : ''}
    </div>
  </div>`;
}

function renderResearch(s: UISnapshot): string {
  const L = s.lang;
  const tech = s.tech;
  const pct = tech.cost > 0 ? (tech.progress / tech.cost) * 100 : 0;
  const benchHint = tech.benchCount > 0 ? t(L, 'research.benchReady') : t(L, 'research.needBench');
  const cur = tech.selectedId
    ? `<div class="research-current">
        <div class="rc-top">${ic('flask-conical', 'ic-sm')}<b>${esc(t(L, 'research.current', { name: tech.selectedName }))}</b><span class="chip ${tech.benchCount > 0 ? 'good' : 'warn'}">${ic('anvil', 'ic-sm')}${tech.benchCount}</span></div>
        ${bar(pct)}
        <div class="rc-meta"><span>${Math.floor(tech.progress)} / ${tech.cost}</span><span>${esc(benchHint)}</span></div>
      </div>`
    : `<div class="research-current"><div class="rc-top">${ic('info', 'ic-sm')}<b>${esc(t(L, 'research.none'))}</b></div><div class="rc-meta"><span>${esc(t(L, 'research.noneHint'))}</span></div></div>`;

  const items = TECHS.map((tc) => {
    const isDone = s.researchDone.includes(tc.id);
    const missing = tc.requires.filter((r) => !s.researchDone.includes(r));
    const locked = !isDone && missing.length > 0;
    const selected = tech.selectedId === tc.id;
    const unlocks = tc.unlocks
      .map((u) => `<span class="u">${ic(BUILDINGS[u].icon, 'ic-sm')}${esc(loc(BUILDINGS[u].name, L))}</span>`)
      .join('');
    const missingNames = missing.map((m) => loc(TECH_BY_ID[m].name, L)).join(', ');
    return `<button class="tech-item ${isDone ? 'done' : ''} ${selected ? 'selected' : ''} ${locked ? 'locked' : ''}" data-action="research" data-tech="${tc.id}" ${isDone ? 'disabled' : ''}>
      <span class="ti-icon">${ic(isDone ? 'check' : locked ? 'lock' : tc.icon)}</span>
      <span class="ti-body">
        <span class="ti-name">${esc(loc(tc.name, L))}${selected ? `<span class="chip good">${esc(t(L, 'research.selected'))}</span>` : ''}${isDone ? `<span class="chip good">${esc(t(L, 'research.done'))}</span>` : ''}</span>
        <span class="ti-desc">${esc(loc(tc.desc, L))}</span>
        <span class="ti-meta"><span>${esc(t(L, 'research.unlocks'))}:</span>${unlocks}${locked ? `<span class="chip warn">${ic('lock', 'ic-sm')}${esc(t(L, 'research.locked', { names: missingNames }))}</span>` : ''}</span>
      </span>
      ${isDone ? '' : `<span class="ti-side">${selected ? '' : ic('flask-conical', 'ic-sm')}${esc(t(L, 'research.cost', { n: tc.cost }))}</span>`}
    </button>`;
  }).join('');

  return modalShell({
    lang: L, icon: 'flask-conical', title: t(L, 'research.title'), sub: t(L, 'research.points', { n: Math.floor(tech.points) }),
    body: `${cur}<div class="tech-list">${items}</div>`,
    foot: `<button class="btn" data-action="close-top">${esc(t(L, 'common.close'))}</button>`,
    cls: 'wide',
  });
}

function renderRewards(s: UISnapshot): string {
  const L = s.lang;
  const ads = s.adOffers
    .map((o) => {
      const side = o.available
        ? `<button class="btn btn-primary" data-action="ad" data-placement="${o.placement}">${ic('play', 'ic-sm')}${esc(t(L, 'rewards.watch'))}</button>`
        : `<button class="btn" disabled>${ic('timer', 'ic-sm')}${esc(t(L, 'common.soon'))}</button>${o.reason ? `<span class="ao-reason">${esc(o.reason)}</span>` : ''}`;
      return `<div class="ad-offer">
        <span class="ao-icon">${ic(o.icon)}<span class="badge">${esc(o.badge || t(L, 'rewards.adBadge'))}</span></span>
        <span class="ao-body">
          <div class="ao-title">${esc(o.title)}</div>
          <div class="ao-desc">${esc(o.description)}</div>
          <span class="ao-reward">${ic('gift', 'ic-sm')}${esc(o.reward)}</span>
        </span>
        <span class="ao-side">${side}</span>
      </div>`;
    })
    .join('');
  const iaps = s.iapOffers.length
    ? `<div class="section-label">${ic('store', 'ic-sm')}${esc(t(L, 'rewards.iapTitle'))}</div>
       <div class="modal-text">${esc(t(L, 'rewards.iapLead'))}</div>
       ${s.iapOffers
         .map(
           (o) => `<div class="iap-offer">
             <span class="io-icon">${ic(o.icon)}</span>
             <span class="io-body"><div class="io-title">${esc(o.title)}</div><div class="io-desc">${esc(o.description)}</div></span>
             <button class="btn btn-primary" data-action="buy" data-id="${esc(o.id)}" ${s.adBusy ? 'disabled' : ''}>${esc(o.price || t(L, 'common.buy'))}</button>
           </div>`,
         )
         .join('')}`
    : '';
  return modalShell({
    lang: L, icon: 'gift', title: t(L, 'rewards.title'),
    body: `<div class="modal-text">${esc(t(L, 'rewards.lead'))}</div>${ads}${iaps}<div class="ad-note">${ic('info', 'ic-sm')} ${esc(t(L, 'rewards.adNotFinished'))}</div>`,
    foot: `<button class="btn" data-action="close-top">${esc(t(L, 'common.close'))}</button>`,
  });
}

function renderSettings(s: UISnapshot): string {
  const L = s.lang;
  const langRow = `<div class="set-row">
    <div class="sr-body"><div class="sr-title">${ic('flag', 'ic-sm')}${esc(t(L, 'settings.language'))}</div><div class="sr-desc">${esc(t(L, 'settings.autoLang'))}</div></div>
    <div class="lang-switch">
      <button data-action="lang" data-lang="ru" class="${L === 'ru' ? 'active' : ''}" style="min-height:36px">Русский</button>
      <button data-action="lang" data-lang="en" class="${L === 'en' ? 'active' : ''}" style="min-height:36px">English</button>
    </div>
  </div>`;
  const toggle = (key: 'sound' | 'music', icon: string, title: string, on: boolean) => `<div class="set-row">
    <div class="sr-body"><div class="sr-title">${ic(icon, 'ic-sm')}${esc(title)}</div><div class="sr-desc">${esc(t(L, on ? 'common.on' : 'common.off'))}</div></div>
    <button class="toggle ${on ? 'on' : ''}" data-action="toggle-${key}" role="switch" aria-checked="${on}" aria-label="${esc(title)}"></button>
  </div>`;
  return modalShell({
    lang: L, icon: 'settings', title: t(L, 'settings.title'), cls: 'narrow',
    body: `${langRow}${toggle('sound', 'zap', t(L, 'settings.sound'), s.settings.sound)}${toggle('music', 'flask-conical', t(L, 'settings.music'), s.settings.music)}`,
    foot: `<button class="btn" data-action="close-top">${esc(t(L, 'common.close'))}</button>`,
  });
}

function renderHelp(s: UISnapshot): string {
  const L = s.lang;
  const steps = [1, 2, 3, 4, 5]
    .map((n) => `<div class="help-item"><span class="hi-icon">${ic(['hammer', 'pickaxe', 'sprout', 'flask-conical', 'radio-tower'][n - 1])}</span><div><b>${esc(t(L, `help.step${n}.title`))}</b><span>${esc(t(L, `help.step${n}.text`))}</span></div></div>`)
    .join('');
  const keys = `<div class="keys-grid">
    <div class="key-hint"><span class="kbd">Space</span>${esc(t(L, 'hud.pause'))}</div>
    <div class="key-hint"><span class="kbd">1</span><span class="kbd">2</span><span class="kbd">3</span>${esc(t(L, 'hud.speed'))}</div>
    <div class="key-hint"><span class="kbd">V</span><span class="kbd">M</span><span class="kbd">C</span><span class="kbd">G</span><span class="kbd">Z</span><span class="kbd">X</span>${esc(t(L, 'hud.tasks'))}</div>
    <div class="key-hint"><span class="kbd">Esc</span>${esc(t(L, 'tool.rightClickCancel'))}</div>
    <div class="key-hint"><span class="kbd">H</span>${esc(t(L, 'menu.help'))}</div>
    <div class="key-hint"><span class="kbd">Колесо</span>${esc(t(L, 'hud.zoomIn'))} / ${esc(t(L, 'hud.zoomOut'))}</div>
  </div>`;
  return modalShell({
    lang: L, icon: 'circle-help', title: t(L, 'help.title'), cls: 'wide',
    body: `<div class="modal-text">${esc(t(L, 'help.lead'))}</div><div class="help-list">${steps}</div><div class="section-label">${ic('panel-top', 'ic-sm')}${esc(t(L, 'help.hotkeys'))}</div>${keys}`,
    foot: `<button class="btn btn-primary" data-action="close-top">${esc(t(L, 'help.gotIt'))}</button>`,
  });
}

function renderPause(s: UISnapshot, inGame: boolean): string {
  const L = s.lang;
  const body = inGame
    ? `<div class="modal-text">${esc(t(L, 'pause.lead'))}</div>
       <button class="btn btn-primary btn-block" data-action="close-top">${ic('play')}${esc(t(L, 'pause.resume'))}</button>
       <div class="menu-row">
         <button class="btn" data-action="save-now">${ic('save')}${esc(t(L, 'pause.save'))}</button>
         <button class="btn" data-action="open" data-modal="leaderboard">${ic('trophy')}${esc(t(L, 'menu.leaderboard'))}</button>
       </div>
       <div class="menu-row">
         <button class="btn" data-action="open" data-modal="help">${ic('circle-help')}${esc(t(L, 'pause.help'))}</button>
         <button class="btn" data-action="open" data-modal="settings">${ic('settings')}${esc(t(L, 'pause.settings'))}</button>
       </div>
       <div class="menu-row">
         <button class="btn" data-action="restart">${ic('rocket')}${esc(t(L, 'result.restart'))}</button>
         <button class="btn btn-danger" data-action="to-menu">${ic('house')}${esc(t(L, 'pause.toMenu'))}</button>
       </div>`
    : `<div class="modal-text">${esc(t(L, 'pause.lead'))}</div>
       <button class="btn btn-primary btn-block" data-action="close-top">${ic('play')}${esc(t(L, 'pause.resume'))}</button>
       <div class="menu-row">
         <button class="btn" data-action="save-now">${ic('save')}${esc(t(L, 'pause.save'))}</button>
         <button class="btn" data-action="open" data-modal="leaderboard">${ic('trophy')}${esc(t(L, 'menu.leaderboard'))}</button>
       </div>
       <div class="menu-row">
         <button class="btn" data-action="open" data-modal="help">${ic('circle-help')}${esc(t(L, 'pause.help'))}</button>
         <button class="btn" data-action="open" data-modal="settings">${ic('settings')}${esc(t(L, 'pause.settings'))}</button>
       </div>`;
  return modalShell({ lang: L, icon: 'pause', title: t(L, 'pause.title'), body, cls: 'narrow' });
}

function renderLeaderboard(s: UISnapshot): string {
  const L = s.lang;
  const lb = s.leaderboard;
  let body = '';
  if (!lb.available) {
    body = `<div class="lb-empty">${ic('trophy')}<span>${esc(t(L, 'leaderboard.unavailable'))}</span>${s.player.canAuth ? `<button class="btn btn-primary" data-action="auth">${ic('log-in', 'ic-sm')}${esc(t(L, 'menu.auth'))}</button>` : ''}</div>`;
  } else if (lb.loading && lb.entries.length === 0) {
    body = `<div class="lb-empty">${ic('refresh-cw')}<span>${esc(t(L, 'common.loading'))}</span></div>`;
  } else if (lb.entries.length === 0) {
    body = `<div class="lb-empty">${ic('trophy')}<span>${esc(t(L, 'leaderboard.empty'))}</span></div>`;
  } else {
    body = lb.entries
      .map((e) => `<div class="lb-row ${e.isMe ? 'me' : ''}"><span class="lb-rank">${e.rank}</span><span class="lb-name">${esc(e.name)}${e.isMe ? ` · ${esc(t(L, 'leaderboard.you'))}` : ''}</span><span class="lb-score">${e.score}</span></div>`)
      .join('');
  }
  const notMe = s.leaderboard.available && s.bestScore > 0 && !s.leaderboard.entries.some((e) => e.isMe)
    ? `<div class="lb-row me"><span class="lb-rank">${ic('star', 'ic-sm')}</span><span class="lb-name">${esc(t(L, 'leaderboard.you'))}</span><span class="lb-score">${s.bestScore}</span></div>`
    : '';
  return modalShell({
    lang: L, icon: 'trophy', title: t(L, 'leaderboard.title'), sub: t(L, 'leaderboard.lead'),
    body: `${body}${notMe}`,
    foot: `<button class="btn" data-action="refresh-lb" ${lb.loading ? 'disabled' : ''}>${ic('refresh-cw', 'ic-sm')}${esc(t(L, 'leaderboard.refresh'))}</button><button class="btn btn-primary" data-action="close-top">${esc(t(L, 'common.close'))}</button>`,
  });
}

function renderLog(s: UISnapshot): string {
  const L = s.lang;
  const rows = [...s.log].reverse().slice(0, 80);
  const body = rows.length
    ? `<div class="log-list">${rows
        .map((e) => `<div class="log-row ${e.kind}"><span class="lt">${formatTime(e.time)}</span><span>${esc(t(L, e.key, e.params ?? {}))}</span></div>`)
        .join('')}</div>`
    : `<div class="lb-empty">${ic('scroll-text')}<span>${esc(t(L, 'menu.none'))}</span></div>`;
  return modalShell({ lang: L, icon: 'scroll-text', title: t(L, 'hud.log'), body, foot: `<button class="btn" data-action="close-top">${esc(t(L, 'common.close'))}</button>` });
}

function renderGoals(s: UISnapshot): string {
  const L = s.lang;
  const allDone = s.goals.length > 0 && s.goals.every((g) => g.done);
  const note = allDone ? `<div class="goal-done-note">${ic('check', 'ic-sm')}<span>${esc(t(L, 'goal.allDone'))}</span></div>` : '';
  const body =
    note +
    s.goals
      .map(
        (g) =>
          `<div class="goal-row ${g.done ? 'done' : ''}"><span class="gr-check">${ic('check', 'ic-sm')}</span><span class="gr-main"><span class="gr-text"><b>${g.step}.</b> ${esc(g.text)}</span>${g.how ? `<span class="gr-how">${esc(g.how)}</span>` : ''}</span><span class="gr-count">${g.current}/${g.target}</span></div>`,
      )
      .join('');
  return modalShell({ lang: L, icon: 'target', title: t(L, 'goal.title'), body, foot: `<button class="btn" data-action="close-top">${esc(t(L, 'common.close'))}</button>`, cls: 'narrow' });
}

function renderEvent(s: UISnapshot): string {
  const L = s.lang;
  const ev = s.event!;
  const body = `<div class="modal-text">${esc(ev.text)}</div>
    <div class="section-label">${ic('list', 'ic-sm')}${esc(t(L, 'event.choose'))}</div>
    <div class="event-choices">${ev.choices
      .map((c, i) => `<button class="event-choice" data-action="event-choice" data-index="${i}" ${c.disabled ? 'disabled' : ''}><span class="ec-label">${esc(c.label)}</span><span class="ec-desc">${esc(c.description)}</span></button>`)
      .join('')}</div>`;
  return modalShell({ lang: L, icon: 'flag', title: ev.title, body, closable: false });
}

function renderResult(s: UISnapshot, st: UiLocalState): string {
  const L = s.lang;
  const r = s.result!;
  const body = `<div class="modal-centered">
      <span class="modal-hero-icon ${r.victory ? 'mint' : 'danger'}">${ic(r.victory ? 'rocket' : 'skull')}</span>
      <h3>${esc(r.title)}</h3>
      <p class="modal-text">${esc(r.subtitle)}</p>
    </div>
    <div class="result-stats">${r.stats.map((x) => `<div class="result-stat"><div class="rs-label">${esc(x.label)}</div><div class="rs-value">${esc(x.value)}</div></div>`).join('')}</div>
    <div class="result-score">
      <div class="rs-cap">${esc(t(L, 'result.score'))}</div>
      <div class="rs-num">${r.score}</div>
      ${r.best ? `<div class="rs-best">${ic('crown', 'ic-sm')}${esc(t(L, 'result.newBest'))}</div>` : s.bestScore > 0 ? `<div class="rs-best" style="color:var(--muted)">${ic('trophy', 'ic-sm')}${esc(t(L, 'menu.best'))}: ${s.bestScore}</div>` : ''}
    </div>`;
  const foot = `<button class="btn" data-action="open" data-modal="leaderboard">${ic('trophy', 'ic-sm')}${esc(t(L, 'result.leaderboard'))}</button>
    <button class="btn" data-action="to-menu">${ic('house', 'ic-sm')}${esc(t(L, 'result.toMenu'))}</button>
    ${r.victory ? `<button class="btn" data-action="continue-after-victory">${ic('play', 'ic-sm')}${esc(t(L, 'result.continue'))}</button>` : ''}
    <button class="btn btn-primary" data-action="restart">${ic('rocket', 'ic-sm')}${esc(t(L, 'result.restart'))}</button>`;
  return modalShell({ lang: L, icon: undefined, title: r.title, body, foot, cls: 'narrow' });
}

function renderConfirm(s: UISnapshot, kind: ConfirmKind): string {
  const L = s.lang;
  const text = kind === 'menu' ? t(L, 'pause.toMenuConfirm') : t(L, 'pause.restartConfirm');
  return modalShell({
    lang: L, icon: 'triangle-alert', title: t(L, 'common.confirm'), cls: 'narrow',
    body: `<div class="modal-text">${esc(text)}</div>`,
    foot: `<button class="btn" data-action="confirm-no">${esc(t(L, 'common.cancel'))}</button><button class="btn btn-primary" data-action="confirm-yes">${esc(t(L, 'common.confirm'))}</button>`,
  });
}

function renderAdConfirm(s: UISnapshot, placement: AdPlacement): string {
  const L = s.lang;
  const offer = s.adOffers.find((o) => o.placement === placement);
  const body = `<div class="modal-centered">
      <span class="modal-hero-icon">${ic(offer?.icon ?? 'gift')}</span>
      <h3>${esc(offer?.title ?? t(L, 'ad.title'))}</h3>
      <p class="modal-text">${esc(t(L, 'ad.consent'))}</p>
    </div>
    ${offer ? `<div class="ad-offer" style="width:100%"><span class="ao-icon">${ic('gift')}</span><span class="ao-body"><div class="ao-title">${esc(t(L, 'ad.reward'))}</div><span class="ao-reward">${ic('star', 'ic-sm')}${esc(offer.reward)}</span></span></div>` : ''}`;
  return modalShell({
    lang: L, icon: 'gift', title: t(L, 'ad.title'), cls: 'narrow', body,
    foot: `<button class="btn" data-action="ad-no">${esc(t(L, 'ad.later'))}</button><button class="btn btn-primary" data-action="ad-yes">${ic('play', 'ic-sm')}${esc(t(L, 'ad.watch'))}</button>`,
  });
}

export function topModal(s: UISnapshot, st: UiLocalState): { kind: 'none' } | { kind: 'modal'; id: ModalId } | { kind: 'confirm'; confirm: ConfirmKind } | { kind: 'ad'; placement: AdPlacement } | { kind: 'event' } | { kind: 'result' } | { kind: 'adBusy' } {
  if (st.adConfirm) return { kind: 'ad', placement: st.adConfirm };
  if (s.adBusy) return { kind: 'adBusy' };
  if (s.event) return { kind: 'event' };
  const top = st.stack[st.stack.length - 1];
  if (top) return { kind: 'modal', id: top };
  if (st.confirm) return { kind: 'confirm', confirm: st.confirm };
  if (s.result && (s.screen === 'victory' || s.screen === 'defeat')) return { kind: 'result' };
  return { kind: 'none' };
}

export function renderModalsHtml(s: UISnapshot, st: UiLocalState): string {
  const top = topModal(s, st);
  switch (top.kind) {
    case 'ad':
      return renderAdConfirm(s, top.placement);
    case 'adBusy':
      return '';
    case 'event':
      return renderEvent(s);
    case 'modal':
      switch (top.id) {
        case 'research': return renderResearch(s);
        case 'rewards': return renderRewards(s);
        case 'settings': return renderSettings(s);
        case 'help': return renderHelp(s);
        case 'pause': return renderPause(s, s.screen === 'playing');
        case 'leaderboard': return renderLeaderboard(s);
        case 'log': return renderLog(s);
        case 'goals': return renderGoals(s);
      }
      return '';
    case 'confirm':
      return renderConfirm(s, top.confirm);
    case 'result':
      return renderResult(s, st);
    default:
      return '';
  }
}

export function renderAdOverlayHtml(s: UISnapshot): string {
  if (!s.adBusy) return '';
  return `<div class="ad-overlay"><div class="spinner"></div><div class="ad-title">${esc(t(s.lang, 'ad.loading'))}</div><div class="ad-sub">${esc(t(s.lang, 'ad.pausedNote'))}</div></div>`;
}
