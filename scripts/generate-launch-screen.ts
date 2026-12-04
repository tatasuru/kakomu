// 起動の画面(設計 §10.2)を作る。iOS の起動画像(public/splash/)と、起動用のページ(public/launch.html)。
// 端末の一覧とアイコンの大きさは src/shared/startupImages.ts。
// 実行: mise exec -- node scripts/generate-launch-screen.ts
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import sharp from "sharp";
import {
  ICON_BACKGROUND,
  STARTUP_BACKGROUND,
  STARTUP_LOGO_SIZE,
  startupImages,
} from "../src/shared/startupImages.ts";

const root = new URL("../", import.meta.url);
const iconPath = new URL("public/icons/icon-512.png", root).pathname;
const outDir = new URL("public/splash/", root);

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

// アイコンの画像の地(クリーム色)を、起動の画面の地の色に塗り替える。そのまま置くと、地の上にクリーム色の四角が浮く。
// 地とぴったり同じ色の画素だけを替える。輪郭のなめらかにした画素は黒との混ざりなので、替えなくても見分けがつかない。
const icon = await (async () => {
  const { data, info } = await sharp(iconPath)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [fr, fg, fb] = rgb(ICON_BACKGROUND);
  const [tr, tg, tb] = rgb(STARTUP_BACKGROUND);
  for (let i = 0; i < data.length; i += 3) {
    if (data[i] === fr && data[i + 1] === fg && data[i + 2] === fb) {
      data[i] = tr;
      data[i + 1] = tg;
      data[i + 2] = tb;
    }
  }
  return sharp(data, { raw: info }).png().toBuffer();
})();

const logoPng = (size: number) => sharp(icon).resize(size, size).png().toBuffer();

await mkdir(outDir, { recursive: true });
// 一覧から消した端末の画像を残さない。
for (const name of await readdir(outDir)) {
  await rm(new URL(name, outDir));
}

const images = startupImages();
for (const image of images) {
  await sharp({
    create: {
      width: image.width,
      height: image.height,
      channels: 3,
      background: STARTUP_BACKGROUND,
    },
  })
    .composite([{ input: await logoPng(STARTUP_LOGO_SIZE * image.pixelRatio), gravity: "center" }])
    .png({ compressionLevel: 9, palette: true })
    .toFile(new URL(`public${image.href}`, root).pathname);
}

// アイコンは別のファイルにせず、HTML に埋め込む。Safari は画面に中身が出るまで描画を控えるので、
// 画像を取りに行く間に / へ移り始めると、このページは一度も描かれず、起動画像のあとに白い画面が出る。
// 3 倍の画面に合わせた大きさで埋め込む。
const inlineLogo = await sharp(icon)
  .resize(STARTUP_LOGO_SIZE * 3, STARTUP_LOGO_SIZE * 3)
  .png({ compressionLevel: 9, palette: true })
  .toBuffer();
const logoDataUrl = `data:image/png;base64,${inlineLogo.toString("base64")}`;

const launchHtml = `<!doctype html>
<!--
  ホーム画面のアプリを開いたときに最初に出す画面(設計 §10.2、manifest の start_url)。
  scripts/generate-launch-screen.ts が作る。直接書き換えない。
  / はログインの確認と DB の読み取りをしてからグループへ転送するので、最初の描画まで 1〜2 秒かかる。
  ここは静的なファイルなのですぐに届き、起動画像と同じ位置にアイコンを描いてから / へ移る。移る間もこの画面が残る。
  ホーム画面から開いた iOS は、開いたときの HTML の theme-color だけを読むので、void.config.ts と同じ値をここにも書く。
-->
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#101010" />
    <title>KAKOMU</title>
    <noscript><meta http-equiv="refresh" content="0; url=/" /></noscript>
    <style>
      html {
        background-color: ${STARTUP_BACKGROUND};
      }
      body {
        margin: 0;
        min-height: 100dvh;
        display: grid;
        place-items: center;
      }
      .from-home img {
        position: fixed;
        left: 50%;
        bottom: var(--logo-bottom);
        transform: translateX(-50%);
      }
    </style>
    <script>
      // 起動画像は、ステータスバーも含めた画面全体の真ん中にアイコンを置く。ホーム画面から開いたこのページは
      // ステータスバーの下から始まるので、ページの真ん中に置くと、ステータスバーの高さの半分だけ下にずれる。
      // ページの下の端は画面の下の端と同じなので(viewport-fit=cover)、下の端から「画面の高さの半分 − アイコンの半分」の位置に置く。
      // ページの高さ(innerHeight)との差で直した版は、本番の iPhone でずれが残った(innerHeight が開いた直後に定まらないと見ている)。
      // このため innerHeight は使わず、変わらない画面の高さだけで決める。
      // iOS の screen は向きで入れ替わらないので、横向きのときは短い辺を高さとする。Safari のタブでは下にツールバーがあるので、真ん中に置く。
      if (navigator.standalone || matchMedia("(display-mode: standalone)").matches) {
        const long = Math.max(screen.width, screen.height);
        const short = Math.min(screen.width, screen.height);
        const height = matchMedia("(orientation: landscape)").matches ? short : long;
        const root = document.documentElement;
        root.style.setProperty("--logo-bottom", \`\${height / 2 - ${STARTUP_LOGO_SIZE / 2}}px\`);
        root.classList.add("from-home");
      }
    </script>
  </head>
  <body>
    <img
      src="${logoDataUrl}"
      width="${STARTUP_LOGO_SIZE}"
      height="${STARTUP_LOGO_SIZE}"
      alt="KAKOMU を開いています"
    />
    <script>
      // アイコンが描かれた(2 フレーム進んだ)のを待ってから移る。描けないまま止まらないよう、0.5 秒で必ず移る。
      let moved = false;
      const go = () => {
        if (moved) return;
        moved = true;
        location.replace("/");
      };
      setTimeout(go, 500);
      document
        .querySelector("img")
        .decode()
        .catch(() => {})
        .then(() => requestAnimationFrame(() => requestAnimationFrame(go)));
    </script>
  </body>
</html>
`;
await writeFile(new URL("public/launch.html", root), launchHtml);

process.stdout.write(`起動画像 ${images.length} 枚と public/launch.html を作った\n`);
