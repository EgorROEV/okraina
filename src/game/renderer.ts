import { BUILDINGS, DAY_LENGTH, PAWN_COLORS, RESOURCES, TILE } from './data';
import { computePower } from './power';
import type { GameRenderer, RenderOptions } from './render-contract';
import { BASE_Y, SPR_H, SPR_W, buildTerrainCanvas, drawWater, h2, itemGlyph, makeCanvas, paintSprite, rr } from './renderer-art';
import type { GameState, ItemStack, ObjectType, Pawn, Structure } from './types';
import { tileKey } from './world';

type C2D = CanvasRenderingContext2D;

interface DrawEntry {
  y: number;
  kind: 'structure' | 'item' | 'pawn';
  s?: Structure;
  it?: ItemStack;
  p?: Pawn;
}

const TOOL_COLORS: Record<string, string> = {
  mine: '#ffb454',
  chop: '#8fd67a',
  harvest: '#b6e36b',
  stockpile: '#7fc5e8',
  cancel: '#ff6b5e',
  select: '#84d7b8',
};

export class Renderer implements GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: C2D;
  private viewW = 0;
  private viewH = 0;
  private dpr = 1;
  private terrain: HTMLCanvasElement | null = null;
  private terrainSeed = -1;
  private sprites = new Map<string, HTMLCanvasElement>();
  private overlay: HTMLCanvasElement;
  private eraseStamp: HTMLCanvasElement;
  private glowStamp: HTMLCanvasElement;
  private rainSeed = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context is not available');
    this.ctx = ctx;
    this.overlay = makeCanvas(4, 4);
    this.eraseStamp = this.makeStamp('erase');
    this.glowStamp = this.makeStamp('glow');
  }

  private makeStamp(kind: 'erase' | 'glow'): HTMLCanvasElement {
    const c = makeCanvas(160, 160);
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(80, 80, 0, 80, 80, 80);
    if (kind === 'erase') {
      grad.addColorStop(0, 'rgba(255,255,255,0.96)');
      grad.addColorStop(0.42, 'rgba(255,255,255,0.78)');
      grad.addColorStop(0.78, 'rgba(255,255,255,0.28)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,176,90,0.55)');
      grad.addColorStop(0.45, 'rgba(255,150,70,0.2)');
      grad.addColorStop(1, 'rgba(255,150,70,0)');
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, 160, 160);
    return c;
  }

  resize(viewW: number, viewH: number, dpr: number): void {
    this.viewW = viewW;
    this.viewH = viewH;
    this.dpr = dpr;
    const w = Math.max(1, Math.round(viewW * dpr));
    const h = Math.max(1, Math.round(viewH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.overlay.width !== w || this.overlay.height !== h) {
      this.overlay.width = w;
      this.overlay.height = h;
    }
  }

  private sprite(type: ObjectType, variant: number): HTMLCanvasElement {
    const key = `${type}:${variant}`;
    let cv = this.sprites.get(key);
    if (!cv) {
      cv = makeCanvas(SPR_W, SPR_H);
      const c = cv.getContext('2d')!;
      paintSprite(c, type, variant);
      this.sprites.set(key, cv);
    }
    return cv;
  }

  render(state: GameState, opts: RenderOptions): void {
    const { ctx, viewW, viewH, dpr } = this;
    if (opts.viewW !== this.viewW || opts.viewH !== this.viewH || opts.dpr !== this.dpr) this.resize(opts.viewW, opts.viewH, opts.dpr);
    const zoom = opts.camera.zoom;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#0a1412';
    ctx.fillRect(0, 0, viewW, viewH);

    if (this.terrainSeed !== state.seed || !this.terrain) {
      this.terrain = buildTerrainCanvas(state, state.seed);
      this.terrainSeed = state.seed;
    }

    const cam = opts.camera;
    const tx = (wx: number) => (wx - cam.x) * zoom + viewW / 2;
    const ty = (wy: number) => (wy - cam.y) * zoom + viewH / 2;
    const halfW = viewW / 2 / zoom;
    const halfH = viewH / 2 / zoom;
    const x0 = Math.max(0, Math.floor((cam.x - halfW) / TILE) - 1);
    const x1 = Math.min(state.width - 1, Math.ceil((cam.x + halfW) / TILE) + 1);
    const y0 = Math.max(0, Math.floor((cam.y - halfH) / TILE) - 1);
    const y1 = Math.min(state.height - 1, Math.ceil((cam.y + halfH) / TILE) + 1);

    // World transform.
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (viewW / 2 - cam.x * zoom), dpr * (viewH / 2 - cam.y * zoom));
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.terrain, 0, 0);
    drawWater(ctx, state, x0, y0, x1, y1, opts.now);

    // Map rim shading.
    ctx.save();
    ctx.strokeStyle = 'rgba(5,10,9,0.55)';
    ctx.lineWidth = 18;
    ctx.strokeRect(0, 0, state.width * TILE, state.height * TILE);
    ctx.restore();

    this.drawGroundOverlays(ctx, state, opts, x0, y0, x1, y1);

    // Gather visible entities for y-sorted drawing.
    const entries: DrawEntry[] = [];
    const structs = state.structures;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const s = structs[tileKey(x, y)];
        if (s) entries.push({ y: (s.y + 1) * TILE + (s.type === 'farm' || s.type === 'stockpile' ? -30 : 0), kind: 'structure', s });
      }
    }
    for (const it of state.items) {
      if (it.x < x0 || it.x > x1 || it.y < y0 - 1 || it.y > y1 + 1) continue;
      entries.push({ y: (it.y + 1) * TILE - 12, kind: 'item', it });
    }
    for (const p of state.pawns) {
      if (!p.alive) continue;
      if (p.x < x0 - 2 || p.x > x1 + 2 || p.y < y0 - 2 || p.y > y1 + 2) continue;
      entries.push({ y: p.y * TILE + 2, kind: 'pawn', p });
    }
    entries.sort((a, b) => a.y - b.y);

    for (const e of entries) {
      if (e.kind === 'structure' && e.s) this.drawStructure(ctx, state, e.s, opts);
      else if (e.kind === 'item' && e.it) this.drawItem(ctx, e.it);
      else if (e.kind === 'pawn' && e.p) this.drawPawn(ctx, e.p, opts);
    }

    this.drawEffects(ctx, state);
    this.drawSelectionAndGhost(ctx, state, opts);

    // Screen-space day/night lighting, weather and vignette.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawLighting(ctx, state, opts, tx, ty, zoom, x0, y0, x1, y1);
    this.drawPostWeather(ctx, state, opts);
    this.drawVignette(ctx);
  }

  private drawGroundOverlays(c: C2D, state: GameState, opts: RenderOptions, x0: number, y0: number, x1: number, y1: number): void {
    const now = opts.now;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const tile = state.tiles[y * state.width + x];
        const s = state.structures[tileKey(x, y)];
        const px = x * TILE;
        const py = y * TILE;
        if (s && s.done && s.type === 'stockpile') {
          c.fillStyle = 'rgba(214,190,140,0.075)';
          c.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
          c.strokeStyle = 'rgba(230,205,150,0.3)';
          c.lineWidth = 1.2;
          c.setLineDash([4, 4]);
          c.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
          c.setLineDash([]);
          c.fillStyle = 'rgba(240,215,160,0.45)';
          c.fillRect(px + 3, py + 3, 5, 1.5);
          c.fillRect(px + 3, py + 3, 1.5, 5);
          c.fillRect(px + TILE - 8, py + TILE - 4.5, 5, 1.5);
          c.fillRect(px + TILE - 4.5, py + TILE - 8, 1.5, 5);
          continue;
        }
        if (!tile.designation) continue;
        const col = tile.designation === 'mine' ? '#ffb454' : tile.designation === 'chop' ? '#8fd67a' : '#b6e36b';
        const pulse = 0.6 + 0.25 * Math.sin(now * 0.004 + x + y);
        c.fillStyle = col;
        c.globalAlpha = 0.13;
        c.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        c.globalAlpha = 0.85 * pulse;
        c.strokeStyle = col;
        c.lineWidth = 2;
        const L = 9;
        c.beginPath();
        c.moveTo(px + 3, py + 3 + L);
        c.lineTo(px + 3, py + 3);
        c.lineTo(px + 3 + L, py + 3);
        c.moveTo(px + TILE - 3 - L, py + 3);
        c.lineTo(px + TILE - 3, py + 3);
        c.lineTo(px + TILE - 3, py + 3 + L);
        c.moveTo(px + 3, py + TILE - 3 - L);
        c.lineTo(px + 3, py + TILE - 3);
        c.lineTo(px + 3 + L, py + TILE - 3);
        c.moveTo(px + TILE - 3 - L, py + TILE - 3);
        c.lineTo(px + TILE - 3, py + TILE - 3);
        c.lineTo(px + TILE - 3, py + TILE - 3 - L);
        c.stroke();
        c.globalAlpha = 1;
      }
    }
    // Hover tile & brush cursor.
    if (opts.hoverTile) {
      const { x, y } = opts.hoverTile;
      const px = x * TILE;
      const py = y * TILE;
      const brush = opts.tool !== 'select' && !opts.buildType;
      if (brush) {
        const col = TOOL_COLORS[opts.tool] ?? '#84d7b8';
        c.fillStyle = col;
        c.globalAlpha = 0.2;
        c.fillRect(px, py, TILE, TILE);
        c.globalAlpha = 0.9;
        c.strokeStyle = col;
        c.lineWidth = 2.2;
        rr(c, px + 2, py + 2, TILE - 4, TILE - 4, 6);
        c.stroke();
        c.globalAlpha = 1;
      } else if (!opts.buildType) {
        c.strokeStyle = 'rgba(242,232,213,0.55)';
        c.lineWidth = 1.5;
        rr(c, px + 1.5, py + 1.5, TILE - 3, TILE - 3, 5);
        c.stroke();
      }
    }
  }

  private drawStructure(c: C2D, state: GameState, s: Structure, opts: RenderOptions): void {
    const type = s.type;
    if (type === 'stockpile') return;
    const cx = (s.x + 0.5) * TILE;
    const bottom = (s.y + 1) * TILE;
    const dx = cx - SPR_W / 2;
    const dy = bottom - BASE_Y;

    if (!s.done) {
      // Blueprint tile frame and ghost.
      const needs: string[] = [];
      for (const [k, v] of Object.entries(BUILDINGS[type].cost)) {
        if ((s.delivered?.[k as keyof typeof s.delivered] ?? 0) < (v as number)) needs.push(k);
      }
      const col = needs.length ? '#ffb454' : '#7fc5e8';
      c.save();
      c.fillStyle = 'rgba(127,197,232,0.1)';
      rr(c, s.x * TILE + 3, s.y * TILE + 3, TILE - 6, TILE - 6, 5);
      c.fill();
      c.strokeStyle = col;
      c.lineWidth = 1.6;
      c.setLineDash([5, 4]);
      rr(c, s.x * TILE + 3, s.y * TILE + 3, TILE - 6, TILE - 6, 5);
      c.stroke();
      c.setLineDash([]);
      const spr = this.sprite(type, s.variant);
      c.globalAlpha = 0.38;
      c.drawImage(spr, dx, dy);
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(8,14,14,0.75)';
      rr(c, s.x * TILE + 5, s.y * TILE + 29, TILE - 10, 6, 3);
      c.fill();
      c.fillStyle = col;
      rr(c, s.x * TILE + 5.5, s.y * TILE + 29.5, Math.max(1, (TILE - 11) * Math.min(1, s.progress)), 5, 2.5);
      c.fill();
      c.restore();
      return;
    }

    let variant = s.variant;
    if (type === 'farm') variant = !s.planted ? 0 : s.progress < 0.34 ? 1 : s.progress < 0.74 ? 2 : 3;
    const spr = this.sprite(type, variant);

    c.save();
    if (type === 'tree') {
      const sway = Math.sin(opts.now * 0.0011 + s.x * 0.8 + s.y * 0.5) * 0.022;
      c.translate(cx, bottom - 2);
      c.rotate(sway);
      c.drawImage(spr, -SPR_W / 2, dy - (bottom - 2));
    } else {
      c.drawImage(spr, dx, dy);
    }
    c.restore();

    // Dynamic parts.
    const now = opts.now;
    if (type === 'campfire') {
      const fx = cx;
      const fy = bottom - 16;
      for (let i = 0; i < 3; i++) {
        const t = now * 0.006 + i * 1.7 + s.x;
        const hgt = 15 + Math.sin(t * 1.3) * 4 + i * 2;
        const wob = Math.sin(t) * 2.2;
        c.fillStyle = i === 0 ? 'rgba(255,110,45,0.92)' : i === 1 ? 'rgba(255,170,70,0.92)' : 'rgba(255,230,150,0.95)';
        c.beginPath();
        c.moveTo(fx - 6 + i * 2.2, fy + 4);
        c.quadraticCurveTo(fx - 8 + i * 2 + wob, fy - hgt * 0.4, fx - 1 + i + wob * 0.6, fy - hgt);
        c.quadraticCurveTo(fx + 4 + i + wob * 0.3, fy - hgt * 0.45, fx + 6 - i * 2, fy + 4);
        c.closePath();
        c.fill();
      }
      // Embers.
      for (let i = 0; i < 3; i++) {
        const t = (now * 0.0005 + i * 0.37 + s.x * 0.13) % 1;
        c.fillStyle = `rgba(255,190,100,${(1 - t) * 0.8})`;
        c.beginPath();
        c.arc(fx + Math.sin(t * 9 + i * 2 + s.x) * 9, fy - 12 - t * 36, 1.6, 0, Math.PI * 2);
        c.fill();
      }
    } else if (type === 'generator') {
      const gx = cx;
      const gy = bottom - 48;
      const ang = now * 0.0028 + s.x * 0.7 + s.y * 0.3;
      c.save();
      c.translate(gx, gy);
      c.rotate(ang);
      for (let i = 0; i < 3; i++) {
        c.rotate((Math.PI * 2) / 3);
        c.fillStyle = '#e7ece9';
        c.beginPath();
        c.moveTo(0, -2.2);
        c.quadraticCurveTo(13, -5, 24, 0);
        c.quadraticCurveTo(13, 2.5, 0, 2.2);
        c.closePath();
        c.fill();
        c.fillStyle = 'rgba(60,80,78,0.35)';
        c.beginPath();
        c.moveTo(2, 0);
        c.lineTo(22, 0);
        c.lineTo(14, 1.2);
        c.closePath();
        c.fill();
      }
      c.restore();
    } else if (type === 'turret') {
      const px = cx;
      const py = bottom - 21;
      const ang = s.progress || 0;
      c.save();
      c.translate(px, py);
      c.rotate(ang);
      c.fillStyle = '#2e3736';
      rr(c, 2, -3.5, 23, 7, 2.5);
      c.fill();
      c.fillStyle = '#7d8a88';
      rr(c, 2, -3, 16, 2.2, 1);
      c.fill();
      c.fillStyle = '#1f2726';
      rr(c, 21, -4.5, 6, 9, 1.5);
      c.fill();
      c.restore();
    } else if (type === 'battery') {
      const ratio = Math.max(0, Math.min(1, s.progress));
      c.fillStyle = 'rgba(8,14,14,0.75)';
      rr(c, cx - 15, bottom - 62, 30, 5, 2.5);
      c.fill();
      c.fillStyle = ratio > 0.25 ? '#84d7b8' : '#ff8a70';
      rr(c, cx - 14, bottom - 61.5, Math.max(1, 28 * ratio), 4, 2);
      c.fill();
    } else if (type === 'beacon' && s.active) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
      c.fillStyle = `rgba(255,190,100,${0.35 + pulse * 0.55})`;
      c.beginPath();
      c.arc(cx, bottom - 66, 4 + pulse * 7, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = `rgba(255,200,120,${0.5 - pulse * 0.4})`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(cx, bottom - 66, 12 + pulse * 20, 0, Math.PI * 2);
      c.stroke();
    } else if (type === 'farm' && s.planted && s.progress >= 1) {
      const bob = Math.sin(now * 0.004 + s.x) * 1.5;
      c.fillStyle = '#ffe08a';
      c.font = '700 14px Rubik, sans-serif';
      c.textAlign = 'center';
      c.fillText('✦', cx, bottom - 44 + bob);
    }

    // Damage indicator.
    if (s.hp < s.maxHp * 0.75 || (opts.selectedTile && opts.selectedTile.x === s.x && opts.selectedTile.y === s.y)) {
      const w = 30;
      const ratio = Math.max(0, s.hp / s.maxHp);
      c.fillStyle = 'rgba(8,14,14,0.75)';
      rr(c, cx - w / 2, bottom - 54, w, 4.5, 2);
      c.fill();
      c.fillStyle = ratio > 0.5 ? '#8fd67a' : ratio > 0.25 ? '#ffb454' : '#ff6b5e';
      rr(c, cx - w / 2 + 0.5, bottom - 53.5, Math.max(1, (w - 1) * ratio), 3.5, 1.7);
      c.fill();
    }
  }

  private drawItem(c: C2D, it: ItemStack): void {
    const cx = it.x * TILE + TILE / 2;
    const cy = it.y * TILE + TILE / 2 + 6;
    const col = RESOURCES[it.kind]?.color ?? '#ccc';
    c.save();
    c.fillStyle = 'rgba(6,12,10,0.32)';
    c.beginPath();
    c.ellipse(cx + 1, cy + 7, 13, 5, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(15,25,23,0.88)';
    rr(c, cx - 14, cy - 11, 28, 23, 6);
    c.fill();
    c.strokeStyle = col;
    c.globalAlpha = 0.65;
    c.lineWidth = 1.2;
    rr(c, cx - 14, cy - 11, 28, 23, 6);
    c.stroke();
    c.globalAlpha = 1;
    itemGlyph(c, it.kind, cx, cy - 1, 0.95);
    const label = String(it.count);
    c.font = '700 10px Rubik, sans-serif';
    const tw = c.measureText(label).width;
    c.fillStyle = 'rgba(6,12,11,0.92)';
    rr(c, cx + 14 - tw - 7, cy + 1, tw + 6, 12, 4);
    c.fill();
    c.fillStyle = '#f2e8d5';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(label, cx + 14 - tw - 4, cy + 7.6);
    c.restore();
  }

  private drawPawn(c: C2D, p: Pawn, opts: RenderOptions): void {
    const now = opts.now;
    const px = p.x * TILE;
    const py = p.y * TILE;
    const skin = PAWN_COLORS.skins[p.appearance.skin % PAWN_COLORS.skins.length];
    const hair = PAWN_COLORS.hairs[p.appearance.hair % PAWN_COLORS.hairs.length];
    const isRaider = p.faction === 'raider';
    const shirt = isRaider ? (p.appearance.shirt % 2 ? '#6b2f2a' : '#57352f') : PAWN_COLORS.shirts[p.appearance.shirt % PAWN_COLORS.shirts.length];
    const pants = isRaider ? '#282322' : PAWN_COLORS.pants[p.appearance.pants % PAWN_COLORS.pants.length];
    const moving = p.state === 'moving' || p.state === 'fighting';
    const working = p.state === 'working';
    const bob = p.state === 'downed' || p.state === 'sleeping' ? 0 : moving ? Math.sin(now * 0.012 + p.id) * 1.5 : working ? Math.sin(now * 0.02 + p.id) * 1.2 : 0;
    const facing = Math.cos(p.facing) >= 0 ? 1 : -1;

    // Shadow.
    c.fillStyle = 'rgba(5,10,9,0.34)';
    c.beginPath();
    c.ellipse(px + 2, py + 1, 12, 5, 0, 0, Math.PI * 2);
    c.fill();

    if (p.state === 'sleeping') {
      c.save();
      c.translate(px, py - 4);
      c.rotate(-0.15 + (p.id % 3) * 0.12);
      c.fillStyle = shirt;
      rr(c, -11, -9, 22, 12, 6);
      c.fill();
      c.fillStyle = skin;
      c.beginPath();
      c.arc(-13, -5, 6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = hair;
      c.beginPath();
      c.arc(-14, -8, 5.2, Math.PI, Math.PI * 2);
      c.fill();
      c.restore();
      c.fillStyle = '#cfe6e0';
      c.font = '700 11px Rubik, sans-serif';
      c.textAlign = 'center';
      const zt = (now * 0.0007 + p.id * 0.13) % 1;
      c.globalAlpha = 1 - zt * 0.7;
      c.fillText('z', px - 12 + zt * 8, py - 20 - zt * 12);
      c.globalAlpha = 1;
    } else if (p.state === 'downed') {
      c.save();
      c.translate(px, py - 3);
      c.rotate(isRaider ? 1.2 : -1.2);
      c.fillStyle = shirt;
      rr(c, -12, -7, 22, 11, 5);
      c.fill();
      c.fillStyle = pants;
      rr(c, 8, -5, 9, 7, 2);
      c.fill();
      c.fillStyle = skin;
      c.beginPath();
      c.arc(-14, -2, 6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = hair;
      c.beginPath();
      c.arc(-14, -2, 6.2, Math.PI * 0.9, Math.PI * 1.8);
      c.fill();
      c.restore();
      if (!isRaider) {
        const b = Math.sin(now * 0.006) * 1.5;
        c.fillStyle = 'rgba(255,107,94,0.95)';
        rr(c, px - 3, py - 30 + b, 6, 16, 1.5);
        c.fill();
        rr(c, px - 8, py - 25 + b, 16, 6, 1.5);
        c.fill();
      }
    } else {
      // Legs.
      const step = moving ? Math.sin(now * 0.016 + p.id) * 3 : 0;
      c.fillStyle = pants;
      rr(c, px - 6 + step * 0.5, py - 9, 5, 10, 2);
      c.fill();
      rr(c, px + 1 - step * 0.5, py - 9, 5, 10, 2);
      c.fill();
      // Body.
      const by = py - 25 + bob;
      c.fillStyle = shirt;
      rr(c, px - 8, by, 16, 18, 6);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.14)';
      rr(c, px - 6, by + 2, 5, 12, 2.5);
      c.fill();
      c.fillStyle = 'rgba(0,0,0,0.16)';
      rr(c, px + 3, by + 3, 4, 13, 2);
      c.fill();
      // Raider bandana/armor.
      if (isRaider) {
        c.fillStyle = '#b8473f';
        rr(c, px - 8, by + 1, 16, 4, 2);
        c.fill();
      }
      // Arms.
      c.fillStyle = shirt;
      rr(c, px - 11, by + 3, 4.5, 11, 2.2);
      c.fill();
      rr(c, px + 6.5, by + 3, 4.5, 11, 2.2);
      c.fill();
      // Head.
      const hy = by - 7;
      c.fillStyle = skin;
      c.beginPath();
      c.arc(px, hy, 7.6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(0,0,0,0.12)';
      c.beginPath();
      c.arc(px + facing * 2, hy + 1, 6.6, -0.6, 1.1);
      c.fill();
      // Hair.
      c.fillStyle = hair;
      const hs = p.appearance.hairStyle % 4;
      if (hs === 0) {
        c.beginPath();
        c.arc(px, hy - 1.5, 8, Math.PI * 1.02, Math.PI * 1.98);
        c.fill();
      } else if (hs === 1) {
        c.beginPath();
        c.arc(px, hy - 2, 8.4, Math.PI, Math.PI * 2);
        c.fill();
        rr(c, px - 8, hy - 3, 4, 11, 2);
        c.fill();
      } else if (hs === 2) {
        c.beginPath();
        c.arc(px, hy - 1, 7.8, Math.PI * 0.95, Math.PI * 2.05);
        c.fill();
        c.beginPath();
        c.arc(px - 6, hy - 5, 4, 0, Math.PI * 2);
        c.arc(px + 6, hy - 5, 4, 0, Math.PI * 2);
        c.fill();
      } else {
        c.beginPath();
        c.arc(px, hy - 2, 8.2, Math.PI, Math.PI * 2);
        c.fill();
        c.fillRect(px - 3, hy - 11, 6, 4);
      }
      if (isRaider) {
        c.fillStyle = '#b8473f';
        c.beginPath();
        c.arc(px, hy + 3.2, 6.6, 0.05, Math.PI - 0.05);
        c.lineTo(px + 6.2, hy + 2);
        c.lineTo(px - 6.2, hy + 2);
        c.closePath();
        c.fill();
      }
      // Eyes.
      c.fillStyle = '#1c1714';
      c.beginPath();
      c.arc(px + facing * 2.6, hy - 0.6, 1, 0, Math.PI * 2);
      c.arc(px + facing * 5.1, hy - 0.6, 1, 0, Math.PI * 2);
      c.fill();
      // Weapon in hand.
      c.save();
      c.translate(px + facing * 9, by + 9 + bob);
      c.rotate(Math.max(-1.1, Math.min(1.1, p.facing)) * 0.45 + (facing < 0 ? Math.PI : 0));
      if (p.weapon === 'club') {
        c.fillStyle = '#6f4a2c';
        rr(c, -2, -14, 4, 22, 2);
        c.fill();
        c.fillStyle = '#8a5e36';
        rr(c, -4, -18, 8, 10, 3);
        c.fill();
      } else if (p.weapon === 'rifle') {
        c.fillStyle = '#2d3233';
        rr(c, -1.6, -19, 3.4, 30, 1.5);
        c.fill();
        c.fillStyle = '#8a5a35';
        rr(c, -2.4, 2, 4.8, 10, 2);
        c.fill();
        c.fillStyle = '#565f5f';
        rr(c, -1, -6, 5, 10, 1.5);
        c.fill();
      } else {
        c.fillStyle = '#333a3b';
        rr(c, -2, -9, 4, 12, 1.5);
        c.fill();
        c.fillStyle = '#8a5a35';
        rr(c, -2.6, 1, 5.2, 7, 2);
        c.fill();
        c.fillStyle = '#9aa4a3';
        c.beginPath();
        c.arc(0, -8, 3, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
      // Carried cargo.
      if (p.carry) {
        const col = RESOURCES[p.carry.kind]?.color ?? '#ccc';
        c.fillStyle = 'rgba(20,30,28,0.92)';
        rr(c, px - 9, hy - 25 + bob, 18, 14, 4);
        c.fill();
        c.strokeStyle = col;
        c.lineWidth = 2;
        rr(c, px - 9, hy - 25 + bob, 18, 14, 4);
        c.stroke();
        c.fillStyle = col;
        rr(c, px - 5, hy - 21 + bob, 10, 6, 2);
        c.fill();
      }
    }

    // Hit flash.
    if (p.hitFlash > 0) {
      c.fillStyle = `rgba(255,120,100,${Math.min(0.6, p.hitFlash * 2.2)})`;
      c.beginPath();
      c.arc(px, py - 20, 18, 0, Math.PI * 2);
      c.fill();
    }

    // Selection ring.
    if (opts.selectedPawnId === p.id) {
      const pulse = 1 + Math.sin(now * 0.006) * 0.08;
      c.strokeStyle = '#84d7b8';
      c.lineWidth = 2.4;
      c.globalAlpha = 0.95;
      c.beginPath();
      c.ellipse(px, py + 1, 17 * pulse, 8 * pulse, 0, 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 0.25;
      c.fillStyle = '#84d7b8';
      c.fill();
      c.globalAlpha = 1;
    }

    // Name and HP bar.
    const name = p.name.split(' ')[0];
    const showName = !isRaider || true;
    if (showName) {
      const topY = py - (p.state === 'sleeping' ? 22 : 50) + (p.state === 'downed' ? -6 : 0);
      c.font = '600 10.5px Rubik, Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const tw = c.measureText(name).width;
      c.fillStyle = isRaider ? 'rgba(46,14,12,0.8)' : 'rgba(8,16,15,0.72)';
      rr(c, px - tw / 2 - 5, topY - 8, tw + 10, 15, 7);
      c.fill();
      c.fillStyle = isRaider ? '#ffb3a8' : '#f2e8d5';
      c.fillText(name, px, topY + 0.5);
      if (p.hp < p.maxHp || opts.selectedPawnId === p.id) {
        const w = 30;
        const r = Math.max(0, Math.min(1, p.hp / p.maxHp));
        c.fillStyle = 'rgba(6,12,11,0.85)';
        rr(c, px - w / 2, topY + 9, w, 4, 2);
        c.fill();
        c.fillStyle = isRaider ? '#ff6b5e' : r > 0.5 ? '#8fd67a' : r > 0.25 ? '#ffb454' : '#ff6b5e';
        rr(c, px - w / 2 + 0.5, topY + 9.5, Math.max(1, (w - 1) * r), 3, 1.5);
        c.fill();
      }
    }
  }

  private drawEffects(c: C2D, state: GameState): void {
    for (const e of state.effects) {
      const k = Math.max(0, Math.min(1, e.ttl / Math.max(0.001, e.maxTtl)));
      const x = e.x * TILE;
      const y = e.y * TILE;
      c.save();
      if (e.kind === 'shot' || e.kind === 'muzzle') {
        const x2 = (e.x2 ?? e.x) * TILE;
        const y2 = (e.y2 ?? e.y) * TILE;
        const g = c.createLinearGradient(x, y, x2, y2);
        g.addColorStop(0, `rgba(255,244,200,${k})`);
        g.addColorStop(0.7, `rgba(255,200,110,${k * 0.8})`);
        g.addColorStop(1, 'rgba(255,160,80,0)');
        c.strokeStyle = g;
        c.lineWidth = 2.2 * k + 0.6;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x2, y2);
        c.stroke();
        c.fillStyle = `rgba(255,236,180,${k})`;
        c.beginPath();
        c.arc(x, y, 5 * k, 0, Math.PI * 2);
        c.fill();
      } else if (e.kind === 'spark') {
        const col = e.color ?? '#ffd27a';
        c.fillStyle = col;
        c.globalAlpha = k;
        for (let i = 0; i < 4; i++) {
          const a = i * 1.6 + (e.x + e.y) * 3;
          c.beginPath();
          c.arc(x + Math.cos(a) * (1 - k) * 12, y + Math.sin(a) * (1 - k) * 12, 2.4 * k + 0.5, 0, Math.PI * 2);
          c.fill();
        }
      } else if (e.kind === 'hit') {
        c.strokeStyle = e.color ?? '#ff8a70';
        c.globalAlpha = k;
        c.lineWidth = 2.4;
        for (let i = 0; i < 5; i++) {
          const a = i * 1.25 + e.x;
          c.beginPath();
          c.moveTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4);
          c.lineTo(x + Math.cos(a) * (10 + (1 - k) * 10), y + Math.sin(a) * (10 + (1 - k) * 10));
          c.stroke();
        }
      } else if (e.kind === 'heal') {
        c.globalAlpha = k;
        c.fillStyle = '#8fd67a';
        const yy = y - (1 - k) * 26;
        rr(c, x - 3, yy - 10, 6, 20, 1.5);
        c.fill();
        rr(c, x - 10, yy - 3, 20, 6, 1.5);
        c.fill();
      } else if (e.kind === 'build') {
        c.globalAlpha = k;
        c.strokeStyle = '#84d7b8';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(x, y, 8 + (1 - k) * 36, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = '#ffe1a0';
        for (let i = 0; i < 6; i++) {
          const a = i * 1.1 + 0.4;
          c.beginPath();
          c.arc(x + Math.cos(a) * (1 - k) * 34, y - 6 + Math.sin(a) * (1 - k) * 22 - (1 - k) * 18, 2.4, 0, Math.PI * 2);
          c.fill();
        }
      } else if (e.kind === 'text') {
        c.globalAlpha = Math.min(1, k * 2);
        c.font = '700 13px Russo One, Rubik, sans-serif';
        c.textAlign = 'center';
        c.fillStyle = 'rgba(8,16,15,0.85)';
        c.fillText(e.text ?? '', x + 1, y - (1 - k) * 34 + 1);
        c.fillStyle = e.color ?? '#84d7b8';
        c.fillText(e.text ?? '', x, y - (1 - k) * 34);
      } else if (e.kind === 'death') {
        c.globalAlpha = k;
        c.fillStyle = '#ff8a70';
        c.beginPath();
        c.arc(x, y - 8 - (1 - k) * 12, 5, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#2a1f1c';
        c.beginPath();
        c.arc(x - 2, y - 9 - (1 - k) * 12, 1.2, 0, Math.PI * 2);
        c.arc(x + 2, y - 9 - (1 - k) * 12, 1.2, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
  }

  private drawSelectionAndGhost(c: C2D, state: GameState, opts: RenderOptions): void {
    if (opts.selectedTile) {
      const { x, y } = opts.selectedTile;
      const pulse = 0.75 + 0.25 * Math.sin(opts.now * 0.006);
      c.strokeStyle = `rgba(132,215,184,${pulse})`;
      c.lineWidth = 2.6;
      rr(c, x * TILE + 1.5, y * TILE + 1.5, TILE - 3, TILE - 3, 6);
      c.stroke();
    }
    if (opts.buildType && opts.hoverTile) {
      const { x, y } = opts.hoverTile;
      const col = opts.placementValid ? '#84d7b8' : '#ff6b5e';
      c.save();
      c.fillStyle = col;
      c.globalAlpha = 0.26;
      rr(c, x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4, 5);
      c.fill();
      c.globalAlpha = 0.95;
      c.strokeStyle = col;
      c.lineWidth = 2.2;
      rr(c, x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4, 5);
      c.stroke();
      if (opts.placementValid) {
        c.globalAlpha = 0.62;
        const spr = this.sprite(opts.buildType, 0);
        c.drawImage(spr, (x + 0.5) * TILE - SPR_W / 2, (y + 1) * TILE - BASE_Y);
      }
      c.restore();
    }
    void state;
  }

  private drawLighting(
    c: C2D,
    state: GameState,
    opts: RenderOptions,
    tx: (wx: number) => number,
    ty: (wy: number) => number,
    zoom: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): void {
    const h = ((state.time % state.dayLength) / state.dayLength) * 24;
    let night = 0;
    if (h >= 20 && h < 23) night = (h - 20) / 3;
    else if (h >= 23 || h < 4.5) night = 1;
    else if (h >= 4.5 && h < 7) night = 1 - (h - 4.5) / 2.5;
    const wdark = state.weather === 'rain' ? 0.12 : state.weather === 'fog' ? 0.09 : state.weather === 'cloudy' ? 0.04 : 0;
    const dark = Math.min(0.72, night * 0.64 + wdark * (0.55 + night * 0.45));
    if (dark < 0.012) return;
    const oc = this.overlay.getContext('2d');
    if (!oc) return;
    const { viewW, viewH, dpr } = this;
    oc.setTransform(dpr, 0, 0, dpr, 0, 0);
    oc.globalCompositeOperation = 'source-over';
    oc.clearRect(0, 0, viewW, viewH);
    oc.fillStyle = `rgba(8,18,34,${dark})`;
    oc.fillRect(0, 0, viewW, viewH);

    const power = computePower(state);
    const lights: { sx: number; sy: number; r: number; warm: boolean }[] = [];
    for (let y = y0 - 1; y <= y1 + 1; y++) {
      for (let x = x0 - 1; x <= x1 + 1; x++) {
        const s = state.structures[tileKey(x, y)];
        if (!s || !s.done) continue;
        if (s.type === 'campfire') lights.push({ sx: tx((s.x + 0.5) * TILE), sy: ty((s.y + 0.5) * TILE - 8), r: 6.0 * TILE * zoom, warm: true });
        else if (s.type === 'lamp' && power.ok) lights.push({ sx: tx((s.x + 0.5) * TILE), sy: ty((s.y + 0.5) * TILE - 12), r: 6.4 * TILE * zoom, warm: true });
        else if (s.type === 'beacon' && s.active) lights.push({ sx: tx((s.x + 0.5) * TILE), sy: ty((s.y + 0.5) * TILE - 18), r: 4.5 * TILE * zoom, warm: true });
      }
    }
    oc.globalCompositeOperation = 'destination-out';
    for (const l of lights) {
      oc.drawImage(this.eraseStamp, l.sx - l.r, l.sy - l.r, l.r * 2, l.r * 2);
    }
    oc.globalCompositeOperation = 'source-over';
    c.drawImage(this.overlay, 0, 0, viewW, viewH);

    // Warm additive glow.
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      if (!l.warm) continue;
      const r = l.r * 0.85;
      c.globalAlpha = 0.3 + night * 0.45;
      c.drawImage(this.glowStamp, l.sx - r, l.sy - r, r * 2, r * 2);
    }
    c.restore();
    void opts;
  }

  private drawPostWeather(c: C2D, state: GameState, opts: RenderOptions): void {
    const w = state.weather;
    const now = opts.now;
    const { viewW, viewH } = this;
    if (w === 'fog') {
      c.save();
      for (let i = 0; i < 5; i++) {
        const bx = ((h2(i, 3, 1) * viewW + now * 0.012 * (i % 2 ? 1 : -1)) % (viewW + 400)) - 200;
        const by = h2(i, 8, 2) * viewH;
        const rad = 180 + h2(i, 9, 3) * 160;
        const g = c.createRadialGradient(bx, by, 0, bx, by, rad);
        g.addColorStop(0, 'rgba(214,228,224,0.1)');
        g.addColorStop(1, 'rgba(214,228,224,0)');
        c.fillStyle = g;
        c.fillRect(bx - rad, by - rad, rad * 2, rad * 2);
      }
      c.restore();
    } else if (w === 'rain') {
      c.save();
      c.strokeStyle = 'rgba(190,225,235,0.32)';
      c.lineWidth = 1.2;
      c.beginPath();
      const t = now * 0.001;
      for (let i = 0; i < 110; i++) {
        const speed = 1.4 + (i % 3) * 0.4;
        const rx = (h2(i, 11, 5) * (viewW + 200) + t * 120 * speed) % (viewW + 200) - 100;
        const ry = (h2(i, 17, 6) * (viewH + 100) + t * 900 * speed) % (viewH + 100) - 50;
        c.moveTo(rx, ry);
        c.lineTo(rx - 7, ry + 18 + (i % 3) * 4);
      }
      c.stroke();
      c.restore();
    } else if (w === 'cloudy') {
      c.fillStyle = 'rgba(40,55,60,0.05)';
      c.fillRect(0, 0, viewW, viewH);
    }
    void this.rainSeed;
  }

  private drawVignette(c: C2D): void {
    const { viewW, viewH } = this;
    const g = c.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.35, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(2,8,8,0.42)');
    c.fillStyle = g;
    c.fillRect(0, 0, viewW, viewH);
  }
}

export { DAY_LENGTH };
