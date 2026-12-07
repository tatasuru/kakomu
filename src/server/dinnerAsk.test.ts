import { memberTable } from "@auth-schema";
import { dinnerAskTable, dinnerNoticeTable, dinnerVoteTable } from "@schema";
import { and, db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { nameKey } from "../shared/normalize";
import { announceDinner, askDinner, dinnerAsk, dinnerWaiting, voteDinner } from "./dinnerAsk";
import { deleteGroup } from "./groups";
import { newsDinners } from "./newsDinners";
import { purgeOld } from "./purge";
import { sendToUser } from "./push";
import { TOMORROW, decide, drop } from "./testing/dinnerRows";
import { insertMember, insertUser } from "./testing/groupRows";
import { HOUR, NOW, resetItemRows } from "./testing/itemRows";
import { published } from "./testing/live";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);
vi.mock("./push", () => ({ sendToUser: vi.fn() }));

const DISHES = ["カレー", "餃子", "焼き魚"].map((dishName) => ({ dishName, servings: 3 }));
const ask = (userId = "tatsu", now = NOW) => askDinner("home", userId, DISHES, now);
const vote = (userId: string, dishName: string, now = NOW) =>
  voteDinner("home", userId, nameKey(dishName), now);
const waiting = (userId: string, now = NOW) => dinnerWaiting("home", userId, now);

const rows = () =>
  Promise.all(
    [dinnerAskTable, dinnerVoteTable, dinnerNoticeTable].map((table) => db.$count(table)),
  );

/** 前に見てから送った通知。[宛先, 本文] */
function sent() {
  const calls = vi.mocked(sendToUser).mock.calls.map(([to, { body }]) => [to, body]);
  vi.mocked(sendToUser).mockClear();
  return calls.sort(([a], [b]) => a.localeCompare(b));
}

beforeEach(async () => {
  await resetItemRows();
  for (const [userId, name] of [
    ["yu", "ゆう"],
    ["hana", "はな"],
  ]) {
    await insertUser(userId);
    await insertMember("home", userId, "member");
    await db.update(memberTable).set({ displayName: name }).where(eq(memberTable.userId, userId));
  }
  published.length = 0;
  vi.mocked(sendToUser).mockClear();
});

describe("askDinner", () => {
  it("聞いた人以外の全員に通知し、料理・食材を開く", async () => {
    expect(await ask()).toEqual({ asked: true });

    expect(vi.mocked(sendToUser).mock.calls[0]?.[1].url).toBe("/g/home/dish");
    const body = "今日の夕飯、どれがいい？ カレー・餃子・焼き魚";
    expect(sent()).toEqual([
      ["hana", body],
      ["yu", body],
    ]);
    expect(published).toMatchObject([{ data: { type: "dinner" } }]);
  });

  it("2人が同時に聞いても1回だけ。次の日はまた聞ける", async () => {
    const results = await Promise.all([ask("tatsu"), ask("yu")]);

    expect(results.filter((result) => result.asked)).toHaveLength(1);
    expect(sent()).toHaveLength(2);
    expect(await ask("tatsu", TOMORROW)).toEqual({ asked: true });
  });

  it("もう決まっていれば聞かない", async () => {
    await decide("カレー");

    expect(await ask()).toEqual({ asked: false });
    expect(sent()).toEqual([]);
  });
});

describe("voteDinner", () => {
  it("答えると、聞いた人にだけ通知する。選び直しでは送らず、上書きする", async () => {
    await ask();
    sent();

    expect(await vote("yu", "カレー")).toEqual({ voted: true });
    expect(sent()).toEqual([["tatsu", "カレーが食べたい"]]);
    expect(await vote("yu", "餃子", NOW + HOUR)).toEqual({ voted: true });
    expect(sent()).toEqual([]);
    expect(await dinnerAsk("home", "yu", NOW)).toMatchObject({
      mine: false,
      votes: [{ name: "ゆう", dishKey: nameKey("餃子"), mine: true }],
    });
  });

  it("聞かれていない料理、聞いた本人、決まった後、次の日は受け付けない", async () => {
    expect(await vote("yu", "カレー")).toEqual({ voted: false });
    await ask();
    expect(await vote("yu", "寿司")).toEqual({ voted: false });
    expect(await vote("tatsu", "カレー")).toEqual({ voted: false });
    expect(await vote("yu", "カレー", TOMORROW)).toEqual({ voted: false });
    await vote("yu", "カレー");
    await decide("餃子");
    expect(await vote("yu", "餃子")).toEqual({ voted: false });
    expect(await vote("hana", "餃子")).toEqual({ voted: false });
  });

  it("ほかのグループの質問には答えられず、見えない", async () => {
    await ask();

    expect(await voteDinner("others", "other", nameKey("カレー"), NOW)).toEqual({ voted: false });
    expect(await dinnerAsk("others", "other", NOW)).toBeNull();
  });

  it("抜けた人の返事は出さない", async () => {
    await ask();
    await vote("yu", "カレー");
    await db
      .delete(memberTable)
      .where(and(eq(memberTable.organizationId, "home"), eq(memberTable.userId, "yu")));

    expect((await dinnerAsk("home", "tatsu", NOW))?.votes).toEqual([]);
  });
});

describe("dinnerWaiting", () => {
  it("答えていない人にだけ印を出し、決まったら全員から消す", async () => {
    expect(await waiting("yu")).toBe(false);
    await ask();
    expect(await Promise.all(["tatsu", "yu", "hana"].map((id) => waiting(id)))).toEqual([
      false,
      true,
      true,
    ]);
    await vote("yu", "カレー");
    expect(await waiting("yu")).toBe(false);
    expect(await waiting("hana", TOMORROW)).toBe(false);
    await decide("カレー");
    expect(await waiting("hana")).toBe(false);
  });
});

describe("announceDinner", () => {
  it("聞いていない日も、決めた人以外に1回送る。変えたら、次が決まったときに送る", async () => {
    await decide("カレー");
    await Promise.all([announceDinner("home", NOW), announceDinner("home", NOW)]);
    expect(sent()).toEqual([
      ["hana", "今日の夕飯はカレー"],
      ["yu", "今日の夕飯はカレー"],
    ]);

    await drop("カレー", "keep");
    await announceDinner("home", NOW);
    await decide("カレー");
    await announceDinner("home", NOW);
    expect(sent()).toEqual([]);

    await drop("カレー", "keep");
    await decide("餃子");
    await announceDinner("home", NOW);
    expect(sent()).toEqual([
      ["hana", "今日の夕飯は餃子に変わりました"],
      ["yu", "今日の夕飯は餃子に変わりました"],
    ]);
  });

  it("次の日に同じ料理に決めても、新しく決まったと送る", async () => {
    await decide("カレー");
    await announceDinner("home", NOW);
    sent();
    await decide("カレー", TOMORROW);
    await announceDinner("home", TOMORROW);

    expect(sent()).toContainEqual(["yu", "今日の夕飯はカレー"]);
  });

  it("やめただけなら、画面に流すだけで通知しない", async () => {
    await announceDinner("home", NOW);

    expect(sent()).toEqual([]);
    expect(published).toMatchObject([{ data: { type: "dinner" } }]);
  });
});

describe("質問・返事・通知の記録を消す", () => {
  it("30日を過ぎたら消す", async () => {
    await ask();
    await vote("yu", "カレー");
    await decide("カレー");
    await announceDinner("home", NOW);
    await purgeOld(NOW + 30 * 24 * HOUR);
    expect(await rows()).toEqual([1, 1, 1]);
    await purgeOld(NOW + 31 * 24 * HOUR);
    expect(await rows()).toEqual([0, 0, 0]);
  });

  it("グループを消すと消える", async () => {
    await ask();
    await vote("yu", "カレー");
    await decide("カレー");
    await announceDinner("home", NOW);
    await deleteGroup("home");
    expect(await rows()).toEqual([0, 0, 0]);
  });
});

describe("newsDinners", () => {
  it("質問・返事・決まった料理を日ごとに残す。ほかのグループには出さない", async () => {
    await ask();
    await vote("yu", "餃子");
    await decide("餃子");
    await ask("hana", TOMORROW);

    expect(await newsDinners("home", "yu", TOMORROW)).toMatchObject([
      { today: true, from: { name: "はな" }, votes: [], decided: null },
      {
        today: false,
        dishNames: ["カレー", "餃子", "焼き魚"],
        votes: [{ person: { name: "ゆう", isMe: true }, dishName: "餃子" }],
        decided: "餃子",
      },
    ]);
    expect(await newsDinners("others", "other", TOMORROW)).toEqual([]);
  });
});
