import type { Avatar } from "./avatars";
import type { Unit } from "./units";

/** おしらせに出る人(docs/specs/news.md)。抜けた人は名前が「抜けたメンバー」になり、アバターは無い。 */
export type NewsPerson = { name: string; avatar: Avatar | null; isMe: boolean };

/** 頼まれた品目。買われていなければ buyer と purchasedAt は null。 */
export type NewsItem = {
  id: string;
  name: string;
  quantity: number;
  unit: Unit;
  bought: boolean;
  buyer: NewsPerson | null;
  purchasedAt: number | null;
};

/** おしらせの1件。依頼1回が1件で、頼む・引き受ける・全部買った・ありがとうをまとめて持つ。 */
export type NewsRequest = {
  id: string;
  from: NewsPerson;
  /** 宛先。null は「みんな」。 */
  to: NewsPerson | null;
  accepted: NewsPerson | null;
  message: string | null;
  /** 今も残っている品目。追加した順。 */
  items: Array<NewsItem>;
  createdAt: number;
  acceptedAt: number | null;
  doneAt: number | null;
  thankedAt: number | null;
  canAccept: boolean;
  canThank: boolean;
  /** 「あなたへ」に出し、タブの数字に数えるか。ありがとうは、全部買われた日(JST)の間だけ数える。 */
  forYou: boolean;
};

/** 「家族に聞く」の1日分(docs/specs/dinner.md)。質問・返事・決まった料理をまとめて持つ。 */
export type NewsDinner = {
  /** 聞いた日(JST)の 0:00。 */
  dayStart: number;
  today: boolean;
  from: NewsPerson;
  dishNames: Array<string>;
  votes: Array<{ person: NewsPerson; dishName: string }>;
  /** 決まった料理。決まっていなければ null。 */
  decided: string | null;
};
