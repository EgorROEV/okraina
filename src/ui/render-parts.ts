import { BUILDINGS, BUILD_CATEGORIES, BUILD_ORDER, RESOURCES, RESOURCE_ORDER, TECHS, TECH_BY_ID, loc } from '../game/data';
import type { BuildCategory, BuildingDef } from '../game/data';
import { formatTime, t } from '../game/i18n';
import type { BuildableType, Lang, ResourceKind, ToolType } from '../game/types';
import type { AdOffer, ColonistCard, GoalItem, IAPOffer, SelectedPawnInfo, TileInfo, UISnapshot } from '../ui-contract';
import { ic } from './icons';

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

export const clampPct = (n: number): number => Math.max(0, Math.min(100, Math.round(n)));

export function bar(pct: number, cls = ''): string {
  return `<div class="bar ${cls}"><i style="width:${clampPct(pct)}%"></i></div>`;
}

const WEATHER_ICON: Record<string, string> = {
  clear: 'sun', cloudy: 'cloud-sun', rain: 'cloud-rain', fog: 'cloud-fog', storm: 'cloud-lightning', drizzle: 'cloud-drizzle', haze: 'haze',
};

export const TOOLS: { tool: ToolType; icon: string; key: string; hotkey?: string }[] = [
  { tool: 'select', icon: 'eye', key: 'tool.select', hotkey: 'V' },
  { tool: 'mine', icon: 'pickaxe', key: 'tool.mine', hotkey: 'M' },
  { tool: 'chop', icon: 'axe', key: 'tool.chop', hotkey: 'C' },
  { tool: 'harvest', icon: 'sprout', key: 'tool.harvest', hotkey: 'G' },
  { tool: 'stockpile', icon: 'boxes', key: 'tool.stockpile', hotkey: 'Z' },
  { tool: 'cancel', icon: 'eraser', key: 'tool.cancel', hotkey: 'X' },
];

export function techForBuilding(type: BuildableType): string | null {
  for (const tech of TECHS) if (tech.unlocks.includes(type)) return tech.id;
  return null;
}

export function buildCostHtml(def: BuildingDef, resources: Record<ResourceKind, number>, lang: Lang): string {
  const parts: string[] = [];
  for (const k of Object.keys(def.cost) as ResourceKind[]) {
    const need = def.cost[k] ?? 0;
    if (!need) continue;
    const lack = (resources[k] ?? 0) < need;
    parts.push(`<span class="${lack ? 'lack' : ''}">${ic(RESOURCES[k].icon, 'ic-sm')}${need} ${esc(loc(RESOURCES[k].name, lang))}</span>`);
  }
  return parts.join('');
}

export function renderLoadingHtml(progress: number, label: string, lang: Lang): string {
  const tipKey = `loading.tip${(Math.floor(Date.now() / 6000) % 4) + 1}`;
  const title = store_title(lang);
  return `
    <div class="loading-logo">${esc(title.main)}<small>${esc(title.sub)}</small></div>
    <div class="loading-box">
      <div class="loading-bar"><i style="width:${clampPct(progress)}%"></i></div>
      <div class="loading-label">${esc(label || t(lang, 'common.loading'))}</div>
      <div class="loading-tip">${esc(t(lang, tipKey))}</div>
    </div>`;
}

function store_title(lang: Lang): { main: string; sub: string } {
  return { main: t(lang, 'app.title'), sub: t(lang, 'app.subtitle') };
}

export function renderMenuHtml(s: UISnapshot): string {
  const L = s.lang;
  const p = s.player;
  const initial = (p.name || '?').trim().charAt(0).toUpperCase() || '?';
  const statusText = p.mode === 'yandex' ? t(L, 'menu.signedAs', { name: p.name }) : t(L, 'menu.guest');
  return `
    <div class="menu-top">
      <div class="player-chip" title="${esc(statusText)}">
        <span class="avatar">${esc(initial)}</span>
        <span class="pname">${esc(statusText)}</span>
        <span class="pdot ${s.online ? 'on' : ''}"></span>
        ${p.canAuth ? `<button class="chip good" data-action="auth" style="min-height:28px">${ic('log-in', 'ic-sm')}${esc(t(L, 'menu.auth'))}</button>` : ''}
      </div>
      <div class="menu-top-right">
        <div class="lang-switch" role="group" aria-label="${esc(t(L, 'settings.language'))}">
          <button data-action="lang" data-lang="ru" class="${L === 'ru' ? 'active' : ''}">RU</button>
          <button data-action="lang" data-lang="en" class="${L === 'en' ? 'active' : ''}">EN</button>
        </div>
        <button class="btn-icon" data-action="open" data-modal="settings" aria-label="${esc(t(L, 'menu.settings'))}" title="${esc(t(L, 'menu.settings'))}">${ic('settings')}</button>
      </div>
    </div>
    <div class="menu-main">
      <div class="menu-kicker">${ic('flag', 'ic-sm')}${esc(t(L, 'menu.badgeOriginal'))}</div>
      <h1 class="menu-title">${esc(t(L, 'app.title'))}</h1>
      <p class="menu-sub">${esc(t(L, 'app.subtitle'))} · ${esc(t(L, 'app.genre'))}</p>
      <div class="menu-actions">
        <button class="btn btn-primary btn-lg" data-action="menu-${s.canContinue ? 'continue' : 'new'}">
          ${ic(s.canContinue ? 'play' : 'rocket', 'ic-lg')}${esc(t(L, s.canContinue ? 'menu.continue' : 'menu.play'))}
        </button>
        ${s.canContinue ? `<button class="btn btn-lg" data-action="menu-new">${ic('rocket')}${esc(t(L, 'menu.play'))}</button>` : ''}
        <div class="menu-row">
          <button class="btn" data-action="open" data-modal="leaderboard">${ic('trophy')}${esc(t(L, 'menu.leaderboard'))}</button>
          <button class="btn" data-action="open" data-modal="rewards">${ic('gift')}${esc(t(L, 'menu.rewards'))}</button>
        </div>
        <div class="menu-row">
          <button class="btn" data-action="open" data-modal="help">${ic('circle-help')}${esc(t(L, 'menu.help'))}</button>
          <button class="btn" data-action="open" data-modal="settings">${ic('settings')}${esc(t(L, 'menu.settings'))}</button>
        </div>
      </div>
      <div class="menu-best">
        ${ic('crown', 'ic-sm')}
        <span>${esc(t(L, 'menu.best', { score: s.bestScore > 0 ? s.bestScore : '—' }))}</span>
        ${''}
      </div>
    </div>
    <div class="menu-foot">
      <span>${esc(t(L, 'menu.footer'))}</span>
      <span>${ic('cloud', 'ic-sm')} ${esc(t(L, s.online ? 'menu.cloud' : 'menu.local'))}</span>
    </div>`;
}

export function renderTopHtml(s: UISnapshot): string {
  const L = s.lang;
  const res: string[] = [];
  for (const k of RESOURCE_ORDER) {
    const n = s.resources[k] ?? 0;
    const low = (k === 'meal' || k === 'food') && n < 4;
    res.push(`<span class="res-chip ${low ? 'low' : ''}" title="${esc(loc(RESOURCES[k].name, L))}">${ic(RESOURCES[k].icon)}<span>${n}</span></span>`);
  }
  const speedBtn = (n: 1 | 2 | 3, label: string) =>
    `<button class="${!s.paused && s.speed === n ? 'active' : ''}" data-action="speed" data-speed="${n}" aria-label="${n}x"><span class="sp-text">${label}</span></button>`;
  const raidCls = s.raid.active ? 'bad' : s.raid.warning ? 'warn' : '';
  return `
    <div class="hud-panel day-box">
      <span class="day-num">${esc(t(L, 'hud.day', { day: s.day }))}</span>
      <span class="clock">${ic(clockIcon(s.clock), 'ic-sm')}${esc(s.clock)}</span>
      <span class="weather" title="${esc(s.weatherLabel)}">${ic(WEATHER_ICON[s.weather] ?? 'cloud', 'ic-sm')}</span>
    </div>
    <div class="hud-panel speed-box">
      <button class="${s.paused ? 'active' : ''}" data-action="pause-toggle" aria-label="${esc(t(L, s.paused ? 'hud.resume' : 'hud.pause'))}" title="${esc(t(L, s.paused ? 'hud.resume' : 'hud.pause'))}">${ic(s.paused ? 'play' : 'pause', 'ic-sm')}</button>
      ${speedBtn(1, '1×')}${speedBtn(2, '2×')}${speedBtn(3, '3×')}
    </div>
    ${s.power.hasGrid ? `<div class="hud-panel power-pill ${s.power.ok ? 'ok' : 'bad'}" title="${esc(t(L, 'hud.power'))}">${ic('zap', 'ic-sm')}${s.power.produced}/${s.power.used}</div>` : ''}
    <div class="hud-panel res-box" aria-label="${esc(t(L, 'hud.resources'))}">${res.join('')}</div>
    <div class="hud-actions">
      <button class="btn-icon ${raidCls}" data-action="open" data-modal="research" aria-label="${esc(t(L, 'hud.research'))}" title="${esc(t(L, 'hud.research'))}">
        ${ic('flask-conical')}${s.tech.points > 0 ? `<span class="badge-dot">${Math.floor(s.tech.points)}</span>` : ''}
      </button>
      <button class="btn-icon" data-action="open" data-modal="rewards" aria-label="${esc(t(L, 'hud.rewards'))}" title="${esc(t(L, 'hud.rewards'))}">${ic('gift')}</button>
      <button class="btn-icon" data-action="open" data-modal="log" aria-label="${esc(t(L, 'hud.log'))}" title="${esc(t(L, 'hud.log'))}">${ic('scroll-text')}</button>
      <button class="btn-icon" data-action="open" data-modal="pause" aria-label="${esc(t(L, 'hud.menu'))}" title="${esc(t(L, 'hud.menu'))}">${ic('menu')}</button>
    </div>`;
}

function clockIcon(clock: string): string {
  const h = parseInt(clock.slice(0, 2), 10);
  if (Number.isNaN(h)) return 'clock';
  return h >= 21 || h < 6 ? 'moon' : h >= 6 && h < 8 ? 'sun' : 'clock';
}

export function renderColonistsHtml(s: UISnapshot): string {
  const L = s.lang;
  const cards = s.colonists.map((c: ColonistCard) => {
    const hpCls = c.hpPct < 30 ? 'hurt' : c.hpPct < 60 ? 'mid' : '';
    const moodCls = c.mood < 35 ? 'low' : c.mood < 60 ? 'mid' : '';
    const sel = s.selectedPawnId === c.id ? 'selected' : '';
    return `<button class="colonist-card ${sel} ${c.downed ? 'downed' : ''}" data-action="select-pawn" data-id="${c.id}" style="--accent:${esc(c.accent)}" title="${esc(c.name)} — ${esc(c.statusLabel)}">
      <span class="c-avatar">${esc(c.initial)}</span>
      <span class="c-body">
        <span class="c-name">${esc(c.name)}</span>
        <span class="c-status">${esc(c.statusLabel)}</span>
        <span class="c-bars">${bar(c.hpPct, 'c-hp ' + hpCls)}<i class="c-mood ${moodCls}"></i></span>
      </span>
      ${c.downed ? `<span class="c-down">${ic('heart-pulse', 'ic-sm')}</span>` : ''}
    </button>`;
  });
  const active = s.goals.find((g) => !g.done);
  const goal = active
    ? `<button class="goal-card" data-action="open" data-modal="goals">
        <span class="g-head">${ic('target', 'ic-sm')}${esc(t(L, 'goal.step', { n: active.step, total: active.total }))} · ${active.current}/${active.target}</span>
        <span class="g-text">${esc(active.text)}</span>
        ${active.how ? `<span class="g-how">${esc(active.how)}</span>` : ''}
        ${bar((active.current / Math.max(1, active.target)) * 100)}
      </button>`
    : '';
  return cards.join('') + goal;
}

export function renderAlertsHtml(s: UISnapshot): string {
  return s.alerts
    .slice(0, 5)
    .map((a) => {
      const icon = a.severity === 'danger' ? 'swords' : a.severity === 'warn' ? 'triangle-alert' : 'info';
      return `<div class="alert-item ${a.severity}">${ic(icon, 'ic-sm')}<span>${esc(a.text)}</span></div>`;
    })
    .join('');
}

function skillsHtml(p: SelectedPawnInfo): string {
  const sorted = [...p.skills].sort((a, b) => b.level - a.level);
  const top = sorted[0]?.level ?? 0;
  return `<div class="sp-skills">${p.skills
    .map((sk) => {
      const dots = Array.from({ length: 5 }, (_, i) => `<i class="${(i + 1) * 2 <= sk.level + 0.5 ? 'on' : ''}"></i>`).join('');
      return `<div class="sp-skill ${sk.level >= top && top >= 4 ? 'top' : ''}" title="${esc(sk.name)}: ${sk.level}">
        <span class="sn">${esc(sk.name)}</span><span class="dots">${dots}</span></div>`;
    })
    .join('')}</div>`;
}

export function renderSidePanelHtml(s: UISnapshot): string {
  const L = s.lang;
  if (s.selectedPawn) {
    const p = s.selectedPawn;
    const card = s.colonists.find((c) => c.id === p.id);
    const accent = card?.accent ?? '#84d7b8';
    const hpPct = (p.hp / Math.max(1, p.maxHp)) * 100;
    return `<div class="side-panel pawn-panel">
      <div class="sp-head">
        <span class="c-avatar" style="--accent:${esc(accent)}">${esc((p.name || '?').charAt(0))}</span>
        <div class="sp-title">
          <div class="t1">${esc(p.name)}</div>
          <div class="t2">${esc(p.roleLabel)} · ${esc(p.statusLabel)}</div>
        </div>
        <button class="sp-close" data-action="close-panel" aria-label="${esc(t(L, 'common.close'))}">${ic('x', 'ic-sm')}</button>
      </div>
      ${p.downed ? `<div class="sp-hint warn">${ic('heart-pulse', 'ic-sm')}<span>${esc(t(L, 'panel.downedHint'))}${p.downedSeconds > 0 ? ` (${formatTime(p.downedSeconds)})` : ''}</span></div>` : ''}
      <div class="sp-bars">
        <div class="sp-bar-row"><span class="lbl">${ic('heart', 'ic-sm')}${esc(t(L, 'panel.health'))}</span>${bar(hpPct, hpPct < 30 ? 'hp warn' : 'hp')}<span class="val">${Math.ceil(p.hp)}/${Math.ceil(p.maxHp)}</span></div>
        <div class="sp-bar-row"><span class="lbl">${ic('utensils', 'ic-sm')}${esc(t(L, 'panel.hunger'))}</span>${bar(p.hunger, p.hunger < 20 ? 'hunger warn' : 'hunger')}<span class="val">${Math.round(p.hunger)}%</span></div>
        <div class="sp-bar-row"><span class="lbl">${ic('moon', 'ic-sm')}${esc(t(L, 'panel.energy'))}</span>${bar(p.energy, p.energy < 20 ? 'energy warn' : 'energy')}<span class="val">${Math.round(p.energy)}%</span></div>
        <div class="sp-bar-row"><span class="lbl">${ic('heart', 'ic-sm')}${esc(t(L, 'panel.mood'))}</span>${bar(p.mood, p.mood < 30 ? 'mood warn' : 'mood')}<span class="val">${Math.round(p.mood)}%</span></div>
      </div>
      <div class="sp-section-title">${esc(t(L, 'panel.skills'))}</div>
      ${skillsHtml(p)}
      <div class="sp-section-title">${esc(t(L, 'panel.traits'))}</div>
      <div class="sp-traits">${p.traits.map((tr) => `<span class="chip">${esc(tr)}</span>`).join('') || `<span class="chip">${esc(t(L, 'menu.none'))}</span>`}</div>
      <div class="sp-section-title">${esc(t(L, 'panel.weapon'))}</div>
      <span class="chip">${ic('sword', 'ic-sm')}${esc(p.weaponLabel)}</span>
      <div class="sp-actions">
        <button class="btn" data-action="focus-pawn" data-id="${p.id}">${ic('locate-fixed', 'ic-sm')}${esc(t(L, 'panel.pawnFocus'))}</button>
      </div>
    </div>`;
  }
  if (s.selectedTile) {
    const ti: TileInfo = s.selectedTile;
    let action = '';
    if (ti.action) {
      const a = ti.action;
      const icon = a.kind === 'activateBeacon' ? 'radio-tower' : 'eraser';
      const act = a.kind === 'activateBeacon' ? 'beacon-activate' : 'clear-designation';
      const extra = a.kind === 'clearDesignation' ? ` data-x="${ti.x}" data-y="${ti.y}"` : '';
      action = `<div class="sp-actions"><button class="btn btn-primary" data-action="${act}"${extra} ${a.enabled ? '' : 'disabled'}>${ic(icon, 'ic-sm')}${esc(a.label)}</button></div>${a.hint ? `<div class="sp-hint ${a.enabled ? '' : 'warn'}">${ic('info', 'ic-sm')}<span>${esc(a.hint)}</span></div>` : ''}`;
    }
    return `<div class="side-panel tile-panel">
      <div class="sp-head">
        <span class="tile-icon">${ic(ti.icon)}</span>
        <div class="sp-title">
          <div class="t1">${esc(ti.title)}</div>
          <div class="t2">${esc(ti.subtitle)}</div>
        </div>
        <button class="sp-close" data-action="close-panel" aria-label="${esc(t(L, 'common.close'))}">${ic('x', 'ic-sm')}</button>
      </div>
      ${ti.hp ? `<div class="sp-prog"><div class="lbl"><span>${esc(t(L, 'panel.health'))}</span><span>${Math.ceil(ti.hp.cur)}/${Math.ceil(ti.hp.max)}</span></div>${bar((ti.hp.cur / Math.max(1, ti.hp.max)) * 100, 'hp')}</div>` : ''}
      ${ti.progress !== undefined && ti.progress < 100 ? `<div class="sp-prog"><div class="lbl"><span>${esc(t(L, ti.title))}</span><span>${Math.round(ti.progress)}%</span></div>${bar(ti.progress)}</div>` : ''}
      ${ti.lines.length ? `<div class="sp-lines">${ti.lines.map((l) => `<div>${ic('chevron-right', 'ic-sm')}<span>${esc(l)}</span></div>`).join('')}</div>` : ''}
      ${action}
    </div>`;
  }
  return '';
}
