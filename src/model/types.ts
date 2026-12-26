/** 面。座標は常に部品面（top）から見た穴座標で持つ */
export type Side = 'top' | 'bottom';

/** 穴のグリッド座標 [x, y]（0 始まり、部品面から見た位置） */
export type Hole = [number, number];

export type BoardType = 'single' | 'double';

export interface Board {
  preset?: string;
  cols: number;
  rows: number;
  pitchMm: number;
  /** 基板の端から最初の穴の中心まで（横方向。縦方向も marginYMm がなければこの値） */
  marginMm: number;
  /** 縦方向の端の余白（省略時は marginMm と同じ） */
  marginYMm?: number;
  type: BoardType;
  disabledHoles: Hole[];
  /** 取付穴。基板の左上の角（部品面から見て）からの位置 mm と直径 mm */
  mountingHoles?: MountingHole[];
  /** 外形寸法。省略時は「穴の並び + 両側に同じ余白」とみなす */
  widthMm?: number;
  heightMm?: number;
  /** 長方形でない基板の外形（部品面から見て、左上の角からの位置 mm） */
  outlineMm?: [number, number][];
  /** 格子の中で、実物に穴がない位置 */
  missing?: Hole[];
  /** 2.54mm の格子からずれている穴（ずれはピッチ単位）。Arduino の D8〜AREF など */
  offsets?: HoleOffset[];
  /** 基板に最初からある銅箔の配線 */
  tracks?: BoardTrack[];
  /** 銅箔がレジストで覆われず、むき出しになっている（すずめっき線が触れると導通する） */
  exposedTracks?: boolean;
  /** 基板に決められている端子の名前（D13, GND など） */
  terminals?: BoardTerminal[];
}

export interface HoleOffset {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface BoardTrack {
  side: Side;
  /** つながっている穴 */
  holes: Hole[];
  /** 描くときの経路（省略時は holes を順に結ぶ。空なら描かない） */
  path?: [number, number][];
  /** 線の太さ（ピッチ単位） */
  w?: number;
}

export interface BoardTerminal {
  x: number;
  y: number;
  name: string;
  /** 基板に名前を描く位置（穴の中心からの縦のずれ、ピッチ単位）。省略時は描かない */
  labelDy?: number;
}

export interface MountingHole {
  xMm: number;
  yMm: number;
  dMm: number;
}

export type Rotation = 0 | 90 | 180 | 270;

export interface Placement {
  side: Side;
  x: number;
  y: number;
  /** その面から見た時計回りの回転 */
  rot: Rotation;
}

export type ParamValue = number | string;

/** 手元に置いた部品。サイズ・色・値まで決めてあり、置くとこのとおりの部品ができる */
export interface HandItem {
  id: string;
  footprint: string;
  params: Record<string, ParamValue>;
  value: string;
}

export interface Part {
  id: string;
  ref: string;
  footprint: string;
  params: Record<string, ParamValue>;
  value: string;
  note: string;
  /** どの手元の部品から置いたか（手元に「配置済みの数」を出すため） */
  handId?: string;
  /** ピン番号ごとにユーザーが付けたピン名（フットプリントの既定名より優先） */
  pinNames?: Record<string, string>;
  /** 旧形式との互換のため null を許すが、現在は常に配置済み */
  placement: Placement | null;
}

export type WireKind = 'bare' | 'bridge' | 'insulated';

export interface Wire {
  id: string;
  kind: WireKind;
  side: Side;
  color: string;
  points: Hole[];
}

/** 穴の片面の絶縁。その面を通り過ぎるすずめっき線（浮かせた線など）は、この穴と導通しない */
export interface Insulation {
  side: Side;
  x: number;
  y: number;
}

export interface NamedNet {
  name: string;
  anchor: Hole;
}

export interface ProjectMeta {
  name: string;
  createdAt: string;
  updatedAt: string;
  note: string;
}

export interface Project {
  format: 'universal-kiban';
  version: 1;
  meta: ProjectMeta;
  board: Board;
  /** 手元に置いた部品。個数は持たない */
  hand: HandItem[];
  /** 配置した部品。配置するたびに 1 つ作られる */
  parts: Part[];
  wires: Wire[];
  insulation: Insulation[];
  nets: NamedNet[];
}
