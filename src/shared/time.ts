// 時刻はすべて UTC の Unix ミリ秒。JST は UTC+9 で夏時間が無いので、固定のずれで計算する。
export const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** `now` を含む JST の日の 0:00 を、UTC の Unix ミリ秒で返す。 */
export function jstDayStart(now: number): number {
  return Math.floor((now + JST_OFFSET_MS) / DAY_MS) * DAY_MS - JST_OFFSET_MS;
}

/** `now` の JST の日を `YYYY-MM-DD` で返す。 */
export function jstDay(now: number): string {
  return new Date(now + JST_OFFSET_MS).toISOString().slice(0, 10);
}

/** `now` の JST の日を、画面に出す `YYYY.M.D`(月と日は0で埋めない)で返す。 */
export function jstDotDate(now: number): string {
  const [year, month, day] = jstDay(now).split("-").map(Number);
  return `${year}.${month}.${day}`;
}

/** `now` の JST の月を `YYYY-MM` で返す。 */
export function jstMonth(now: number): string {
  return new Date(now + JST_OFFSET_MS).toISOString().slice(0, 7);
}

/** `now` の JST の時刻を、画面に出す `HH:mm` で返す(キャンバスの購入済みの時刻と同じく、時も2桁)。 */
export function jstTime(now: number): string {
  return new Date(now + JST_OFFSET_MS).toISOString().slice(11, 16);
}

const WEEKDAYS_EN = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

/** `now` の JST の曜日を、履歴の日付の横に出す英字の3文字(`WED`)で返す。 */
export function jstWeekdayEn(now: number): string {
  return WEEKDAYS_EN[new Date(now + JST_OFFSET_MS).getUTCDay()] ?? "";
}
