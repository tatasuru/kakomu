<script setup lang="ts">
import { useRouter } from "@void/vue";
import { routeUrl } from "void/routes";
import { ref } from "vue";
import AppBottomSheet from "../components/AppBottomSheet.vue";
import AppButton from "../components/AppButton.vue";
import { reportGroupError } from "../groupErrors";
import { requestApi } from "../list/requestApi";
import { showToast } from "../toast";

// 依頼の取り消し(docs/specs/news.md)。「やっぱり自分で買う」と「もういらない」があるので、品目を残すか消すかを選ぶ。
const props = defineProps<{ groupId: string; requestId: string; clientId: string }>();

const router = useRouter();
const open = ref(false);
/** 送っている操作。 */
const sending = ref<"keep" | "remove" | null>(null);

async function cancel(kind: "keep" | "remove") {
  sending.value = kind;
  try {
    const api = requestApi(props.groupId, props.clientId);
    await api.cancel(props.requestId, kind === "remove");
  } catch (error) {
    open.value = false;
    await reportGroupError(error, router, "取り消せませんでした");
    return;
  } finally {
    sending.value = null;
  }
  open.value = false;
  showToast(kind === "remove" ? "依頼を取り消し、品目を消しました" : "依頼を取り消しました");
  await router.visit(routeUrl("/g/[groupId]/news", { params: { groupId: props.groupId } }), {
    replace: true,
  });
}
</script>

<template>
  <AppButton variant="danger" label="依頼を取り消す" @click="open = true" />

  <AppBottomSheet v-model:open="open" title-en="CANCEL" title="依頼を取り消しますか?">
    <p class="text-body">相手に取り消しを知らせます。もう買った品目は、購入済みのまま残ります。</p>
    <AppButton
      variant="secondary"
      label="取り消して、品目はリストに残す"
      busy-label="取り消しています…"
      :busy="sending === 'keep'"
      :disabled="sending !== null"
      @click="cancel('keep')"
    />
    <AppButton
      variant="danger"
      label="取り消して、品目も消す"
      busy-label="取り消しています…"
      :busy="sending === 'remove'"
      :disabled="sending !== null"
      @click="cancel('remove')"
    />
    <!-- 押し間違えないよう「やめる」にフォーカスを置いて開く(screen-rules §9)。 -->
    <AppButton variant="secondary" label="やめる" autofocus @click="open = false" />
  </AppBottomSheet>
</template>
