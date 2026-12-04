/**
 * リストの画面に渡す依頼(docs/specs/web-push.md)。名前はそのグループでの表示名。
 * 「自分が」に当たる真偽は、サーバーが見ている人で決めて返す(画面は自分の user id を持たない)。
 */
export type ListRequest = {
  id: string;
  /** 頼んだ人の名前。 */
  fromName: string;
  /** 宛先の名前。null は「みんな」。 */
  toName: string | null;
  /** 引き受けた人の名前。まだなら null。 */
  acceptedName: string | null;
  message: string | null;
  itemCount: number;
  /** 自分が頼んだ依頼か。 */
  mine: boolean;
  /** 自分が引き受けられるか(宛先が自分か「みんな」で、自分が頼んだのではなく、まだ誰も引き受けていない)。 */
  canAccept: boolean;
  /** 全部買われたか。 */
  done: boolean;
  /** 全部買った人のうち最後の人の名前(頼んだ人を除く)。全部買われていなければ null。 */
  doneName: string | null;
  /** 自分が頼んで全部買われ、まだ「ありがとう」を送っていない。 */
  canThank: boolean;
};

/** 頼める相手(自分以外のメンバー)。 */
export type RequestMember = {
  userId: string;
  name: string;
  /** 通知をオンにした端末が1台でもあるか。 */
  notify: boolean;
};

/** 名前が無いメンバーの呼び方。 */
export const UNNAMED_MEMBER = "メンバー";
