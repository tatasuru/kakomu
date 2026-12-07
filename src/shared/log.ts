import type { CookedDish } from "./dish";
import type { Unit } from "./units";

/** 履歴に1回に足す日の数(設計 §5.2)。買ったものが1つ以上ある日で数える。 */
export const LOG_DAYS_PER_PAGE = 14;

/** 履歴の買ったものの1行。`purchasedBy` は買った人の今の表示名で、抜けた人なら null。 */
export type LogItem = {
  id: string;
  name: string;
  quantity: number;
  unit: Unit;
  purchasedAt: number;
  purchasedBy: string | null;
};

/** 1日(JST)分の買ったもの。`dayStart` はその日の JST の 0:00(UTC の Unix ミリ秒)。行は新しく買った順。 */
export type LogDay = { dayStart: number; items: Array<LogItem> };

/** 履歴の1回分。`nextBefore` は「もっと見る」で渡す値で、もう前が無ければ null。 */
export type PurchaseLog = { days: Array<LogDay>; nextBefore: number | null };

/** 作った料理の1回分。`nextDish` は「もっと見る」で渡す値(最後の料理の id)で、もう前が無ければ null。 */
export type CookedLog = { dishes: Array<CookedDish>; nextDish: string | null };

/** 抜けた人の表示名(設計 §5.4)。 */
export const LEFT_MEMBER_NAME = "抜けたメンバー";
