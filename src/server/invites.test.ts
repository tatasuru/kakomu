import { memberTable } from "@auth-schema";
import { groupInviteTable, joinAttemptTable } from "@schema";
import { and, db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { parseInviteCode } from "../shared/inviteCode";
import type { InviteCode } from "../shared/inviteCode";
import {
  APP_ATTEMPT_LIMIT,
  currentInvite,
  INVITE_TTL_MS,
  joinGroup,
  reissueInvite,
  USER_ATTEMPT_LIMIT,
  USER_ATTEMPT_WINDOW_MS,
} from "./invites";
import { insertGroup, resetGroupRows } from "./testing/groupRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

const NOW = Date.parse("2026-12-03T03:00:00Z");

beforeEach(async () => {
  await resetGroupRows(["owner", "joiner", "other"]);
  await insertGroup("home", "owner", new Date(NOW - 1000));
  await db.update(memberTable).set({ displayName: "たつ" }).where(eq(memberTable.userId, "owner"));
});

const inviteRowCount = async (groupId: string) =>
  db
    .select({ code: groupInviteTable.code })
    .from(groupInviteTable)
    .where(eq(groupInviteTable.groupId, groupId))
    .then((rows) => rows.length);

const membersOf = (groupId: string) =>
  db.select().from(memberTable).where(eq(memberTable.organizationId, groupId));

const join = (code: InviteCode, userId = "joiner", now = NOW) =>
  joinGroup({ userId, code, displayName: "はな", now });

describe("currentInvite", () => {
  it("初めて開くとコードを出し、次に開いても同じコードを返す", async () => {
    const first = await currentInvite("home", "owner", NOW);
    expect(parseInviteCode(first.code)).toBe(first.code);
    expect(first.expiresAt).toBe(NOW + INVITE_TTL_MS);
    expect(await currentInvite("home", "owner", NOW + 1000)).toEqual(first);
  });

  it("同時に開いても、コードは1つ", async () => {
    const [a, b, c] = await Promise.all([
      currentInvite("home", "owner", NOW),
      currentInvite("home", "owner", NOW),
      currentInvite("home", "owner", NOW),
    ]);
    expect(new Set([a.code, b.code, c.code]).size).toBe(1);
    expect(await inviteRowCount("home")).toBe(1);
  });

  it("期限が切れていれば、新しいコードを出す", async () => {
    const old = await currentInvite("home", "owner", NOW);
    const next = await currentInvite("home", "owner", NOW + INVITE_TTL_MS);
    expect(next.code).not.toBe(old.code);
    expect(next.expiresAt).toBe(NOW + 2 * INVITE_TTL_MS);
  });
});

describe("reissueInvite", () => {
  it("新しいコードを出し、古いコードでは入れなくなる", async () => {
    const old = await currentInvite("home", "owner", NOW);
    const next = await reissueInvite("home", "owner", NOW + 1000);

    expect(next.code).not.toBe(old.code);
    expect(await currentInvite("home", "owner", NOW + 2000)).toEqual(next);
    expect(await join(old.code)).toEqual({ ok: false, reason: "revoked" });
    expect(await join(next.code)).toMatchObject({ ok: true, groupId: "home" });
  });
});

describe("joinGroup", () => {
  it("表示名付きのメンバーとして入り、使った数を数える", async () => {
    const { code } = await currentInvite("home", "owner", NOW);

    expect(await join(code)).toEqual({
      ok: true,
      groupId: "home",
      groupName: "home",
      ownerName: "たつ",
      memberCount: 2,
    });
    const joined = (await membersOf("home")).find((member) => member.userId === "joiner");
    expect(joined).toMatchObject({ role: "member", displayName: "はな" });
    const [invite] = await db.select().from(groupInviteTable);
    expect(invite?.usedCount).toBe(1);
  });

  it("アバターは、そのグループでいちばん使われていないものを AVATARS の順で選ぶ", async () => {
    await db.update(memberTable).set({ avatar: "pink" }).where(eq(memberTable.userId, "owner"));
    const { code } = await currentInvite("home", "owner", NOW);
    await join(code, "joiner");
    await join(code, "other");

    const avatars = Object.fromEntries(
      (await membersOf("home")).map((member) => [member.userId, member.avatar]),
    );
    expect(avatars).toEqual({ owner: "pink", joiner: "sky", other: "orange" });
  });

  it("前の人が抜けて空いたアバターは、次に入る人が使う", async () => {
    await db.update(memberTable).set({ avatar: "sky" }).where(eq(memberTable.userId, "owner"));
    const { code } = await currentInvite("home", "owner", NOW);
    await join(code, "joiner");

    const joined = (await membersOf("home")).find((member) => member.userId === "joiner");
    expect(joined?.avatar).toBe("pink");
  });

  it("無いコードは not_found。試行は数える", async () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 形だけ正しい、表に無いコード
    expect(await join("ABCDEFGH" as InviteCode)).toEqual({ ok: false, reason: "not_found" });
    expect(await db.select().from(joinAttemptTable)).toHaveLength(1);
  });

  it("期限が切れたコードは expired", async () => {
    const { code } = await currentInvite("home", "owner", NOW);
    expect(await join(code, "joiner", NOW + INVITE_TTL_MS)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("期限が切れて、オーナーが開き直した後のコードも expired", async () => {
    const { code } = await currentInvite("home", "owner", NOW);
    await currentInvite("home", "owner", NOW + INVITE_TTL_MS);
    expect(await join(code, "joiner", NOW + INVITE_TTL_MS)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("すでにメンバーなら already_member と、そのグループ", async () => {
    const { code } = await currentInvite("home", "owner", NOW);
    expect(await join(code, "owner")).toEqual({
      ok: false,
      reason: "already_member",
      groupId: "home",
    });
  });

  it("3つ入っている人は group_limit で、行は増えない", async () => {
    for (const id of ["a", "b", "c"]) {
      await insertGroup(id, "joiner");
    }
    const { code } = await currentInvite("home", "owner", NOW);

    expect(await join(code)).toEqual({ ok: false, reason: "group_limit" });
    expect(await membersOf("home")).toHaveLength(1);
  });

  it("2つ入っている人が2つのグループに同時に入っても、3つまで", async () => {
    await insertGroup("a", "joiner");
    await insertGroup("b", "joiner");
    await insertGroup("away", "other");
    const [home, away] = await Promise.all([
      currentInvite("home", "owner", NOW),
      currentInvite("away", "other", NOW),
    ]);

    const results = await Promise.all([join(home.code), join(away.code)]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, reason: "group_limit" });
    const mine = await db.select().from(memberTable).where(eq(memberTable.userId, "joiner"));
    expect(mine).toHaveLength(3);
  });

  it("同じ人が同じコードで同時に送っても、行は1つ", async () => {
    const { code } = await currentInvite("home", "owner", NOW);

    const results = await Promise.all([join(code), join(code), join(code)]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const rows = await db
      .select()
      .from(memberTable)
      .where(and(eq(memberTable.organizationId, "home"), eq(memberTable.userId, "joiner")));
    expect(rows).toHaveLength(1);
  });

  it("同じ人は10分に10回まで。11回目は試行を数えずに断る", async () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 形だけ正しい、表に無いコード
    const wrong = "ABCDEFGH" as InviteCode;
    for (let i = 0; i < USER_ATTEMPT_LIMIT; i += 1) {
      expect(await join(wrong, "joiner", NOW + i)).toEqual({ ok: false, reason: "not_found" });
    }
    const { code } = await currentInvite("home", "owner", NOW);

    expect(await join(code, "joiner", NOW + 60_000)).toEqual({
      ok: false,
      reason: "user_attempt_limit",
    });
    expect(await db.select().from(joinAttemptTable)).toHaveLength(USER_ATTEMPT_LIMIT);
    // ほかの人は試せる。10分たてば、同じ人もまた試せる。
    expect(await join(wrong, "other", NOW + 60_000)).toEqual({ ok: false, reason: "not_found" });
    expect(await join(code, "joiner", NOW + USER_ATTEMPT_WINDOW_MS)).toMatchObject({ ok: true });
  });

  it("同じ人が同時に送っても、10回を超えて試せない", async () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 形だけ正しい、表に無いコード
    const wrong = "ABCDEFGH" as InviteCode;
    const results = await Promise.all(
      Array.from({ length: USER_ATTEMPT_LIMIT + 5 }, () => join(wrong)),
    );
    expect(results.filter((result) => !result.ok && result.reason === "not_found")).toHaveLength(
      USER_ATTEMPT_LIMIT,
    );
  });

  it("アプリ全体で1時間に300回を超えると、どの人も断る", async () => {
    await db.insert(joinAttemptTable).values(
      Array.from({ length: APP_ATTEMPT_LIMIT }, (_, i) => ({
        id: `seed-${i}`,
        userId: `bot-${i}`,
        at: NOW - 1000,
      })),
    );
    const { code } = await currentInvite("home", "owner", NOW);

    expect(await join(code)).toEqual({ ok: false, reason: "app_attempt_limit" });
  });
});
