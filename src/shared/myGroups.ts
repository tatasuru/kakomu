/** グループの切り替え(F-2.7)に出す、自分が入っているグループ。 */
export type MyGroup = {
  id: string;
  name: string;
  role: "owner" | "member";
  memberCount: number;
};

// `/g/:groupId` の下のページの loader が入れる、ページをまたぐ値(src/server/page.ts)。
// レイアウトのサイドバーと帯の切り替えが useShared() で読む。ほかのページでは空。
declare module "void" {
  interface CloudContextVariables {
    shared: { myGroups?: ReadonlyArray<MyGroup> };
  }
}
