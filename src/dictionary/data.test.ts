import { describe, expect, it } from "vite-plus/test";
import { nameKey } from "../shared/normalize";
import { quantitySchema } from "../shared/schemas";
import { DICTIONARY } from "./data";

describe("DICTIONARY", () => {
  it("見出しと別の書き方は、それぞれ自分の見出しのキーになる(ほかの品目と重ならない)", () => {
    const mismatches = DICTIONARY.flatMap((entry) =>
      [entry.name, ...entry.readings].flatMap((form) =>
        nameKey(form) === nameKey(entry.name) ? [] : [`${form}(${entry.name} のはず)`],
      ),
    );
    expect(mismatches).toEqual([]);
  });

  it("見出しのキーは品目ごとに別", () => {
    const keys = DICTIONARY.map((entry) => nameKey(entry.name));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("既定の数は品目の数量として受け付けられる値", () => {
    const invalid = DICTIONARY.filter((entry) => !quantitySchema.safeParse(entry.quantity).success);
    expect(invalid).toEqual([]);
  });
});
