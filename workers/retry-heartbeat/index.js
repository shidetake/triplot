// Cloudflare Cron Worker: 取り込みの再試行を駆動する「心拍」。
//
// 毎分、まず Supabase に「今やる仕事があるか」（has_due_inbound_work）を聞き、
// **ある時だけ** Next.js の /api/cron/retry-extract を叩く。仕事が無いのに毎分
// 叩くと、Vercel の関数を起こすだけで無料枠の CPU を使ってしまう。
//
// 状態は持たない（真実は DB の行）。inbound-email Worker とは別にしている:
// 無関係な関心事で、共有する状態も無く、秘密も別なので最小権限になる。
//
// 確かめずに叩くのは次の2つの時:
//   - 毎時0分。月間上限で止まっている行（over_quota）は「仕事」に数えないので、
//     ここで拾う。確認の側に見落としがあった時の受け皿も兼ねる。
//   - 確認に失敗していて、分が10の倍数の時。確認が壊れたままでも取り込みは
//     止まらない。毎分にしないのは、壊れたことに気付かないまま CPU を使い
//     続けないため（一瞬の失敗なら次の分の確認で足りる）。
//
// 必要な環境変数（URL は wrangler.jsonc、鍵は Cloudflare 側にだけ置く）:
//   RETRY_ENDPOINT_URL      叩く先
//   SUPABASE_URL            確認する先
//   SUPABASE_ANON_KEY       Supabase の公開用の鍵（web と同じもの）
//   CRON_SECRET             Vercel の同名 env と同じ値（Production と Preview で共通）
// staging は同じものを STAGING_ を付けて持つ。STAGING_RETRY_ENDPOINT_URL が
// 無ければ staging には何もしない。
//   STAGING_VERCEL_BYPASS   Vercel の Protection Bypass for Automation の値
//
// Cron Trigger: "* * * * *"（毎分。wrangler.jsonc の triggers）。
// デプロイ: npm run workers:deploy -- retry-heartbeat

const CHECK_TIMEOUT_MS = 10_000;
const FALLBACK_EVERY_MINUTES = 10;

function targets(env) {
  const list = [
    {
      label: "production",
      endpoint: env.RETRY_ENDPOINT_URL,
      supabaseUrl: env.SUPABASE_URL,
      anonKey: env.SUPABASE_ANON_KEY,
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    },
  ];
  if (env.STAGING_RETRY_ENDPOINT_URL) {
    const headers = { authorization: `Bearer ${env.CRON_SECRET}` };
    if (env.STAGING_VERCEL_BYPASS) {
      headers["x-vercel-protection-bypass"] = env.STAGING_VERCEL_BYPASS;
    }
    list.push({
      label: "staging",
      endpoint: env.STAGING_RETRY_ENDPOINT_URL,
      supabaseUrl: env.STAGING_SUPABASE_URL,
      anonKey: env.STAGING_SUPABASE_ANON_KEY,
      headers,
    });
  }
  return list;
}

// 今やる仕事があるか。確かめられなければ例外（「無い」と取り違えない）。
async function hasDueWork({ supabaseUrl, anonKey }) {
  if (!supabaseUrl || !anonKey) throw new Error("supabase not configured");
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/has_due_inbound_work`, {
    method: "POST",
    headers: { apikey: anonKey, "content-type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`status ${res.status}`);
  const due = await res.json();
  if (typeof due !== "boolean") throw new Error("unexpected response");
  return due;
}

async function shouldTrigger(target, minute) {
  if (minute === 0) return true;
  try {
    return await hasDueWork(target);
  } catch (err) {
    console.error("due check failed", target.label, String(err));
    return minute % FALLBACK_EVERY_MINUTES === 0;
  }
}

// 断られた時（401・Vercel の保護による 403 等）も記録する。通信の失敗だけを
// 拾っていると、叩けていないことに気付けない。
async function trigger({ endpoint, headers, label }) {
  try {
    const res = await fetch(endpoint, { headers });
    if (!res.ok) console.error("retry-extract rejected", label, res.status);
  } catch (err) {
    console.error("retry-extract trigger failed", label, String(err));
  }
}

async function beat(target, minute) {
  if (await shouldTrigger(target, minute)) await trigger(target);
}

const handler = {
  async scheduled(event, env, ctx) {
    const minute = new Date(event.scheduledTime).getUTCMinutes();
    for (const target of targets(env)) ctx.waitUntil(beat(target, minute));
  },
};

export default handler;
