<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { sendTestPush, usePush } from "../push";
import { showErrorToast, showToast } from "../toast";
import AppButton from "./AppButton.vue";

// この端末の通知(docs/specs/web-push.md の「通知の設定の画面」)。依頼の通知はここでオンにした端末に届く。
// 「試しに通知を送る」は、許可していても OS の設定で届かないことがある(macOS など)ので残す。送りすぎないよう、1分に1回まで。
const { state, refresh, enable, disable } = usePush();
const TEST_INTERVAL_MS = 60 * 1000;
const testWaiting = ref(false);
let testTimer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(testTimer));
const working = ref(false);
const message = ref("");

onMounted(refresh);

/**
 * オン・オフは、終わったらトーストで知らせる(screen-rules §4)。
 * 試しの送信の結果は、届かないときの手順まで書いた長い文なので、3秒で消えるトーストにせず画面に残す。
 */
async function run(task: () => Promise<string | void>) {
  working.value = true;
  message.value = "";
  try {
    const result = await task();
    if (result) {
      message.value = result;
    }
  } catch {
    showErrorToast("うまくいきませんでした。もう一度お試しください。");
  } finally {
    working.value = false;
  }
}

const turnOn = () =>
  run(async () => {
    await enable();
    showToast("通知をオンにしました");
  });
const turnOff = () =>
  run(async () => {
    await disable();
    showToast("通知をオフにしました");
  });
// 止めるのはこの画面だけ(サーバーでは数えない)。送り先は自分の端末だけなので、ほかの人には届かない。
const test = () =>
  run(async () => {
    const { sent } = await sendTestPush();
    testWaiting.value = true;
    clearTimeout(testTimer);
    testTimer = setTimeout(() => (testWaiting.value = false), TEST_INTERVAL_MS);
    return sent > 0
      ? "送りました。届かないときは、端末の設定でブラウザの通知を許可してください。"
      : "送れませんでした。通知をオフにしてから、もう一度オンにしてください。";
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
      <span class="text-title">この端末の通知</span>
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
      <p class="text-body text-ink-muted">
        オンにすると、家族からの「これ買ってきて」と、その返事が届きます。
      </p>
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
          :disabled="testWaiting"
          @click="test"
        />
        <AppButton variant="danger" label="通知をオフにする" :disabled="working" @click="turnOff" />
      </div>
    </template>
    <p v-if="message" role="status" class="text-body text-ink-muted">{{ message }}</p>
    <p v-if="testWaiting" class="text-caption text-ink-muted">試しの通知は1分に1回まで送れます。</p>
  </section>
</template>
