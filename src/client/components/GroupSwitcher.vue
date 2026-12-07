<script setup lang="ts">
import { Link, useShared } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed, ref, useId, useTemplateRef } from "vue";
import { groupHome } from "../../shared/home";
import { MAX_GROUPS_PER_USER } from "../../shared/myGroups";
import { authClient } from "../auth";
import { DROPDOWN_GAP_PX, DROPDOWN_MOTION_CLASS } from "../dropdownStyles";
import { focusInitial, focusLost } from "../focus";
import AppBottomSheet from "./AppBottomSheet.vue";
import AppIcon from "./AppIcon.vue";
import AvatarStack from "./AvatarStack.vue";

// グループの切り替え(F-2.7)。PC はサイドバーの上のチップから下に開く一覧(キャンバス D1)、
// スマホはリストの帯のチップからボトムシート(キャンバス B1)。一覧は loader が shared に入れる(src/server/page.ts)。
const props = defineProps<{ groupId: string; variant: "sidebar" | "band" }>();

const shared = useShared();
const groups = computed(() => shared.myGroups ?? []);
const current = computed(() => groups.value.find((group) => group.id === props.groupId));
const left = computed(() => MAX_GROUPS_PER_USER - groups.value.length);
const membersHref = computed(() =>
  routeUrl("/g/[groupId]/members", { params: { groupId: props.groupId } }),
);

/** スマホのチップはリストの帯にだけあるので、切り替えてもリストのまま。名前が替わったのを、その場で確かめられる。 */
const groupHref = (groupId: string) =>
  props.variant === "band" ? routeUrl("/g/[groupId]", { params: { groupId } }) : groupHome(groupId);

const popoverId = useId();
const popover = useTemplateRef<HTMLElement>("popover");
const chip = useTemplateRef<HTMLElement>("chip");
const sheetOpen = ref(false);
const popoverOpen = ref(false);

// popover は最上位の層に出るので、開く直前にチップの位置を測り、その真下に置く。
function placeBelowChip(event: Event) {
  const { newState } = event as ToggleEvent;
  popoverOpen.value = newState === "open";
  const rect = chip.value?.getBoundingClientRect();
  if (newState === "open" && rect && popover.value) {
    popover.value.style.top = `${rect.bottom + DROPDOWN_GAP_PX}px`;
    popover.value.style.left = `${rect.left}px`;
  }
}

// 開いたら中の最初の項目へフォーカスを移し、外側を押して閉じたらチップへ戻す。PC の品目の「…」のメニューと同じ。
// Esc で閉じたときは、ブラウザがチップへ戻す。
function moveFocus(event: Event) {
  const { newState } = event as ToggleEvent;
  if (newState === "open" && popover.value) {
    focusInitial(popover.value);
  } else if (newState === "closed" && popover.value && focusLost(popover.value)) {
    chip.value?.focus();
  }
}

function close() {
  if (props.variant === "sidebar") {
    popover.value?.hidePopover();
  }
  sheetOpen.value = false;
}

// 選んだグループを、セッションのアクティブなグループにする。`/` の行き先になる(設計 §3)。
// 画面の移動はリンクがするので、待たない。失敗しても `/` の行き先が前のままになるだけ。
function pick(groupId: string) {
  close();
  if (groupId !== props.groupId) {
    void authClient.organization.setActive({ organizationId: groupId });
  }
}

const roleLabel = (role: "owner" | "member") => (role === "owner" ? "オーナー" : "メンバー");
// チップはメンバーの顔ぶれを絵で見せる。読み上げには名前と人数を文字で渡す。
const chipLabel = computed(
  () =>
    `グループを切り替える(いまは${current.value?.name ?? ""}・${current.value?.avatars.length ?? 0}人)`,
);

// 一覧を入れる箱。PC は popover の div、スマホは AppBottomSheet。中身は同じ。
const container = computed(() =>
  props.variant === "sidebar"
    ? {
        is: "div",
        attrs: {
          id: popoverId,
          popover: "auto",
          onBeforetoggle: placeBelowChip,
          onToggle: moveFocus,
          class: [
            "fixed inset-auto m-0 flex w-84 flex-col gap-3 rounded-card border-control border-ink bg-surface p-4 text-ink not-open:hidden",
            DROPDOWN_MOTION_CLASS,
          ],
        },
      }
    : {
        is: AppBottomSheet,
        attrs: {
          open: sheetOpen.value,
          "onUpdate:open": (open: boolean) => {
            sheetOpen.value = open;
          },
          title: "グループを切り替える",
          titleEn: "GROUPS",
        },
      },
);
</script>

<template>
  <button
    v-if="variant === 'sidebar'"
    ref="chip"
    type="button"
    :popovertarget="popoverId"
    :aria-label="chipLabel"
    class="flex min-h-input w-full items-center gap-2 rounded-pill bg-surface pr-6 pl-4 text-left text-title text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse"
  >
    <AvatarStack v-if="current" :avatars="current.avatars" />
    <span class="min-w-0 flex-1 truncate">{{ current?.name }}</span>
    <AppIcon
      name="chevron-down"
      :size="16"
      class="transition-transform duration-200"
      :class="{ 'rotate-180': popoverOpen }"
    />
  </button>
  <button
    v-else
    type="button"
    aria-haspopup="dialog"
    :aria-label="chipLabel"
    class="inline-flex min-h-touch max-w-full items-center gap-2 rounded-pill bg-surface pr-4 pl-2.5 text-title text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    @click="sheetOpen = true"
  >
    <AvatarStack v-if="current" :avatars="current.avatars" />
    <span class="truncate">{{ current?.name }}</span>
    <AppIcon name="chevron-down" :size="16" />
  </button>

  <component :is="container.is" ref="popover" v-bind="container.attrs">
    <p class="flex items-baseline justify-between">
      <span v-if="variant === 'sidebar'" class="text-label-en">GROUPS</span>
      <span class="ml-auto font-display text-title">
        {{ groups.length }} / {{ MAX_GROUPS_PER_USER }}
      </span>
    </p>
    <ul class="rounded-card" :class="{ 'bg-surface px-4': variant === 'band' }">
      <li v-for="group in groups" :key="group.id" class="border-line not-last:border-b">
        <!-- スマホは <ul> が白いカードで、左右に px-4 を持つ。行を -mx-4 px-4 でカードの幅まで広げ、
             フォーカスの枠がカードの形(rounded-card)に重なるようにする。中に寄った枠にしない。 -->
        <Link
          :href="groupHref(group.id)"
          class="flex min-h-row items-center gap-3 rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          :class="{ '-mx-4 px-4': variant === 'band' }"
          @click="pick(group.id)"
        >
          <AvatarStack :avatars="group.avatars" />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-item">{{ group.name }}</span>
            <span class="text-caption text-ink-muted">
              {{ roleLabel(group.role) }}・{{ group.avatars.length }}人
            </span>
          </span>
          <span
            v-if="group.id === groupId"
            class="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-pink"
          >
            <AppIcon name="check" :size="16" />
            <span class="sr-only">いま開いているグループ</span>
          </span>
        </Link>
      </li>
    </ul>
    <Link
      v-if="left > 0"
      :href="routeUrl('/groups/new')"
      class="flex min-h-touch items-center justify-center gap-2 rounded-pill bg-ink px-6 text-title text-ink-inverse focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      @click="close"
    >
      <AppIcon name="plus" :size="16" />
      グループを追加する(あと{{ left }}つ)
    </Link>
    <p v-else class="rounded-card bg-surface p-4 text-body">
      グループは{{
        MAX_GROUPS_PER_USER
      }}つまでです。追加するには、どれかのグループから抜けてください。
    </p>
    <Link
      v-if="variant === 'band'"
      :href="membersHref"
      class="flex min-h-input items-center justify-center rounded-pill border-control border-ink px-6 text-title text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      @click="close"
    >
      「{{ current?.name }}」のメンバー
    </Link>
  </component>
</template>
