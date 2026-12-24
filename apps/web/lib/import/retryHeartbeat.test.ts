import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import worker from "../../../../workers/retry-heartbeat/index.js";

// 心拍 Worker（workers/retry-heartbeat）が「いつ Vercel を叩くか」。
// 叩きすぎると CPU の枠を使い切り、叩かなすぎると取り込みが止まる。

const ENV = {
  RETRY_ENDPOINT_URL: "https://prod.example/retry",
  SUPABASE_URL: "https://prod-db.example",
  SUPABASE_ANON_KEY: "prod-anon",
  CRON_SECRET: "secret",
};
const STAGING_ENV = {
  STAGING_RETRY_ENDPOINT_URL: "https://staging.example/retry",
  STAGING_SUPABASE_URL: "https://staging-db.example",
  STAGING_SUPABASE_ANON_KEY: "staging-anon",
  STAGING_VERCEL_BYPASS: "bypass",
};

const fetchMock = vi.fn<typeof fetch>();
const errorLog = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(errorLog);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
  errorLog.mockReset();
});

// check: DB への確認の答え（ホストごと）。それ以外の宛先は Vercel とみなし 200 を返す。
function answer(check: (host: string) => Response | Error) {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (!url.pathname.startsWith("/rest/v1/")) return new Response("{}");
    const r = check(url.host);
    if (r instanceof Error) throw r;
    return r;
  });
}

async function beatAt(minute: number, env: Record<string, string>) {
  const waits: Promise<unknown>[] = [];
  await worker.scheduled(
    { scheduledTime: Date.UTC(2026, 11, 24, 3, minute) },
    env,
    { waitUntil: (p: Promise<unknown>) => waits.push(p) },
  );
  await Promise.all(waits);
  const urls = fetchMock.mock.calls.map(([u]) => String(u));
  return urls.filter((u) => u.endsWith("/retry"));
}

describe("retry-heartbeat", () => {
  it("仕事が無ければ Vercel を叩かない", async () => {
    answer(() => Response.json(false));
    expect(await beatAt(7, ENV)).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("仕事があれば秘密を付けて叩き、DB には公開用の鍵だけを渡す", async () => {
    answer(() => Response.json(true));
    expect(await beatAt(7, ENV)).toEqual([ENV.RETRY_ENDPOINT_URL]);
    const [check, retry] = fetchMock.mock.calls;
    expect(check[0]).toBe(
      "https://prod-db.example/rest/v1/rpc/has_due_inbound_work",
    );
    expect(JSON.stringify(check[1])).toContain("prod-anon");
    expect(JSON.stringify(check[1])).not.toContain("secret");
    expect(retry[1]?.headers).toEqual({ authorization: "Bearer secret" });
  });

  it("毎時0分は確かめずに叩く（月間上限で止まった行を拾う）", async () => {
    answer(() => Response.json(false));
    expect(await beatAt(0, ENV)).toEqual([ENV.RETRY_ENDPOINT_URL]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["通信の失敗", () => new Error("down")],
    ["関数がまだ無い", () => new Response("{}", { status: 404 })],
    ["真偽値でない答え", () => Response.json({ due: true })],
  ])("確認に失敗したら記録し、10分に1回だけ叩く: %s", async (_, check) => {
    answer(check);
    expect(await beatAt(7, ENV)).toEqual([]);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(await beatAt(20, ENV)).toEqual([ENV.RETRY_ENDPOINT_URL]);
  });

  it("鍵がまだ無くても10分に1回は叩く", async () => {
    answer(() => Response.json(false));
    const env = { ...ENV, SUPABASE_ANON_KEY: "" };
    expect(await beatAt(7, env)).toEqual([]);
    expect(await beatAt(10, env)).toEqual([ENV.RETRY_ENDPOINT_URL]);
    expect(errorLog).toHaveBeenCalledTimes(2);
  });

  it("本番と staging は別々に判断する", async () => {
    answer((host) =>
      host === "staging-db.example" ? Response.json(true) : new Error("down"),
    );
    expect(await beatAt(7, { ...ENV, ...STAGING_ENV })).toEqual([
      STAGING_ENV.STAGING_RETRY_ENDPOINT_URL,
    ]);
    const staging = fetchMock.mock.calls.find(([u]) =>
      String(u).startsWith("https://staging.example"),
    );
    expect(staging?.[1]?.headers).toEqual({
      authorization: "Bearer secret",
      "x-vercel-protection-bypass": "bypass",
    });
  });

  it("叩いて断られたら記録する", async () => {
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith("/retry")
        ? new Response("", { status: 401 })
        : Response.json(true),
    );
    await beatAt(7, ENV);
    expect(errorLog).toHaveBeenCalledWith(
      "retry-extract rejected",
      "production",
      401,
    );
  });
});
