import type { LiveStream } from "void/live";

/** テスト専用。`void/live` の差し替え(setup.ts)。流した通知を、テストが読めるように残す。 */
export const published: Array<{ topic: string; data: unknown }> = [];

export function defineLiveStream(): LiveStream {
  const stream: LiveStream = {
    connect: () => Promise.resolve(new Response(null, { status: 501 })),
    control: () => Promise.resolve(new Response(null, { status: 501 })),
    publish: (topic, data) => {
      published.push({ topic, data });
      return Promise.resolve();
    },
    withEnv: () => stream,
  };
  return stream;
}
