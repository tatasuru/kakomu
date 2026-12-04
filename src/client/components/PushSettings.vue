<script setup lang="ts">
import { onMounted, ref } from "vue";
import { sendTestPush, usePush } from "../push";
import AppButton from "./AppButton.vue";

// 通知の試作(docs/specs/web-push.md)。依頼の機能を作るときに、置き場所と文言を決め直す。
const { state, refresh, enable, disable } = usePush();
const working = ref(false);
const message = ref("");

onMounted(refresh);

/** task は終わったときに出す文言を返す。 */
async function run(task: () => Promise<string>) {
  working.value = true;
  message.value = "";
  try {
    message.value = await task();
  } catch {
    message.value = "うまくいきませんでした。もう一度お試しください。";
  } finally {
    working.value = false;
  }
}

const turnOn = () => run(async () => (await enable(), "通知をオンにしました。"));
const turnOff = () => run(async () => (await disable(), "通知をオフにしました。"));
const test = () =>
  run(async () => {
    const { sent, failed, removed } = await sendTestPush();
    return `送った ${sent} 件・失敗 ${failed} 件・消した宛先 ${removed} 件`;
  });
</script>

<template>
  <section
    v-if="state !== 'loading' && state !== 'unavailable'"
    aria-labelledby="push-title"
    class="flex flex-col gap-3"
  >
    <div class="flex flex-col items-center">
      <h2 id="push-title" class="text-section-title">NOTIFICATIONS</h2>
      <span class="text-title">この端末の通知(試作)</span>
    </div>
    <p v-if="state === 'unsupported'" class="text-body text-ink-muted">
      この環境では通知を受け取れません。iPhone では、ホーム画面に追加した KAKOMU
      から開いてください。
    </p>
    <p v-else-if="state === 'denied'" class="text-body text-ink-muted">
      通知が許可されていません。ブラウザ(iPhone は設定のアプリ)から KAKOMU
      の通知を許可してください。
    </p>
    <template v-else>
      <AppButton
        v-if="state === 'off'"
        variant="secondary"
        label="通知をオンにする"
        :busy="working"
        busy-label="オンにしています…"
        @click="turnOn"
      />
      <div v-else class="flex flex-col gap-2">
        <AppButton
          variant="secondary"
          label="試しに通知を送る"
          :busy="working"
          busy-label="送っています…"
          @click="test"
        />
        <AppButton variant="danger" label="通知をオフにする" :disabled="working" @click="turnOff" />
      </div>
    </template>
    <p v-if="message" role="status" class="text-body text-ink-muted">{{ message }}</p>
  </section>
</template>
