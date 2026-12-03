import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { addItem } from "./addItem";
import { addDishItems } from "./dish";
import { deleteItem, restoreItem } from "./items";
import { canSubscribe } from "./live";
import { leaveGroup, removeMember } from "./members";
import { saveStores } from "./stores";
import { insertMember, insertUser } from "./testing/groupRows";
import { NOW, add, itemOf, resetItemRows, update } from "./testing/itemRows";
import { published } from "./testing/live";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

let stores: Awaited<ReturnType<typeof resetItemRows>>;

beforeEach(async () => {
  stores = await resetItemRows();
  await insertUser("hana");
  await insertMember("home", "hana", "member");
});

/** 外す(owner の tatsu が hana を)。 */
const removeHana = () =>
  removeMember({ groupId: "home", ownerUserId: "tatsu", memberId: "home:hana", now: NOW });

describe("購読(onSubscribe)", () => {
  it("メンバーは、今の liveEpoch のトピックだけを購読できる", async () => {
    expect(await canSubscribe("group:home:0", "hana")).toBe(true);
    expect(await canSubscribe("group:home:1", "hana")).toBe(false);
  });

  it("メンバーでない人は、ほかのグループのトピックを購読できない", async () => {
    expect(await canSubscribe("group:home:0", "other")).toBe(false);
    expect(await canSubscribe("group:others:0", "tatsu")).toBe(false);
  });

  it("形の違うトピックは断る", async () => {
    for (const topic of ["group:home", "group:home:01", "home:0", "group:home:0:x"]) {
      expect(await canSubscribe(topic, "hana")).toBe(false);
    }
  });

  it("外された人は、新しい liveEpoch のトピックを購読できない。残るメンバーはできる", async () => {
    await removeHana();
    expect(await canSubscribe("group:home:1", "hana")).toBe(false);
    expect(await canSubscribe("group:home:1", "tatsu")).toBe(true);
    expect(await canSubscribe("group:home:0", "tatsu")).toBe(false);
  });
});

describe("品目の通知", () => {
  it("追加・変更・削除・戻すは、保存した行と画面の id を、今のトピックに流す", async () => {
    const milk = itemOf(
      await addItem({
        groupId: "home",
        userId: "tatsu",
        request: { id: crypto.randomUUID(), name: "牛乳" },
        now: NOW,
        clientId: "tab-a",
      }),
    );
    const bought = itemOf(await update(milk.id, { status: "purchased" }, NOW + 1));
    const deleted = itemOf(await deleteItem("home", milk.id, NOW + 2, "tab-b"));
    const restored = itemOf(await restoreItem("home", milk.id, NOW + 3));

    expect(published).toEqual([
      { topic: "group:home:0", data: { type: "items", items: [milk], clientId: "tab-a" } },
      { topic: "group:home:0", data: { type: "items", items: [bought], clientId: null } },
      { topic: "group:home:0", data: { type: "items", items: [deleted], clientId: "tab-b" } },
      { topic: "group:home:0", data: { type: "items", items: [restored], clientId: null } },
    ]);
    expect(deleted.deletedAt).toBe(NOW + 2);
  });

  it("料理からのまとめた追加は、入れた品目を1つの通知で流す", async () => {
    const result = await addDishItems({
      groupId: "home",
      userId: "tatsu",
      request: {
        id: crypto.randomUUID(),
        dishName: "カレー",
        servings: 2,
        items: [
          {
            id: crypto.randomUUID(),
            name: "にんじん",
            quantity: 1,
            unit: "本",
            storeId: stores.supermarket,
          },
          { id: crypto.randomUUID(), name: "玉ねぎ", quantity: 2, unit: "個", storeId: null },
        ],
      },
      now: NOW,
      clientId: "tab-a",
    });
    if (!result.ok) {
      throw new Error(result.reason);
    }
    expect(published).toEqual([
      {
        topic: "group:home:0",
        data: { type: "items", items: result.items, clientId: "tab-a" },
      },
    ]);
    expect(result.items).toHaveLength(2);
  });

  it("送り直し・断られた操作は流さない", async () => {
    const request = { id: crypto.randomUUID(), name: "牛乳" };
    await addItem({ groupId: "home", userId: "tatsu", request, now: NOW });
    published.length = 0;

    await addItem({ groupId: "home", userId: "tatsu", request, now: NOW });
    await update("no-such-item", { status: "purchased" });
    expect(published).toEqual([]);
  });

  it("メンバーを外した後の変更は、新しいトピックにだけ流す", async () => {
    const milk = itemOf(await add("牛乳"));
    await removeHana();
    published.length = 0;

    await update(milk.id, { status: "purchased" }, NOW + 1);
    expect(published.map(({ topic }) => topic)).toEqual(["group:home:1"]);
  });
});

describe("メンバー・売り場の通知", () => {
  it("外すと、古いトピックへ新しい liveEpoch を流す", async () => {
    await removeHana();
    expect(published).toEqual([{ topic: "group:home:0", data: { type: "members", liveEpoch: 1 } }]);
  });

  it("抜けたときも同じ。抜けられなかったら流さない", async () => {
    expect(await leaveGroup("home", "tatsu")).toMatchObject({ ok: false });
    expect(published).toEqual([]);

    await leaveGroup("home", "hana");
    expect(published).toEqual([{ topic: "group:home:0", data: { type: "members", liveEpoch: 1 } }]);
  });

  it("売り場を保存すると、stores を流す", async () => {
    const result = await saveStores(
      "home",
      {
        stores: [
          { id: stores.supermarket, name: "スーパー", visible: true },
          { id: stores.drugstore, name: "薬局", visible: true },
        ],
        deletedIds: [],
      },
      NOW,
    );
    expect(result.ok).toBe(true);
    expect(published).toEqual([{ topic: "group:home:0", data: { type: "stores" } }]);
  });
});
