export type Lang = 'ru' | 'en';

export interface LocalizedText {
  ru: string;
  en: string;
}

export type ResourceKind =
  | 'wood'
  | 'steel'
  | 'stone'
  | 'food'
  | 'meal'
  | 'medicine'
  | 'herbs'
  | 'components';

export type Terrain = 'grass' | 'soil' | 'dirt' | 'sand' | 'gravel' | 'rock' | 'ore' | 'water';

export type BuildableType =
  | 'wall_wood'
  | 'wall_stone'
  | 'door_wood'
  | 'sandbag'
  | 'bed'
  | 'medical_bed'
  | 'campfire'
  | 'stove'
  | 'research'
  | 'workbench'
  | 'table'
  | 'chair'
  | 'lamp'
  | 'generator'
  | 'battery'
  | 'turret'
  | 'farm'
  | 'stockpile'
  | 'beacon';

export type NaturalType = 'tree' | 'bush' | 'herb';
export type ObjectType = BuildableType | NaturalType;

export type Designation = 'mine' | 'chop' | 'harvest';

export type Skill =
  | 'mining'
  | 'construction'
  | 'cooking'
  | 'farming'
  | 'shooting'
  | 'melee'
  | 'medicine'
  | 'research'
  | 'crafting';

export type Trait =
  | 'hardworker'
  | 'optimist'
  | 'pessimist'
  | 'glutton'
  | 'nightowl'
  | 'brave'
  | 'coward'
  | 'green_thumb'
  | 'fast_learner';

export type WeaponType = 'revolver' | 'rifle' | 'club';
export type Weather = 'clear' | 'cloudy' | 'rain' | 'fog';
export type Faction = 'colonist' | 'raider';
export type PawnState =
  | 'idle'
  | 'moving'
  | 'working'
  | 'sleeping'
  | 'eating'
  | 'fighting'
  | 'downed';

export type JobType =
  | 'mine'
  | 'chop'
  | 'harvest'
  | 'farm'
  | 'build'
  | 'haul'
  | 'cook'
  | 'research'
  | 'craft'
  | 'sleep'
  | 'eat'
  | 'doctor'
  | 'wander';

export type ToolType = 'select' | 'mine' | 'chop' | 'harvest' | 'stockpile' | 'cancel' | 'build';

export interface Tile {
  terrain: Terrain;
  variant: number;
  designation: Designation | null;
  reservedBy: number | null;
}

export interface Structure {
  id: number;
  type: ObjectType;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  done: boolean;
  /** Construction progress 0..1 for blueprints; crop growth 0..1 for farms. */
  progress: number;
  workerId: number | null;
  variant: number;
  planted?: boolean;
  active?: boolean;
  delivered?: Partial<Record<ResourceKind, number>>;
}

export interface ItemStack {
  id: number;
  kind: ResourceKind;
  count: number;
  x: number;
  y: number;
  reservedBy: number | null;
}

export interface PawnAppearance {
  skin: number;
  hair: number;
  shirt: number;
  pants: number;
  hairStyle: number;
}

export interface Pawn {
  id: number;
  name: string;
  faction: Faction;
  /** Position in tile units; tile (tx,ty) spans [tx,tx+1) x [ty,ty+1). */
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  hunger: number;
  energy: number;
  mood: number;
  skills: Record<Skill, number>;
  traits: Trait[];
  state: PawnState;
  job: Job | null;
  path: { x: number; y: number }[];
  pathIdx: number;
  carry: { kind: ResourceKind; count: number } | null;
  facing: number;
  weapon: WeaponType;
  cooldown: number;
  /** Seconds left before a downed pawn dies unless treated. */
  downedTimer: number;
  patientOf: number | null;
  combatTargetId: number | null;
  combatTargetKind: 'pawn' | 'structure' | null;
  appearance: PawnAppearance;
  speed: number;
  alive: boolean;
  hitFlash: number;
}

export interface Job {
  type: JobType;
  tx?: number;
  ty?: number;
  structureId?: number;
  itemId?: number;
  destX?: number;
  destY?: number;
  techId?: string;
  recipe?: 'components' | 'medicine';
  patientId?: number;
  workLeft?: number;
  stage: 'go' | 'work';
}

export type EffectKind = 'shot' | 'hit' | 'spark' | 'heal' | 'build' | 'text' | 'death' | 'muzzle';

export interface Effect {
  kind: EffectKind;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  ttl: number;
  maxTtl: number;
  color?: string;
  text?: string;
}

export interface LogEntry {
  id: number;
  time: number;
  key: string;
  params?: Record<string, string | number>;
  kind: 'info' | 'good' | 'warn' | 'bad';
}

export interface Alert {
  id: string;
  key: string;
  params?: Record<string, string | number>;
  severity: 'info' | 'warn' | 'danger';
}

export interface ResearchState {
  selected: string | null;
  points: number;
  unlocked: string[];
}

export interface RaidState {
  active: boolean;
  wave: number;
  nextAt: number;
  warningAt: number;
  warned: boolean;
  spawned: boolean;
  nextRaidIndex: number;
}

export interface BeaconState {
  active: boolean;
  timeLeft: number;
  total: number;
  finalWave: boolean;
  evacuated: boolean;
}

export interface GameEvent {
  id: number;
  kind: 'supplies' | 'wanderer' | 'trader';
  title: string;
  text: string;
  choices: { label: string; description: string; disabled?: boolean }[];
}

export interface Goal {
  id: string;
  key: string;
  hint?: string;
  action?: 'build' | 'research';
  current: number;
  target: number;
  done: boolean;
}

export interface Stats {
  woodGathered: number;
  steelGathered: number;
  stoneGathered: number;
  mealsCooked: number;
  built: number;
  raidsSurvived: number;
  kills: number;
  colonistsLost: number;
  daysSurvived: number;
}

export interface GameState {
  version: number;
  seed: number;
  width: number;
  height: number;
  tiles: Tile[];
  structures: Record<string, Structure>;
  items: ItemStack[];
  pawns: Pawn[];
  nextId: number;
  time: number;
  dayLength: number;
  weather: Weather;
  weatherUntil: number;
  research: ResearchState;
  raid: RaidState;
  beacon: BeaconState;
  log: LogEntry[];
  alerts: Alert[];
  event: GameEvent | null;
  goals: Goal[];
  stats: Stats;
  status: 'playing' | 'victory' | 'defeat';
  defeatKey: string;
  center: { x: number; y: number };
  effects: Effect[];
  /** Real-time seconds since the last tutorial hint was dismissed. */
  eventCounter: number;
  lastDay: number;
  lastEventDay: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface Settings {
  lang: Lang;
  sound: boolean;
  music: boolean;
}

export type AdPlacement = 'supply' | 'heal' | 'research';

export interface PlayerInfo {
  name: string;
  mode: 'guest' | 'yandex';
  canAuth: boolean;
  cloud: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  isMe: boolean;
}

export interface LeaderboardSnapshot {
  available: boolean;
  entries: LeaderboardEntry[];
  loading: boolean;
}
