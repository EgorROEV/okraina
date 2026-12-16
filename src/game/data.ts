import type {
  BuildableType,
  Lang,
  LocalizedText,
  ObjectType,
  ResourceKind,
  Skill,
  Trait,
} from './types';

export const TILE = 40;
export const MAP_W = 56;
export const MAP_H = 56;
export const DAY_LENGTH = 200;
export const START_HOUR = 8;
export const START_TIME = (DAY_LENGTH * START_HOUR) / 24;
export const SAVE_VERSION = 3;
export const MAX_PAWNS = 9;

export interface ResourceDef {
  name: LocalizedText;
  desc: LocalizedText;
  icon: string;
  color: string;
}

export const RESOURCES: Record<ResourceKind, ResourceDef> = {
  wood: {
    name: { ru: 'Древесина', en: 'Wood' },
    desc: { ru: 'Строительный материал из брёвен.', en: 'Building material from logs.' },
    icon: 'trees',
    color: '#c58a4a',
  },
  steel: {
    name: { ru: 'Сталь', en: 'Steel' },
    desc: { ru: 'Металл для станков, турелей и маяка.', en: 'Metal for benches, turrets and the beacon.' },
    icon: 'anvil',
    color: '#9fb4c7',
  },
  stone: {
    name: { ru: 'Камень', en: 'Stone' },
    desc: { ru: 'Прочные блоки для стен и мешков.', en: 'Sturdy blocks for walls and sandbags.' },
    icon: 'mountain',
    color: '#a8a39a',
  },
  food: {
    name: { ru: 'Продукты', en: 'Raw food' },
    desc: { ru: 'Сырые овощи и ягоды. Из них готовят обеды.', en: 'Raw vegetables and berries for cooking.' },
    icon: 'salad',
    color: '#7fbf5a',
  },
  meal: {
    name: { ru: 'Обеды', en: 'Meals' },
    desc: { ru: 'Сытная горячая еда. Хорошо поднимает настроение.', en: 'Hearty hot food. Lifts mood.' },
    icon: 'utensils',
    color: '#e8b25a',
  },
  medicine: {
    name: { ru: 'Медикаменты', en: 'Medicine' },
    desc: { ru: 'Нужны лекарю, чтобы поднять раненых на ноги.', en: 'Used by a doctor to treat the wounded.' },
    icon: 'pill',
    color: '#e77d7d',
  },
  herbs: {
    name: { ru: 'Травы', en: 'Herbs' },
    desc: { ru: 'Лечебные растения. Основа для медикаментов.', en: 'Medicinal plants. The base for medicine.' },
    icon: 'leaf',
    color: '#8bc48a',
  },
  components: {
    name: { ru: 'Механизмы', en: 'Components' },
    desc: { ru: 'Шестерни, провода и платы для сложных построек.', en: 'Gears, wires and boards for advanced structures.' },
    icon: 'cog',
    color: '#d5b45f',
  },
};

export const RESOURCE_ORDER: ResourceKind[] = [
  'wood',
  'steel',
  'stone',
  'food',
  'meal',
  'medicine',
  'herbs',
  'components',
];

export const SKILLS: Record<Skill, LocalizedText> = {
  mining: { ru: 'Добыча', en: 'Mining' },
  construction: { ru: 'Строительство', en: 'Construction' },
  cooking: { ru: 'Кулинария', en: 'Cooking' },
  farming: { ru: 'Земледелие', en: 'Farming' },
  shooting: { ru: 'Стрельба', en: 'Shooting' },
  melee: { ru: 'Ближний бой', en: 'Melee' },
  medicine: { ru: 'Медицина', en: 'Medicine' },
  research: { ru: 'Наука', en: 'Research' },
  crafting: { ru: 'Ремесло', en: 'Crafting' },
};

export const SKILL_ORDER: Skill[] = [
  'construction',
  'mining',
  'farming',
  'cooking',
  'research',
  'crafting',
  'medicine',
  'shooting',
  'melee',
];

export const TRAITS: Record<Trait, { name: LocalizedText; desc: LocalizedText }> = {
  hardworker: {
    name: { ru: 'Трудяга', en: 'Hard worker' },
    desc: { ru: 'Работает быстрее остальных.', en: 'Works faster than others.' },
  },
  optimist: {
    name: { ru: 'Оптимист', en: 'Optimist' },
    desc: { ru: 'Настроение всегда немного выше.', en: 'Mood is always a little higher.' },
  },
  pessimist: {
    name: { ru: 'Пессимист', en: 'Pessimist' },
    desc: { ru: 'Настроение всегда немного ниже.', en: 'Mood is always a little lower.' },
  },
  glutton: {
    name: { ru: 'Обжора', en: 'Glutton' },
    desc: { ru: 'Быстрее голодает.', en: 'Gets hungry faster.' },
  },
  nightowl: {
    name: { ru: 'Полуночник', en: 'Night owl' },
    desc: { ru: 'Бодрствует ночью и лучше работает в темноте.', en: 'Stays alert at night and works better after dark.' },
  },
  brave: {
    name: { ru: 'Смельчак', en: 'Brave' },
    desc: { ru: 'Стреляет точнее в бою.', en: 'Shoots more accurately in combat.' },
  },
  coward: {
    name: { ru: 'Осторожный', en: 'Cautious' },
    desc: { ru: 'Держится подальше от схватки.', en: 'Keeps away from the thick of a fight.' },
  },
  green_thumb: {
    name: { ru: 'Садовод', en: 'Green thumb' },
    desc: { ru: 'Собирает больше урожая.', en: 'Harvests more crops.' },
  },
  fast_learner: {
    name: { ru: 'Способный', en: 'Fast learner' },
    desc: { ru: 'Быстрее осваивает навыки.', en: 'Learns skills faster.' },
  },
};

export const WEAPONS: Record<string, { name: LocalizedText; damage: number; range: number; cooldown: number; ranged: boolean; icon: string }> = {
  revolver: {
    name: { ru: 'Револьвер', en: 'Revolver' },
    damage: 9,
    range: 5.2,
    cooldown: 1.5,
    ranged: true,
    icon: 'crosshair',
  },
  rifle: {
    name: { ru: 'Карабин', en: 'Carbine' },
    damage: 12,
    range: 7.2,
    cooldown: 1.9,
    ranged: true,
    icon: 'crosshair',
  },
  club: {
    name: { ru: 'Дубина', en: 'Club' },
    damage: 8,
    range: 1.35,
    cooldown: 1.4,
    ranged: false,
    icon: 'swords',
  },
};

export type BuildCategory = 'base' | 'living' | 'industry' | 'defense' | 'special' | 'natural';

export const BUILD_CATEGORIES: { id: BuildCategory; name: LocalizedText; icon: string }[] = [
  { id: 'base', name: { ru: 'База', en: 'Base' }, icon: 'brick-wall' },
  { id: 'living', name: { ru: 'Быт', en: 'Living' }, icon: 'flame' },
  { id: 'industry', name: { ru: 'Мастерские', en: 'Workshops' }, icon: 'hammer' },
  { id: 'defense', name: { ru: 'Оборона', en: 'Defense' }, icon: 'shield' },
  { id: 'special', name: { ru: 'Особые', en: 'Special' }, icon: 'radio-tower' },
];

export interface BuildingDef {
  name: LocalizedText;
  desc: LocalizedText;
  icon: string;
  category: BuildCategory;
  cost: Partial<Record<ResourceKind, number>>;
  /** Work in seconds at skill 5. Zero means instant placement. */
  work: number;
  hp: number;
  tech: string | null;
  blocks: boolean;
  buildable: boolean;
  powerUse?: number;
  powerGen?: number;
  powerCap?: number;
  light?: number;
  comfort?: number;
  order: number;
}

function b(
  name: [string, string],
  desc: [string, string],
  icon: string,
  category: BuildCategory,
  cost: Partial<Record<ResourceKind, number>>,
  work: number,
  hp: number,
  tech: string | null,
  blocks: boolean,
  extra: Partial<BuildingDef> = {},
): BuildingDef {
  return {
    name: { ru: name[0], en: name[1] },
    desc: { ru: desc[0], en: desc[1] },
    icon,
    category,
    cost,
    work,
    hp,
    tech,
    blocks,
    buildable: true,
    ...extra,
    order: extra.order ?? 999,
  };
}

function natural(name: [string, string], desc: [string, string], icon: string, hp: number): BuildingDef {
  return {
    name: { ru: name[0], en: name[1] },
    desc: { ru: desc[0], en: desc[1] },
    icon,
    category: 'natural',
    cost: {},
    work: 0,
    hp,
    tech: null,
    blocks: true,
    buildable: false,
    order: 999,
  };
}

export const BUILDINGS: Record<ObjectType, BuildingDef> = {
  wall_wood: b(
    ['Деревянная стена', 'Wooden wall'],
    ['Тёплая и дешёвая преграда для налётчиков.', 'A cheap, warm barrier against raiders.'],
    'panel-top',
    'base',
    { wood: 5 },
    6,
    150,
    null,
    true,
    { order: 1 },
  ),
  wall_stone: b(
    ['Каменная стена', 'Stone wall'],
    ['Надёжная стена, которую трудно пробить.', 'A sturdy wall that is hard to break through.'],
    'brick-wall',
    'base',
    { stone: 6 },
    10,
    300,
    'masonry',
    true,
    { order: 2 },
  ),
  door_wood: b(
    ['Дверь', 'Door'],
    ['Проход для поселенцев. Налётчики тоже умеют открывать двери.', 'A passage for colonists. Raiders can open doors too.'],
    'door-closed',
    'base',
    { wood: 6 },
    6,
    110,
    null,
    true,
    { order: 3 },
  ),
  sandbag: b(
    ['Мешки с песком', 'Sandbags'],
    ['Лёгкое укрытие, задерживает врага на пути в колонию.', 'Light cover that slows enemies approaching the colony.'],
    'shield',
    'defense',
    { stone: 3 },
    4,
    190,
    null,
    true,
    { order: 4 },
  ),
  bed: b(
    ['Кровать', 'Bed'],
    ['Поселенец спит здесь и восстанавливает силы быстрее.', 'A colonist sleeps here and recovers energy faster.'],
    'bed-double',
    'living',
    { wood: 12 },
    8,
    90,
    null,
    false,
    { order: 10, comfort: 8 },
  ),
  medical_bed: b(
    ['Медкровать', 'Medical bed'],
    ['Раненые быстрее приходят в себя, а лекарь работает эффективнее.', 'The wounded recover faster and doctors work more effectively.'],
    'heart-pulse',
    'living',
    { wood: 12, medicine: 2, components: 1 },
    12,
    100,
    'medicine',
    false,
    { order: 11, comfort: 6, powerUse: 0 },
  ),
  campfire: b(
    ['Костёр', 'Campfire'],
    ['Светит ночью и поднимает настроение всем рядом.', 'Lights the night and lifts everyone’s mood nearby.'],
    'flame',
    'living',
    { wood: 10 },
    4,
    70,
    null,
    false,
    { order: 12, light: 5.5, comfort: 6 },
  ),
  stove: b(
    ['Плита', 'Stove'],
    ['Готовит сытные обеды из продуктов.', 'Cooks hearty meals from raw food.'],
    'cooking-pot',
    'living',
    { steel: 15, wood: 8 },
    10,
    130,
    'cooking',
    false,
    { order: 13 },
  ),
  table: b(
    ['Стол', 'Table'],
    ['За столом обед приносит больше радости.', 'Meals bring more joy when eaten at a table.'],
    'utensils',
    'living',
    { wood: 10 },
    6,
    80,
    null,
    false,
    { order: 14, comfort: 4 },
  ),
  chair: b(
    ['Стул', 'Chair'],
    ['Уютное место для отдыха.', 'A cozy place to sit.'],
    'armchair',
    'living',
    { wood: 4 },
    3,
    50,
    null,
    false,
    { order: 15, comfort: 2 },
  ),
  lamp: b(
    ['Фонарь', 'Lamp'],
    ['Освещает колонию ночью. Требует электроэнергию.', 'Lights the colony at night. Needs electricity.'],
    'lamp',
    'living',
    { steel: 8, components: 1 },
    6,
    70,
    'electricity',
    false,
    { order: 16, powerUse: 1, light: 6.5, comfort: 3 },
  ),
  research: b(
    ['Научный стол', 'Research bench'],
    ['Здесь изучают новые технологии. Нужен свет и голова.', 'Used to study new technologies.'],
    'flask-conical',
    'industry',
    { wood: 20, steel: 15 },
    12,
    120,
    null,
    false,
    { order: 20 },
  ),
  workbench: b(
    ['Верстак', 'Workbench'],
    ['Делает механизмы из стали и медикаменты из трав.', 'Turns steel into components and herbs into medicine.'],
    'hammer',
    'industry',
    { wood: 20, steel: 15 },
    12,
    130,
    'crafting',
    false,
    { order: 21 },
  ),
  generator: b(
    ['Ветряк', 'Wind turbine'],
    ['Вырабатывает энергию. В дождь и непогоду работает слабее.', 'Generates power. Weaker in rain and bad weather.'],
    'wind',
    'industry',
    { steel: 25, wood: 10, components: 3 },
    16,
    180,
    'electricity',
    false,
    { order: 22, powerGen: 10 },
  ),
  battery: b(
    ['Аккумулятор', 'Battery'],
    ['Запасает излишки энергии для ночи и осады.', 'Stores surplus energy for the night and sieges.'],
    'battery-charging',
    'industry',
    { steel: 20, components: 3 },
    14,
    140,
    'electricity',
    false,
    { order: 23, powerCap: 140 },
  ),
  turret: b(
    ['Автотурель', 'Auto-turret'],
    ['Сама стреляет по налётчикам. Требует энергии.', 'Automatically fires at raiders. Needs power.'],
    'crosshair',
    'defense',
    { steel: 25, components: 5 },
    16,
    220,
    'gunsmithing',
    false,
    { order: 30, powerUse: 2 },
  ),
  farm: b(
    ['Грядка', 'Farm plot'],
    ['Поселенцы сами засеют её и соберут урожай. В дождь растёт быстрее.', 'Colonists sow and harvest it. Grows faster in rain.'],
    'sprout',
    'base',
    {},
    3,
    60,
    null,
    false,
    { order: 6 },
  ),
  stockpile: b(
    ['Склад', 'Stockpile zone'],
    ['Сюда поселенцы складывают добытые ресурсы. Ставится без затрат.', 'Colonists haul resources here. Free to place.'],
    'boxes',
    'base',
    {},
    0,
    9999,
    null,
    false,
    { order: 5 },
  ),
  beacon: b(
    ['Сигнальный маяк', 'Signal beacon'],
    ['Соберите маяк, включите его и удержите колонию до прилёта эвакуации.', 'Build it, switch it on and hold the colony until evacuation arrives.'],
    'radio-tower',
    'special',
    { steel: 60, components: 20, wood: 10 },
    20,
    260,
    'radio',
    false,
    { order: 40, powerUse: 6 },
  ),
  tree: natural(['Дерево', 'Tree'], ['Источник древесины.', 'A source of wood.'], 'tree-pine', 45),
  bush: natural(['Ягодный куст', 'Berry bush'], ['Даёт продукты.', 'Yields raw food.'], 'berry', 30),
  herb: natural(['Лечебные травы', 'Herb patch'], ['Дают травы для медикаментов.', 'Yields herbs for medicine.'], 'leaf', 22),
};

export const BUILD_ORDER: BuildableType[] = (Object.keys(BUILDINGS) as ObjectType[])
  .filter((t) => BUILDINGS[t].buildable)
  .sort((a, b) => BUILDINGS[a].order - BUILDINGS[b].order) as BuildableType[];

export interface TechDef {
  id: string;
  name: LocalizedText;
  desc: LocalizedText;
  cost: number;
  icon: string;
  requires: string[];
  unlocks: ObjectType[];
}

export const TECHS: TechDef[] = [
  {
    id: 'agriculture',
    name: { ru: 'Агрономия', en: 'Agriculture' },
    desc: { ru: 'Открывает грядки. Свои овощи — основа долгой осады.', en: 'Unlocks farm plots. Home-grown food is the key to a long siege.' },
    cost: 30,
    icon: 'sprout',
    requires: [],
    unlocks: ['farm'],
  },
  {
    id: 'cooking',
    name: { ru: 'Полевая кухня', en: 'Field kitchen' },
    desc: { ru: 'Открывает плиту для приготовления сытных обедов.', en: 'Unlocks the stove for cooking hearty meals.' },
    cost: 40,
    icon: 'cooking-pot',
    requires: [],
    unlocks: ['stove'],
  },
  {
    id: 'crafting',
    name: { ru: 'Слесарное дело', en: 'Metalwork' },
    desc: { ru: 'Открывает верстак: механизмы и медикаменты.', en: 'Unlocks the workbench: components and medicine.' },
    cost: 50,
    icon: 'hammer',
    requires: [],
    unlocks: ['workbench'],
  },
  {
    id: 'masonry',
    name: { ru: 'Каменная кладка', en: 'Masonry' },
    desc: { ru: 'Открывает прочные каменные стены.', en: 'Unlocks sturdy stone walls.' },
    cost: 55,
    icon: 'brick-wall',
    requires: [],
    unlocks: ['wall_stone'],
  },
  {
    id: 'medicine',
    name: { ru: 'Полевая медицина', en: 'Field medicine' },
    desc: { ru: 'Открывает медкровати для раненых.', en: 'Unlocks medical beds for the wounded.' },
    cost: 65,
    icon: 'heart-pulse',
    requires: ['cooking'],
    unlocks: ['medical_bed'],
  },
  {
    id: 'electricity',
    name: { ru: 'Электричество', en: 'Electricity' },
    desc: { ru: 'Открывает ветряк, аккумулятор и фонари.', en: 'Unlocks the wind turbine, battery and lamps.' },
    cost: 70,
    icon: 'zap',
    requires: ['crafting'],
    unlocks: ['generator', 'battery', 'lamp'],
  },
  {
    id: 'gunsmithing',
    name: { ru: 'Оружейная мастерская', en: 'Gunsmithing' },
    desc: { ru: 'Открывает автотурель для защиты колонии.', en: 'Unlocks the auto-turret to defend the colony.' },
    cost: 85,
    icon: 'crosshair',
    requires: ['crafting', 'masonry'],
    unlocks: ['turret'],
  },
  {
    id: 'radio',
    name: { ru: 'Радиосвязь', en: 'Radio link' },
    desc: { ru: 'Открывает сигнальный маяк — путь домой.', en: 'Unlocks the signal beacon — the way home.' },
    cost: 100,
    icon: 'radio-tower',
    requires: ['electricity'],
    unlocks: ['beacon'],
  },
];

export const TECH_BY_ID: Record<string, TechDef> = Object.fromEntries(TECHS.map((t) => [t.id, t]));

export const START_UNLOCKED: BuildableType[] = [
  'wall_wood',
  'door_wood',
  'sandbag',
  'bed',
  'campfire',
  'research',
  'table',
  'chair',
  'stockpile',
];

/** Days on which raids arrive (1-based). */
export const RAID_DAYS = [4, 7, 10, 14, 18, 22, 26, 30, 35, 40, 46, 52, 60];

export function nextRaidTime(index: number, dayLength: number): number {
  const base = RAID_DAYS[RAID_DAYS.length - 1];
  const extra = index >= RAID_DAYS.length ? (index - RAID_DAYS.length + 1) * 6 : 0;
  const day = (RAID_DAYS[index] ?? base + extra) - 1;
  return day * dayLength + (9 / 24) * dayLength;
}

export const TUTORIAL_GOALS: { id: string; key: string; hint: string; target: number; action?: 'build' | 'research' }[] = [
  { id: 'campfire', key: 'goal.campfire', hint: 'goal.campfire.how', target: 1, action: 'build' },
  { id: 'bed', key: 'goal.bed', hint: 'goal.bed.how', target: 2, action: 'build' },
  { id: 'bench', key: 'goal.bench', hint: 'goal.bench.how', target: 1, action: 'build' },
  { id: 'research', key: 'goal.research', hint: 'goal.research.how', target: 1, action: 'research' },
  { id: 'farm', key: 'goal.farm', hint: 'goal.farm.how', target: 2, action: 'build' },
  { id: 'stove', key: 'goal.stove', hint: 'goal.stove.how', target: 1, action: 'build' },
  { id: 'beacon', key: 'goal.beacon', hint: 'goal.beacon.how', target: 1, action: 'build' },
];

export const BEACON_HOLD_SECONDS = 150;

export const PALETTE = {
  ink: '#0d1512',
  night: '#0a1518',
  panel: '#14211f',
  panelLight: '#1d2f2b',
  line: '#334a43',
  parchment: '#f2e8d5',
  sand: '#d8c39b',
  amber: '#ffb454',
  ember: '#ff7a3c',
  mint: '#84d7b8',
  teal: '#2f8f83',
  danger: '#ff6b5e',
  good: '#8fd67a',
  info: '#7fc5e8',
  muted: '#8fa39b',
};

export const PAWN_COLORS = {
  skins: ['#f1c7a1', '#e2ad81', '#c98f63', '#8e5f42', '#6b432f', '#f5d4b5'],
  hairs: ['#2b2118', '#4b3323', '#6f4a2a', '#b17a3f', '#d8c08a', '#9a9a9a', '#1e1e22', '#8c3b2a'],
  shirts: ['#3f8f88', '#c46a3a', '#5d6fb2', '#a7a24a', '#9a4d6a', '#3f6a4d', '#b8893d', '#5d7f9d'],
  pants: ['#2e3d46', '#3c342c', '#4a4038', '#2c3a2e', '#333344'],
};

export const COLONIST_NAMES = [
  'Илья Ветров',
  'Мира Соколова',
  'Тимур Волков',
  'Ася Лебедева',
  'Марк Орлов',
  'Лада Морозова',
  'Егор Соловьёв',
  'Нина Крылова',
  'Артём Громов',
  'Вера Полякова',
  'Дан Киселёв',
  'Зоя Романова',
];

export const RAIDER_NAMES = ['Серый', 'Клык', 'Ржавый', 'Барс', 'Шрам', 'Тень', 'Гвоздь', 'Пласт', 'Уголёк', 'Ворон', 'Свист', 'Кремень'];

export function loc(text: LocalizedText, lang: Lang): string {
  return text[lang] ?? text.ru;
}

export function uid(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 9);
}

