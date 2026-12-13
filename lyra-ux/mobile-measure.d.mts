export const TEXT_FLOOR_PX: number;
export const TAP_FLOOR_PX: number;
export const CONTROL_FLOOR_PX: number;
export const BODY_FLOOR_PX: number;
export function measureMobile(floors: { textFloor: number; tapFloor: number; controlFloor: number; bodyFloor: number; selector?: string; includeInlineLinks?: boolean }): {
  overflow: number;
  wide: string[];
  smallCount: number;
  small: string[];
  targetCount: number;
  tapCount: number;
  tap: string[];
  shortCount: number;
  short: string[];
  bodyCount: number;
  body: string[];
  contentTop: number | null;
  aboveFold: boolean | null;
};
