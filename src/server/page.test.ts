import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const PAGES_DIR = join(import.meta.dirname, "../../pages");
const PAGE_LOADERS =
  /export const loader = (dishPageLoader|groupPageLoader|homePageLoader|invitePageLoader|listPageLoader|logPageLoader|loginPageLoader|membersPageLoader|newsPageLoader|recipePageLoader|newGroupPageLoader|storesPageLoader)\b/;
const GROUP_DIR = join(PAGES_DIR, "g/[groupId]");
/** メンバーかを確かめる loader。どれも page.ts の loadGroupPage を通る。 */
const GROUP_PAGE_LOADERS =
  /export const loader = (dishPageLoader|groupPageLoader|invitePageLoader|listPageLoader|logPageLoader|membersPageLoader|newsPageLoader|recipePageLoader|storesPageLoader)\b/;

/** 本番に出るページのコンポーネント。レイアウト・`_` で始まるもの・開発用の `.dev` は除く。 */
function productionPages(dir: string): Array<string> {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name.startsWith("_") ? [] : productionPages(path);
    }
    const isPage =
      entry.name.endsWith(".vue") &&
      entry.name !== "layout.vue" &&
      !entry.name.startsWith("_") &&
      !entry.name.endsWith(".dev.vue");
    return isPage ? [path] : [];
  });
}

// CSP の frame-ancestors は loader の pageHeaders で付ける(src/server/page.ts)。
// loader のないページには付かないので、どのページにも page.ts の loader があることを確かめる。
describe("ページの loader", () => {
  it.each(productionPages(PAGES_DIR).map((path) => [relative(PAGES_DIR, path), path]))(
    "%s は page.ts の loader を使う",
    (_name, path) => {
      const serverPath = path.replace(/\.vue$/, ".server.ts");
      expect(existsSync(serverPath)).toBe(true);
      expect(readFileSync(serverPath, "utf8")).toMatch(PAGE_LOADERS);
    },
  );
});

// グループの中のページは、どれもメンバーかを確かめる loader を使う(設計 §4.3)。
describe("グループの中のページの loader", () => {
  it.each(productionPages(GROUP_DIR).map((path) => [relative(PAGES_DIR, path), path]))(
    "%s はメンバーかを確かめる loader を使う",
    (_name, path) => {
      const serverPath = path.replace(/\.vue$/, ".server.ts");
      expect(readFileSync(serverPath, "utf8")).toMatch(GROUP_PAGE_LOADERS);
    },
  );
});
