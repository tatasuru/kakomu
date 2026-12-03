/** 招待コードに使う文字(設計 §4.4)。見分けにくい 0/O・1/I を除いた32文字。 */
export const INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 8;

/** parseInviteCode を通した、大文字8文字の招待コード。 */
export type InviteCode = string & { readonly __brand: "InviteCode" };

/**
 * 新しい招待コードを作る。乱数の1バイト(0〜255)を32で割った余りを使う。256 は32で割り切れるので、
 * どの文字も同じ確率で出る(設計 §4.4 の「32で割り切れる範囲の値だけを使う」は、すべての値が当たる)。
 * `fillRandom` はテストで差し替える。
 */
export function generateInviteCode(
  fillRandom: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (bytes) =>
    crypto.getRandomValues(bytes),
): InviteCode {
  const bytes = fillRandom(new Uint8Array(INVITE_CODE_LENGTH));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 使う文字の中から決まった数だけ選んだので、形は満たしている
  return Array.from(bytes, (byte) => INVITE_CODE_ALPHABET[byte % 32]).join("") as InviteCode;
}

const CODE_PATTERN = new RegExp(`^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`);

/**
 * 入力を招待コードにそろえる。全角を半角に、小文字を大文字にし、空白とハイフンを除く。
 * そろえた後に使う文字の8文字でなければ null。
 */
export function parseInviteCode(input: string): InviteCode | null {
  const code = input.normalize("NFKC").replaceAll(/[\s-]/g, "").toUpperCase();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 直前の正規表現で形を確かめた
  return CODE_PATTERN.test(code) ? (code as InviteCode) : null;
}

/** 画面に出す形。4文字ずつハイフンで分ける(`ABCD-EFGH`)。 */
export function formatInviteCode(code: InviteCode): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
