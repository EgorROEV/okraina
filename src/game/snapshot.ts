import { BUILDINGS, RESOURCES, RESOURCE_ORDER, SKILLS, SKILL_ORDER, TECHS, TRAITS, WEAPONS, loc } from './data';
import { formatTime, t } from './i18n';
import { computePower } from './power';
import { countDone, hourOf, totalResource, unlockedBuildingTypes } from './sim';
import type {
  BuildableType, GameState, Goal as GoalState, Job, Lang, LeaderboardSnapshot, LogEntry, Pawn, PlayerInfo,
  ResourceKind, Settings, Skill, ToolType,
} from './types';
import type {
  AdOffer, ColonistCard as UIColonistCard, GoalItem, IAPOffer, LeaderboardView, ResultView, TechView, TileActionInfo, TileInfo, UISnapshot,
} from '../ui-contract';
import { structureAt, tileAt } from './world';

export type Screen = 'menu' | 'playing' | 'victory' | 'defeat';

export interface SnapshotEnv {
  lang: Lang;
  loading: boolean;
  loadingProgress: number;
  loadingLabel: string;
  settings: Settings;
  player: PlayerInfo;
  canContinue: boolean;
  online: boolean;
  adBusy: boolean;
  speed: 1 | 2 | 3;
  paused: boolean;
  activeTool: ToolType;
  activeBuild: BuildableType | null;
  adOffers: AdOffer[];
  iapOffers: IAPOffer[];
  leaderboard: LeaderboardSnapshot;
  bestScore: number;
  selectedPawnId: number | null;
  selectedTile: { x: number; y: number } | null;
  result: { victory: boolean; score: number; best: boolean } | null;
}

const COLONIST_ACCENTS = ['#84d7b8', '#ffb454', '#7fc4ff', '#f59ac0', '#c3a6ff', '#ffe08a', '#ff8b7f', '#8fe3a8', '#9fd8ff'];

const SKILL_ROLE: Record<Skill, string> = {
  construction: 'role.builder',
  mining: 'role.builder',
  cooking: 'role.farmer',
  farming: 'role.farmer',
  shooting: 'role.defender',
  melee: 'role.defender',
  research: 'role.researcher',
  crafting: 'role.builder',
  medicine: 'role.farmer',
};

function jobStatusKey(pawn: Pawn): string {
  if (pawn.state === 'downed') return 'status.downed';
  const job = pawn.job as Job | null;
  if (pawn.combatTargetId !== null || pawn.state === 'fighting') return 'status.fighting';
  if (!job) {
    if (pawn.state === 'sleeping') return 'status.sleep';
    if (pawn.state === 'eating') return 'status.eat';
    return pawn.state === 'moving' || pawn.state === 'idle' ? 'status.idle' : 'status.rest';
  }
  const go = job.stage === 'go';
  switch (job.type) {
    case 'mine': return go ? 'status.goMine' : 'status.mine';
    case 'chop': return go ? 'status.goChop' : 'status.chop';
    case 'harvest': case 'farm': return go ? 'status.goHarvest' : 'status.harvest';
    case 'build': return go ? 'status.goBuild' : 'status.build';
    case 'haul': return !pawn.carry ? 'status.goHaul' : job.destX !== undefined ? 'status.haulTo' : 'status.haulToWork';
    case 'cook': return go ? 'status.goCook' : 'status.cook';
    case 'research': return go ? 'status.goResearch' : 'status.research';
    case 'craft': return go ? 'status.goCraft' : 'status.craft';
    case 'sleep': return go ? 'status.goSleep' : 'status.sleep';
    case 'eat': return go ? 'status.goEat' : 'status.eat';
    case 'doctor': return go ? 'status.goDoctor' : 'status.doctor';
    case 'wander': return 'status.wander';
  }
  return 'status.idle';
}

function roleKey(pawn: Pawn): string {
  let best: Skill = SKILL_ORDER[0];
  let bestV = -1;
  for (const sk of SKILL_ORDER) {
    const v = pawn.skills[sk] ?? 0;
    if (v > bestV) { bestV = v; best = sk; }
  }
  if (bestV < 4) return 'role.general';
  return SKILL_ROLE[best];
}

function accentFor(index: number): string {
  return COLONIST_ACCENTS[index % COLONIST_ACCENTS.length];
}

function resourceCounts(state: GameState): Record<ResourceKind, number> {
  const out = {} as Record<ResourceKind, number>;
  for (const k of RESOURCE_ORDER) out[k] = totalResource(state, k);
  return out;
}

function tileInfo(state: GameState, x: number, y: number, lang: Lang): TileInfo {
  const tile = tileAt(state, x, y);
  const structure = structureAt(state, x, y);
  const lines: string[] = [];
  let action: TileActionInfo | null = null;

  if (tile?.designation) {
    action = { kind: 'clearDesignation', label: t(lang, 'panel.cancelDesignation'), enabled: true };
    lines.push(t(lang, 'tile.designated', { name: t(lang, `tool.${tile.designation}`) }));
  }

  if (structure) {
    const def = BUILDINGS[structure.type];
    const name = loc(def.name, lang);
    const isNatural = structure.type === 'tree' || structure.type === 'bush' || structure.type === 'herb';
    if (isNatural) {
      lines.unshift(t(lang, `terrain.lines.${structure.type}`));
      return { x, y, title: name, subtitle: t(lang, 'panel.designation'), icon: def.icon, lines, action };
    }
    lines.unshift(loc(def.desc, lang));
    if (!structure.done) {
      const cost = Object.entries(def.cost)
        .map(([k, n]) => `${n} ${loc(RESOURCES[k as ResourceKind].name, lang).toLowerCase()}`)
        .join(', ');
      lines.push(t(lang, 'tile.blueprint'));
      lines.push(t(lang, 'tile.cost', { cost }));
      return {
        x, y, title: `${name} · ${t(lang, 'tile.blueprint')}`, subtitle: `${x}, ${y}`, icon: def.icon, lines,
        hp: { cur: structure.hp, max: structure.maxHp }, progress: Math.round(structure.progress * 100), action,
      };
    }
    if (structure.type === 'farm') {
      const growth = Math.round((structure.planted ? structure.progress : 0) * 100);
      const stage = !structure.planted ? t(lang, 'log.farmEmpty') : growth >= 100 ? t(lang, 'tile.done') : `${growth}%`;
      return { x, y, title: name, subtitle: `${x}, ${y}`, icon: def.icon, lines, hp: { cur: structure.hp, max: structure.maxHp }, progress: growth, action };
    }
    if (structure.type === 'beacon' && !structure.active) {
      action = { kind: 'activateBeacon', label: t(lang, 'panel.activateBeacon'), enabled: false, hint: t(lang, 'panel.beaconNeedsPower') };
      return { x, y, title: name, subtitle: t(lang, 'panel.building'), icon: def.icon, lines, hp: { cur: structure.hp, max: structure.maxHp }, action };
    }
    if (structure.type === 'beacon' && structure.active) {
      lines.push(t(lang, 'panel.beaconCountdown'));
      return { x, y, title: name, subtitle: t(lang, 'panel.building'), icon: def.icon, lines, hp: { cur: structure.hp, max: structure.maxHp }, action: null };
    }
    let progress: number | undefined;
    if (structure.type === 'turret' || structure.type === 'battery') progress = Math.round((structure.progress % 1) * 100);
    return { x, y, title: name, subtitle: t(lang, 'panel.building'), icon: def.icon, lines, hp: { cur: structure.hp, max: structure.maxHp }, progress, action };
  }

  if (tile) {
    if (tile.terrain === 'rock' || tile.terrain === 'ore') {
      const key = tile.terrain === 'ore' ? 'terrain.ore' : 'terrain.rock';
      lines.push(t(lang, tile.terrain === 'ore' ? 'terrain.lines.ore' : 'terrain.lines.rock'));
      return { x, y, title: t(lang, key), subtitle: t(lang, 'panel.designation'), icon: tile.terrain === 'ore' ? 'mountain' : 'mountain', lines, action };
    }
    if (tile.terrain === 'water') {
      lines.push(t(lang, 'terrain.lines.water'));
      return { x, y, title: t(lang, 'terrain.water'), subtitle: '—', icon: 'wind', lines, action };
    }
    lines.push(t(lang, 'panel.nothingHint'));
    return { x, y, title: t(lang, `terrain.${tile.terrain}`), subtitle: `${x}, ${y}`, icon: tile.terrain === 'sand' ? 'sun' : tile.terrain === 'gravel' ? 'mountain' : 'leaf', lines, action };
  }
  return { x, y, title: `${x}, ${y}`, subtitle: '', icon: 'circle-dot', lines, action };
}

function tileItemsLine(state: GameState, x: number, y: number, lang: Lang): string | null {
  const agg = new Map<ResourceKind, number>();
  for (const it of state.items) {
    if (Math.floor(it.x) === x && Math.floor(it.y) === y) agg.set(it.kind, (agg.get(it.kind) ?? 0) + it.count);
  }
  if (!agg.size) return null;
  const parts = [...agg.entries()].map(([k, n]) => `${n} ${loc(RESOURCES[k].name, lang).toLowerCase()}`);
  return t(lang, 'tile.items', { items: parts.join(', ') });
}

export function buildSnapshot(state: GameState | null, screen: Screen, env: SnapshotEnv, unlocked: BuildableType[] | null = null): UISnapshot {
  const L = env.lang;
  const emptyRes = {} as Record<ResourceKind, number>;
  for (const k of RESOURCE_ORDER) emptyRes[k] = 0;

  const base: UISnapshot = {
    screen,
    lang: L,
    loading: env.loading,
    loadingProgress: env.loadingProgress,
    loadingLabel: env.loadingLabel,
    settings: env.settings,
    player: env.player,
    canContinue: env.canContinue,
    online: env.online,
    adBusy: env.adBusy,
    worldReady: !!state,
    day: 1,
    clock: '08:00',
    weather: 'clear',
    weatherLabel: t(L, 'hud.weather.clear'),
    speed: env.speed,
    paused: env.paused,
    raidActive: false,
    resources: emptyRes,
    colonists: [],
    selectedPawnId: env.selectedPawnId,
    selectedPawn: null,
    selectedTile: null,
    alerts: [],
    goals: [],
    log: [],
    tech: { selectedId: null, selectedName: '', points: 0, progress: 0, cost: 0, benchCount: 0 },
    researchDone: [],
    unlockedBuildings: unlocked ?? [],
    activeTool: env.activeTool,
    activeBuild: env.activeBuild,
    power: { produced: 0, used: 0, stored: 0, capacity: 0, ok: true, hasGrid: false },
    raid: { active: false, warning: false, secondsToNext: 0, raiders: 0, wave: 0 },
    beacon: { built: false, active: false, timeLeft: 0, canStart: false, reason: '' },
    event: null,
    adOffers: env.adOffers,
    iapOffers: env.iapOffers,
    leaderboard: { available: env.leaderboard.available, loading: env.leaderboard.loading, entries: env.leaderboard.entries.map((e) => ({ ...e })) },
    result: null,
    tutorialHint: null,
    tutorial: null,
    bestScore: env.bestScore,
  };
  if (!state) return base;

  const hour = hourOf(state);
  const hh = Math.floor(hour);
  const mm = Math.floor((hour - hh) * 60);
  base.day = Math.floor(state.time / state.dayLength) + 1;
  base.clock = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  base.weather = state.weather;
  base.weatherLabel = t(L, `hud.weather.${state.weather}`);
  base.raidActive = state.raid.active;
  base.resources = resourceCounts(state);

  const colonistsAlive = state.pawns.filter((p) => p.faction === 'colonist' && p.alive);
  base.colonists = colonistsAlive.map<UIColonistCard>((p, i) => ({
    id: p.id,
    name: p.name,
    initial: (p.name.trim().charAt(0) || '?').toUpperCase(),
    hpPct: Math.round((p.hp / Math.max(1, p.maxHp)) * 100),
    mood: Math.round(p.mood),
    state: p.state,
    statusLabel: t(L, jobStatusKey(p)),
    accent: accentFor(i),
    downed: p.state === 'downed',
    selected: env.selectedPawnId === p.id,
  }));

  const selPawn = env.selectedPawnId !== null ? state.pawns.find((p) => p.id === env.selectedPawnId && p.alive) : null;
  if (selPawn) {
    base.selectedPawn = {
      id: selPawn.id,
      name: selPawn.name,
      roleLabel: t(L, roleKey(selPawn)),
      statusLabel: t(L, jobStatusKey(selPawn)),
      hp: selPawn.hp,
      maxHp: selPawn.maxHp,
      hunger: selPawn.hunger,
      energy: selPawn.energy,
      mood: selPawn.mood,
      skills: SKILL_ORDER.map((sk) => ({ name: loc(SKILLS[sk], L), level: selPawn.skills[sk] ?? 0, value: selPawn.skills[sk] ?? 0 })),
      traits: selPawn.traits.map((tr) => loc(TRAITS[tr].name, L)),
      weaponLabel: loc(WEAPONS[selPawn.weapon]?.name ?? { ru: 'Кулаки', en: 'Fists' }, L),
      downed: selPawn.state === 'downed',
      downedSeconds: selPawn.state === 'downed' ? Math.max(0, Math.round(selPawn.downedTimer)) : 0,
    };
  }

  if (env.selectedTile) {
    const info = tileInfo(state, env.selectedTile.x, env.selectedTile.y, L);
    const itemsLine = tileItemsLine(state, env.selectedTile.x, env.selectedTile.y, L);
    if (itemsLine && !base.selectedPawn) info.lines.push(itemsLine);
    if (info.action && info.action.kind === 'activateBeacon') {
      const power = computePower(state);
      const st = structureAt(state, env.selectedTile.x, env.selectedTile.y);
      const can = !!st && power.ok && !state.beacon.active;
      info.action.enabled = can;
      info.action.hint = can ? t(L, 'panel.beaconCountdown') : t(L, 'panel.beaconNeedsPower');
      if (state.beacon.active) info.action = null;
    }
    base.selectedTile = info;
  }

  base.alerts = state.alerts.map((a) => ({ id: a.id, text: t(L, a.key, a.params), severity: a.severity }));
  const goalTotal = state.goals.length;
  base.goals = state.goals.map<GoalItem>((g: GoalState, i) => ({
    id: g.id,
    text: t(L, g.key),
    how: g.hint ? t(L, g.hint) : '',
    step: i + 1,
    total: goalTotal,
    action: g.action ?? null,
    current: g.current,
    target: g.target,
    done: g.done,
  }));
  base.log = state.log.slice(-80).map<LogEntry>((e) => ({ ...e }));
  base.researchDone = [...state.research.unlocked];

  const sel = state.research.selected ? state.research.selected : null;
  const techDef = sel ? TECHS.find((x) => x.id === sel) : null;
  base.tech = {
    selectedId: sel,
    selectedName: techDef ? loc(techDef.name, L) : '',
    points: state.research.points,
    progress: state.research.points,
    cost: techDef?.cost ?? 0,
    benchCount: countDone(state, 'research'),
  } as TechView;

  base.unlockedBuildings = unlocked ?? unlockedBuildingTypes(state);
  const power = computePower(state);
  base.power = { produced: power.produced, used: power.used, stored: power.stored, capacity: power.capacity, ok: power.ok, hasGrid: power.hasGrid };
  const raidersAlive = state.pawns.filter((p) => p.faction === 'raider' && p.alive).length;
  base.raid = {
    active: state.raid.active,
    warning: state.raid.warned && !state.raid.active && state.raid.nextAt > state.time,
    secondsToNext: Math.max(0, state.raid.nextAt - state.time),
    raiders: raidersAlive,
    wave: state.raid.wave,
  };
  const beaconBuilt = countDone(state, 'beacon') > 0;
  base.beacon = {
    built: beaconBuilt,
    active: state.beacon.active,
    timeLeft: state.beacon.active ? state.beacon.timeLeft : 0,
    canStart: beaconBuilt && !state.beacon.active && power.ok,
    reason: !beaconBuilt ? 'notBuilt' : state.beacon.active ? 'active' : !power.ok ? 'noPower' : 'ready',
  };
  if (state.event) {
    base.event = {
      title: state.event.title,
      text: state.event.text,
      choices: state.event.choices.map((c) => ({ label: c.label, description: c.description, disabled: c.disabled })),
    };
  }

  if (env.result && (screen === 'victory' || screen === 'defeat')) {
    const days = Math.floor(state.time / state.dayLength);
    const alive = colonistsAlive.length;
    const r: ResultView = {
      victory: env.result.victory,
      title: t(L, env.result.victory ? 'result.victoryTitle' : 'result.defeatTitle'),
      subtitle: t(L, env.result.victory ? 'result.victorySub' : 'result.defeatSub'),
      stats: [
        { label: t(L, 'result.days'), value: String(days) },
        { label: t(L, 'result.colonists'), value: String(alive) },
        { label: t(L, 'result.kills'), value: String(state.stats.kills ?? 0) },
        { label: t(L, 'result.raids'), value: String(state.stats.raidsSurvived ?? 0) },
        { label: t(L, 'result.built'), value: String(state.stats.built ?? 0) },
        { label: t(L, 'hud.population', { n: `${alive}/${state.pawns.filter((p) => p.faction === 'colonist').length}` }), value: formatTime(state.time) },
      ],
      score: env.result.score,
      best: env.result.best,
    };
    base.result = r;
  }

  if (screen === 'playing' && !env.result) {
    const idx = state.goals.findIndex((g) => !g.done);
    if (idx >= 0) {
      const g = state.goals[idx];
      const title = t(L, g.key);
      base.tutorialHint = title;
      base.tutorial = {
        title,
        how: g.hint ? t(L, g.hint) : '',
        step: idx + 1,
        total: state.goals.length,
        action: g.action ?? null,
      };
    }
  }
  return base;
}

export function leaderboardView(lb: LeaderboardSnapshot): LeaderboardView {
  return { available: lb.available, loading: lb.loading, entries: lb.entries.map((e) => ({ ...e })) };
}

