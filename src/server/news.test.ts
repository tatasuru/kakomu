import { memberTable } from "@auth-schema";
import { and, db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DAY_MS } from "../shared/time";
import { deleteItem } from "./items";
import { newsCount, newsRequests } from "./news";
import { acceptRequest, thankRequest } from "./requestReplies";
import { NOW } from "./testing/itemRows";
import { buy, idOf, item, resetRequestRows, send } from "./testing/requestRows";

vi.mock("./push", () => ({ sendToUser: vi.fn(async () => ({ sent: 1, removed: 0, failed: 0 })) }));
vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

beforeEach(resetRequestRows);

/** 一覧の「あなたへ」の数。タブの数字と必ず合うことも確かめる。 */
async function forYou(userId: string, now = NOW) {
  const listed = (await newsRequests("home", userId, now)).filter((news) => news.forYou).length;
  expect(await newsCount("home", userId, now)).toBe(listed);
  return listed;
}

describe("おしらせ", () => {
  it("頼む・引き受ける・全部買う・ありがとうを1件にまとめ、やることがある人にだけ数える", async () => {
    const ids = [await item("牛乳"), await item("卵")];
    const id = idOf(await send(ids, null, "帰りに"));
    expect([await forYou("tatsu"), await forYou("yu"), await forYou("mi")]).toEqual([0, 1, 1]);

    await acceptRequest("home", "yu", id, NOW + 1);
    expect([await forYou("tatsu"), await forYou("yu"), await forYou("mi")]).toEqual([0, 0, 0]);

    await buy("yu", ids[0], NOW + 2);
    await buy("yu", ids[1], NOW + 3);
    expect([await forYou("tatsu"), await forYou("yu")]).toEqual([1, 0]);

    await thankRequest("home", "tatsu", id, NOW + 4);
    expect(await forYou("tatsu")).toBe(0);

    const news = await newsRequests("home", "yu", NOW);
    expect(news).toHaveLength(1);
    expect(news[0]).toMatchObject({
      id,
      from: { name: "たつ", isMe: false },
      to: null,
      accepted: { name: "ゆう", isMe: true },
      message: "帰りに",
      acceptedAt: NOW + 1,
      doneAt: NOW + 3,
      thankedAt: NOW + 4,
      items: [
        { name: "牛乳", bought: true, buyer: { name: "ゆう" }, purchasedAt: NOW + 2 },
        { name: "卵", bought: true, buyer: { name: "ゆう" }, purchasedAt: NOW + 3 },
      ],
    });
  });

  it("宛先が1人の依頼は、その人にだけ数える。ほかの人の一覧にも出る", async () => {
    await send([await item("牛乳")], "yu");
    expect([await forYou("yu"), await forYou("mi")]).toEqual([1, 0]);
    expect(await newsRequests("home", "mi", NOW)).toHaveLength(1);
  });

  it("ありがとうは、次の日には数えないが、まだ送れる", async () => {
    const ids = [await item("牛乳")];
    await send(ids);
    await buy("yu", ids[0]);
    expect(await forYou("tatsu", NOW + DAY_MS)).toBe(0);
    expect((await newsRequests("home", "tatsu", NOW + DAY_MS))[0].canThank).toBe(true);
  });

  it("自分で買った依頼は、ありがとうを送れない", async () => {
    const ids = [await item("牛乳")];
    await send(ids);
    await buy("tatsu", ids[0]);
    expect(await forYou("tatsu")).toBe(0);
    expect((await newsRequests("home", "tatsu", NOW))[0].canThank).toBe(false);
  });

  it("品目が残っていない依頼は出さない", async () => {
    const ids = [await item("牛乳")];
    await send(ids);
    await deleteItem("home", ids[0], NOW);
    expect(await newsRequests("home", "yu", NOW)).toEqual([]);
    expect(await forYou("yu")).toBe(0);
  });

  it("ほかのグループの依頼は、id を渡しても返さない", async () => {
    const id = idOf(await send([await item("牛乳")]));
    expect(await newsRequests("others", "other", NOW)).toEqual([]);
    expect(await newsRequests("others", "other", NOW, id)).toEqual([]);
    expect(await newsCount("others", "other", NOW)).toBe(0);
    expect(await newsRequests("home", "yu", NOW, id)).toHaveLength(1);
  });

  it("抜けた人は「抜けたメンバー」と出す", async () => {
    await send([await item("牛乳")]);
    await db
      .delete(memberTable)
      .where(and(eq(memberTable.organizationId, "home"), eq(memberTable.userId, "tatsu")));
    expect((await newsRequests("home", "yu", NOW))[0].from).toEqual({
      name: "抜けたメンバー",
      avatar: null,
      isMe: false,
    });
  });
});
