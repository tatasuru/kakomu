import { memberTable, organizationTable } from "@auth-schema";
import { groupInviteTable } from "@schema";
import { db, eq, sql } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { currentInvite, joinGroup } from "./invites";
import { leaveGroup, removeMember, transferOwnership, updateMe } from "./members";
import { insertGroup, insertMember, resetGroupRows } from "./testing/groupRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

beforeEach(async () => {
  await db.run(sql`drop trigger if exists fail_demote`);
  await resetGroupRows(["owner", "hana", "ken"]);
  await insertGroup("home", "owner");
  await insertMember("home", "hana", "member");
  await insertMember("home", "ken", "member");
});

const NOW = Date.parse("2026-12-03T03:00:00Z");

/** groupRows の insertMember が入れる member.id。 */
const memberId = (userId: string) => `home:${userId}`;

const roles = async () =>
  Object.fromEntries(
    (
      await db
        .select({ userId: memberTable.userId, role: memberTable.role })
        .from(memberTable)
        .where(eq(memberTable.organizationId, "home"))
    ).map(({ userId, role }) => [userId, role]),
  );

const liveEpoch = async () =>
  (
    await db
      .select({ liveEpoch: organizationTable.liveEpoch })
      .from(organizationTable)
      .where(eq(organizationTable.id, "home"))
  )[0]?.liveEpoch;

const remove = (userId: string, ownerUserId = "owner") =>
  removeMember({ groupId: "home", ownerUserId, memberId: memberId(userId), now: NOW });

describe("removeMember", () => {
  it("member の行を消し、liveEpoch を1つ上げる", async () => {
    expect(await remove("hana")).toEqual({ ok: true });
    expect(await roles()).toEqual({ owner: "owner", ken: "member" });
    expect(await liveEpoch()).toBe(1);
  });

  it("外された人は、手元に残った招待リンクで戻れない", async () => {
    const invite = await currentInvite("home", "owner", NOW);
    await remove("hana");

    const rejoin = await joinGroup({
      userId: "hana",
      code: invite.code,
      displayName: "はな",
      now: NOW + 1000,
    });
    expect(rejoin).toEqual({ ok: false, reason: "revoked" });
    expect(await roles()).not.toHaveProperty("hana");
  });

  it.each([
    ["自分", "owner"],
    ["もういない人", "nobody"],
  ])("%s は外せず、liveEpoch も招待コードもそのまま", async (_, userId) => {
    const invite = await currentInvite("home", "owner", NOW);
    expect(await remove(userId)).toEqual({ ok: false, reason: "not_found" });
    expect(await liveEpoch()).toBe(0);
    const [row] = await db
      .select({ revokedAt: groupInviteTable.revokedAt })
      .from(groupInviteTable)
      .where(eq(groupInviteTable.code, invite.code));
    expect(row?.revokedAt).toBeNull();
  });

  it("ほかのグループのメンバーは外せない", async () => {
    await insertGroup("away", "ken");
    const result = await removeMember({
      groupId: "home",
      ownerUserId: "owner",
      memberId: "away:ken",
      now: NOW,
    });
    expect(result).toEqual({ ok: false, reason: "not_found" });
    expect(await db.select().from(memberTable).where(eq(memberTable.id, "away:ken"))).toHaveLength(
      1,
    );
  });
});

describe("leaveGroup", () => {
  it("メンバーは抜けられ、liveEpoch が上がる。招待コードは取り消さない", async () => {
    const invite = await currentInvite("home", "owner", NOW);
    expect(await leaveGroup("home", "hana")).toEqual({ ok: true });
    expect(await roles()).toEqual({ owner: "owner", ken: "member" });
    expect(await liveEpoch()).toBe(1);
    expect(await currentInvite("home", "owner", NOW + 1000)).toEqual(invite);
  });

  it("最後のオーナーは抜けられない", async () => {
    expect(await leaveGroup("home", "owner")).toEqual({ ok: false, reason: "last_owner" });
    expect(await roles()).toHaveProperty("owner", "owner");
    expect(await liveEpoch()).toBe(0);
  });

  it("オーナーが2人なら、1人は抜けられる", async () => {
    await db.update(memberTable).set({ role: "owner" }).where(eq(memberTable.userId, "hana"));
    expect(await leaveGroup("home", "owner")).toEqual({ ok: true });
    expect(await roles()).toEqual({ hana: "owner", ken: "member" });
  });

  it("オーナー2人が同時に抜けても、1人は残る", async () => {
    await db.update(memberTable).set({ role: "owner" }).where(eq(memberTable.userId, "hana"));
    const results = await Promise.all([leaveGroup("home", "owner"), leaveGroup("home", "hana")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(Object.values(await roles())).toContain("owner");
  });

  it("メンバーでなければ not_found", async () => {
    expect(await leaveGroup("home", "nobody")).toEqual({ ok: false, reason: "not_found" });
  });
});

const transfer = (userId: string) =>
  transferOwnership({ groupId: "home", ownerUserId: "owner", memberId: memberId(userId) });

describe("transferOwnership", () => {
  it("相手がオーナーになり、自分はメンバーになる", async () => {
    expect(await transfer("hana")).toEqual({ ok: true });
    expect(await roles()).toEqual({ owner: "member", hana: "owner", ken: "member" });
  });

  it("2回目の更新(自分を member にする)が失敗しても、オーナーは0人にならない", async () => {
    // 自分を member に戻す更新だけを、D1 の中で失敗させる。
    await db.run(sql`
      create trigger fail_demote before update of role on member
      when old.role = 'owner' and new.role = 'member'
      begin select raise(abort, 'injected'); end`);

    await expect(transfer("hana")).rejects.toThrow("injected");
    const after = await roles();
    expect(Object.values(after).filter((role) => role === "owner").length).toBeGreaterThan(0);
    expect(after).toEqual({ owner: "owner", hana: "member", ken: "member" });
  });

  it.each([
    ["自分", "owner"],
    ["もういない人", "nobody"],
  ])("%s には引き継げず、自分はオーナーのまま", async (_, userId) => {
    expect(await transfer(userId)).toEqual({ ok: false, reason: "not_found" });
    expect(await roles()).toHaveProperty("owner", "owner");
  });
});

const update = (userId: string, changes: Parameters<typeof updateMe>[0]["changes"]) =>
  updateMe({ groupId: "home", userId, changes });

const profile = async (id: string) =>
  (
    await db
      .select({ displayName: memberTable.displayName, avatar: memberTable.avatar })
      .from(memberTable)
      .where(eq(memberTable.id, id))
  )[0];

describe("updateMe", () => {
  it("このグループの自分の行だけを変え、送らなかった項目は残す", async () => {
    await insertGroup("away", "hana");
    const others = await Promise.all([profile("home:ken"), profile("away:hana")]);

    expect(await update("hana", { displayName: "はなこ" })).toEqual({ ok: true });
    expect(await update("hana", { avatar: "matcha" })).toEqual({ ok: true });

    expect(await profile("home:hana")).toEqual({ displayName: "はなこ", avatar: "matcha" });
    expect(await Promise.all([profile("home:ken"), profile("away:hana")])).toEqual(others);
  });

  it("ほかのメンバーと同じアバターも選べる", async () => {
    await update("ken", { avatar: "sky" });
    expect(await update("hana", { avatar: "sky" })).toEqual({ ok: true });
    expect((await profile("home:hana"))?.avatar).toBe("sky");
  });

  it("メンバーでなければ not_found", async () => {
    expect(await update("nobody", { avatar: "sky" })).toEqual({ ok: false, reason: "not_found" });
  });
});
