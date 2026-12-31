import type { TYPES } from './clothes/kinds.ts';
import type { Language } from './languages.ts';
import type { CARE_RULES } from './laundry/care-rules.ts';
import type { TONES } from './stylist/tones.ts';

export type GarmentType = keyof typeof TYPES;
export type Slot = 'outer' | 'mid' | 'top' | 'bottom' | 'full' | 'shoes' | 'extra' | 'base';
export type Occasion = 'casual' | 'street' | 'smartcasual' | 'smart' | 'sporty';

export type Texture =
  | 'jersey'
  | 'rib'
  | 'cable'
  | 'waffle'
  | 'cord'
  | 'twill'
  | 'denim'
  | 'oxford'
  | 'knit'
  | 'melange'
  | 'fleece'
  | 'leather'
  | 'satin'
  | 'linen';

export type Pattern = 'plain' | 'stripe' | 'check' | 'print' | 'colourblock';

export interface Fibre {
  fibre: string;
  pct: number;
}

export interface Care {
  wash: 'machine' | 'wool' | 'hand' | 'dryclean' | 'wipe';
  temp?: number;
  mild?: boolean;
  tumble?: boolean;
  heat?: 1 | 2;
  iron: 0 | 1 | 2;
  bleach: boolean;
}

export type CareRule = keyof typeof CARE_RULES;

export interface GarmentLabels {
  says?: { text: string; where?: string }[];
  logos?: string[];
  shows?: string[];
  shade?: string[];
  surface?: string[];
  wear?: string[];
  details?: string[];
  kinds?: string[];
}

export interface GarmentFit {
  chest?: number;
  shoulder?: number;
  length?: number;
  sleeve?: number;
  waist?: number;
  hip?: number;
  rise?: number;
  inseam?: number;
  hem?: number;
}

export interface Art {
  type: string;
  color: string;
  color2?: string;
  accent?: string;
  sole?: string;
  lace?: string;
  tex?: string;
  cut?: 'straight' | 'slim' | 'wide';
}

export type Source = 'label' | 'shop' | 'order' | 'receipt' | 'photo' | 'you' | 'guess';
export type ItemStatus = 'ready' | 'basket' | 'washing' | 'away' | 'packed' | 'repair';

export interface ItemPhotos {
  front?: string;
  back?: string;
  texture?: string;
  label?: string;
  labelMore?: string[];
  more?: string[];
  cut?: string;
  flat?: string;
  shop?: string;
  worn?: 'busy' | 'later' | 'done';
  shown?: 'flat' | 'cut' | 'shop' | 'front';
}

export type After = 'laundry' | 'worn' | 'wardrobe';

export interface Worded {
  from: string;
  to: string;
  lang: Language;
}

export interface Item {
  id: string;
  type: GarmentType;
  name: string;
  brand: string;
  colour: string;
  hex: string;
  pattern: Pattern;
  texture: Texture;
  size: string;
  comp: Fibre[];
  care?: Care;
  careRules?: CareRule[];
  origin?: string;
  fit?: GarmentFit;
  code?: string;
  price?: number;
  currency?: string;
  store?: string;
  url?: string;
  bought?: number;
  f?: number;
  warm?: number;
  look?: string;
  labels?: GarmentLabels;
  words?: { name?: Worded; colour?: Worded };
  calls?: string[];
  styles?: Occasion[];
  after?: After;
  swing?: number;
  rain?: boolean;
  home?: boolean;
  sport?: boolean;
  tags: string[];
  notes?: string;
  status: ItemStatus;
  washAt?: number;
  load?: string;
  washMin?: number;
  wears: number;
  total: number;
  last?: number;
  photos: ItemPhotos;
  art?: Art;
  src: Partial<
    Record<
      | 'name'
      | 'brand'
      | 'type'
      | 'colour'
      | 'comp'
      | 'care'
      | 'careRules'
      | 'origin'
      | 'size'
      | 'price'
      | 'fit'
      | 'code'
      | 'look'
      | 'styles',
      Source
    >
  >;
  sample?: boolean;
  created: number;
  updated: number;
}

export type Fabric =
  | 'cotton'
  | 'synthetic'
  | 'mixed'
  | 'delicate'
  | 'wool'
  | 'silk'
  | 'denim'
  | 'dark'
  | 'shirts'
  | 'sport'
  | 'outdoor'
  | 'down'
  | 'towels'
  | 'hand';

export type Action = 'normal' | 'mild' | 'verymild';
export type Dryness = 'iron' | 'cupboard' | 'extra' | 'time';

export interface Programme {
  id: string;
  name: string;
  use: 'wash' | 'dry' | 'washdry' | 'other';
  fabrics: Fabric[];
  special?: Fabric;
  action: Action;
  temps: number[];
  spin?: number;
  kg?: number;
  minutes?: number;
  level?: Dryness;
  quick?: boolean;
  softener?: boolean;
  about?: string;
  page?: number;
  unsure: ('name' | 'temps' | 'spin' | 'kg' | 'fabrics' | 'level')[];
  by: 'manual' | 'you' | 'example';
}

export interface MachineManual {
  title: string;
  url?: string;
  pages?: number;
  file?: boolean;
  other?: boolean;
  at: number;
}

export interface Machine {
  brand: string;
  model: string;
  kg?: number;
  dryKg?: number;
  sample?: boolean;
  spins: number[];
  drawer: { main?: string; softener?: string };
  programmes: Programme[];
  notes: { text: string; page?: number }[];
  manual?: MachineManual;
  state: 'working' | 'ready' | 'failed';
  step?: string;
  error?: string;
  found?: { title: string; url: string; exact: boolean }[];
  models?: string[];
  at: number;
}

export interface Weather {
  temp: number;
  rain: boolean;
}

export interface Plan {
  id: string;
  title: string;
  occ: Occasion;
  at: number;
  place?: string;
  temp?: number;
  rain?: boolean;
  ids?: string[];
  skip?: number;
  source: 'you' | 'calendar';
  uid?: string;
  hidden?: boolean;
}

export interface SavedOutfit {
  id: string;
  name: string;
  ids: string[];
  created: number;
}

export interface Trip {
  id: string;
  place: string;
  lat?: number;
  lon?: number;
  from: number;
  days: number;
  temp?: number;
  rain?: boolean;
  acts: Occasion[];
  packed: string[];
  swaps?: Record<number, string[]>;
  laundry?: boolean;
  state?: 'planned' | 'away' | 'done';
  weather?: {
    temp: number;
    min: number;
    max: number;
    rain: boolean;
    kind: 'forecast' | 'usual';
    key: string;
    at: number;
    set?: { temp?: boolean; rain?: boolean };
  };
  how?: TripHow;
}

export interface TripHow {
  what?: Record<number, string>;
  sweat?: Record<number, 0 | 1 | 2>;
  wash?: number[];
  bag?: 'hand';
  not?: string[];
  sky?: {
    key: string;
    at: number;
    days: (TripSky | null)[];
  };
}

export interface TripSky extends Sky {
  temp: number;
  min: number;
  max: number;
  rain: boolean;
}

export interface Wearing {
  ids: string[];
  since: number;
  occ: Occasion;
  planId?: string;
}

export type Did = 'again' | 'worn' | 'basket' | 'washing';

export interface Outing {
  id: string;
  at: number;
  occ: Occasion;
  planId?: string;
  home?: boolean;
  ids: string[];
  did: Record<string, Did>;
  moved?: string[];
  was?: Record<string, Partial<Item>>;
  passed?: string[];
  end?: number;
}

export interface WearLog {
  id: string;
  at: number;
  ids: string[];
  occ: Occasion;
  photo?: string;
  feel?: 'cold' | 'right' | 'warm';
  like?: 1 | -1;
}

export interface Body {
  height?: number;
  chest?: number;
  waist?: number;
  hip?: number;
  shoulder?: number;
  arm?: number;
  inseam?: number;
  refs?: { top?: string; mid?: string; outer?: string; bottom?: string; full?: string };
}

export type BodyRange = [least: number, most: number];

export interface BodyChart {
  chest?: BodyRange;
  waist?: BodyRange;
  hip?: BodyRange;
}

export type Tone = keyof typeof TONES;
export type Cut = 'slim' | 'straight' | 'wide';
export type Build = 'slim' | 'average' | 'athletic' | 'broad' | 'full';

export interface StyleRule {
  id: string;
  say: 'never' | 'love';
  slot?: Slot;
  type?: GarmentType;
  tone?: Tone;
  cut?: Cut;
  pattern?: Pattern;
  at: number;
  from?: 'pictures' | 'board';
}

export interface LikedLooks {
  at: number;
  pictures: number;
  words: string;
  onYou: string[];
}

export interface LookPiece {
  type: GarmentType;
  colour: string;
  hex: string;
  pattern: Pattern;
  cut?: Cut;
}

export interface SavedLook {
  id: string;
  style: Occasion;
  about: string;
  pieces: LookPiece[];
}

export interface LookBoard {
  url: string;
  name: string;
  reading?: boolean;
  checked?: number;
  problem?: 'gone' | 'away';
  looks: SavedLook[];
}

export interface Look {
  skin?: string;
  hair?: string;
  eyes?: string;
  bald?: boolean;
  born?: number;
  seems?: 'younger' | 'same' | 'older';
  build?: Build;
  tones?: Partial<Record<Tone, number>>;
  rules?: StyleRule[];
  note?: string;
  liked?: LikedLooks;
  board?: LikedLooks;
  src?: Partial<Record<'skin' | 'hair' | 'eyes' | 'build', 'photo' | 'you'>>;
  derived?: {
    shape: {
      tall?: 'short' | 'average' | 'tall';
      build?: Build;
      line?: 'v' | 'straight' | 'hourglass' | 'hips';
      legs?: 'short' | 'average' | 'long';
    };
    age?: number;
  };
}

export interface Advice {
  at: number;
  ideas: Item[];
  why: Record<string, string>;
  sum?: string;
  suits?: string[];
  avoid?: string[];
  pieces?: { id: string; works: boolean; text: string }[];
}

export type BodySide = 'front' | 'threequarter' | 'side' | 'back' | 'face';

export interface BodyPhoto {
  id: string;
  kind: BodySide | 'studio';
  at: number;
}

export interface LegalPages {
  terms: string;
  privacy: string;
}

export interface Settings {
  name?: string;
  place?: { name: string; lat: number; lon: number };
  country: string;
  currency: string;
  language: Language;
  dept: 'men' | 'women' | 'any';
  dryer: boolean;
  washDays: number[];
  dries?: Programme[];
  warm: number;
  homeSet: string[];
  body: Body;
  look: Look;
  likes: Record<string, number>;
  sizes: Record<string, string>;
  budget?: number;
  shops: string[];
  dealsEvery: 'never' | 'daily' | 'weekly';
  mailEvery: 'never' | 'daily' | 'weekly';
  mailShops: string[];
  notifyAt: number;
  ntfy?: string;
  morning: boolean;
  calendars: string[];
  onboarded: boolean;
  adultConfirmed: boolean;
  flatAuto: boolean;
  fitAuto: boolean;
  shareUsage: boolean;
}

export interface Draft {
  id: string;
  from: 'photos' | 'code' | 'link' | 'mail' | 'receipt';
  state: 'working' | 'ready' | 'failed';
  step?: string;
  error?: string;
  item: Partial<Item>;
  unsure: string[];
  notes?: string[];
  candidates?: ShopMatch[];
  sizes?: string[];
  orderId?: string;
  orderedAt?: number;
  created: number;
}

export interface ShopMatch {
  name: string;
  brand?: string;
  url: string;
  image?: string;
  price?: number;
  currency?: string;
  colour?: string;
  code?: string;
  why?: string;
}

export interface CheckResult {
  id: 'light' | 'sharp' | 'frame' | 'cast' | 'weave' | 'size' | 'read';
  state: 'ok' | 'warn' | 'bad';
  label: string;
  tip?: string;
}

export interface PhotoCheck {
  ok: boolean;
  results: CheckResult[];
  colour: string;
  metrics: Record<string, number>;
}

export interface PictureCall {
  key: string;
  model: string;
  at: number;
  state: 'sending' | 'sent' | 'done' | 'failed';
  id?: string;
  media?: string[];
  closed?: boolean;
  checked?: Record<string, CheckedVersion | null>;
}

export type CheckedVersion = FlatLay['candidates'][number] & { mistakes: string[] };

export interface FlatLay {
  id: string;
  itemId: string;
  state: 'working' | 'ready' | 'failed';
  step?: string;
  parts?: string[];
  calls?: PictureCall[];
  error?: string;
  candidates: {
    media: string;
    model?: string;
    score: number;
    checks: { name: string; ok: boolean; note?: string }[];
  }[];
  created: number;
}

export interface TryOn {
  id: string;
  ids: string[];
  photo: string;
  state: 'working' | 'ready' | 'failed';
  error?: string;
  media?: string;
  model?: string;
  created: number;
  keep?: boolean;
  step?: string;
  checks?: { name: string; ok: boolean; note?: string }[];
  calls?: PictureCall[];
  product?: Partial<Item>;
}

export type Refusal = 'style' | 'colour' | 'fit' | 'price' | 'have';

export interface Deal {
  id: string;
  title: string;
  shop: string;
  url: string;
  image?: string;
  price: number;
  was?: number;
  currency: string;
  size?: string;
  inStock?: boolean;
  checked: number;
  why: string;
  forGap?: string;
  watchId?: string;
  state: 'new' | 'saved' | 'hidden' | 'bought';
  verified: boolean;
  priceConfirmed?: boolean;
  found?: number;
  item?: Partial<Item>;
  reasons?: string[];
  with?: string[];
  discarded?: number;
  refused?: Refusal;
}

export interface FindsInfo {
  style?: { words: string; at: number; pieces: number; isCorrected: boolean };
  lessons: { key: string; words: string }[];
  last?: { at: number; found?: number };
}

export interface ShopPage {
  shop: string;
  image?: string;
  price?: number;
  currency?: string;
  item: Partial<Item>;
}

export interface Watch {
  id: string;
  url: string;
  title: string;
  image?: string;
  size?: string;
  target?: number;
  price?: number;
  currency?: string;
  low?: number;
  last?: number;
  state: 'on' | 'off' | 'broken';
  error?: string;
  inStock?: boolean;
  fails?: number;
  next?: number;
  created?: number;
  prices?: { at: number; price: number }[];
}

export interface WatchedProduct extends Watch {
  item?: Partial<Item>;
}

export interface Rates {
  at: number;
  of: Record<string, number>;
}

export interface Notice {
  id: string;
  key: string;
  kind: 'wash' | 'plan' | 'trip' | 'deal' | 'mail' | 'job' | 'setup';
  title: string;
  body?: string;
  link?: string;
  at: number;
  due?: number;
}

export interface Tablet {
  id: string;
  name: string;
  created: number;
  seen?: number;
}

export interface Integration {
  id: 'mail' | 'calendar' | 'weather' | 'push' | 'ntfy';
  state: 'on' | 'off' | 'error';
  detail?: string;
  checked?: number;
}

export interface Sky {
  code?: number;
  chance?: number;
  wind?: number;
  night?: boolean;
}

export interface Hour extends Sky {
  at: number;
  temp: number;
  feels: number;
  rain: number;
}

export interface Forecast {
  source?: 'met-norway';
  place: string;
  fetched: number;
  now: Weather & Sky & { feels: number; humidity?: number };
  days: (Sky & {
    date: string;
    min: number;
    max: number;
    rain: number;
    sunrise?: number;
    sunset?: number;
  })[];
  hours: Hour[];
}

export interface ZoneChange {
  zone: string;
  from: number;
}

export interface State {
  rev: number;
  now: number;
  zones?: ZoneChange[];
  role: 'owner' | 'tablet';
  stale?: boolean;
  items: Item[];
  plans: Plan[];
  trips: Trip[];
  day: Outing[];
  again: string[];
  emptied?: string[];
  wearing: Wearing | null;
  homeAt: number | null;
  log: WearLog[];
  rates?: Rates;
  outfits: SavedOutfit[];
  skips?: Record<string, number[]>;
  settings: Settings;
  forecast: Forecast | null;
  drafts: Draft[];
  notices: Notice[];
  deals: Deal[];
  watches: WatchedProduct[];
  who?: string;
  me?: {
    name: string;
    email: string;
    admin: boolean;
    way?: 'password' | 'none';
    hasPassword?: boolean;
    legal?: LegalPages;
    isCounted?: boolean;
    bodyConsent?: 'needed' | 'given';
  };
  wall?: { id: string; name: string; on: boolean }[];
  advice?: Advice;
  board?: LookBoard;
  machine?: Machine;
  dryer?: Machine;
  flatlays: FlatLay[];
  tryons: TryOn[];
  bodyPhotos: BodyPhoto[];
  shopPictures?: string[];
  integrations: Integration[];
  tablets: Tablet[];
  can?: {
    read: boolean;
    chat?: boolean;
    search: boolean;
    pictures: boolean;
    tryon: boolean;
    hear?: boolean;
    speak?: boolean;
    assistant?: boolean;
    gmail?: boolean;
    googleCalendar?: boolean;
    pinterest?: boolean;
  };
}

export type ChatCard =
  | { kind: 'trip' | 'plan' | 'draft'; id: string }
  | { kind: 'items'; id: string; ids: string[] }
  | { kind: 'looks'; id: string; looks: { style: Occasion; ids: string[] }[] }
  | { kind: 'wash'; id: string; ids: string[] }
  | {
      kind: 'choices';
      id: string;
      questions: { question: string; choices: { label: string; item?: string }[] }[];
    };

export interface ChatDone {
  id: string;
  text: string;
  title?: string;
  ids?: string[];
  was?: Item[];
  undo?: string;
  undone?: boolean;
  at: number;
}

export interface ChatAsk {
  id: string;
  text: string;
  groups: { words: string; ids: string[]; chosen?: string }[];
  state: 'open' | 'done' | 'none';
}

export type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'data-card'; id?: string; data: ChatCard }
  | { type: 'data-done'; id?: string; data: ChatDone }
  | { type: 'data-ask'; id?: string; data: ChatAsk };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  parts: ChatPart[];
  metadata?: { about?: string };
}

export interface ApiError {
  error: string;
  code: string;
}

export interface Changed<T = unknown> {
  ok: true;
  rev: number;
  undo?: string;
  data?: T;
}
