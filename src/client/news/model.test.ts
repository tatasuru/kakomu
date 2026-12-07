import { describe, expect, it } from "vite-plus/test";
import type { NewsDinner, NewsPerson, NewsRequest } from "../../shared/news";
import { DAY_MS, jstDayStart } from "../../shared/time";
import { dinnerStatus, groupNews, newsItems, newsStatus, newsTitle } from "./model";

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

const dinner = (change: Partial<NewsDinner> = {}): NewsDinner => ({
  dayStart: jstDayStart(NOW),
  today: true,
  from: tatsu,
  dishNames: ["カレー", "唐揚げ"],
  votes: [],
  decided: null,
  ...change,
});
const pastDinner = (days: number) =>
  dinner({ today: false, dayStart: jstDayStart(NOW - days * DAY_MS) });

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

describe("dinnerStatus", () => {
  it("決まった料理か、決まっていないことを書く", () => {
    expect(dinnerStatus(dinner({ decided: "唐揚げ" }))).toBe("夕飯は唐揚げ");
    expect(dinnerStatus(dinner())).toBe("夕飯はまだ決まっていません");
    expect(dinnerStatus(pastDinner(1))).toBe("夕飯は決まりませんでした");
  });
});

describe("groupNews", () => {
  it("今日の夕飯は別に出し、前の日の夕飯は、終わった依頼と同じ日にまとめる", () => {
    const tonight = dinner();
    const grouped = groupNews(
      [news({ id: "old", doneAt: NOW - 2 * DAY_MS })],
      [tonight, pastDinner(1), pastDinner(2), pastDinner(3)],
    );
    expect(grouped.tonight).toBe(tonight);
    expect(grouped.days.map((day) => [day.dinner !== undefined, day.news.length])).toEqual([
      [true, 0],
      [true, 1],
      [true, 0],
    ]);
  });

  it("やることを上に、終わったものは終わった日ごとに新しい順で分ける", () => {
    const grouped = groupNews(
      [
        news({ id: "todo", forYou: true }),
        news({ id: "open" }),
        news({ id: "old", doneAt: NOW - DAY_MS }),
        news({ id: "early", doneAt: NOW - 1 }),
        news({ id: "late", doneAt: NOW }),
      ],
      [],
    );
    expect(grouped.forYou.map(({ id }) => id)).toEqual(["todo"]);
    expect(grouped.open.map(({ id }) => id)).toEqual(["open"]);
    expect(grouped.days.map((day) => day.news.map(({ id }) => id))).toEqual([
      ["late", "early"],
      ["old"],
    ]);
  });
});
