<script setup lang="ts">
// 行き先のアイコン(ユーザーから受け取った kakomu-icons)。線は currentColor。
// 選ばれているとき(親の Link の data-void-active。親に group を付ける)は、だんごの色で塗る。
export type NavIconName =
  | "list"
  | "news"
  | "dish"
  | "log"
  | "members"
  | "stores"
  | "box"
  | "logout";

defineProps<{ name: NavIconName }>();

const PINK = "fill-none group-data-void-active:fill-pink";
const WHITE = "fill-none group-data-void-active:fill-ink-inverse";
const GREEN = "fill-none group-data-void-active:fill-[#8fbf5a]";
// ログアウトはリンクではないので選ばれることがない。指を置いたときに玉を塗る。
const PINK_ON_HOVER = "fill-none group-hover:fill-pink";
</script>

<template>
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
    class="shrink-0"
  >
    <template v-if="name === 'list'">
      <circle cx="5.5" cy="6" r="2.4" :class="PINK" />
      <circle cx="5.5" cy="12" r="2.4" :class="WHITE" />
      <circle cx="5.5" cy="18" r="2.4" :class="GREEN" />
      <path d="M11 6 H20 M11 12 H20 M11 18 H17" />
    </template>
    <template v-else-if="name === 'news'">
      <path d="M6 16.5 V11 A6 6 0 0 1 18 11 V16.5 L19.5 18 H4.5 Z" :class="PINK" />
      <path d="M12 3 V5 M10 21 H14" />
    </template>
    <template v-else-if="name === 'dish'">
      <path d="M4.5 11 H19.5 V14.5 A5 5 0 0 1 14.5 19.5 H9.5 A5 5 0 0 1 4.5 14.5 Z" :class="PINK" />
      <path d="M2.5 13 H4.5 M19.5 13 H21.5 M5 8.5 H19" />
      <circle cx="12" cy="5.2" r="2.2" :class="GREEN" />
    </template>
    <template v-else-if="name === 'log'">
      <path d="M4.6 13.5 A7.6 7.6 0 1 0 6.6 6.6" />
      <path d="M6.6 3.2 V6.8 H10.2" />
      <circle cx="12" cy="12" r="2.6" :class="PINK" />
    </template>
    <template v-else-if="name === 'members'">
      <circle cx="8.2" cy="8.5" r="3.2" :class="PINK" />
      <circle cx="15.8" cy="8.5" r="3.2" :class="GREEN" />
      <path d="M2.8 19.5 A5.4 4.6 0 0 1 13.2 19.5" />
      <path d="M10.8 19.5 A5.4 4.6 0 0 1 21.2 19.5" />
    </template>
    <template v-else-if="name === 'stores'">
      <path d="M4 9.5 L5.6 4.5 H18.4 L20 9.5 Z" />
      <path d="M4 9.5 A2.67 2.67 0 0 0 9.33 9.5 Z" :class="PINK" />
      <path d="M9.33 9.5 A2.67 2.67 0 0 0 14.66 9.5 Z" :class="WHITE" />
      <path d="M14.67 9.5 A2.67 2.67 0 0 0 20.00 9.5 Z" :class="GREEN" />
      <path d="M5.5 12.6 V20 H18.5 V12.6" />
      <path d="M10 20 V15.6 H14 V20" />
    </template>
    <template v-else-if="name === 'logout'">
      <path d="M9.5 4 H5.5 A1.5 1.5 0 0 0 4 5.5 V18.5 A1.5 1.5 0 0 0 5.5 20 H9.5" />
      <circle cx="11.6" cy="12" r="2.4" :class="PINK_ON_HOVER" />
      <path d="M14 12 H21 M17.6 8.6 L21 12 L17.6 15.4" />
    </template>
    <template v-else>
      <path d="M4.8 11 A2.6 2.6 0 0 1 10.0 11 Z" :class="PINK" />
      <path d="M9.4 11 A2.6 2.6 0 0 1 14.6 11 Z" :class="WHITE" />
      <path d="M14.0 11 A2.6 2.6 0 0 1 19.2 11 Z" :class="GREEN" />
      <path d="M3.5 11 H20.5 V18.5 A2 2 0 0 1 18.5 20.5 H5.5 A2 2 0 0 1 3.5 18.5 Z" />
      <path d="M9.5 14.5 H14.5" />
    </template>
  </svg>
</template>
