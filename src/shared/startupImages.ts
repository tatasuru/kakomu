/**
 * iOS の起動画像(設計 §10.2)。iOS はホーム画面のアプリの起動画面を manifest から作らず、`apple-touch-startup-image` の
 * 画像のうち、画面の大きさと完全に合うものだけを出す。合うものが無ければ何もない画面になる。
 * `void.config.ts` の `<link>` と、`scripts/generate-launch-screen.ts` が作る画像と起動用のページは、どちらもこの一覧から作る。
 * 新しい端末が出たらここに足し、スクリプトで画像を作り直す。
 */

/**
 * 起動の画面(起動画像と `public/launch.html`)の地の色。アプリの地(--color-cream)ではなく白にする。
 * iOS は起動画像からページの最初の描画までの間に、白い画面を一瞬出すことがある(設計 §10.2)。地を白にして、それを目立たなくする。
 * アイコンの画像はクリーム色の地を含むので、起動の画面ではその地をこの色に塗り替えて使う。
 * Android は manifest の background_color(クリーム色)から自分で起動の画面を作るので、こことは関係しない。
 */
export const STARTUP_BACKGROUND = "#ffffff";

/** アイコンの画像の地の色(--color-cream)。起動の画面では STARTUP_BACKGROUND に塗り替える。 */
export const ICON_BACKGROUND = "#f4f3ef";

/** 真ん中に置くアイコンの幅(CSS px)。`public/launch.html` のアイコンと同じ大きさにして、切り替わりで動かないようにする。 */
export const STARTUP_LOGO_SIZE = 160;

type Device = {
  /** 縦に持ったときの CSS px。 */
  width: number;
  height: number;
  pixelRatio: number;
  /** 横向きの画像も作るか。iPhone のホーム画面は縦だけなので、iPad だけ作る。 */
  landscape: boolean;
};

const iphone = (width: number, height: number, pixelRatio: number): Device => ({
  width,
  height,
  pixelRatio,
  landscape: false,
});
const ipad = (width: number, height: number): Device => ({
  width,
  height,
  pixelRatio: 2,
  landscape: true,
});

/** 画面の大きさごとに1つ。同じ大きさの端末はまとめて1つにする。 */
export const STARTUP_DEVICES: ReadonlyArray<Device> = [
  iphone(440, 956, 3), // 16 Pro Max・17 Pro Max
  iphone(420, 912, 3), // Air
  iphone(402, 874, 3), // 16 Pro・17・17 Pro
  iphone(430, 932, 3), // 14 Pro Max・15 Plus・15 Pro Max・16 Plus
  iphone(393, 852, 3), // 14 Pro・15・15 Pro・16
  iphone(428, 926, 3), // 12 Pro Max・13 Pro Max・14 Plus
  iphone(390, 844, 3), // 12・12 Pro・13・13 Pro・14・16e
  iphone(375, 812, 3), // X・XS・11 Pro・12 mini・13 mini
  iphone(414, 896, 3), // XS Max・11 Pro Max
  iphone(414, 896, 2), // XR・11
  iphone(414, 736, 3), // 6s Plus〜8 Plus
  iphone(375, 667, 2), // 6s〜8・SE(第2・第3世代)
  iphone(320, 568, 2), // SE(第1世代)
  ipad(1032, 1376), // Pro 13 インチ(M4)
  ipad(1024, 1366), // Pro 12.9 インチ・Air 13 インチ
  ipad(834, 1210), // Pro 11 インチ(M4)
  ipad(834, 1194), // Pro 11 インチ
  ipad(820, 1180), // Air 10.9 / 11 インチ・iPad(第10世代以降)
  ipad(834, 1112), // Air(第3世代)・Pro 10.5 インチ
  ipad(810, 1080), // iPad 10.2 インチ
  ipad(744, 1133), // mini(第6世代以降)
  ipad(768, 1024), // mini(第5世代まで)・iPad 9.7 インチ
];

export type StartupImage = {
  /** `public/` からのパス。 */
  href: string;
  media: string;
  /** 画像の px。 */
  width: number;
  height: number;
  pixelRatio: number;
};

export function startupImages(): Array<StartupImage> {
  return STARTUP_DEVICES.flatMap((device) => {
    const orientations = device.landscape
      ? (["portrait", "landscape"] as const)
      : (["portrait"] as const);
    return orientations.map((orientation) => {
      const portrait = orientation === "portrait";
      const width = (portrait ? device.width : device.height) * device.pixelRatio;
      const height = (portrait ? device.height : device.width) * device.pixelRatio;
      return {
        href: `/splash/${width}x${height}.png`,
        media: [
          `(device-width: ${device.width}px)`,
          `(device-height: ${device.height}px)`,
          `(-webkit-device-pixel-ratio: ${device.pixelRatio})`,
          `(orientation: ${orientation})`,
        ].join(" and "),
        width,
        height,
        pixelRatio: device.pixelRatio,
      };
    });
  });
}
