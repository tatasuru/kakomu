<script setup lang="ts">
import { computed, ref } from "vue";
import AppHeader from "../../src/client/components/AppHeader.vue";

// 画面ごとの帯の色と見出し(デザインシステムの README の表とキャンバス)。
const samples = {
  pink: { bandTitle: "LIST", title: "買い物リスト" },
  turquoise: { bandTitle: "DISH", title: "料理から材料を出す" },
  orange: { bandTitle: "PICK", title: "材料を選ぶ" },
  sky: { bandTitle: "LOG", title: "履歴" },
  navy: { bandTitle: "GROUP", title: "わが家の設定" },
} as const;
type Band = keyof typeof samples;
const bands = Object.keys(samples) as Array<Band>;

const band = ref<Band>("pink");
const withBack = ref(false);
const withSlots = ref(true);
const longTitle = ref(false);
const sample = computed(() => samples[band.value]);

const rows = Array.from({ length: 40 }, (_, i) => `行 ${i + 1}`);
</script>

<template>
  <main>
    <AppHeader
      :band="band"
      :band-title="sample.bandTitle"
      :title="
        longTitle
          ? 'ブロッコリーと鳥ささみのサラダ、粒マスタードのドレッシング・2人分'
          : sample.title
      "
      :back="withBack ? { href: '/dev/button', label: 'ボタンの見本に戻る' } : undefined"
    >
      <template v-if="withSlots" #default>
        <p class="text-body">説明文や、グループの切り替えを置く場所。縮んだ帯では消える。</p>
      </template>
      <template v-if="withSlots" #aside>
        <!-- AppStarburst ができるまでの仮置き。 -->
        <span
          class="flex size-row items-center justify-center rounded-full bg-ink text-numeral text-ink-inverse"
        >
          7
        </span>
      </template>
    </AppHeader>

    <div class="flex flex-col gap-6 px-4 pt-8 pb-8">
      <section class="flex flex-col gap-3">
        <h2 class="text-label-en">BAND</h2>
        <div class="flex flex-wrap gap-x-4">
          <label v-for="b in bands" :key="b" class="flex min-h-touch items-center gap-2 text-body">
            <input v-model="band" type="radio" name="band" :value="b" />
            {{ b }}
          </label>
        </div>
        <div class="flex flex-wrap gap-x-4">
          <label class="flex min-h-touch items-center gap-2 text-body">
            <input v-model="withBack" type="checkbox" />
            戻るボタン
          </label>
          <label class="flex min-h-touch items-center gap-2 text-body">
            <input v-model="longTitle" type="checkbox" />
            長い見出し
          </label>
          <label class="flex min-h-touch items-center gap-2 text-body">
            <input v-model="withSlots" type="checkbox" />
            説明文と右の slot
          </label>
        </div>
        <p class="text-caption text-ink-muted">
          スクロールの量に合わせて縮み、縮んだ分だけスクロールすると縮み切る。途中で止めると途中のまま。
        </p>
      </section>

      <ul class="flex flex-col rounded-card bg-surface px-4">
        <li
          v-for="row in rows"
          :key="row"
          class="flex min-h-row items-center border-b border-line text-item last:border-b-0"
        >
          {{ row }}
        </li>
      </ul>
    </div>
  </main>
</template>
