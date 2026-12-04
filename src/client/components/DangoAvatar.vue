<script setup lang="ts">
import type { Avatar } from "../../shared/avatars";

withDefaults(defineProps<{ avatar: Avatar; size?: number }>(), { size: 32 });

// キャンバス「AVATARS」の絵(ユーザーが描いた SVG)のまま。色はトークンのクラスで塗る。
// 抹茶と頬のピンクはトークンに無いので、ロゴ(BrandLogo)と同じく絵の値を直に書く。
// 頬は、濃い地には白、白と抹茶にはピンクを置く。
const FACES = {
  pink: { face: { class: "fill-pink" }, cheek: { class: "fill-ink-inverse", opacity: 0.6 } },
  sky: { face: { class: "fill-sky" }, cheek: { class: "fill-ink-inverse", opacity: 0.6 } },
  orange: { face: { class: "fill-orange" }, cheek: { class: "fill-ink-inverse", opacity: 0.6 } },
  matcha: { face: { fill: "#8fbf5a" }, cheek: { fill: "#ff8fb1", opacity: 0.85 } },
  turquoise: {
    face: { class: "fill-turquoise" },
    cheek: { class: "fill-ink-inverse", opacity: 0.55 },
  },
  white: { face: { class: "fill-surface" }, cheek: { fill: "#ff8fb1", opacity: 0.85 } },
} satisfies Record<
  Avatar,
  {
    face: { class: string } | { fill: string };
    cheek: ({ class: string } | { fill: string }) & { opacity: number };
  }
>;
</script>

<!-- 名前や人数の文字と並べて使うので、読み上げには出さない。 -->
<template>
  <svg :width="size" :height="size" viewBox="2.4 2.4 35.2 35.2" aria-hidden="true" class="shrink-0">
    <circle
      cx="20"
      cy="20"
      r="16"
      v-bind="FACES[avatar].face"
      class="stroke-ink"
      stroke-width="2.2"
    />
    <g class="fill-ink">
      <circle cx="16.4" cy="18.4" r="1.9" />
      <circle cx="23.6" cy="18.4" r="1.9" />
    </g>
    <g v-bind="FACES[avatar].cheek">
      <ellipse cx="12.6" cy="22.6" rx="2.6" ry="1.5" />
      <ellipse cx="27.4" cy="22.6" rx="2.6" ry="1.5" />
    </g>
  </svg>
</template>
