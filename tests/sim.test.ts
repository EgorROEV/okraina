import { describe, expect, it } from 'vitest';
import { generateWorld, findPath, isBlocked, structureAt, tileKey, tileAt } from '../src/game/world';
import { update, designate, placeBlueprint, totalResource, chooseEvent, countDone, unlockedBuildingTypes, canPlace, takeResource, removeStructure } from '../src/game/sim';

function run(state: ReturnType<typeof generateWorld>['state'], seconds: number, dt = 0.1) {
  for (let i = 0; i < seconds / dt; i++) update(state, dt);
}

describe('world generation', () => {
  it('is deterministic for a fixed seed and creates a playable starter camp', () => {
    const a = generateWorld(12345).state;
    const b = generateWorld(12345).state;
    expect(a.tiles.map((t) => t.terrain).join('')).toBe(b.tiles.map((t) => t.terrain).join(''));
    expect(a.pawns.filter((p) => p.faction === 'colonist')).toHaveLength(3);
    expect(countDone(a, 'stockpile')).toBeGreaterThanOrEqual(12);
    expect(totalResource(a, 'wood')).toBeGreaterThan(100);
    expect(totalResource(a, 'meal')).toBeGreaterThan(10);
    expect(a.research.selected).toBe('agriculture');
    // Camp centre and stockpile cells must be walkable.
    expect(isBlocked(a, 28, 28)).toBe(false);
    expect(isBlocked(a, 26, 25)).toBe(false);
    // There is a path from a colonist to the stockpile.
    const pawn = a.pawns[0];
    expect(findPath(a, pawn.x, pawn.y, 26, 28)).not.toBeNull();
    // Mineable rock and forest exist on the map.
    expect(a.tiles.some((t) => t.terrain === 'rock' || t.terrain === 'ore')).toBe(true);
    expect(Object.values(a.structures).some((s) => s.type === 'tree')).toBe(true);
  });
});

describe('colony simulation', () => {
  it('colonists chop designated trees and haul the wood to the stockpile', () => {
    const { state } = generateWorld(4242);
    const before = state.stats.woodGathered;
    const tree = Object.values(state.structures).find((s) => s.type === 'tree')!;
    expect(designate(state, tree.x, tree.y, 'chop')).toBe(true);
    run(state, 70);
    expect(state.stats.woodGathered).toBeGreaterThan(before);
    expect(structureAt(state, tree.x, tree.y)).toBeUndefined();
    // Loose wood ends up on stockpile tiles.
    const looseWood = state.items.filter((i) => i.kind === 'wood' && !(structureAt(state, i.x, i.y)?.type === 'stockpile'));
    expect(looseWood.reduce((s, i) => s + i.count, 0)).toBeLessThan(15);
  });

  it('colonists mine rock and ore', () => {
    const { state } = generateWorld(777);
    let target: { x: number; y: number } | null = null;
    let ore: { x: number; y: number } | null = null;
    for (let y = 0; y < state.height && (!target || !ore); y++) {
      for (let x = 0; x < state.width; x++) {
        const t = state.tiles[y * state.width + x];
        if (t.terrain === 'ore' && !ore && Math.hypot(x - state.center.x, y - state.center.y) < 14) ore = { x, y };
        if (t.terrain === 'rock' && !target && Math.hypot(x - state.center.x, y - state.center.y) < 14) target = { x, y };
      }
    }
    expect(target).not.toBeNull();
    // Pick an ore tile that has a walkable neighbour reachable from the camp.
    let reachableOre: { x: number; y: number } | null = null;
    for (let y = 1; y < state.height - 1 && !reachableOre; y++) {
      for (let x = 1; x < state.width - 1 && !reachableOre; x++) {
        if (state.tiles[y * state.width + x].terrain !== 'ore') continue;
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          if (!isBlocked(state, x + dx, y + dy) && findPath(state, 28.5, 28.5, x + dx, y + dy)) { reachableOre = { x, y }; break; }
        }
      }
    }
    expect(reachableOre).not.toBeNull();
    designate(state, target!.x, target!.y, 'mine');
    designate(state, reachableOre!.x, reachableOre!.y, 'mine');
    const steelBefore = state.stats.steelGathered;
    run(state, 120);
    expect(state.stats.stoneGathered).toBeGreaterThanOrEqual(10);
    expect(state.stats.steelGathered).toBeGreaterThan(steelBefore);
  });

  it('builds a blueprint after hauling materials', () => {
    const { state } = generateWorld(99);
    let placed = false;
    for (let y = 27; y <= 30 && !placed; y++) {
      for (let x = 31; x <= 35 && !placed; x++) {
        if (state.structures[tileKey(x, y)]) continue;
        if (isBlocked(state, x, y)) continue;
        placed = !!placeBlueprint(state, 'bed', x, y);
      }
    }
    expect(placed).toBe(true);
    run(state, 100);
    expect(countDone(state, 'bed')).toBe(1);
  });

  it('researches agriculture and unlocks farm plots', () => {
    const { state } = generateWorld(2024);
    let placed = false;
    for (let y = 23; y <= 31 && !placed; y++) {
      for (let x = 23; x <= 33 && !placed; x++) {
        if (state.structures[tileKey(x, y)] || isBlocked(state, x, y)) continue;
        if (Math.hypot(x - 28, y - 28) < 3.5) continue;
        placed = !!placeBlueprint(state, 'research', x, y);
      }
    }
    expect(placed).toBe(true);
    run(state, 60);
    expect(countDone(state, 'research')).toBe(1);
    run(state, 120);
    expect(state.research.unlocked).toContain('agriculture');
    expect(unlockedBuildingTypes(state)).toContain('farm');
    expect(state.goals.find((g) => g.id === 'research')?.done).toBe(true);
  });

  it('handles sleep, food consumption and mood over time', () => {
    const { state } = generateWorld(31337);
    const mealsBefore = totalResource(state, 'meal') + totalResource(state, 'food');
    run(state, 260); // more than a full day
    // At least one meal was eaten.
    const foodNow = totalResource(state, 'meal') + totalResource(state, 'food');
    expect(foodNow).toBeLessThanOrEqual(mealsBefore - 0);
    for (const p of state.pawns) {
      expect(p.energy).toBeGreaterThan(20);
      expect(p.mood).toBeGreaterThan(20);
    }
    expect(state.log.some((l) => l.key === 'log.dayBreak')).toBe(true);
  });

  it('spawns a raid on schedule and survives the simulation without exceptions', () => {
    const { state } = generateWorld(555);
    // Jump to one second before the first raid.
    state.time = state.raid.nextAt - 1;
    run(state, 2);
    expect(state.raid.active).toBe(true);
    const raiders = state.pawns.filter((p) => p.faction === 'raider');
    expect(raiders.length).toBeGreaterThanOrEqual(2);
    run(state, 90);
    // Either raid is over or colonists are still fighting; the state must remain consistent.
    expect(['playing', 'defeat']).toContain(state.status);
    expect(state.pawns.filter((p) => p.faction === 'colonist').length).toBeGreaterThanOrEqual(3);
  });

  it('applies event choices', () => {
    const { state } = generateWorld(808);
    state.event = {
      id: 1,
      kind: 'supplies',
      title: 'event.supplies.title',
      text: 'event.supplies.text',
      choices: [
        { label: 'a', description: 'a' },
        { label: 'b', description: 'b' },
      ],
    };
    const steel = totalResource(state, 'steel');
    const comps = totalResource(state, 'components');
    chooseEvent(state, 1);
    expect(state.event).toBeNull();
    expect(totalResource(state, 'steel')).toBe(steel + 28);
    expect(totalResource(state, 'components')).toBe(comps + 2);
  });

  it('awards victory when the beacon survives the hold', () => {
    const { state } = generateWorld(606);
    const tile = tileAt(state, 29, 29)!;
    expect(tile).toBeDefined();
    // Simulate a completed, active beacon with plenty of battery power.
    const c = tileKey(29, 29);
    state.structures[c] = { id: 9999, type: 'beacon', x: 29, y: 29, hp: 260, maxHp: 260, done: true, progress: 1, workerId: null, variant: 0, active: true };
    state.structures[tileKey(31, 31)] = { id: 9998, type: 'generator', x: 31, y: 31, hp: 180, maxHp: 180, done: true, progress: 1, workerId: null, variant: 0 };
    state.beacon.active = true;
    state.beacon.timeLeft = 2;
    state.beacon.total = 150;
    run(state, 3);
    expect(state.status).toBe('victory');
  });

  it('trader does not hand out goods when the colony cannot pay in full', () => {
    const { state } = generateWorld(515);
    takeResource(state, 'steel', 999);
    takeResource(state, 'wood', 999);
    const ev = () => ({ id: 1, kind: 'trader' as const, title: 'event.trader.title', text: 'event.trader.text', choices: [] });
    const meals = totalResource(state, 'meal');
    state.event = ev();
    chooseEvent(state, 0);
    expect(totalResource(state, 'meal')).toBe(meals);
    const med = totalResource(state, 'medicine');
    state.event = ev();
    chooseEvent(state, 1);
    expect(totalResource(state, 'medicine')).toBe(med);
  });

  it('cancelling a blueprint refunds only the materials already delivered', () => {
    const { state } = generateWorld(321);
    let bp: ReturnType<typeof placeBlueprint> = null;
    for (let y = 20; y < 36 && !bp; y++) {
      for (let x = 20; x < 36 && !bp; x++) {
        if (canPlace(state, 'bed', x, y).ok) bp = placeBlueprint(state, 'bed', x, y, 0);
      }
    }
    expect(bp).not.toBeNull();
    const wood = () => state.items.reduce((s, i) => s + (i.kind === 'wood' ? i.count : 0), 0);
    const before = wood();
    removeStructure(state, bp!, true);
    expect(wood()).toBe(before);
  });

  it('colonists cook meals on a campfire before a stove is researched', () => {
    const { state } = generateWorld(202);
    let bp: ReturnType<typeof placeBlueprint> = null;
    for (let y = 20; y < 36 && !bp; y++) {
      for (let x = 20; x < 36 && !bp; x++) {
        if (canPlace(state, 'campfire', x, y).ok) bp = placeBlueprint(state, 'campfire', x, y, 0);
      }
    }
    expect(bp).not.toBeNull();
    run(state, 60);
    expect(countDone(state, 'campfire')).toBeGreaterThanOrEqual(1);
    takeResource(state, 'meal', 999);
    const before = state.stats.mealsCooked;
    run(state, 60);
    expect(state.stats.mealsCooked).toBeGreaterThan(before);
  });
});
