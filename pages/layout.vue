<script setup lang="ts">
import "../src/client/styles/app.css";
import { useRouter } from "@void/vue";
import { onMounted } from "vue";
import AppNavProgress from "../src/client/components/AppNavProgress.vue";
import AppToast from "../src/client/components/AppToast.vue";
import { trackInputModality } from "../src/client/inputModality";
import { registerNavRouter } from "../src/client/navCache";

// データを変えたら先読みを捨てられるよう、router を渡しておく(src/client/navCache.ts)。
const router = useRouter();
onMounted(() => registerNavRouter(router));
// タップで開いたシートのボタンに、フォーカスの枠を出さない(src/client/inputModality.ts)。
onMounted(trackInputModality);

// Koeha のフィードバック窓は開発サーバー(vp dev)の時だけ出す。本番のバンドルからはこの分岐ごと消える。
if (import.meta.env.DEV) {
  onMounted(() => {
    const script = document.createElement("script");
    script.src = "https://widget.koeha.jp/koeha.js";
    script.dataset.koehaProjectId = "f9bc3654-865b-4a96-bba2-19c6e06a4e28";
    document.body.insertAdjacentElement("beforeend", script);
  });
}
</script>

<!-- トーストはどのページでも画面の上に重ねて出す(screen-rules §4)。下の内容は押し下げない。
     スマホは左右いっぱい、PC(lg 以上)は文言の幅で中央に置く。 -->
<template>
  <AppNavProgress />
  <slot />
  <div class="pointer-events-none fixed inset-x-0 top-0 z-20 pt-inset-top">
    <AppToast class="pointer-events-auto mt-2 lg:mx-auto lg:w-fit" />
  </div>
</template>
