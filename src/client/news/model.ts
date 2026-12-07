import type { NewsPerson, NewsRequest } from "../../shared/news";
import { jstDayStart } from "../../shared/time";

/** おしらせの見せ方(docs/specs/news.md)。 */

export const personLabel = (person: NewsPerson) =>
  person.isMe ? "あなた" : person.avatar ? `${person.name}さん` : person.name;

/** 1件の見出し。「たつさんから」「ゆうさんへ」「みんなへ」、ほかの人どうしなら「たつさんからゆうさんへ」。 */
export function newsTitle({ from, to }: NewsRequest): string {
  const target = to ? personLabel(to) : "みんな";
  if (from.isMe) {
    return `${target}へ`;
  }
  return to && !to.isMe ? `${personLabel(from)}から${target}へ` : `${personLabel(from)}から`;
}

/** 品目の名前を2つまで並べ、残りは「ほか◯品」にする(通知の文言と同じ形)。 */
export function newsItems({ items }: NewsRequest) {
  const shown = items.slice(0, 2).map((item) => item.name);
  const rest = items.length - shown.length;
  return { names: shown.join("・"), rest: rest > 0 ? `ほか${rest}品` : "" };
}

/** 買った人を、重ならないように並べる。 */
export function newsBuyers({ items }: NewsRequest): string {
  return [...new Set(items.flatMap((item) => (item.buyer ? [personLabel(item.buyer)] : [])))].join(
    "・",
  );
}

/** いまどこまで進んだか。 */
export function newsStatus(news: NewsRequest): string {
  if (news.doneAt !== null) {
    // 全部買った後に、全部を買うものへ戻したときは、買った人がいない。
    const buyers = newsBuyers(news);
    return `${buyers ? `${buyers}が購入` : "買うものに戻っています"}${news.thankedAt === null ? "" : "・ありがとう"}`;
  }
  const bought = news.items.filter((item) => item.bought).length;
  const progress = bought > 0 ? `・${news.items.length}品のうち${bought}品を購入` : "";
  return `${news.accepted ? `${personLabel(news.accepted)}が引き受けました` : "まだ誰も引き受けていません"}${progress}`;
}

/** あなたへ・進んでいる依頼・終わった依頼(終わった日ごと、新しい順)に分ける。 */
export function groupNews(requests: ReadonlyArray<NewsRequest>) {
  const rest = requests.filter((news) => !news.forYou);
  const days = new Map<number, Array<NewsRequest>>();
  const finished = rest
    .flatMap((news) => (news.doneAt === null ? [] : [{ news, doneAt: news.doneAt }]))
    .sort((a, b) => b.doneAt - a.doneAt);
  for (const { news, doneAt } of finished) {
    const day = jstDayStart(doneAt);
    days.set(day, [...(days.get(day) ?? []), news]);
  }
  return {
    forYou: requests.filter((news) => news.forYou),
    open: rest.filter((news) => news.doneAt === null),
    days: [...days].map(([dayStart, news]) => ({ dayStart, news })),
  };
}
