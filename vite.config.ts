import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";
import { voidVue } from "@void/vue/plugin";

export default defineConfig({
  fmt: {
    // docs/ は人が書く文書なので整形チェックの対象外にする。
    ignorePatterns: ["docs/**"],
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
    ],
  },
  plugins: [voidPlugin(), voidVue()],
});
