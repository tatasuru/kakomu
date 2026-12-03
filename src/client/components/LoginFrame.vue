<script setup lang="ts">
import type { Href } from "void/routes";
import AppButton from "./AppButton.vue";
import AppHeader from "./AppHeader.vue";

defineProps<{
  /** 英字の大見出し。`\n` の所で改行する。 */
  bandTitle: string;
  title: string;
  /** 見出しの下の説明。 */
  lead: string;
  back?: { href: Href; label: string };
}>();
</script>

<!-- ログインの画面の枠(キャンバス C1・C1-2・E1・E1-2)。帯はどれも pink(mvp-design §3)。
     スマホは上に帯(AppHeader)、PC(lg 以上)は左半分に帯の色の面を置き、右に中身を出す。
     見出しはどちらか一方だけが表示されるので、h1 は読み上げに1つだけ出る。 -->
<template>
  <div class="lg:flex lg:min-h-dvh">
    <AppHeader band="pink" :band-title="bandTitle" :title="title" :back="back" class="lg:hidden">
      <p class="text-body">{{ lead }}</p>
    </AppHeader>

    <section class="relative flex flex-1 flex-col gap-8 bg-pink p-8 text-ink max-lg:hidden">
      <AppButton
        v-if="back"
        variant="back"
        :href="back.href"
        :label="back.label"
        class="self-start"
      />
      <div class="my-auto flex flex-col gap-4">
        <span aria-hidden="true" class="text-band-title whitespace-pre-line text-ink-inverse">
          {{ bandTitle }}
        </span>
        <h1 class="text-heading">{{ title }}</h1>
        <p class="text-body">{{ lead }}</p>
      </div>
      <!-- 帯の切れ込み。スマホの帯は下向き、PC の面は中身のある右を向く。境目に線が出ないよう 1 だけ重ねる。 -->
      <svg
        aria-hidden="true"
        class="absolute top-1/2 left-full -translate-y-1/2 fill-pink"
        width="16"
        height="32"
        viewBox="0 0 16 32"
      >
        <path d="M-1 0H0L16 16L0 32H-1Z" />
      </svg>
    </section>

    <main class="flex flex-1 justify-center px-4 pt-8 pb-8 lg:items-center lg:px-8">
      <div class="flex w-full max-w-md flex-col gap-6">
        <slot />
      </div>
    </main>
  </div>
</template>
