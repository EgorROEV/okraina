import type { CameraState, GameState, ObjectType, ToolType } from './types';

export interface RenderOptions {
  /** Real time in milliseconds for ambient animation. */
  now: number;
  camera: CameraState;
  viewW: number;
  viewH: number;
  dpr: number;
  selectedPawnId: number | null;
  selectedTile: { x: number; y: number } | null;
  hoverTile: { x: number; y: number } | null;
  tool: ToolType;
  buildType: ObjectType | null;
  placementValid: boolean;
  showGrid: boolean;
  /** Dim the scene slightly when a modal is open. */
  paused: boolean;
}

/** Contract implemented by src/game/renderer.ts. */
export interface GameRenderer {
  resize(viewW: number, viewH: number, dpr: number): void;
  render(state: GameState, opts: RenderOptions): void;
}
