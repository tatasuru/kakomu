/**
 * ボタンの下に開く popover の動き。サイドバーのグループの一覧、帯の右上の自分のメニュー、PC の品目の「…」のメニューで使う。
 * 開くと上から少し降りてくる。閉じるときは逆に動いてから消える(display と overlay も待たせる)。
 * reduced motion では app.css の規則で、すぐに出る。
 */
export const DROPDOWN_MOTION_CLASS =
  "-translate-y-2 opacity-0 transition-[opacity,translate,display,overlay] transition-discrete duration-200 ease-out open:translate-y-0 open:opacity-100 starting:open:-translate-y-2 starting:open:opacity-0";

/** 開いたボタンと popover の間。 */
export const DROPDOWN_GAP_PX = 8;
