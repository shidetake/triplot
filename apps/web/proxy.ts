import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  // 静的アセットと、cookie のセッションを使わない入口を除いて、全リクエストで
  // Supabase のセッションを refresh する。
  //
  // 除いてよいのは、認証を自分で持っていて cookie を読まない入口だけ:
  //   api/cron/*                      CRON_SECRET
  //   api/inbound-email               INBOUND_EMAIL_SECRET
  //   api/mcp/*                       AI に発行した鍵（Authorization ヘッダ）
  //   apple-app-site-association      誰でも読める固定の中身（.well-known から書き換え）
  // api/feedback と api/shared-place は web から cookie で呼ぶので除かない。
  // 対象の一覧は lib/proxyMatcher.test.ts が確かめる。
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/cron/|api/inbound-email$|api/mcp$|api/mcp/|api/apple-app-site-association$|\\.well-known/apple-app-site-association$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
