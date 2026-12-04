/**
 * メンバーのアバター(キャンバス「AVATARS」)。色はデザインシステムの色(pink・sky・orange・turquoise・surface)と抹茶。
 * グループに入るとき、そのグループで使われている数が少ないものを、この順で選ぶ(src/server/invites.ts)。
 * 6人までは全員が別の色になる。順番は、少人数のグループで似た色(抹茶とターコイズ)が並ばないように決めた。
 */
export const AVATARS = ["pink", "sky", "orange", "matcha", "turquoise", "white"] as const;

export type Avatar = (typeof AVATARS)[number];

/** グループをつくった人のアバター。 */
export const FIRST_AVATAR: Avatar = AVATARS[0];

/** DB の値をアバターにする。列は null を許すので、知らない値は最初のアバターにする。 */
export function toAvatar(value: string | null | undefined): Avatar {
  return AVATARS.find((avatar) => avatar === value) ?? FIRST_AVATAR;
}
