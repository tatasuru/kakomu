import { describe, expect, it } from "vite-plus/test";
import { jstDay, jstDayStart, jstDotDate, jstMonth, jstTime, jstWeekdayEn } from "./time";

const utc = (iso: string) => Date.parse(`${iso}Z`);

describe("jstDayStart", () => {
  it("JST の 23:59:59.999 はその日の 0:00 を返す", () => {
    expect(jstDayStart(utc("2026-12-03T14:59:59.999"))).toBe(utc("2026-12-02T15:00:00.000"));
  });

  it("JST の 0:00 ちょうどで次の日になる", () => {
    expect(jstDayStart(utc("2026-12-03T15:00:00.000"))).toBe(utc("2026-12-03T15:00:00.000"));
  });

  it("UTC では前日でも、JST の朝ならその日の 0:00 を返す", () => {
    expect(jstDayStart(utc("2026-12-02T23:30:00.000"))).toBe(utc("2026-12-02T15:00:00.000"));
  });

  it("月末から月初への境目で日が変わる", () => {
    expect(jstDayStart(utc("2026-11-30T14:59:59.999"))).toBe(utc("2026-11-29T15:00:00.000"));
    expect(jstDayStart(utc("2026-11-30T15:00:00.000"))).toBe(utc("2026-11-30T15:00:00.000"));
  });
});

describe("jstDay", () => {
  it("JST の 23:59:59.999 と翌日の 0:00 で日が変わる", () => {
    expect(jstDay(utc("2026-12-03T14:59:59.999"))).toBe("2026-12-03");
    expect(jstDay(utc("2026-12-03T15:00:00.000"))).toBe("2026-12-04");
  });

  it("UTC では前日でも、JST の朝ならその日を返す", () => {
    expect(jstDay(utc("2026-12-02T23:30:00.000"))).toBe("2026-12-03");
  });

  it("年の境目で年も変わる", () => {
    expect(jstDay(utc("2026-12-31T14:59:59.999"))).toBe("2026-12-31");
    expect(jstDay(utc("2026-12-31T15:00:00.000"))).toBe("2027-01-01");
  });
});

describe("jstDotDate", () => {
  it("JST の日を、0で埋めずに点で区切る", () => {
    expect(jstDotDate(utc("2026-12-02T23:30:00.000"))).toBe("2026.12.3");
    expect(jstDotDate(utc("2027-01-08T14:59:59.999"))).toBe("2027.1.8");
  });
});

describe("jstMonth", () => {
  it("月末の JST 23:59:59.999 と翌月 1日の 0:00 で月が変わる", () => {
    expect(jstMonth(utc("2026-11-30T14:59:59.999"))).toBe("2026-11");
    expect(jstMonth(utc("2026-11-30T15:00:00.000"))).toBe("2026-12");
  });

  it("年の境目で年も変わる", () => {
    expect(jstMonth(utc("2026-12-31T14:59:59.999"))).toBe("2026-12");
    expect(jstMonth(utc("2026-12-31T15:00:00.000"))).toBe("2027-01");
  });
});

describe("jstTime", () => {
  it("UTC に9時間を足した時刻を、時と分を2桁で返す", () => {
    expect(jstTime(utc("2026-12-03T09:12:00.000"))).toBe("18:12");
    expect(jstTime(utc("2026-12-02T23:05:59.999"))).toBe("08:05");
  });

  it("JST の 0 時は 00:00 になる", () => {
    expect(jstTime(utc("2026-12-03T15:00:00.000"))).toBe("00:00");
  });
});

describe("jstWeekdayEn", () => {
  it("JST の 0:00 の前後で曜日が変わる", () => {
    expect(jstWeekdayEn(utc("2026-12-02T14:59:59.999"))).toBe("WED");
    expect(jstWeekdayEn(utc("2026-12-02T15:00:00.000"))).toBe("THU");
  });
});
