import type { Item } from "../../shared/items";
import type { ListRequest } from "../../shared/requests";

/**
 * リストの画面での依頼の見せ方(docs/specs/web-push.md の「画面」)。
 */

/** 頼まれた品目の印。「たつさんから」、引き受けた人がいれば「たつさんから・ゆうさんが引き受け」。 */
export function requestLabel(request: ListRequest): string {
  const from = `${request.fromName}さんから`;
  return request.acceptedName ? `${from}・${request.acceptedName}さんが引き受け` : from;
}

/** 品目の id から印への対応。印を出すのは買うものの行だけで、全部買われた依頼には出さない。 */
export function requestLabels(
  items: ReadonlyArray<Item>,
  requests: ReadonlyArray<ListRequest>,
): Map<string, string> {
  const open = new Map(requests.flatMap((r) => (r.done ? [] : [[r.id, requestLabel(r)] as const])));
  const labels = new Map<string, string>();
  for (const item of items) {
    const label = item.status === "to_buy" && item.requestId ? open.get(item.requestId) : undefined;
    if (label) {
      labels.set(item.id, label);
    }
  }
  return labels;
}

/** 通知から開いたときの帯の文言。 */
export function bannerMessage(request: ListRequest): string {
  if (request.done) {
    return request.doneName
      ? `${request.doneName}さんが全部買いました`
      : "頼んだ品目は全部買われました";
  }
  const head = request.mine
    ? `${request.toName ? `${request.toName}さん` : "みんな"}に${request.itemCount}品を依頼中`
    : `${request.fromName}さんから${request.itemCount}品の依頼`;
  return request.acceptedName ? `${head}・${request.acceptedName}さんが引き受け` : head;
}

/** 送れたときのトースト。「ゆうさんに頼みました」「みんなに頼みました」。 */
export function sentMessage(toName: string | null): string {
  return `${toName ? `${toName}さん` : "みんな"}に頼みました`;
}
