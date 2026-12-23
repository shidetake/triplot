import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { floorToMinute, MINUTE_MS } from "@triplot/shared/calendarNow";

// 今の時刻（分の頭に丸めた ms）。分が変わるたびに描き直す（web の
// use-now-minute.ts と対）。バックグラウンドではタイマーが止まるので、前面に
// 戻った時にも読み直す。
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
  schedule();
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") tick();
  });
  return () => {
    clearTimeout(timer);
    sub.remove();
  };
}

export function useNowMinute(): number {
  return useSyncExternalStore(subscribe, () => floorToMinute(Date.now()));
}
