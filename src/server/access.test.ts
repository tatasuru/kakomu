import { memberTable, organizationTable, userTable } from "@auth-schema";
import { HTTPException } from "hono/http-exception";
import type { CloudContext } from "void";
import { db } from "void/db";
import type { createDb } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { requireMember, requireOwner } from "./access";
import { insertGroup, insertMember, insertUser } from "./testing/groupRows";

const { signedIn } = vi.hoisted(() => ({ signedIn: { id: "" } }));

vi.mock("void/db", async (importOriginal) => {
  const actual = await importOriginal<{ createDb: typeof createDb }>();
  const { createSqliteDb } = await import("./testing/sqliteD1");
  return { ...actual, db: createSqliteDb(actual.createDb) };
});
// ログインしている人を signedIn.id にする。ログインしていないときの 401 は Void の requireAuth が返す。
vi.mock("void/auth", () => ({ requireAuth: () => signedIn }));

// requireAuth を差し替えたので、context の中身は読まれない。
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const c = {} as CloudContext;

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
    return 200;
  } catch (error) {
    if (error instanceof HTTPException) {
      return error.status;
    }
    throw error;
  }
}

beforeEach(async () => {
  await db.delete(memberTable);
  await db.delete(organizationTable);
  await db.delete(userTable);
  for (const id of ["owner", "member", "outsider"]) {
    await insertUser(id);
  }
  await insertGroup("home", "owner");
  await insertMember("home", "member", "member");
  await insertGroup("other", "outsider");
});

describe("requireMember", () => {
  it("メンバーなら、その人と member の行を返す", async () => {
    signedIn.id = "member";
    const { user, member } = await requireMember(c, "home");
    expect(user.id).toBe("member");
    expect(member).toMatchObject({ organizationId: "home", userId: "member", role: "member" });
  });

  it.each([
    ["ほかの人のグループ", "other"],
    ["ないグループ", "missing"],
  ])("%s は 404", async (_, groupId) => {
    signedIn.id = "member";
    expect(await statusOf(requireMember(c, groupId))).toBe(404);
  });
});

describe("requireOwner", () => {
  it.each([
    ["オーナー", "owner", 200],
    ["メンバー", "member", 403],
    ["メンバーでない人", "outsider", 404],
  ])("%s は %s", async (_, userId, status) => {
    signedIn.id = userId;
    expect(await statusOf(requireOwner(c, "home"))).toBe(status);
  });
});
