<script setup lang="ts">
import { routeUrl } from "void/routes";
import AppButton from "../../src/client/components/AppButton.vue";
import AppIcon from "../../src/client/components/AppIcon.vue";
import BandFrame from "../../src/client/components/BandFrame.vue";
import type { Props } from "./index.server";

const { redirect } = defineProps<Props>();

// 戻り先は loader が safeRedirect で確かめた値。メールの画面へそのまま引き継ぐ。
const emailHref = routeUrl("/login/email", {
  query: redirect === "/" ? undefined : { redirect },
});

/** PC の右に出すリストの見本。ログインした先の「買うもの」(B1 / D1)と同じ中身を見せる。 */
const SAMPLE_ITEMS = [
  { name: "牛乳", dish: "", quantity: "1本", bought: false },
  { name: "たまご", dish: "", quantity: "1パック", bought: false },
  { name: "にんじん", dish: "カレー", quantity: "2本", bought: false },
  { name: "玉ねぎ", dish: "カレー", quantity: "1個", bought: true },
];
</script>

<!-- C1 / E1。Google のボタン(P1-1b)は、キャンバスどおりメールのリンクの上に主のボタンとして入る。
     それまでは入り口が1つしか無いので、メールを主のボタンにする(1画面に1つ。screen-rules §3)。
     Google が入ったら、こちらを次点(枠線)に落とす。 -->
<template>
  <BandFrame
    band="pink"
    :band-title="'SHARE\nTHE LIST'"
    title="家族の買い物リストを、ひとつに。"
    lead="夫婦や家族で同じリストを見て、買ったらその場でチェック。料理名から材料も出せます。"
  >
    <!-- PC の右は空きが広いので、ログインした先のリストを見本として出す。見出し・行・チェックの形は
         B1 / D1 の「買うもの」と同じ。押せる行ではないので、読み上げには出さない(同じことは左の帯が言う)。 -->
    <div aria-hidden="true" class="flex flex-col gap-3 max-lg:hidden">
      <div class="flex items-baseline gap-3">
        <span class="text-compact-title">SUPERMARKET</span>
        <span class="text-title">スーパー</span>
        <span class="ml-auto font-display text-title text-ink-muted">
          {{ SAMPLE_ITEMS.length }}
        </span>
      </div>
      <ul class="rounded-card bg-surface px-4">
        <li
          v-for="item in SAMPLE_ITEMS"
          :key="item.name"
          class="flex min-h-row items-center gap-3 border-b border-line py-2 last:border-b-0"
        >
          <span
            :class="item.bought ? 'border-turquoise bg-turquoise' : 'border-ink bg-surface'"
            class="inline-flex size-6 shrink-0 items-center justify-center rounded-full border-control text-ink"
          >
            <AppIcon v-if="item.bought" name="check" :size="16" />
          </span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span
              :class="item.bought ? 'text-ink-muted line-through' : 'text-ink'"
              class="text-item"
            >
              {{ item.name }}
            </span>
            <span v-if="item.dish" class="text-caption text-ink-muted">{{ item.dish }}用</span>
          </span>
          <span class="shrink-0 text-body">{{ item.quantity }}</span>
        </li>
      </ul>
    </div>

    <AppButton variant="primary" :href="emailHref" label="メールアドレスで続ける" />
    <p class="text-caption text-ink-muted">
      パスワードは使いません。届いた6桁のコードを入れるだけです。
    </p>
  </BandFrame>
</template>
