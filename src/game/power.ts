import { BUILDINGS } from './data';
import type { GameState } from './types';

export interface PowerInfo {
  produced: number;
  used: number;
  stored: number;
  capacity: number;
  ok: boolean;
  hasGrid: boolean;
}

export function weatherWindFactor(weather: GameState['weather']): number {
  switch (weather) {
    case 'rain':
      return 0.55;
    case 'fog':
      return 0.4;
    case 'cloudy':
      return 0.8;
    default:
      return 1;
  }
}

/** Shared power-grid calculation used by the simulation, HUD and renderer. */
export function computePower(state: GameState): PowerInfo {
  let produced = 0;
  let used = 0;
  let capacity = 0;
  let stored = 0;
  const wind = weatherWindFactor(state.weather);
  const hour = ((state.time % state.dayLength) / state.dayLength) * 24;
  const dark = hour >= 19.5 || hour < 6 || state.weather === 'rain' || state.weather === 'fog';
  for (const s of Object.values(state.structures)) {
    if (!s.done) continue;
    const def = BUILDINGS[s.type];
    if (def.powerGen) produced += def.powerGen * wind;
    if (def.powerCap) {
      capacity += def.powerCap;
      stored += def.powerCap * Math.max(0, Math.min(1, s.progress));
    }
    if (s.type === 'lamp' && dark) used += def.powerUse ?? 0;
    if (s.type === 'turret') used += def.powerUse ?? 0;
    if (s.type === 'beacon' && s.active) used += def.powerUse ?? 0;
    if (s.type === 'medical_bed') used += def.powerUse ?? 0;
  }
  const discharge = Math.min(stored, 10);
  return {
    produced,
    used,
    stored,
    capacity,
    ok: produced + discharge + 0.001 >= used,
    hasGrid: produced > 0 || capacity > 0,
  };
}
