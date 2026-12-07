import { connectLiveStream } from "void/live/client";
import type { LiveClient } from "void/live/client";
import type { Item } from "../../shared/items";
import { groupTopic } from "../../shared/live";
import type { LiveEvent } from "../../shared/live";

/** 自分の画面の操作の通知なら null(返事で反映済み。設計 §7.2)。ほかの画面の変更なら、その品目の行。 */
export function othersItems(
  event: Extract<LiveEvent, { type: "items" }>,
  clientId: string,
): ReadonlyArray<Item> | null {
  return event.clientId === clientId ? null : event.items;
}

/** つなぎ直すまでの待ち。続けて切れたら倍にしていく(live の枠を使い切った日に、読み直しを繰り返さないため)。 */
const RETRY_MS = 2000;
const RETRY_MAX_MS = 60_000;

export type GroupLiveOptions = {
  groupId: string;
  liveEpoch: number;
  /** この画面の id。品目の API に付けて送り、自分の操作の通知を見分ける。 */
  clientId: string;
  /** ほかのメンバーが品目を変えた。 */
  onItems: (items: ReadonlyArray<Item>) => void;
  /** 画面を読み直す(loader をもう一度呼ぶ)。外されていれば loader が `/` へ送る。 */
  reload: () => Promise<void>;
  /**
   * 画面のデータが少し前に読んだもの(先読み)か。そうなら、はじめに購読した後にも読み直す。
   * 読んでから購読するまでの間の変更は、通知では届かないため。
   */
  stale?: boolean;
};

/**
 * リストの画面で、グループのトピックを購読する(設計 §7.1)。画面が前面にある間だけつなぐ。
 *
 * - `hidden` で SSE を閉じる。`visible` に戻ったら、購読してから読み直し、読み直す間に届いた通知はその後に当てる。
 *   読み直してから購読すると、その間の変更を取りこぼすため。
 * - 切れたら(デプロイ・通信の切れ目)、少し待ってつなぎ直し、読み直す。配送は「最大1回」なので(設計 §7.3)。
 * - members の通知で liveEpoch が上がったら、新しいトピックを購読し直す。断られたら読み直す。
 *   外されていれば loader が `/` へ送り、liveEpoch がさらに上がっていれば updateEpoch で購読し直す。
 */
export function startGroupLive(options: GroupLiveOptions) {
  const { groupId, clientId, onItems, reload } = options;
  let epoch = options.liveEpoch;
  let client: LiveClient | null = null;
  /** 購読の世代。閉じた・購読し直した後に、前の購読の結果を当てない。 */
  let generation = 0;
  /** 読み直しの間に届いた通知。読み直していないときは null。 */
  let queued: Array<LiveEvent> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryMs = RETRY_MS;

  function handle(event: LiveEvent) {
    if (queued) {
      queued.push(event);
      return;
    }
    switch (event.type) {
      case "items": {
        const items = othersItems(event, clientId);
        if (items) {
          onItems(items);
        }
        break;
      }
      case "stores":
      case "requests":
      case "dinner":
        void reload().catch(() => undefined);
        break;
      case "members":
        updateEpoch(event.liveEpoch);
        break;
    }
  }

  function close() {
    generation += 1;
    clearTimeout(retryTimer);
    retryTimer = undefined;
    client?.close();
    client = null;
    queued = null;
  }

  function lost() {
    close();
    if (document.visibilityState === "visible") {
      retryTimer = setTimeout(() => void subscribe(true), retryMs);
      retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
    }
  }

  async function subscribe(withReload: boolean) {
    const current = ++generation;
    if (!client) {
      // 切れたときは、void/live のつなぎ直しを使わずに閉じて、読み直しと一緒につなぎ直す。
      const opened = connectLiveStream("/live", {
        onError: () => client === opened && lost(),
      });
      client = opened;
    }
    queued = withReload ? [] : null;
    try {
      await client.subscribe<LiveEvent>({
        id: "group",
        topic: groupTopic(groupId, epoch),
        onEvent: ({ data }) => handle(data),
      });
    } catch {
      if (current === generation) {
        queued = null;
        await reload().catch(() => undefined);
      }
      return;
    }
    retryMs = RETRY_MS;
    if (withReload) {
      await reload().catch(() => undefined);
    }
    if (current === generation && queued) {
      const events = queued;
      queued = null;
      events.forEach(handle);
    }
  }

  /** 新しい liveEpoch(members の通知・読み直した loader)。上がっていれば、つないでいる間は購読し直す。 */
  function updateEpoch(next: number) {
    if (next > epoch) {
      epoch = next;
      if (client) {
        void subscribe(true);
      }
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === "hidden") {
      close();
    } else if (!client) {
      clearTimeout(retryTimer);
      void subscribe(true);
    }
  }

  document.addEventListener("visibilitychange", onVisibilityChange);
  if (document.visibilityState === "visible") {
    void subscribe(options.stale ?? false);
  }

  return {
    updateEpoch,
    stop() {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      close();
    },
  };
}
