import { BUILDINGS, TECH_BY_ID, loc } from '../game/data';
import { t } from '../game/i18n';
import type { BuildCategory } from '../game/data';
import type { AdPlacement, BuildableType, ToolType } from '../game/types';
import type { GameUI, UIActions, UISnapshot } from '../ui-contract';
import { ic } from './icons';
import { renderAlertsHtml, renderColonistsHtml, renderLoadingHtml, renderMenuHtml, renderSidePanelHtml, renderTopHtml, techForBuilding } from './render-parts';
import { renderAdOverlayHtml, renderBottomHtml, renderModalsHtml, renderRaidHtml, renderTutorialHtml, topModal } from './render-modals';
import type { ConfirmKind, ModalId, UiLocalState } from './render-modals';

const SKELETON = `
  <div class="loading-screen" data-r="loading"></div>
  <div class="menu-screen hidden" data-r="menu"></div>
  <div class="hud hidden" data-r="hud">
    <div class="hud-top" data-r="top"></div>
    <div class="hud-left" data-r="left"></div>
    <div class="hud-alerts" data-r="alerts"></div>
    <div class="hud-bottom" data-r="bottom"></div>
    <div class="hud-right" data-r="right"></div>
    <div class="tutorial-hint hidden" data-r="tutorial"></div>
    <div class="raid-banner hidden" data-r="raid"></div>
  </div>
  <div class="modal-root" data-r="modals"></div>
  <div class="toasts" data-r="toasts" aria-live="polite"></div>
`;

const MODAL_IDS: ModalId[] = ['research', 'rewards', 'settings', 'help', 'pause', 'leaderboard', 'log', 'goals'];

class UI implements GameUI {
  private root: HTMLElement;
  private actions: UIActions;
  private snap: UISnapshot | null = null;
  private st: UiLocalState = { stack: [], confirm: null, adConfirm: null, buildOpen: false, buildCat: 'base' };
  private sigs: Record<string, string> = {};
  private el: Record<string, HTMLElement> = {};
  private loadingTimer: number | null = null;
  private destroyed = false;

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root;
    this.actions = actions;
    root.innerHTML = SKELETON;
    root.querySelectorAll<HTMLElement>('[data-r]').forEach((node) => {
      const key = node.dataset.r;
      if (key) this.el[key] = node;
    });
    root.addEventListener('click', this.onClick);
    window.addEventListener('keydown', this.onKey);
  }

  // ---------- Публичный контракт ----------
  update(snapshot: UISnapshot): void {
    if (this.destroyed) return;
    this.snap = snapshot;
    const s = snapshot;
    const L = s.lang;

    if (s.loading) {
      const sig = `load|${L}|${Math.round(s.loadingProgress)}|${s.loadingLabel}`;
      if (this.loadingTimer !== null) { window.clearTimeout(this.loadingTimer); this.loadingTimer = null; }
      this.el.loading.classList.remove('hidden', 'fade');
      this.patch('loading', sig, () => renderLoadingHtml(s.loadingProgress, s.loadingLabel, L), 'loading');
    } else if (!this.el.loading.classList.contains('hidden') && !this.el.loading.classList.contains('fade')) {
      this.hideLoading();
    }

    const inMenu = s.screen === 'menu';
    this.el.menu.classList.toggle('hidden', !inMenu);
    const inGame = !inMenu && s.worldReady && !s.loading;
    this.el.hud.classList.toggle('hidden', !inGame);
    this.el.hud.classList.toggle('has-panel', !!(s.selectedPawn || s.selectedTile));
    this.el.hud.classList.toggle('build-open', this.st.buildOpen);
    this.el.hud.classList.toggle('tool-active', this.st.buildOpen || s.activeTool !== 'select');

    if (inMenu) {
      const sig = [L, s.canContinue, s.bestScore, s.online, s.player.mode, s.player.name, s.player.canAuth].join('|');
      this.patch('menu', sig, () => renderMenuHtml(s), 'menu');
    }

    if (inGame) {
      this.patch('top', [L, s.day, s.clock, s.weather, s.speed, s.paused, s.tech.points | 0, s.power.hasGrid, s.power.ok, s.power.produced, s.power.used, s.raid.active, s.raid.warning,
        ...Object.values(s.resources)].join('|'), () => renderTopHtml(s), 'top');
      const leftSig = s.colonists.map((c) => `${c.id}:${c.hpPct}:${c.mood | 0}:${c.statusLabel}:${c.downed ? 1 : 0}`).join(',') + `|${s.selectedPawnId}|${L}|` +
        s.goals.map((g) => `${g.id}:${g.current}:${g.done ? 1 : 0}`).join(',');
      this.patch('left', leftSig, () => renderColonistsHtml(s), 'left');
      this.patch('alerts', s.alerts.map((a) => `${a.id}:${a.severity}:${a.text}`).join('|'), () => renderAlertsHtml(s), 'alerts');
      this.patch('right', JSON.stringify([s.selectedPawn, s.selectedTile, s.selectedPawnId, L, s.colonists.map((c) => [c.id, c.accent])]), () => renderSidePanelHtml(s), 'right');
      const botSig = JSON.stringify([L, s.activeTool, s.activeBuild, this.st.buildOpen, this.st.buildCat, s.unlockedBuildings, s.resources]);
      this.patch('bottom', botSig, () => renderBottomHtml(s, this.st), 'bottom');
      this.patch('tutorial', `${L}|${s.tutorialHint}|${s.screen}|${JSON.stringify(s.tutorial)}`, () => renderTutorialHtml(s), 'tutorial');
      this.patch('raid', `${L}|${s.raid.active}|${s.raid.raiders}|${s.raid.warning}|${Math.ceil(s.raid.secondsToNext)}|${s.beacon.active}|${Math.ceil(s.beacon.timeLeft)}`, () => renderRaidHtml(s), 'raid');
    }

    // Модальные окна
    const top = topModal(s, this.st);
    const modalSig = JSON.stringify([
      top, this.st.stack, this.st.confirm, L, s.adBusy, s.researchDone, s.tech, s.adOffers, s.iapOffers, s.leaderboard, s.player.canAuth, s.settings,
      s.event, s.result, s.bestScore, s.screen, s.goals, s.log.length, s.log[s.log.length - 1]?.id, s.selectedTile?.action?.enabled,
    ]);
    this.patch('modals', modalSig, () => renderModalsHtml(s, this.st), 'modals');
    this.patch('adOverlay', `${s.adBusy ? 1 : 0}|${L}`, () => renderAdOverlayHtml(s), null, true);
  }

  setLoading(progress: number, label?: string): void {
    if (this.destroyed) return;
    const L = this.snap?.lang ?? 'ru';
    if (this.loadingTimer !== null) { window.clearTimeout(this.loadingTimer); this.loadingTimer = null; }
    this.el.loading.classList.remove('hidden', 'fade');
    this.sigs.loading = `direct|${progress}|${label ?? ''}|${L}`;
    this.el.loading.innerHTML = renderLoadingHtml(progress, label ?? t(L, 'common.loading'), L);
  }

  hideLoading(): void {
    const node = this.el.loading;
    if (!node || node.classList.contains('hidden')) return;
    node.classList.add('fade');
    if (this.loadingTimer !== null) window.clearTimeout(this.loadingTimer);
    this.loadingTimer = window.setTimeout(() => {
      node.classList.add('hidden');
      this.loadingTimer = null;
    }, 430);
  }

  toast(text: string, kind: 'info' | 'good' | 'warn' | 'bad' = 'info'): void {
    if (this.destroyed || !text) return;
    const box = this.el.toasts;
    const div = document.createElement('div');
    div.className = `toast ${kind}`;
    const icon = kind === 'good' ? 'check' : kind === 'warn' ? 'triangle-alert' : kind === 'bad' ? 'circle-alert' : 'info';
    div.innerHTML = `${ic(icon, 'ic-sm')}<span></span>`;
    const span = div.querySelector('span');
    if (span) span.textContent = text;
    box.appendChild(div);
    while (box.children.length > 4) box.removeChild(box.firstElementChild as Element);
    window.setTimeout(() => div.classList.add('out'), 2800);
    window.setTimeout(() => { if (div.parentElement === box) box.removeChild(div); }, 3150);
  }

  isModalOpen(): boolean {
    const s = this.snap;
    if (!s) return false;
    if (this.st.adConfirm || this.st.confirm || this.st.stack.length > 0) return true;
    if (s.event || s.adBusy) return true;
    if (s.result && (s.screen === 'victory' || s.screen === 'defeat') && this.st.stack.length === 0) return true;
    return false;
  }

  destroy(): void {
    this.destroyed = true;
    this.root.removeEventListener('click', this.onClick);
    window.removeEventListener('keydown', this.onKey);
    if (this.loadingTimer !== null) window.clearTimeout(this.loadingTimer);
    this.root.innerHTML = '';
  }

  // ---------- Внутреннее ----------
  private patch(key: string, sig: string, render: () => string, region: string | null, overlay = false): void {
    if (this.sigs[key] === sig) return;
    this.sigs[key] = sig;
    const html = render();
    if (overlay) {
      let node = this.root.querySelector<HTMLElement>('[data-r="adOverlay"]');
      if (!node) {
        node = document.createElement('div');
        node.dataset.r = 'adOverlay';
        this.root.appendChild(node);
        this.el.adOverlay = node;
      }
      node.innerHTML = html;
      if (html) this.root.appendChild(node);
      return;
    }
    const node = region ? this.el[region] : null;
    if (!node) return;
    node.innerHTML = html;
    if (region === 'tutorial') node.classList.toggle('hidden', html === '');
    if (region === 'raid') node.classList.toggle('hidden', html === '');
  }

  private apply(): void {
    if (this.snap && !this.destroyed) this.update(this.snap);
  }

  private closeTop(): void {
    const popped = this.st.stack.pop();
    this.st.confirm = null;
    this.st.adConfirm = null;
    if (popped === 'pause' && this.snap?.screen === 'playing') this.actions.resume();
    this.apply();
  }

  private openModal(id: ModalId): void {
    const s = this.snap;
    if (!s || s.event) return;
    if (!MODAL_IDS.includes(id)) return;
    if (this.st.stack[this.st.stack.length - 1] === id) return;
    this.st.stack.push(id);
    if (id === 'pause' && s.screen === 'playing' && !s.paused) this.actions.pause();
    this.apply();
  }

  private onClick = (e: MouseEvent): void => {
    const s = this.snap;
    if (!s) return;
    const target = e.target as HTMLElement | null;
    const el = target?.closest<HTMLElement>('[data-action]');
    if (!el) return;
    if ((el as HTMLButtonElement).disabled) return;
    const action = el.dataset.action ?? '';
    const L = s.lang;

    switch (action) {
      case 'menu-new':
        if (s.canContinue) { this.st.stack = []; this.st.confirm = 'new'; this.apply(); }
        else { this.actions.newGame(); }
        break;
      case 'menu-continue':
        this.actions.continueGame();
        break;
      case 'confirm-yes': {
        const kind: ConfirmKind | null = this.st.confirm;
        this.st.confirm = null;
        this.st.stack = [];
        if (kind === 'new') this.actions.newGame();
        else if (kind === 'restart') this.actions.restart();
        else if (kind === 'menu') this.actions.toMenu();
        this.apply();
        break;
      }
      case 'confirm-no':
        this.st.confirm = null;
        this.apply();
        break;
      case 'open':
        this.openModal(el.dataset.modal as ModalId);
        break;
      case 'close-top':
        this.closeTop();
        break;
      case 'lang': {
        const lang = el.dataset.lang;
        if (lang === 'ru' || lang === 'en') this.actions.setLang(lang);
        break;
      }
      case 'toggle-sound':
        this.actions.setSound(!s.settings.sound);
        break;
      case 'toggle-music':
        this.actions.setMusic(!s.settings.music);
        break;
      case 'speed': {
        const n = Number(el.dataset.speed);
        if (n === 1 || n === 2 || n === 3) this.actions.setSpeed(n);
        break;
      }
      case 'pause-toggle':
        if (s.paused) this.actions.resume(); else this.actions.pause();
        break;
      case 'tool': {
        const tool = el.dataset.tool as ToolType;
        this.st.buildOpen = false;
        if (s.activeTool === tool) this.actions.setTool('select');
        else this.actions.setTool(tool);
        this.apply();
        break;
      }
      case 'tutorial-go': {
        const tgt = el.dataset.target;
        if (tgt === 'build') this.st.buildOpen = true;
        else if (tgt === 'research') this.openModal('research');
        this.apply();
        break;
      }
      case 'toggle-build':
        this.st.buildOpen = !this.st.buildOpen;
        this.apply();
        break;
      case 'bs-close':
        this.st.buildOpen = false;
        this.apply();
        break;
      case 'bs-cat':
        this.st.buildCat = el.dataset.cat as BuildCategory;
        this.apply();
        break;
      case 'build': {
        const type = el.dataset.build as BuildableType;
        if (!type || !BUILDINGS[type]) break;
        if (!s.unlockedBuildings.includes(type)) {
          const techId = techForBuilding(type);
          const tech = techId ? TECH_BY_ID[techId] : null;
          this.toast(t(L, 'tool.techLocked', { tech: tech ? loc(tech.name, L) : '' }), 'warn');
          break;
        }
        const enough = Object.entries(BUILDINGS[type].cost).every(([k, need]) => (s.resources[k as keyof typeof s.resources] ?? 0) >= (need ?? 0));
        if (!enough) { this.toast(t(L, 'tool.notEnough'), 'bad'); break; }
        this.st.buildOpen = false;
        this.actions.setTool('build', type);
        this.apply();
        break;
      }
      case 'select-pawn': {
        const raw = el.dataset.id ?? '';
        this.actions.selectPawn(raw === '' ? null : Number(raw));
        break;
      }
      case 'focus-pawn':
        this.actions.focusPawn(Number(el.dataset.id));
        break;
      case 'close-panel':
        this.actions.selectPawn(null);
        break;
      case 'research':
        this.actions.selectResearch(el.dataset.tech ?? '');
        break;
      case 'event-choice':
        this.actions.chooseEvent(Number(el.dataset.index));
        break;
      case 'beacon-activate':
        this.actions.activateBeacon();
        break;
      case 'clear-designation':
        this.actions.clearTile?.(Number(el.dataset.x), Number(el.dataset.y));
        break;
      case 'ad': {
        const placement = el.dataset.placement as AdPlacement;
        const offer = s.adOffers.find((o) => o.placement === placement);
        if (offer && offer.available) { this.st.adConfirm = placement; this.apply(); }
        break;
      }
      case 'ad-yes': {
        const pl = this.st.adConfirm;
        this.st.adConfirm = null;
        this.apply();
        if (pl) this.actions.watchAd(pl);
        break;
      }
      case 'ad-no':
        this.st.adConfirm = null;
        this.apply();
        break;
      case 'buy':
        this.actions.buyIap(el.dataset.id ?? '');
        break;
      case 'auth':
        this.actions.requestAuth();
        break;
      case 'refresh-lb':
        this.actions.refreshLeaderboard();
        break;
      case 'save-now':
        this.actions.saveNow();
        break;
      case 'restart':
        if (s.screen === 'playing' && !this.snap?.event) { this.st.confirm = 'restart'; this.apply(); }
        else { this.st.stack = []; this.actions.restart(); }
        break;
      case 'continue-after-victory':
        this.st.stack = [];
        this.actions.continueAfterVictory();
        break;
      case 'to-menu':
        if (s.screen === 'playing' && !s.result) { this.st.confirm = 'menu'; this.apply(); }
        else { this.st.stack = []; this.actions.toMenu(); }
        break;
      case 'zoom-in':
        this.actions.zoom?.(1);
        break;
      case 'zoom-out':
        this.actions.zoom?.(-1);
        break;
      case 'center':
        this.actions.centerCamera?.();
        break;
    }
  };

  private onKey = (e: KeyboardEvent): void => {
    if (e.defaultPrevented) return;
    const s = this.snap;
    if (!s) return;
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return;
    if (e.key === 'Escape') {
      if (this.st.adConfirm) { this.st.adConfirm = null; e.preventDefault(); this.apply(); return; }
      if (this.st.confirm) { this.st.confirm = null; e.preventDefault(); this.apply(); return; }
      if (this.st.buildOpen) { this.st.buildOpen = false; e.preventDefault(); this.apply(); return; }
      if (this.st.stack.length > 0) { e.preventDefault(); this.closeTop(); return; }
      return;
    }
    if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
      if (s.screen === 'menu' || s.loading) return;
      const top = this.st.stack[this.st.stack.length - 1];
      if (top === 'help') { e.preventDefault(); this.closeTop(); }
      else if (this.st.stack.length === 0 && !s.event && !this.st.adConfirm && !s.adBusy) { e.preventDefault(); this.st.stack.push('help'); this.apply(); }
    }
  };
}

export function createUI(root: HTMLElement, actions: UIActions): GameUI {
  return new UI(root, actions);
}
