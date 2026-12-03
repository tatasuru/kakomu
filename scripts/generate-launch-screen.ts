// 起動の画面(設計 §10.2)を作る。iOS の起動画像(public/splash/)と、起動用のページ(public/launch.html)。
// 端末の一覧とアイコンの大きさは src/shared/startupImages.ts。
// 実行: mise exec -- node scripts/generate-launch-screen.ts
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import sharp from "sharp";
import {
  STARTUP_BACKGROUND,
  STARTUP_LOGO_SIZE,
  startupImages,
} from "../src/shared/startupImages.ts";

const root = new URL("../", import.meta.url);
const icon = new URL("public/icons/icon-512.png", root).pathname;
const outDir = new URL("public/splash/", root);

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
      img {
        transform: translateY(calc(-1 * var(--shift, 0px)));
      }
    </style>
    <script>
      // 起動画像は、ステータスバーも含めた画面全体の真ん中にアイコンを置く。ホーム画面から開いたこのページは
      // ステータスバーの下から始まるので、そのまま真ん中に置くと、ステータスバーの高さの半分だけ下にずれる。
      // 画面の高さとの差をステータスバーの高さとみなし、その半分だけ上へずらす。Safari のタブでは差がツールバーなので、ずらさない。
      if (navigator.standalone) {
        const statusBar = screen.height - innerHeight;
        if (statusBar > 0 && statusBar < 120) {
          document.documentElement.style.setProperty("--shift", \`\${statusBar / 2}px\`);
        }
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
