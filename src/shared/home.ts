import { routeUrl } from "void/routes";

/** グループに入ったときに最初に開く画面(料理・食材)。起動・ログイン・参加の後と、設定から戻る先に使う。 */
export const groupHome = (groupId: string) =>
  routeUrl("/g/[groupId]/dish", { params: { groupId } });
