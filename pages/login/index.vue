<script setup lang="ts">
import { Link } from "@void/vue";
import { routeUrl } from "void/routes";
import BandFrame from "../../src/client/components/BandFrame.vue";
import type { Props } from "./index.server";

const { redirect } = defineProps<Props>();

// 戻り先は loader が safeRedirect で確かめた値。メールの画面へそのまま引き継ぐ。
const emailHref = routeUrl("/login/email", {
  query: redirect === "/" ? undefined : { redirect },
});
</script>

<!-- C1 / E1。Google のボタン(P1-1b)は、キャンバスどおりメールのリンクの上に主のボタンとして入る。 -->
<template>
  <BandFrame
    band="pink"
    :band-title="'SHARE\nTHE LIST'"
    title="家族の買い物リストを、ひとつに。"
    lead="夫婦や家族で同じリストを見て、買ったらその場でチェック。料理名から材料も出せます。"
  >
    <Link
      :href="emailHref"
      class="flex min-h-input items-center justify-center rounded-pill text-title underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      メールアドレスで続ける
    </Link>
  </BandFrame>
</template>
