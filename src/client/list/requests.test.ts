import { describe, expect, it } from "vite-plus/test";
import type { ListRequest } from "../../shared/requests";
import { bannerMessage, requestLabel, requestLabels, sentMessage } from "./requests";
import { item } from "./testItems";

const request = (overrides: Partial<ListRequest> = {}): ListRequest => ({
  id: "r1",
  fromName: "たつ",
  toName: null,
  acceptedName: null,
  message: null,
  itemCount: 3,
  mine: false,
  canAccept: true,
  done: false,
  doneName: null,
  canThank: false,
  ...overrides,
});

describe("requestLabel", () => {
  it("頼んだ人と、引き受けた人を出す", () => {
    expect(requestLabel(request())).toBe("たつさんから");
    expect(requestLabel(request({ acceptedName: "ゆう" }))).toBe(
      "たつさんから・ゆうさんが引き受け",
    );
  });
});

describe("requestLabels", () => {
  it("買うもので、全部買われていない依頼の品目にだけ付ける", () => {
    const items = [
      item({ id: "milk", requestId: "r1" }),
      item({ id: "egg", requestId: "r1", status: "purchased" }),
      item({ id: "bread", requestId: "r2" }),
      item({ id: "rice" }),
    ];
    const labels = requestLabels(items, [request(), request({ id: "r2", done: true })]);
    expect([...labels]).toEqual([["milk", "たつさんから"]]);
  });
});

describe("bannerMessage", () => {
  it("頼まれた人には、誰から何品の依頼かを出す", () => {
    expect(bannerMessage(request())).toBe("たつさんから3品の依頼");
    expect(bannerMessage(request({ acceptedName: "ゆう" }))).toBe(
      "たつさんから3品の依頼・ゆうさんが引き受け",
    );
  });

  it("頼んだ人には、誰に頼んでいるかを出す", () => {
    expect(bannerMessage(request({ mine: true }))).toBe("みんなに3品を依頼中");
    expect(bannerMessage(request({ mine: true, toName: "ゆう" }))).toBe("ゆうさんに3品を依頼中");
  });

  it("全部買われたら、最後に買った人を出す", () => {
    expect(bannerMessage(request({ done: true, doneName: "ゆう" }))).toBe(
      "ゆうさんが全部買いました",
    );
    expect(bannerMessage(request({ done: true }))).toBe("頼んだ品目は全部買われました");
  });
});

it("sentMessage", () => {
  expect(sentMessage("ゆう")).toBe("ゆうさんに頼みました");
  expect(sentMessage(null)).toBe("みんなに頼みました");
});
