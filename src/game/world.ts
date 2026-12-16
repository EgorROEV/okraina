import {
  BUILDINGS,
  COLONIST_NAMES,
  DAY_LENGTH,
  MAP_H,
  MAP_W,
  PAWN_COLORS,
  RAIDER_NAMES,
  SAVE_VERSION,
  SKILL_ORDER,
  START_TIME,
  TUTORIAL_GOALS,
} from './data';
import type {
  Faction,
  GameState,
  Job,
  Pawn,
  RaidState,
  ResourceKind,
  Skill,
  Structure,
  Terrain,
  Tile,
  Trait,
  WeaponType,
} from './types';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}

function fbm(x: number, y: number, seed: number): number {
  return valueNoise(x, y, seed) * 0.62 + valueNoise(x * 2.1, y * 2.1, seed + 17) * 0.26 + valueNoise(x * 4.3, y * 4.3, seed + 41) * 0.12;
}

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
}

export function tileAt(state: GameState, x: number, y: number): Tile | undefined {
  if (!inBounds(x, y)) return undefined;
  return state.tiles[y * state.width + x];
}

export function structureAt(state: GameState, x: number, y: number): Structure | undefined {
  return state.structures[tileKey(x, y)];
}

export function terrainBlocks(t: Terrain): boolean {
  return t === 'rock' || t === 'ore' || t === 'water';
}

/** Movement blocking for colonists. Blueprints and open zones never block. */
export function isBlocked(state: GameState, x: number, y: number): boolean {
  if (!inBounds(x, y)) return true;
  const t = state.tiles[y * state.width + x];
  if (terrainBlocks(t.terrain)) return true;
  const s = state.structures[tileKey(x, y)];
  if (s && s.done && BUILDINGS[s.type].blocks) return true;
  return false;
}

/** Raider movement: walls are passable at extra cost so they can breach them. */
export function isBlockedForRaider(state: GameState, x: number, y: number): boolean {
  if (!inBounds(x, y)) return true;
  const t = state.tiles[y * state.width + x];
  if (terrainBlocks(t.terrain)) return true;
  return false;
}

export function findPath(
  state: GameState,
  sx: number,
  sy: number,
  gx: number,
  gy: number,
  breach = false,
): { x: number; y: number }[] | null {
  sx = Math.max(0, Math.min(state.width - 1, Math.floor(sx)));
  sy = Math.max(0, Math.min(state.height - 1, Math.floor(sy)));
  gx = Math.max(0, Math.min(state.width - 1, Math.floor(gx)));
  gy = Math.max(0, Math.min(state.height - 1, Math.floor(gy)));
  if (sx === gx && sy === gy) return [];
  const W = state.width;
  const H = state.height;
  const N = W * H;
  const start = sy * W + sx;
  const goal = gy * W + gx;
  const gScore = new Float32Array(N).fill(Infinity);
  const fScore = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const open: number[] = [start];
  gScore[start] = 0;
  fScore[start] = Math.abs(gx - sx) + Math.abs(gy - sy);
  const structs = state.structures;

  const costAt = (nx: number, ny: number): number => {
    if (!breach) return isBlocked(state, nx, ny) ? -1 : 1;
    if (isBlockedForRaider(state, nx, ny)) return -1;
    const s = structs[tileKey(nx, ny)];
    if (s && s.done && BUILDINGS[s.type].blocks && s.type !== 'door_wood') {
      return s.type === 'tree' || s.type === 'bush' || s.type === 'herb' ? 30 : 26;
    }
    return 1;
  };

  while (open.length) {
    let bi = 0;
    let best = Infinity;
    for (let i = 0; i < open.length; i++) {
      const f = fScore[open[i]];
      if (f < best) {
        best = f;
        bi = i;
      }
    }
    const cur = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % W;
    const cy = (cur / W) | 0;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (closed[ni]) continue;
      const c = costAt(nx, ny);
      if (c < 0) continue;
      const tentative = gScore[cur] + c;
      if (tentative < gScore[ni]) {
        gScore[ni] = tentative;
        fScore[ni] = tentative + Math.abs(gx - nx) + Math.abs(gy - ny);
        came[ni] = cur;
        open.push(ni);
      }
    }
  }
  if (came[goal] === -1 && start !== goal) return null;
  const path: { x: number; y: number }[] = [];
  let cur = goal;
  let guard = 0;
  while (cur !== start && cur !== -1 && guard++ < N) {
    path.push({ x: (cur % W) + 0.5, y: ((cur / W) | 0) + 0.5 });
    cur = came[cur];
  }
  if (cur === -1) return null;
  path.reverse();
  return path;
}

/** Find a walkable tile to stand on near (tx,ty). */
export function findStandSpot(
  state: GameState,
  tx: number,
  ty: number,
  fromX: number,
  fromY: number,
  allowOnTile: boolean,
): { x: number; y: number } | null {
  const candidates: { x: number; y: number; d: number }[] = [];
  if (allowOnTile && !isBlocked(state, tx, ty)) candidates.push({ x: tx, y: ty, d: 0 });
  const offs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  for (const [dx, dy] of offs) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (isBlocked(state, nx, ny)) continue;
    const d = Math.abs(nx + 0.5 - fromX) + Math.abs(ny + 0.5 - fromY);
    candidates.push({ x: nx, y: ny, d });
  }
  candidates.sort((a, b) => a.d - b.d);
  return candidates.length ? { x: candidates[0].x, y: candidates[0].y } : null;
}

export function emptyJob(type: Job['type'], stage: Job['stage'] = 'go'): Job {
  return { type, stage };
}

export function randomTrait(rng: () => number): Trait {
  const traits: Trait[] = ['hardworker', 'optimist', 'pessimist', 'glutton', 'nightowl', 'brave', 'coward', 'green_thumb', 'fast_learner'];
  return traits[Math.floor(rng() * traits.length)];
}

export function makeAppearance(rng: () => number) {
  return {
    skin: Math.floor(rng() * PAWN_COLORS.skins.length),
    hair: Math.floor(rng() * PAWN_COLORS.hairs.length),
    shirt: Math.floor(rng() * PAWN_COLORS.shirts.length),
    pants: Math.floor(rng() * PAWN_COLORS.pants.length),
    hairStyle: Math.floor(rng() * 4),
  };
}

export function defaultSkills(base = 2.5, rng?: () => number): Record<Skill, number> {
  const out = {} as Record<Skill, number>;
  for (const s of SKILL_ORDER) out[s] = Math.max(0.5, Math.min(9, base + (rng ? (rng() - 0.5) * 3 : 0)));
  return out;
}

export function createPawn(
  state: GameState | null,
  id: number,
  name: string,
  faction: Faction,
  x: number,
  y: number,
  rng: () => number,
  skills?: Partial<Record<Skill, number>>,
  traits?: Trait[],
  weapon?: WeaponType,
): Pawn {
  const base = defaultSkills(faction === 'raider' ? 2 : 2.4, rng);
  if (skills) Object.assign(base, skills);
  const appearance = makeAppearance(rng);
  if (faction === 'raider') {
    appearance.shirt = Math.floor(rng() * 3);
    appearance.pants = Math.floor(rng() * 2);
  }
  const t = traits ?? (faction === 'colonist' ? [randomTrait(rng)] : []);
  return {
    id,
    name,
    faction,
    x,
    y,
    hp: faction === 'raider' ? 55 : 100,
    maxHp: faction === 'raider' ? 55 : 100,
    hunger: 82 + rng() * 12,
    energy: 86 + rng() * 10,
    mood: 68,
    skills: base,
    traits: t,
    state: 'idle',
    job: null,
    path: [],
    pathIdx: 0,
    carry: null,
    facing: 0,
    weapon: weapon ?? (faction === 'raider' ? (rng() < 0.45 ? 'club' : rng() < 0.5 ? 'revolver' : 'club') : rng() < 0.4 ? 'rifle' : 'revolver'),
    cooldown: rng() * 0.6,
    downedTimer: 0,
    patientOf: null,
    combatTargetId: null,
    combatTargetKind: null,
    appearance,
    speed: faction === 'raider' ? 2.15 + rng() * 0.35 : 2.3 + rng() * 0.35,
    alive: true,
    hitFlash: 0,
  };
}

export function startingColonists(): { name: string; skills: Partial<Record<Skill, number>>; traits: Trait[]; weapon: WeaponType }[] {
  return [
    {
      name: 'Илья Ветров',
      skills: { construction: 6.2, mining: 5.4, shooting: 4.2, crafting: 4.6, melee: 4.8 },
      traits: ['hardworker'],
      weapon: 'revolver',
    },
    {
      name: 'Мира Соколова',
      skills: { cooking: 6.1, farming: 6.3, medicine: 5.4, research: 3.8, shooting: 3.6 },
      traits: ['green_thumb'],
      weapon: 'revolver',
    },
    {
      name: 'Тимур Волков',
      skills: { research: 6.4, shooting: 6.3, crafting: 5.2, construction: 3.9, medicine: 3.4 },
      traits: ['brave'],
      weapon: 'rifle',
    },
  ];
}

export interface NewWorldResult {
  state: GameState;
  rng: () => number;
}

export function generateWorld(seedInput?: number): NewWorldResult {
  const seed = (seedInput ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;
  const rng = mulberry32(seed);
  const tiles: Tile[] = new Array(MAP_W * MAP_H);
  const cx = 28;
  const cy = 27;

  const lake = { x: 10 + Math.floor(rng() * 4), y: 42 + Math.floor(rng() * 4), r: 4.2 + rng() * 1.4 };
  const pond = { x: 45 + Math.floor(rng() * 3), y: 12 + Math.floor(rng() * 4), r: 2.6 + rng() * 0.8 };

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      const e = fbm(x * 0.085 + 3.1, y * 0.085 + 7.7, seed);
      const m = fbm(x * 0.11 + 11.3, y * 0.11 + 2.2, seed + 101);
      let terrain: Terrain = 'grass';
      if (m > 0.56) terrain = 'soil';
      if (m < 0.36) terrain = 'dirt';
      const dl = Math.hypot(x - lake.x, y - lake.y);
      const dp = Math.hypot(x - pond.x, y - pond.y);
      if (dl < lake.r || dp < pond.r) terrain = 'water';
      else if (dl < lake.r + 1.3 || dp < pond.r + 1.1) terrain = 'sand';
      else if (e > 0.6 && d > 5.5) {
        terrain = 'rock';
        if (e > 0.665 && fbm(x * 0.2, y * 0.2, seed + 303) > 0.53) terrain = 'ore';
      }
      // Guaranteed rock ridge to the north-east and a stone/ore outcrop to the south-west.
      if (d > 8 && d < 16) {
        const ang = Math.atan2(dy, dx);
        const ridge = Math.sin(ang * 3 + 0.9 + (seed % 7) * 0.3);
        if (ridge > 0.86 && e > 0.44) {
          terrain = 'rock';
          const vein = hash2(x, y, seed + 77);
          if (vein > 0.72) terrain = 'ore';
        }
      }
      // Guaranteed starter outcrop about 8-10 tiles from camp.
      if (d > 7 && d < 11 && Math.sin(Math.atan2(dy, dx) * 5 + 1.3) > 0.9 && Math.abs(dx) + Math.abs(dy) < 14) {
        terrain = hash2(x, y, seed + 9) > 0.35 ? 'ore' : 'rock';
      }
      // Safe clearing around the camp.
      if (d < 5.5) {
        if (terrain === 'rock' || terrain === 'ore' || terrain === 'water') terrain = 'grass';
        if (d < 3.4 && terrain === 'grass' && hash2(x, y, seed + 5) > 0.45) terrain = 'dirt';
      }
      if (x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1) {
        if (terrain !== 'water') terrain = e > 0.55 ? 'rock' : terrain;
      }
      tiles[y * MAP_W + x] = {
        terrain,
        variant: Math.floor(hash2(x, y, seed + 13) * 1000),
        designation: null,
        reservedBy: null,
      };
    }
  }

  const state: GameState = {
    version: SAVE_VERSION,
    seed,
    width: MAP_W,
    height: MAP_H,
    tiles,
    structures: {},
    items: [],
    pawns: [],
    nextId: 1,
    time: START_TIME,
    dayLength: DAY_LENGTH,
    weather: 'clear',
    weatherUntil: START_TIME + DAY_LENGTH * 0.55,
    research: { selected: 'agriculture', points: 0, unlocked: [] },
    raid: {
      active: false,
      wave: 0,
      nextAt: 3 * DAY_LENGTH + (9 / 24) * DAY_LENGTH,
      warningAt: 0,
      warned: false,
      spawned: false,
      nextRaidIndex: 0,
    } satisfies RaidState,
    beacon: { active: false, timeLeft: 0, total: 0, finalWave: false, evacuated: false },
    log: [],
    alerts: [],
    event: null,
    goals: TUTORIAL_GOALS.map((g) => ({ ...g, current: 0, done: false })),
    stats: {
      woodGathered: 0,
      steelGathered: 0,
      stoneGathered: 0,
      mealsCooked: 0,
      built: 0,
      raidsSurvived: 0,
      kills: 0,
      colonistsLost: 0,
      daysSurvived: 0,
    },
    status: 'playing',
    defeatKey: 'defeat.allDead',
    center: { x: cx + 0.5, y: cy + 0.5 },
    effects: [],
    eventCounter: 0,
    lastDay: 1,
    lastEventDay: 0,
  };

  const addStructure = (type: Structure['type'], x: number, y: number, done = true, progress = 0, variant = 0): Structure => {
    const def = BUILDINGS[type];
    const s: Structure = {
      id: state.nextId++,
      type,
      x,
      y,
      hp: def.hp,
      maxHp: def.hp,
      done,
      progress,
      workerId: null,
      variant,
    };
    if (type === 'farm') {
      s.progress = 0;
      s.planted = false;
    }
    state.structures[tileKey(x, y)] = s;
    return s;
  };

  // Starter stockpile 5x3 just north-west of the camp centre.
  for (let y = 25; y <= 27; y++) {
    for (let x = 26; x <= 30; x++) {
      addStructure('stockpile', x, y, true, 0, Math.floor(rng() * 4));
    }
  }
  const starter: [ResourceKind, number, number, number][] = [
    ['wood', 140, 26, 25],
    ['steel', 90, 27, 25],
    ['stone', 50, 28, 25],
    ['food', 28, 29, 25],
    ['meal', 16, 30, 25],
    ['medicine', 8, 26, 26],
    ['herbs', 8, 27, 26],
    ['components', 8, 28, 26],
    ['wood', 30, 29, 26],
  ];
  for (const [kind, count, x, y] of starter) {
    state.items.push({ id: state.nextId++, kind, count, x, y, reservedBy: null });
  }

  // Natural objects outside the clearing.
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      const t = state.tiles[y * MAP_W + x];
      if (t.terrain !== 'grass' && t.terrain !== 'soil') continue;
      const d = Math.hypot(x + 0.5 - state.center.x, y + 0.5 - state.center.y);
      if (d < 4.5) continue;
      if (state.structures[tileKey(x, y)]) continue;
      const forest = fbm(x * 0.15 + 21, y * 0.15 + 3, seed + 501);
      const h = hash2(x, y, seed + 601);
      if (forest > 0.54 && h < 0.24 + (forest - 0.54) * 0.9) {
        addStructure('tree', x, y, true, 1, Math.floor(rng() * 5));
      } else if (h > 0.972) {
        addStructure('bush', x, y, true, 1, Math.floor(rng() * 3));
      } else if (h > 0.955) {
        addStructure('herb', x, y, true, 1, Math.floor(rng() * 3));
      }
    }
  }
  // A few convenient trees, bushes and herbs near the clearing.
  const handPlaced: [Structure['type'], number, number][] = [
    ['tree', 22, 24], ['tree', 33, 23], ['tree', 22, 31], ['tree', 34, 31], ['tree', 24, 21],
    ['tree', 31, 20], ['tree', 19, 27], ['bush', 24, 29], ['bush', 32, 28], ['herb', 23, 26], ['herb', 32, 25], ['herb', 25, 31],
  ];
  for (const [type, x, y] of handPlaced) {
    const t = state.tiles[y * MAP_W + x];
    if (!t || t.terrain === 'water' || t.terrain === 'rock' || t.terrain === 'ore') continue;
    if (state.structures[tileKey(x, y)]) continue;
    addStructure(type, x, y, true, 1, Math.floor(rng() * 4));
  }

  const starters = startingColonists();
  const spots: [number, number][] = [
    [27.5, 28.6],
    [29.6, 28.5],
    [28.4, 29.7],
  ];
  starters.forEach((c, i) => {
    const p = createPawn(state, state.nextId++, c.name, 'colonist', spots[i][0], spots[i][1], rng, c.skills, c.traits, c.weapon);
    if (i === 2) p.appearance.shirt = 2;
    state.pawns.push(p);
  });

  return { state, rng };
}

export function giveRandomName(state: GameState, faction: Faction, rng: () => number): string {
  const pool = faction === 'colonist' ? COLONIST_NAMES : RAIDER_NAMES;
  const used = new Set(state.pawns.map((p) => p.name));
  const free = pool.filter((n) => !used.has(n));
  if (free.length) return free[Math.floor(rng() * free.length)];
  return (faction === 'colonist' ? 'Поселенец ' : 'Налётчик ') + Math.floor(rng() * 90 + 10);
}
