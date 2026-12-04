import { describe, expect, it, test } from "vite-plus/test";
import {
  addItemRequestSchema,
  createGroupRequestSchema,
  displayNameSchema,
  isPushEndpoint,
  joinRequestSchema,
  pushSubscriptionSchema,
  saveStoresRequestSchema,
  updateItemRequestSchema,
} from "./schemas";
import { QUANTITY_MAX } from "./units";

const twelve = "あいうえおかきくけこさし";
const thirteen = `${twelve}す`;

describe("displayNameSchema", () => {
  test("12文字までは通り、前後の空白は数えない", () => {
    expect(displayNameSchema.parse(twelve)).toBe(twelve);
    expect(displayNameSchema.parse(`  ${twelve} `)).toBe(twelve);
  });

  test.each([
    ["13文字", thirteen],
    ["空", ""],
    ["空白だけ", "   "],
  ])("%s は断る", (_, value) => {
    expect(displayNameSchema.safeParse(value).success).toBe(false);
  });
});

describe("表示名を受け取る API の body", () => {
  test.each([
    [
      "POST /api/groups",
      (displayName: string) =>
        createGroupRequestSchema.safeParse({ name: "わが家", displayName, storeKinds: ["online"] }),
    ],
    [
      "POST /api/join",
      (displayName: string) => joinRequestSchema.safeParse({ code: "abcd-efgh", displayName }),
    ],
  ])("%s は表示名が12文字なら通り、13文字なら断る", (_, parse) => {
    expect(parse(twelve).success).toBe(true);
    expect(parse(thirteen).success).toBe(false);
  });

  test("POST /api/join はコードをそろえて受け取る", () => {
    expect(joinRequestSchema.parse({ code: " abcd-efgh ", displayName: "はな" }).code).toBe(
      "ABCDEFGH",
    );
    expect(joinRequestSchema.safeParse({ code: "abcd-efg0", displayName: "はな" }).success).toBe(
      false,
    );
  });
});

const store = (name: string, visible = true) => ({ name, visible });
const parse = (stores: Array<unknown>) => saveStoresRequestSchema.safeParse({ stores });

describe("saveStoresRequestSchema", () => {
  it("前後の空白を取って受け付ける", () => {
    expect(parse([store("  八百屋　")]).data?.stores).toEqual([store("八百屋")]);
  });

  it.each([
    ["「その他」の名前", [store("スーパー"), store(" その他 ")]],
    ["空の名前", [store("　")]],
    ["13文字の名前", [store("あ".repeat(13))]],
    ["9つの売り場", Array.from({ length: 9 }, (_, i) => store(`売り場${i}`))],
    ["売り場が0", []],
    ["全部が非表示", [store("スーパー", false), store("八百屋", false)]],
    ["同じ名前", [store("スーパー"), store("スーパー ")]],
    [
      "同じ id",
      [
        { id: "x", ...store("A") },
        { id: "x", ...store("B") },
      ],
    ],
    ["知らない項目", [{ ...store("A"), position: 3 }]],
    ["知らない種類", [{ ...store("A"), kind: "costco" }]],
  ])("%s は断る", (_, stores) => {
    expect(parse(stores).success).toBe(false);
  });

  it("8つまでは受け付ける", () => {
    expect(parse(Array.from({ length: 8 }, (_, i) => store(`売り場${i}`))).success).toBe(true);
  });

  it.each([["supermarket"], [null], [undefined]])("kind が %s なら受け付ける", (kind) => {
    expect(parse([{ ...store("A"), kind }]).success).toBe(true);
  });

  it("deletedIds を省くと、消す売り場は無い", () => {
    expect(parse([store("A")]).data?.deletedIds).toEqual([]);
  });

  it.each([
    ["送る売り場と同じ id", ["x"]],
    ["同じ id が2つ", ["y", "y"]],
    ["空の id", [""]],
  ])("deletedIds に%sがあれば断る", (_, deletedIds) => {
    const stores = [{ id: "x", ...store("A") }];
    expect(saveStoresRequestSchema.safeParse({ stores, deletedIds }).success).toBe(false);
  });
});

const itemId = "6f1c2c1e-7d3b-4f43-9d55-2a4f2b0c9e11";

describe("addItemRequestSchema", () => {
  it("名前の前後の空白を取り、数・単位・×N は省ける", () => {
    expect(addItemRequestSchema.parse({ id: itemId, name: " 牛乳　" })).toEqual({
      id: itemId,
      name: "牛乳",
    });
  });

  it("読み取った数・単位と ×N を受け付ける", () => {
    const body = { id: itemId, name: "豚こま", quantity: 1.5, unit: "kg", multiplier: 2 };
    expect(addItemRequestSchema.parse(body)).toEqual(body);
  });

  it.each([
    ["UUID でない id", { id: "item-1", name: "牛乳" }],
    ["41文字の名前", { id: itemId, name: "あ".repeat(41) }],
    ["空白だけの名前", { id: itemId, name: "　" }],
    ["0 の数", { id: itemId, name: "牛乳", quantity: 0 }],
    ["0.5刻みでない数", { id: itemId, name: "牛乳", quantity: 1.2 }],
    ["上限を超える数", { id: itemId, name: "牛乳", quantity: QUANTITY_MAX + 1 }],
    ["一覧に無い単位", { id: itemId, name: "牛乳", unit: "リットル" }],
    ["小数の ×N", { id: itemId, name: "牛乳", multiplier: 1.5 }],
    ["サーバーが入れる項目", { id: itemId, name: "牛乳", addedBy: "u1" }],
    ["売り場", { id: itemId, name: "牛乳", storeId: "s1" }],
  ])("%s は断る", (_, body) => {
    expect(addItemRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe("updateItemRequestSchema", () => {
  it.each([
    ["購入済みにする", { status: "purchased" }],
    ["買うものに戻す", { status: "to_buy" }],
    ["売り場を移す", { storeId: "s1" }],
    ["「その他」に移す", { storeId: null }],
    ["数量を変える", { quantity: 2, unit: "" }],
  ])("%s を受け付ける", (_, body) => {
    expect(updateItemRequestSchema.parse(body)).toEqual(body);
  });

  it.each([
    ["空", {}],
    ["知らない状態", { status: "deleted" }],
    ["単位の無い数量", { quantity: 2 }],
    ["2つの操作をまとめたもの", { status: "purchased", storeId: "s1" }],
    ["サーバーが入れる項目", { status: "purchased", purchasedBy: "u1" }],
    ["名前の変更", { name: "牛乳" }],
  ])("%s は断る", (_, body) => {
    expect(updateItemRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe("pushSubscriptionSchema", () => {
  const valid = {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    expirationTime: null,
    keys: { p256dh: "BNn5-_x", auth: "tBHI" },
  };

  test("ブラウザの toJSON() の形を受け取り、使わない項目は落とす", () => {
    expect(pushSubscriptionSchema.parse(valid)).toEqual({
      endpoint: valid.endpoint,
      keys: valid.keys,
    });
  });

  test.each([
    ["http の endpoint", { ...valid, endpoint: "http://push.example/abc" }],
    ["base64url でない鍵", { ...valid, keys: { ...valid.keys, auth: "a+b/" } }],
    ["鍵が無い", { endpoint: valid.endpoint }],
    ["配達サーバーでないホスト", { ...valid, endpoint: "https://evil.example/push" }],
  ])("%s は断る", (_label, body) => {
    expect(pushSubscriptionSchema.safeParse(body).success).toBe(false);
  });
});

describe("isPushEndpoint", () => {
  test.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ])("%s は通す", (endpoint) => {
    expect(isPushEndpoint(endpoint)).toBe(true);
  });

  test.each([
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com.evil.example/abc",
    "https://evilpush.apple.com.example/abc",
    "https://fcm.googleapis.com:8443/abc",
    "https://user@fcm.googleapis.com/abc",
    "https://localhost/abc",
    "not a url",
  ])("%s は断る", (endpoint) => {
    expect(isPushEndpoint(endpoint)).toBe(false);
  });
});
