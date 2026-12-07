import type { Item } from "./items";

// ほかのメンバーへの反映(F-3.10。設計 §7)。トピックの形と流す内容を、サーバーと画面で共有する。

/** グループのトピック。メンバーを外す・抜けるたびに liveEpoch が上がり、古いトピックには流さなくなる(設計 §7.1)。 */
export function groupTopic(groupId: string, liveEpoch: number): string {
  return `group:${groupId}:${liveEpoch}`;
}

/** groupTopic の逆。形が違えば null。 */
export function parseGroupTopic(topic: string): { groupId: string; liveEpoch: number } | null {
  const match = /^group:([^:]+):(0|[1-9]\d{0,8})$/.exec(topic);
  return match ? { groupId: match[1], liveEpoch: Number(match[2]) } : null;
}

/**
 * トピックに流す内容(設計 §7.2)。
 * - items: 変わった品目の行そのもの。消したなら deleted_at 入りの行。clientId は操作した画面の id で、その画面は自分の通知を無視する。
 * - stores: 売り場が変わった。受けた画面は読み直す。
 * - requests: 依頼が増えた・引き受けられた・全部買われた。受けた画面は読み直す(docs/specs/web-push.md)。
 * - dinner: 今日の夕飯が決まった・やめた・聞かれた・答えられた。受けた画面は読み直す(docs/specs/dinner.md)。
 * - members: メンバーが外れた・抜けた。古いトピックに新しい liveEpoch を流し、残るメンバーの画面は購読し直す。
 */
export type LiveEvent =
  | { type: "items"; items: Array<Item>; clientId: string | null }
  | { type: "stores" }
  | { type: "requests" }
  | { type: "dinner" }
  | { type: "members"; liveEpoch: number };

/** 画面が品目の API に付ける、画面(タブ)ごとの id の見出し。 */
export const LIVE_CLIENT_HEADER = "x-live-client";
