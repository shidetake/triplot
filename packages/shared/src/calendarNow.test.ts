import { describe, expect, it } from "vitest";

import { floorToMinute, nowLineGaps, nowPosition } from "./calendarNow";
import { buildSchedule, type ScheduleEvent } from "./schedule";

function flight(
  id: string,
  [startAt, startTz]: [string, string],
  [endAt, endTz]: [string, string],
  members: string[] = [],
): ScheduleEvent {
  return {
    id,
    title: id,
    kind: "transit",
    allDay: false,
    startAt,
    endAt,
    startTz,
    endTz,
    tzDisambigTransitId: null,
    tzDisambigSide: null,
    startPlaceId: null,
    endPlaceId: null,
    participantsEveryone: members.length === 0,
    participantMemberIds: members,
    visibility: "shared",
    note: null,
    needsReservation: false,
    reservationDone: false,
  };
}

const TOKYO = "Asia/Tokyo";
const HNL = "Pacific/Honolulu";

/** 今の位置を「日付@列の役割 HH:MM」で読む。 */
function at(
  events: ScheduleEvent[],
  iso: string,
  opts: Partial<Parameters<typeof buildSchedule>[1]> = {},
): string | null {
  const s = buildSchedule(events, { defaultTimezone: TOKYO, ...opts });
  const p = nowPosition(s, Date.parse(iso));
  if (!p) return null;
  const c = s.columns.find((x) => x.key === p.columnKey)!;
  const hh = String(Math.floor(p.minutes / 60)).padStart(2, "0");
  const mm = String(p.minutes % 60).padStart(2, "0");
  return `${c.date}@${c.role} ${hh}:${mm}`;
}

describe("nowPosition: 移動の無い旅行", () => {
  const range = { tripStart: "2026-12-22", tripEnd: "2026-12-24" };

  it("旅行の時間帯で今日と時刻を決める", () => {
    expect(at([], "2026-12-23T14:47:59Z", range)).toBe("2026-12-23@day 23:47");
  });

  it("0時で次の日の列に移る", () => {
    expect(at([], "2026-12-23T14:59:59Z", range)).toBe("2026-12-23@day 23:59");
    expect(at([], "2026-12-23T15:00:00Z", range)).toBe("2026-12-24@day 00:00");
  });

  it("範囲の外では出さない（両端は旅行の時間帯の0時）", () => {
    expect(at([], "2026-12-21T14:59:59Z", range)).toBeNull();
    expect(at([], "2026-12-21T15:00:00Z", range)).toBe("2026-12-22@day 00:00");
    expect(at([], "2026-12-24T15:00:00Z", range)).toBeNull();
  });

  it("時間帯の手がかりが無い旅行では出さない（UTC で描かない）", () => {
    expect(
      at([], "2026-12-23T12:00:00Z", { ...range, defaultTimezone: null }),
    ).toBeNull();
  });

  it("日程も予定も無ければ出さない", () => {
    expect(at([], "2026-12-23T12:00:00Z")).toBeNull();
  });

  it("夏時間の切り替わりは現地の時計どおりに飛ぶ・戻る", () => {
    const la = { defaultTimezone: "America/Los_Angeles" };
    const spring = { ...la, tripStart: "2026-03-08", tripEnd: "2026-03-08" };
    expect(at([], "2026-03-08T09:59:00Z", spring)).toBe("2026-03-08@day 01:59");
    expect(at([], "2026-03-08T10:00:00Z", spring)).toBe("2026-03-08@day 03:00");
    const fall = { ...la, tripStart: "2026-11-01", tripEnd: "2026-11-01" };
    expect(at([], "2026-11-01T08:30:00Z", fall)).toBe("2026-11-01@day 01:30");
    expect(at([], "2026-11-01T09:30:00Z", fall)).toBe("2026-11-01@day 01:30");
    expect(at([], "2026-11-02T07:59:00Z", fall)).toBe("2026-11-01@day 23:59");
  });
});

describe("nowPosition: 時計が戻る便（同じ日付が2列）", () => {
  // 東京 4/28 19:10 (10:10Z) → ホノルル 4/28 07:30 (17:30Z)
  const events = [
    flight("f", ["2026-04-28T19:10:00", TOKYO], ["2026-04-28T07:30:00", HNL]),
  ];
  const range = { tripStart: "2026-04-27", tripEnd: "2026-04-30" };

  it.each([
    ["出発前は出発側", "2026-04-28T09:00:00Z", "2026-04-28@transit-depart 18:00"],
    ["機内は出発側", "2026-04-28T14:59:00Z", "2026-04-28@transit-depart 23:59"],
    ["出発日が終わったら到着側", "2026-04-28T15:00:00Z", "2026-04-28@transit-arrive 05:00"],
    ["到着後は到着側", "2026-04-28T17:30:00Z", "2026-04-28@transit-arrive 07:30"],
    ["翌日", "2026-04-29T10:00:00Z", "2026-04-29@day 00:00"],
  ])("%s", (_, iso, expected) => {
    expect(at(events, iso, range)).toBe(expected);
  });
});

describe("nowPosition: 往復の旅行", () => {
  it("帰りの便に乗るまでは現地、着いたら東京の時計", () => {
    const events = [
      flight("go", ["2026-04-28T19:10:00", TOKYO], ["2026-04-28T07:30:00", HNL]),
      flight("back", ["2026-05-03T12:00:00", HNL], ["2026-05-04T16:00:00", TOKYO]),
    ];
    expect(at(events, "2026-05-03T21:59:00Z")).toBe("2026-05-03@day 11:59");
    // 機内: ホノルルの 5/3 が終わるまで出発側、その後は到着側。
    expect(at(events, "2026-05-04T05:00:00Z")).toBe("2026-05-03@day 19:00");
    expect(at(events, "2026-05-04T07:00:00Z")).toBe("2026-05-04@day 16:00");
  });
});

describe("nowPosition: 時刻が前に進む便", () => {
  it("同じ日に着く便は、着いた時から到着地の時計になる", () => {
    // 香港 08:00 (00:00Z) → 東京 13:00 (04:00Z)。列は1つ。
    const events = [
      flight(
        "f",
        ["2026-05-02T08:00:00", "Asia/Hong_Kong"],
        ["2026-05-02T13:00:00", TOKYO],
      ),
    ];
    const range = { tripStart: "2026-05-01", tripEnd: "2026-05-03" };
    expect(at(events, "2026-05-02T03:59:00Z", range)).toBe("2026-05-02@day 11:59");
    expect(at(events, "2026-05-02T04:00:00Z", range)).toBe("2026-05-02@day 13:00");
    // 列の TZ（香港）ではまだ 5/2 だが、東京はもう 5/3。
    expect(at(events, "2026-05-02T15:30:00Z", range)).toBe("2026-05-03@day 00:30");
  });

  it("機内で到着時刻を追い越さない", () => {
    // 東京 10:00 (01:00Z) → 香港 14:00 (06:00Z)。着く直前、東京は 14:59。
    const events = [
      flight(
        "f",
        ["2026-05-02T10:00:00", TOKYO],
        ["2026-05-02T14:00:00", "Asia/Hong_Kong"],
      ),
    ];
    expect(at(events, "2026-05-02T04:30:00Z")).toBe("2026-05-02@day 13:30");
    expect(at(events, "2026-05-02T05:59:00Z")).toBe("2026-05-02@day 14:00");
    expect(at(events, "2026-05-02T06:01:00Z")).toBe("2026-05-02@day 14:01");
  });

  it("暦の1日が飛ぶ便は、列の無い時刻だけ出さない", () => {
    // LA 4/28 23:00 (4/29 06:00Z) → 東京 4/30 04:00 (4/29 19:00Z)
    const events = [
      flight(
        "f",
        ["2026-04-28T23:00:00", "America/Los_Angeles"],
        ["2026-04-30T04:00:00", TOKYO],
      ),
    ];
    expect(at(events, "2026-04-29T06:59:00Z")).toBe("2026-04-28@day 23:59");
    expect(at(events, "2026-04-29T07:00:00Z")).toBeNull();
    expect(at(events, "2026-04-29T15:00:00Z")).toBe("2026-04-30@day 00:00");
  });
});

describe("nowPosition: 見る人を切り替える", () => {
  // a だけ先にホノルルへ。b は東京に残る。
  const events = [
    flight(
      "f",
      ["2026-12-20T19:00:00", TOKYO],
      ["2026-12-20T07:00:00", HNL],
      ["a"],
    ),
  ];
  const range = {
    tripStart: "2026-12-19",
    tripEnd: "2026-12-25",
    memberIds: ["a", "b"],
  };

  it("同じ瞬間でも、その人の日付と時刻になる", () => {
    const now = "2026-12-23T14:47:00Z";
    expect(at(events, now, { ...range, viewerMemberId: "b" })).toBe(
      "2026-12-23@day 23:47",
    );
    expect(at(events, now, { ...range, viewerMemberId: "a" })).toBe(
      "2026-12-23@day 04:47",
    );
    const next = "2026-12-23T15:10:00Z";
    expect(at(events, next, { ...range, viewerMemberId: "b" })).toBe(
      "2026-12-24@day 00:10",
    );
    expect(at(events, next, { ...range, viewerMemberId: "a" })).toBe(
      "2026-12-23@day 05:10",
    );
  });

  it("最終日を過ぎた人には出さず、まだの人には出す", () => {
    const now = "2026-12-25T16:00:00Z";
    expect(at(events, now, { ...range, viewerMemberId: "b" })).toBeNull();
    expect(at(events, now, { ...range, viewerMemberId: "a" })).toBe(
      "2026-12-25@day 06:00",
    );
  });
});

it("floorToMinute", () => {
  expect(floorToMinute(Date.parse("2026-12-23T14:47:59.999Z"))).toBe(
    Date.parse("2026-12-23T14:47:00Z"),
  );
});

describe("nowLineGaps", () => {
  const b = (left: number, width: number, top: number, height: number) => ({
    left,
    width,
    top,
    height,
  });

  it("予定に掛からなければ端から端まで1本", () => {
    expect(nowLineGaps(50, 300, [b(100, 98, 60, 20)])).toEqual([
      { left: 0, width: 300 },
    ]);
  });

  it("予定に掛かる所を除く（並び順は問わない）", () => {
    expect(
      nowLineGaps(50, 300, [b(201, 99, 0, 100), b(101, 48, 40, 20)]),
    ).toEqual([
      { left: 0, width: 101 },
      { left: 149, width: 52 },
    ]);
  });

  it("重なる予定・中に収まる予定でも二重に数えない", () => {
    expect(
      nowLineGaps(50, 300, [
        b(100, 100, 0, 100),
        b(120, 20, 0, 100),
        b(150, 80, 0, 100),
      ]),
    ).toEqual([
      { left: 0, width: 100 },
      { left: 230, width: 70 },
    ]);
  });

  it("上端の行は隠れ、下端のすぐ下の行は隠れない", () => {
    const block = [b(0, 300, 50, 20)];
    expect(nowLineGaps(50, 300, block)).toEqual([]);
    expect(nowLineGaps(69, 300, block)).toEqual([]);
    expect(nowLineGaps(70, 300, block)).toEqual([{ left: 0, width: 300 }]);
  });
});
