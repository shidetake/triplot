import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";

import { config } from "@/proxy";

// proxy.ts がどのリクエストで動くか。外しすぎるとセッションが更新されず
// ログインが切れ、外し足りないと要らない CPU を使う。

const runs = (path: string) =>
  unstable_doesMiddlewareMatch({
    config,
    nextConfig: {},
    url: `https://triplot.app${path}`,
  });

describe("proxy の対象", () => {
  it.each([
    "/",
    "/trips",
    "/trips/abc123DEF4",
    "/trips/abc123DEF4?_rsc=1",
    "/trips/abc123DEF4/notes/new",
    "/join/token",
    "/ai",
    "/admin",
    "/admin/users",
    "/oauth/consent",
    "/auth/callback",
    // web から cookie で呼ぶ API
    "/api/feedback",
    "/api/shared-place",
    // 除いたものと頭が同じだけの別の入口
    "/api/mcp-other",
    "/api/inbound-email-other",
    "/api/cronos",
  ])("動く: %s", (path) => {
    expect(runs(path)).toBe(true);
  });

  it.each([
    "/api/cron/retry-extract",
    "/api/cron/expire-inbound",
    "/api/cron/user-stats-daily",
    "/api/inbound-email",
    "/api/mcp",
    "/api/mcp/oauth-protected-resource",
    "/api/apple-app-site-association",
    "/.well-known/apple-app-site-association",
    "/_next/static/chunks/a.js",
    "/icon.png",
  ])("動かない: %s", (path) => {
    expect(runs(path)).toBe(false);
  });
});
