import '@fontsource/rubik/400.css';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/600.css';
import '@fontsource/rubik/700.css';
import '@fontsource/russo-one/400.css';
import './styles.css';

import { AudioEngine } from './game/audio';
import type { SfxName } from './game/audio';
import {
  BEACON_HOLD_SECONDS, BUILDINGS, BUILD_ORDER, MAP_H, MAP_W, RESOURCES, SKILL_ORDER, TECHS, TILE, loc,
} from './game/data';
import { t } from './game/i18n';
import { computePower } from './game/power';
import { Renderer } from './game/renderer';
import { computeScore, deserializeState, serializeState } from './game/save';
import {
  addItem, addLog, canPlace, chooseEvent, designate, placeBlueprint, removeStructure, totalResource, unlockedBuildingTypes, update as simUpdate,
} from './game/sim';
import { buildSnapshot } from './game/snapshot';
import type { Screen } from './game/snapshot';
import type { AdPlacement, BuildableType, CameraState, GameEvent, GameState, Lang, LeaderboardSnapshot, Settings, ToolType } from './game/types';
import { generateWorld, structureAt, tileAt } from './game/world';
import { IAP_REWARDS, Platform } from './platform/yandex';
import type { GameUI, UIActions, UISnapshot } from './ui-contract';
import { createUI } from './ui/ui';

const SAVE_KEY = 'okraina.save.v3';
const SETTINGS_KEY = 'okraina.settings';
const BEST_KEY = 'okraina.best';
const AD_COOLDOWN_MS = 25000;
const FULLSCREEN_COOLDOWN_MS = 200000;
const ADS_DISABLED = false;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

const platform = new Platform();
const audio = new AudioEngine();
const renderer = new Renderer(canvas);

let ui: GameUI;
let state: GameState | null = null;
let screen: Screen = 'menu';
let loading = true;
let loadingProgress = 0;
let loadingLabel = '';
let worldReady = false;

const settings: Settings = { lang: 'ru', sound: true, music: true };
let settingsSavedByUser = false;
let speed: 1 | 2 | 3 = 1;
let paused = false;
let activeTool: ToolType = 'select';
let activeBuild: BuildableType | null = null;
let selectedPawnId: number | null = null;
let selectedTile: { x: number; y: number } | null = null;
let hoverTile: { x: number; y: number } | null = null;
let placementValid = false;

let camera: CameraState = { x: (MAP_W * TILE) / 2, y: (MAP_H * TILE) / 2, zoom: 1 };
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let dpr = Math.min(2, window.devicePixelRatio || 1);

let bestScore = 0;
let resultInfo: { victory: boolean; score: number; best: boolean } | null = null;
let endedDismissed = false;
let adBusy = false;
let adCooldownUntil: Record<AdPlacement, number> = { supply: 0, heal: 0, research: 0 };
let lastFullscreenAt = 0;
let iapOffers: UISnapshot['iapOffers'] = [];
let cloudSave: GameState | null = null;
let leaderboard: LeaderboardSnapshot = { available: false, entries: [], loading: false };
let lastSaveAt = 0;
let needsUiUpdate = true;
let lastUiAt = 0;
let lastTime = performance.now();
let acc = 0;
let raidWasActive = false;
let prevWeather = '';
let prevDay = 1;
let prevResearchDone = 0;
let lastStatsBuilt = 0;
let mutedByMenu = false;

// ---------- Утилиты ----------
function safeGet(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function safeSet(key: string, value: string): boolean {
  try { window.localStorage.setItem(key, value); return true; } catch { return false; }
}

function loadSettings(): void {
  const raw = safeGet(SETTINGS_KEY);
  if (raw) {
    try {
      const s = JSON.parse(raw) as Partial<Settings> & { userChosen?: boolean };
      if (s.lang === 'ru' || s.lang === 'en') { settings.lang = s.lang; settingsSavedByUser = !!s.userChosen; }
      if (typeof s.sound === 'boolean') settings.sound = s.sound;
      if (typeof s.music === 'boolean') settings.music = s.music;
    } catch { /* ignore */ }
  } else {
    try { settings.lang = (navigator.language || 'ru').toLowerCase().startsWith('ru') ? 'ru' : 'en'; } catch { /* ignore */ }
  }
  const best = Number(safeGet(BEST_KEY) ?? '0');
  bestScore = Number.isFinite(best) ? best : 0;
}

function saveSettings(): void {
  safeSet(SETTINGS_KEY, JSON.stringify({ ...settings, userChosen: settingsSavedByUser }));
}

function applySettings(): void {
  document.documentElement.lang = settings.lang;
  audio.setSound(settings.sound);
  audio.setMusic(settings.music);
}

function playSfx(name: SfxName, opts?: { pan?: number; volume?: number }): void {
  try { audio.play(name, opts); } catch { /* audio is optional */ }
}

function readLocalSave(): GameState | null {
  return deserializeState(safeGet(SAVE_KEY));
}

function canContinue(): boolean {
  return readLocalSave() !== null || cloudSave !== null;
}

function bestState(): GameState | null {
  const local = readLocalSave();
  if (!local) return cloudSave;
  if (!cloudSave) return local;
  return cloudSave.time > local.time ? cloudSave : local;
}

function showToast(text: string, kind: 'info' | 'good' | 'warn' | 'bad' = 'info'): void {
  ui?.toast(text, kind);
}

// ---------- Сохранение ----------
async function saveGame(showFeedback = false): Promise<void> {
  if (!state || screen === 'menu') return;
  const json = serializeState(state);
  const okLocal = safeSet(SAVE_KEY, json);
  let okCloud = false;
  if (platform.playerInfo.cloud) {
    try { okCloud = await platform.cloudSave(json); } catch { okCloud = false; }
  }
  lastSaveAt = performance.now();
  if (showFeedback) {
    if (okCloud) showToast(t(settings.lang, 'toast.savedCloud'), 'good');
    else if (okLocal) showToast(t(settings.lang, 'toast.savedLocal'), 'good');
    else showToast(t(settings.lang, 'toast.saveError'), 'bad');
  }
  if (showFeedback) playSfx('save');
}

function applyLoadedState(loaded: GameState): void {
  state = loaded;
  screen = loaded.status === 'playing' ? 'playing' : loaded.status;
  resultInfo = loaded.status === 'playing' ? null : { victory: loaded.status === 'victory', score: computeScore(loaded), best: false };
  endedDismissed = loaded.status !== 'playing';
  worldReady = true;
  paused = loaded.status !== 'playing';
  activeTool = 'select';
  activeBuild = null;
  selectedPawnId = null;
  selectedTile = null;
  hoverTile = null;
  syncCameraToState();
  prevDay = Math.floor(loaded.time / loaded.dayLength) + 1;
  prevResearchDone = loaded.research.unlocked.length;
  prevWeather = loaded.weather;
  raidWasActive = loaded.raid.active;
  lastStatsBuilt = loaded.stats.built;
  audio.setAmbient(loaded.weather);
  platform.gameplayStart();
}

function syncCameraToState(): void {
  if (!state) return;
  camera = { x: state.center.x * TILE, y: state.center.y * TILE, zoom: viewW < 720 ? 0.95 : 1.15 };
}

// ---------- Действия UI ----------
const actions: UIActions = {
  newGame() {
    startNewGame();
  },
  continueGame() {
    const loaded = bestState();
    if (loaded) {
      applyLoadedState(loaded);
      if (ui.isModalOpen()) ui.update(buildUiSnapshot());
      needsUiUpdate = true;
    } else {
      startNewGame();
    }
  },
  restart() {
    startNewGame();
  },
  toMenu() {
    if (state && screen === 'playing') void saveGame(false);
    screen = 'menu';
    paused = true;
    resultInfo = null;
    platform.gameplayStop();
    audio.duck(false);
    needsUiUpdate = true;
  },
  saveNow() {
    void saveGame(true);
  },
  pause() {
    paused = true;
    platform.gameplayStop();
    needsUiUpdate = true;
  },
  resume() {
    paused = false;
    if (screen === 'playing') platform.gameplayStart();
    needsUiUpdate = true;
  },
  setSpeed(n) {
    speed = n;
    if (paused && screen === 'playing' && !ui.isModalOpen()) actions.resume();
    playSfx('click');
    needsUiUpdate = true;
  },
  setLang(lang: Lang) {
    settings.lang = lang;
    settingsSavedByUser = true;
    saveSettings();
    applySettings();
    needsUiUpdate = true;
  },
  setSound(on: boolean) {
    settings.sound = on;
    saveSettings();
    applySettings();
    playSfx('click');
    needsUiUpdate = true;
  },
  setMusic(on: boolean) {
    settings.music = on;
    saveSettings();
    applySettings();
    needsUiUpdate = true;
  },
  setTool(tool: ToolType, build?: BuildableType | null) {
    if (tool === 'build' && build) {
      if (!state || !unlockedBuildingTypes(state).includes(build)) {
        showToast(t(settings.lang, 'tool.techLocked', { tech: '' }), 'warn');
        return;
      }
      activeTool = 'build';
      activeBuild = build;
    } else if (tool === 'build') {
      activeTool = 'select';
      activeBuild = null;
    } else {
      activeTool = tool;
      activeBuild = null;
    }
    placementValid = false;
    playSfx('tool');
    needsUiUpdate = true;
    updateCursor();
  },
  selectPawn(id) {
    selectedPawnId = id;
    if (id !== null) selectedTile = null;
    else selectedTile = null;
    playSfx('select');
    needsUiUpdate = true;
  },
  focusPawn(id) {
    if (!state) return;
    const p = state.pawns.find((x) => x.id === id);
    if (!p) return;
    camera.x = p.x * TILE;
    camera.y = p.y * TILE;
    needsUiUpdate = true;
  },
  selectResearch(id) {
    const cur = state;
    if (!cur) return;
    const tech = TECHS.find((x) => x.id === id);
    if (!tech) return;
    if (cur.research.unlocked.includes(id)) return;
    if (tech.requires.some((r) => !cur.research.unlocked.includes(r))) return;
    if (cur.research.selected === id) return;
    cur.research.selected = id;
    cur.research.points = 0;
    addLog(cur, 'log.researchSelected', 'info', { name: loc(tech.name, settings.lang) });
    playSfx('click');
    needsUiUpdate = true;
  },
  chooseEvent(index) {
    if (!state || !state.event) return;
    chooseEventSafe(state, index);
    audio.duck(false);
    if (screen === 'playing') platform.gameplayStart();
    needsUiUpdate = true;
  },
  activateBeacon() {
    if (!state) return;
    const s = Object.values(state.structures).find((x) => x.type === 'beacon' && x.done && !x.active);
    if (!s) return;
    if (!computePower(state).ok) {
      showToast(t(settings.lang, 'panel.beaconNeedsPower'), 'warn');
      return;
    }
    s.active = true;
    state.beacon.active = true;
    state.beacon.timeLeft = BEACON_HOLD_SECONDS;
    state.beacon.total = BEACON_HOLD_SECONDS;
    state.beacon.finalWave = false;
    addLog(state, 'log.beaconOnline', 'good');
    playSfx('research');
    showToast(t(settings.lang, 'log.beaconOnline'), 'good');
    needsUiUpdate = true;
  },
  watchAd(placement) {
    void watchRewardedAd(placement);
  },
  buyIap(id) {
    void buyIapItem(id);
  },
  requestAuth() {
    void doAuth();
  },
  refreshLeaderboard() {
    void refreshLeaderboard();
  },
  continueAfterVictory() {
    if (!state) return;
    resultInfo = null;
    screen = 'playing';
    paused = false;
    endedDismissed = true;
    platform.gameplayStart();
    needsUiUpdate = true;
  },
  zoom(direction) {
    camera.zoom = clampZoom(camera.zoom * (direction > 0 ? 1.18 : 1 / 1.18));
    needsUiUpdate = true;
  },
  centerCamera() {
    if (state) { camera.x = state.center.x * TILE; camera.y = state.center.y * TILE; }
    needsUiUpdate = true;
  },
  clearTile(x, y) {
    clearTileAt(x, y);
  },
};

// sim.chooseEvent is wrapped to keep TS import list tidy and guard exceptions.
function chooseEventSafe(s: GameState, index: number): void {
  try {
    chooseEvent(s, index);
  } catch (err) {
    console.warn('chooseEvent failed', err);
    s.event = null;
  }
}

function startNewGame(): void {
  const { state: fresh } = generateWorld();
  state = fresh;
  screen = 'playing';
  resultInfo = null;
  endedDismissed = false;
  worldReady = true;
  loading = false;
  paused = false;
  speed = 1;
  activeTool = 'select';
  activeBuild = null;
  selectedPawnId = null;
  selectedTile = null;
  hoverTile = null;
  audio.duck(false);
  syncCameraToState();
  prevDay = 1;
  prevResearchDone = 0;
  prevWeather = state.weather;
  raidWasActive = false;
  lastStatsBuilt = 0;
  audio.setAmbient(state.weather);
  platform.gameplayStart();
  addLog(state, 'log.colonyFounded', 'good');
  lastSaveAt = performance.now();
  void saveGame(false);
  if (ui.isModalOpen()) ui.update(buildUiSnapshot());
  needsUiUpdate = true;
  playSfx('complete');
}

// ---------- Реклама, покупки, авторизация, рейтинг ----------
function adOffersSnapshot() {
  const L = settings.lang;
  const now = Date.now();
  const offers: { placement: AdPlacement; icon: string; name: string }[] = [
    { placement: 'supply', icon: 'package', name: 'supply' },
    { placement: 'heal', icon: 'heart-pulse', name: 'heal' },
    { placement: 'research', icon: 'flask-conical', name: 'research' },
  ];
  return offers.map((o) => {
    let available = platform.available && !ADS_DISABLED && !adBusy && now >= adCooldownUntil[o.placement];
    let reason: string | undefined;
    if (ADS_DISABLED || !platform.available) { available = false; reason = t(L, 'rewards.noAds'); }
    else if (adBusy) { available = false; reason = ''; }
    else if (now < adCooldownUntil[o.placement]) { available = false; reason = t(L, 'rewards.cooldown', { n: Math.ceil((adCooldownUntil[o.placement] - now) / 1000) }); }
    if (o.placement === 'heal' && state) {
      const allHealthy = state.pawns.filter((p) => p.faction === 'colonist' && p.alive).every((p) => p.hp >= p.maxHp - 0.5 && p.state !== 'downed');
      if (allHealthy) { available = false; reason = t(L, 'rewards.healUnavailable'); }
    }
    return {
      placement: o.placement,
      title: t(L, `rewards.${o.name}.name`),
      description: t(L, `rewards.${o.name}.desc`),
      reward: t(L, `rewards.${o.name}.reward`),
      icon: o.icon,
      available,
      badge: t(L, 'rewards.adBadge'),
      reason: available ? undefined : reason,
    };
  });
}

async function watchRewardedAd(placement: AdPlacement): Promise<void> {
  if (adBusy || ADS_DISABLED) return;
  if (!platform.available) {
    showToast(t(settings.lang, 'rewards.noAds'), 'warn');
    return;
  }
  adBusy = true;
  platform.gameplayStop();
  audio.duck(true);
  needsUiUpdate = true;
  let result: 'rewarded' | 'closed' | 'error' = 'error';
  try {
    result = await platform.showRewarded();
  } catch {
    result = 'error';
  }
  adBusy = false;
  audio.duck(false);
  if (state && screen === 'playing') platform.gameplayStart();
  const L = settings.lang;
  if (result === 'rewarded') {
    grantAdReward(placement);
    adCooldownUntil[placement] = Date.now() + AD_COOLDOWN_MS;
    playSfx('reward');
    const name = t(L, `rewards.${placement}.name`);
    showToast(t(L, 'rewards.granted', { name }), 'good');
  } else if (result === 'closed') {
    adCooldownUntil[placement] = Date.now() + 8000;
    showToast(t(L, 'rewards.adNotFinished'), 'warn');
  } else {
    showToast(t(L, 'rewards.adError'), 'bad');
  }
  needsUiUpdate = true;
}

function grantAdReward(placement: AdPlacement): void {
  if (!state) return;
  const c = state.center;
  if (placement === 'supply') {
    addItem(state, 'meal', 15, Math.round(c.x) - 1, Math.round(c.y) + 3);
    addItem(state, 'wood', 25, Math.round(c.x), Math.round(c.y) + 3);
    addItem(state, 'steel', 20, Math.round(c.x) + 1, Math.round(c.y) + 3);
    addLog(state, 'log.adSupply', 'good');
  } else if (placement === 'heal') {
    for (const p of state.pawns) {
      if (p.faction !== 'colonist' || !p.alive) continue;
      p.hp = p.maxHp;
      if (p.state === 'downed') { p.state = 'idle'; p.downedTimer = 0; p.patientOf = null; }
    }
    addItem(state, 'medicine', 4, Math.round(c.x), Math.round(c.y) + 3);
    addLog(state, 'log.adHeal', 'good');
    for (const p of state.pawns) {
      if (p.faction === 'colonist' && p.alive) addEffectSafe(state, 'heal', p.x, p.y);
    }
  } else if (placement === 'research') {
    state.research.points += 35;
    addLog(state, 'log.adResearch', 'good');
  }
}

function addEffectSafe(s: GameState, kind: 'heal' | 'build' | 'spark', x: number, y: number): void {
  try {
    s.effects.push({ kind, x, y, ttl: 0.8, maxTtl: 0.8 } as GameState['effects'][number]);
  } catch { /* effects are cosmetic */ }
}

async function buyIapItem(id: string): Promise<void> {
  const reward = IAP_REWARDS[id];
  if (!reward) return;
  if (!platform.available) {
    showToast(t(settings.lang, 'rewards.iapError'), 'bad');
    return;
  }
  adBusy = true;
  platform.gameplayStop();
  audio.duck(true);
  needsUiUpdate = true;
  let ok = false;
  try { ok = await platform.purchase(id); } catch { ok = false; }
  adBusy = false;
  audio.duck(false);
  if (state && screen === 'playing') platform.gameplayStart();
  const L = settings.lang;
  if (ok) {
    grantIapReward(id);
    playSfx('reward');
    showToast(t(L, 'rewards.iapDone'), 'good');
  } else {
    showToast(t(L, 'rewards.iapError'), 'bad');
  }
  needsUiUpdate = true;
}

function grantIapReward(id: string): void {
  if (!state) return;
  const reward = IAP_REWARDS[id];
  if (!reward) return;
  const c = state.center;
  const cx = Math.round(c.x);
  const cy = Math.round(c.y) + 3;
  let slot = 0;
  const drop = (kind: keyof typeof RESOURCES, n?: number) => {
    if (!n) return;
    addItem(state!, kind as keyof typeof RESOURCES, n, cx - 1 + (slot % 3), cy + Math.floor(slot / 3));
    slot++;
  };
  drop('meal', reward.meals);
  drop('wood', reward.wood);
  drop('steel', reward.steel);
  drop('medicine', reward.medicine);
  drop('components', reward.components);
  if (reward.research) state.research.points += reward.research;
  if (reward.medicine) {
    for (const p of state.pawns) {
      if (p.faction !== 'colonist' || !p.alive) continue;
      if (p.state === 'downed') { p.state = 'idle'; p.downedTimer = 0; p.patientOf = null; p.hp = Math.max(p.hp, p.maxHp * 0.5); }
    }
  }
  addLog(state, 'log.iapReward', 'good');
}

async function doAuth(): Promise<void> {
  const ok = await platform.requestAuth();
  const L = settings.lang;
  if (ok) {
    showToast(t(L, 'toast.authSuccess'), 'good');
    leaderboard.available = platform.leaderboardAvailable;
    await refreshLeaderboard();
    const cloud = deserializeState((await platform.cloudLoad()) as string | null);
    if (cloud) {
      cloudSave = cloud;
      if (!state || screen === 'menu') showToast(t(L, 'toast.cloudLoaded'), 'good');
    }
  } else {
    showToast(t(L, 'toast.authFailed'), 'warn');
  }
  needsUiUpdate = true;
}

async function refreshLeaderboard(): Promise<void> {
  if (!platform.available) {
    leaderboard = { available: false, entries: [], loading: false };
    needsUiUpdate = true;
    return;
  }
  leaderboard = { ...leaderboard, loading: true };
  needsUiUpdate = true;
  await platform.initLeaderboard();
  leaderboard = {
    available: platform.leaderboardAvailable,
    loading: false,
    entries: platform.leaderboardEntries.map((e) => ({ ...e })),
  };
  needsUiUpdate = true;
}

async function submitScore(score: number): Promise<void> {
  try {
    await platform.submitScore(score);
    leaderboard = {
      available: platform.leaderboardAvailable,
      loading: false,
      entries: platform.leaderboardEntries.map((e) => ({ ...e })),
    };
    needsUiUpdate = true;
  } catch { /* optional */ }
}

async function maybeShowInterstitial(): Promise<void> {
  if (ADS_DISABLED || !platform.available || platform.adBusy) return;
  const now = Date.now();
  if (now - lastFullscreenAt < FULLSCREEN_COOLDOWN_MS) return;
  lastFullscreenAt = now;
  adBusy = true;
  platform.gameplayStop();
  audio.duck(true);
  needsUiUpdate = true;
  try { await platform.showFullscreen(); } catch { /* ignore */ }
  adBusy = false;
  audio.duck(false);
  if (state && screen === 'playing' && !paused) platform.gameplayStart();
  needsUiUpdate = true;
}

// ---------- Завершение игры ----------
function finishGame(victory: boolean): void {
  if (!state || screen !== 'playing' || endedDismissed) return;
  screen = victory ? 'victory' : 'defeat';
  const score = computeScore(state);
  const best = score > bestScore;
  if (best) { bestScore = score; safeSet(BEST_KEY, String(bestScore)); }
  resultInfo = { victory, score, best };
  paused = true;
  platform.gameplayStop();
  audio.duck(false);
  playSfx(victory ? 'victory' : 'defeat');
  void saveGame(false);
  void submitScore(score);
  void maybeShowInterstitial();
  needsUiUpdate = true;
}

// ---------- Игровая логика кадра ----------
function autoResearch(s: GameState): void {
  if (s.research.selected && !s.research.unlocked.includes(s.research.selected)) return;
  if (s.research.unlocked.length >= TECHS.length) { s.research.selected = null; return; }
  const open = TECHS.filter((tc) => !s.research.unlocked.includes(tc.id) && tc.requires.every((r) => s.research.unlocked.includes(r)));
  if (!open.length) return;
  open.sort((a, b) => a.cost - b.cost);
  s.research.selected = open[0].id;
  s.research.points = 0;
}

function clearTileAt(x: number, y: number): void {
  if (!state) return;
  const tile = tileAt(state, x, y);
  if (tile?.designation) {
    designate(state, x, y, null);
    playSfx('tool');
    needsUiUpdate = true;
    return;
  }
  const s = structureAt(state, x, y);
  if (s && (!s.done || s.type === 'stockpile')) {
    removeStructure(state, s, true);
    playSfx('tool');
    needsUiUpdate = true;
    return;
  }
  showToast(t(settings.lang, 'tool.cannotCancel'), 'warn');
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  const modalOpen = ui.isModalOpen();
  if (state && screen === 'playing' && !paused && !adBusy && !modalOpen && !state.event) {
    autoResearch(state);
    let remaining = rawDt * speed;
    let guard = 0;
    while (remaining > 0 && guard < 12) {
      const step = Math.min(remaining, 1 / 30);
      simUpdate(state, step);
      remaining -= step;
      guard++;
      if (state.status !== 'playing') break;
    }
    if (state.status !== 'playing') finishGame(state.status === 'victory');
    detectEvents();
  } else if (state && state.effects.length > 0) {
    // Keep cosmetic effects decaying while paused.
    state.effects = state.effects.filter((e) => (e.ttl -= rawDt) > 0);
  }

  if (state) {
    const hudVisible = screen !== 'menu' && worldReady;
    if (hudVisible) {
      renderer.render(state, {
        now,
        camera,
        viewW,
        viewH,
        dpr,
        selectedPawnId,
        selectedTile,
        hoverTile: activeTool !== 'select' ? hoverTile : null,
        tool: activeTool,
        buildType: activeBuild,
        placementValid,
        showGrid: activeTool === 'build' || activeTool === 'stockpile',
        paused: paused || modalOpen || !!state.event,
      });
    }
    if (performance.now() - lastSaveAt > 12000 && screen === 'playing' && !paused) {
      void saveGame(false);
    }
  }

  if (needsUiUpdate || now - lastUiAt > 100) {
    lastUiAt = now;
    needsUiUpdate = false;
    ui.update(buildUiSnapshot());
  }
}

function detectEvents(): void {
  if (!state) return;
  const L = settings.lang;
  if (state.weather !== prevWeather) {
    prevWeather = state.weather;
    audio.setAmbient(state.weather);
    needsUiUpdate = true;
  }
  const day = Math.floor(state.time / state.dayLength) + 1;
  if (day !== prevDay) {
    prevDay = day;
    playSfx('day');
    needsUiUpdate = true;
    // Logical pause: interstitial after day change (not during raids or ads).
    if (!state.raid.active && !state.event) void maybeShowInterstitial();
  }
  if (state.research.unlocked.length !== prevResearchDone) {
    prevResearchDone = state.research.unlocked.length;
    playSfx('research');
    needsUiUpdate = true;
  }
  if (state.raid.active && !raidWasActive) {
    playSfx('raidHorn');
    showToast(t(L, 'toast.raidSoon'), 'bad');
  }
  raidWasActive = state.raid.active;
  if ((state.stats.built ?? 0) > lastStatsBuilt) {
    lastStatsBuilt = state.stats.built ?? 0;
    playSfx('complete');
  }
  if (state.event && !audioDucked) {
    // Pause + duck while event card is open; the sim itself freezes time.
    audioDucked = true;
    audio.duck(true);
    platform.gameplayStop();
  }
  if (!state.event && audioDucked) {
    audioDucked = false;
    audio.duck(false);
    if (screen === 'playing' && !paused) platform.gameplayStart();
  }
  needsUiUpdate = true;
}
let audioDucked = false;

// ---------- Ввод: камера и тайлы ----------
const pointers = new Map<number, { x: number; y: number }>();
let drag: { id: number; sx: number; sy: number; camX: number; camY: number; moved: boolean; button: number; pinchDist: number; camZoom: number } | null = null;

function clampZoom(z: number): number {
  return Math.max(0.55, Math.min(1.8, z));
}

function clampCamera(): void {
  if (!state) return;
  const worldW = state.width * TILE;
  const worldH = state.height * TILE;
  const marginX = Math.min(viewW / (2 * camera.zoom), worldW / 2);
  const marginY = Math.min(viewH / (2 * camera.zoom), worldH / 2);
  camera.x = Math.max(marginX, Math.min(worldW - marginX, camera.x));
  camera.y = Math.max(marginY, Math.min(worldH - marginY, camera.y));
}

function screenToWorld(sx: number, sy: number): { x: number; y: number } {
  return { x: camera.x + (sx - viewW / 2) / camera.zoom, y: camera.y + (sy - viewH / 2) / camera.zoom };
}

function screenToTile(sx: number, sy: number): { x: number; y: number } {
  const w = screenToWorld(sx, sy);
  return { x: Math.floor(w.x / TILE), y: Math.floor(w.y / TILE) };
}

function updateCursor(): void {
  canvas.style.cursor = activeTool === 'select' ? 'default' : 'crosshair';
}

function onPointerDown(e: PointerEvent): void {
  try { audio.unlock(); } catch { /* ignore */ }
  if (screen === 'menu' || !state) return;
  canvas.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType === 'mouse' && e.button === 2) {
    // Right click: cancel current tool or deselect.
    if (activeTool !== 'select') actions.setTool('select');
    else if (selectedTile || selectedPawnId !== null) actions.selectPawn(null);
    e.preventDefault();
    return;
  }
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (pointers.size === 2) {
    const pts = [...pointers.values()];
    drag = {
      id: -1, sx: 0, sy: 0, camX: camera.x, camY: camera.y, moved: true, button: 0,
      pinchDist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), camZoom: camera.zoom,
    };
    return;
  }
  drag = {
    id: e.pointerId, sx: e.clientX, sy: e.clientY, camX: camera.x, camY: camera.y, moved: false, button: e.button,
    pinchDist: 0, camZoom: camera.zoom,
  };
}

function onPointerMove(e: PointerEvent): void {
  if (!state) return;
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType === 'mouse') {
    const tl = screenToTile(e.clientX, e.clientY);
    if (!hoverTile || hoverTile.x !== tl.x || hoverTile.y !== tl.y) {
      hoverTile = tl;
      if (activeTool === 'build' && activeBuild) {
        placementValid = canPlace(state, activeBuild, tl.x, tl.y).ok;
      }
    }
  }
  if (!drag) return;
  if (drag.id === -1 && pointers.size >= 2) {
    const pts = [...pointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (drag.pinchDist > 0) {
      camera.zoom = clampZoom((drag.camZoom * dist) / drag.pinchDist);
      clampCamera();
    }
    return;
  }
  if (e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.sx;
  const dy = e.clientY - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) > 7) drag.moved = true;
  if (drag.moved) {
    camera.x = drag.camX - dx / camera.zoom;
    camera.y = drag.camY - dy / camera.zoom;
    clampCamera();
    if (activeTool === 'build' && activeBuild) {
      const tl = screenToTile(e.clientX, e.clientY);
      hoverTile = tl;
      placementValid = canPlace(state, activeBuild, tl.x, tl.y).ok;
    }
  }
}

function onPointerUp(e: PointerEvent): void {
  pointers.delete(e.pointerId);
  try { canvas.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
  const d = drag;
  if (d && d.id === e.pointerId) drag = null;
  if (!d || d.id !== e.pointerId || d.moved) return;
  if (pointers.size > 0) return;
  if (screen !== 'playing' || !state || ui.isModalOpen()) return;
  handleTap(e.clientX, e.clientY);
}

function onPointerCancel(e: PointerEvent): void {
  pointers.delete(e.pointerId);
  drag = null;
}

function onWheel(e: WheelEvent): void {
  if (screen === 'menu') return;
  e.preventDefault();
  camera.zoom = clampZoom(camera.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
  clampCamera();
}

function handleTap(clientX: number, clientY: number): void {
  if (!state) return;
  const tl = screenToTile(clientX, clientY);
  if (tl.x < 0 || tl.y < 0 || tl.x >= state.width || tl.y >= state.height) return;
  const L = settings.lang;

  if (activeTool === 'select') {
    // Pawn under finger?
    const w = screenToWorld(clientX, clientY);
    const wx = w.x / TILE;
    const wy = w.y / TILE;
    let bestPawn: { id: number; faction: string; d: number } | null = null;
    for (const p of state.pawns) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - wx, (p.y - wy) * 1.15);
      if (d < 0.62 && (!bestPawn || d < bestPawn.d)) bestPawn = { id: p.id, faction: p.faction, d };
    }
    if (bestPawn && bestPawn.faction === 'colonist') {
      actions.selectPawn(bestPawn.id);
      return;
    }
    selectedPawnId = null;
    selectedTile = { x: tl.x, y: tl.y };
    playSfx('select');
    needsUiUpdate = true;
    return;
  }

  if (activeTool === 'build' && activeBuild) {
    const check = canPlace(state, activeBuild, tl.x, tl.y);
    if (!check.ok) {
      const key = check.reason === 'occupied' ? 'tool.occupied' : check.reason === 'locked' ? 'tool.techLocked' : 'tool.blockedTerrain';
      playSfx('error');
      showToast(t(L, key, { tech: '' }), 'warn');
      return;
    }
    const def = BUILDINGS[activeBuild];
    const enough = Object.entries(def.cost).every(([k, need]) => totalResource(state!, k as keyof typeof RESOURCES) + (def.cost[k as keyof typeof def.cost] ? 0 : 0) >= 0 && (totalResource(state!, k as keyof typeof RESOURCES) >= 0));
    void enough;
    const s = placeBlueprint(state, activeBuild, tl.x, tl.y, Math.floor(Math.random() * 1000));
    if (s) {
      const hasAll = Object.entries(def.cost).every(([k, need]) => totalResource(state!, k as keyof typeof RESOURCES) >= (need ?? 0));
      playSfx('place');
      if (!hasAll) showToast(t(L, 'tool.waitingMaterials'), 'info');
    }
    needsUiUpdate = true;
    return;
  }

  if (activeTool === 'stockpile') {
    if (!canPlace(state, 'stockpile', tl.x, tl.y).ok) { playSfx('error'); return; }
    const s = placeBlueprint(state, 'stockpile', tl.x, tl.y, 0);
    if (s) {
      s.done = true;
      s.progress = 1;
      s.hp = s.maxHp;
      s.delivered = {};
      // Natural objects block the tile: removing them is handled by canPlace only when absent.
      playSfx('place');
    }
    needsUiUpdate = true;
    return;
  }

  if (activeTool === 'mine' || activeTool === 'chop' || activeTool === 'harvest') {
    const ok = designate(state, tl.x, tl.y, activeTool);
    if (ok) playSfx(activeTool === 'mine' ? 'mine' : activeTool === 'chop' ? 'chop' : 'select');
    else playSfx('error');
    needsUiUpdate = true;
    return;
  }

  if (activeTool === 'cancel') {
    clearTileAt(tl.x, tl.y);
    return;
  }
}

// ---------- Снимок для UI ----------
function buildUiSnapshot(): UISnapshot {
  const snap = buildSnapshot(state, screen, {
    lang: settings.lang,
    loading,
    loadingProgress,
    loadingLabel,
    settings: { ...settings },
    player: platform.playerInfo,
    canContinue: canContinue(),
    online: platform.available,
    adBusy,
    speed,
    paused: paused || ui?.isModalOpen() === true || !!state?.event,
    activeTool,
    activeBuild,
    adOffers: adOffersSnapshot(),
    iapOffers,
    leaderboard,
    bestScore,
    selectedPawnId,
    selectedTile,
    result: resultInfo,
  });
  if (snap.event && !snap.adBusy) { /* event card handled by modal priority */ }
  return snap;
}

// ---------- Загрузка ----------
function setLoadingSafe(progress: number, label: string): void {
  loadingProgress = progress;
  loadingLabel = label;
  if (ui) ui.setLoading(progress, label);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function boot(): Promise<void> {
  loadSettings();
  resize();
  ui = createUI(uiRoot, actions);
  setLoadingSafe(4, t(settings.lang, 'loading.title'));
  platform.playerInfo = { name: '', mode: 'guest', canAuth: false, cloud: false };
  ui.update(buildUiSnapshot());
  uActionsRefresh();
  await delay(30);

  setLoadingSafe(12, t(settings.lang, 'loading.sdk'));
  try { await platform.init(); } catch { /* local mode */ }
  if (!settingsSavedByUser) settings.lang = platform.lang;
  applySettings();
  if (platform.playerInfo.name) { /* guest name defaults are set by platform */ }
  uActionsRefresh();
  setLoadingSafe(36, t(settings.lang, 'loading.player'));
  await delay(20);

  if (platform.available) {
    void platform.initLeaderboard().then(() => {
      leaderboard = { available: platform.leaderboardAvailable, loading: false, entries: platform.leaderboardEntries.map((e) => ({ ...e })) };
      needsUiUpdate = true;
    });
    void platform.iapCatalog().then((offers) => { iapOffers = offers; needsUiUpdate = true; }).catch(() => undefined);
    try {
      const rawCloud = await platform.cloudLoad();
      cloudSave = deserializeState(typeof rawCloud === 'string' ? rawCloud : null);
    } catch { cloudSave = null; }
  }
  leaderboard = { available: platform.leaderboardAvailable, entries: platform.leaderboardEntries.map((e) => ({ ...e })), loading: false };
  uActionsRefresh();

  setLoadingSafe(68, t(settings.lang, 'loading.world'));
  await delay(20);
  // Warm up art: draw nothing yet, the world is generated on demand.
  setLoadingSafe(88, t(settings.lang, 'loading.ready'));
  ui.update(buildUiSnapshot());
  await delay(60);

  loading = false;
  loadingProgress = 100;
  platform.loadingReady();
  ui.update(buildUiSnapshot());
  ui.hideLoading();
  uActionsRefresh();
  requestAnimationFrame((now) => { lastTime = now; requestAnimationFrame(frame); });
}

function uActionsRefresh(): void {
  needsUiUpdate = true;
}

// ---------- Размеры ----------
function resize(): void {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  renderer.resize(viewW, viewH, dpr);
  if (screen === 'menu' && !state) camera.zoom = viewW < 720 ? 0.95 : 1.15;
  clampCamera();
  needsUiUpdate = true;
}

// ---------- Слушатели ----------
canvas.addEventListener('pointerdown', onPointerDown);
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', onPointerUp);
canvas.addEventListener('pointercancel', onPointerCancel);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('wheel', onWheel, { passive: false });
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => window.setTimeout(resize, 120));

window.addEventListener('keydown', (e) => {
  try { audio.unlock(); } catch { /* ignore */ }
  if (e.defaultPrevented) return;
  const tgt = e.target as HTMLElement | null;
  if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return;
  if (screen === 'menu' || !state) return;
  if (ui.isModalOpen()) return;
  if (e.code === 'Space') { e.preventDefault(); if (paused) actions.resume(); else actions.pause(); return; }
  if (e.key === '1' || e.key === '2' || e.key === '3') { actions.setSpeed(Number(e.key) as 1 | 2 | 3); return; }
  if (e.key === 'Escape') {
    // Do not prevent default: the UI layer still needs the event to close the build sheet.
    if (activeTool !== 'select') actions.setTool('select');
    else if (selectedTile || selectedPawnId !== null) actions.selectPawn(null);
    return;
  }
  const k = e.key.toLowerCase();
  const ru: Record<string, string> = { v: 'v', м: 'v', m: 'm', ь: 'm', c: 'c', с: 'c', g: 'g', п: 'g', z: 'z', я: 'z', x: 'x', ч: 'x' };
  const tool = ru[k];
  if (tool === 'v') actions.setTool('select');
  else if (tool === 'm') actions.setTool(activeTool === 'mine' ? 'select' : 'mine');
  else if (tool === 'c') actions.setTool(activeTool === 'chop' ? 'select' : 'chop');
  else if (tool === 'g') actions.setTool(activeTool === 'harvest' ? 'select' : 'harvest');
  else if (tool === 'z') actions.setTool(activeTool === 'stockpile' ? 'select' : 'stockpile');
  else if (tool === 'x') actions.setTool(activeTool === 'cancel' ? 'select' : 'cancel');
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (state && screen === 'playing') void saveGame(false);
    platform.gameplayStop();
  } else if (state && screen === 'playing' && !paused && !ui.isModalOpen()) {
    platform.gameplayStart();
  }
  lastTime = performance.now();
});
window.addEventListener('pagehide', () => { if (state && screen === 'playing') void saveGame(false); });
window.addEventListener('beforeunload', () => { if (state && screen === 'playing') void saveGame(false); });

// Reference to avoid unused import warnings for helpers that are part of the data contract.
void SKILL_ORDER;
void BUILD_ORDER;
void MAP_H;

boot().catch((err) => {
  console.error('Boot failed', err);
  loading = false;
  try { ui?.update(buildUiSnapshot()); ui?.hideLoading(); } catch { /* ignore */ }
});
