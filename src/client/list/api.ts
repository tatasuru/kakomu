import { fetch } from "void/client";
import { LIVE_CLIENT_HEADER } from "../../shared/live";
import type { ListApi } from "./state";

/**
 * 品目の API(routes/api/g/[groupId]/items/)。断られたら FetchError、通信が切れたら TypeError を投げる。
 * clientId は画面ごとの id。サーバーが通知に入れ、この画面は自分の操作の通知を無視する(設計 §7.2)。
 * 通知を受けない画面(履歴)は渡さない。
 */
export function itemsApi(groupId: string, clientId?: string): ListApi {
  const headers: Record<string, string> = clientId ? { [LIVE_CLIENT_HEADER]: clientId } : {};
  const item = (itemId: string) => ({ params: { groupId, itemId }, headers });
  return {
    add: async (body) =>
      (
        await fetch("/api/g/[groupId]/items", {
          method: "POST",
          params: { groupId },
          headers,
          body,
        })
      ).item,
    update: async (itemId, body) =>
      (await fetch("/api/g/[groupId]/items/[itemId]", { method: "PATCH", ...item(itemId), body }))
        .item,
    remove: async (itemId) =>
      (await fetch("/api/g/[groupId]/items/[itemId]", { method: "DELETE", ...item(itemId) })).item,
    restore: async (itemId) =>
      (await fetch("/api/g/[groupId]/items/[itemId]/restore", { method: "POST", ...item(itemId) }))
        .item,
  };
}
