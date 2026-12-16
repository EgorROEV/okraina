import { MAP_H, MAP_W, SAVE_VERSION, TUTORIAL_GOALS } from './data';
import type { GameState } from './types';

export interface SaveEnvelope {
  version: number;
  savedAt: number;
  state: GameState;
}

/** Strip transient runtime fields so the saved colony is clean and deterministic on load. */
export function sanitizeForSave(state: GameState): GameState {
  const copy: GameState = JSON.parse(JSON.stringify(state));
  copy.effects = [];
  copy.alerts = [];
  copy.event = null;
  for (const t of copy.tiles) {
    t.reservedBy = null;
  }
  for (const it of copy.items) {
    it.reservedBy = null;
  }
  for (const id of Object.keys(copy.structures)) {
    const s = copy.structures[id];
    s.workerId = null;
  }
  for (const p of copy.pawns) {
    p.path = [];
    p.pathIdx = 0;
    p.job = null;
    p.patientOf = null;
    p.combatTargetId = null;
    p.combatTargetKind = null;
    p.hitFlash = 0;
  }
  return copy;
}

export function serializeState(state: GameState): string {
  const env: SaveEnvelope = { version: SAVE_VERSION, savedAt: Date.now(), state: sanitizeForSave(state) };
  return JSON.stringify(env);
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function validateState(raw: unknown): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<GameState>;
  if (s.version !== SAVE_VERSION) return null;
  if (!Array.isArray(s.tiles) || s.tiles.length !== MAP_W * MAP_H) return null;
  if (!s.structures || typeof s.structures !== 'object') return null;
  if (!Array.isArray(s.items) || !Array.isArray(s.pawns)) return null;
  if (!isNum(s.time) || !isNum(s.nextId)) return null;
  if (!s.research || !Array.isArray(s.research.unlocked)) return null;
  if (!s.beacon || !s.raid || !s.stats) return null;
  if (s.status !== 'playing' && s.status !== 'victory' && s.status !== 'defeat') return null;

  const state = s as GameState;
  state.effects = [];
  state.alerts = [];
  state.event = null;
  state.log = Array.isArray(state.log) ? state.log.slice(-60) : [];
  const oldGoals = Array.isArray(state.goals) ? state.goals : [];
  state.goals = TUTORIAL_GOALS.map((g) => {
    const prev = oldGoals.find((x) => x && x.id === g.id);
    return prev ? { ...g, current: prev.current ?? 0, done: !!prev.done } : { ...g, current: 0, done: false };
  });
  if (!state.center) state.center = { x: MAP_W / 2, y: MAP_H / 2 };
  if (!Array.isArray(state.research.unlocked)) state.research.unlocked = [];
  if (!isNum(state.research.points)) state.research.points = 0;
  if (state.research.selected === undefined) state.research.selected = null;
  if (!isNum(state.dayLength) || state.dayLength <= 0) state.dayLength = 200;
  for (const t of state.tiles) {
    if (t.reservedBy === undefined) t.reservedBy = null;
  }
  for (const it of state.items) {
    if (it.reservedBy === undefined) it.reservedBy = null;
  }
  for (const id of Object.keys(state.structures)) {
    const st = state.structures[id];
    if (st.workerId === undefined) st.workerId = null;
    if (!st.delivered) st.delivered = {};
  }
  for (const p of state.pawns) {
    p.path = [];
    p.pathIdx = 0;
    p.job = null;
    p.patientOf = null;
    p.combatTargetId = null;
    p.combatTargetKind = null;
    p.hitFlash = 0;
    if (!p.appearance) p.appearance = { skin: 0, hair: 1, shirt: 2, pants: 3, hairStyle: 0 };
    if (!isNum(p.speed) || p.speed <= 0) p.speed = 2.4;
  }
  return state;
}

export function deserializeState(text: string | null | undefined): GameState | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Partial<SaveEnvelope> | Partial<GameState>;
    if (parsed && typeof parsed === 'object' && 'state' in parsed) {
      const env = parsed as Partial<SaveEnvelope>;
      if (env.version !== SAVE_VERSION) return null;
      return validateState(env.state);
    }
    return validateState(parsed);
  } catch {
    return null;
  }
}

export function computeScore(state: GameState): number {
  const days = Math.floor(state.time / state.dayLength);
  const alive = state.pawns.filter((p) => p.alive).length;
  const raids = state.stats.raidsSurvived ?? 0;
  const kills = state.stats.kills ?? 0;
  const built = state.stats.built ?? 0;
  const bonus = state.status === 'victory' ? 500 : 0;
  return Math.round(days * 100 + alive * 120 + kills * 15 + Math.min(raids, 60) * 40 + Math.min(built, 80) * 5 + bonus);
}
