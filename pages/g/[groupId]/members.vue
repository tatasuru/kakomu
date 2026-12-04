<script setup lang="ts">
import { Link, useParams, useRouter } from "@void/vue";
import { fetch } from "../../../src/client/navCache";
import { routeUrl } from "void/routes";
import { computed, ref, watch } from "vue";
import AppBottomSheet from "../../../src/client/components/AppBottomSheet.vue";
import AppButton from "../../../src/client/components/AppButton.vue";
import AppHeader from "../../../src/client/components/AppHeader.vue";
import DangoAvatar from "../../../src/client/components/DangoAvatar.vue";
import NavIcon from "../../../src/client/components/NavIcon.vue";
import PushSettings from "../../../src/client/components/PushSettings.vue";
import AppIcon from "../../../src/client/components/AppIcon.vue";
import { TEXT_FIELD_CLASS } from "../../../src/client/formStyles";
import { reportGroupError } from "../../../src/client/groupErrors";
import { useSignOut } from "../../../src/client/signOut";
import { showToast } from "../../../src/client/toast";
import { DISPLAY_NAME_MAX, displayNameSchema } from "../../../src/shared/schemas";
import { jstDotDate } from "../../../src/shared/time";
import type { Props } from "./members.server";

const props = defineProps<Props>();
const params = useParams<"/g/[groupId]">();
const router = useRouter();
const { signingOut, signOut } = useSignOut();
const groupId = computed(() => params.groupId);
const listHref = computed(() => routeUrl("/g/[groupId]", { params: { groupId: groupId.value } }));
const inviteHref = computed(() =>
  routeUrl("/g/[groupId]/invite", { params: { groupId: groupId.value } }),
);
const storesHref = computed(() =>
  routeUrl("/g/[groupId]/stores", { params: { groupId: groupId.value } }),
);
/** 売り場の編集の入り口に出す、売り場の名前(キャンバス C4 の「スーパー・ドラッグストアほか5つ」)。 */
const storesSummary = computed(() => {
  const shown = props.storeNames.slice(0, 2).join("・");
  const rest = props.storeNames.length - 2;
  return rest > 0 ? `${shown}ほか${rest}つ` : shown;
});

type Member = Props["members"][number];
const nameOf = (member: Member) => member.displayName ?? "(名前なし)";

// ボトムシートに出すもの。メンバーの「…」から開くメニューと、操作ごとの確かめ。
// 閉じても中身は消さない。閉じる動きの間に、中身が空になって見えないようにするため。
type Sheet =
  | { kind: "menu" | "transfer" | "remove"; member: Member }
  | { kind: "leave" | "delete" };
const sheet = ref<Sheet | null>(null);
const sheetOpen = ref(false);
function openSheet(next: Sheet) {
  sheet.value = next;
  sheetOpen.value = true;
}
const working = ref(false);

const ownerCount = computed(() => props.members.filter((member) => member.isOwner).length);
/** 最後のオーナーは抜けられない(引き継いでから抜ける)。 */
const canLeave = computed(() => !props.isOwner || ownerCount.value > 1);

type Confirm = {
  titleEn: string;
  title: string;
  body: string;
  label: string;
  busyLabel: string;
  run: () => Promise<void>;
};

const inGroup = () => ({ params: { groupId: groupId.value } });

/** 確かめの文と、押したときの処理。サーバーの処理は src/server/members.ts。 */
const confirm = computed((): Confirm | null => {
  const current = sheet.value;
  if (!current || current.kind === "menu") {
    return null;
  }
  switch (current.kind) {
    case "transfer": {
      const name = nameOf(current.member);
      return {
        titleEn: "OWNER",
        title: "オーナーを引き継ぎますか?",
        body: `${name}さんがオーナーになり、あなたはメンバーになります。`,
        label: "引き継ぐ",
        busyLabel: "引き継いでいます…",
        run: async () => {
          await fetch("/api/g/[groupId]/owner", {
            method: "PUT",
            ...inGroup(),
            body: { memberId: current.member.memberId },
          });
          await done(`${name}さんがオーナーになりました`);
        },
      };
    }
    case "remove": {
      const name = nameOf(current.member);
      return {
        titleEn: "REMOVE",
        title: "グループから外しますか?",
        body: `${name}さんは、このグループのリストを見られなくなります。招待コードも新しくなるので、これから招待する人には新しいリンクを送ってください。`,
        label: "外す",
        busyLabel: "外しています…",
        run: async () => {
          await fetch("/api/g/[groupId]/members/[memberId]", {
            method: "DELETE",
            params: { groupId: groupId.value, memberId: current.member.memberId },
          });
          await done(`${name}さんをグループから外しました`);
        },
      };
    }
    case "leave":
      return {
        titleEn: "LEAVE",
        title: "グループから抜けますか?",
        body: `「${props.groupName}」のリストを見られなくなります。もう一度入るには、招待が必要です。`,
        label: "抜ける",
        busyLabel: "抜けています…",
        run: async () => {
          await fetch("/api/g/[groupId]/members/me", { method: "DELETE", ...inGroup() });
          await leaveTo("グループから抜けました");
        },
      };
    case "delete":
      return {
        titleEn: "DELETE",
        title: "グループを削除しますか?",
        body: `「${props.groupName}」のリスト・履歴・メンバーがすべて削除されます。元に戻せません。`,
        label: "削除する",
        busyLabel: "削除しています…",
        run: async () => {
          await fetch("/api/g/[groupId]", { method: "DELETE", ...inGroup() });
          await leaveTo("グループを削除しました");
        },
      };
  }
});

/** 操作が通ったら、シートを閉じて画面を読み直す(役割・人数・サイドバーのグループを最新にする)。 */
async function done(message: string) {
  sheetOpen.value = false;
  showToast(message);
  await router.refresh();
}

/** 抜けた・消したあとは `/` へ送る。ほかのグループか、グループをつくる画面に着く。 */
async function leaveTo(message: string) {
  sheetOpen.value = false;
  showToast(message);
  await router.visit("/");
}

async function runConfirm() {
  if (!confirm.value || working.value) {
    return;
  }
  working.value = true;
  try {
    await confirm.value.run();
  } catch (error) {
    sheetOpen.value = false;
    await reportGroupError(error, router, "うまくいきませんでした。もう一度お試しください");
  } finally {
    working.value = false;
  }
}

// 自分の表示名(F-2.8 の画面に置く。上限は DISPLAY_NAME_MAX)。
const displayName = ref(props.myDisplayName ?? "");
watch(
  () => props.myDisplayName,
  (next) => {
    displayName.value = next ?? "";
  },
);
const displayNameError = ref("");
const renaming = ref(false);

async function rename() {
  const parsed = displayNameSchema.safeParse(displayName.value);
  if (!parsed.success) {
    displayNameError.value = "表示名を入力してください。";
    return;
  }
  if (renaming.value || parsed.data === props.myDisplayName) {
    return;
  }
  renaming.value = true;
  try {
    await fetch("/api/g/[groupId]/members/me", {
      method: "PATCH",
      ...inGroup(),
      body: { displayName: parsed.data },
    });
    await done("表示名を変えました");
  } catch (error) {
    await reportGroupError(error, router, "表示名を変えられませんでした。もう一度お試しください");
  } finally {
    renaming.value = false;
  }
}
</script>

<!-- C4 / E4(F-2.8)。キャンバスの「箱」は、アプリの言葉にそろえて「グループ」と書く。
     アバターはキャンバス「AVATARS」のメンバー一覧(32px)のとおり、行の頭に置く。 -->
<template>
  <AppHeader
    band="navy"
    band-title="MEMBERS"
    :title="`${groupName}・${members.length}人`"
    :back="{ href: listHref, label: 'リストに戻る' }"
  />

  <main class="flex flex-col gap-8 px-4 pt-8 pb-8 lg:max-w-3xl lg:px-8">
    <div class="flex w-full max-w-xl flex-col gap-8 lg:max-w-none">
      <section aria-labelledby="members-title" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <h2 id="members-title" class="text-section-title">MEMBERS</h2>
          <span class="text-title">メンバー</span>
        </div>
        <ul class="rounded-card bg-surface px-4">
          <li
            v-for="member in members"
            :key="member.memberId"
            class="flex min-h-row items-center gap-3 border-line py-3 not-last:border-b"
          >
            <DangoAvatar :avatar="member.avatar" />
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="text-item break-words">
                {{ nameOf(member) }}{{ member.isMe ? "(あなた)" : "" }}
              </span>
              <span class="text-caption text-ink-muted">
                <span class="font-display font-semibold">{{ jstDotDate(member.joinedAt) }}</span>
                参加
              </span>
            </span>
            <span
              :class="
                member.isOwner ? 'bg-ink text-ink-inverse' : 'border border-ink bg-cream text-ink'
              "
              class="shrink-0 rounded-pill px-3 py-0.5 text-caption font-bold"
            >
              {{ member.isOwner ? "オーナー" : "メンバー" }}
            </span>
            <button
              v-if="isOwner && !member.isMe"
              type="button"
              aria-haspopup="dialog"
              :aria-label="`${nameOf(member)}さんの操作`"
              class="inline-flex size-touch shrink-0 items-center justify-center rounded-full border-control border-ink bg-surface text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              @click="openSheet({ kind: 'menu', member })"
            >
              <AppIcon name="more" :size="20" />
            </button>
          </li>
        </ul>
        <AppButton v-if="isOwner" variant="primary" :href="inviteHref" label="メンバーを招待" />
      </section>

      <!-- スマホから売り場の編集(C5)へ入るのはここだけ。PC はサイドバーにもある。
           見出しが無いと、上のメンバーの一覧とひと続きに見えるので、ほかの節と同じ見出しを付ける。 -->
      <section aria-labelledby="stores-title" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <h2 id="stores-title" class="text-section-title">STORES</h2>
          <span class="text-title">お店</span>
        </div>
        <Link
          :href="storesHref"
          class="flex min-h-row items-center gap-3 rounded-card bg-surface px-4 py-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="text-item">お店の編集</span>
            <span class="text-caption text-ink-muted">{{ storesSummary }}</span>
          </span>
          <span
            class="inline-flex size-8 shrink-0 items-center justify-center rounded-full border-control border-ink"
          >
            <AppIcon name="arrow-right" :size="16" />
          </span>
        </Link>
      </section>

      <section aria-labelledby="name-title" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <h2 id="name-title" class="text-section-title">YOUR NAME</h2>
          <span class="text-title">このグループでのあなたの名前</span>
        </div>
        <form novalidate class="flex flex-col gap-2" @submit.prevent="rename">
          <label for="display-name" class="text-caption text-ink-muted">
            ほかのメンバーに見える名前です({{ DISPLAY_NAME_MAX }}文字まで)。
          </label>
          <div class="flex gap-2">
            <input
              id="display-name"
              v-model="displayName"
              type="text"
              :maxlength="DISPLAY_NAME_MAX"
              autocomplete="nickname"
              :aria-invalid="displayNameError ? 'true' : undefined"
              :aria-errormessage="displayNameError ? 'display-name-error' : undefined"
              :class="TEXT_FIELD_CLASS"
              class="min-w-0 flex-1"
              @input="displayNameError = ''"
            />
            <AppButton
              variant="secondary"
              type="submit"
              label="保存"
              :busy="renaming"
              busy-label="保存中…"
            />
          </div>
          <p
            v-if="displayNameError"
            id="display-name-error"
            role="alert"
            class="text-body text-error"
          >
            {{ displayNameError }}
          </p>
        </form>
      </section>

      <PushSettings />

      <section aria-labelledby="roles-title" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <h2 id="roles-title" class="text-section-title">ROLES</h2>
          <span class="text-title">できること</span>
        </div>
        <dl class="grid grid-cols-[5.5rem_1fr] gap-3 rounded-card bg-surface p-4 text-body">
          <dt class="font-bold">オーナー</dt>
          <dd>
            リストの編集に加えて、メンバーの招待・外す、オーナーの引き継ぎ、グループの削除ができます。
          </dd>
          <dt class="font-bold">メンバー</dt>
          <dd>リストの追加・購入チェック、料理から材料を出す、履歴を見る、ができます。</dd>
        </dl>
      </section>

      <section aria-label="グループの操作" class="flex flex-col gap-2">
        <template v-if="isOwner">
          <AppButton
            variant="danger"
            label="グループを削除する"
            @click="openSheet({ kind: 'delete' })"
          />
          <p class="text-center text-caption text-ink-muted">
            リスト・履歴もすべて消えます。オーナーだけが操作できます。
          </p>
        </template>
        <AppButton
          v-if="canLeave"
          variant="danger"
          label="グループから抜ける"
          @click="openSheet({ kind: 'leave' })"
        />
        <p v-else class="text-center text-caption text-ink-muted">
          オーナーがあなただけなので、抜けるにはほかのメンバーにオーナーを引き継いでください。
        </p>
        <!-- PC のログアウトはサイドバーにある。スマホはここに置く(キャンバス C4)。 -->
        <button
          type="button"
          :disabled="signingOut"
          :aria-busy="signingOut || undefined"
          class="group mt-4 inline-flex min-h-touch items-center justify-center gap-2 self-center text-title focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:text-ink-muted lg:hidden"
          @click="signOut"
        >
          <NavIcon name="logout" />
          <span class="underline underline-offset-4">{{
            signingOut ? "ログアウトしています…" : "ログアウト"
          }}</span>
        </button>
      </section>
    </div>
  </main>

  <AppBottomSheet
    v-model:open="sheetOpen"
    :view="sheet?.kind"
    :title-en="confirm?.titleEn ?? 'MEMBER'"
    :title="confirm?.title ?? (sheet?.kind === 'menu' ? `${nameOf(sheet.member)}さん` : '')"
  >
    <template v-if="sheet?.kind === 'menu'">
      <AppButton
        variant="secondary"
        label="オーナーを引き継ぐ"
        @click="openSheet({ kind: 'transfer', member: sheet.member })"
      />
      <AppButton
        variant="danger"
        label="グループから外す"
        @click="openSheet({ kind: 'remove', member: sheet.member })"
      />
    </template>
    <template v-else-if="confirm">
      <p class="text-body">{{ confirm.body }}</p>
      <AppButton
        variant="danger"
        :label="confirm.label"
        :busy="working"
        :busy-label="confirm.busyLabel"
        @click="runConfirm"
      />
    </template>
    <!-- 戻せない操作の確かめは、押し間違えないよう「キャンセル」にフォーカスを置いて開く(screen-rules §9)。 -->
    <AppButton
      variant="secondary"
      label="キャンセル"
      :autofocus="confirm !== null"
      @click="sheetOpen = false"
    />
  </AppBottomSheet>
</template>
