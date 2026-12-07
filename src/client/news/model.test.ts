import { describe, expect, it } from "vite-plus/test";
import type { NewsPerson, NewsRequest } from "../../shared/news";
import { DAY_MS } from "../../shared/time";
import { groupNews, newsItems, newsStatus, newsTitle } from "./model";

const NOW = Date.UTC(2026, 11, 7, 3);
const me: NewsPerson = { name: "ゆう", avatar: "sky", isMe: true };
const tatsu: NewsPerson = { name: "たつ", avatar: "pink", isMe: false };
const hana: NewsPerson = { name: "はな", avatar: "orange", isMe: false };

const item = (name: string, buyer: NewsPerson | null = null) => ({
  id: name,
  name,
  quantity: 1,
  unit: "個" as const,
  bought: buyer !== null,
  buyer,
  purchasedAt: buyer ? NOW : null,
});

const news = (change: Partial<NewsRequest> = {}): NewsRequest => ({
  id: "r",
  from: tatsu,
  to: null,
  accepted: null,
  message: null,
  items: [item("牛乳"), item("卵"), item("豆腐")],
  createdAt: NOW,
  acceptedAt: null,
  doneAt: null,
  thankedAt: null,
  canAccept: false,
  canThank: false,
  forYou: false,
  ...change,
});

describe("おしらせの文言", () => {
  it("見出しは、見ている人から見た向きで書く", () => {
    expect(newsTitle(news())).toBe("たつさんから");
    expect(newsTitle(news({ to: me }))).toBe("たつさんから");
    expect(newsTitle(news({ to: hana }))).toBe("たつさんからはなさんへ");
    expect(newsTitle(news({ from: me }))).toBe("みんなへ");
    expect(newsTitle(news({ from: me, to: hana }))).toBe("はなさんへ");
    const left = { name: "抜けたメンバー", avatar: null, isMe: false };
    expect(newsTitle(news({ from: left }))).toBe("抜けたメンバーから");
  });

  it("品目は2つまで並べる", () => {
    expect(newsItems(news())).toEqual({ names: "牛乳・卵", rest: "ほか1品" });
    expect(newsItems(news({ items: [item("牛乳"), item("卵")] })).rest).toBe("");
  });

  it("進み具合を書く", () => {
    expect(newsStatus(news())).toBe("まだ誰も引き受けていません");
    expect(newsStatus(news({ accepted: me, items: [item("牛乳", me), item("卵")] }))).toBe(
      "あなたが引き受けました・2品のうち1品を購入",
    );
    const items = [item("牛乳", me), item("卵", hana), item("豆腐", me)];
    expect(newsStatus(news({ doneAt: NOW, items }))).toBe("あなた・はなさんが購入");
    expect(newsStatus(news({ doneAt: NOW, thankedAt: NOW, items }))).toBe(
      "あなた・はなさんが購入・ありがとう",
    );
    expect(newsStatus(news({ doneAt: NOW }))).toBe("買うものに戻っています");
  });
});

describe("groupNews", () => {
  it("やることを上に、終わったものは終わった日ごとに新しい順で分ける", () => {
    const grouped = groupNews([
      news({ id: "todo", forYou: true }),
      news({ id: "open" }),
      news({ id: "old", doneAt: NOW - DAY_MS }),
      news({ id: "early", doneAt: NOW - 1 }),
      news({ id: "late", doneAt: NOW }),
    ]);
    expect(grouped.forYou.map(({ id }) => id)).toEqual(["todo"]);
    expect(grouped.open.map(({ id }) => id)).toEqual(["open"]);
    expect(grouped.days.map((day) => day.news.map(({ id }) => id))).toEqual([
      ["late", "early"],
      ["old"],
    ]);
  });
});
