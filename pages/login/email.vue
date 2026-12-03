<script setup lang="ts">
import { useRouter } from "@void/vue";
import { FetchError, fetch } from "void/client";
import { routeUrl } from "void/routes";
import { computed, onBeforeUnmount, ref } from "vue";
import { loginCodeRequestSchema } from "../../src/shared/schemas";
import { authClient } from "../../src/client/auth";
import AppButton from "../../src/client/components/AppButton.vue";
import BandFrame from "../../src/client/components/BandFrame.vue";
import { SEND_FAILED_MESSAGE, verifyErrorMessage } from "../../src/client/loginMessages";
import type { Props } from "./email.server";

const { redirect } = defineProps<Props>();
const router = useRouter();
const backHref = routeUrl("/login", { query: redirect === "/" ? undefined : { redirect } });

/** 再送のボタンを止める時間(F-1.3)。サーバーも同じアドレスへは60秒あけないと送らない。 */
const RESEND_LOCK_SECONDS = 60;

const step = ref<"email" | "code">("email");
const email = ref("");
const emailError = ref("");
const code = ref("");
const codeError = ref("");
/** 期限切れか打ち間違いの上限で、今のコードがもう通らない。再送するまでログインのボタンを止める。 */
const codeDead = ref(false);
const resendError = ref("");
const sending = ref(false);
const verifying = ref(false);

const lockLeft = ref(0);
let lockTimer: ReturnType<typeof setInterval> | undefined;
function startResendLock() {
  clearInterval(lockTimer);
  lockLeft.value = RESEND_LOCK_SECONDS;
  lockTimer = setInterval(() => {
    lockLeft.value -= 1;
    if (lockLeft.value <= 0) {
      clearInterval(lockTimer);
    }
  }, 1000);
}
onBeforeUnmount(() => clearInterval(lockTimer));

/** 形が正しければ正規化したアドレス、違えば null。 */
function parsedEmail(): string | null {
  const result = loginCodeRequestSchema.shape.email.safeParse(email.value);
  return result.success ? result.data : null;
}

const EMAIL_FORMAT_ERROR = "メールアドレスの形を確かめてください。";

// 離れたときは誤りを出すだけで、消さない。消すと文が抜けた分だけボタンが上にずれ、押した指が外れる。
// 誤りは打ち直したときに消す(onEmailInput)。
function checkEmail() {
  if (!parsedEmail()) {
    emailError.value = EMAIL_FORMAT_ERROR;
  }
}

function onEmailInput() {
  emailError.value = "";
}

/** コードを送る。送れなければ、サーバーの文言(送りすぎの上限・送信の失敗)を返す。 */
async function requestCode(address: string): Promise<string | null> {
  try {
    await fetch("/api/login/code", { method: "POST", body: { email: address } });
    return null;
  } catch (error) {
    const message: unknown = error instanceof FetchError ? error.data?.message : undefined;
    return typeof message === "string" ? message : SEND_FAILED_MESSAGE;
  }
}

async function sendCode() {
  const address = parsedEmail();
  if (!address) {
    emailError.value = EMAIL_FORMAT_ERROR;
    return;
  }
  if (sending.value) {
    return;
  }
  sending.value = true;
  const failure = await requestCode(address);
  sending.value = false;
  if (failure) {
    emailError.value = failure;
    return;
  }
  email.value = address;
  code.value = "";
  codeError.value = "";
  codeDead.value = false;
  resendError.value = "";
  step.value = "code";
  startResendLock();
}

async function resend() {
  if (lockLeft.value > 0 || sending.value) {
    return;
  }
  sending.value = true;
  const failure = await requestCode(email.value);
  sending.value = false;
  resendError.value = failure ?? "";
  if (!failure) {
    code.value = "";
    codeError.value = "";
    codeDead.value = false;
    startResendLock();
  }
}

function changeEmail() {
  step.value = "email";
  emailError.value = "";
}

// 数字以外(全角の数字・空白・ハイフン)を落とす。iOS の自動入力やメールからの貼り付けに空白が混ざるため。
function onCodeInput(event: Event) {
  const input = event.target as HTMLInputElement;
  code.value = input.value.normalize("NFKC").replaceAll(/\D/g, "").slice(0, 6);
  input.value = code.value;
  codeError.value = "";
}

async function verify() {
  if (!/^\d{6}$/.test(code.value)) {
    codeError.value = "6桁の数字を入れてください。";
    return;
  }
  verifying.value = true;
  const { error } = await authClient.signIn.emailOtp({ email: email.value, otp: code.value });
  if (error) {
    verifying.value = false;
    const result = verifyErrorMessage(error.code);
    codeError.value = result.message;
    codeDead.value = result.dead;
    return;
  }
  // ログインのセッションで戻り先の loader を読み直す。戻り先は loader が safeRedirect で確かめた値。
  await router.visit(new URL(redirect, window.location.origin));
}

const resendLabel = computed(() =>
  lockLeft.value > 0 ? `コードを再送(${lockLeft.value}秒後)` : "コードを再送",
);
</script>

<!-- C1-2 / E1-2。コードを送るのは自前の POST /api/login/code、ログインは Better Auth の /sign-in/email-otp。 -->
<template>
  <BandFrame
    band="pink"
    band-title="MAIL"
    title="メールアドレスでログイン"
    lead="パスワードは使いません。届いた6桁のコードを入れるだけでログインできます。はじめての方は、そのまま登録されます。"
    :back="{ href: backHref, label: 'ログイン方法の選択に戻る' }"
  >
    <ol aria-label="手順" class="flex justify-center gap-2">
      <li
        v-for="(label, i) in ['アドレス', 'コード']"
        :key="label"
        :aria-current="(step === 'email' ? 0 : 1) === i ? 'step' : undefined"
        :class="
          i <= (step === 'email' ? 0 : 1) ? 'bg-ink text-ink-inverse' : 'bg-transparent text-ink'
        "
        class="flex min-h-8 items-center gap-1 rounded-pill border-control border-ink px-4 text-caption"
      >
        <span class="text-label-en">{{ i + 1 }}</span>
        {{ label }}
      </li>
    </ol>

    <form v-if="step === 'email'" novalidate class="flex flex-col gap-6" @submit.prevent="sendCode">
      <div class="flex flex-col gap-2">
        <label for="email" class="flex items-baseline gap-2">
          <span class="text-label-en">EMAIL</span>
          <span class="text-caption text-ink-muted">メールアドレス</span>
        </label>
        <input
          id="email"
          v-model="email"
          type="email"
          inputmode="email"
          autocomplete="email"
          maxlength="254"
          placeholder="name@example.com"
          :aria-invalid="emailError ? 'true' : undefined"
          :aria-describedby="emailError ? 'email-error' : undefined"
          class="h-input rounded-pill border-control border-ink bg-surface px-6 text-item text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          @blur="email && checkEmail()"
          @input="onEmailInput"
        />
        <p v-if="emailError" id="email-error" role="alert" class="text-body text-error">
          {{ emailError }}
        </p>
      </div>
      <AppButton
        variant="primary"
        type="submit"
        label="認証コードを送る"
        busy-label="コードを送っています…"
        :busy="sending"
      />
    </form>

    <form v-else novalidate class="flex flex-col gap-6" @submit.prevent="verify">
      <p class="rounded-card bg-surface p-4 text-body">
        <span class="font-bold">{{ email }}</span>
        に6桁のコードを送りました。10分以内に入力してください。
      </p>
      <div class="flex flex-col gap-2">
        <label for="code" class="flex items-baseline gap-2">
          <span class="text-label-en">CODE</span>
          <span class="text-caption text-ink-muted">認証コード</span>
        </label>
        <input
          id="code"
          :value="code"
          type="text"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="6"
          placeholder="000000"
          :aria-invalid="codeError ? 'true' : undefined"
          :aria-describedby="codeError ? 'code-error' : undefined"
          class="h-row rounded-card border-control border-ink bg-surface px-6 text-center text-numeral text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          @input="onCodeInput"
        />
        <p v-if="codeError" id="code-error" role="alert" class="text-body text-error">
          {{ codeError }}
        </p>
      </div>
      <AppButton
        variant="primary"
        type="submit"
        label="ログイン"
        busy-label="ログインしています…"
        :busy="verifying"
        :disabled="codeDead"
      />
      <div class="flex justify-between gap-3">
        <button
          type="button"
          :disabled="lockLeft > 0 || sending"
          :aria-busy="sending || undefined"
          class="min-h-touch text-title underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:text-ink-muted"
          @click="resend"
        >
          {{ sending ? "コードを送っています…" : resendLabel }}
        </button>
        <button
          type="button"
          class="min-h-touch text-title underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          @click="changeEmail"
        >
          アドレスを変更
        </button>
      </div>
      <p v-if="resendError" role="alert" class="text-body text-error">{{ resendError }}</p>
    </form>
  </BandFrame>
</template>
