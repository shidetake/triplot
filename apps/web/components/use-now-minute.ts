"use client";

import { useSyncExternalStore } from "react";

import { floorToMinute, MINUTE_MS } from "@triplot/shared/calendarNow";

// 今の時刻（分の頭に丸めた ms）。分が変わるたびに描き直す。サーバー描画では
// null（サーバーの時刻で描くと、ブラウザで描いたものと食い違う）。
// 隠れたタブではタイマーが遅れるので、表示に戻った時にも読み直す。
function subscribe(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(tick, MINUTE_MS - (Date.now() % MINUTE_MS));
  };
  const tick = () => {
    onChange();
    schedule();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") tick();
  };
  schedule();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

export function useNowMinute(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => floorToMinute(Date.now()),
    () => null,
  );
}
