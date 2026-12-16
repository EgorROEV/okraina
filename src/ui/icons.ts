import {
  Anvil, Armchair, Award, Axe, BatteryCharging, BedDouble, BookOpen, Boxes, BrickWall, Check, ChevronLeft, ChevronRight,
  CircleAlert, CircleDot, Clock, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSun, Cog, Construction,
  CookingPot, Crosshair, Crown, DoorClosed, DoorOpen, Download, Eraser, Eye, FastForward, Fence, Flag, FlaskConical, Gift,
  Hammer, Haze, Heart, HeartPulse, House, Info, Lamp, Leaf, List, LocateFixed, Lock, LogIn, Medal, Milestone, Moon, Mountain,
  Package, PanelTop, Pause, Pickaxe, Pill, Play, Radio, RadioTower, RefreshCw, Rocket, Salad, Save, ScrollText, Settings,
  Shield, Shovel, Skull, Sprout, Star, Store, Sun, Sword, Swords, Target, Timer, TriangleAlert, Trophy, Users, Utensils, Wind,
  Wrench, X, Zap, ZoomIn, ZoomOut, CircleHelp,
} from 'lucide';

type IconNode = readonly (readonly [string, Record<string, string | number>])[];

const MAP: Record<string, IconNode> = {
  anvil: Anvil as unknown as IconNode,
  armchair: Armchair as unknown as IconNode,
  award: Award as unknown as IconNode,
  axe: Axe as unknown as IconNode,
  'battery-charging': BatteryCharging as unknown as IconNode,
  'bed-double': BedDouble as unknown as IconNode,
  'book-open': BookOpen as unknown as IconNode,
  boxes: Boxes as unknown as IconNode,
  'brick-wall': BrickWall as unknown as IconNode,
  check: Check as unknown as IconNode,
  'chevron-left': ChevronLeft as unknown as IconNode,
  'chevron-right': ChevronRight as unknown as IconNode,
  'circle-alert': CircleAlert as unknown as IconNode,
  'circle-dot': CircleDot as unknown as IconNode,
  'circle-help': CircleHelp as unknown as IconNode,
  clock: Clock as unknown as IconNode,
  cloud: Cloud as unknown as IconNode,
  'cloud-drizzle': CloudDrizzle as unknown as IconNode,
  'cloud-fog': CloudFog as unknown as IconNode,
  'cloud-lightning': CloudLightning as unknown as IconNode,
  'cloud-rain': CloudRain as unknown as IconNode,
  'cloud-sun': CloudSun as unknown as IconNode,
  cog: Cog as unknown as IconNode,
  construction: Construction as unknown as IconNode,
  'cooking-pot': CookingPot as unknown as IconNode,
  crosshair: Crosshair as unknown as IconNode,
  crown: Crown as unknown as IconNode,
  'door-closed': DoorClosed as unknown as IconNode,
  'door-open': DoorOpen as unknown as IconNode,
  download: Download as unknown as IconNode,
  eraser: Eraser as unknown as IconNode,
  eye: Eye as unknown as IconNode,
  'fast-forward': FastForward as unknown as IconNode,
  fence: Fence as unknown as IconNode,
  flag: Flag as unknown as IconNode,
  'flask-conical': FlaskConical as unknown as IconNode,
  gift: Gift as unknown as IconNode,
  hammer: Hammer as unknown as IconNode,
  haze: Haze as unknown as IconNode,
  heart: Heart as unknown as IconNode,
  'heart-pulse': HeartPulse as unknown as IconNode,
  house: House as unknown as IconNode,
  info: Info as unknown as IconNode,
  lamp: Lamp as unknown as IconNode,
  leaf: Leaf as unknown as IconNode,
  list: List as unknown as IconNode,
  'locate-fixed': LocateFixed as unknown as IconNode,
  lock: Lock as unknown as IconNode,
  'log-in': LogIn as unknown as IconNode,
  medal: Medal as unknown as IconNode,
  milestone: Milestone as unknown as IconNode,
  moon: Moon as unknown as IconNode,
  mountain: Mountain as unknown as IconNode,
  package: Package as unknown as IconNode,
  'panel-top': PanelTop as unknown as IconNode,
  pause: Pause as unknown as IconNode,
  pickaxe: Pickaxe as unknown as IconNode,
  pill: Pill as unknown as IconNode,
  play: Play as unknown as IconNode,
  radio: Radio as unknown as IconNode,
  'radio-tower': RadioTower as unknown as IconNode,
  'refresh-cw': RefreshCw as unknown as IconNode,
  rocket: Rocket as unknown as IconNode,
  salad: Salad as unknown as IconNode,
  save: Save as unknown as IconNode,
  'scroll-text': ScrollText as unknown as IconNode,
  settings: Settings as unknown as IconNode,
  shield: Shield as unknown as IconNode,
  shovel: Shovel as unknown as IconNode,
  skull: Skull as unknown as IconNode,
  sprout: Sprout as unknown as IconNode,
  star: Star as unknown as IconNode,
  store: Store as unknown as IconNode,
  sun: Sun as unknown as IconNode,
  sword: Sword as unknown as IconNode,
  swords: Swords as unknown as IconNode,
  target: Target as unknown as IconNode,
  timer: Timer as unknown as IconNode,
  'triangle-alert': TriangleAlert as unknown as IconNode,
  trophy: Trophy as unknown as IconNode,
  users: Users as unknown as IconNode,
  utensils: Utensils as unknown as IconNode,
  wind: Wind as unknown as IconNode,
  wrench: Wrench as unknown as IconNode,
  x: X as unknown as IconNode,
  zap: Zap as unknown as IconNode,
  'zoom-in': ZoomIn as unknown as IconNode,
  'zoom-out': ZoomOut as unknown as IconNode,
};

export function hasIcon(name: string): boolean {
  return name in MAP || camelToKebab(name) in MAP;
}

function camelToKebab(s: string): string {
  return s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function toNode(name: string): IconNode {
  const key = name in MAP ? name : camelToKebab(name);
  return MAP[key] ?? MAP['circle-dot'];
}

function escAttr(v: string | number): string {
  return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** Returns a lucide SVG string. Accepts kebab-case (from data) or PascalCase names. */
export function ic(name: string, cls = ''): string {
  const node = toNode(name);
  let inner = '';
  for (const [tag, attrs] of node) {
    let a = '';
    for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (typeof v === 'string' || typeof v === 'number') a += ` ${k}="${escAttr(v)}"`;
    }
    inner += `<${tag}${a}/>`;
  }
  return `<svg class="ic ${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}
