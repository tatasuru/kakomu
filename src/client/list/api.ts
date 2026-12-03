import { fetch } from "void/client";
import type { ListApi } from "./state";

/** 品目の API(routes/api/g/[groupId]/items/)。断られたら FetchError、通信が切れたら TypeError を投げる。 */
export function itemsApi(groupId: string): ListApi {
  const item = (itemId: string) => ({ params: { groupId, itemId } });
  return {
    add: async (body) =>
      (await fetch("/api/g/[groupId]/items", { method: "POST", params: { groupId }, body })).item,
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
