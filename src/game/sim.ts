import {
  BEACON_HOLD_SECONDS,
  BUILDINGS,
  MAX_PAWNS,
  START_UNLOCKED,
  TECHS,
  TECH_BY_ID,
  WEAPONS,
  nextRaidTime,
} from './data';
import { computePower } from './power';
import type {
  Alert,
  Effect,
  GameState,
  ItemStack,
  Job,
  LogEntry,
  Pawn,
  ResourceKind,
  Skill,
  BuildableType,
  Structure,
} from './types';
import {
  findPath,
  findStandSpot,
  giveRandomName,
  hash2,
  inBounds,
  isBlocked,
  mulberry32,
  createPawn,
  tileAt,
  tileKey,
} from './world';

let logSeq = 1;

export function addLog(state: GameState, key: string, kind: LogEntry['kind'] = 'info', params?: Record<string, string | number>): void {
  state.log.unshift({ id: logSeq++, time: state.time, key, params, kind });
  if (state.log.length > 60) state.log.length = 60;
}

export function hourOf(state: GameState): number {
  return ((state.time % state.dayLength) / state.dayLength) * 24;
}

export function dayOf(state: GameState): number {
  return Math.floor(state.time / state.dayLength) + 1;
}

export function isNight(state: GameState): boolean {
  const h = hourOf(state);
  return h >= 21 || h < 5.5;
}

export function pushEffect(state: GameState, e: Effect): void {
  if (state.effects.length > 220) state.effects.shift();
  state.effects.push(e);
}

export function addItem(state: GameState, kind: ResourceKind, count: number, x: number, y: number): void {
  if (count <= 0) return;
  for (const it of state.items) {
    if (it.kind === kind && it.x === x && it.y === y) {
      it.count += count;
      return;
    }
  }
  state.items.push({ id: state.nextId++, kind, count, x, y, reservedBy: null });
}

export function totalResource(state: GameState, kind: ResourceKind): number {
  let n = 0;
  for (const it of state.items) if (it.kind === kind) n += it.count;
  return n;
}

/** Remove up to count of a resource from the loose stacks nearest to (x,y). Returns amount removed. */
export function takeResource(state: GameState, kind: ResourceKind, count: number, x = state.center.x, y = state.center.y): number {
  const stacks = state.items
    .filter((i) => i.kind === kind && i.reservedBy === null)
    .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  let need = count;
  for (const s of stacks) {
    const take = Math.min(need, s.count);
    s.count -= take;
    need -= take;
    if (s.count <= 0) state.items.splice(state.items.indexOf(s), 1);
    if (need <= 0) break;
  }
  return count - need;
}

function nearestItem(state: GameState, kinds: ResourceKind[], x: number, y: number, excludeReserved = true): ItemStack | null {
  let best: ItemStack | null = null;
  let bestD = Infinity;
  for (const it of state.items) {
    if (excludeReserved && it.reservedBy !== null) continue;
    if (!kinds.includes(it.kind)) continue;
    const d = Math.hypot(it.x + 0.5 - x, it.y + 0.5 - y);
    if (d < bestD) {
      bestD = d;
      best = it;
    }
  }
  return best;
}

function structureList(state: GameState): Structure[] {
  return Object.values(state.structures);
}

export function countDone(state: GameState, type: Structure['type']): number {
  let n = 0;
  for (const s of structureList(state)) if (s.type === type && s.done) n++;
  return n;
}

export function countBlueprints(state: GameState, type: Structure['type']): number {
  let n = 0;
  for (const s of structureList(state)) if (s.type === type && !s.done) n++;
  return n;
}

export function hasTech(state: GameState, id: string): boolean {
  return state.research.unlocked.includes(id);
}

export function unlockedBuildingTypes(state: GameState): BuildableType[] {
  const unlocked = new Set<string>(START_UNLOCKED);
  for (const t of TECHS) {
    if (hasTech(state, t.id)) for (const u of t.unlocks) unlocked.add(u);
  }
  return [...unlocked] as BuildableType[];
}

export interface PlacementCheck {
  ok: boolean;
  reason?: 'occupied' | 'terrain' | 'locked' | 'stockpileOverlap';
}

export function canPlace(state: GameState, type: Structure['type'], x: number, y: number): PlacementCheck {
  if (!inBounds(x, y)) return { ok: false, reason: 'terrain' };
  const tile = state.tiles[y * state.width + x];
  if (tile.terrain === 'water' || tile.terrain === 'rock' || tile.terrain === 'ore') return { ok: false, reason: 'terrain' };
  if (state.structures[tileKey(x, y)]) return { ok: false, reason: 'occupied' };
  if (type === 'farm' && tile.terrain !== 'soil' && tile.terrain !== 'grass' && tile.terrain !== 'dirt') {
    return { ok: false, reason: 'terrain' };
  }
  return { ok: true };
}

/** Place a blueprint. Cost is hauled by colonists afterwards. */
export function placeBlueprint(state: GameState, type: Structure['type'], x: number, y: number, variantSeed = 0): Structure | null {
  const check = canPlace(state, type, x, y);
  if (!check.ok) return null;
  const def = BUILDINGS[type];
  const s: Structure = {
    id: state.nextId++,
    type,
    x,
    y,
    hp: def.hp,
    maxHp: def.hp,
    done: false,
    progress: 0,
    workerId: null,
    variant: Math.floor(hash2(x, y, state.seed + variantSeed) * 4),
    delivered: {},
  };
  if (type === 'farm') {
    s.progress = 0;
    s.planted = false;
  }
  state.structures[tileKey(x, y)] = s;
  return s;
}

export function removeStructure(state: GameState, s: Structure, refund: boolean): void {
  if (refund) {
    const def = BUILDINGS[s.type];
    for (const [k, v] of Object.entries(def.cost)) {
      const delivered = s.delivered?.[k as ResourceKind] ?? 0;
      const amount = s.done ? (v as number) : delivered;
      if (amount > 0) addItem(state, k as ResourceKind, amount, s.x, s.y);
    }
  }
  const key = tileKey(s.x, s.y);
  delete state.structures[key];
  for (const p of state.pawns) {
    if (p.job?.structureId === s.id) {
      p.job = null;
      p.path = [];
    }
  }
}

export function designate(state: GameState, x: number, y: number, d: 'mine' | 'chop' | 'harvest' | null): boolean {
  if (!inBounds(x, y)) return false;
  const tile = state.tiles[y * state.width + x];
  const s = state.structures[tileKey(x, y)];
  if (d === 'mine') {
    if (tile.terrain !== 'rock' && tile.terrain !== 'ore') return false;
  } else if (d === 'chop') {
    if (!s || s.type !== 'tree' || !s.done) return false;
  } else if (d === 'harvest') {
    if (!s || !s.done || (s.type !== 'bush' && s.type !== 'herb')) return false;
  }
  if (d !== null && tile.designation === d) return false;
  tile.designation = d;
  return true;
}

export function skillForJob(job: Job): Skill {
  switch (job.type) {
    case 'mine':
    case 'chop':
      return 'mining';
    case 'harvest':
    case 'farm':
      return 'farming';
    case 'build':
      return 'construction';
    case 'cook':
      return 'cooking';
    case 'research':
      return 'research';
    case 'craft':
      return 'crafting';
    case 'doctor':
      return 'medicine';
    default:
      return 'construction';
  }
}

function workRate(pawn: Pawn, skill: Skill, state: GameState): number {
  let rate = 0.75 + pawn.skills[skill] * 0.06;
  if (pawn.traits.includes('hardworker')) rate *= 1.18;
  if (pawn.traits.includes('nightowl') && isNight(state)) rate *= 1.1;
  return rate;
}

function skillUp(pawn: Pawn, skill: Skill, amount = 0.1): void {
  if (pawn.skills[skill] < 10) {
    pawn.skills[skill] = Math.min(10, pawn.skills[skill] + amount * (pawn.traits.includes('fast_learner') ? 1.5 : 1));
  }
}

function walkTo(state: GameState, pawn: Pawn, tx: number, ty: number, allowOnTile: boolean): boolean {
  const spot = findStandSpot(state, tx, ty, pawn.x, pawn.y, allowOnTile);
  if (!spot) return false;
  const path = findPath(state, pawn.x, pawn.y, spot.x, spot.y);
  if (!path) return false;
  pawn.path = path;
  pawn.pathIdx = 0;
  return true;
}

function moveAlongPath(pawn: Pawn, dt: number): boolean {
  if (pawn.pathIdx >= pawn.path.length) return true;
  const target = pawn.path[pawn.pathIdx];
  const dx = target.x - pawn.x;
  const dy = target.y - pawn.y;
  const dist = Math.hypot(dx, dy);
  const step = pawn.speed * dt * 1.55;
  if (dist <= step) {
    pawn.x = target.x;
    pawn.y = target.y;
    pawn.pathIdx++;
    return pawn.pathIdx >= pawn.path.length;
  }
  pawn.x += (dx / dist) * step;
  pawn.y += (dy / dist) * step;
  pawn.facing = Math.atan2(dy, dx);
  return false;
}

function distP(a: Pawn, b: Pawn): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distST(p: Pawn, s: Structure): number {
  return Math.hypot(p.x - (s.x + 0.5), p.y - (s.y + 0.5));
}

// ---------- job assignment ----------

function assignJobs(state: GameState): void {
  const free = state.pawns.filter((p) => p.faction === 'colonist' && p.alive && !p.job && p.state !== 'downed' && p.state !== 'sleeping');
  for (const pawn of free) {
    const job = findJob(state, pawn);
    if (job) {
      pawn.job = job;
      pawn.state = job.stage === 'work' ? 'working' : 'moving';
    }
  }
}

function jobTargetOk(state: GameState, pawn: Pawn, job: Job): boolean {
  switch (job.type) {
    case 'mine': {
      const tile = tileAt(state, job.tx ?? -1, job.ty ?? -1);
      return !!tile && tile.designation === 'mine' && (tile.terrain === 'rock' || tile.terrain === 'ore');
    }
    case 'chop': {
      const s = state.structures[tileKey(job.tx ?? -1, job.ty ?? -1)];
      return !!s && s.type === 'tree' && s.done;
    }
    case 'harvest': {
      const s = state.structures[tileKey(job.tx ?? -1, job.ty ?? -1)];
      return !!s && s.done && (s.type === 'bush' || s.type === 'herb' || (s.type === 'farm' && !!s.planted && s.progress >= 1));
    }
    case 'build': {
      const s = state.structures[tileKey(job.tx ?? -1, job.ty ?? -1)];
      return !!s && !s.done && (s.workerId === null || s.workerId === pawn.id);
    }
    case 'haul': {
      if (pawn.carry) return true;
      const it = state.items.find((i) => i.id === job.itemId);
      return !!it && (it.reservedBy === null || it.reservedBy === pawn.id);
    }
    case 'cook':
      return (countDone(state, 'stove') > 0 || countDone(state, 'campfire') > 0) && totalResource(state, 'food') >= 3;
    case 'craft':
      if (job.recipe === 'medicine') return countDone(state, 'workbench') > 0 && totalResource(state, 'herbs') >= 6;
      return countDone(state, 'workbench') > 0 && totalResource(state, 'steel') >= 12;
    case 'research': {
      const sel = state.research.selected;
      return countDone(state, 'research') > 0 && !!sel && !hasTech(state, sel);
    }
    case 'doctor': {
      const patient = state.pawns.find((p) => p.id === job.patientId);
      return !!patient && patient.alive && patient.state === 'downed' && (patient.patientOf === null || patient.patientOf === pawn.id) && totalResource(state, 'medicine') > 0;
    }
    case 'eat': {
      const it = state.items.find((i) => i.id === job.itemId);
      return !!it && (it.reservedBy === null || it.reservedBy === pawn.id);
    }
    default:
      return true;
  }
}

function findJob(state: GameState, pawn: Pawn): Job | null {
  // 0. Deliver what we already carry.
  if (pawn.carry) {
    const drop = findDropFor(state, pawn);
    if (drop) return { type: 'haul', stage: 'work', itemId: drop.itemId, tx: drop.x, ty: drop.y, destX: drop.x, destY: drop.y };
  }
  // 1. Doctor: downed colonists first.
  if (totalResource(state, 'medicine') > 0) {
    const patient = state.pawns.find((p) => p.faction === 'colonist' && p.alive && p.state === 'downed' && p.patientOf === null && p.id !== pawn.id);
    if (patient && pawn.skills.medicine > 0.5) {
      const job: Job = { type: 'doctor', stage: 'go', patientId: patient.id };
      patient.patientOf = pawn.id;
      if (walkTo(state, pawn, patient.x, patient.y, false) || true) return job;
    }
  }
  // 2. Eat when hungry.
  if (pawn.hunger < 34) {
    const it = nearestItem(state, ['meal', 'food'], pawn.x, pawn.y);
    if (it) {
      it.reservedBy = pawn.id;
      const job: Job = { type: 'eat', stage: 'go', itemId: it.id, tx: it.x, ty: it.y };
      if (walkTo(state, pawn, it.x, it.y, true)) return job;
      it.reservedBy = null;
    }
  }
  // 3. Sleep at night or when exhausted.
  const h = hourOf(state);
  const wantSleep = pawn.energy < 18 || ((h >= 22 || h < 5) && pawn.energy < 62);
  if (wantSleep) {
    const bed = nearestBed(state, pawn);
    const job: Job = { type: 'sleep', stage: 'go' };
    if (bed) {
      if (walkTo(state, pawn, bed.x, bed.y, true)) {
        job.tx = bed.x;
        job.ty = bed.y;
        job.structureId = bed.id;
        return job;
      }
    } else if (h >= 22 || h < 5) {
      const spot = findStandSpot(state, Math.round(state.center.x), Math.round(state.center.y), pawn.x, pawn.y, false);
      if (spot) {
        if (walkTo(state, pawn, spot.x, spot.y, true)) {
          job.destX = spot.x;
          job.destY = spot.y;
          return job;
        }
      }
    }
  }
  // 4. Build blueprints (nearest first).
  const blueprint = nearestBlueprint(state, pawn);
  if (blueprint) {
    const job: Job = { type: 'build', stage: 'go', structureId: blueprint.id, tx: blueprint.x, ty: blueprint.y };
    blueprint.workerId = pawn.id;
    if (walkTo(state, pawn, blueprint.x, blueprint.y, false)) return job;
    blueprint.workerId = null;
  }
  // 5. Haul materials for blueprints.
  const needing = findBlueprintNeedingResources(state, pawn);
  if (needing) {
    const { structure, kind } = needing;
    const it = nearestItem(state, [kind], pawn.x, pawn.y);
    if (it) {
      it.reservedBy = pawn.id;
      const job: Job = { type: 'haul', stage: 'go', itemId: it.id, structureId: structure.id };
      if (walkTo(state, pawn, it.x, it.y, true)) return job;
      it.reservedBy = null;
    }
  }
  // 6. Farms: sow and harvest.
  const sow = structureList(state).find((s) => s.type === 'farm' && s.done && !s.planted && (s.workerId === null || s.workerId === pawn.id));
  if (sow) {
    sow.workerId = pawn.id;
    const job: Job = { type: 'farm', stage: 'go', structureId: sow.id, tx: sow.x, ty: sow.y };
    if (walkTo(state, pawn, sow.x, sow.y, true)) return job;
    sow.workerId = null;
  }
  const ripe = structureList(state).find((s) => s.type === 'farm' && s.done && s.planted && s.progress >= 1);
  if (ripe) {
    const job: Job = { type: 'harvest', stage: 'go', structureId: ripe.id, tx: ripe.x, ty: ripe.y };
    if (walkTo(state, pawn, ripe.x, ripe.y, true)) return job;
  }
  // 7. Cook, craft, research.
  if (totalResource(state, 'food') >= 3 && totalResource(state, 'meal') < 14) {
    const stove = countDone(state, 'stove') > 0 ? nearestDone(state, 'stove', pawn) : null;
    const fire = !stove && countDone(state, 'campfire') > 0 ? nearestDone(state, 'campfire', pawn) : null;
    const spot = stove ?? fire;
    if (spot) {
      const job: Job = { type: 'cook', stage: 'go', structureId: spot.id, tx: spot.x, ty: spot.y, workLeft: stove ? 6 : 9 };
      if (walkTo(state, pawn, spot.x, spot.y, false)) return job;
    }
  }
  if (countDone(state, 'workbench') > 0 && totalResource(state, 'steel') >= 12 && totalResource(state, 'components') < 14) {
    const bench = nearestDone(state, 'workbench', pawn);
    if (bench) {
      const job: Job = { type: 'craft', stage: 'go', structureId: bench.id, tx: bench.x, ty: bench.y, recipe: 'components', workLeft: 9 };
      if (walkTo(state, pawn, bench.x, bench.y, false)) return job;
    }
  }
  if (countDone(state, 'workbench') > 0 && totalResource(state, 'herbs') >= 6 && totalResource(state, 'medicine') < 10) {
    const bench = nearestDone(state, 'workbench', pawn);
    if (bench) {
      const job: Job = { type: 'craft', stage: 'go', structureId: bench.id, tx: bench.x, ty: bench.y, recipe: 'medicine', workLeft: 9 };
      if (walkTo(state, pawn, bench.x, bench.y, false)) return job;
    }
  }
  if (state.research.selected && !hasTech(state, state.research.selected) && countDone(state, 'research') > 0) {
    const bench = nearestDone(state, 'research', pawn);
    if (bench) {
      const job: Job = { type: 'research', stage: 'go', structureId: bench.id, tx: bench.x, ty: bench.y, techId: state.research.selected };
      if (walkTo(state, pawn, bench.x, bench.y, false)) return job;
    }
  }
  // 8. Designations: mine / chop / harvest.
  const desigs = nearestDesignations(state, pawn, 10);
  for (const desig of desigs) {
    const job: Job = { type: desig.kind, stage: 'go', tx: desig.x, ty: desig.y };
    if (walkTo(state, pawn, desig.x, desig.y, desig.kind !== 'mine')) return job;
  }
  // 9. Haul loose items to stockpile.
  if (!state.raid.active) {
    const it = nearestItem(state, ['wood', 'steel', 'stone', 'food', 'herbs', 'components', 'medicine', 'meal'], pawn.x, pawn.y);
    if (it && isLoose(state, it)) {
      it.reservedBy = pawn.id;
      const job: Job = { type: 'haul', stage: 'go', itemId: it.id };
      if (walkTo(state, pawn, it.x, it.y, true)) return job;
      it.reservedBy = null;
    }
  }
  // 10. Wander near camp.
  const ang = hash2(pawn.id, Math.floor(state.time * 3), state.seed) * Math.PI * 2;
  const r = 2 + hash2(pawn.id, 7, state.seed) * 4;
  const wx = Math.round(state.center.x + Math.cos(ang) * r);
  const wy = Math.round(state.center.y + Math.sin(ang) * r);
  if (walkTo(state, pawn, wx, wy, false)) {
    return { type: 'wander', stage: 'go', destX: wx, destY: wy };
  }
  return null;
}

function isLoose(state: GameState, it: ItemStack): boolean {
  const s = state.structures[tileKey(it.x, it.y)];
  return !s || s.type !== 'stockpile';
}

function nearestBed(state: GameState, pawn: Pawn): Structure | null {
  let best: Structure | null = null;
  let bestD = Infinity;
  for (const s of structureList(state)) {
    if (!s.done || (s.type !== 'bed' && s.type !== 'medical_bed')) continue;
    const d = distST(pawn, s);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

function nearestDone(state: GameState, type: Structure['type'], pawn: Pawn): Structure | null {
  let best: Structure | null = null;
  let bestD = Infinity;
  for (const s of structureList(state)) {
    if (!s.done || s.type !== type) continue;
    const d = distST(pawn, s);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

function nearestBlueprint(state: GameState, pawn: Pawn): Structure | null {
  let best: Structure | null = null;
  let bestD = Infinity;
  for (const s of structureList(state)) {
    if (s.done || s.workerId !== null) continue;
    const def = BUILDINGS[s.type];
    if (def.work <= 0 && s.type !== 'stockpile') continue;
    const d = distST(pawn, s);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

function findBlueprintNeedingResources(state: GameState, pawn: Pawn): { structure: Structure; kind: ResourceKind } | null {
  let best: { structure: Structure; kind: ResourceKind } | null = null;
  let bestD = Infinity;
  for (const s of structureList(state)) {
    if (s.done) continue;
    const def = BUILDINGS[s.type];
    for (const [k, v] of Object.entries(def.cost)) {
      const kind = k as ResourceKind;
      const have = s.delivered?.[kind] ?? 0;
      if (have >= (v as number)) continue;
      if (totalResource(state, kind) <= 0) continue;
      const d = distST(pawn, s);
      if (d < bestD) {
        bestD = d;
        best = { structure: s, kind };
      }
      break;
    }
  }
  return best;
}

function findDropFor(state: GameState, pawn: Pawn): { itemId: number; x: number; y: number } | null {
  const carry = pawn.carry;
  if (!carry) return null;
  if (pawn.job?.type === 'haul' && pawn.job.structureId && pawn.job.stage === 'go') {
    const s = state.structures[tileKey(pawn.job.tx ?? -1, pawn.job.ty ?? -1)];
    if (s) return { itemId: -1, x: s.x, y: s.y };
  }
  // Prefer the blueprint that needs this resource.
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const s of structureList(state)) {
    if (s.done) continue;
    const need = (BUILDINGS[s.type].cost as Record<string, number>)[carry.kind] ?? 0;
    const have = s.delivered?.[carry.kind] ?? 0;
    if (have >= need) continue;
    const d = distST(pawn, s);
    if (d < bestD) {
      bestD = d;
      best = { x: s.x, y: s.y };
    }
  }
  if (best) return { itemId: -1, ...best };
  // Otherwise any stockpile tile with room.
  const spot = findStockpileSpot(state, carry.kind, pawn.x, pawn.y);
  if (spot) return { itemId: -1, ...spot };
  return null;
}

function findStockpileSpot(state: GameState, kind: ResourceKind, fromX: number, fromY: number): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const s of structureList(state)) {
    if (!s.done || s.type !== 'stockpile') continue;
    const existing = state.items.find((i) => i.x === s.x && i.y === s.y && i.kind === kind);
    if (existing && existing.count >= 60) continue;
    const occupied = state.items.some((i) => i.x === s.x && i.y === s.y && i.kind !== kind && i.count >= 60);
    if (occupied) continue;
    const d = Math.hypot(s.x + 0.5 - fromX, s.y + 0.5 - fromY);
    if (d < bestD) {
      bestD = d;
      best = { x: s.x, y: s.y };
    }
  }
  return best;
}

function nearestDesignations(state: GameState, pawn: Pawn, limit: number): { x: number; y: number; kind: 'mine' | 'chop' | 'harvest' }[] {
  const all: { x: number; y: number; kind: 'mine' | 'chop' | 'harvest'; d: number }[] = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y * state.width + x];
      if (!tile.designation) continue;
      if (tile.designation === 'mine' && tile.terrain !== 'rock' && tile.terrain !== 'ore') continue;
      all.push({ x, y, kind: tile.designation, d: Math.hypot(x + 0.5 - pawn.x, y + 0.5 - pawn.y) });
    }
  }
  all.sort((a, b) => a.d - b.d);
  return all.slice(0, limit);
}

// ---------- job execution ----------

function completeJob(pawn: Pawn): void {
  pawn.job = null;
  pawn.path = [];
  if (pawn.state !== 'downed') pawn.state = 'idle';
}

function finishStructure(state: GameState, s: Structure): void {
  s.done = true;
  s.progress = 1;
  s.workerId = null;
  state.stats.built++;
  pushEffect(state, { kind: 'build', x: s.x + 0.5, y: s.y + 0.7, ttl: 0.7, maxTtl: 0.7 });
  if (s.type === 'beacon') {
    addLog(state, 'log.beaconBuilt', 'good');
  }
}

function cancelJob(pawn: Pawn, state: GameState): void {
  const job = pawn.job;
  if (job?.structureId) {
    const s = structureList(state).find((st) => st.id === job.structureId);
    if (s && s.workerId === pawn.id) s.workerId = null;
    if (s && !s.done && job.type === 'build') s.workerId = null;
  }
  if (job?.itemId) {
    const it = state.items.find((i) => i.id === job.itemId);
    if (it && it.reservedBy === pawn.id) it.reservedBy = null;
  }
  if (job?.patientId) {
    const p = state.pawns.find((pp) => pp.id === job.patientId);
    if (p && p.patientOf === pawn.id) p.patientOf = null;
  }
  completeJob(pawn);
}

function updatePawnJob(state: GameState, pawn: Pawn, dt: number): void {
  const job = pawn.job;
  if (!job) return;
  if (!jobTargetOk(state, pawn, job)) {
    cancelJob(pawn, state);
    return;
  }
  if (job.stage === 'go') {
    const arrived = moveAlongPath(pawn, dt);
    if (!arrived) return;
    // Validate adjacency for structure work.
    job.stage = 'work';
    switch (job.type) {
      case 'build': {
        const s = structureList(state).find((st) => st.id === job.structureId);
        if (!s) {
          cancelJob(pawn, state);
          return;
        }
        job.workLeft = BUILDINGS[s.type].work;
        if (pawn.carry) {
          depositCarry(state, pawn, s);
        }
        break;
      }
      case 'haul': {
        if (pawn.carry) break;
        const it = state.items.find((i) => i.id === job.itemId);
        if (it) {
          const take = it.count;
          it.count -= take;
          if (it.count <= 0) state.items.splice(state.items.indexOf(it), 1);
          pawn.carry = { kind: it.kind, count: take };
          delete job.itemId;
          const drop = findDropFor(state, pawn);
          if (drop) {
            job.structureId = undefined;
            job.tx = drop.x;
            job.ty = drop.y;
            if (walkTo(state, pawn, drop.x, drop.y, false)) {
              job.stage = 'go';
              return;
            }
          }
          pawn.carry = null;
        } else if (pawn.carry) {
          const carried: { kind: ResourceKind; count: number } = pawn.carry;
          const drop = findDropFor(state, pawn);
          if (drop) {
            job.tx = drop.x;
            job.ty = drop.y;
            if (walkTo(state, pawn, drop.x, drop.y, false)) {
              job.stage = 'go';
              return;
            }
          } else {
            addItem(state, carried.kind, carried.count, Math.round(pawn.x), Math.round(pawn.y));
            pawn.carry = null;
          }
        }
        completeJob(pawn);
        return;
      }
      case 'eat': {
        const it = state.items.find((i) => i.id === job.itemId);
        if (it) {
          const isMeal = it.kind === 'meal';
          it.count--;
          if (it.count <= 0) state.items.splice(state.items.indexOf(it), 1);
          pawn.hunger = Math.min(100, pawn.hunger + (isMeal ? 56 : 34));
          pawn.mood += isMeal ? 3 : 1;
          job.workLeft = 1.4;
        } else {
          completeJob(pawn);
        }
        break;
      }
      case 'sleep':
        job.workLeft = 8;
        break;
      case 'cook':
      case 'craft':
      case 'research':
      case 'doctor':
      case 'farm':
      case 'harvest':
      case 'mine':
      case 'chop':
        if (job.workLeft === undefined) {
          if (job.type === 'mine') job.workLeft = 3.4;
          else if (job.type === 'chop') job.workLeft = 2.8;
          else if (job.type === 'harvest') job.workLeft = 2.2;
          else if (job.type === 'farm') job.workLeft = 2.4;
          else if (job.type === 'doctor') job.workLeft = 4;
        }
        break;
      default:
        break;
    }
    return;
  }
  // stage === 'work'
  if (job.type === 'haul' && pawn.carry) {
    const dest = state.structures[tileKey(job.tx ?? -1, job.ty ?? -1)];
    omitCarry: {
      if (dest && !dest.done) {
        depositCarry(state, pawn, dest);
        break omitCarry;
      }
      if (dest && dest.type === 'stockpile') {
        addItem(state, pawn.carry.kind, pawn.carry.count, dest.x, dest.y);
        pawn.carry = null;
        break omitCarry;
      }
      const drop = findDropFor(state, pawn);
      if (drop && (drop.x !== job.tx || drop.y !== job.ty)) {
        job.tx = drop.x;
        job.ty = drop.y;
        job.stage = 'go';
        if (walkTo(state, pawn, drop.x, drop.y, false)) return;
      }
      addItem(state, pawn.carry.kind, pawn.carry.count, Math.round(pawn.x), Math.round(pawn.y));
      pawn.carry = null;
    }
    completeJob(pawn);
    return;
  }
  const skill = skillForJob(job);
  const rate = workRate(pawn, skill, state);
  switch (job.type) {
    case 'build': {
      const s = structureList(state).find((st) => st.id === job.structureId);
      if (!s || s.done) {
        completeJob(pawn);
        return;
      }
      // Wait for materials.
      const def = BUILDINGS[s.type];
      let ready = true;
      for (const [k, v] of Object.entries(def.cost)) {
        if ((s.delivered?.[k as ResourceKind] ?? 0) < (v as number)) {
          ready = false;
          break;
        }
      }
      if (!ready) {
        // Go fetch materials ourselves.
        const needing = findBlueprintNeedingResources(state, pawn);
        if (needing) {
          const it = nearestItem(state, [needing.kind], pawn.x, pawn.y);
          if (it) {
            it.reservedBy = pawn.id;
            pawn.carry = null;
            const newJob: Job = { type: 'haul', stage: 'go', itemId: it.id, structureId: s.id };
            if (walkTo(state, pawn, it.x, it.y, true)) {
              s.workerId = null;
              pawn.job = newJob;
              return;
            }
            it.reservedBy = null;
          }
        }
        job.workLeft = BUILDINGS[s.type].work;
        return;
      }
      if (Math.random() < dt * 3) {
        pushEffect(state, { kind: 'spark', x: s.x + 0.3 + Math.random() * 0.4, y: s.y + 0.3 + Math.random() * 0.3, ttl: 0.3, maxTtl: 0.3, color: '#ffd27a' });
      }
      s.progress += (dt * rate) / Math.max(1, def.work);
      if (s.progress >= 1) {
        finishStructure(state, s);
        skillUp(pawn, 'construction');
        completeJob(pawn);
      }
      break;
    }
    case 'mine': {
      job.workLeft = (job.workLeft ?? 3.4) - dt * rate;
      const tile = tileAt(state, job.tx ?? -1, job.ty ?? -1);
      if (!tile || tile.designation !== 'mine') {
        completeJob(pawn);
        return;
      }
      if (Math.random() < dt * 2.5) {
        pushEffect(state, { kind: 'spark', x: (job.tx ?? 0) + 0.5, y: (job.ty ?? 0) + 0.5, ttl: 0.35, maxTtl: 0.35, color: '#d8c39b' });
      }
      if (job.workLeft <= 0) {
        const isOre = tile.terrain === 'ore';
        tile.terrain = 'gravel';
        tile.designation = null;
        if (isOre) {
          addItem(state, 'steel', 8, job.tx!, job.ty!);
          addItem(state, 'stone', 2, job.tx!, job.ty!);
          state.stats.steelGathered += 8;
          state.stats.stoneGathered += 2;
        } else {
          addItem(state, 'stone', 10, job.tx!, job.ty!);
          state.stats.stoneGathered += 10;
        }
        skillUp(pawn, 'mining');
        completeJob(pawn);
      }
      break;
    }
    case 'chop': {
      job.workLeft = (job.workLeft ?? 2.8) - dt * rate;
      const s = state.structures[tileKey(job.tx ?? -1, job.ty ?? -1)];
      if (!s || s.type !== 'tree') {
        completeJob(pawn);
        return;
      }
      if (Math.random() < dt * 2) {
        pushEffect(state, { kind: 'spark', x: s.x + 0.5, y: s.y + 0.5, ttl: 0.3, maxTtl: 0.3, color: '#c58a4a' });
      }
      if (job.workLeft <= 0) {
        delete state.structures[tileKey(s.x, s.y)];
        addItem(state, 'wood', 12, s.x, s.y);
        state.stats.woodGathered += 12;
        skillUp(pawn, 'mining');
        completeJob(pawn);
      }
      break;
    }
    case 'harvest': {
      job.workLeft = (job.workLeft ?? 2.2) - dt * rate;
      if (job.structureId) {
        const farm = structureList(state).find((st) => st.id === job.structureId);
        if (farm && farm.type === 'farm') {
          if (job.workLeft <= 0) {
            const bonus = pawn.traits.includes('green_thumb') ? 1.35 : 1;
            addItem(state, 'food', Math.round(14 * bonus), farm.x, farm.y);
            farm.planted = false;
            farm.progress = 0;
            skillUp(pawn, 'farming');
            completeJob(pawn);
          }
          return;
        }
      }
      const s = state.structures[tileKey(job.tx ?? -1, job.ty ?? -1)];
      if (!s || (s.type !== 'bush' && s.type !== 'herb')) {
        completeJob(pawn);
        return;
      }
      if (job.workLeft <= 0) {
        delete state.structures[tileKey(s.x, s.y)];
        if (s.type === 'bush') addItem(state, 'food', 8, s.x, s.y);
        else addItem(state, 'herbs', 5, s.x, s.y);
        skillUp(pawn, 'farming');
        completeJob(pawn);
      }
      break;
    }
    case 'farm': {
      job.workLeft = (job.workLeft ?? 2.4) - dt * rate;
      const farm = structureList(state).find((st) => st.id === job.structureId);
      if (!farm || farm.type !== 'farm' || farm.planted) {
        completeJob(pawn);
        return;
      }
      if (job.workLeft <= 0) {
        farm.planted = true;
        farm.progress = 0;
        skillUp(pawn, 'farming');
        completeJob(pawn);
      }
      break;
    }
    case 'cook': {
      job.workLeft = (job.workLeft ?? 6) - dt * rate;
      if (Math.random() < dt * 2) {
        pushEffect(state, { kind: 'spark', x: (job.tx ?? 0) + 0.5, y: (job.ty ?? 0) + 0.2, ttl: 0.4, maxTtl: 0.4, color: '#ffe1a0' });
      }
      if (job.workLeft <= 0) {
        const src = structureList(state).find((s) => s.id === job.structureId);
        const got = src && src.done ? takeResource(state, 'food', 3, pawn.x, pawn.y) : 0;
        if (got >= 3) {
          const meals = src!.type === 'stove' ? 3 : 2;
          addItem(state, 'meal', meals, job.tx!, job.ty!);
          state.stats.mealsCooked += meals;
          skillUp(pawn, 'cooking');
        }
        completeJob(pawn);
      }
      break;
    }
    case 'craft': {
      job.workLeft = (job.workLeft ?? 9) - dt * rate;
      if (job.workLeft <= 0) {
        if (job.recipe === 'medicine') {
          const got = takeResource(state, 'herbs', 6, pawn.x, pawn.y);
          if (got >= 6) {
            addItem(state, 'medicine', 2, job.tx!, job.ty!);
            skillUp(pawn, 'crafting');
          }
        } else {
          const got = takeResource(state, 'steel', 12, pawn.x, pawn.y);
          if (got >= 12) {
            addItem(state, 'components', 2, job.tx!, job.ty!);
            skillUp(pawn, 'crafting');
          }
        }
        completeJob(pawn);
      }
      break;
    }
    case 'research': {
      const techId = job.techId ?? state.research.selected;
      const tech = techId ? TECH_BY_ID[techId] : null;
      if (!tech || hasTech(state, tech.id) || state.research.selected !== tech.id) {
        completeJob(pawn);
        return;
      }
      state.research.points += dt * rate * 1.05;
      skillUp(pawn, 'research', 0.06);
      if (state.research.points >= tech.cost) {
        state.research.points = 0;
        state.research.unlocked.push(tech.id);
        state.research.selected = null;
        addLog(state, 'log.researchDone', 'good', { tech: tech.name.ru });
        pushEffect(state, { kind: 'text', x: (job.tx ?? 0) + 0.5, y: (job.ty ?? 0), ttl: 1.6, maxTtl: 1.6, text: tech.name.ru, color: '#84d7b8' });
        completeJob(pawn);
      }
      break;
    }
    case 'doctor': {
      job.workLeft = (job.workLeft ?? 4) - dt * rate;
      const patient = state.pawns.find((p) => p.id === job.patientId);
      if (!patient || patient.state !== 'downed') {
        completeJob(pawn);
        return;
      }
      if (job.workLeft <= 0) {
        const got = takeResource(state, 'medicine', 1, pawn.x, pawn.y);
        if (got >= 1) {
          patient.hp = Math.max(patient.hp, patient.maxHp * 0.55);
          patient.downedTimer = 0;
          patient.state = 'idle';
          patient.patientOf = null;
          addLog(state, 'log.pawnHealed', 'good', { doctor: pawn.name.split(' ')[0], patient: patient.name.split(' ')[0] });
          pushEffect(state, { kind: 'heal', x: patient.x, y: patient.y - 0.4, ttl: 0.9, maxTtl: 0.9 });
          skillUp(pawn, 'medicine');
        }
        completeJob(pawn);
      }
      break;
    }
    case 'sleep': {
      pawn.state = 'sleeping';
      const bed = job.structureId ? structureList(state).find((st) => st.id === job.structureId) : null;
      pawn.energy = Math.min(100, pawn.energy + dt * (bed ? 7.5 : 3.2));
      pawn.hp = Math.min(pawn.maxHp, pawn.hp + dt * 1.2);
      if (pawn.energy >= 96 || (hourOf(state) > 7.5 && hourOf(state) < 10 && pawn.energy > 55)) {
        pawn.state = 'idle';
        completeJob(pawn);
      }
      break;
    }
    case 'eat': {
      job.workLeft = (job.workLeft ?? 1.4) - dt;
      pawn.state = 'eating';
      if (job.workLeft <= 0) {
        pawn.state = 'idle';
        completeJob(pawn);
      }
      break;
    }
    case 'wander': {
      job.workLeft = (job.workLeft ?? 2.5) - dt;
      if (job.workLeft <= 0) completeJob(pawn);
      break;
    }
    default:
      completeJob(pawn);
      break;
  }
}

function depositCarry(state: GameState, pawn: Pawn, s: Structure): void {
  const carry = pawn.carry;
  if (!carry) return;
  const def = BUILDINGS[s.type];
  const need = (def.cost as Record<string, number>)[carry.kind] ?? 0;
  const have = s.delivered?.[carry.kind] ?? 0;
  if (need > have) {
    s.delivered = s.delivered ?? {};
    s.delivered[carry.kind] = have + carry.count;
    pawn.carry = null;
  } else {
    // No room: drop into the nearest stockpile.
    const spot = findStockpileSpot(state, carry.kind, pawn.x, pawn.y);
    if (spot) addItem(state, carry.kind, carry.count, spot.x, spot.y);
    else addItem(state, carry.kind, carry.count, Math.round(pawn.x), Math.round(pawn.y));
    pawn.carry = null;
  }
}

// ---------- combat ----------

function fireAt(state: GameState, shooter: Pawn, target: Pawn, dt: number): void {
  const w = WEAPONS[shooter.weapon];
  const dist = distP(shooter, target);
  if (dist > w.range) {
    // Move closer.
    const path = findPath(state, shooter.x, shooter.y, Math.round(target.x), Math.round(target.y), shooter.faction === 'raider');
    if (path && path.length > 2) {
      shooter.path = path.slice(0, Math.max(1, path.length - 2));
      shooter.pathIdx = 0;
      moveAlongPath(shooter, dt);
    } else if (path) {
      moveAlongPath(shooter, dt);
    }
    return;
  }
  shooter.facing = Math.atan2(target.y - shooter.y, target.x - shooter.x);
  shooter.cooldown -= dt;
  if (shooter.cooldown > 0) return;
  shooter.cooldown = w.cooldown;
  const skill = w.ranged ? shooter.skills.shooting : shooter.skills.melee;
  let hitChance = 0.5 + skill * 0.045;
  if (w.ranged && state.weather === 'fog') hitChance *= 0.75;
  if (shooter.traits.includes('brave')) hitChance += 0.06;
  hitChance = Math.min(0.92, hitChance);
  const hit = Math.random() < hitChance;
  pushEffect(state, {
    kind: w.ranged ? 'shot' : 'hit',
    x: shooter.x,
    y: shooter.y - 0.25,
    x2: target.x,
    y2: target.y - 0.2,
    ttl: w.ranged ? 0.16 : 0.3,
    maxTtl: w.ranged ? 0.16 : 0.3,
  });
  if (hit) {
    const dmg = w.damage * (0.8 + Math.random() * 0.45);
    target.hp -= dmg;
    target.hitFlash = 0.25;
    pushEffect(state, { kind: 'hit', x: target.x, y: target.y - 0.3, ttl: 0.35, maxTtl: 0.35, color: '#ff8a70' });
    if (target.hp <= 0) {
      if (target.faction === 'raider') {
        target.alive = false;
        state.stats.kills++;
        pushEffect(state, { kind: 'death', x: target.x, y: target.y, ttl: 1.1, maxTtl: 1.1 });
        if (Math.random() < 0.6) addItem(state, 'steel', 1 + Math.floor(Math.random() * 3), Math.round(target.x), Math.round(target.y));
        if (Math.random() < 0.4) addItem(state, 'meal', 1, Math.round(target.x), Math.round(target.y));
      } else {
        downColonist(state, target, true);
      }
    } else if (target.faction === 'colonist' && target.hp < 26 && target.state !== 'downed') {
      downColonist(state, target);
    }
  }
}

function downColonist(state: GameState, pawn: Pawn, lethal = false): void {
  if (lethal || pawn.hp <= 0) {
    pawn.alive = false;
    pawn.state = 'downed';
    state.stats.colonistsLost++;
    addLog(state, 'log.pawnDied', 'bad', { name: pawn.name });
    pushEffect(state, { kind: 'death', x: pawn.x, y: pawn.y, ttl: 1.4, maxTtl: 1.4 });
    return;
  }
  pawn.state = 'downed';
  pawn.job = null;
  pawn.path = [];
  pawn.downedTimer = 95;
  addLog(state, 'log.pawnDowned', 'warn', { name: pawn.name });
}

function updateColonistCombat(state: GameState, pawn: Pawn, dt: number): boolean {
  let target = pawn.combatTargetId ? state.pawns.find((p) => p.id === pawn.combatTargetId && p.alive) : null;
  if (!target || target.faction !== 'raider') {
    target = null;
    let bestD = 8.5;
    for (const r of state.pawns) {
      if (r.faction !== 'raider' || !r.alive) continue;
      const d = distP(pawn, r);
      if (d < bestD) {
        bestD = d;
        target = r;
      }
    }
    pawn.combatTargetId = target ? target.id : null;
  }
  if (target) {
    pawn.state = 'fighting';
    fireAt(state, pawn, target, dt);
    return true;
  }
  if (pawn.state === 'fighting') {
    pawn.state = 'idle';
    pawn.combatTargetId = null;
  }
  return false;
}

function updateRaider(state: GameState, raider: Pawn, dt: number): void {
  // Prefer nearby colonists.
  let target = raider.combatTargetId ? state.pawns.find((p) => p.id === raider.combatTargetId && p.alive && p.faction === 'colonist' && p.state !== 'downed') : null;
  if (!target) {
    let bestD = 7;
    for (const c of state.pawns) {
      if (c.faction !== 'colonist' || !c.alive || c.state === 'downed') continue;
      const d = distP(raider, c);
      if (d < bestD) {
        bestD = d;
        target = c;
      }
    }
    raider.combatTargetId = target ? target.id : null;
  }
  if (target) {
    fireAt(state, raider, target, dt);
    return;
  }
  // Attack structures near the camp.
  raider.cooldown -= dt;
  if (raider.pathIdx < raider.path.length) {
    moveAlongPath(raider, dt);
    return;
  }
  const s = nearestStructureForRaider(state, raider);
  if (s) {
    const d = Math.hypot(raider.x - (s.x + 0.5), raider.y - (s.y + 0.5));
    if (d < 1.35) {
      raider.facing = Math.atan2(s.y + 0.5 - raider.y, s.x + 0.5 - raider.x);
      if (raider.cooldown <= 0) {
        raider.cooldown = 0.85;
        s.hp -= 12;
        pushEffect(state, { kind: 'hit', x: s.x + 0.5, y: s.y + 0.4, ttl: 0.3, maxTtl: 0.3, color: '#ffb454' });
        if (s.hp <= 0) {
          removeStructure(state, s, false);
        }
      }
      return;
    }
    const path = findPath(state, raider.x, raider.y, s.x, s.y, true);
    if (path && path.length) {
      raider.path = path;
      raider.pathIdx = 0;
      moveAlongPath(raider, dt);
      return;
    }
  }
  // March toward the camp centre.
  if (!raider.path.length || Math.random() < dt * 0.4) {
    const path = findPath(state, raider.x, raider.y, Math.round(state.center.x), Math.round(state.center.y), true);
    if (path) {
      raider.path = path;
      raider.pathIdx = 0;
    }
  }
  moveAlongPath(raider, dt);
}

function nearestStructureForRaider(state: GameState, raider: Pawn): Structure | null {
  let best: Structure | null = null;
  let bestScore = Infinity;
  for (const s of structureList(state)) {
    if (!s.done) continue;
    const def = BUILDINGS[s.type];
    if (s.type === 'stockpile' || s.type === 'farm') continue;
    const d = distST(raider, s);
    const toCenter = Math.hypot(s.x - state.center.x, s.y - state.center.y);
    // Prefer blocking structures on the way, then anything built.
    const score = d + (def.blocks ? 0 : 3) + toCenter * 0.35;
    if (score < bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

function updateTurrets(state: GameState, dt: number): void {
  const power = computePower(state);
  for (const s of structureList(state)) {
    if (!s.done || s.type !== 'turret') continue;
    if (!power.ok) continue;
    let target: Pawn | null = null;
    let bestD = 6.8;
    for (const r of state.pawns) {
      if (r.faction !== 'raider' || !r.alive) continue;
      const d = Math.hypot(r.x - (s.x + 0.5), r.y - (s.y + 0.5));
      if (d < bestD) {
        bestD = d;
        target = r;
      }
    }
    if (!target) continue;
    s.progress = Math.atan2(target.y - (s.y + 0.5), target.x - (s.x + 0.5));
    s.workerId = (s.workerId ?? 0) - dt;
    if ((s.workerId ?? 0) <= 0) {
      s.workerId = 0.85;
      pushEffect(state, { kind: 'shot', x: s.x + 0.5, y: s.y + 0.35, x2: target.x, y2: target.y - 0.2, ttl: 0.14, maxTtl: 0.14 });
      if (Math.random() < 0.78) {
        target.hp -= 8;
        target.hitFlash = 0.2;
        pushEffect(state, { kind: 'hit', x: target.x, y: target.y - 0.3, ttl: 0.3, maxTtl: 0.3, color: '#ff8a70' });
        if (target.hp <= 0) {
          target.alive = false;
          state.stats.kills++;
          pushEffect(state, { kind: 'death', x: target.x, y: target.y, ttl: 1.1, maxTtl: 1.1 });
        }
      }
    }
  }
}

// ---------- raids, events, beacon ----------

function scheduleRaid(state: GameState, index: number): void {
  state.raid.nextRaidIndex = index;
  state.raid.nextAt = nextRaidTime(index, state.dayLength);
  state.raid.warningAt = state.raid.nextAt - 45;
  state.raid.warned = false;
  state.raid.spawned = false;
  state.raid.active = false;
}

function spawnRaid(state: GameState): void {
  const wave = state.raid.wave + 1;
  state.raid.wave = wave;
  const count = Math.min(9, 2 + Math.floor(wave * 1.15));
  const rng = mulberry32(state.seed + wave * 7717);
  const side = Math.floor(rng() * 4);
  for (let i = 0; i < count; i++) {
    let x = 2 + Math.floor(rng() * (state.width - 4));
    let y = 2;
    if (side === 1) {
      x = state.width - 3;
      y = 2 + Math.floor(rng() * (state.height - 4));
    } else if (side === 2) {
      y = state.height - 3;
    } else if (side === 3) {
      x = 2;
      y = 2 + Math.floor(rng() * (state.height - 4));
    }
    const name = giveRandomName(state, 'raider', rng);
    const pawn = createPawn(state, state.nextId++, name, 'raider', x + 0.5, y + 0.5, rng, {
      shooting: 1.5 + wave * 0.35,
      melee: 2 + wave * 0.3,
    });
    pawn.hp = 50 + wave * 7;
    pawn.maxHp = pawn.hp;
    state.pawns.push(pawn);
  }
  state.raid.active = true;
  state.raid.spawned = true;
  addLog(state, 'log.raidStarted', 'bad', { n: count });
}

function updateRaid(state: GameState): void {
  const raid = state.raid;
  if (state.beacon.active && !state.beacon.finalWave && state.beacon.timeLeft < BEACON_HOLD_SECONDS - 40) {
    // Final assault during the beacon hold.
    state.beacon.finalWave = true;
    spawnRaid(state);
    addLog(state, 'log.finalWave', 'bad');
  }
  if (!raid.active) {
    if (state.time >= raid.warningAt && !raid.warned) {
      raid.warned = true;
      addLog(state, 'log.raidIncoming', 'warn', { n: raid.nextRaidIndex + 1, sec: Math.round(raid.nextAt - state.time) });
    }
    if (state.time >= raid.nextAt && !raid.spawned) {
      spawnRaid(state);
    }
    return;
  }
  const raiders = state.pawns.filter((p) => p.faction === 'raider' && p.alive);
  if (raiders.length === 0 && raid.spawned) {
    raid.active = false;
    raid.spawned = false;
    state.stats.raidsSurvived++;
    addLog(state, 'log.raidSurvived', 'good');
    for (const p of state.pawns) {
      if (p.faction === 'colonist') {
        p.combatTargetId = null;
        if (p.state === 'fighting') p.state = 'idle';
        p.mood = Math.min(100, p.mood + 8);
      }
    }
    scheduleRaid(state, raid.nextRaidIndex + 1);
  }
}

function maybeEvent(state: GameState): void {
  if (state.event) return;
  const day = dayOf(state);
  const cycle = [5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45, 49];
  if (!cycle.includes(day)) return;
  if (state.lastEventDay === day) return;
  const h = hourOf(state);
  if (h < 11 || h > 13) return;
  state.lastEventDay = day;
  const idx = cycle.indexOf(day) % 3;
  if (idx === 0) {
    state.event = {
      id: state.nextId++,
      kind: 'supplies',
      title: 'event.supplies.title',
      text: 'event.supplies.text',
      choices: [
        { label: 'event.supplies.c0.label', description: 'event.supplies.c0.desc' },
        { label: 'event.supplies.c1.label', description: 'event.supplies.c1.desc' },
      ],
    };
  } else if (idx === 1) {
    const full = state.pawns.filter((p) => p.faction === 'colonist' && p.alive).length >= MAX_PAWNS;
    const canMeals = totalResource(state, 'meal') >= 2;
    state.event = {
      id: state.nextId++,
      kind: 'wanderer',
      title: 'event.wanderer.title',
      text: 'event.wanderer.text',
      choices: full
        ? [
            { label: 'event.wanderer.c0.label', description: 'event.wanderer.c0.desc', disabled: true },
            { label: 'event.leave.label', description: 'event.leave.desc' },
          ]
        : [
            { label: 'event.wanderer.c0.label', description: 'event.wanderer.c0.desc' },
            { label: 'event.wanderer.c1.label', description: 'event.wanderer.c1.desc', disabled: !canMeals },
          ],
    };
  } else {
    const lowSteel = totalResource(state, 'steel') < 25;
    const lowWood = totalResource(state, 'wood') < 25;
    state.event = {
      id: state.nextId++,
      kind: 'trader',
      title: 'event.trader.title',
      text: 'event.trader.text',
      choices: [
        { label: 'event.trader.c0.label', description: 'event.trader.c0.desc', disabled: lowSteel },
        { label: 'event.trader.c1.label', description: 'event.trader.c1.desc', disabled: lowWood },
        { label: 'event.trader.c2.label', description: 'event.trader.c2.desc' },
      ],
    };
  }
}

export function chooseEvent(state: GameState, index: number): void {
  const ev = state.event;
  if (!ev) return;
  const cx = Math.round(state.center.x);
  const cy = Math.round(state.center.y);
  if (ev.kind === 'supplies') {
    if (index === 0) {
      addItem(state, 'meal', 14, cx, cy);
      addItem(state, 'food', 10, cx + 1, cy);
    } else {
      addItem(state, 'steel', 28, cx, cy);
      addItem(state, 'components', 2, cx + 1, cy);
    }
    addLog(state, 'log.eventSupplies', 'good');
  } else if (ev.kind === 'wanderer') {
    const alive = state.pawns.filter((p) => p.faction === 'colonist' && p.alive).length;
    if (index === 0) {
      if (alive < MAX_PAWNS) {
        const rng = mulberry32(state.seed + state.nextId * 31);
        const name = giveRandomName(state, 'colonist', rng);
        const pawn = createPawn(state, state.nextId++, name, 'colonist', cx + 1.5, cy + 1.5, rng, {
          construction: 3 + rng() * 3,
          cooking: 2 + rng() * 4,
          farming: 2 + rng() * 4,
          shooting: 2 + rng() * 3,
          research: 1 + rng() * 4,
        });
        state.pawns.push(pawn);
        addLog(state, 'log.colonistJoined', 'good', { name });
      }
    } else if (alive < MAX_PAWNS && totalResource(state, 'meal') >= 2) {
      takeResource(state, 'meal', 2, cx, cy);
      addItem(state, 'medicine', 4, cx, cy);
    }
  } else if (ev.kind === 'trader') {
    if (index === 0 && totalResource(state, 'steel') >= 25) {
      takeResource(state, 'steel', 25, cx, cy);
      addItem(state, 'meal', 12, cx, cy);
      addLog(state, 'log.traderDone', 'info');
    } else if (index === 1 && totalResource(state, 'wood') >= 25) {
      takeResource(state, 'wood', 25, cx, cy);
      addItem(state, 'medicine', 3, cx, cy);
      addLog(state, 'log.traderDone', 'info');
    }
  }
  state.event = null;
}

function updateBeacon(state: GameState, dt: number): void {
  if (!state.beacon.active) return;
  const power = computePower(state);
  if (!power.ok) return;
  state.beacon.timeLeft -= dt;
  if (state.beacon.timeLeft <= 0 && state.status === 'playing') {
    state.beacon.timeLeft = 0;
    state.beacon.evacuated = true;
    state.status = 'victory';
    addLog(state, 'log.evacuation', 'good');
  }
}

// ---------- needs, mood, alerts ----------

function updateNeeds(state: GameState, pawn: Pawn, dt: number): void {
  const glutton = pawn.traits.includes('glutton') ? 1.3 : 1;
  if (pawn.state !== 'sleeping') pawn.hunger -= dt * 0.62 * glutton;
  else pawn.hunger -= dt * 0.2 * glutton;
  if (pawn.state !== 'sleeping') pawn.energy -= dt * 0.34;
  pawn.hunger = Math.max(0, Math.min(100, pawn.hunger));
  pawn.energy = Math.max(0, Math.min(100, pawn.energy));
  if (pawn.hunger <= 0) pawn.hp -= dt * 1.6;
  if (pawn.state === 'downed') {
    pawn.downedTimer -= dt;
    if (pawn.downedTimer <= 0) {
      downColonist(state, pawn, true);
    }
  }
  pawn.hitFlash = Math.max(0, pawn.hitFlash - dt);
}

function comfortFor(state: GameState, pawn: Pawn): number {
  let comfort = 0;
  for (const s of structureList(state)) {
    if (!s.done) continue;
    const def = BUILDINGS[s.type];
    if (!def.comfort) continue;
    const d = distST(pawn, s);
    if (d < 6) comfort += def.comfort;
  }
  return Math.min(18, comfort);
}

function updateMood(state: GameState, pawn: Pawn): void {
  let mood = 54;
  if (pawn.traits.includes('optimist')) mood += 9;
  if (pawn.traits.includes('pessimist')) mood -= 8;
  if (pawn.hunger < 25) mood -= 14;
  else if (pawn.hunger > 70) mood += 5;
  if (pawn.energy < 20) mood -= 8;
  mood += comfortFor(state, pawn);
  if (state.raid.active) mood -= 9;
  const wounded = state.pawns.filter((p) => p.faction === 'colonist' && p.alive && p.state === 'downed').length;
  if (wounded) mood -= wounded * 6;
  if (state.beacon.active) mood += 6;
  if (state.research.unlocked.length >= 3) mood += 4;
  pawn.mood = Math.max(2, Math.min(98, mood * 0.06 + pawn.mood * 0.94));
}

function rebuildAlerts(state: GameState): void {
  const alerts: Alert[] = [];
  const alive = state.pawns.filter((p) => p.faction === 'colonist' && p.alive);
  const food = totalResource(state, 'food');
  const meals = totalResource(state, 'meal');
  if (alive.length && food + meals === 0) alerts.push({ id: 'noFood', key: 'alert.noFood', severity: 'danger' });
  else if (meals === 0 && food < 12 && dayOf(state) >= 2) alerts.push({ id: 'noMeals', key: 'alert.noMeals', severity: 'warn' });
  if (countDone(state, 'research') > 0 && !state.research.selected && state.research.unlocked.length < TECHS.length) {
    alerts.push({ id: 'noResearch', key: 'alert.noResearch', severity: 'info' });
  }
  if (state.raid.warned && !state.raid.active && state.raid.nextAt > state.time) {
    alerts.push({ id: 'raidSoon', key: 'alert.raidSoon', params: { sec: Math.round(state.raid.nextAt - state.time) }, severity: 'warn' });
  }
  if (state.raid.active) {
    const n = state.pawns.filter((p) => p.faction === 'raider' && p.alive).length;
    alerts.push({ id: 'raiders', key: 'alert.raiders', params: { n }, severity: 'danger' });
  }
  const downed = alive.filter((p) => p.state === 'downed');
  if (downed.length) {
    if (totalResource(state, 'medicine') === 0) alerts.push({ id: 'noMedicine', key: 'alert.noMedicine', severity: 'danger' });
    else alerts.push({ id: 'downed', key: 'alert.downed', params: { name: downed[0].name.split(' ')[0] }, severity: 'warn' });
  }
  const power = computePower(state);
  if (power.hasGrid && !power.ok) alerts.push({ id: 'noPower', key: 'alert.noPower', severity: 'warn' });
  if (countDone(state, 'beacon') > 0 && !state.beacon.active) {
    alerts.push({ id: 'beaconReady', key: 'alert.beaconReady', severity: 'info' });
  }
  if (state.beacon.active) {
    alerts.push({ id: 'beaconActive', key: 'alert.beaconActive', params: { sec: Math.round(state.beacon.timeLeft) }, severity: 'info' });
  }
  const avgMood = alive.length ? alive.reduce((s, p) => s + p.mood, 0) / alive.length : 60;
  if (state.weather === 'fog') alerts.push({ id: 'fog', key: 'alert.fog', severity: 'info' });
  if (alive.length >= 2 && avgMood < 34) alerts.push({ id: 'lowMood', key: 'alert.lowMood', severity: 'warn' });
  state.alerts = alerts.slice(0, 5);
}

function updateGoals(state: GameState): void {
  for (const g of state.goals) {
    if (g.done) continue;
    let current = 0;
    switch (g.id) {
      case 'research':
        current = Math.min(1, state.research.unlocked.length);
        break;
      case 'farm':
        current = countDone(state, 'farm');
        break;
      case 'bed':
        current = countDone(state, 'bed');
        break;
      case 'campfire':
        current = countDone(state, 'campfire');
        break;
      case 'bench':
        current = countDone(state, 'research');
        break;
      case 'stove':
        current = countDone(state, 'stove');
        break;
      case 'beacon':
        current = countDone(state, 'beacon');
        break;
      default:
        break;
    }
    g.current = current;
    if (current >= g.target) g.done = true;
  }
}

function updateWeather(state: GameState): void {
  if (state.time < state.weatherUntil) return;
  const r = hash2(Math.floor(state.time), Math.floor(state.seed / 7), 5);
  let w: GameState['weather'] = 'clear';
  if (r > 0.88) w = 'fog';
  else if (r > 0.7) w = 'rain';
  else if (r > 0.45) w = 'cloudy';
  state.weather = w;
  state.weatherUntil = state.time + state.dayLength * (0.45 + r * 0.7);
}

// ---------- main tick ----------

export function update(state: GameState, dtRaw: number): void {
  if (state.status !== 'playing') {
    state.effects = state.effects.filter((e) => (e.ttl -= dtRaw) > 0);
    return;
  }
  // Freeze the world while an event card is open (the UI keeps rendering).
  const dt = state.event ? 0 : Math.min(0.12, dtRaw);
  if (dt > 0) {
    const prevDay = dayOf(state);
    state.time += dt;
    const newDay = dayOf(state);
    if (newDay !== prevDay) {
      state.lastDay = newDay;
      state.stats.daysSurvived = newDay - 1;
      addLog(state, 'log.dayBreak', 'info', { day: newDay });
    }
    updateWeather(state);
  }

  assignJobs(state);
  for (const pawn of state.pawns) {
    if (!pawn.alive) continue;
    if (pawn.faction === 'colonist') {
      if (pawn.state === 'downed') {
        updateNeeds(state, pawn, dt);
        continue;
      }
      const fighting = updateColonistCombat(state, pawn, dt);
      if (!fighting) {
        updatePawnJob(state, pawn, dt);
      }
      updateNeeds(state, pawn, dt);
    } else {
      updateRaider(state, pawn, dt);
      pawn.hitFlash = Math.max(0, pawn.hitFlash - dt);
    }
  }
  updateTurrets(state, dt);
  updateRaid(state);
  updateBeacon(state, dt);
  maybeEvent(state);

  // Farm growth.
  if (dt > 0) {
    const grow = state.weather === 'rain' ? 1.3 : 1;
    for (const s of structureList(state)) {
      if (s.type === 'farm' && s.done && s.planted && s.progress < 1) {
        s.progress = Math.min(1, s.progress + (dt * grow) / 55);
      }
    }
    state.effects = state.effects.filter((e) => (e.ttl -= dt) > 0);
  }

  for (const pawn of state.pawns) {
    if (pawn.faction === 'colonist' && pawn.alive) updateMood(state, pawn);
  }

  // Clean up dead raiders from the array occasionally.
  if (state.pawns.length > 40) {
    state.pawns = state.pawns.filter((p) => p.alive || p.faction === 'colonist');
  }

  updateGoals(state);
  rebuildAlerts(state);

  // Defeat check.
  const aliveColonists = state.pawns.filter((p) => p.faction === 'colonist' && p.alive);
  if (aliveColonists.length === 0 && state.status === 'playing') {
    state.status = 'defeat';
  }
}
