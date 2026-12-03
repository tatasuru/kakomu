// iOS の起動画像を public/splash/ に作る(設計 §10.2)。端末の一覧は src/shared/startupImages.ts。
// 実行: mise exec -- node scripts/generate-startup-images.ts
import { mkdir, readdir, rm } from "node:fs/promises";
import sharp from "sharp";
import {
  STARTUP_BACKGROUND,
  STARTUP_LOGO_SIZE,
  startupImages,
} from "../src/shared/startupImages.ts";

const root = new URL("../", import.meta.url);
const icon = new URL("public/icons/icon-512.png", root);
const outDir = new URL("public/splash/", root);

await mkdir(outDir, { recursive: true });
// 一覧から消した端末の画像を残さない。
for (const name of await readdir(outDir)) {
  await rm(new URL(name, outDir));
}

const images = startupImages();
for (const image of images) {
  const logo = STARTUP_LOGO_SIZE * image.pixelRatio;
  const logoPng = await sharp(icon.pathname).resize(logo, logo).png().toBuffer();
  await sharp({
    create: {
      width: image.width,
      height: image.height,
      channels: 3,
      background: STARTUP_BACKGROUND,
    },
  })
    .composite([{ input: logoPng, gravity: "center" }])
    .png({ compressionLevel: 9, palette: true })
    .toFile(new URL(`public${image.href}`, root).pathname);
}
process.stdout.write(`${images.length} 枚を public/splash/ に作った\n`);
