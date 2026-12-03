<script setup lang="ts">
import { Link } from "@void/vue";
import { routeUrl } from "void/routes";
import { NAV_DESTINATIONS } from "../nav";
import { useSignOut } from "../signOut";
import BrandLogo from "./BrandLogo.vue";
import GroupSwitcher from "./GroupSwitcher.vue";
import NavIcon from "./NavIcon.vue";

defineProps<{ groupId: string }>();

const { signingOut, signOut } = useSignOut();
</script>

<!-- PC の左のサイドバー。デザインシステムに部品がないので、組み方はキャンバス D1、値はトークンから取る(screen-rules §0.5)。
     選ばれている行き先の地(ink-raised)は ink との差が 1.25:1 しかない。文字の色と太さ、だんごの色で塗ったアイコンでも示す
     (screen-rules §6)。行き先はアイコンと英字で示し、和文は読み上げの名前にだけ残す。 -->
<template>
  <aside
    class="sticky top-0 flex h-dvh w-62 shrink-0 flex-col gap-6 overflow-y-auto overscroll-none bg-ink px-4 py-6"
  >
    <Link
      :href="routeUrl('/g/[groupId]', { params: { groupId } })"
      class="self-start rounded-card px-2 py-1 text-ink-inverse focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse"
    >
      <BrandLogo />
    </Link>

    <GroupSwitcher :group-id="groupId" variant="sidebar" />

    <nav aria-label="メインメニュー">
      <ul class="flex flex-col gap-1">
        <li v-for="dest in NAV_DESTINATIONS" :key="dest.key">
          <Link
            :href="dest.href(groupId)"
            :active-match="dest.match"
            class="group flex min-h-input items-center gap-3 rounded-card px-4 text-ink-on-dark-muted hover:bg-ink-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse data-void-active:bg-ink-raised data-void-active:text-ink-inverse"
          >
            <NavIcon :name="dest.key" />
            <span class="text-label-en font-semibold group-data-void-active:font-extrabold">
              {{ dest.en }}
            </span>
            <span class="sr-only">{{ dest.ja }}</span>
          </Link>
        </li>
      </ul>
    </nav>

    <!-- キャンバス D1・E4・E5 のサイドバーの下端の区切り。設定のリンクとログアウト。 -->
    <div class="mt-auto flex flex-col gap-1 border-t border-ink-raised pt-4">
      <Link
        :href="routeUrl('/g/[groupId]/members', { params: { groupId } })"
        class="group flex min-h-touch items-center gap-3 rounded-card px-4 text-ink-on-dark-muted hover:bg-ink-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse data-void-active:bg-ink-raised data-void-active:text-ink-inverse"
      >
        <NavIcon name="members" />
        <span class="text-label-en font-semibold group-data-void-active:font-extrabold"
          >MEMBERS</span
        >
        <span class="sr-only">メンバー・グループの設定</span>
      </Link>
      <Link
        :href="routeUrl('/g/[groupId]/stores', { params: { groupId } })"
        class="group flex min-h-touch items-center gap-3 rounded-card px-4 text-ink-on-dark-muted hover:bg-ink-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse data-void-active:bg-ink-raised data-void-active:text-ink-inverse"
      >
        <NavIcon name="stores" />
        <span class="text-label-en font-semibold group-data-void-active:font-extrabold"
          >STORES</span
        >
        <span class="sr-only">売り場の編集</span>
      </Link>
      <button
        type="button"
        :disabled="signingOut"
        :aria-busy="signingOut || undefined"
        class="flex min-h-touch w-full items-center rounded-card px-4 text-title text-ink-on-dark-muted hover:bg-ink-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse"
        @click="signOut"
      >
        {{ signingOut ? "ログアウトしています…" : "ログアウト" }}
      </button>
    </div>
  </aside>
</template>
