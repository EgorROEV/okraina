import { TILE } from './data';
import type { GameState, ObjectType, Terrain } from './types';

export const SPR_W = 80;
export const SPR_H = 96;
export const BASE_Y = 86;

type C2D = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function rr(c: C2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.lineTo(x + w - rad, y);
  c.quadraticCurveTo(x + w, y, x + w, y + rad);
  c.lineTo(x + w, y + h - rad);
  c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  c.lineTo(x + rad, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - rad);
  c.lineTo(x, y + rad);
  c.quadraticCurveTo(x, y, x + rad, y);
  c.closePath();
}

export function h2(x: number, y: number, s = 0): number {
  let n = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function shadow(c: C2D, x: number, y: number, rx: number, ry: number, a = 0.28): void {
  c.save();
  c.fillStyle = `rgba(6,12,10,${a})`;
  c.filter = 'blur(2px)';
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

const TERRAIN_BASE: Record<Terrain, string[]> = {
  grass: ['#557a45', '#4e7441', '#5d8148', '#52773f'],
  soil: ['#6c5338', '#735a3d', '#654d34'],
  dirt: ['#7d6b51', '#76644b', '#857257'],
  sand: ['#bca878', '#b5a070', '#c2ae80'],
  gravel: ['#828078', '#797770', '#8a8780'],
  rock: ['#5c6562', '#59625f', '#606966'],
  ore: ['#586460', '#55615d', '#5c6863'],
  water: ['#1d4d5a', '#1b4854', '#20525f'],
};

function grassTile(c: C2D, x: number, y: number, base: string, seed: number): void {
  c.fillStyle = base;
  c.fillRect(x, y, TILE, TILE);
  for (let i = 0; i < 9; i++) {
    const px = x + h2(x + i, y, seed) * TILE;
    const py = y + h2(x, y + i, seed + 1) * TILE;
    c.strokeStyle = h2(i, x + y, seed + 2) > 0.5 ? 'rgba(160,196,120,0.42)' : 'rgba(38,74,42,0.5)';
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(px + (h2(i, i, seed) - 0.5) * 5, py - 3 - h2(i, x, seed + 3) * 4);
    c.stroke();
  }
  if (h2(x, y, seed + 9) > 0.9) {
    c.fillStyle = h2(x, y, seed + 10) > 0.5 ? '#f2d37a' : '#e8e2c8';
    c.beginPath();
    c.arc(x + 10 + h2(x, y, seed + 11) * 20, y + 10 + h2(y, x, seed + 12) * 20, 1.8, 0, Math.PI * 2);
    c.fill();
  }
}

function soilTile(c: C2D, x: number, y: number, base: string, seed: number): void {
  c.fillStyle = base;
  c.fillRect(x, y, TILE, TILE);
  for (let i = 0; i < 4; i++) {
    const ly = y + i * 10 + 3 + h2(x, y + i, seed) * 2;
    c.strokeStyle = 'rgba(45,30,18,0.28)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x + 2, ly);
    c.lineTo(x + TILE - 2, ly + (h2(x + i, y, seed) - 0.5) * 2);
    c.stroke();
    c.strokeStyle = 'rgba(160,125,80,0.2)';
    c.beginPath();
    c.moveTo(x + 2, ly + 2.5);
    c.lineTo(x + TILE - 2, ly + 2.5);
    c.stroke();
  }
}

function speckTile(c: C2D, x: number, y: number, base: string, seed: number, speck: string, count = 10): void {
  c.fillStyle = base;
  c.fillRect(x, y, TILE, TILE);
  c.fillStyle = speck;
  for (let i = 0; i < count; i++) {
    const px = x + h2(x + i, y, seed) * TILE;
    const py = y + h2(x, y + i, seed + 1) * TILE;
    c.globalAlpha = 0.25 + h2(i, x + y, seed + 4) * 0.3;
    c.beginPath();
    c.ellipse(px, py, 1 + h2(x, i, seed + 5) * 2.2, 0.8 + h2(y, i, seed + 6) * 1.4, h2(i, i, seed) * 3, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
}

function rockTile(c: C2D, x: number, y: number, base: string, seed: number, ore: boolean): void {
  c.fillStyle = base;
  c.fillRect(x, y, TILE, TILE);
  const v = Math.floor(h2(x, y, seed) * 4);
  const p1 = h2(x, y, seed + 1);
  c.fillStyle = 'rgba(28,36,34,0.55)';
  c.fillRect(x, y + TILE - 3, TILE, 3);
  c.fillRect(x + TILE - 3, y, 3, TILE);
  c.fillStyle = 'rgba(168,180,174,0.3)';
  c.beginPath();
  c.moveTo(x + 2, y + 3 + p1 * 5);
  c.lineTo(x + 14 + p1 * 8, y + 1);
  c.lineTo(x + 26 + p1 * 4, y + 6);
  c.lineTo(x + 18, y + 14);
  c.lineTo(x + 5, y + 12 + p1 * 4);
  c.closePath();
  c.fill();
  c.fillStyle = 'rgba(40,50,48,0.5)';
  c.beginPath();
  c.moveTo(x + 22, y + 16);
  c.lineTo(x + 36, y + 12);
  c.lineTo(x + TILE - 3, y + 24 + p1 * 6);
  c.lineTo(x + 28, y + TILE - 4);
  c.lineTo(x + 12, y + 28);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(18,24,22,0.55)';
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(x + 18, y + 3);
  c.lineTo(x + 22 + p1 * 5, y + 15);
  c.lineTo(x + 15, y + 25 + p1 * 6);
  c.lineTo(x + 21, y + TILE - 3);
  c.stroke();
  c.beginPath();
  c.moveTo(x + 22 + p1 * 5, y + 15);
  c.lineTo(x + 35, y + 20);
  c.stroke();
  if (v === 1) {
    c.fillStyle = 'rgba(120,136,128,0.35)';
    rr(c, x + 8, y + 25, 10, 6, 2);
    c.fill();
  }
  if (ore) {
    for (let i = 0; i < 4; i++) {
      const ox = x + 8 + h2(x + i, y, seed + 20) * 24;
      const oy = y + 8 + h2(x, y + i, seed + 21) * 24;
      c.fillStyle = '#e7b45a';
      c.beginPath();
      c.moveTo(ox - 3.5, oy);
      c.lineTo(ox, oy - 3.5);
      c.lineTo(ox + 3.5, oy + 0.5);
      c.lineTo(ox, oy + 3);
      c.closePath();
      c.fill();
      c.fillStyle = 'rgba(255,240,190,0.85)';
      c.fillRect(ox - 1.2, oy - 1.6, 1.8, 1.8);
    }
  }
}

export function buildTerrainCanvas(state: GameState, seed: number): HTMLCanvasElement {
  const cv = makeCanvas(state.width * TILE, state.height * TILE);
  const c = cv.getContext('2d')!;
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const tile = state.tiles[y * state.width + x];
      const px = x * TILE;
      const py = y * TILE;
      const pal = TERRAIN_BASE[tile.terrain];
      const base = pal[Math.floor(h2(x, y, seed + 1) * pal.length)];
      if (tile.terrain === 'grass') {
        grassTile(c, px, py, base, seed + 7);
        if (h2(x, y, seed + 31) > 0.76) {
          c.fillStyle = 'rgba(112,146,80,0.35)';
          c.beginPath();
          c.ellipse(px + 8 + h2(x, y, seed + 32) * 24, py + 8 + h2(y, x, seed + 33) * 24, 9, 5, 0, 0, Math.PI * 2);
          c.fill();
        }
      } else if (tile.terrain === 'soil') soilTile(c, px, py, base, seed + 3);
      else if (tile.terrain === 'dirt') speckTile(c, px, py, base, seed + 4, '#5d4d38', 9);
      else if (tile.terrain === 'sand') speckTile(c, px, py, base, seed + 5, '#8e7b55', 11);
      else if (tile.terrain === 'gravel') speckTile(c, px, py, base, seed + 6, '#5d5b55', 16);
      else if (tile.terrain === 'rock') rockTile(c, px, py, base, seed + 8, false);
      else if (tile.terrain === 'ore') rockTile(c, px, py, base, seed + 9, true);
      else if (tile.terrain === 'water') {
        c.fillStyle = base;
        c.fillRect(px, py, TILE, TILE);
        c.fillStyle = 'rgba(10,30,40,0.25)';
        c.beginPath();
        c.ellipse(px + 12 + h2(x, y, seed) * 16, py + 14 + h2(y, x, seed) * 14, 14, 8, 0.4, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  // Soft edge between land and water/sand.
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const t = state.tiles[y * state.width + x].terrain;
      if (t === 'water') {
        c.fillStyle = 'rgba(190,220,210,0.22)';
        const px = x * TILE;
        const py = y * TILE;
        const land = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < state.width && ny < state.height && state.tiles[ny * state.width + nx].terrain !== 'water';
        if (land(x, y - 1)) c.fillRect(px, py, TILE, 2.5);
        if (land(x, y + 1)) c.fillRect(px, py + TILE - 2.5, TILE, 2.5);
        if (land(x - 1, y)) c.fillRect(px, py, 2.5, TILE);
        if (land(x + 1, y)) c.fillRect(px + TILE - 2.5, py, 2.5, TILE);
      }
    }
  }
  return cv;
}

type Painter = (c: C2D, v: number) => void;

function planks(c: C2D, x: number, y: number, w: number, h: number, n: number, base: string, line: string): void {
  c.fillStyle = base;
  c.fillRect(x, y, w, h);
  c.strokeStyle = line;
  c.lineWidth = 1;
  for (let i = 1; i < n; i++) {
    c.beginPath();
    c.moveTo(x + (w / n) * i, y);
    c.lineTo(x + (w / n) * i, y + h);
    c.stroke();
  }
}

const PAINTERS: Partial<Record<ObjectType, Painter>> = {
  tree: (c, v) => {
    shadow(c, 43, 86, 21, 7, 0.34);
    c.fillStyle = '#5d4029';
    rr(c, 36, 54, 9, 32, 3);
    c.fill();
    c.fillStyle = 'rgba(180,128,80,0.45)';
    rr(c, 37, 56, 3, 26, 1.5);
    c.fill();
    const pine = v % 2 === 0;
    if (pine) {
      const layers = [
        ['#1f4a3f', 58, 23],
        ['#2a5d4b', 44, 20],
        ['#356f57', 30, 16],
      ] as const;
      layers.forEach(([col, cy, r], i) => {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(40, cy - r - 4);
        c.lineTo(40 + r, cy + r * 0.72);
        c.lineTo(40 - r, cy + r * 0.72);
        c.closePath();
        c.fill();
        c.fillStyle = 'rgba(150,205,150,0.18)';
        c.beginPath();
        c.moveTo(40, cy - r - 4);
        c.lineTo(40 + r * 0.2, cy + r * 0.6);
        c.lineTo(40 - r * 0.6, cy + r * 0.6);
        c.closePath();
        c.fill();
        if (i === 1) c.fillStyle = 'rgba(0,0,0,0.12)';
      });
      c.fillStyle = '#24604f';
      c.beginPath();
      c.arc(40, 20, 9, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(190,230,170,0.22)';
      c.beginPath();
      c.arc(35, 24, 5, 0, Math.PI * 2);
      c.fill();
    } else {
      const blobs = [
        [26, 52, 18, '#2f5c45'],
        [54, 50, 19, '#2b5440'],
        [40, 37, 22, '#3a6d50'],
        [32, 36, 12, '#4b8060'],
        [50, 58, 15, '#27503d'],
        [40, 55, 16, '#35674c'],
      ] as const;
      for (const [x, y, r, col] of blobs) {
        c.fillStyle = col;
        c.beginPath();
        c.arc(x + (v - 2) * 0.8, y, r, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = 'rgba(180,220,150,0.28)';
      c.beginPath();
      c.arc(34, 34, 8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(200,230,160,0.22)';
      c.beginPath();
      c.arc(48, 28, 5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(10,25,20,0.2)';
      c.beginPath();
      c.arc(48, 62, 14, 0, Math.PI * 2);
      c.fill();
    }
  },
  bush: (c, v) => {
    shadow(c, 42, 84, 17, 6, 0.3);
    const blobs = [
      [30, 72, 13, '#3c6a41'],
      [50, 72, 14, '#35603b'],
      [40, 63, 16, '#44784b'],
      [35, 64, 9, '#588f5c'],
    ] as const;
    for (const [x, y, r, col] of blobs) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(x + (v - 1) * 1.5, y, r, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#d75a4a';
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.arc(27 + h2(i, v, 5) * 28, 60 + h2(v, i, 6) * 18, 2.3, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,200,170,0.6)';
      c.beginPath();
      c.arc(26.4 + h2(i, v, 5) * 28, 59.2 + h2(v, i, 6) * 18, 0.8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#d75a4a';
    }
  },
  herb: (c, _v) => {
    shadow(c, 40, 85, 13, 4, 0.24);
    for (let i = 0; i < 5; i++) {
      const bx = 28 + i * 6;
      const top = 62 + (i % 2) * 6;
      c.strokeStyle = '#6f9d62';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(40 + (i - 2) * 3, 85);
      c.quadraticCurveTo(bx, 76, bx, top);
      c.stroke();
      c.fillStyle = '#86b874';
      c.beginPath();
      c.ellipse(bx - 3, top + 8, 4.5, 2.4, -0.6, 0, Math.PI * 2);
      c.ellipse(bx + 3, top + 11, 4.5, 2.4, 0.6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f2d06b';
      c.beginPath();
      c.arc(bx, top, 3, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff1b8';
      c.beginPath();
      c.arc(bx - 0.8, top - 0.8, 1.2, 0, Math.PI * 2);
      c.fill();
    }
  },
  wall_wood: (c, v) => {
    shadow(c, 45, 86, 24, 6, 0.32);
    planks(c, 20, 64, 40, 20, 5, '#70492b', 'rgba(40,24,12,0.55)');
    planks(c, 20, 42, 40, 22, 5, v % 2 ? '#b17a46' : '#a56f3d', 'rgba(60,36,18,0.55)');
    c.fillStyle = 'rgba(255,220,160,0.24)';
    c.fillRect(21, 43, 38, 3);
    c.fillStyle = '#8b5e37';
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      c.arc(22 + i * 9, 64, 4, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(50,30,15,0.6)';
      c.lineWidth = 1;
      c.beginPath();
      c.arc(22 + i * 9, 64, 2, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = 'rgba(20,14,10,0.35)';
    c.fillRect(20, 66, 40, 2);
  },
  wall_stone: (c, v) => {
    shadow(c, 45, 86, 24, 6, 0.34);
    c.fillStyle = '#5d625f';
    c.fillRect(20, 62, 40, 22);
    c.fillStyle = v % 2 ? '#969b95' : '#8c928d';
    c.fillRect(20, 42, 40, 22);
    c.strokeStyle = 'rgba(40,46,44,0.65)';
    c.lineWidth = 1.3;
    for (let r = 0; r < 2; r++) {
      c.beginPath();
      c.moveTo(20, 53 + r * 11 - (r ? 11 : 0) + (r ? 0 : 0));
      c.moveTo(20, 53);
      c.lineTo(60, 53);
      c.stroke();
    }
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.moveTo(26 + i * 10, 42 + (i % 2) * 11);
      c.lineTo(26 + i * 10, 53 + (i % 2) * 11 - 11 + 11);
      c.stroke();
    }
    c.strokeStyle = 'rgba(35,40,38,0.5)';
    c.beginPath();
    c.moveTo(26, 64);
    c.lineTo(26, 84);
    c.moveTo(37, 64);
    c.lineTo(37, 84);
    c.moveTo(48, 64);
    c.lineTo(48, 84);
    c.moveTo(20, 73);
    c.lineTo(60, 74);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.2)';
    c.fillRect(21, 43, 38, 2.5);
    c.fillStyle = 'rgba(15,20,18,0.3)';
    c.fillRect(20, 65, 40, 2);
  },
  door_wood: (c) => {
    shadow(c, 44, 86, 22, 5, 0.24);
    c.fillStyle = '#6c5238';
    c.fillRect(22, 60, 36, 26);
    c.fillStyle = '#8a7a64';
    c.fillRect(25, 64, 30, 22);
    planks(c, 26, 46, 28, 38, 4, '#9b693d', 'rgba(50,30,15,0.5)');
    c.strokeStyle = '#3b3028';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(27, 54);
    c.lineTo(53, 54);
    c.moveTo(27, 74);
    c.lineTo(53, 74);
    c.stroke();
    c.fillStyle = '#e7b45a';
    c.beginPath();
    c.arc(49, 66, 3, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,225,170,0.2)';
    c.fillRect(27, 48, 26, 3);
  },
  sandbag: (c, v) => {
    shadow(c, 42, 86, 22, 6, 0.28);
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 3 - row; i++) {
        const bx = 23 + i * 12 + row * 6;
        const by = 68 + row * 9 + (v % 2) * 1;
        c.fillStyle = row ? '#9d8b67' : '#b3a07a';
        rr(c, bx, by, 15, 11, 5);
        c.fill();
        c.strokeStyle = 'rgba(60,48,30,0.45)';
        c.lineWidth = 1;
        c.stroke();
        c.fillStyle = 'rgba(255,240,210,0.22)';
        rr(c, bx + 2, by + 1.5, 9, 2.5, 1.5);
        c.fill();
      }
    }
  },
  bed: (c) => {
    shadow(c, 42, 85, 20, 5, 0.24);
    c.fillStyle = '#6d4729';
    rr(c, 22, 54, 36, 30, 4);
    c.fill();
    c.fillStyle = '#e9e1cf';
    rr(c, 25, 57, 30, 24, 3);
    c.fill();
    c.fillStyle = '#f8f3e7';
    rr(c, 27, 58, 14, 8, 3);
    c.fill();
    c.fillStyle = '#3f8078';
    rr(c, 25, 69, 30, 12, 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.16)';
    rr(c, 27, 70, 26, 2.5, 1);
    c.fill();
    c.fillStyle = 'rgba(20,15,10,0.3)';
    c.fillRect(22, 62, 2, 20);
  },
  medical_bed: (c) => {
    shadow(c, 42, 85, 20, 5, 0.24);
    c.fillStyle = '#366d6b';
    rr(c, 22, 54, 36, 30, 4);
    c.fill();
    c.fillStyle = '#f2f5f0';
    rr(c, 25, 57, 30, 24, 3);
    c.fill();
    c.fillStyle = '#dbe9e5';
    rr(c, 27, 58, 13, 8, 3);
    c.fill();
    c.fillStyle = '#ffffff';
    rr(c, 25, 69, 30, 12, 2);
    c.fill();
    c.fillStyle = '#d5544b';
    c.fillRect(38, 70.5, 4, 9);
    c.fillRect(35.5, 73, 9, 4);
  },
  campfire: (c) => {
    shadow(c, 42, 85, 17, 5, 0.24);
    c.strokeStyle = '#5b4a3c';
    c.lineWidth = 6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(28, 80);
    c.lineTo(54, 72);
    c.moveTo(28, 72);
    c.lineTo(54, 80);
    c.stroke();
    c.lineCap = 'butt';
    c.strokeStyle = '#7b6655';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(30, 79);
    c.lineTo(52, 72);
    c.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sx = 41 + Math.cos(a) * 15;
      const sy = 82 + Math.sin(a) * 7;
      c.fillStyle = i % 2 ? '#8f918b' : '#757872';
      c.beginPath();
      c.ellipse(sx, sy, 5, 4, a, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.2)';
      c.beginPath();
      c.ellipse(sx - 1, sy - 1.2, 2, 1.2, a, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = 'rgba(255,140,60,0.5)';
    c.beginPath();
    c.ellipse(41, 80, 10, 5, 0, 0, Math.PI * 2);
    c.fill();
  },
  stove: (c) => {
    shadow(c, 42, 86, 20, 5, 0.3);
    c.fillStyle = '#3f4747';
    c.fillRect(36, 36, 6, 20);
    c.fillStyle = 'rgba(255,255,255,0.12)';
    c.fillRect(37, 36, 2, 20);
    c.fillStyle = '#555f5e';
    rr(c, 23, 48, 34, 36, 4);
    c.fill();
    c.fillStyle = '#6b7674';
    rr(c, 23, 48, 34, 9, 4);
    c.fill();
    c.fillStyle = '#2f3636';
    for (const bx of [32, 48]) {
      c.beginPath();
      c.ellipse(bx, 52, 6.5, 2.8, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#1c2222';
    rr(c, 29, 64, 22, 13, 3);
    c.fill();
    c.fillStyle = 'rgba(255,150,70,0.9)';
    rr(c, 31, 66, 18, 9, 2);
    c.fill();
    c.fillStyle = 'rgba(255,225,160,0.9)';
    rr(c, 34, 69, 7, 3, 1.5);
    c.fill();
    c.fillStyle = '#367d7a';
    c.fillRect(26, 61, 28, 2.5);
  },
  research: (c) => {
    shadow(c, 42, 86, 23, 5, 0.28);
    c.fillStyle = '#6d4729';
    c.fillRect(23, 70, 3, 15);
    c.fillRect(54, 70, 3, 15);
    planks(c, 19, 56, 42, 16, 6, '#9c6b3f', 'rgba(50,30,15,0.45)');
    c.fillStyle = 'rgba(255,225,170,0.2)';
    c.fillRect(20, 57, 40, 2.5);
    c.fillStyle = '#d9e9ef';
    c.save();
    c.translate(30, 54);
    c.rotate(-0.12);
    c.fillRect(-8, -4, 16, 9);
    c.fillStyle = '#7fb8ce';
    c.fillRect(-6, -2, 9, 1.5);
    c.fillRect(-6, 1, 6, 1.5);
    c.restore();
    c.fillStyle = '#cfd8da';
    c.fillRect(48, 40, 4, 16);
    c.beginPath();
    c.arc(50, 38, 5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#7ad6b2';
    c.beginPath();
    c.arc(50, 38, 2.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#e6e0d0';
    c.beginPath();
    c.moveTo(35, 52);
    c.lineTo(43, 52);
    c.lineTo(45, 42);
    c.lineTo(33, 42);
    c.closePath();
    c.fill();
    c.fillStyle = '#6dc09d';
    c.beginPath();
    c.moveTo(35, 49);
    c.lineTo(43, 49);
    c.lineTo(44, 43);
    c.lineTo(34, 43);
    c.closePath();
    c.fill();
    c.fillStyle = '#c85a54';
    c.fillRect(22, 50, 9, 5);
    c.fillStyle = '#e0b45a';
    c.fillRect(22, 46, 9, 4);
  },
  workbench: (c) => {
    shadow(c, 42, 86, 24, 5, 0.28);
    c.fillStyle = '#5e3e24';
    c.fillRect(21, 70, 4, 15);
    c.fillRect(56, 70, 4, 15);
    planks(c, 18, 55, 44, 16, 7, '#8c6038', 'rgba(45,28,14,0.5)');
    c.fillStyle = 'rgba(255,220,160,0.22)';
    c.fillRect(19, 56, 42, 2.5);
    c.fillStyle = '#9aa4a3';
    rr(c, 24, 47, 10, 8, 2);
    c.fill();
    c.fillStyle = '#c7d0cf';
    c.beginPath();
    c.arc(45, 48, 6, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#586261';
    c.beginPath();
    c.arc(45, 48, 2.4, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#7a5230';
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(52, 55);
    c.lineTo(58, 43);
    c.stroke();
    c.strokeStyle = '#9aa4a3';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(54, 49);
    c.lineTo(59, 41);
    c.stroke();
    c.lineCap = 'butt';
  },
  table: (c) => {
    shadow(c, 42, 84, 22, 5, 0.24);
    c.fillStyle = '#5e3e24';
    c.fillRect(24, 70, 4, 12);
    c.fillRect(54, 70, 4, 12);
    planks(c, 20, 54, 40, 18, 6, '#a37344', 'rgba(55,34,16,0.45)');
    c.fillStyle = 'rgba(255,225,170,0.25)';
    c.fillRect(21, 55, 38, 3);
    c.fillStyle = '#ece4d2';
    c.beginPath();
    c.ellipse(31, 59, 6, 3.2, 0, 0, Math.PI * 2);
    c.ellipse(49, 62, 6, 3.2, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#d99a4e';
    c.beginPath();
    c.ellipse(31, 58.6, 3.2, 1.6, 0, 0, Math.PI * 2);
    c.ellipse(49, 61.6, 3.2, 1.6, 0, 0, Math.PI * 2);
    c.fill();
  },
  chair: (c) => {
    shadow(c, 41, 85, 12, 4, 0.22);
    planks(c, 30, 62, 20, 9, 3, '#9a6a3d', 'rgba(50,30,15,0.45)');
    c.fillStyle = '#7b5230';
    c.fillRect(31, 58, 3, 10);
    c.fillRect(46, 58, 3, 10);
    c.fillRect(30, 71, 3, 11);
    c.fillRect(47, 71, 3, 11);
    c.fillStyle = '#8a5e36';
    rr(c, 30, 46, 20, 12, 4);
    c.fill();
    c.fillStyle = 'rgba(255,220,160,0.2)';
    rr(c, 32, 47, 16, 3, 2);
    c.fill();
  },
  lamp: (c) => {
    shadow(c, 43, 85, 8, 3, 0.25);
    c.fillStyle = '#404b4a';
    c.fillRect(38, 46, 5, 38);
    c.fillStyle = '#586563';
    c.fillRect(38.5, 47, 2, 36);
    c.fillStyle = '#2f3837';
    rr(c, 32, 74, 16, 8, 3);
    c.fill();
    c.fillStyle = '#3c4746';
    rr(c, 31, 30, 19, 5, 2);
    c.fill();
    c.fillStyle = '#ffd98a';
    rr(c, 33, 34, 15, 13, 3);
    c.fill();
    c.fillStyle = 'rgba(255,255,240,0.85)';
    rr(c, 36, 36, 5, 8, 2);
    c.fill();
    c.strokeStyle = '#3c4746';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(40.5, 34);
    c.lineTo(40.5, 47);
    c.stroke();
  },
  generator: (c) => {
    shadow(c, 42, 86, 14, 5, 0.28);
    c.fillStyle = '#4e5958';
    c.beginPath();
    c.moveTo(36, 86);
    c.lineTo(39, 42);
    c.lineTo(43, 42);
    c.lineTo(46, 86);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.16)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(38, 82);
    c.lineTo(45, 56);
    c.moveTo(43, 82);
    c.lineTo(36, 64);
    c.stroke();
    c.fillStyle = '#2f3837';
    rr(c, 31, 78, 19, 9, 3);
    c.fill();
    c.fillStyle = '#d7dfdd';
    c.beginPath();
    c.arc(41, 38, 5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#9aa5a3';
    c.beginPath();
    c.arc(41, 38, 2.2, 0, Math.PI * 2);
    c.fill();
  },
  battery: (c, v) => {
    shadow(c, 42, 86, 17, 5, 0.28);
    c.fillStyle = '#2f3d3f';
    rr(c, 25, 50, 32, 36, 5);
    c.fill();
    c.fillStyle = v % 2 ? '#3d5f5e' : '#3a5a5b';
    rr(c, 27, 52, 28, 32, 4);
    c.fill();
    c.fillStyle = '#e7b45a';
    c.beginPath();
    c.moveTo(43, 54);
    c.lineTo(34, 68);
    c.lineTo(40, 68);
    c.lineTo(37, 82);
    c.lineTo(48, 65);
    c.lineTo(41.5, 65);
    c.closePath();
    c.fill();
    c.fillStyle = '#252e2f';
    c.fillRect(30, 47, 5, 5);
    c.fillRect(47, 47, 5, 5);
    c.fillStyle = 'rgba(255,255,255,0.15)';
    rr(c, 28, 53, 3, 29, 1.5);
    c.fill();
  },
  turret: (c) => {
    shadow(c, 42, 86, 20, 6, 0.32);
    c.fillStyle = '#6e6659';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      c.beginPath();
      c.ellipse(41 + Math.cos(a) * 15, 79 + Math.sin(a) * 7.5, 6, 4.8, a, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(40,35,28,0.4)';
      c.lineWidth = 1;
      c.stroke();
    }
    c.fillStyle = '#394241';
    c.beginPath();
    c.ellipse(41, 77, 12, 7, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#556160';
    c.beginPath();
    c.arc(41, 68, 9, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#c9d2d0';
    c.beginPath();
    c.arc(41, 66, 4.5, 0, Math.PI * 2);
    c.fill();
  },
  farm: (c, stage) => {
    c.fillStyle = '#5d4630';
    rr(c, 21, 56, 40, 28, 4);
    c.fill();
    for (let i = 0; i < 5; i++) {
      c.strokeStyle = 'rgba(30,20,12,0.35)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(23, 60 + i * 5);
      c.lineTo(59, 60 + i * 5);
      c.stroke();
      c.strokeStyle = 'rgba(170,135,90,0.25)';
      c.beginPath();
      c.moveTo(23, 62 + i * 5);
      c.lineTo(59, 62 + i * 5);
      c.stroke();
    }
    if (stage <= 0) return;
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 4; j++) {
        const px = 26 + j * 9.5 + (i % 2) * 2;
        const py = 59 + i * 5.4;
        if (stage === 1) {
          c.fillStyle = '#7fbf5a';
          c.beginPath();
          c.arc(px, py, 2, 0, Math.PI * 2);
          c.fill();
        } else if (stage === 2) {
          c.strokeStyle = '#6da852';
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(px, py + 1);
          c.lineTo(px - 1, py - 7);
          c.moveTo(px, py + 1);
          c.lineTo(px + 2, py - 6);
          c.stroke();
        } else {
          c.strokeStyle = '#c9a24e';
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(px, py + 2);
          c.lineTo(px - 1, py - 10);
          c.moveTo(px, py + 2);
          c.lineTo(px + 2.5, py - 9);
          c.stroke();
          c.fillStyle = '#f0cf6e';
          c.beginPath();
          c.ellipse(px - 1, py - 11, 2, 3.4, -0.2, 0, Math.PI * 2);
          c.ellipse(px + 2.5, py - 10, 2, 3.2, 0.3, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
  },
  beacon: (c) => {
    shadow(c, 42, 86, 18, 6, 0.32);
    c.fillStyle = '#56615f';
    rr(c, 25, 76, 34, 10, 4);
    c.fill();
    c.fillStyle = '#8f9b98';
    c.fillRect(38, 22, 6, 56);
    c.fillStyle = 'rgba(255,255,255,0.22)';
    c.fillRect(38.5, 24, 2, 52);
    c.strokeStyle = '#7e8b88';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(28, 46);
    c.lineTo(54, 46);
    c.moveTo(32, 62);
    c.lineTo(50, 62);
    c.moveTo(29, 46);
    c.lineTo(38, 66);
    c.moveTo(53, 46);
    c.lineTo(44, 66);
    c.stroke();
    c.fillStyle = '#cfd8d5';
    c.beginPath();
    c.moveTo(35, 42);
    c.quadraticCurveTo(22, 24, 38, 20);
    c.lineTo(40, 25);
    c.quadraticCurveTo(29, 28, 38, 40);
    c.closePath();
    c.fill();
    c.fillStyle = '#394644';
    rr(c, 34, 30, 14, 9, 3);
    c.fill();
    c.fillStyle = '#ffb454';
    c.beginPath();
    c.arc(41, 20, 4.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,235,190,0.85)';
    c.beginPath();
    c.arc(40, 19, 1.6, 0, Math.PI * 2);
    c.fill();
  },
};

export function paintSprite(c: C2D, type: ObjectType, variant: number): void {
  const p = PAINTERS[type];
  if (p) p(c, variant);
  else {
    c.fillStyle = '#888';
    rr(c, 22, 54, 36, 30, 4);
    c.fill();
  }
}

export function drawWater(c: C2D, state: GameState, x0: number, y0: number, x1: number, y1: number, now: number): void {
  const t = now * 0.001;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (x < 0 || y < 0 || x >= state.width || y >= state.height) continue;
      if (state.tiles[y * state.width + x].terrain !== 'water') continue;
      const px = x * TILE;
      const py = y * TILE;
      const ph = t * 1.6 + x * 0.9 + y * 0.6;
      c.strokeStyle = 'rgba(160,220,225,0.34)';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(px + 7 + Math.sin(ph) * 4, py + 12 + Math.cos(ph * 0.7) * 2);
      c.quadraticCurveTo(px + 14, py + 9 + Math.sin(ph) * 2, px + 22, py + 12);
      c.stroke();
      c.strokeStyle = 'rgba(200,240,240,0.2)';
      c.beginPath();
      c.moveTo(px + 18 + Math.cos(ph * 0.8) * 4, py + 27);
      c.quadraticCurveTo(px + 25, py + 24, px + 33, py + 27);
      c.stroke();
    }
  }
}

export function itemGlyph(c: C2D, kind: string, x: number, y: number, s = 1): void {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  switch (kind) {
    case 'wood':
      c.fillStyle = '#8a5a32';
      rr(c, -10, -4, 20, 6, 3);
      c.fill();
      rr(c, -9, -9, 19, 5, 2.5);
      c.fill();
      c.fillStyle = '#d6a46b';
      c.beginPath();
      c.arc(-9, -1, 3, 0, Math.PI * 2);
      c.arc(-8, -6.5, 2.5, 0, Math.PI * 2);
      c.fill();
      break;
    case 'steel':
      c.fillStyle = '#9fb4c7';
      c.beginPath();
      c.moveTo(-11, 3);
      c.lineTo(-7, -5);
      c.lineTo(8, -5);
      c.lineTo(11, 3);
      c.closePath();
      c.fill();
      c.fillStyle = '#dce8f2';
      c.fillRect(-6, -5, 12, 2.2);
      break;
    case 'stone':
      c.fillStyle = '#9a968e';
      c.beginPath();
      c.moveTo(-10, 3);
      c.lineTo(-7, -6);
      c.lineTo(3, -8);
      c.lineTo(11, -2);
      c.lineTo(8, 5);
      c.lineTo(-5, 6);
      c.closePath();
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.3)';
      c.beginPath();
      c.moveTo(-6, -5);
      c.lineTo(2, -6);
      c.lineTo(0, -1);
      c.lineTo(-7, 0);
      c.closePath();
      c.fill();
      break;
    case 'food':
      c.fillStyle = '#7fbf5a';
      c.beginPath();
      c.ellipse(-4, -3, 6, 4, -0.5, 0, Math.PI * 2);
      c.ellipse(4, -4, 6, 4, 0.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e8973f';
      c.beginPath();
      c.moveTo(0, -3);
      c.lineTo(5, 6);
      c.lineTo(-4, 6);
      c.closePath();
      c.fill();
      break;
    case 'meal':
      c.fillStyle = '#d9cfb8';
      c.beginPath();
      c.ellipse(0, 2, 11, 5, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e8b25a';
      c.beginPath();
      c.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.75)';
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(-4, -4);
      c.quadraticCurveTo(-6, -7, -3, -9);
      c.moveTo(3, -4);
      c.quadraticCurveTo(1, -7, 4, -9);
      c.stroke();
      break;
    case 'medicine':
      c.fillStyle = '#f1ede2';
      rr(c, -9, -7, 18, 14, 3);
      c.fill();
      c.fillStyle = '#d5544b';
      c.fillRect(-2, -5, 4, 10);
      c.fillRect(-5, -2, 10, 4);
      break;
    case 'herbs':
      c.strokeStyle = '#5e9957';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(-2, 7);
      c.quadraticCurveTo(-2, 0, -7, -6);
      c.moveTo(0, 7);
      c.lineTo(0, -7);
      c.moveTo(1, 6);
      c.quadraticCurveTo(3, 0, 8, -4);
      c.stroke();
      c.fillStyle = '#9ed485';
      c.beginPath();
      c.ellipse(-6, -2, 4, 2.4, -0.6, 0, Math.PI * 2);
      c.ellipse(5, 0, 4, 2.4, 0.5, 0, Math.PI * 2);
      c.ellipse(1, 3, 4, 2.2, 0.2, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f2d06b';
      c.beginPath();
      c.arc(0, -8, 2.4, 0, Math.PI * 2);
      c.fill();
      break;
    case 'components':
      c.fillStyle = '#c9b25e';
      c.beginPath();
      c.arc(0, 0, 8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#2c3634';
      c.beginPath();
      c.arc(0, 0, 3.2, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#c9b25e';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        c.save();
        c.translate(Math.cos(a) * 8, Math.sin(a) * 8);
        c.rotate(a);
        c.fillRect(-2, -2.6, 4, 5.2);
        c.restore();
      }
      break;
    default:
      c.fillStyle = '#999';
      c.beginPath();
      c.arc(0, 0, 7, 0, Math.PI * 2);
      c.fill();
  }
  c.restore();
}

export function tileToWorld(v: number): number {
  return v * TILE;
}
