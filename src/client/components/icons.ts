// アイコンの形(24×24 の viewBox の path)。線の太さは AppIcon が 2px にそろえる(screen-rules §0.7)。
// 形はデザインキャンバスの手書きの SVG から写した。
export const ICON_PATHS = {
  "arrow-left": "M19 12H5M11 6l-6 6 6 6",
  "arrow-right": "M5 12h14M13 6l6 6-6 6",
  "chevron-down": "M6 9l6 6 6-6",
  "chevron-up": "M6 15l6-6 6 6",
  // ドラッグのつまみ(6つの点)。キャンバスに無いので、半径1の円を 2px の線で描き、点を約4px にした。
  grip: "M9 5a1 1 0 1 0 0 2a1 1 0 1 0 0-2M15 5a1 1 0 1 0 0 2a1 1 0 1 0 0-2M9 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2M15 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2M9 17a1 1 0 1 0 0 2a1 1 0 1 0 0-2M15 17a1 1 0 1 0 0 2a1 1 0 1 0 0-2",
  check: "M5 12.5l4.5 4.5L19 7.5",
  x: "M6 6l12 12M18 6L6 18",
  // 半径1の円を 2px の線で描き、直径4の点にする。
  more: "M5 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2M19 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2",
  plus: "M12 5v14M5 12h14",
  // 名前を直せることを示す鉛筆。キャンバスに無いので、軸と芯先の線で描いた。
  pencil: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
  // 売り場の削除のごみ箱。キャンバスに無いので、ふたと箱と縦の2本の線で描いた。
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
} as const satisfies Record<string, string>;

export type IconName = keyof typeof ICON_PATHS;
