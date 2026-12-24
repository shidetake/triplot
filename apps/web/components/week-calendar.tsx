"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslations } from "next-intl";

import {
  eventBlockColors,
  eventSelectedBorder,
  GREEN_HUE,
  pickEventColor,
  type EventColor,
} from "@triplot/shared/eventColor";
import { dimPair } from "@triplot/shared/colorRoles";
import {
  formatMinutes,
  parseWall,
  type Schedule,
  type ScheduleEvent,
} from "@triplot/shared/schedule";
import {
  canMoveEvent,
  grabOffsetMinutes,
  movedEventTiming,
  type MovedTiming,
} from "@triplot/shared/calendarMove";
import {
  NOW_LINE_PX,
  nowLineGaps,
  nowPosition,
  type Rect,
} from "@triplot/shared/calendarNow";
import { snapMinutes } from "@triplot/shared/calendarZoom";
import {
  computeGhostLaneOverrides,
  GHOST_LANE_KEY,
} from "@triplot/shared/ghostLanes";
import { dotStyle, ld } from "@/lib/themeColor";

import { CheckIcon } from "./icons";
import { ReservationIcon } from "./reservation-icon";
import { useNowMinute } from "./use-now-minute";
import { cn } from "@/lib/utils";

// 予約マーカー（タイトル先頭）。意味は凡例（schedule-section）で補足する:
//  - 要予約（未）= チケットアイコン（黄色で視認しやすい）
//  - 予約済 = 淡色チェック
// ブロックの地色（種別/個人色）はそのまま。
function ReservationMark({ ev }: { ev: ScheduleEvent }) {
  if (!ev.needsReservation) return null;
  return ev.reservationDone ? (
    <CheckIcon
      size={12}
      className="mr-0.5 inline-block shrink-0 align-middle opacity-70"
    />
  ) : (
    <ReservationIcon size={12} className="mr-0.5" />
  );
}

const GUTTER = 48; // 時刻ガター幅 px
const HOUR_PX = 29; // 1時間の高さ px（従来48の約6割）
// 時刻を置く刻み。**決まっているのは px の側**（指で狙える幅）なので、今の
// 縮尺から導く（shared の snapMinutes。RN はピンチで縮尺が変わるので刻みも
// 変わるが、web は高さが固定なので常に30分になる）。
const SNAP_MIN = snapMinutes(HOUR_PX);
const ALLDAY_ROW = 22; // 終日バー1行の高さ px
const MIN_BLOCK = 16; // イベントブロックの最低高さ px
// 「今」の色（ui-guidelines「セマンティック色」）。今日の列の地と、線・丸。
const TODAY_BG = "bg-red-600/5 dark:bg-red-400/10";
const NOW_BG = "bg-red-600 dark:bg-red-400";
// 予定の下をくぐる所の線（予定の上に重ねる、かすかな赤）。
const NOW_UNDER_LINE = "text-red-600/10 dark:text-red-400/10";
const NOW_LINE = "text-red-600 dark:text-red-400";
// 線の太さは shared の NOW_LINE_PX（2/3px）＝3倍の画面で2画素、2倍・1倍の画面で1画素。高さ 2/3px の箱に
// すると、縦の端数しだいで Safari の線が1画素に痩せる。大きめの透明な箱の中に
// 塗れば、箱の丸めで動くのは線の位置（1画素）だけで、太さは変わらない。
const NOW_LINE_LEAD = 4; // 箱の上端から線まで
const NOW_LINE_STYLE = {
  height: NOW_LINE_LEAD * 2,
  background: `linear-gradient(transparent ${NOW_LINE_LEAD}px, currentColor ${NOW_LINE_LEAD}px ${NOW_LINE_LEAD + NOW_LINE_PX}px, transparent ${NOW_LINE_LEAD + NOW_LINE_PX}px) no-repeat`,
};

// 「時刻の行」と「タイトルの行」の2行が収まるブロックの高さ（px）。
// 上の余白 2（py-0.5）＋時刻 12.5（text-[10px]・leading-tight）＋
// タイトル 15（text-xs・leading-tight）。
//
// これより低いブロックは、**タイトルを先に、時刻をその後ろに同じ行で**書く
// （Google カレンダーの短い予定と同じ）。時刻を先頭に置いたままだと、短い
// 予定では時刻の行だけで高さを使い切り、予定名が1文字も見えなかった。
// 幅が足りない時は時刻の側が次の行に落ち、ブロックが切る＝予定名は必ず残る。
const TWO_ROW_HEADER_PX = 30;
// 未確定の下書きは時刻の行に「未確定」チップが付き、狭い列ではそれが次の行に
// 落ちる。その1行（text-[9px] ＋行の間隔 4）も見込む。見込まないと、1時間
// ほどの下書きで「時刻／未確定」の2行が高さを使い切り、予定名が見えなかった。
const DRAFT_BADGE_ROW_PX = 15;

export type Anchor = { x: number; y: number };

// PC ドラッグで描画中の可変長ゴースト。状態は親で持つ（form 開閉と
// ライフサイクルを合わせるため）。columnIndex は schedule.columns 基準。
export type PcDragRender = {
  columnIndex: number;
  startMin: number;
  endMin: number;
};

// 終日帯を PC でドラッグして選んでいる列の範囲（両端を含む）。PcDragRender と
// 同じく、フォームが開いている間も残すため状態は親で持つ。
export type AllDayDragRender = { fromCol: number; toCol: number };

function colWidth(n: number): number {
  // 1日の横幅は従来（200/150/120）の約6割
  if (n <= 3) return 120;
  if (n <= 6) return 90;
  return 72;
}

// 高密度な週ビューは時の先頭ゼロを落として横幅を詰める（"9:00"）。
// 整形ロジックは lib の formatMinutes 一本（ここは padHour=false の部分適用だけ）。
const hhmm = (min: number) => formatMinutes(min, false);

// 複数日にまたがる予定は日ごとに複数ブロックへ分割されるが、ブロックごとの
// topMin/endMin（その日の中で見える範囲だけ）をそのまま出すとブロックごとに
// 違う時刻が出て統一感がない。日をまたぐ予定だけ、どのブロックにも同じ
// 「開始 - 終了」（元の startAt/endAt）を出す。単日の予定は今まで通り。
function spanLabel(ev: {
  startAt: string;
  endAt: string | null;
}): string | null {
  if (!ev.endAt) return null;
  const s = parseWall(ev.startAt);
  const e = parseWall(ev.endAt);
  if (e.date === s.date) return null;
  return `${hhmm(s.minutes)} - ${hhmm(e.minutes)}`;
}

export function WeekCalendar({
  schedule,
  viewer = null,
  placeName,
  selectedEventId,
  myMemberId,
  activeMemberCount,
  memberHueById,
  pcDrag,
  onPcDragChange,
  allDayDrag,
  onAllDayDragChange,
  onSlotClick,
  onAllDaySlotClick,
  onEventClick: onEventClickProp,
  onEventMove,
  formOpen,
  className,
}: {
  schedule: Schedule;
  // 「誰の時計で見るか」の切り替え。**時刻ガターの頭（左上の角）**に置く
  // （ガターは時間軸そのものなので、「誰の時間軸か」はその頭に書く）。
  // 年表が分かれていない旅行では null＝角は空のまま。
  viewer?: ReactNode;
  placeName: (placeId: string | null) => string | null;
  selectedEventId: string | null;
  // 自分が participants に含まれない予定（=別行動）を薄く描くために必要。
  myMemberId: string;
  // ブロック色の判定に必要。全 active member 数と、id→hue の辞書。
  activeMemberCount: number;
  memberHueById: Map<string, number | null>;
  // PC ドラッグの可変長ゴースト。フォームが開いている間も残したいので
  // 状態は親(ScheduleSection)持ち。閉じる/確定で親が null クリアする。
  pcDrag: PcDragRender | null;
  onPcDragChange: (next: PcDragRender | null) => void;
  onSlotClick: (
    date: string,
    tz: string,
    minutes: number,
    anchor: Anchor,
    // PC ドラッグで終了時刻を確定した時のみ渡される（タップ/クリックは省略）
    endMinutes?: number,
  ) => void;
  // 終日帯の PC ドラッグ。pcDrag と同じく親持ち。onAllDayDragChange には引いた
  // 列を渡し、allDayDrag には枠として出す列（保存した時に置かれる列。親が
  // allDayDragSpan で縮める）が返ってくる。
  allDayDrag: AllDayDragRender | null;
  onAllDayDragChange: (next: AllDayDragRender | null) => void;
  // 終日帯の空きから終日予定を追加する。列の範囲（schedule.columns 基準、
  // 両端を含む）を渡す。PC はクリック＝1列・横ドラッグ＝複数列、スマホは
  // 長押し→横ドラッグで1列を選ぶ。
  onAllDaySlotClick: (fromCol: number, toCol: number, anchor: Anchor) => void;
  onEventClick: (eventId: string, anchor: Anchor) => void;
  // 確定済みの予定を掴んで別の日時へ動かす（RN の週カレンダーと同じ）。
  // 渡されなければ掴めない（＝押すだけ）。
  onEventMove?: (event: ScheduleEvent, to: MovedTiming) => void;
  // フォーム（追加・編集）が開いているか。開いている間のクリックはフォームを
  // 閉じるだけにする（外側のクリックで閉じるのはフォーム自身）。新しい場所で
  // 開き直すと、閉じたつもりが別のフォームが出てくることになる。
  formOpen: boolean;
  // 呼び出し側で外枠（余白・角丸・高さ）を上書きしたい時に渡す（モバイルタブの全画面化等）。
  className?: string;
}) {
  // フォームが開いている間は、予定を押しても開かない（フォームが閉じるだけ）。
  // 判定は「押した瞬間に開いていたか」で行う。フォームはマウスを離した時に
  // 閉じるので、予定の click が届く頃にはもう formOpen が false になっている。
  const pressedWhileFormOpenRef = useRef(false);
  const onEventClick = (eventId: string, anchor: Anchor) => {
    if (pressedWhileFormOpenRef.current) return;
    onEventClickProp(eventId, anchor);
  };
  const tSched = useTranslations("schedule");
  // 自分が「明示参加者リスト」から外れている＝別行動の予定か。
  // 全員参加なら当然自分も含まれる。
  const isMyEvent = (e: ScheduleEvent): boolean => {
    if (e.participantsEveryone) return true;
    return e.participantMemberIds.includes(myMemberId);
  };

  // 予定ブロックの色（参加者構成＋visibility で決まる、種別は問わない）。
  const colorOf = (e: ScheduleEvent): EventColor =>
    pickEventColor({
      visibility: e.visibility,
      participantsEveryone: e.participantsEveryone,
      participantMemberIds: e.participantMemberIds,
      activeMemberCount,
      memberHueById,
      myMemberId,
    });

  // mixed（2名以上・全員未満）の予定に出す参加者ドット列。「誰が参加か」を各
  // メンバーの hue ドットで示す。N 人でも横に並ぶだけで破綻しない。hue 未割当は
  // 中立グレーのドット。自分が参加している時は地色が自分の hue になるので、自分
  // のドットは地色に埋もれて見えなくなる → 自分は除外する。
  const participantDots = (e: ScheduleEvent) => (
    <span className="inline-flex shrink-0 items-center gap-0.5">
      {e.participantMemberIds
        .filter((id) => id !== myMemberId)
        .map((id) => {
          const hue = memberHueById.get(id);
          return (
            <span
              key={id}
              className="h-1.5 w-1.5 rounded-full"
              style={dotStyle(hue)}
            />
          );
        })}
    </span>
  );

  // 取り込み下書き（未確定）の見た目。メール取り込みの draft はまだ実データが
  // 無く参加者/公開範囲が未定なので、参加者構成に基づく色分けより優先して
  // warning(amber)＋破線で「未確定」を示す（ui-guidelines のセマンティック色）。
  // border 自体もここで持つ（呼び出し側の器は枠線なし統一で border class を
  // 持たないため、下書きの枠だけは自前で足す＝終日バーの下書きと同じ形）。
  const draftAppearance = (
    sel: boolean,
    hov: boolean,
  ): { className: string; style?: React.CSSProperties } => ({
    className: `border border-dashed border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/50 dark:bg-amber-400/10 dark:text-amber-300 ${sel ? "z-10 ring-1 ring-amber-500" : ""} ${hov ? "bg-amber-100 dark:bg-amber-400/20" : ""}`,
  });

  // 予定ブロックの見た目（枠線なし・地色濃いめ）。終日バー／timed／transit の
  // 3箇所で共通。以前は「終日バー＝枠線なし」「それ以外＝枠線あり」の2系統
  // だったが、分ける意味が無い＝実機で見比べて枠線なしに統一した
  // （旧 blockAppearance は削除。selected/private/mixed は Tailwind class、
  // green と hue は inline style）。
  // dim = 自分が参加していない予定。**予定ごと半透明にはしない**。半透明は
  // 中に乗る参加者の点まで薄くするが、参加していない予定で一番知りたいのは
  // 「誰の予定か」＝点なので、地と文字だけを半分の濃さ（ページ地と半々に
  // 混ぜた色）で塗り、点はそのまま見せる（ui-guidelines「予定の色」）。
  const eventAppearance = (
    color: EventColor,
    sel: boolean,
    hov: boolean,
    isDraft: boolean,
    dim: boolean,
  ): { className: string; style?: React.CSSProperties } => {
    if (isDraft) {
      const d = draftAppearance(sel, hov);
      return dim ? { ...d, className: `${d.className} opacity-50` } : d;
    }
    // 選択は地色を保ったまま同系色の濃い枠（inset なので隣接ブロックに被らない）。
    // 塗り替えると選択した瞬間に誰の予定か分からなくなる（ui-guidelines の blue 節）。
    if (color.kind === "private") {
      return {
        className: `${hov ? "bg-foreground/25" : "bg-foreground/15"} text-foreground${sel ? " z-10 ring-2 ring-inset ring-foreground/40" : ""}`,
      };
    }
    if (color.kind === "mixed" && color.selfHue == null) {
      // 自分不参加: private と同系の neutral を半分の濃さで（上の dim の説明）。
      return {
        // text-foreground/50 の直後に ${ を続けない（Tailwind がクラス名として
        // 拾えず CSS が生成されない）。
        className: `text-foreground/50 ${hov ? "bg-foreground/[0.125]" : "bg-foreground/[0.075]"}${sel ? " z-10 ring-2 ring-inset ring-foreground/40" : ""}`,
      };
    }
    // mixed（自分参加）は自分の hue を地色に（各自の画面で違って見える）。
    const hue =
      color.kind === "mixed"
        ? color.selfHue!
        : color.kind === "green"
          ? GREEN_HUE
          : color.hue;
    return {
      className: sel ? "z-10" : "",
      style: (() => {
        const c = eventBlockColors(hue, hov);
        return {
          backgroundColor: ld(dim ? dimPair(c.bg) : c.bg),
          color: ld(dim ? dimPair(c.fg) : c.fg),
          ...(sel
            ? { boxShadow: `inset 0 0 0 2px ${ld(eventSelectedBorder(hue))}` }
            : null),
        };
      })(),
    };
  };
  const { groups, columns, timed, transits, allDayBars, allDayRowCount } =
    schedule;

  // 列の起点TZ（column.tz）はその列の間ずっと一定値だが、同日内で前進する
  // 乗継（buildSchedule が新しい列を作らず同じ列を再利用するケース）が
  // 列の途中にあると、到着時刻より後は本当は到着側のTZになっている。
  // 長押しで新規予定を作るときはその境界を跨いで押されうるので、押した
  // 時刻込みで解決し直す（表示上の列そのものは分けない設計を維持したまま）。
  const tzAtMinute = (
    column: (typeof columns)[number],
    minutes: number,
  ): string => {
    let tz = column.tz;
    let bestArriveMin = -1;
    for (const t of transits) {
      if (
        t.departColumnKey === column.key &&
        t.arriveColumnKey === column.key &&
        t.arriveMin <= minutes &&
        t.arriveMin > bestArriveMin
      ) {
        tz = t.event.endTz ?? tz;
        bestArriveMin = t.arriveMin;
      }
    }
    return tz;
  };

  const COL = colWidth(columns.length);
  // 縦軸は常に 0:00〜24:00 固定（添付図と同じ）
  const winStart = 0;
  const winEnd = 24 * 60;
  const bodyH = ((winEnd - winStart) / 60) * HOUR_PX;
  const totalW = columns.length * COL;

  const colIndexByKey = useMemo(
    () => new Map(columns.map((c, i) => [c.key, i])),
    [columns],
  );

  // 今日の列と現在時刻。見ている人の時計で決まる（calendarNow.ts）。
  const nowMs = useNowMinute();
  const now = nowMs == null ? null : nowPosition(schedule, nowMs);
  const nowCol = now ? colIndexByKey.get(now.columnKey)! : null;

  // 現在時刻の線が下をくぐるブロック。ブロックを描く時に同じ矩形を控え、
  // 最後に描く線がそれを避ける（位置の計算を二重に持たない）。
  const lineBlocks: Rect[] = [];
  const underlined = (r: Rect): Rect => {
    lineBlocks.push(r);
    return r;
  };

  // 日跨ぎ／時差移動は同一イベントが複数ブロックに分かれる。CSS の hover:
  // だと乗っているブロックしか光らないので、選択と同様に JS で全ブロックを光らせる。
  const [hoveredEventId, setHoveredEventId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  // 0時始まりだと早朝が無駄に見えるので、初回だけ 6:00 付近へスクロール。
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 6 * HOUR_PX;
  }, []);

  const y = (min: number) =>
    ((Math.min(Math.max(min, winStart), winEnd) - winStart) / 60) * HOUR_PX;

  // 刻みにスナップ。1時間の枠が縦軸からはみ出さないよう 23:00(=1380) を上限。
  const yToMin = useCallback((offsetY: number): number => {
    const raw = winStart + (offsetY / HOUR_PX) * 60;
    return Math.max(0, Math.min(1380, Math.round(raw / SNAP_MIN) * SNAP_MIN));
  }, []);

  // ── スマホの長押し→ゴースト枠→ドラッグで時間移動→離すと予定追加 ──
  // PC は従来通りクリックで即追加（mouse は touch を出さないので touch
  // 系の経路に入らない・onClick は recentTouchUntil で touch 直後の合成
  // click だけ除外する）。
  type Ghost = {
    date: string;
    tz: string;
    columnIndex: number;
    startMin: number;
  };
  const [ghost, setGhostState] = useState<Ghost | null>(null);
  const ghostRef = useRef<Ghost | null>(null);
  const setGhost = useCallback((g: Ghost | null) => {
    ghostRef.current = g;
    setGhostState(g);
  }, []);
  const recentTouchUntil = useRef(0);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressInfo = useRef<{
    startX: number;
    startY: number;
    // 本体（全列を含む relative コンテナ）。横ドラッグで列を跨ぐので、
    // 個別の列 el ではなく親で座標→列インデックスに変換する。
    bodyEl: HTMLElement;
    pressFired: boolean;
  } | null>(null);
  const clearLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    longPressInfo.current = null;
  }, []);

  // ── PC のドラッグで予定追加（Google カレンダー風） ──
  // pointer events を pointerType==="mouse" で絞って使う。touch は別系統
  // （長押し）で扱うのでここでは無視。click(pointerup-no-drag)は1時間枠
  // のフォーム、drag は可変長で開始/終了を form に渡す。
  // pcDrag 状態は親が持つ（フォーム表示中もゴーストを残すため）。
  const pcDragRef = useRef<{
    date: string;
    tz: string;
    columnIndex: number;
    columnEl: HTMLElement;
    startMin: number;
    startClientX: number;
    startClientY: number;
    dragging: boolean;
  } | null>(null);

  // ── 終日帯のゴースト（横ドラッグで日付選択。1日固定） ──
  type AllDayGhost = { date: string; columnIndex: number };
  const [allDayGhost, setAllDayGhostState] = useState<AllDayGhost | null>(null);
  const allDayGhostRef = useRef<AllDayGhost | null>(null);
  const setAllDayGhost = useCallback((g: AllDayGhost | null) => {
    allDayGhostRef.current = g;
    setAllDayGhostState(g);
  }, []);
  const allDayLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const allDayLongPressInfo = useRef<{
    startX: number;
    startY: number;
    stripEl: HTMLElement;
    pressFired: boolean;
  } | null>(null);
  // PC（マウス）で終日帯を押した時の起点。時刻の枠の pcDragRef と同じ流れで、
  // 動かさずに離せばクリック（1日）、横に動かせばドラッグ（複数日）。
  const allDayMouseRef = useRef<{
    fromCol: number;
    stripEl: HTMLElement;
    startClientX: number;
    dragging: boolean;
  } | null>(null);
  const clearAllDayLongPress = useCallback(() => {
    if (allDayLongPressTimer.current) {
      clearTimeout(allDayLongPressTimer.current);
      allDayLongPressTimer.current = null;
    }
    allDayLongPressInfo.current = null;
  }, []);
  const columnIndexFromX = useCallback(
    (stripEl: HTMLElement, clientX: number): number => {
      const rect = stripEl.getBoundingClientRect();
      return Math.max(
        0,
        Math.min(columns.length - 1, Math.floor((clientX - rect.left) / COL)),
      );
    },
    [columns.length, COL],
  );

  // ── ゴースト中のページ touch スクロール抑止 ──
  // useEffect 経由だと長押し成立から listener 登録までに 1 フレーム空き、
  // その隙にスクロールしてしまう（ユーザ報告）ので、長押し成立時に
  // 即時登録できる imperative 関数として用意する。
  const scrollLockRef = useRef<((e: TouchEvent) => void) | null>(null);
  const lockPageScroll = useCallback(() => {
    if (scrollLockRef.current) return;
    const h = (e: TouchEvent) => e.preventDefault();
    scrollLockRef.current = h;
    document.addEventListener("touchmove", h, { passive: false });
  }, []);
  const unlockPageScroll = useCallback(() => {
    const h = scrollLockRef.current;
    if (h) {
      document.removeEventListener("touchmove", h);
      scrollLockRef.current = null;
    }
  }, []);

  // ── 確定済みの予定を掴んで動かす（Google カレンダーと同じ） ──
  //
  // マウスと指を **pointer events 1本**で扱う。違うのは「いつ掴んだことに
  // するか」だけで、マウスは少し動いた時点（クリックと区別が付く）、指は
  // 長押しが成立した時点（縦スクロールと区別が付く）。掴んだ後の追従・
  // 端での auto-scroll・確定は共通。
  //
  // 空き枠のゴースト（作る側）が touch/pointer で経路を分けているのは、
  // ページスクロールの止め方が絡むため。こちらは要素の上で始まるので
  // setPointerCapture で完結する。
  type MoveState = {
    // 描画で使うので**イベントそのものを持つ**（ref を描画中に読まない）。
    event: ScheduleEvent;
    columnIndex: number;
    startMin: number;
    durationMin: number;
    grabOffset: number;
  };
  const [move, setMoveState] = useState<MoveState | null>(null);
  const moveRef = useRef<MoveState | null>(null);
  const setMove = useCallback((m: MoveState | null) => {
    moveRef.current = m;
    setMoveState(m);
  }, []);
  // 掴む前の待ち状態（マウスは動き待ち、指は長押し待ち）。
  const movePendingRef = useRef<{
    event: ScheduleEvent;
    durationMin: number;
    grabOffset: number;
    bodyEl: HTMLElement;
    startX: number;
    startY: number;
    timer: ReturnType<typeof setTimeout> | null;
  } | null>(null);
  // ドラッグ直後の click を握り潰すための印（掴んで離した所でフォームが
  // 開いてしまわないように）。
  const movedRecentlyRef = useRef(false);

  // 指/カーソルの画面座標から置き先を決めて state に反映する。tick からも
  // 呼ぶので、最新のクロージャを ref に詰め直す（auto-scroll の tickRef と
  // 同じ手）。
  const moveToPointerRef = useRef<(x: number, y: number) => void>(() => {});
  useEffect(() => {
    moveToPointerRef.current = (clientX, clientY) => {
      const cur = moveRef.current;
      const pending = movePendingRef.current;
      if (!cur || !pending) return;
      const rect = pending.bodyEl.getBoundingClientRect();
      // yToMin はスナップ＋23:00 上限が入っているので使わない
      // （スナップは掴んだずれを引いた後に掛ける）。
      const dropMinutes = winStart + ((clientY - rect.top) / HOUR_PX) * 60;
      const columnIndex = Math.max(
        0,
        Math.min(columns.length - 1, Math.floor((clientX - rect.left) / COL)),
      );
      const startMin = Math.max(
        0,
        Math.min(
          1440 - Math.min(cur.durationMin, 1440),
          Math.round((dropMinutes - cur.grabOffset) / SNAP_MIN) * SNAP_MIN,
        ),
      );
      if (columnIndex !== cur.columnIndex || startMin !== cur.startMin) {
        setMove({ ...cur, columnIndex, startMin });
      }
    };
  });

  // ── 端ドラッグで auto-scroll（画面外の時刻/日付へ持っていける） ──
  // ゴースト中はページスクロールを止めているので、画面外に行きたい時は
  // ここで finger 位置 → 端ならカレンダーを継続的に scroll する。ゴースト
  // 位置は finger に追従するよう rAF tick の中で再計算する。
  const dragPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragModeRef = useRef<"time" | "allday" | "move" | null>(null);
  const autoScrollRef = useRef<{
    rafId: number | null;
    vx: number;
    vy: number;
  }>({ rafId: null, vx: 0, vy: 0 });
  // tick の本体は render 依存値（columns / COL）を直接参照する。各 render で
  // 最新クロージャを ref に詰め直し、rAF へ渡すラッパは ref 越しに最新版を
  // 呼ぶ（useCallback の deps が render ごとに変わって immutability ルール
  // に引っかかるのを回避しつつ、最新の columns 等が見える）。
  const tickRef = useRef<() => void>(() => {});
  useEffect(() => {
    tickRef.current = () => {
      const el = scrollRef.current;
      const st = autoScrollRef.current;
      if (!el) {
        st.rafId = null;
        return;
      }
      if (st.vx) el.scrollLeft += st.vx;
      if (st.vy) el.scrollTop += st.vy;
      const pos = dragPosRef.current;
      if (pos) {
        if (dragModeRef.current === "move") {
          moveToPointerRef.current(pos.x, pos.y);
        } else if (dragModeRef.current === "time") {
          const info = longPressInfo.current;
          if (info?.pressFired) {
            const bodyRect = info.bodyEl.getBoundingClientRect();
            const newMin = Math.max(0, yToMin(pos.y - bodyRect.top) - 30);
            const newIdx = Math.max(
              0,
              Math.min(
                columns.length - 1,
                Math.floor((pos.x - bodyRect.left) / COL),
              ),
            );
            const newC = columns[newIdx];
            const g = ghostRef.current;
            if (
              newC &&
              g &&
              (newMin !== g.startMin || newIdx !== g.columnIndex)
            ) {
              setGhost({
                date: newC.date,
                tz: newC.tz,
                columnIndex: newIdx,
                startMin: newMin,
              });
            }
          }
        } else if (dragModeRef.current === "allday") {
          const info = allDayLongPressInfo.current;
          if (info?.pressFired) {
            const rect = info.stripEl.getBoundingClientRect();
            const idx = Math.max(
              0,
              Math.min(
                columns.length - 1,
                Math.floor((pos.x - rect.left) / COL),
              ),
            );
            const c = columns[idx];
            const g = allDayGhostRef.current;
            if (c && g && idx !== g.columnIndex) {
              setAllDayGhost({ date: c.date, columnIndex: idx });
            }
          }
        }
      }
      if (st.vx !== 0 || st.vy !== 0) {
        st.rafId = requestAnimationFrame(() => tickRef.current());
      } else {
        st.rafId = null;
      }
    };
  });
  const updateAutoScroll = useCallback((clientX: number, clientY: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const EDGE = 40;
    const SPEED = 8;
    const mode = dragModeRef.current;
    let vx = 0;
    let vy = 0;
    // 左端は時刻ガター(GUTTER)が常に居座っているので、列が始まる
    // 位置（rect.left + GUTTER）を基準にトリガを置く。これが無いと
    // ゴーストがガター裏に潜り込んでから初めて auto-scroll が動いて
    // ガターに被って見える。
    const leftEdge = rect.left + GUTTER + EDGE;
    if (mode === "time" || mode === "move") {
      // 通常予定は時刻＋日付の両軸を動かせるので、縦/横の両端で反応
      if (clientY < rect.top + EDGE) vy = -SPEED;
      else if (clientY > rect.bottom - EDGE) vy = SPEED;
      if (clientX < leftEdge) vx = -SPEED;
      else if (clientX > rect.right - EDGE) vx = SPEED;
    } else if (mode === "allday") {
      // 終日ゴーストは横移動のみ → 横の端だけ反応
      if (clientX < leftEdge) vx = -SPEED;
      else if (clientX > rect.right - EDGE) vx = SPEED;
    }
    const st = autoScrollRef.current;
    st.vx = vx;
    st.vy = vy;
    if ((vx !== 0 || vy !== 0) && st.rafId == null) {
      st.rafId = requestAnimationFrame(() => tickRef.current());
    }
  }, []);
  const stopAutoScroll = useCallback(() => {
    const st = autoScrollRef.current;
    st.vx = 0;
    st.vy = 0;
    if (st.rafId != null) {
      cancelAnimationFrame(st.rafId);
      st.rafId = null;
    }
  }, []);

  // 掴む（マウスは動き、指は長押しで成立）。
  const beginMove = useCallback(
    (clientX: number, clientY: number) => {
      const pending = movePendingRef.current;
      if (!pending || moveRef.current) return;
      dragModeRef.current = "move";
      dragPosRef.current = { x: clientX, y: clientY };
      lockPageScroll();
      setMove({
        event: pending.event,
        columnIndex: 0,
        startMin: 0,
        durationMin: pending.durationMin,
        grabOffset: pending.grabOffset,
      });
      moveToPointerRef.current(clientX, clientY);
    },
    [lockPageScroll, setMove],
  );

  const endMove = useCallback(
    (commit: boolean) => {
      const pending = movePendingRef.current;
      const m = moveRef.current;
      if (pending?.timer) clearTimeout(pending.timer);
      movePendingRef.current = null;
      setMove(null);
      dragModeRef.current = null;
      dragPosRef.current = null;
      stopAutoScroll();
      unlockPageScroll();
      if (!commit || !m || !pending || !onEventMove) return;
      const col = columns[m.columnIndex];
      const ev = pending.event;
      if (!col) return;
      // 置き先はスナップ済みなので、掴んだずれは 0 で渡す（二重スナップ回避）。
      const to = movedEventTiming(
        { startAt: ev.startAt, endAt: ev.endAt },
        {
          date: col.date,
          dropMinutes: m.startMin,
          grabOffset: 0,
          snapMin: SNAP_MIN,
        },
      );
      // 掴んで離しただけ（動いていない）なら click として扱わせる。
      movedRecentlyRef.current = true;
      window.setTimeout(() => {
        movedRecentlyRef.current = false;
      }, 0);
      if (to) onEventMove(ev, to);
    },
    [columns, onEventMove, setMove, stopAutoScroll, unlockPageScroll],
  );

  // アンマウント時に万一残っていれば後片付け。
  useEffect(() => {
    return () => {
      unlockPageScroll();
      stopAutoScroll();
    };
  }, [unlockPageScroll, stopAutoScroll]);

  const hourTicks: number[] = [];
  for (let m = winStart; m <= winEnd; m += 60) hourTicks.push(m);

  // ゴーストが既存予定と時間帯で重なるとき、ゴーストを含めてレーンを
  // 引き直す。schedule.ts の cluster + greedy lane と同じアルゴリズム
  // を踏襲して、ゴーストの列に居る既存 PlacedEvent ＋ ゴーストを並べ替え、
  // 重なるクラスタ内の lane/laneCount を override する map を作る。
  // 重ならない時は map に何も入れない＝既存も従来通り、ゴーストも全幅。
  const laneOverrides = useMemo<Map<
    string,
    { lane: number; laneCount: number }
  > | null>(() => {
    // タッチの長押しゴースト or PC ドラッグゴーストどちらかを対象に。
    // 計算本体は shared/ghostLanes（RN の週カレンダーと共用）。
    const target = ghost
      ? {
          columnKey: columns[ghost.columnIndex]?.key,
          topMin: ghost.startMin,
          endMin: ghost.startMin + 60,
        }
      : pcDrag
        ? {
            columnKey: columns[pcDrag.columnIndex]?.key,
            topMin: pcDrag.startMin,
            endMin: pcDrag.endMin,
          }
        : null;
    if (!target?.columnKey) return null;
    return computeGhostLaneOverrides(
      {
        columnKey: target.columnKey,
        topMin: target.topMin,
        endMin: target.endMin,
      },
      timed,
      transits,
    );
  }, [ghost, pcDrag, timed, transits, columns]);

  // 終日ゴーストの行（rowStack）。ゴーストの列を覆う既存バーの行を避けて
  // 空いている最小 row を割り当てる。同列に既存バーが居なければ row=0、
  // 全段埋まっていれば新規 row（バンド高さも伸ばす）。
  // スマホの長押し（1列）と PC のドラッグ（列の範囲）のどちらか。
  const allDayGhostSpan = allDayGhost
    ? { lo: allDayGhost.columnIndex, hi: allDayGhost.columnIndex }
    : allDayDrag
      ? {
          lo: Math.min(allDayDrag.fromCol, allDayDrag.toCol),
          hi: Math.max(allDayDrag.fromCol, allDayDrag.toCol),
        }
      : null;
  const ghostLo = allDayGhostSpan?.lo ?? null;
  const ghostHi = allDayGhostSpan?.hi ?? null;
  const ghostAllDayRow = useMemo<number | null>(() => {
    if (ghostLo == null || ghostHi == null) return null;
    const occupied = new Set<number>();
    for (const b of allDayBars) {
      if (b.startColIndex <= ghostHi && b.endColIndex >= ghostLo) {
        occupied.add(b.row);
      }
    }
    let row = 0;
    while (occupied.has(row)) row++;
    return row;
  }, [ghostLo, ghostHi, allDayBars]);

  if (columns.length === 0) {
    return <p className="text-sm text-muted-foreground">{tSched("noDates")}</p>;
  }

  // ゴーストが既存より下の段を使う場合はバンドを伸ばす。
  const effectiveAllDayRows = Math.max(
    allDayRowCount,
    ghostAllDayRow != null ? ghostAllDayRow + 1 : 0,
  );
  const allDayBandH = Math.max(effectiveAllDayRows, 1) * ALLDAY_ROW + 4;

  // 取り込み下書き（未確定）の疑似ブロックだけに付ける小バッジ。timed の
  // **開始時刻と同じ行の右端に置く**（1行ぶん縦が空き、その下の場所・メモが
  // 多く出せる）。以前は時刻とタイトルの間の独立した行にしていた——時刻行に
  // 同居させると狭い列で「時刻+チップ」がはみ出て文字が切れたため。今は行を
  // 折り返して逃がすので切れない: 時刻は縮まず（shrink-0）、入り切らない時
  // だけチップが次の行に落ちて、以前と同じ見た目に戻る。
  const draftBadge = (ev: ScheduleEvent) =>
    ev.isDraft && (
      <span className="flex w-fit items-center whitespace-nowrap rounded-sm bg-amber-400/30 px-1 text-[9px] font-semibold tracking-tight text-amber-900 dark:bg-amber-400/25 dark:text-amber-200">
        {tSched("draftBadge")}
      </span>
    );

  // 時刻行の右側（参加者ドット＋未確定チップ）。入り切らない時はこの塊ごと
  // 次の行に落ちる。
  const timeRowRight = (ev: ScheduleEvent, dots: React.ReactNode) =>
    dots || ev.isDraft ? (
      <span className="flex shrink-0 items-center gap-1">
        {dots}
        {draftBadge(ev)}
      </span>
    ) : null;

  // 場所→メモの順に、そのまま全部書く。折り返しも行数も制限しない
  // （ブロックが overflow-hidden なので、入らない分はブロックが切る。
  // 上限を決め打ちすると「高さが余っているのに出ない」が起きる）。
  // withTitle=false はタイトルを時刻と同じ行に出した時（短い予定）。
  const blockLabel = (ev: ScheduleEvent, withTitle = true) => {
    const extras = [placeName(ev.startPlaceId), ev.note].filter(
      (x): x is string => Boolean(x),
    );
    return (
      <>
        {/* タイトル・場所・メモはそれぞれ独立した行にして文頭から書く
            （終日バーだけは高さ1行の帯なので1行に並べる）。 */}
        {withTitle && (
          <span className="block font-medium [overflow-wrap:anywhere]">
            <ReservationMark ev={ev} />
            {ev.title}
          </span>
        )}
        {extras.map((text, i) => (
          <span
            key={i}
            className="block text-[10px] leading-tight opacity-70 [overflow-wrap:anywhere]"
          >
            {text}
          </span>
        ))}
      </>
    );
  };

  return (
    <div
      ref={scrollRef}
      onPointerDownCapture={() => {
        pressedWhileFormOpenRef.current = formOpen;
      }}
      // iOS Safari は長押しで拡大鏡(loupe)＋テキスト選択を出してしまい、
      // 自前の長押し→ゴースト追加と被って使いにくい。カレンダー内は
      // 選択不要なので user-select:none / touch-callout:none で抑止する。
      style={{ WebkitTouchCallout: "none" }}
      className={cn(
        "max-h-[70vh] select-none overflow-auto rounded-md border border-foreground/10 bg-background",
        className,
      )}
    >
      <div style={{ width: GUTTER + totalW }}>
        {/* ── ヘッダ + 終日帯（まとめて sticky） ── */}
        {/* 左上の角は**日付ヘッダと終日帯にまたがる1つのセル**にする（RN と同じ）。
            ここに「誰の時計で見るか」を置くので、2つに割れていると縦に入らない。 */}
        <div className="sticky top-0 z-30 flex">
          <div
            className="sticky left-0 z-10 flex shrink-0 items-center justify-center border-b border-r border-foreground/10 bg-background"
            style={{ width: GUTTER }}
          >
            {viewer}
          </div>
          <div style={{ width: totalW }}>
          {/* ── ヘッダ（縦スクロールしても上部固定） ── */}
          <div className="flex border-b border-foreground/10 bg-background">
            {groups.map((g) => (
              <div
                key={g.key}
                className="relative shrink-0 border-r border-foreground/10 px-1 py-1 text-center"
                style={{ width: g.columns.length * COL }}
              >
                <div className="text-xs font-medium text-foreground">
                  {g.label}
                </div>
                {g.tzNote && (
                  // 前進する便は注記だけ出発日＋到着日の2列ぶんの幅で見せる
                  // （列は結合しない）。狭い時は2行まで折り返す。
                  <div
                    className="line-clamp-2 text-[10px] leading-tight text-muted-foreground"
                    // 親の px-1（左右 4px）の内側に置かれるので、span*COL ぴったり
                    // だと左の 4px ぶん右にずれて隣の日付に食い込む。左右 8px を
                    // 引いてスパン内（4px インセット）に収める。
                    style={{
                      width: (g.tzNoteSpan ?? g.columns.length) * COL - 8,
                    }}
                  >
                    {g.tzNote}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* ── 終日帯 ── */}
          {/* data-mobile-chrome-top: 予定追加のボトムシートを開いた時、この
            終日帯の下端までは見えるようにする実測対象
            （components/use-mobile-chrome-margins.ts）。 */}
          <div
            data-mobile-chrome-top
            className="flex border-b border-foreground/10 bg-muted"
          >
            <div
              className="relative cursor-pointer"
              style={{ width: totalW, height: allDayBandH }}
              onPointerDown={(e) => {
                // PC（マウス）専用。touch は下の長押しで扱う。
                if (e.pointerType !== "mouse") return;
                if (e.button !== 0) return;
                // 既存の終日バーを押した時はそのバーを開く（ここでは追加しない）。
                if ((e.target as HTMLElement).closest("button")) return;
                // フォームが開いている間は、閉じるだけ（新しいフォームを開かない）。
                if (formOpen) return;
                const stripEl = e.currentTarget;
                allDayMouseRef.current = {
                  fromCol: columnIndexFromX(stripEl, e.clientX),
                  stripEl,
                  startClientX: e.clientX,
                  dragging: false,
                };
                stripEl.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (e.pointerType !== "mouse") return;
                const info = allDayMouseRef.current;
                if (!info) return;
                if (!info.dragging) {
                  if (Math.abs(e.clientX - info.startClientX) <= 5) return;
                  info.dragging = true;
                }
                onAllDayDragChange({
                  fromCol: info.fromCol,
                  toCol: columnIndexFromX(info.stripEl, e.clientX),
                });
              }}
              onPointerUp={(e) => {
                if (e.pointerType !== "mouse") return;
                const info = allDayMouseRef.current;
                allDayMouseRef.current = null;
                if (!info) return;
                if (info.stripEl.hasPointerCapture(e.pointerId)) {
                  info.stripEl.releasePointerCapture(e.pointerId);
                }
                const toCol = info.dragging
                  ? columnIndexFromX(info.stripEl, e.clientX)
                  : info.fromCol;
                // ドラッグの枠はフォームが開いている間も残す（閉じる時に親が消す）。
                // クリックは枠を出さない（時刻の枠と同じ）。
                if (!info.dragging) onAllDayDragChange(null);
                const anchor = { x: e.clientX, y: e.clientY };
                // フォームはこの操作の click が済んでから開く（時刻の枠の
                // onPointerUp と同じ理由。開いた直後に外側のクリックで閉じる）。
                setTimeout(() =>
                  onAllDaySlotClick(info.fromCol, toCol, anchor),
                );
              }}
              onPointerCancel={(e) => {
                if (e.pointerType !== "mouse") return;
                allDayMouseRef.current = null;
                onAllDayDragChange(null);
              }}
              onTouchStart={(e) => {
                recentTouchUntil.current = performance.now() + 700;
                // 既存の終日バー上でのタッチは選択用なので長押し対象外
                const target = e.target as HTMLElement;
                if (target.closest("button")) return;
                if (e.touches.length !== 1) {
                  clearAllDayLongPress();
                  return;
                }
                const t = e.touches[0];
                const stripEl = e.currentTarget;
                clearAllDayLongPress();
                allDayLongPressInfo.current = {
                  startX: t.clientX,
                  startY: t.clientY,
                  stripEl,
                  pressFired: false,
                };
                allDayLongPressTimer.current = setTimeout(() => {
                  allDayLongPressTimer.current = null;
                  const info = allDayLongPressInfo.current;
                  if (!info) return;
                  info.pressFired = true;
                  const idx = columnIndexFromX(info.stripEl, t.clientX);
                  const c = columns[idx];
                  if (!c) return;
                  // 成立した瞬間にページ scroll を即時ロック（useEffect 経由
                  // だと 1 フレーム空いてスクロールが滑る原因になる）。
                  lockPageScroll();
                  dragModeRef.current = "allday";
                  dragPosRef.current = { x: t.clientX, y: t.clientY };
                  setAllDayGhost({ date: c.date, columnIndex: idx });
                }, 500);
              }}
              onTouchMove={(e) => {
                const info = allDayLongPressInfo.current;
                if (!info) return;
                const t = e.touches[0];
                if (!t) return;
                if (!info.pressFired) {
                  if (
                    Math.abs(t.clientX - info.startX) > 10 ||
                    Math.abs(t.clientY - info.startY) > 10
                  ) {
                    clearAllDayLongPress();
                  }
                  return;
                }
                dragPosRef.current = { x: t.clientX, y: t.clientY };
                const idx = columnIndexFromX(info.stripEl, t.clientX);
                const c = columns[idx];
                const g = allDayGhostRef.current;
                if (c && g && idx !== g.columnIndex) {
                  setAllDayGhost({ date: c.date, columnIndex: idx });
                }
                // 端なら auto-scroll（横方向）。
                updateAutoScroll(t.clientX, t.clientY);
              }}
              onTouchEnd={() => {
                const info = allDayLongPressInfo.current;
                recentTouchUntil.current = performance.now() + 700;
                clearAllDayLongPress();
                stopAutoScroll();
                dragPosRef.current = null;
                dragModeRef.current = null;
                unlockPageScroll();
                if (info?.pressFired) {
                  const g = allDayGhostRef.current;
                  if (g) {
                    const stripRect = info.stripEl.getBoundingClientRect();
                    const anchorX =
                      stripRect.left + g.columnIndex * COL + COL / 2;
                    const anchorY = stripRect.top + stripRect.height / 2;
                    setAllDayGhost(null);
                    onAllDaySlotClick(g.columnIndex, g.columnIndex, {
                      x: anchorX,
                      y: anchorY,
                    });
                    return;
                  }
                }
                setAllDayGhost(null);
              }}
              onTouchCancel={() => {
                clearAllDayLongPress();
                stopAutoScroll();
                dragPosRef.current = null;
                dragModeRef.current = null;
                unlockPageScroll();
                setAllDayGhost(null);
              }}
            >
              {nowCol != null && (
                <div
                  className={`pointer-events-none absolute inset-y-0 ${TODAY_BG}`}
                  style={{ left: nowCol * COL, width: COL }}
                />
              )}
              {allDayBars.map((b) => {
                const sel = selectedEventId === b.event.id;
                const hov = hoveredEventId === b.event.id;
                const color = colorOf(b.event);
                const app = eventAppearance(
                  color,
                  sel,
                  hov,
                  !!b.event.isDraft,
                  !isMyEvent(b.event),
                );
                return (
                  <button
                    key={b.event.id}
                    type="button"
                    onClick={(e) =>
                      onEventClick(b.event.id, { x: e.clientX, y: e.clientY })
                    }
                    onMouseEnter={() => setHoveredEventId(b.event.id)}
                    onMouseLeave={() => setHoveredEventId(null)}
                    className={`absolute flex items-center gap-1 rounded px-1 text-left text-xs ${app.className}`}
                    style={{
                      left: b.startColIndex * COL + 2,
                      width: (b.endColIndex - b.startColIndex + 1) * COL - 4,
                      top: b.row * ALLDAY_ROW + 2,
                      height: ALLDAY_ROW - 2,
                      ...app.style,
                    }}
                    title={b.event.title}
                  >
                    {color.kind === "mixed" && participantDots(b.event)}
                    <ReservationMark ev={b.event} />
                    <span className="truncate">
                      {/* タイトルは通常予定の blockLabel と同じ font-medium、
                        場所・メモは同じ opacity-70 で続ける（改行はしない）。
                        未確定チップはタイトルの前（終日は時刻が無いので改行せず同じ行）。 */}
                      {draftBadge(b.event)}
                      <span className="font-medium">{b.event.title}</span>
                      {[placeName(b.event.startPlaceId), b.event.note]
                        .filter((s): s is string => !!s)
                        .map((s, i) => (
                          <span key={i} className="opacity-70">
                            {" "}
                            {s}
                          </span>
                        ))}
                    </span>
                  </button>
                );
              })}
              {/* 追加中のゴースト枠（スマホの長押しは1日分、PC のドラッグは
                選んだ範囲・半透明）。同じ列に既存バーがあればその下の段に積み
                上げる（足りなければバンドも伸びる）。 */}
              {allDayGhostSpan &&
                (() => {
                  const md = (date: string) => {
                    const [, m, d] = date.split("-");
                    return `${Number(m)}/${Number(d)}`;
                  };
                  const { lo, hi } = allDayGhostSpan;
                  // 両方（4/28 の2列）は列が2つでも日付は1つ。
                  const label =
                    columns[lo].date === columns[hi].date
                      ? md(columns[lo].date)
                      : `${md(columns[lo].date)}–${md(columns[hi].date)}`;
                  const row = ghostAllDayRow ?? 0;
                  return (
                    <div
                      className="pointer-events-none absolute z-20 truncate rounded border border-slate-400 bg-slate-100/50 px-1 text-xs leading-tight text-slate-800"
                      style={{
                        left: lo * COL + 2,
                        width: (hi - lo + 1) * COL - 4,
                        top: row * ALLDAY_ROW + 2,
                        height: ALLDAY_ROW - 2,
                      }}
                    >
                      {label}
                    </div>
                  );
                })()}
            </div>
          </div>
          </div>
        </div>
        {/* ── ヘッダ + 終日帯 sticky ラッパー end ── */}

        {/* ── 本体（0:00〜24:00 固定グリッド） ── */}
        <div className="flex">
          {/* 時刻ガター */}
          <div
            className="sticky left-0 z-[25] shrink-0 border-r border-foreground/10 bg-background"
            style={{ width: GUTTER, height: bodyH }}
          >
            <div className="relative h-full">
              {/* 現在時刻の丸。目盛りの側に置くので、横にスクロールして今日の
                  列が見えていなくても今の時刻が分かる。 */}
              {now && (
                <div
                  data-now-dot
                  className={`absolute -right-1 z-10 h-2 w-2 rounded-full ${NOW_BG}`}
                  // 丸（8px）の中心を線の中心に合わせる（3倍の画面で線は
                  // 2画素＝2/3px なので、その半分だけ下げる）。
                  style={{ top: y(now.minutes) + NOW_LINE_PX / 2 - 4 }}
                />
              )}
              {hourTicks.map((m) => (
                <div
                  key={m}
                  className="absolute right-1 -translate-y-1/2 text-[10px] tabular-nums text-subtle-foreground"
                  style={{ top: y(m) }}
                >
                  {m < winEnd ? hhmm(m) : ""}
                </div>
              ))}
            </div>
          </div>

          {/* 日カラム領域 */}
          <div className="relative" style={{ width: totalW, height: bodyH }}>
            {/* 今日の列の地（予定の下）。 */}
            {nowCol != null && (
              <div
                className={`pointer-events-none absolute top-0 ${TODAY_BG}`}
                style={{ left: nowCol * COL, width: COL, height: bodyH }}
              />
            )}

            {/* 時間の横罫線 */}
            {hourTicks.map((m) => (
              <div
                key={m}
                className="absolute left-0 border-t border-foreground/5"
                style={{ top: y(m), width: totalW }}
              />
            ))}

            {/* 列の縦罫線＋クリック(PC)/長押し(スマホ) で予定追加 */}
            {columns.map((c, i) => (
              <div
                key={c.key}
                className="absolute top-0 cursor-pointer border-r border-foreground/5"
                style={{ left: i * COL, width: COL, height: bodyH }}
                onPointerDown={(e) => {
                  // PC（マウス）専用。touch / pen は touch 系で扱うので無視。
                  if (e.pointerType !== "mouse") return;
                  if (e.button !== 0) return; // 左クリックのみ
                  // フォームが開いている間は、閉じるだけ（新しいフォームを開かない）。
                  if (formOpen) return;
                  const colEl = e.currentTarget;
                  const rect = colEl.getBoundingClientRect();
                  const off = e.clientY - rect.top;
                  const raw = winStart + (off / HOUR_PX) * 60;
                  const snapped = Math.max(
                    0,
                    Math.min(1380, Math.round(raw / SNAP_MIN) * SNAP_MIN),
                  );
                  pcDragRef.current = {
                    date: c.date,
                    tz: c.tz,
                    columnIndex: i,
                    columnEl: colEl,
                    startMin: snapped,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    dragging: false,
                  };
                  // ポインタを列に固定して、はみ出しても move/up が届くように。
                  colEl.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (e.pointerType !== "mouse") return;
                  const info = pcDragRef.current;
                  if (!info) return;
                  // 5px 動いたら "ドラッグ" として可変長ゴースト表示開始
                  if (!info.dragging) {
                    if (
                      Math.abs(e.clientX - info.startClientX) > 5 ||
                      Math.abs(e.clientY - info.startClientY) > 5
                    ) {
                      info.dragging = true;
                    } else {
                      return;
                    }
                  }
                  // 現在 Y → 終了時刻（刻みにスナップ・最小30分・上限24:00）
                  const rect = info.columnEl.getBoundingClientRect();
                  const off = e.clientY - rect.top;
                  const raw = winStart + (off / HOUR_PX) * 60;
                  const snapped = Math.max(
                    info.startMin + 30,
                    Math.min(24 * 60, Math.round(raw / SNAP_MIN) * SNAP_MIN),
                  );
                  onPcDragChange({
                    columnIndex: info.columnIndex,
                    startMin: info.startMin,
                    endMin: snapped,
                  });
                }}
                onPointerUp={(e) => {
                  if (e.pointerType !== "mouse") return;
                  const info = pcDragRef.current;
                  pcDragRef.current = null;
                  if (!info) return;
                  if (info.columnEl.hasPointerCapture(e.pointerId)) {
                    info.columnEl.releasePointerCapture(e.pointerId);
                  }
                  // info.tz は押した瞬間の列TZ（静的）。同日forward便の到着後を
                  // 押した場合はズレるので、確定した時刻で解決し直す。
                  const tz = tzAtMinute(
                    columns[info.columnIndex],
                    info.startMin,
                  );
                  const anchor = { x: e.clientX, y: e.clientY };
                  // **フォームはこの操作の click が済んでから開く。** pointerup の
                  // 直後にブラウザは同じ操作から click を発生させる。ここで開くと、
                  // フォーム（Base UI Popover）はその click を「外側のクリック」と
                  // 受け取り、開いた直後に閉じてしまう（開いても見えない）。
                  // click は pointerup と同じタスクで配られるので、次のタスクに
                  // 回せば click の後になる。
                  if (info.dragging) {
                    // ドラッグ確定 → 開始/終了を form に渡す。
                    // ゴースト(pcDrag)は親が form 閉じ時にクリアするので、
                    // ここでは触らず開いてる間は表示し続ける。
                    const end = pcDrag?.endMin ?? info.startMin + 60;
                    setTimeout(() =>
                      onSlotClick(info.date, tz, info.startMin, anchor, end),
                    );
                  } else {
                    // ドラッグ無し＝ただのクリック → 既存挙動（1時間枠）
                    onPcDragChange(null);
                    setTimeout(() =>
                      onSlotClick(info.date, tz, info.startMin, anchor),
                    );
                  }
                }}
                onPointerCancel={(e) => {
                  if (e.pointerType !== "mouse") return;
                  pcDragRef.current = null;
                  onPcDragChange(null);
                }}
                onTouchStart={(e) => {
                  recentTouchUntil.current = performance.now() + 700;
                  if (e.touches.length !== 1) {
                    clearLongPress();
                    return;
                  }
                  const t = e.touches[0];
                  const colEl = e.currentTarget;
                  const bodyEl = colEl.parentElement as HTMLElement | null;
                  if (!bodyEl) {
                    clearLongPress();
                    return;
                  }
                  const rect = colEl.getBoundingClientRect();
                  // 指の30分上を仮ピンの開始時刻に。指で隠れず見やすい。
                  const startMin = Math.max(
                    0,
                    yToMin(t.clientY - rect.top) - 30,
                  );
                  clearLongPress();
                  longPressInfo.current = {
                    startX: t.clientX,
                    startY: t.clientY,
                    bodyEl,
                    pressFired: false,
                  };
                  // 初期ゴーストは押した列・押した位置の時刻
                  const initialDate = c.date;
                  const initialTz = c.tz;
                  const initialIdx = i;
                  longPressTimer.current = setTimeout(() => {
                    longPressTimer.current = null;
                    const info = longPressInfo.current;
                    if (!info) return;
                    info.pressFired = true;
                    // 成立した瞬間にページ scroll を即時ロック（useEffect
                    // 経由だと 1 フレーム空く＝指を動かしてもスクロール
                    // してしまう問題の根本対策）。
                    lockPageScroll();
                    dragModeRef.current = "time";
                    dragPosRef.current = {
                      x: info.startX,
                      y: info.startY,
                    };
                    setGhost({
                      date: initialDate,
                      tz: initialTz,
                      columnIndex: initialIdx,
                      startMin,
                    });
                  }, 500);
                }}
                onTouchMove={(e) => {
                  const info = longPressInfo.current;
                  if (!info) return;
                  const t = e.touches[0];
                  if (!t) return;
                  if (!info.pressFired) {
                    // 長押し成立前に大きく動いた＝スクロール扱いで取消
                    if (
                      Math.abs(t.clientX - info.startX) > 10 ||
                      Math.abs(t.clientY - info.startY) > 10
                    ) {
                      clearLongPress();
                    }
                    return;
                  }
                  // 長押し成立後: 縦＝時刻、横＝日付の両方に追従。
                  dragPosRef.current = { x: t.clientX, y: t.clientY };
                  const bodyRect = info.bodyEl.getBoundingClientRect();
                  const newMin = Math.max(
                    0,
                    yToMin(t.clientY - bodyRect.top) - 30,
                  );
                  const newIdx = Math.max(
                    0,
                    Math.min(
                      columns.length - 1,
                      Math.floor((t.clientX - bodyRect.left) / COL),
                    ),
                  );
                  const newC = columns[newIdx];
                  const g = ghostRef.current;
                  if (
                    newC &&
                    g &&
                    (newMin !== g.startMin || newIdx !== g.columnIndex)
                  ) {
                    setGhost({
                      date: newC.date,
                      tz: newC.tz,
                      columnIndex: newIdx,
                      startMin: newMin,
                    });
                  }
                  // 端なら auto-scroll（縦+横）。
                  updateAutoScroll(t.clientX, t.clientY);
                }}
                onTouchEnd={() => {
                  const info = longPressInfo.current;
                  recentTouchUntil.current = performance.now() + 700;
                  clearLongPress();
                  stopAutoScroll();
                  dragPosRef.current = null;
                  dragModeRef.current = null;
                  unlockPageScroll();
                  if (info?.pressFired) {
                    const g = ghostRef.current;
                    if (g) {
                      // 全列を含む本体の rect からゴースト中央位置を計算
                      // （ドラッグで列が変わっていても正しい anchor になる）。
                      const bodyRect = info.bodyEl.getBoundingClientRect();
                      const anchorX =
                        bodyRect.left + g.columnIndex * COL + COL / 2;
                      const anchorY =
                        bodyRect.top +
                        ((g.startMin - winStart) / 60) * HOUR_PX +
                        HOUR_PX / 2;
                      setGhost(null);
                      // g.tz は途中経過の列TZ（静的）。確定した列・時刻で解決し直す。
                      onSlotClick(
                        g.date,
                        tzAtMinute(columns[g.columnIndex], g.startMin),
                        g.startMin,
                        { x: anchorX, y: anchorY },
                      );
                      return;
                    }
                  }
                  setGhost(null);
                }}
                onTouchCancel={() => {
                  clearLongPress();
                  stopAutoScroll();
                  dragPosRef.current = null;
                  dragModeRef.current = null;
                  unlockPageScroll();
                  setGhost(null);
                }}
              />
            ))}

            {/* スマホ長押し中のゴースト枠（1時間・半透明） */}
            {ghost &&
              (() => {
                const ov = laneOverrides?.get(GHOST_LANE_KEY);
                const lane = ov?.lane ?? 0;
                const laneCount = ov?.laneCount ?? 1;
                const w = COL / laneCount;
                return (
                  <div
                    className="pointer-events-none absolute z-20 rounded border border-slate-400 bg-slate-100/50 px-1 py-0.5 text-xs leading-tight text-slate-800"
                    style={{
                      ...underlined({
                        left: ghost.columnIndex * COL + lane * w + 1,
                        width: w - 2,
                        top: y(ghost.startMin),
                        height: HOUR_PX,
                      }),
                    }}
                  >
                    <span className="block text-[10px] tabular-nums opacity-70">
                      {hhmm(ghost.startMin)}–{hhmm(ghost.startMin + 60)}
                    </span>
                  </div>
                );
              })()}

            {/* PC ドラッグ中のゴースト枠（可変長・半透明） */}
            {pcDrag &&
              (() => {
                const ov = laneOverrides?.get(GHOST_LANE_KEY);
                const lane = ov?.lane ?? 0;
                const laneCount = ov?.laneCount ?? 1;
                const w = COL / laneCount;
                return (
                  <div
                    className="pointer-events-none absolute z-20 rounded border border-slate-400 bg-slate-100/50 px-1 py-0.5 text-xs leading-tight text-slate-800"
                    style={{
                      ...underlined({
                        left: pcDrag.columnIndex * COL + lane * w + 1,
                        width: w - 2,
                        top: y(pcDrag.startMin),
                        height: y(pcDrag.endMin) - y(pcDrag.startMin),
                      }),
                    }}
                  >
                    <span className="block text-[10px] tabular-nums opacity-70">
                      {hhmm(pcDrag.startMin)}–{hhmm(pcDrag.endMin)}
                    </span>
                  </div>
                );
              })()}

            {/* 時刻イベント */}
            {timed.map((p) => {
              const i = colIndexByKey.get(p.columnKey);
              if (i == null) return null;
              const top = y(p.topMin);
              const h = Math.max(y(p.endMin) - top, MIN_BLOCK);
              // ゴーストとレーン共有する時だけ override で再計算した lane
              // を使う。それ以外は schedule.ts で確定済みの値をそのまま。
              const ov = laneOverrides?.get(p.event.id);
              const lane = ov?.lane ?? p.lane;
              const laneCount = ov?.laneCount ?? p.laneCount;
              const w = COL / laneCount;
              const sel = selectedEventId === p.event.id;
              const hov = hoveredEventId === p.event.id;
              const color = colorOf(p.event);
              const app = eventAppearance(
                color,
                sel,
                hov,
                !!p.event.isDraft,
                !isMyEvent(p.event),
              );
              const grabbable = !!onEventMove && canMoveEvent(p.event);
              // 運んでいる間は元の位置に薄い抜け殻を残す（どこから持って
              // きたかが分かる。RN と同じ）。
              const carried = move?.event.id === p.event.id;
              // 時刻の行とタイトルの行が収まらなければ、1行にまとめる
              // （TWO_ROW_HEADER_PX 参照）。
              const oneRow =
                h - 1 <
                TWO_ROW_HEADER_PX + (p.event.isDraft ? DRAFT_BADGE_ROW_PX : 0);
              return (
                <button
                  key={`${p.event.id}-${p.columnKey}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    // 掴んで動かした直後の click は握り潰す（離した所で
                    // フォームが開いてしまわないように）。
                    if (movedRecentlyRef.current) return;
                    onEventClick(p.event.id, { x: e.clientX, y: e.clientY });
                  }}
                  onPointerDown={(e) => {
                    if (!grabbable || e.button !== 0) return;
                    const bodyEl = e.currentTarget
                      .parentElement as HTMLElement | null;
                    if (!bodyEl) return;
                    const rect = bodyEl.getBoundingClientRect();
                    const grabMinutes =
                      winStart + ((e.clientY - rect.top) / HOUR_PX) * 60;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    movePendingRef.current = {
                      event: p.event,
                      durationMin: p.endMin - p.topMin,
                      grabOffset: grabOffsetMinutes(
                        p.event.startAt,
                        grabMinutes,
                      ),
                      bodyEl,
                      startX: e.clientX,
                      startY: e.clientY,
                      // 指は長押しで掴む（縦スクロールと区別が付く）。
                      // マウスは動いた時点で掴む（クリックと区別が付く）。
                      timer:
                        e.pointerType === "mouse"
                          ? null
                          : setTimeout(
                              () => beginMove(e.clientX, e.clientY),
                              500,
                            ),
                    };
                  }}
                  onPointerMove={(e) => {
                    const pending = movePendingRef.current;
                    if (!pending) return;
                    if (!moveRef.current) {
                      const far =
                        Math.abs(e.clientX - pending.startX) > 4 ||
                        Math.abs(e.clientY - pending.startY) > 4;
                      if (!far) return;
                      if (e.pointerType !== "mouse") {
                        // 長押し前に動いた＝スクロールしたいので掴まない。
                        if (pending.timer) clearTimeout(pending.timer);
                        movePendingRef.current = null;
                        return;
                      }
                      beginMove(e.clientX, e.clientY);
                    }
                    dragPosRef.current = { x: e.clientX, y: e.clientY };
                    moveToPointerRef.current(e.clientX, e.clientY);
                    updateAutoScroll(e.clientX, e.clientY);
                  }}
                  onPointerUp={() => endMove(true)}
                  onPointerCancel={() => endMove(false)}
                  onMouseEnter={() => setHoveredEventId(p.event.id)}
                  onMouseLeave={() => setHoveredEventId(null)}
                  className={`absolute overflow-hidden rounded px-1 py-0.5 text-left text-xs leading-tight ${app.className} ${grabbable ? "touch-none" : ""} ${carried ? "opacity-30" : ""}`}
                  style={{
                    ...underlined({
                      left: i * COL + lane * w + 1,
                      width: w - 2,
                      top,
                      height: h - 1,
                    }),
                    ...app.style,
                  }}
                >
                  {oneRow ? (
                    // 短い予定: タイトル → 時刻 → ドット・未確定チップの順に
                    // 1行へ。入り切らない分は次の行に落ちてブロックが切る。
                    <span className="flex flex-wrap items-center gap-x-1">
                      <span className="min-w-0 max-w-full truncate font-medium">
                        <ReservationMark ev={p.event} />
                        {p.event.title}
                      </span>
                      <span className="shrink-0 text-[10px] tabular-nums opacity-70">
                        {spanLabel(p.event) ?? hhmm(p.topMin)}
                      </span>
                      {timeRowRight(
                        p.event,
                        color.kind === "mixed" ? participantDots(p.event) : null,
                      )}
                    </span>
                  ) : (
                    <span className="flex flex-wrap items-center justify-between gap-1">
                      <span className="shrink-0 text-[10px] tabular-nums opacity-70">
                        {spanLabel(p.event) ?? hhmm(p.topMin)}
                      </span>
                      {timeRowRight(
                        p.event,
                        color.kind === "mixed" ? participantDots(p.event) : null,
                      )}
                    </span>
                  )}
                  {blockLabel(p.event, !oneRow)}
                </button>
              );
            })}

            {/* 運んでいる予定。指/カーソルに付いてくる本体で、置き先の時刻を
                出す。抜け殻（元の位置）と違い色は元の予定のまま＝何を運んで
                いるかが分かる。レーンは考えず列の幅いっぱいに描く（運んでいる
                間だけの一時的な姿で、置いた後に他の予定と分け合った幅に
                落ち着く）。 */}
            {move &&
              (() => {
                const ev = move.event;
                const app = eventAppearance(colorOf(ev), false, false, false, false);
                const endMin = move.startMin + move.durationMin;
                return (
                  <div
                    className={`pointer-events-none absolute z-30 overflow-hidden rounded px-1 py-0.5 text-left text-xs leading-tight shadow-lg ${app.className}`}
                    style={{
                      ...underlined({
                        left: move.columnIndex * COL + 1,
                        width: COL - 2,
                        top: y(move.startMin),
                        height:
                          Math.max(y(endMin) - y(move.startMin), MIN_BLOCK) - 1,
                      }),
                      ...app.style,
                    }}
                  >
                    <span className="flex flex-wrap items-center justify-between gap-1">
                      <span className="shrink-0 text-[10px] tabular-nums opacity-70">
                        {hhmm(move.startMin)}
                      </span>
                      {timeRowRight(ev, null)}
                    </span>
                    {blockLabel(ev)}
                  </div>
                );
              })()}

            {/* 時差移動：出発列ブロック＋到着列ブロック＋リボン */}
            {(() => {
              // ゴースト（作成中の通常予定）が今どの列に居るか。時差移動の
              // 該当側だけレーンを override する判定に使う（下の di/ai 比較）。
              const ghostColKey = ghost
                ? columns[ghost.columnIndex]?.key
                : pcDrag
                  ? columns[pcDrag.columnIndex]?.key
                  : undefined;
              return transits.map((t) => {
                const di = colIndexByKey.get(t.departColumnKey);
                const ai = colIndexByKey.get(t.arriveColumnKey);
                if (di == null || ai == null) return null;
                const yd = y(t.departMin);
                const ya = y(t.arriveMin);
                const sel = selectedEventId === t.event.id;
                const hov = hoveredEventId === t.event.id;
                const color = colorOf(t.event);
                const app = eventAppearance(
                  color,
                  sel,
                  hov,
                  !!t.event.isDraft,
                  !isMyEvent(t.event),
                );
                const baseClass = app.className;
                const baseStyle = app.style;
                const dots =
                  color.kind === "mixed" ? participantDots(t.event) : null;
                const ov = laneOverrides?.get(t.event.id);
                if (di === ai) {
                  // 同一列で完結する移動（時差が戻らず時刻も前進）。1ブロックで描く。
                  // 同じ列・同じ時間帯に通常予定やゴーストがあればレーンを分け合う。
                  const useOv = ov && ghostColKey === t.departColumnKey;
                  const laneCount = useOv ? ov.laneCount : t.departLaneCount;
                  const lane = useOv ? ov.lane : t.departLane;
                  const w = COL / laneCount;
                  return (
                    <button
                      key={t.event.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEventClick(t.event.id, {
                          x: e.clientX,
                          y: e.clientY,
                        });
                      }}
                      onMouseEnter={() => setHoveredEventId(t.event.id)}
                      onMouseLeave={() => setHoveredEventId(null)}
                      className={`absolute overflow-hidden rounded px-1 py-0.5 text-left text-xs leading-tight ${baseClass}`}
                      style={{
                        ...underlined({
                          left: di * COL + lane * w + 1,
                          width: w - 2,
                          top: yd,
                          height: Math.max(ya - yd, MIN_BLOCK),
                        }),
                        ...baseStyle,
                      }}
                    >
                      <span className="flex flex-wrap items-center justify-between gap-1">
                        <span className="shrink-0 text-[10px] tabular-nums opacity-70">
                          {hhmm(t.departMin)} - {hhmm(t.arriveMin)}
                        </span>
                        {timeRowRight(t.event, dots)}
                      </span>
                      <span className="block font-medium [overflow-wrap:anywhere]">
                        <ReservationMark ev={t.event} />
                        {t.event.title}
                      </span>
                      {/* 通常の予定と同じく場所→メモの順に、高さの許す分だけ
                        出す（以前はメモだけだった。iOS と同形）。 */}
                      {[placeName(t.event.startPlaceId), t.event.note]
                        .filter((x): x is string => Boolean(x))
                        .map((text, i) => (
                          <span
                            key={i}
                            className="block text-[10px] leading-tight opacity-70 [overflow-wrap:anywhere]"
                          >
                            {text}
                          </span>
                        ))}
                    </button>
                  );
                }
                // 出発側・到着側は別列なので、それぞれ独立に重なり（＋ゴースト）を分け合う。
                const depUseOv = ov && ghostColKey === t.departColumnKey;
                const departLaneCount = depUseOv
                  ? ov.laneCount
                  : t.departLaneCount;
                const departLane = depUseOv ? ov.lane : t.departLane;
                const wd = COL / departLaneCount;
                const arrUseOv = ov && ghostColKey === t.arriveColumnKey;
                const arriveLaneCount = arrUseOv
                  ? ov.laneCount
                  : t.arriveLaneCount;
                const arriveLane = arrUseOv ? ov.lane : t.arriveLane;
                const wa = COL / arriveLaneCount;
                return (
                  <div key={t.event.id}>
                    {/* 出発側 */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEventClick(t.event.id, {
                          x: e.clientX,
                          y: e.clientY,
                        });
                      }}
                      onMouseEnter={() => setHoveredEventId(t.event.id)}
                      onMouseLeave={() => setHoveredEventId(null)}
                      className={`absolute overflow-hidden rounded px-1 py-0.5 text-left text-xs leading-tight ${baseClass}`}
                      style={{
                        ...underlined({
                          left: di * COL + departLane * wd + 1,
                          width: wd - 2,
                          top: yd,
                          height: Math.max(bodyH - yd, MIN_BLOCK),
                        }),
                        ...baseStyle,
                      }}
                    >
                      <span className="flex flex-wrap items-center justify-between gap-1">
                        <span className="shrink-0 text-[10px] tabular-nums opacity-70">
                          {hhmm(t.departMin)} - {hhmm(t.arriveMin)}
                        </span>
                        {timeRowRight(t.event, dots)}
                      </span>
                      <span className="block font-medium [overflow-wrap:anywhere]">
                        <ReservationMark ev={t.event} />
                        {t.event.title}
                      </span>
                      {/* 通常の予定と同じく場所→メモの順（iOS と同形）。2列に
                        分かれる便でも、どちらのブロックにも同じものを出す
                        （時刻表示と同じ考え方）。 */}
                      {[placeName(t.event.startPlaceId), t.event.note]
                        .filter((x): x is string => Boolean(x))
                        .map((text, i) => (
                          <span
                            key={i}
                            className="block text-[10px] leading-tight opacity-70 [overflow-wrap:anywhere]"
                          >
                            {text}
                          </span>
                        ))}
                    </button>
                    {/* 到着側 */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEventClick(t.event.id, {
                          x: e.clientX,
                          y: e.clientY,
                        });
                      }}
                      onMouseEnter={() => setHoveredEventId(t.event.id)}
                      onMouseLeave={() => setHoveredEventId(null)}
                      className={`absolute overflow-hidden rounded px-1 py-0.5 text-left text-xs leading-tight ${baseClass}`}
                      style={{
                        ...underlined({
                          left: ai * COL + arriveLane * wa + 1,
                          width: wa - 2,
                          top: 0,
                          height: Math.max(ya, MIN_BLOCK),
                        }),
                        ...baseStyle,
                      }}
                    >
                      <span className="flex flex-wrap items-center justify-between gap-1">
                        <span className="shrink-0 text-[10px] tabular-nums opacity-70">
                          {hhmm(t.departMin)} - {hhmm(t.arriveMin)}
                        </span>
                        {timeRowRight(t.event, dots)}
                      </span>
                      <span className="block font-medium [overflow-wrap:anywhere]">
                        <ReservationMark ev={t.event} />
                        {t.event.title}
                      </span>
                      {/* 通常の予定と同じく場所→メモの順（iOS と同形）。2列に
                        分かれる便でも、どちらのブロックにも同じものを出す
                        （時刻表示と同じ考え方）。 */}
                      {[placeName(t.event.startPlaceId), t.event.note]
                        .filter((x): x is string => Boolean(x))
                        .map((text, i) => (
                          <span
                            key={i}
                            className="block text-[10px] leading-tight opacity-70 [overflow-wrap:anywhere]"
                          >
                            {text}
                          </span>
                        ))}
                    </button>
                  </div>
                );
              });
            })()}

            {/* 現在時刻の線。全部の日を1本で横切り、予定の下をくぐる。予定の
                無い所は不透明の線、予定に掛かる所はかすかな赤を重ねて透けて
                見せる。押す・掴むのは素通しする。作成中・移動中の枠（z-20
                以上）よりは下。ブロックの矩形を集め終えた最後に描く。 */}
            {now && (
              <div
                className="pointer-events-none absolute left-0 z-10"
                style={{ top: y(now.minutes) - NOW_LINE_LEAD, width: totalW }}
              >
                <div
                  data-now-line
                  className={`absolute inset-x-0 top-0 ${NOW_UNDER_LINE}`}
                  style={NOW_LINE_STYLE}
                />
                {nowLineGaps(y(now.minutes), totalW, lineBlocks).map((g) => (
                  <div
                    key={g.left}
                    className={`absolute top-0 ${NOW_LINE}`}
                    style={{ ...NOW_LINE_STYLE, ...g }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
