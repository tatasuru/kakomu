import { memberTable, organizationTable } from "@auth-schema";
import {
  aiUsageTable,
  groupInviteTable,
  itemAddTable,
  itemMemoryTable,
  itemTable,
  storeTable,
} from "@schema";
import { APIError } from "better-auth/api";
import { and, asc, db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createGroup, deleteGroup, homeGroupId, myGroups } from "./groups";
import { currentInvite } from "./invites";
import { addItem } from "./addItem";
import { claimClassify } from "./ai/usage";
import { updateItem } from "./items";
import type { CreateGroupInput } from "./groups";
import { insertGroup, insertMember, insertUser, resetGroupRows } from "./testing/groupRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

const NOW = Date.parse("2026-12-03T03:00:00Z");

const input: CreateGroupInput = {
  userId: "tatsu",
  name: "わが家",
  displayName: "たつ",
  storeKinds: ["online", "supermarket"],
  now: NOW,
};

/** Better Auth の createOrganization の代わり。上限を見ずに、グループとオーナーの行を入れる。 */
let created = 0;
const createOrganization = vi.fn(async (_name: string, _slug: string) => {
  created += 1;
  const id = `new-${created}`;
  await insertGroup(id, input.userId);
  return { id };
});

const groupIds = async () =>
  (await db.select({ id: organizationTable.id }).from(organizationTable)).map((row) => row.id);

beforeEach(async () => {
  await resetGroupRows();
  created = 0;
  createOrganization.mockClear();
});

describe("createGroup", () => {
  it("表示名と、選んだ売り場を決まった順に入れる", async () => {
    const result = await createGroup(input, createOrganization);

    expect(result).toEqual({ ok: true, groupId: "new-1" });
    const [member] = await db.select().from(memberTable);
    expect(member).toMatchObject({
      organizationId: "new-1",
      role: "owner",
      displayName: "たつ",
      avatar: "pink",
    });
    const stores = await db
      .select()
      .from(storeTable)
      .where(eq(storeTable.groupId, "new-1"))
      .orderBy(asc(storeTable.position));
    expect(
      stores.map(({ name, kind, position, visible }) => ({ name, kind, position, visible })),
    ).toEqual([
      { name: "スーパー", kind: "supermarket", position: 0, visible: true },
      { name: "ネット通販", kind: "online", position: 1, visible: true },
    ]);
  });

  it("organizationLimit に断られたら、上限の理由を返す", async () => {
    const refuse = vi.fn(async () => {
      throw APIError.from("FORBIDDEN", {
        code: "YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS",
        message: "You have reached the maximum number of organizations",
      });
    });

    expect(await createGroup(input, refuse)).toEqual({ ok: false, reason: "group_limit" });
    expect(await groupIds()).toEqual([]);
  });

  it("同時に送られて4つ目ができたら、それを消して上限の理由を返す", async () => {
    for (const id of ["a", "b", "c"]) {
      await insertGroup(id, "tatsu");
    }

    expect(await createGroup(input, createOrganization)).toEqual({
      ok: false,
      reason: "group_limit",
    });
    expect((await groupIds()).sort()).toEqual(["a", "b", "c"]);
  });

  it("同時に送られても、先に入った3つ目は残す", async () => {
    await insertGroup("a", "tatsu", new Date(0));
    await insertGroup("b", "tatsu", new Date(0));
    // 同時に送られたもう1つの要求が、後から作ったグループ。消すのはそちらの要求。
    await insertGroup("later", "tatsu", new Date(Date.now() + 60_000));

    expect(await createGroup(input, createOrganization)).toEqual({ ok: true, groupId: "new-1" });
    expect((await groupIds()).sort()).toEqual(["a", "b", "later", "new-1"]);
  });

  it("表示名と売り場を入れられなければ、グループを消して投げる", async () => {
    await insertGroup("kept", "other");
    vi.spyOn(db, "batch").mockRejectedValueOnce(new Error("D1 が落ちた"));

    await expect(createGroup(input, createOrganization)).rejects.toThrow("D1 が落ちた");
    expect(await groupIds()).toEqual(["kept"]);
    expect(await db.select().from(storeTable)).toEqual([]);
  });
});

describe("deleteGroup", () => {
  it("グループにぶら下がるアプリの表の行も消し、ほかのグループの行は残す", async () => {
    await createGroup(input, createOrganization);
    await insertGroup("kept", "other");
    await currentInvite("new-1", "tatsu", NOW);
    await currentInvite("kept", "other", NOW);
    for (const [groupId, userId] of [
      ["new-1", "tatsu"],
      ["kept", "other"],
    ] as const) {
      const id = crypto.randomUUID();
      await addItem({ groupId, userId, request: { id, name: "牛乳" }, now: NOW });
      await updateItem({ groupId, userId, itemId: id, change: { storeId: null }, now: NOW });
      await claimClassify(groupId, NOW, 10);
    }

    await deleteGroup("new-1");

    expect(await groupIds()).toEqual(["kept"]);
    expect(await db.select().from(storeTable)).toEqual([]);
    const invites = await db.select({ groupId: groupInviteTable.groupId }).from(groupInviteTable);
    expect(invites).toEqual([{ groupId: "kept" }]);
    for (const table of [itemTable, itemAddTable, itemMemoryTable]) {
      expect(await db.select({ groupId: table.groupId }).from(table)).toEqual([
        { groupId: "kept" },
      ]);
    }
    const usage = await db
      .select({ groupId: aiUsageTable.groupId })
      .from(aiUsageTable)
      .orderBy(asc(aiUsageTable.groupId));
    expect(usage).toEqual([{ groupId: "__app__" }, { groupId: "kept" }]);
    expect(
      await db.select().from(memberTable).where(eq(memberTable.organizationId, "new-1")),
    ).toEqual([]);
  });
});

const setAvatar = (groupId: string, userId: string, avatar: string) =>
  db
    .update(memberTable)
    .set({ avatar })
    .where(and(eq(memberTable.organizationId, groupId), eq(memberTable.userId, userId)));

describe("myGroups", () => {
  it("入った順に、役割とメンバーのアバターを返す。ほかの人だけのグループは出さない", async () => {
    await insertUser("third");
    await insertGroup("mine", "tatsu", new Date(NOW));
    await insertGroup("theirs", "other", new Date(NOW));
    await insertMember("theirs", "tatsu", "member", new Date(NOW + 1000));
    await insertMember("theirs", "third", "member", new Date(NOW + 2000));
    await insertGroup("others-only", "other");
    await setAvatar("theirs", "other", "sky");
    await setAvatar("theirs", "tatsu", "matcha");

    // avatar が空の行(列を足す前に入った人)は、最初のアバターとして返す。
    expect(await myGroups("tatsu")).toEqual([
      { id: "mine", name: "mine", role: "owner", myAvatar: "pink", avatars: ["pink"] },
      {
        id: "theirs",
        name: "theirs",
        role: "member",
        myAvatar: "matcha",
        avatars: ["sky", "matcha", "pink"],
      },
    ]);
  });
});

describe("homeGroupId", () => {
  beforeEach(async () => {
    await insertGroup("first", "tatsu", new Date(NOW));
    await insertGroup("second", "other", new Date(NOW));
    await insertMember("second", "tatsu", "member", new Date(NOW + 1000));
    await insertGroup("others-only", "other");
  });

  it.each([
    ["アクティブなグループのメンバー", "second", "second"],
    ["アクティブなグループが無い", null, "first"],
    ["アクティブなグループから抜けた", "others-only", "first"],
    ["アクティブなグループが消えた", "deleted", "first"],
  ])("%s", async (_, active, expected) => {
    expect(await homeGroupId("tatsu", active)).toBe(expected);
  });

  it("どのグループにも入っていなければ null", async () => {
    await insertUser("newcomer");
    expect(await homeGroupId("newcomer", null)).toBeNull();
  });
});
