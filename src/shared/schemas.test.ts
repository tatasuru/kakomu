import { describe, expect, test } from "vite-plus/test";
import { createGroupRequestSchema, displayNameSchema, joinRequestSchema } from "./schemas";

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
