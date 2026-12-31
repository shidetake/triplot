// 費用の金額として受け付ける値。**0 は受け付ける**（割引で全額引かれて支払いが
// 0円、は実際に起きる）。マイナスと数値でないものは受け付けない。
// DB の expenses_local_price_check と同じ範囲。
export function isValidExpensePrice(price: number): boolean {
  return Number.isFinite(price) && price >= 0;
}

// 入力欄の文字列 → 金額。受け付けられなければ null。
// `Number("")` は 0 になるので、空欄は先に弾く（0円と取り違えて保存しない）。
export function parseExpensePrice(raw: string): number | null {
  const s = raw.trim();
  if (s === "") return null;
  const n = Number(s);
  return isValidExpensePrice(n) ? n : null;
}
