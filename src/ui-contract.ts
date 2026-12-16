import type {
  AdPlacement,
  BuildableType,
  Lang,
  LogEntry,
  PawnState,
  PlayerInfo,
  ResourceKind,
  Settings,
  ToolType,
  Weather,
} from './game/types';

export interface ColonistCard {
  id: number;
  name: string;
  initial: string;
  hpPct: number;
  mood: number;
  state: PawnState;
  statusLabel: string;
  accent: string;
  downed: boolean;
  selected: boolean;
}

export interface SelectedPawnInfo {
  id: number;
  name: string;
  roleLabel: string;
  statusLabel: string;
  hp: number;
  maxHp: number;
  hunger: number;
  energy: number;
  mood: number;
  skills: { name: string; level: number; value: number }[];
  traits: string[];
  weaponLabel: string;
  downed: boolean;
  downedSeconds: number;
}

export interface TileActionInfo {
  kind: 'activateBeacon' | 'clearDesignation';
  label: string;
  enabled: boolean;
  hint?: string;
}

export interface TileInfo {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  icon: string;
  lines: string[];
  hp?: { cur: number; max: number };
  progress?: number;
  action?: TileActionInfo | null;
}

export interface AlertItem {
  id: string;
  text: string;
  severity: 'info' | 'warn' | 'danger';
}

export interface GoalItem {
  id: string;
  text: string;
  how: string;
  step: number;
  total: number;
  action: 'build' | 'research' | null;
  current: number;
  target: number;
  done: boolean;
}

export interface AdOffer {
  placement: AdPlacement;
  title: string;
  description: string;
  reward: string;
  icon: string;
  available: boolean;
  badge: string;
  reason?: string;
}

export interface IAPOffer {
  id: string;
  title: string;
  description: string;
  price: string;
  icon: string;
}

export interface RaidView {
  active: boolean;
  warning: boolean;
  secondsToNext: number;
  raiders: number;
  wave: number;
}

export interface BeaconView {
  built: boolean;
  active: boolean;
  timeLeft: number;
  canStart: boolean;
  reason: string;
}

export interface ResultView {
  victory: boolean;
  title: string;
  subtitle: string;
  stats: { label: string; value: string }[];
  score: number;
  best: boolean;
}

export interface LeaderboardView {
  available: boolean;
  loading: boolean;
  entries: { rank: number; name: string; score: number; isMe: boolean }[];
}

export interface PowerView {
  produced: number;
  used: number;
  stored: number;
  capacity: number;
  ok: boolean;
  hasGrid: boolean;
}

export interface TechView {
  selectedId: string | null;
  selectedName: string;
  points: number;
  progress: number;
  cost: number;
  benchCount: number;
}

export interface EventView {
  title: string;
  text: string;
  choices: { label: string; description: string; disabled?: boolean }[];
}

export interface UISnapshot {
  screen: 'menu' | 'playing' | 'victory' | 'defeat';
  lang: Lang;
  loading: boolean;
  loadingProgress: number;
  loadingLabel: string;
  settings: Settings;
  player: PlayerInfo;
  canContinue: boolean;
  online: boolean;
  adBusy: boolean;
  worldReady: boolean;
  day: number;
  clock: string;
  weather: Weather;
  weatherLabel: string;
  speed: number;
  paused: boolean;
  raidActive: boolean;
  resources: Record<ResourceKind, number>;
  colonists: ColonistCard[];
  selectedPawnId: number | null;
  selectedPawn: SelectedPawnInfo | null;
  selectedTile: TileInfo | null;
  alerts: AlertItem[];
  goals: GoalItem[];
  log: LogEntry[];
  tech: TechView;
  researchDone: string[];
  unlockedBuildings: BuildableType[];
  activeTool: ToolType;
  activeBuild: BuildableType | null;
  power: PowerView;
  raid: RaidView;
  beacon: BeaconView;
  event: EventView | null;
  adOffers: AdOffer[];
  iapOffers: IAPOffer[];
  leaderboard: LeaderboardView;
  result: ResultView | null;
  tutorialHint: string | null;
  tutorial: TutorialTip | null;
  bestScore: number;
}

export interface TutorialTip {
  title: string;
  how: string;
  step: number;
  total: number;
  action: 'build' | 'research' | null;
}

export interface UIActions {
  newGame(): void;
  continueGame(): void;
  restart(): void;
  toMenu(): void;
  saveNow(): void;
  pause(): void;
  resume(): void;
  setSpeed(speed: 1 | 2 | 3): void;
  setLang(lang: Lang): void;
  setSound(on: boolean): void;
  setMusic(on: boolean): void;
  setTool(tool: ToolType, build?: BuildableType | null): void;
  selectPawn(id: number | null): void;
  focusPawn(id: number): void;
  selectResearch(id: string): void;
  chooseEvent(index: number): void;
  activateBeacon(): void;
  watchAd(placement: AdPlacement): void;
  buyIap(id: string): void;
  requestAuth(): void;
  refreshLeaderboard(): void;
  continueAfterVictory(): void;
  zoom?(direction: 1 | -1): void;
  centerCamera?(): void;
  clearTile?(x: number, y: number): void;
  tutorialGo?(action: 'build' | 'research'): void;
}

export interface GameUI {
  update(snapshot: UISnapshot): void;
  setLoading(progress: number, label?: string): void;
  hideLoading(): void;
  toast(text: string, kind?: 'info' | 'good' | 'warn' | 'bad'): void;
  isModalOpen(): boolean;
  destroy(): void;
}

export type { LogEntry };
