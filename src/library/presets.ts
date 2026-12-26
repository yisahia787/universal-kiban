import type { Board, BoardTerminal, BoardTrack, BoardType, Hole, HoleOffset, MountingHole } from '../model/types';

export interface BoardPreset {
  id: string;
  group: string;
  name: string;
  url?: string;
  cols: number;
  rows: number;
  widthMm: number;
  heightMm: number;
  /** 基板の左端・上端から最初の穴の中心までの距離 */
  marginMm: number;
  marginYMm: number;
  type: BoardType;
  mountingHoles: MountingHole[];
  outlineMm?: [number, number][];
  missing?: Hole[];
  offsets?: HoleOffset[];
  tracks?: BoardTrack[];
  exposedTracks?: boolean;
  terminals?: BoardTerminal[];
  /** 特徴の説明（UI に表示する） */
  note?: string;
  /** 確認できていない項目（UI に表示する） */
  unverified?: string;
}

const P = 2.54;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** 穴の格子が基板の中央にあるときの余白 */
const centered = (cols: number, rows: number, widthMm: number, heightMm: number) => ({
  cols,
  rows,
  widthMm,
  heightMm,
  marginMm: round2((widthMm - (cols - 1) * P) / 2),
  marginYMm: round2((heightMm - (rows - 1) * P) / 2),
});

/** 四隅の取付穴（各辺からの距離 inset） */
const corners = (w: number, h: number, inset: number, dMm: number): MountingHole[] =>
  [inset, h - inset].flatMap((yMm) => [inset, w - inset].map((xMm) => ({ xMm: round2(xMm), yMm: round2(yMm), dMm })));

/** 格子のうち、穴のない位置を列挙する */
function without(cols: number, rows: number, has: (x: number, y: number) => boolean): Hole[] {
  const out: Hole[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (!has(x, y)) out.push([x, y]);
  return out;
}

const col = (x: number, y0: number, y1: number): Hole[] => range(y0, y1).map((y) => [x, y]);
const row = (y: number, x0: number, x1: number): Hole[] => range(x0, x1).map((x) => [x, y]);

const SUN = 'https://shop.sunhayato.co.jp/products/';
const G_AKIZUKI = '秋月電子';
const G_SUN = 'サンハヤト（全面ドット）';
const G_SUN_PATTERN = 'サンハヤト（配線パターン付き）';
const G_ARDUINO = 'Arduino シールド用';
const G_RPI = 'Raspberry Pi 用';
const G_GENERIC = '汎用の両面基板（ガラスエポキシ）';

// ---- 秋月電子 ----

// 商品ページ・図面（p3229_katamen_c.pdf）: 72×47mm、片面、CEM-3、ピッチ 2.54mm、
// 穴 375 個（25×15）・穴径 1mm、取付穴 φ3.2mm×4（各辺から 3mm）、厚さ 1.6mm。穴の格子は基板の中央にある
const akizukiC = { ...centered(25, 15, 72, 47), mountingHoles: corners(72, 47, 3, 3.2) };

// ---- サンハヤト（寸法は商品ページ、穴の並びは商品写真と公開図面から読み取り） ----

/** ICB-88 系: 25×15 から四隅の 1 穴ずつを除いた並び */
const icb88 = {
  ...centered(25, 15, 72, 47),
  mountingHoles: corners(72, 47, 3, 3.2),
  missing: without(25, 15, (x, y) => !((x === 0 || x === 24) && (y === 0 || y === 14))),
};
const icb93 = { ...centered(30, 25, 95, 72), mountingHoles: corners(95, 72, 5, 3.2) };
const icb96 = { ...centered(55, 40, 160, 115), mountingHoles: corners(160, 115, 4, 3.2) };
// 図面 ICB-98F: 232×137mm、85×50 穴、端の余白 9.32 / 6.27mm、取付穴 φ3.2（各辺から 4mm）
const icb98 = { ...centered(85, 50, 232, 137), mountingHoles: corners(232, 137, 4, 3.2) };

/** ICB-86 / 87: 25×17 で、上下 2 行ずつは両端の穴がない */
const icb8x = {
  ...centered(25, 17, 72, 47),
  mountingHoles: corners(72, 47, 3, 3.2),
  type: 'single' as const,
  exposedTracks: true,
  missing: without(25, 17, (x, y) => !((x === 0 || x === 24) && (y < 2 || y > 14))),
};
const PAD_W = 0.7;
const LINE_W = 0.22;
const bottom = (holes: Hole[], w: number): BoardTrack => ({ side: 'bottom', holes, w });

// ---- Arduino ----

/** 行 y のヘッダの穴 (x, y) から、行 to の穴へ。shift は列のずれ */
interface HeaderPin {
  x: number;
  name: string;
  /** つながっている引き出し穴の列 */
  toX: number;
}
const digital = (name: (i: number) => string): HeaderPin[] => [
  ...['AREF', 'GND', name(13), name(12), name(11), name(10), name(9), name(8)].map((n, i) => ({ x: 8 + i, name: n, toX: 9 + i })),
  ...range(0, 7).map((i) => ({ x: 17 + i, name: name(7 - i), toX: 17 + i })),
];
const analog: HeaderPin[] = [
  ...['RESET', '3V3', '5V', 'GND', 'GND', 'VIN'].map((n, i) => ({ x: 12 + i, name: n, toX: 12 + i })),
  ...range(0, 5).map((i) => ({ x: 19 + i, name: `A${i}`, toX: 19 + i })),
];
const D = (i: number): string => `D${i}`;

function header(pins: HeaderPin[], y: number, toY: number, labelDy: number): { tracks: BoardTrack[]; terminals: BoardTerminal[] } {
  return {
    tracks: pins.map((p) => ({ side: 'top', holes: [[p.x, y], [p.toX, toY]], w: 0.12 })),
    terminals: pins.flatMap((p) => [
      { x: p.x, y, name: p.name, labelDy },
      { x: p.toX, y: toY, name: p.name },
    ]),
  };
}

// UB-ARD01: UNO と同じ外形。穴の行は 0〜19、上下のピンヘッダ用の穴は格子から半ピッチ上にずれている。
// D8〜AREF は Arduino 本体に合わせて横にも 0.4 ピッチずれる（本体側の間隔 4.06mm）
const ard01Digital = header(digital(D), 0, 1, 0.76);
const ard01Analog = header(analog, 19, 17, -0.74);
const ard01: BoardPreset = {
  id: 'sunhayato-ub-ard01',
  group: G_ARDUINO,
  name: 'サンハヤト UB-ARD01（UNO 標準外形）68.6×53.3mm',
  url: `${SUN}ub-ard01`,
  cols: 26,
  rows: 20,
  widthMm: 68.58,
  heightMm: 53.34,
  marginMm: 2.54,
  marginYMm: 3.81,
  type: 'double',
  mountingHoles: [],
  outlineMm: [[0, 0], [64.77, 0], [66.04, 1.27], [66.04, 12.7], [68.58, 15.24], [68.58, 48.26], [66.04, 50.8], [66.04, 53.34], [0, 53.34]],
  missing: without(26, 20, (x, y) => {
    if (y === 0) return x < 16 || (x >= 17 && x <= 24);
    if (y <= 4) return x <= 24;
    if (y <= 17) return true;
    if (y === 18) return x <= 11;
    return x <= 17 || (x >= 19 && x <= 24);
  }),
  offsets: [
    ...range(8, 15).map((x) => ({ x, y: 0, dx: 0.4, dy: -0.5 })),
    ...range(17, 24).map((x) => ({ x, y: 0, dx: 0, dy: -0.5 })),
    ...analog.map(({ x }) => ({ x, y: 19, dx: 0, dy: -0.5 })),
  ],
  tracks: [...ard01Digital.tracks, ...ard01Analog.tracks],
  terminals: [...ard01Digital.terminals, ...ard01Analog.terminals],
  note: '上の列がデジタル、下の列が電源・アナログのピンヘッダ用の穴です（USB コネクタが左）。それぞれ隣の丸い穴につながっています',
};

// UB-ARD02: MEGA と同じ外形。D8〜AREF は 0.5 ピッチずれ（写真から読み取り）。右側は 2×18 のデジタルピン
const megaDigital = header([...digital(D), ...range(0, 7).map((i) => ({ x: 26 + i, name: D(14 + i), toX: 26 + i }))], 0, 2, 1);
const megaAnalog = header(
  [...analog, ...['A6', 'A7'].map((name, i) => ({ x: 25 + i, name, toX: 25 + i })), ...range(8, 15).map((i) => ({ x: 20 + i, name: `A${i}`, toX: 20 + i }))],
  19,
  17,
  -1,
);
const ard02: BoardPreset = {
  id: 'sunhayato-ub-ard02',
  group: G_ARDUINO,
  name: 'サンハヤト UB-ARD02（MEGA 用）101.6×53.3mm',
  url: `${SUN}ub-ard02`,
  cols: 38,
  rows: 20,
  widthMm: 101.6,
  heightMm: 53.34,
  marginMm: 2.54,
  marginYMm: 2.54,
  type: 'double',
  mountingHoles: [],
  outlineMm: [[0, 0], [96.52, 0], [99.06, 2.54], [99.06, 12.7], [101.6, 15.24], [101.6, 48.26], [99.06, 50.8], [99.06, 53.34], [0, 53.34]],
  missing: without(38, 20, (x, y) => {
    if (y === 0) return x <= 15 || (x >= 17 && x <= 33) || x >= 36;
    if (y === 1) return x <= 7 || x >= 34;
    if (y <= 17) return true;
    if (y === 18) return x <= 10;
    return x <= 10 || (x >= 12 && x <= 35);
  }),
  offsets: range(8, 15).map((x) => ({ x, y: 0, dx: 0.5, dy: 0 })),
  tracks: [
    ...megaDigital.tracks,
    ...megaAnalog.tracks,
    ...range(1, 16).flatMap((y): BoardTrack[] => [
      { side: 'top', holes: [[34, y], [36, y]], path: [[34, y], [34.5, y - 0.5], [35.4, y - 0.5], [36, y]], w: 0.1 },
      { side: 'top', holes: [[35, y], [37, y]], path: [[35, y], [35.6, y + 0.5], [36.5, y + 0.5], [37, y]], w: 0.1 },
    ]),
  ],
  terminals: [
    ...megaDigital.terminals,
    ...megaAnalog.terminals,
    ...[36, 37].flatMap((x): BoardTerminal[] => [
      { x, y: 0, name: '5V', labelDy: -0.62 },
      { x, y: 17, name: 'GND', labelDy: 0.62 },
      ...range(1, 16).map((y) => ({ x, y, name: D(20 + 2 * y + (x - 36)) })),
    ]),
    ...[34, 35].flatMap((x) => range(1, 16).map((y) => ({ x, y, name: D(20 + 2 * y + (x - 34)) }))),
  ],
  note: '右端の 2 列は D22〜D53 のピンヘッダ用の穴で、左の 2 列の穴につながっています（左が偶数、右が奇数）',
};

// UB-ARD03: UNO の短い外形。写真（縦置き）を左に 90° 回して、Arduino の標準の向きにしている。
// 列 = 写真の行、行 = 19 − 写真の列
const ard03: BoardPreset = (() => {
  const topPins = [
    ...['AREF', 'GND', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8'].map((name, i) => ({ x: 2 + i, name, toX: 3 + i })),
    ...range(0, 7).map((i) => ({ x: 11 + i, name: D(7 - i), toX: 11 + i })),
  ];
  const botPins = [
    ...['RST', '3V3', '5V', 'GND', 'GND', 'VIN'].map((name, i) => ({ x: 6 + i, name, toX: 6 + i })),
    ...range(0, 5).map((i) => ({ x: 13 + i, name: `A${i}`, toX: 13 + i })),
  ];
  const t = header(topPins, 0, 2, 1);
  const b = header(botPins, 19, 17, -1);
  return {
    id: 'sunhayato-ub-ard03',
    group: G_ARDUINO,
    name: 'サンハヤト UB-ARD03（UNO 短い外形・電源ライン付き）54.6×53.3mm',
    url: `${SUN}ub-ard03`,
    cols: 20,
    rows: 20,
    widthMm: 54.61,
    heightMm: 53.34,
    marginMm: 3.81,
    marginYMm: 2.54,
    type: 'double',
    mountingHoles: [],
    missing: without(20, 20, (x, y) => {
      if (y === 0) return x <= 9 || (x >= 11 && x <= 18);
      if (y === 1) return x <= 1;
      if (y === 2) return x <= 18;
      if (y <= 16) return true;
      if (y === 17) return x === 1 || x === 4 || (x >= 6 && x <= 11) || (x >= 13 && x <= 18);
      if (y === 18) return false;
      return x === 1 || x === 4 || (x >= 6 && x <= 11) || (x >= 13 && x <= 18);
    }),
    offsets: [
      ...range(2, 9).map((x) => ({ x, y: 0, dx: 0.4, dy: 0 })),
      { x: 4, y: 19, dx: -0.5, dy: 0 },
      { x: 4, y: 17, dx: -0.5, dy: 0.23 },
      { x: 1, y: 17, dx: 0, dy: 0.23 },
    ],
    tracks: [
      ...t.tracks,
      ...b.tracks,
      // GND: 部品面のベタと 1 列。GND の端子とリセットスイッチの片側もつながっている
      { side: 'top', holes: row(16, 0, 19), w: 0.3 },
      { side: 'top', holes: [[9, 17], [9, 16]], w: 0.2 },
      { side: 'top', holes: [[10, 17], [10, 16]], w: 0.2 },
      { side: 'top', holes: [[1, 17], [1, 16]], w: 0.2 },
      { side: 'top', holes: [[4, 17], [4, 16]], w: 0.2 },
      { side: 'top', holes: [[3, 0], [0, 16]], path: [] },
      // 5V（基板の表示は VCC）: はんだ面の 1 列
      { side: 'bottom', holes: row(3, 0, 19), w: 0.22 },
      { side: 'bottom', holes: [[0, 3], [8, 17]], path: [[0, 3], [-0.9, 3], [-0.9, 18], [8, 18], [8, 17]], w: 0.22 },
      // リセット
      { side: 'top', holes: [[1, 19], [4, 19], [6, 19]], w: 0.12 },
    ],
    terminals: [
      ...t.terminals,
      ...b.terminals,
      ...row(16, 0, 19).map(([x, y]) => ({ x, y, name: 'GND' })),
      ...row(3, 0, 19).map(([x, y]) => ({ x, y, name: '5V' })),
      { x: 1, y: 19, name: 'RST' },
      { x: 4, y: 19, name: 'RST' },
      { x: 1, y: 17, name: 'GND' },
      { x: 4, y: 17, name: 'GND' },
    ],
    note: '上から 4 行目（はんだ面）が 5V、17 行目（部品面）が GND の電源ラインです。左下の 4 つの穴はリセットスイッチ用です',
  };
})();

// ---- Raspberry Pi ----

const RPI_EVEN = ['5V', '5V', 'GND', 'IO14', 'IO15', 'IO18', 'GND', 'IO23', 'IO24', 'GND', 'IO25', 'IO8', 'IO7', 'IDSC', 'GND', 'IO12', 'GND', 'IO16', 'IO20', 'IO21'];
const RPI_ODD = ['3V3', 'IO2', 'IO3', 'IO4', 'GND', 'IO17', 'IO27', 'IO22', '3V3', 'IO10', 'IO9', 'IO11', 'GND', 'IDSD', 'IO5', 'IO6', 'IO13', 'IO19', 'IO26', 'GND'];

/** 上端に 2×20 の P1 があり、3 行下の 2 行に 1 対 1 でつながっている */
function rpi(rows: number, sideTo: number): Pick<BoardPreset, 'cols' | 'rows' | 'marginMm' | 'marginYMm' | 'type' | 'missing' | 'tracks' | 'terminals'> {
  return {
    cols: 24,
    rows,
    marginMm: 3.29,
    marginYMm: 2.23,
    type: 'double',
    missing: without(24, rows, (x, y) => {
      const inner = x >= 2 && x <= 21;
      if (y <= 1 || y > sideTo) return inner;
      if (y === 2) return false;
      if (y === 5) return !inner;
      return true;
    }),
    tracks: range(0, 19).flatMap((i): BoardTrack[] => {
      const x = i + 2;
      const path = (y: number): [number, number][] => [[x, y], [x - 0.5, y + 0.5], [x - 0.5, y + 2.5], [x, y + 3]];
      return [
        { side: 'top', holes: [[x, 1], [x, 4]], path: path(1), w: 0.1 },
        { side: 'bottom', holes: [[x, 0], [x, 3]], path: path(0), w: 0.1 },
      ];
    }),
    terminals: range(0, 19).flatMap((i): BoardTerminal[] => [
      { x: i + 2, y: 0, name: RPI_EVEN[i] },
      { x: i + 2, y: 1, name: RPI_ODD[i] },
      { x: i + 2, y: 3, name: RPI_EVEN[i], labelDy: -0.62 },
      { x: i + 2, y: 4, name: RPI_ODD[i], labelDy: 0.62 },
    ]),
  };
}
const RPI_NOTE = '上の 2 行が Raspberry Pi に挿すピンヘッダ（P1）の穴で、その下の 2 行につながっています';

// ---- 汎用の両面基板 ----

const generic = (cm: string, cols: number, rows: number, w: number, h: number): BoardPreset => ({
  id: `generic-${cm.replace('×', 'x')}`,
  group: G_GENERIC,
  name: `${cm}cm 両面スルーホール`,
  ...centered(cols, rows, w, h),
  type: 'double',
  mountingHoles: [],
  unverified: '通販で広く売られているセットの寸法・穴数です（メーカーにより違います）。四隅の取付穴の位置と大きさは確認できていないため、描いていません',
});

export const PRESETS: BoardPreset[] = [
  {
    id: 'akizuki-p03229',
    group: G_AKIZUKI,
    name: '秋月電子 P-03229 片面 Cタイプ 72×47mm',
    url: 'https://akizukidenshi.com/catalog/g/g103229/',
    ...akizukiC,
    type: 'single',
  },
  {
    id: 'akizuki-100189',
    group: G_AKIZUKI,
    name: '秋月電子 両面 Cタイプ 72×47mm',
    url: 'https://akizukidenshi.com/catalog/g/g100189/',
    ...akizukiC,
    type: 'double',
    unverified: '穴の並びと取付穴は確認できていないため、片面の Cタイプ（P-03229）と同じとしています',
  },
  { id: 'sunhayato-icb-88', group: G_SUN, name: 'サンハヤト ICB-88 片面 72×47mm', url: `${SUN}icb-88`, ...icb88, type: 'single' },
  { id: 'sunhayato-icb-88gh', group: G_SUN, name: 'サンハヤト ICB-88GH 両面 72×47mm', url: `${SUN}icb-88gh`, ...icb88, type: 'double' },
  {
    id: 'sunhayato-icb-90',
    group: G_SUN,
    name: 'サンハヤト ICB-90 片面 45×45mm（2 枚つなぎの 1 枚分）',
    url: `${SUN}icb-90`,
    ...centered(15, 15, 45, 45),
    type: 'single',
    mountingHoles: corners(45, 45, 5, 3.2),
    missing: without(15, 15, (x, y) => Math.min(x, 14 - x) + Math.min(y, 14 - y) >= 2),
    note: '2 枚がつながった形で売られています。ここでは切り離した 1 枚分です',
  },
  { id: 'sunhayato-icb-93s', group: G_SUN, name: 'サンハヤト ICB-93S 片面 95×72mm', url: `${SUN}icb-93s`, ...icb93, type: 'single' },
  { id: 'sunhayato-icb-93sgh', group: G_SUN, name: 'サンハヤト ICB-93SGH 両面 95×72mm', url: `${SUN}icb-93sgh`, ...icb93, type: 'double' },
  { id: 'sunhayato-icb-96', group: G_SUN, name: 'サンハヤト ICB-96 片面 160×115mm', url: `${SUN}icb-96`, ...icb96, type: 'single' },
  {
    id: 'sunhayato-icb-96ghd',
    group: G_SUN,
    name: 'サンハヤト ICB-96GHD-PbF 両面 160×115mm',
    url: `${SUN}icb-96ghd-pbf`,
    ...icb96,
    type: 'double',
    unverified: '取付穴は片面の ICB-96 と同じとしています',
  },
  { id: 'sunhayato-icb-98f', group: G_SUN, name: 'サンハヤト ICB-98F 片面 232×137mm', url: `${SUN}icb-98f`, ...icb98, type: 'single' },
  {
    id: 'sunhayato-icb-86',
    group: G_SUN_PATTERN,
    name: 'サンハヤト ICB-86 IC 横向き用 72×47mm',
    url: `${SUN}icb-86`,
    ...icb8x,
    tracks: [
      ...range(1, 23).flatMap((x) => [bottom(col(x, 0, 1), PAD_W), bottom(col(x, 15, 16), PAD_W)]),
      ...range(0, 24).flatMap((x) => [bottom(col(x, 5, 7), PAD_W), bottom(col(x, 10, 12), PAD_W)]),
      bottom(row(8, 0, 24), LINE_W),
      bottom(row(9, 0, 24), LINE_W),
    ],
    note: '中央に 2 本の電源ライン、その両側に 3 穴ずつつながったパターンがあり、DIP の IC を横に並べて使えます',
  },
  {
    id: 'sunhayato-icb-87',
    group: G_SUN_PATTERN,
    name: 'サンハヤト ICB-87 IC 縦向き用 72×47mm',
    url: `${SUN}icb-87`,
    ...icb8x,
    tracks: [
      ...[...range(1, 8), ...range(17, 23)].flatMap((x) => [bottom(col(x, 0, 1), PAD_W), bottom(col(x, 15, 16), PAD_W)]),
      ...range(0, 16).flatMap((y) => [bottom(row(y, 9, 11), PAD_W), bottom(row(y, 14, 16), PAD_W)]),
      bottom(col(12, 0, 16), LINE_W),
      bottom(col(13, 0, 16), LINE_W),
    ],
    note: '中央に縦 2 本の電源ライン、その両側に 3 穴ずつつながったパターンがあり、DIP の IC を縦に並べて使えます',
  },
  {
    id: 'sunhayato-ub-brd01',
    group: G_SUN_PATTERN,
    name: 'サンハヤト UB-BRD01 ブレッドボード型 81.2×50.8mm',
    url: `${SUN}ub-brd01`,
    ...centered(30, 18, 81.2, 50.8),
    type: 'single',
    mountingHoles: [],
    exposedTracks: true,
    missing: without(30, 18, (_, y) => y < 6 || (y >= 8 && y < 14) || y >= 16),
    tracks: [
      ...range(0, 29).flatMap((x) => [bottom(col(x, 0, 5), LINE_W), bottom(col(x, 8, 13), LINE_W)]),
      bottom(row(16, 0, 29), LINE_W),
      bottom(row(17, 0, 29), LINE_W),
    ],
    note: 'ブレッドボード SAD-101 と同じ配置です。縦 6 穴ずつと、下の 2 行（電源ライン）がつながっています',
  },
  {
    id: 'sunhayato-ub-brd02',
    group: G_SUN_PATTERN,
    name: 'サンハヤト UB-BRD02 ミニブレッドボード型 47.2×35.1mm',
    url: `${SUN}ub-brd02`,
    // 図面（縦置き 35.14×47.24mm）を横にしたもの。17 列 × (5 穴 + 溝 + 5 穴)
    ...centered(17, 12, 47.24, 35.14),
    type: 'single',
    exposedTracks: true,
    mountingHoles: [
      { xMm: 4.97, yMm: 17.57, dMm: 2.2 },
      { xMm: 42.27, yMm: 17.57, dMm: 2.2 },
    ],
    missing: without(17, 12, (_, y) => y < 5 || y >= 7),
    tracks: range(0, 16).flatMap((x) => [bottom(col(x, 0, 4), 0.3), bottom(col(x, 7, 11), 0.3)]),
    note: 'ミニブレッドボードと同じ配置です。縦 5 穴ずつがつながっています',
  },
  ard01,
  ard03,
  ard02,
  {
    id: 'sunhayato-ub-rpi02',
    group: G_RPI,
    name: 'サンハヤト UB-RPI02（B+ 以降）65×56mm',
    url: `${SUN}ub-rpi02`,
    ...rpi(21, 18),
    widthMm: 65,
    heightMm: 56,
    mountingHoles: corners(65, 56, 3.5, 3),
    note: RPI_NOTE,
  },
  {
    id: 'sunhayato-ub-rpi03',
    group: G_RPI,
    name: 'サンハヤト UB-RPI03（Zero 用）65×30mm',
    url: `${SUN}ub-rpi03`,
    ...rpi(11, 8),
    widthMm: 65,
    heightMm: 30,
    mountingHoles: corners(65, 30, 3.5, 3),
    note: RPI_NOTE,
  },
  {
    id: 'sunhayato-ub-rpi04',
    group: G_RPI,
    name: 'サンハヤト UB-RPI04（Pico 用）53.5×63.7mm',
    url: `${SUN}ub-rpi04`,
    ...centered(21, 25, 53.54, 63.7),
    type: 'double',
    mountingHoles: [],
    missing: without(21, 25, (x, y) => y < 24 || x >= 6),
  },
  generic('2×8', 28, 6, 80, 20),
  generic('3×7', 24, 10, 70, 30),
  generic('4×6', 20, 14, 60, 40),
  generic('5×7', 24, 18, 70, 50),
  generic('7×9', 31, 26, 90, 70),
];

export function getPreset(id: string | undefined): BoardPreset | undefined {
  return PRESETS.find((p) => p.id === id);
}

/** 実際にある穴の数 */
export const holeCount = (p: Pick<Board, 'cols' | 'rows' | 'missing'>): number => p.cols * p.rows - (p.missing?.length ?? 0);

/** 取付穴に重なる穴（ランド直径 約 1.8mm として判定）を使用禁止にする */
export function holesBlockedByMounting(
  b: { cols: number; rows: number; pitchMm: number; marginMm: number; marginYMm?: number; missing?: Hole[] },
  mounts: MountingHole[],
): Hole[] {
  const out: Hole[] = [];
  const missing = new Set((b.missing ?? []).map(([x, y]) => `${x},${y}`));
  for (let y = 0; y < b.rows; y++) {
    for (let x = 0; x < b.cols; x++) {
      if (missing.has(`${x},${y}`)) continue;
      const hx = b.marginMm + x * b.pitchMm;
      const hy = (b.marginYMm ?? b.marginMm) + y * b.pitchMm;
      if (mounts.some((m) => Math.hypot(hx - m.xMm, hy - m.yMm) < m.dMm / 2 + 0.9)) out.push([x, y]);
    }
  }
  return out;
}

/** プリセットの基板。プロジェクトごとに書き換えられるよう、毎回新しく作る */
export function boardFromPreset(p: BoardPreset): Board {
  const base = structuredClone({
    cols: p.cols,
    rows: p.rows,
    pitchMm: P,
    marginMm: p.marginMm,
    marginYMm: p.marginYMm,
    widthMm: p.widthMm,
    heightMm: p.heightMm,
    outlineMm: p.outlineMm,
    missing: p.missing,
    offsets: p.offsets,
    tracks: p.tracks,
    exposedTracks: p.exposedTracks,
    terminals: p.terminals,
    mountingHoles: p.mountingHoles,
  });
  return { preset: p.id, ...base, type: p.type, disabledHoles: holesBlockedByMounting(base, p.mountingHoles) };
}
