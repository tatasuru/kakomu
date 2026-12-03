import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";
import { voidVue } from "@void/vue/plugin";

export default defineConfig({
  fmt: {
    // docs/ は人が書く文書、db/migrations/meta/ は void db generate の生成物なので対象外にする。
    ignorePatterns: ["docs/**", "db/migrations/meta/**"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    rules: {
      // 長いファイルは読みにくいので分割を促す。閾値は ESLint の既定値(300 行)。
      "max-lines": "error",
    },
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      "**/dist/**",
      "**/.void/**",
      "**/.wrangler/**",
      "**/.cloudflare/**",
    ],
    overrides: [
      {
        files: ["**/*.vue"],
        rules: {
          "no-undef": "off",
        },
      },
      {
        // 画面のバンドルにサーバーのコードと秘密値を入れない。
        files: ["pages/**", "src/client/**"],
        excludeFiles: ["pages/**/*.server.ts"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  // src/client/ からは ../server/ と書くので、src/ の有無を問わない。
                  regex: "(^|/)server(/|$)",
                  message: "src/server/ はサーバー専用。画面と共有するものは src/shared/ に置く。",
                },
                {
                  group: [
                    "void",
                    "void/*",
                    "!void/client",
                    "!void/client/*",
                    "!void/env",
                    "!void/routes",
                    "!void/ws",
                    "!void/live/client",
                    "!void/sse/client",
                  ],
                  allowTypeImports: true,
                  message:
                    "この void のモジュールはサーバー専用。処理は *.server.ts か routes/ に置く。",
                },
              ],
            },
          ],
        },
      },
    ],
  },
  test: {
    // AI の client を全テストで差し替え、本物の Claude API を呼ばないようにする。
    setupFiles: ["src/server/testing/setup.ts"],
  },
  plugins: [
    voidPlugin(),
    voidVue({
      // ページの切り替えを View Transition でつなぐ。動きは app.css で短くし、動きを減らす設定では止める。
      viewTransitions: true,
      prefetch: {
        // リンクに指が触れた(PC ではマウスが乗った・フォーカスした)時点で読み始め、押すまでの間を稼ぐ。
        defaultStrategy: "hover",
        // 先読みは 30 秒だけ使う。古いデータを出して裏で読み直す形は使わない(src/client/prefetchTabs.ts)。
        cacheFor: "30s",
      },
    }),
    tailwindcss(),
  ],
});
