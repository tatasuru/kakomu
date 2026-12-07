<script setup lang="ts">
import { useRouter } from "@void/vue";
import { FetchError } from "void/client";
import { ref } from "vue";
import { reportGroupError } from "../groupErrors";
import AppButton from "./AppButton.vue";

// 一覧の続きを読む「もっと見る」(screen-rules §2)。前の内容は残したまま、読めなかったら押し直せるようにする。
const props = defineProps<{ load: () => Promise<void> }>();
const router = useRouter();
const loading = ref(false);
const failed = ref(false);

async function run() {
  loading.value = true;
  failed.value = false;
  try {
    await props.load();
  } catch (error) {
    failed.value = true;
    // もうメンバーでなければ `/` へ送る。ほかの失敗は、ボタンの上に出して押し直せるようにする。
    if (error instanceof FetchError && error.status === 404) {
      await reportGroupError(error, router, "");
    }
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="flex flex-col items-center gap-3">
    <p v-if="failed" role="alert" class="text-body text-error">読み込めませんでした。</p>
    <AppButton
      variant="secondary"
      :label="failed ? 'もう一度読み込む' : 'もっと見る'"
      :busy="loading"
      busy-label="読み込んでいます…"
      @click="run"
    />
  </div>
</template>
