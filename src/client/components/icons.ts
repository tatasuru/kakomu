// アイコンの形(24×24 の viewBox の path)。線の太さは AppIcon が 2px にそろえる(screen-rules §0.7)。
// 形はデザインキャンバスの手書きの SVG から写した。
export const ICON_PATHS = {
  "arrow-left": "M19 12H5M11 6l-6 6 6 6",
  "arrow-right": "M5 12h14M13 6l6 6-6 6",
  "chevron-down": "M6 9l6 6 6-6",
} as const satisfies Record<string, string>;

export type IconName = keyof typeof ICON_PATHS;
