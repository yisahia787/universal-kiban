import type { ParamValue } from '../model/types';

export type Params = Record<string, ParamValue>;

/** フットプリント上のピン。座標は 1 番ピン（原点）からの相対穴数 */
export interface FpPin {
  num: string;
  name: string;
  x: number;
  y: number;
  /** ピン名を常に表示する場合の向き（部品ローカルの x 方向。1 = 右、-1 = 左） */
  labelDir?: 1 | -1;
}

/** 外形の矩形（穴中心が整数座標になる単位系、ピッチ単位） */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** fill を省略すると CSS の既定の色になる */
export type BodyShape =
  | { type: 'rect'; rect: Rect; notch?: boolean; fill?: string }
  | { type: 'axial'; rect: Rect; band?: string; fill?: string }
  | { type: 'circle'; cx: number; cy: number; r: number; flat?: boolean; fill?: string }
  /** 平らな面が下（+y）。平らな面を手前にして見ると、左から 1, 2, 3 番ピン */
  | { type: 'to92'; rect: Rect; fill?: string }
  /** 放熱板が上（-y） */
  | { type: 'to220'; rect: Rect; fill?: string }
  /** 箱型コネクタ（外形 + 内側の壁） */
  /** 箱型コネクタ。inner は壁の内側、slots は壁の切り欠き、lock は抜け止めの壁 */
  | { type: 'boxed'; rect: Rect; inner?: Rect; slots: Rect[]; lock?: Rect; fill?: string }
  /** 点線の外形（上に載るモジュールなど） */
  | { type: 'outline'; rect: Rect }
  | { type: 'text'; x: number; y: number; text: string; size?: number; fill?: string }
  /** 押しボタンやつまみ */
  | { type: 'button'; cx: number; cy: number; r: number; fill?: string }
  /** 本体の外に出ているリード */
  | { type: 'lead'; from: [number, number]; to: [number, number]; gold?: boolean }
  /** 本体の上の飾り（窓、放熱板など）。大きさの判定には使わない */
  | { type: 'mark'; rect: Rect; fill: string; round?: boolean }
  | { type: 'multi'; shapes: BodyShape[] };

export interface FpGeometry {
  pins: FpPin[];
  /** 当たり判定・選択に使う外接矩形 */
  bounds: Rect;
  shape: BodyShape;
  /** 部品内部で導通しているピン番号の組（タクトスイッチなど） */
  internal?: string[][];
  /** 極性表示（＋ を表示するピン番号） */
  plusPin?: string;
}

interface ParamBase {
  key: string;
  label: string;
  /** この条件を満たすときだけ選べる（表示する）項目 */
  showIf?: (p: Params) => boolean;
}

export type ParamSpec = ParamBase &
  (
    | { type: 'int'; min: number; max: number; step?: number; default: number }
    /** 小数を許す寸法（mm） */
    | { type: 'mm'; min: number; max: number; default: number }
    | { type: 'select'; options: { value: ParamValue; label: string }[]; default: ParamValue }
    | { type: 'color'; options: { value: string; label: string; hex: string }[]; default: string }
    | { type: 'text'; default: string; suggestions?: { value: string; label: string }[] }
  );

export interface FootprintDef {
  id: string;
  name: string;
  category: string;
  refPrefix: string;
  /** params.count を端のドラッグで変えられる（ピンは x 方向に 1 穴ずつ並ぶ） */
  resizable?: boolean;
  params: ParamSpec[];
  /** 値の入力候補 */
  values?: string[];
  /** 選ぶときに知っておいてほしいこと */
  note?: string;
  /**
   * 組み合わせとして成り立つ値に直す（例: 大きい抵抗ではリード間隔を広げる）。
   * changed は、いま変えた項目。
   */
  normalize?(p: Params, changed?: string): Params;
  generate(params: Params): FpGeometry;
}
