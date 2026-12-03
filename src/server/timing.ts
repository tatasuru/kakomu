import type { CloudContext } from "void";

/**
 * loader の中でかかった時間を Server-Timing の見出しで返す(読み方は docs/guidelines/performance.md)。
 * hono/timing は、アプリと Void で hono の版が違い、CloudContext を型の上で受け取れないので、ここで書く。
 * 要求ごとの記録は、要求のオブジェクトをキーにして持つ。
 */
const records = new WeakMap<Request, Array<string>>();

/** promise が終わるまでの時間を、name の項目として記録する。失敗しても記録する。 */
export async function timed<T>(c: CloudContext, name: string, work: Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await work;
  } finally {
    record(c, name, performance.now() - start);
  }
}

/** next() の前後をはかって total として記録し、記録した項目をまとめて見出しに付ける。 */
export async function withServerTiming(c: CloudContext, next: () => Promise<void>) {
  const start = performance.now();
  try {
    await next();
  } finally {
    record(c, "total", performance.now() - start);
    const entries = records.get(c.req.raw) ?? [];
    records.delete(c.req.raw);
    c.header("Server-Timing", entries.join(", "));
  }
}

function record(c: CloudContext, name: string, ms: number) {
  const entries = records.get(c.req.raw) ?? [];
  entries.push(`${name};dur=${ms.toFixed(1)}`);
  records.set(c.req.raw, entries);
}
