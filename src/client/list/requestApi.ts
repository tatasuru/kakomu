import { fetch } from "../navCache";
import { LIVE_CLIENT_HEADER } from "../../shared/live";
import type { CreateRequest } from "../../shared/schemas";

/**
 * 依頼の API(routes/api/g/[groupId]/requests/)。断られたら FetchError、通信が切れたら TypeError を投げる。
 * clientId は品目の API と同じく、自分の操作の通知を見分けるのに使う。
 */
export function requestApi(groupId: string, clientId: string) {
  const headers = { [LIVE_CLIENT_HEADER]: clientId };
  const reply = (requestId: string) => ({
    method: "POST" as const,
    params: { groupId, requestId },
  });
  return {
    send: (body: CreateRequest) =>
      fetch("/api/g/[groupId]/requests", { method: "POST", params: { groupId }, headers, body }),
    cancel: (requestId: string, removeItems: boolean) =>
      fetch("/api/g/[groupId]/requests/[requestId]/cancel", {
        ...reply(requestId),
        headers,
        body: { removeItems },
      }),
    accept: (requestId: string) =>
      fetch("/api/g/[groupId]/requests/[requestId]/accept", reply(requestId)),
    thank: (requestId: string) =>
      fetch("/api/g/[groupId]/requests/[requestId]/thanks", reply(requestId)),
  };
}

export type RequestApi = ReturnType<typeof requestApi>;
