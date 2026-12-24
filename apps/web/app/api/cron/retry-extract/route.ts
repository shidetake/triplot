import { NextResponse } from "next/server";

import { acquireDrainLease, releaseDrainLease } from "@/lib/import/drainLease";
import { fetchGatewayCredits } from "@/lib/import/gatewayCredits";
import {
  DRAIN_BUDGET_MS,
  drainPending,
  reprocessOverQuota,
  retryDueErrors,
} from "@/lib/import/process";
import { createServiceClient } from "@/lib/supabase/service";

// 保留中の抽出を reconcile するエンドポイント。Cloudflare の心拍 Worker が毎分
// DB に仕事の有無（has_due_inbound_work）を聞き、ある時と毎時0分に叩く。状態は DB が持ち、ここは「まだ抽出していない pending」「期限の来た error の
// 再試行」「枠の空いた over_quota の再抽出」を消化する。**件数では区切らず、時間の
// 予算まで進める**（流量を決めるのはレート制限そのもの）。
//
// pending を見るのは、受信時の抽出が取りこぼしたぶんの受け皿。受信時は**ユーザ単位の
// ロックが取れた回だけ**走る（同時に抽出するとマージの候補がお互い見えないため）ので、
// ロックを取れずに降りた回や、途中で死んだ回の分がここに残る。以前はこの受け皿が
// 無く、pending のまま誰にも拾われない行が実際に残っていた。

// 関数の寿命。**プランの上限そのもの**（Hobby は 1〜300 秒。300 を超える値を書くと
// デプロイが `invalid_max_duration` で失敗する＝実測済み）。時間の予算
// （DRAIN_BUDGET_MS）は、走り出した1件ぶんの余裕を引いてこれより内側に取る。
//
// **リテラルで書くこと。** Next はこの segment config を静的に読むので、import した
// 定数を入れるとビルドが "Invalid segment configuration export" で落ちる。なので
// FUNCTION_MAX_SECONDS と同じ値を二重に持つことになる。ズレないように
// functionDuration.test.ts がこの行と定数を突き合わせている。
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "cron not configured" }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createServiceClient();

  // 前の実行がまだ走っていたら、この回は何もしない。重なると同じ行を2回抽出
  // してしまう（下書きが二重にでき、LLM の料金も月間の枠も二重に減る）。
  if (!(await acquireDrainLease(supabase))) {
    return NextResponse.json({ ok: true, skipped: "in progress" });
  }

  let retry;
  try {
    // **1回で何件処理するかは決めない。進める限り進む。** 流量を決めるのは
    // レート制限（429 で打ち切り、次の毎分 cron が再挑戦）で、こちらが件数を
    // 見積もる必要はない。決め打ちの件数は、速い時は無駄に足踏みし、遅い時は
    // 関数の寿命を超えるだけで、どちらの側にも正しい値が無い。
    // 3つの drain で1つの締切を共有する（合計がこの時間を超えない）。
    const deadline = Date.now() + DRAIN_BUDGET_MS;
    await drainPending(supabase, { deadline });
    retry = await retryDueErrors(supabase, { deadline });
    await reprocessOverQuota(supabase, { deadline });
  } finally {
    await releaseDrainLease(supabase);
  }

  // 失敗した回だけ残高を引いて記録する（毎回は引かない）。狙いは診断で、
  // 「レート制限に張り付いている」のか「クレジットが尽きた」のかを後から
  // 切り分けられるようにするため。エラーの文面だけでは区別が付かない。
  // 枯渇時に実際どんなエラーが返るかを観測したら、専用の扱いを足す。
  let credits = null;
  if (retry.rateLimited || retry.failed > 0) {
    credits = await fetchGatewayCredits();
    console.warn(
      `[retry-extract] attempted=${retry.attempted} succeeded=${retry.succeeded} ` +
        `rateLimited=${retry.rateLimited} failed=${retry.failed} ` +
        `balance=${credits ? credits.balance.toFixed(4) : "unknown"}`,
    );
  }

  return NextResponse.json({
    ok: true,
    retry,
    balance: credits?.balance ?? null,
  });
}
