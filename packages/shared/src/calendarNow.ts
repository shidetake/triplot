import { parseWall, utcMsToWallClock, type Schedule } from "./schedule";

// 週カレンダーの「今日」と現在時刻の線の位置（純粋関数。web / RN 共用）。
//
// 時計は**カレンダーが今見せている人のもの**で、端末のタイムゾーンは使わない。
// 列の日付で探すだけでは決まらない場面が2つある:
//  - 時計が戻る便の前後では、同じ日付の列が出発側と到着側に2つある
//  - 同じ日のうちに時刻が進んで着く便は列を割らないので、列の途中で時計が替わる
// なので、まず「その人が今どの移動のどちら側にいるか」を絶対時刻で決めてから、
// その側の時間帯で日付と時刻を読む（docs/design/timezone.md 3.8 節）。

export type NowPosition = {
  /** 今日の列（1つだけ） */
  columnKey: string;
  /** 0時からの通算分 */
  minutes: number;
};

/** 今がこのカレンダーのどこか。表示範囲に今が無ければ null。 */
export function nowPosition(
  schedule: Pick<Schedule, "columns" | "viewerClock">,
  nowMs: number,
): NowPosition | null {
  const { columns, viewerClock } = schedule;

  // tz で読んだ今日の列を from 列目以降から探す（出発側と到着側に同じ日付が
  // あっても、過ぎた側の列には戻らない）。
  const find = (tz: string, from: number): NowPosition | null => {
    const now = parseWall(utcMsToWallClock(nowMs, tz));
    const col = columns.find((c, i) => i >= from && c.date === now.date);
    return col ? { columnKey: col.key, minutes: now.minutes } : null;
  };

  const leg = viewerClock.legs.filter((l) => l.departMs <= nowMs).at(-1);
  if (!leg) return viewerClock.startTz ? find(viewerClock.startTz, 0) : null;

  const arriveIndex = columns.findIndex((c) => c.key === leg.arriveColumnKey);
  if (nowMs >= leg.arriveMs) return find(leg.arriveTz, arriveIndex);

  // 移動中。出発地の時計で進め、出発日が終わったら到着側の列に移る。どちらの
  // 列にも無い時刻（日付変更線を越えて暦の1日が飛ぶ便の途中）は出さない。
  const depart = parseWall(utcMsToWallClock(nowMs, leg.departTz));
  const departCol = columns.find((c) => c.key === leg.departColumnKey);
  if (departCol?.date === depart.date) {
    return {
      columnKey: departCol.key,
      // 1つの列で完結する便では、出発地の時計が到着時刻（到着地の時計）を
      // 先に追い越すことがある。到着前に便のブロックを抜けないよう下端で待つ。
      minutes:
        leg.departColumnKey === leg.arriveColumnKey
          ? Math.min(depart.minutes, leg.arriveMin)
          : depart.minutes,
    };
  }
  const arrive = parseWall(utcMsToWallClock(nowMs, leg.arriveTz));
  return columns[arriveIndex]?.date === arrive.date
    ? { columnKey: leg.arriveColumnKey, minutes: arrive.minutes }
    : null;
}

export const MINUTE_MS = 60_000;

/** その瞬間が属する分の頭（分が変わった時だけ描き直すための丸め）。 */
export function floorToMinute(ms: number): number {
  return Math.floor(ms / MINUTE_MS) * MINUTE_MS;
}

/**
 * 現在時刻の線の太さ（px）。3倍の画面で2画素、2倍・1倍の画面で1画素になる値。
 * 描く側が必ず整数の画素に揃える（端数のまま描くとにじんだり、時刻によって
 * 太さが変わったりする）。
 */
export const NOW_LINE_PX = 2 / 3;

/** 日の列の領域の中での位置と大きさ（px）。 */
export type Rect = { left: number; width: number; top: number; height: number };

/**
 * 現在時刻の線のうち、予定に隠れない区間（左から順）。top は線の上端。
 *
 * 線を予定の下に敷くだけにしないのは、非公開・自分が参加していない・未確定の
 * 予定が半透明の色で塗られていて、下の線がほぼそのまま透けるため。
 */
export function nowLineGaps(
  top: number,
  totalWidth: number,
  blocks: readonly Rect[],
): { left: number; width: number }[] {
  const center = top + NOW_LINE_PX / 2;
  const covers = blocks
    .filter((b) => b.top <= center && center < b.top + b.height)
    .sort((a, b) => a.left - b.left);
  const gaps: { left: number; width: number }[] = [];
  let x = 0;
  for (const b of covers) {
    if (b.left > x) gaps.push({ left: x, width: b.left - x });
    x = Math.max(x, b.left + b.width);
  }
  if (x < totalWidth) gaps.push({ left: x, width: totalWidth - x });
  return gaps;
}
