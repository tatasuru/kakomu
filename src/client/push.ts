import { fetch } from "void/client";
import { ref } from "vue";

/**
 * この端末の通知(Web Push)の状態と、オン・オフ(docs/specs/web-push.md)。
 * - unsupported: この環境では使えない。iPhone はホーム画面に追加したアプリでだけ使える
 * - unavailable: サーバーに鍵が置かれていない
 * - denied: 通知を断られている。ブラウザ(iPhone は設定のアプリ)からしか戻せない
 */
export type PushState = "loading" | "unsupported" | "unavailable" | "denied" | "off" | "on";

const SW_URL = "/sw.js";

function supported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** applicationServerKey は base64url の公開鍵をバイト列にして渡す。 */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replaceAll("-", "+").replaceAll("_", "/");
  const raw = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export function usePush() {
  const state = ref<PushState>("loading");
  let publicKey: string | null = null;

  async function refresh() {
    if (!supported()) {
      state.value = "unsupported";
      return;
    }
    try {
      ({ publicKey } = await fetch("/api/push/subscription"));
    } catch {
      state.value = "unavailable";
      return;
    }
    if (Notification.permission === "denied") {
      state.value = "denied";
      return;
    }
    const registration = await navigator.serviceWorker.getRegistration(SW_URL);
    const subscription = await registration?.pushManager.getSubscription();
    state.value = subscription ? "on" : "off";
    // 同じ端末で前に別の人がオンにしていると、宛先はその人のまま残り、その人あての通知がこの端末に届く。
    // オンと出す端末は、今の人の宛先として保存し直す(サーバーは endpoint が同じ行を今の人に付け替える)。
    if (subscription) {
      await saveSubscription(subscription).catch(() => undefined);
    }
  }

  /** 許可を頼むので、ボタンを押したときにだけ呼ぶ(iOS は人の操作の後でないと頼めない)。 */
  async function enable() {
    if (!publicKey) {
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      state.value = permission === "denied" ? "denied" : "off";
      return;
    }
    const registration = await navigator.serviceWorker.register(SW_URL);
    await navigator.serviceWorker.ready;
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
      }));
    await saveSubscription(subscription);
    state.value = "on";
  }

  async function disable() {
    await forgetThisDevice();
    state.value = "off";
  }

  return { state, refresh, enable, disable };
}

/** この端末の宛先を、今ログインしている人の宛先として保存する。 */
function saveSubscription(subscription: PushSubscription) {
  const json = subscription.toJSON();
  return fetch("/api/push/subscription", {
    method: "PUT",
    body: {
      endpoint: json.endpoint ?? "",
      keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
    },
  });
}

/**
 * この端末の通知をやめる。サーバーの宛先を消してから、ブラウザの購読も解く。
 * ログアウトでも呼ぶ。残すと、ログアウトした人あての通知がこの端末に届き続ける。
 */
export async function forgetThisDevice() {
  if (!supported()) {
    return;
  }
  const registration = await navigator.serviceWorker.getRegistration(SW_URL);
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await fetch("/api/push/subscription", {
      method: "DELETE",
      body: { endpoint: subscription.endpoint },
    });
    await subscription.unsubscribe();
  }
}

/** 自分の端末すべてに試しの通知を送る。OS の設定で止まっていないかを確かめる。 */
export function sendTestPush() {
  return fetch("/api/push/test", { method: "POST" });
}
