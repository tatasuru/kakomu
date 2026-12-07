import type { Avatar } from "./avatars";

/** 1人が入れるグループの数(F-2.3)。つくったものと参加したものを合わせて数える。 */
export const MAX_GROUPS_PER_USER = 3;

/** グループの切り替え(F-2.7)に出す、自分が入っているグループ。 */
export type MyGroup = {
  id: string;
  name: string;
  role: "owner" | "member";
  /** このグループでの自分のアバター。 */
  myAvatar: Avatar;
  /** メンバー全員のアバター(入った順)。数を人数として使うので、切り詰めない。 */
  avatars: Array<Avatar>;
};

// `/g/:groupId` の下のページの loader が入れる、ページをまたぐ値(src/server/page.ts)。
// レイアウトのサイドバーと帯の切り替えが useShared() で読む。ほかのページでは空。
declare module "void" {
  interface CloudContextVariables {
    shared: {
      myGroups?: ReadonlyArray<MyGroup>;
      /** おしらせのタブに出す数字(返事を待たれている依頼の数)。 */
      newsCount?: number;
      /** 料理・食材のタブに印を出すか(家族が夕飯を聞いていて、自分が答えていない)。 */
      dinnerWaiting?: boolean;
    };
  }
}
