import { memberTable, organizationTable, userTable } from "@auth-schema";
import { storeTable } from "@schema";
import { APIError } from "better-auth/api";
import { asc, db, eq } from "void/db";
import type { createDb } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createGroup, homeGroupId } from "./groups";
import type { CreateGroupInput } from "./groups";
import { insertGroup, insertMember, insertUser } from "./testing/groupRows";

vi.mock("void/db", async (importOriginal) => {
  const actual = await importOriginal<{ createDb: typeof createDb }>();
  const { createSqliteDb } = await import("./testing/sqliteD1");
  return { ...actual, db: createSqliteDb(actual.createDb) };
});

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
  await db.delete(storeTable);
  await db.delete(memberTable);
  await db.delete(organizationTable);
  await db.delete(userTable);
  await insertUser("tatsu");
  await insertUser("other");
  created = 0;
  createOrganization.mockClear();
});

describe("createGroup", () => {
  it("表示名と、選んだ売り場を決まった順に入れる", async () => {
    const result = await createGroup(input, createOrganization);

    expect(result).toEqual({ ok: true, groupId: "new-1" });
    const [member] = await db.select().from(memberTable);
    expect(member).toMatchObject({ organizationId: "new-1", role: "owner", displayName: "たつ" });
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
