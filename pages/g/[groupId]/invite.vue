<script setup lang="ts">
import { useParams, useRouter } from "@void/vue";
import { FetchError } from "void/client";
import { fetch } from "../../../src/client/navCache";
import { routeUrl } from "void/routes";
import { computed, ref } from "vue";
import AppButton from "../../../src/client/components/AppButton.vue";
import AppHeader from "../../../src/client/components/AppHeader.vue";
import DangoAvatar from "../../../src/client/components/DangoAvatar.vue";
import { reportGroupError } from "../../../src/client/groupErrors";
import { showErrorToast, showToast } from "../../../src/client/toast";
import { groupHome } from "../../../src/shared/home";
import { formatInviteCode } from "../../../src/shared/inviteCode";
import type { InviteCode } from "../../../src/shared/inviteCode";
import { jstDotDate } from "../../../src/shared/time";
import type { Props } from "./invite.server";

const props = defineProps<Props>();
const params = useParams<"/g/[groupId]">();
const router = useRouter();
const membersHref = routeUrl("/g/[groupId]/members", { params: { groupId: params.groupId } });

// 再発行したら、画面の中だけで新しいコードに替える。
const invite = ref({ code: props.code as InviteCode, expiresAt: props.expiresAt });
const shownCode = computed(() => formatInviteCode(invite.value.code));
/** 読み上げでは1文字ずつ区切る。 */
const spokenCode = computed(() => invite.value.code.split("").join(" "));
const link = computed(
  () => props.origin + routeUrl("/join/[code]", { params: { code: shownCode.value } }),
);
const expiresOn = computed(() => jstDotDate(invite.value.expiresAt));

const copied = ref(false);
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
const reissuing = ref(false);

async function copyLink(): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(link.value);
  } catch {
    showErrorToast("コピーできませんでした。コードを書き写して送ってください");
    return false;
  }
  copied.value = true;
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => {
    copied.value = false;
  }, 3000);
  showToast("招待リンクをコピーしました");
  return true;
}

/** Web Share API で送る。使えないブラウザではリンクをコピーする(設計 §4.4)。 */
async function share() {
  const data = {
    title: "KAKOMU への招待",
    text: `「${props.groupName}」の買い物リストに招待します。招待コード: ${shownCode.value}`,
    url: link.value,
  };
  if (!navigator.share || !navigator.canShare?.(data)) {
    await copyLink();
    return;
  }
  try {
    await navigator.share(data);
  } catch (error) {
    // 共有のメニューを閉じただけなら何もしない。
    if (!(error instanceof DOMException && error.name === "AbortError")) {
      await copyLink();
    }
  }
}

async function reissue() {
  reissuing.value = true;
  try {
    const next = await fetch("/api/g/[groupId]/invite", {
      method: "POST",
      params: { groupId: params.groupId },
    });
    invite.value = { code: next.code as InviteCode, expiresAt: next.expiresAt };
    copied.value = false;
    showToast("新しいコードを発行しました。前のコードは使えません");
  } catch (error) {
    if (error instanceof FetchError && error.status === 403) {
      showErrorToast("コードを出し直せるのはオーナーだけです");
    } else {
      await reportGroupError(error, router, "コードを出し直せませんでした。もう一度お試しください");
    }
  } finally {
    reissuing.value = false;
  }
}
</script>

<!-- C3 / E3。オーナーだけが開ける(invitePageLoader)。キャンバスの「7 DAYS」のスターバーストは置かない
     (AppStarburst がまだ無い。期限は日付の文で出す)。 -->
<template>
  <AppHeader
    band="orange"
    band-title="INVITE"
    :title="`「${groupName}」にメンバーを招待`"
    :back="{ href: membersHref, label: 'グループの設定に戻る' }"
  >
    <p class="text-body">
      招待リンクかコードを送ると、相手はログイン後にメンバーとして参加できます。
    </p>
  </AppHeader>

  <main class="flex flex-col gap-8 px-4 pt-8 pb-8 lg:max-w-3xl lg:px-8">
    <div class="flex w-full max-w-xl flex-col gap-8 lg:max-w-none">
      <section
        aria-labelledby="code-title"
        class="flex flex-col items-center gap-2 rounded-card bg-surface px-4 pt-8 pb-6"
      >
        <h2 id="code-title" class="text-label-en">INVITE CODE</h2>
        <p
          :aria-label="`招待コード ${spokenCode}`"
          class="text-section-title tracking-widest whitespace-nowrap"
        >
          {{ shownCode }}
        </p>
        <p class="text-caption text-ink-muted">
          <span class="font-display font-semibold">{{ expiresOn }}</span> まで有効(7日)
        </p>
        <div class="mt-4 flex w-full flex-col gap-2">
          <AppButton variant="primary" label="招待リンクを送る" @click="share" />
          <button
            type="button"
            :class="copied ? 'bg-turquoise' : 'bg-surface'"
            class="min-h-input rounded-pill border-control border-ink px-6 text-title text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            @click="copyLink"
          >
            {{ copied ? "コピーしました" : "リンクをコピー" }}
          </button>
          <button
            type="button"
            :disabled="reissuing"
            :aria-busy="reissuing || undefined"
            class="min-h-touch text-title underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:text-ink-muted"
            @click="reissue"
          >
            {{
              reissuing
                ? "コードを出し直しています…"
                : "コードを再発行する(古いコードは使えなくなります)"
            }}
          </button>
        </div>
      </section>

      <section aria-labelledby="members-title" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <h2 id="members-title" class="text-section-title">MEMBERS</h2>
          <span class="text-title">いまのメンバー</span>
        </div>
        <ul class="rounded-card bg-surface px-4">
          <li
            v-for="(member, index) in members"
            :key="index"
            class="flex min-h-row items-center gap-3 border-line not-last:border-b"
          >
            <DangoAvatar :avatar="member.avatar" />
            <span class="flex-1 text-item">
              {{ member.displayName ?? "(名前なし)" }}{{ member.isMe ? "(あなた)" : "" }}
            </span>
            <span
              v-if="member.isOwner"
              class="rounded-pill bg-ink px-3 py-0.5 text-caption font-bold text-ink-inverse"
            >
              オーナー
            </span>
          </li>
        </ul>
        <AppButton
          variant="secondary"
          :href="groupHome(params.groupId)"
          label="あとで招待して先へ進む"
        />
      </section>
    </div>
  </main>
</template>
