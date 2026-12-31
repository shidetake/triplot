import { describe, expect, it } from "vitest";

import type { Flight } from "../flight";
import { buildTripTzTimeline } from "../schedule";

import {
  deriveEventDraftItems,
  deriveExpenseDraftItems,
  draftEventId,
  draftIdFromEventId,
  draftToScheduleEvent,
  type EventDraftItem,
} from "./drafts";
import type { EventDraft, Receipt } from "./schema";

const places = [
  {
    id: "kai",
    name: "Kai Coffee",
    formattedAddress: "2490 Kalakaua Ave, Honolulu, HI",
  },
];

function receipt(p: Partial<Receipt>): Receipt {
  return {
    merchant: "Kai Coffee",
    total: 12.5,
    currency: "USD",
    date: "2026-08-01",
    serviceDate: null,
    time: null,
    category: "飲食",
    location: null,
    address: null,
    items: null,
    referenceIds: [],
    isUpdate: false,
    totalIsDelta: false,
    dateIsSettlement: false,
    settlementTz: null,
    ...p,
  };
}

function flightFixture(p: Partial<Flight> = {}): Flight {
  return {
    number: "ZG002",
    airlineName: "ZIPAIR Tokyo",
    aircraftModel: null,
    departure: {
      iata: "NRT",
      icao: "RJAA",
      name: "Tokyo Narita",
      municipality: "Tokyo",
      lat: 35.76,
      lng: 140.39,
      timeZone: "Asia/Tokyo",
      terminal: "1",
      scheduledLocal: "2026-08-01T19:10",
    },
    arrival: {
      iata: "HNL",
      icao: "PHNL",
      name: "Honolulu",
      municipality: "Honolulu",
      lat: 21.32,
      lng: -157.92,
      timeZone: "Pacific/Honolulu",
      terminal: null,
      scheduledLocal: "2026-08-01T07:25",
    },
    source: { kind: "actual" },
    ...p,
  };
}

function eventDraft(p: Partial<EventDraft>): EventDraft {
  return {
    kind: "timed",
    title: "ハイキング",
    service: "other",
    startDate: "2026-08-01",
    startTime: "09:00",
    endDate: null,
    endTime: null,
    departTz: null,
    arriveTz: null,
    vehicleNumber: null,
    departTerminal: null,
    arriveTerminal: null,
    departLocation: null,
    arriveLocation: null,
    location: null,
    address: null,
    referenceId: null,
    isUpdate: false,
    timeFromReceipt: false,
    ...p,
  };
}

const expenseCtx = {
  categories: [
    { id: "cat-food", name: "飲食" },
    { id: "cat-other", name: "その他" },
  ],
  defaultCurrency: "JPY" as const,
  fallbackCategoryId: "cat-other",
  places,
  unknownMerchantLabel: "不明な店",
  tzTimeline: { fallbackTz: "Asia/Tokyo", transits: [] },
};

describe("deriveExpenseDraftItems", () => {
  it("海外旅行の自国側の移動は渡航のカテゴリで開く", () => {
    // 帰国後の「品川 → 京都」の新幹線。1通のメールからは国内旅行の移動と
    // 区別が付かないので LLM は現地移動に倒しがちだが、旅行が TZ をまたいで
    // いれば自国側の移動は行き帰りの一部（resolveTransportCategory）。
    const ctx = {
      ...expenseCtx,
      categories: [
        ...expenseCtx.categories,
        { id: "cat-travel", name: "渡航" },
        { id: "cat-local", name: "現地移動" },
      ],
      tzTimeline: {
        fallbackTz: "Asia/Tokyo",
        transits: [
          {
            transitId: "out",
            departDate: "2026-05-01",
            arriveDate: "2026-05-01",
            departTz: "Asia/Tokyo",
            arriveTz: "Pacific/Honolulu",
            departTime: "21:25",
            arriveTime: "09:40",
            participantsEveryone: true,
            participantMemberIds: [],
          },
          {
            transitId: "back",
            departDate: "2026-05-05",
            arriveDate: "2026-05-05",
            departTz: "Pacific/Honolulu",
            arriveTz: "Asia/Tokyo",
            departTime: "11:55",
            arriveTime: "15:20",
            participantsEveryone: true,
            participantMemberIds: [],
          },
        ],
      },
    };
    const shinkansen = receipt({
      merchant: "JR東海",
      date: "2026-05-05",
      time: "18:30",
      category: "現地移動",
      currency: "JPY",
      total: 13850,
    });
    const waikiki = receipt({
      merchant: "Uber",
      date: "2026-05-03",
      category: "現地移動",
    });
    const items = deriveExpenseDraftItems(
      [
        { id: "d1", email_id: "e1", kind: "expense", payload: shinkansen },
        { id: "d2", email_id: "e2", kind: "expense", payload: waikiki },
      ],
      ctx,
    );
    const byId = new Map(items.map((i) => [i.id, i.initialCategoryId]));
    expect(byId.get("d1")).toBe("cat-travel");
    // 旅行先での移動はそのまま。
    expect(byId.get("d2")).toBe("cat-local");
  });

  it("支払いが0円のレシートも、金額0の下書きになる", () => {
    const items = deriveExpenseDraftItems(
      [
        {
          id: "d1",
          email_id: "e1",
          kind: "expense",
          payload: receipt({ total: 0, currency: "USD" }),
        },
      ],
      expenseCtx,
    );
    expect(items.map((i) => i.initialPrice)).toEqual([0]);
  });

  it("使う日の古い順に並べる（同じ日はレシートの時刻順）", () => {
    // 取り込んだ順（inbound_drafts の created_at）ではなく、旅程の順で
    // 並んでほしい。まとめて転送するとメールの到着順は旅程と無関係になる。
    const items = deriveExpenseDraftItems(
      [
        {
          id: "d1",
          email_id: "e1",
          kind: "expense",
          payload: receipt({ date: "2026-08-03" }),
        },
        {
          id: "d2",
          email_id: "e2",
          kind: "expense",
          payload: receipt({ date: "2026-08-01", time: "18:00" }),
        },
        {
          id: "d3",
          email_id: "e3",
          kind: "expense",
          payload: receipt({ date: "2026-08-01", time: "09:30" }),
        },
        {
          id: "d4",
          email_id: "e4",
          kind: "expense",
          payload: receipt({ date: "2026-08-01", time: null }),
        },
      ],
      expenseCtx,
    );
    expect(items.map((i) => i.id)).toEqual(["d4", "d3", "d2", "d1"]);
  });

  // 決済通知の日付は発行元の暦（日本時間）で、店の場所が Google で引けないと
  // 現地に直せない。旅程を土地の代わりにする経路（localizeSettlementByTrip）が
  // 読み出しのたびに効くので、旅行に移動が入った後は日付と時刻が直る。
  describe("店の場所が分からない決済通知", () => {
    const wholefds = {
      id: "d1",
      email_id: "e1",
      kind: "expense" as const,
      payload: receipt({
        merchant: "WHOLEFDS QUE#10615",
        total: 114.1,
        date: "2026-04-29",
        time: null,
        dateIsSettlement: true,
        settlementTz: "Asia/Tokyo",
        // 送信 = 日本 4/29 10:42 = ホノルル 4/28 15:42。
        sentAt: "2026-04-29T01:42:13.000Z",
      } as Partial<Receipt> & { sentAt: string }),
    };
    const hawaii = {
      fallbackTz: "Asia/Tokyo",
      transits: [
        {
          transitId: "t1",
          // 実データと同じく、出発も到着も同じ暦日（日本 4/28 19:10 発 →
          // ホノルル 4/28 07:25 着）。この日は候補が2つ出る。
          departDate: "2026-04-28",
          departTime: "19:10",
          departTz: "Asia/Tokyo",
          arriveDate: "2026-04-28",
          arriveTime: "07:25",
          participantsEveryone: true,
          participantMemberIds: [],
          arriveTz: "Pacific/Honolulu",
        },
      ],
    };

    it("旅程に移動が無いうちは発行元の暦のまま（時刻も付かない）", () => {
      const [item] = deriveExpenseDraftItems([wholefds], expenseCtx);
      expect(item.initialPaidAt).toBe("2026-04-29");
      expect(item.initialTime).toBeUndefined();
    });

    // 現地化は保存されている値そのものを書き換えるので、済んだかどうかの印が
    // 残らない。二度掛けると、既に現地の壁時計になっているものを発行元の暦と
    // 読んでずらす。実データ: ホノルル 4/29 13:25（取り込み時に現地化済み）が
    // 4/28 18:25 になった。
    it("取り込み時に現地化済みのもの（暦が書かれている）は触らない", () => {
      const done = {
        ...wholefds,
        payload: {
          ...wholefds.payload,
          // 取り込み時の現地化が入れた値（ホノルルの壁時計）と、それがどの土地の
          // 壁時計かの記録。**この記録があることが「済んでいる」の根拠**
          // （StoredReceipt.tz 参照）。
          date: "2026-04-29",
          time: "13:25",
          writtenTz: "Pacific/Honolulu",
          resolvedPlace: { placeId: "p1", name: "Hanauma Bay", lat: 21.269, lng: -157.694 },
        },
      };
      const [item] = deriveExpenseDraftItems([done], {
        ...expenseCtx,
        tzTimeline: hawaii,
      });
      expect(item.initialPaidAt).toBe("2026-04-29");
      expect(item.initialTime).toBe("13:25");
    });

    it("移動が入ると、その瞬間に居た土地の日付と時刻になる", () => {
      const [item] = deriveExpenseDraftItems([wholefds], {
        ...expenseCtx,
        tzTimeline: hawaii,
      });
      expect(item.initialPaidAt).toBe("2026-04-28");
      expect(item.initialTime).toBe("15:42");
    });

    // 日付をホノルルで決めたのに、タイムゾーンだけ別の手がかりで当て直すと
    // 食い違う（実データ: 4/28 15:42 に日本のタイムゾーンが付いていた。4/28 を
    // 選べた根拠がホノルルなので、この組み合わせはありえない）。
    it("移動日でも、現地化が読んだタイムゾーンがそのまま付く", () => {
      const [item] = deriveExpenseDraftItems([wholefds], {
        ...expenseCtx,
        tzTimeline: hawaii,
      });
      // 4/28 は到着日＝候補が2つ出る日。到着側（ホノルル）が選ばれる。
      expect(item.initialPaidAt).toBe("2026-04-28");
      expect(item.tzDisambig).toEqual({ transitId: "t1", side: "arrive" });
    });

    // 同じレシートから出た推定の予定も、直した日時から引き直される（終日→時間付き）。
    it("推定の予定も終日から時間付きになる", () => {
      const drafts = [
        wholefds,
        {
          id: "d2",
          email_id: "e1",
          kind: "event" as const,
          payload: {
            title: "買い物",
            kind: "allday",
            startDate: "2026-04-29",
            startTime: null,
            endDate: null,
            endTime: null,
            timeFromReceipt: true,
          },
        },
      ];
      const [ev] = deriveEventDraftItems(drafts, {
        ...eventCtx,
        tzTimeline: hawaii,
      });
      expect(ev.prefill.kind3).toBe("timed");
      expect(ev.date).toBe("2026-04-28");
      // 買い物 = 30分・会計は最後なので、レシート時刻が終了になる。
      expect(ev.time).toBe("15:12");
      expect(ev.prefill.endTime).toBe("15:42");
    });
  });

  // 重なりを解く時の前後は「推測でない時刻」で決める（EventDraftItem.anchorMin）。
  // レシートから作った予定だけがこれを持つ。同じメールから予約の予定も出る
  // ことがあり（アクティビティの予約＋その決済）、そちらは時刻自体が事実なので
  // 会計時刻を当ててはいけない。
  it("予約から作った予定には会計時刻を当てない", () => {
    const drafts = [
      {
        id: "r",
        email_id: "e1",
        kind: "expense" as const,
        payload: receipt({ date: "2026-08-01", time: "18:30" }),
      },
      {
        id: "v1",
        email_id: "e1",
        kind: "event" as const,
        payload: {
          title: "買い物",
          kind: "timed",
          startDate: "2026-08-01",
          startTime: "18:00",
          endDate: "2026-08-01",
          endTime: "18:30",
          timeFromReceipt: true,
        },
      },
      {
        id: "v2",
        email_id: "e1",
        kind: "event" as const,
        payload: {
          title: "シュノーケリング",
          kind: "timed",
          startDate: "2026-08-01",
          startTime: "10:00",
          endDate: "2026-08-01",
          endTime: "12:00",
          timeFromReceipt: false,
        },
      },
    ];
    const by = Object.fromEntries(
      deriveEventDraftItems(drafts, eventCtx).map((i) => [
        i.prefill.title,
        i.anchorMin,
      ]),
    );
    expect(by["買い物"]).not.toBeNull();
    expect(by["シュノーケリング"]).toBeNull();
  });

  // 使う日が買った日と違うレシートは時刻を持てない（書いてあるのは購入時刻で、
  // 搭乗日と組み合わせると実在しない日時になるため）。本当の時刻は同じメールの
  // 予定が持っているので、そこから借りる。
  describe("使う日が買った日と違うレシートの時刻", () => {
    // 3/1 に買った 4/30 の便。購入時刻 17:58 は 4/30 の時刻ではない。
    const ride = (o: Partial<EventDraft> = {}) => [
      {
        id: "e1",
        email_id: "m1",
        kind: "expense" as const,
        payload: receipt({
          merchant: "ZG002",
          date: "2026-03-01",
          time: "17:58", // 購入（決済）時刻
          serviceDate: "2026-04-30",
          category: "渡航",
        }),
      },
      {
        id: "v1",
        email_id: "m1",
        kind: "event" as const,
        payload: {
          title: "ZG002",
          kind: "transit",
          startDate: "2026-04-30",
          startTime: "18:07",
          endDate: "2026-04-30",
          endTime: "18:32",
          ...o,
        },
      },
    ];

    it("同じメールの予定の開始時刻を借りる（乗車時刻・出発時刻）", () => {
      const [item] = deriveExpenseDraftItems(ride(), expenseCtx);
      expect(item.initialPaidAt).toBe("2026-04-30");
      expect(item.initialTime).toBe("18:07");
    });

    it("予定が時刻を持たない（宿泊などの終日）なら入れない", () => {
      const [item] = deriveExpenseDraftItems(
        ride({ kind: "allday", startTime: null, endTime: null }),
        expenseCtx,
      );
      expect(item.initialTime).toBeUndefined();
    });

    // ここが循環の入口。推定の予定は「支払いの瞬間」を伸ばした
    // だけの写しなので、そこから費用の時刻を借りると、搭乗日と購入時刻を
    // 組み合わせた実在しない日時が経路を変えて復活する。
    it("使う日が買った日と同じなら、購入時刻をそのまま使う（借りない）", () => {
      const same = [
        {
          id: "e1",
          email_id: "m1",
          kind: "expense" as const,
          payload: receipt({
            merchant: "Island Vintage Wine Bar",
            date: "2026-05-02",
            time: "20:15",
            serviceDate: "2026-05-02",
          }),
        },
      ];
      const [item] = deriveExpenseDraftItems(same, expenseCtx);
      expect(item.initialPaidAt).toBe("2026-05-02");
      expect(item.initialTime).toBe("20:15");
    });

    it("推定の予定からは借りない（自分が導いた値を読み返さない）", () => {
      const [item] = deriveExpenseDraftItems(
        ride({ kind: "timed", timeFromReceipt: true }),
        expenseCtx,
      );
      expect(item.initialTime).toBeUndefined();
    });

    it("予定の日が違うなら借りない（別の日の時刻を当てない）", () => {
      const [item] = deriveExpenseDraftItems(
        ride({ startDate: "2026-05-01" }),
        expenseCtx,
      );
      expect(item.initialTime).toBeUndefined();
    });
  });

  it("航空券・宿は支払日でなく使う日（serviceDate）の位置に並ぶ", () => {
    // 実データ: 2025-11-28 購入・2026-05-04 搭乗の航空券。支払日で並べると
    // 旅程のずっと手前（一覧の先頭）に飛んでしまう。
    const items = deriveExpenseDraftItems(
      [
        {
          id: "flight",
          email_id: "e1",
          kind: "expense",
          payload: receipt({
            date: "2025-11-28",
            serviceDate: "2026-05-04",
            time: "10:15",
          }),
        },
        {
          id: "d1",
          email_id: "e2",
          kind: "expense",
          payload: receipt({ date: "2026-05-01" }),
        },
        {
          id: "d2",
          email_id: "e3",
          kind: "expense",
          payload: receipt({ date: "2026-05-05" }),
        },
      ],
      expenseCtx,
    );
    expect(items.map((i) => i.id)).toEqual(["d1", "flight", "d2"]);
    // 費用に入る日付・行に出す日付も同じ「使う日」。3つが揃っているので、
    // 確定しても行の位置が動かない（費用が持てる日付は paid_at 1本だけ）。
    expect(items[1].initialPaidAt).toBe("2026-05-04");
    expect(items[1].labelParts[2]).toBe("5/4");
    // 購入時刻は搭乗日と組み合わせると実在しない日時になるので捨てる。
    expect(items[1].initialTime).toBeUndefined();
  });

  it("カテゴリ名の一致・保存済み場所マッチ・ラベル部品を組み立てる", () => {
    const items = deriveExpenseDraftItems(
      [{ id: "d1", email_id: "e-d1", kind: "expense", payload: receipt({}) }],
      expenseCtx,
    );
    expect(items).toHaveLength(1);
    const it1 = items[0];
    expect(it1.labelParts).toEqual(["Kai Coffee", "$12.50", "8/1"]);
    expect(it1.initialCategoryId).toBe("cat-food");
    expect(it1.initialCurrency).toBe("USD");
    expect(it1.initialPlace).toEqual({
      kind: "saved",
      id: "kai",
      name: "Kai Coffee",
    });
    expect(it1.autoResolvePlace).toBeNull();
  });

  it("不正通貨は精算通貨に、未知カテゴリは fallback に落ちる", () => {
    const items = deriveExpenseDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "expense",
          payload: receipt({ currency: "$", category: "飲食" }),
        },
      ],
      { ...expenseCtx, categories: [{ id: "cat-other", name: "その他" }] },
    );
    expect(items[0].initialCurrency).toBe("JPY");
    expect(items[0].initialCategoryId).toBe("cat-other");
  });

  it("店名が保存済みに当たらなければ autoResolvePlace を持つ", () => {
    const items = deriveExpenseDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "expense",
          payload: receipt({
            merchant: "Yard House",
            address: "226 Lewers St, Honolulu, HI",
          }),
        },
      ],
      expenseCtx,
    );
    expect(items[0].initialPlace).toBeNull();
    expect(items[0].autoResolvePlace).toEqual({
      name: "Yard House",
      address: "226 Lewers St, Honolulu, HI",
    });
  });

  it("店名が保存済みに当たらなくても事前解決済みの Google の場所があればそれを使う", () => {
    const items = deriveExpenseDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "expense",
          payload: {
            ...receipt({ merchant: "Yard House", location: "Lewers St" }),
            resolvedPlace: {
              placeId: "g-yard-house",
              name: "Yard House",
              formattedAddress: "2301 Kalakaua Ave, Honolulu",
              lat: 21.28,
              lng: -157.83,
              region: "Hawaii",
              locality: "Honolulu",
              rating: null,
              userRatingCount: null,
              primaryType: "restaurant",
            },
          },
        },
      ],
      expenseCtx,
    );
    expect(items[0].initialPlace).toEqual({
      kind: "google",
      placeId: "g-yard-house",
      name: "Yard House",
      address: "2301 Kalakaua Ave, Honolulu",
      lat: 21.28,
      lng: -157.83,
      region: "Hawaii",
      locality: "Honolulu",
      icon: "food",
    });
    // Google 解決済みなので web のクライアント側自動解決は不要。
    expect(items[0].autoResolvePlace).toBeNull();
  });

  it("event 下書きは無視し、merchant 空はフォールバック見出しにする", () => {
    const items = deriveExpenseDraftItems(
      [
        { id: "d1", email_id: "e-d1", kind: "event", payload: eventDraft({}) },
        {
          id: "d2",
          email_id: "e-d2",
          kind: "expense",
          payload: receipt({ merchant: "" }),
        },
      ],
      expenseCtx,
    );
    expect(items).toHaveLength(1);
    expect(items[0].labelParts[0]).toBe("不明な店");
  });
});

const eventCtx = {
  tzTimeline: buildTripTzTimeline([], "Pacific/Honolulu"),
  places,
  locale: "ja",
  untitledLabel: "無題の予定",
  reservationRefLabel: (ref: string) => `予約番号: ${ref}`,
};

describe("deriveEventDraftItems", () => {
  it("旅程からTZを解決し、便名と予約番号をメモに並べる", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: eventDraft({
            kind: "transit",
            title: "NRT-HNL",
            service: "flight",
            startTime: "21:00",
            endDate: "2026-08-01",
            endTime: "09:35",
            departTz: "Asia/Tokyo",
            arriveTz: "Pacific/Honolulu",
            vehicleNumber: "NH184",
            referenceId: "ABC123",
            departLocation: "成田国際空港",
            departTerminal: "Terminal 1",
          }),
        },
      ],
      eventCtx,
    );
    expect(items).toHaveLength(1);
    const it1 = items[0];
    expect(it1.tz).toBe("Pacific/Honolulu");
    expect(it1.date).toBe("2026-08-01");
    expect(it1.time).toBe("21:00");
    expect(it1.prefill.kind3).toBe("transit");
    expect(it1.prefill.note).toBe("NH184 ・ 予約番号: ABC123");
    // 出発地は保存済みに当たらない → ターミナル付き検索語の autoResolve。
    expect(it1.prefill.place).toBeNull();
    // 航空便なので、解決できた場所には空港のアイコンを付ける。
    expect(it1.prefill.autoResolvePlace).toEqual({
      name: "成田国際空港",
      address: null,
      searchQuery: "成田国際空港 Terminal 1",
      icon: "airport",
    });
    // 便名として解釈できる vehicleNumber は正規形で flightNumber にも入る
    // （確定フォームがフライト番号機能を自動起動するのに使う）。
    expect(it1.prefill.flightNumber).toBe("NH184");
  });

  it("vehicleNumber が便名として解釈できない（列車等）ときは flightNumber は null", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: eventDraft({
            kind: "transit",
            title: "東京-新大阪",
            vehicleNumber: "のぞみ23号",
          }),
        },
      ],
      eventCtx,
    );
    expect(items[0].prefill.note).toBe("のぞみ23号");
    expect(items[0].prefill.flightNumber).toBeNull();
  });

  it("事前解決済みフライトがあれば applyFlight と同じ組み立てになる（予約番号を混ぜない・便名ピッカーを再起動しない）", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: {
            ...eventDraft({
              kind: "transit",
              title: "NRT-HNL",
              vehicleNumber: "ZG002",
              referenceId: "ABC123",
              departLocation: "成田国際空港",
            }),
            resolvedFlight: flightFixture(),
          },
        },
      ],
      eventCtx,
    );
    expect(items).toHaveLength(1);
    const it1 = items[0];
    expect(it1.date).toBe("2026-08-01");
    expect(it1.time).toBe("19:10");
    expect(it1.prefill.title).toBe("ZG002 Tokyo → Honolulu");
    // 予約番号・便名の生テキストは混ぜない（手動でフライト番号機能を使った
    // 時と同じくターミナルのメモだけ）。
    expect(it1.prefill.note).toBe("Terminal 1 → --");
    expect(it1.prefill.endDate).toBe("2026-08-01");
    expect(it1.prefill.endTime).toBe("07:25");
    // 座標があるので TZ は座標から導出させる（上書きしない）。
    expect(it1.prefill.departTz).toBeNull();
    expect(it1.prefill.arriveTz).toBeNull();
    expect(it1.prefill.place).toEqual({
      kind: "free",
      name: "Tokyo Narita",
      lat: 35.76,
      lng: 140.39,
      icon: "airport",
    });
    expect(it1.prefill.endPlace).toEqual({
      kind: "free",
      name: "Honolulu",
      lat: 21.32,
      lng: -157.92,
      icon: "airport",
    });
    // 確定済み相当なのでフライト番号機能を再起動させない。
    expect(it1.prefill.flightNumber).toBeNull();
  });

  it("空港が Google の場所に解決できていれば座標つき自由入力より優先する", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: {
            ...eventDraft({
              kind: "transit",
              title: "NRT-HNL",
              vehicleNumber: "ZG002",
            }),
            resolvedFlight: flightFixture(),
            resolvedDeparturePlace: {
              placeId: "g-narita",
              name: "成田国際空港",
              formattedAddress: "千葉県成田市",
              lat: 35.7647,
              lng: 140.3864,
              region: "千葉県",
              locality: "成田市",
              rating: null,
              userRatingCount: null,
              primaryType: "airport",
            },
            resolvedArrivalPlace: null,
          },
        },
      ],
      eventCtx,
    );
    const it1 = items[0];
    // 出発地は Google 解決できたので google kind（手動確定と同じ google_place_id
    // になり、表記違いでの重複登録を DB 側のデデュープに頼らず避けられる）。
    expect(it1.prefill.place).toEqual({
      kind: "google",
      placeId: "g-narita",
      name: "成田国際空港",
      address: "千葉県成田市",
      lat: 35.7647,
      lng: 140.3864,
      region: "千葉県",
      locality: "成田市",
      icon: "airport",
    });
    // 到着地は解決できなかったので座標つき自由入力にフォールバック。
    expect(it1.prefill.endPlace).toEqual({
      kind: "free",
      name: "Honolulu",
      lat: 21.32,
      lng: -157.92,
      icon: "airport",
    });
  });

  it("timed はタイトルを場所の手がかりにし、保存済みマッチを事前入力する", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: eventDraft({ title: "Kai Coffee", startTime: null }),
        },
      ],
      eventCtx,
    );
    expect(items[0].time).toBe("09:00"); // 時刻不明のデフォルト
    expect(items[0].prefill.place).toEqual({
      kind: "saved",
      id: "kai",
      name: "Kai Coffee",
    });
    expect(items[0].prefill.autoResolvePlace).toBeNull();
  });

  it("timed で保存済みに当たらなくても事前解決済みの Google の場所があればそれを使う", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: {
            ...eventDraft({ title: "Yard House", location: "Lewers St" }),
            resolvedNamedPlace: {
              placeId: "g-yard-house",
              name: "Yard House",
              formattedAddress: "2301 Kalakaua Ave, Honolulu",
              lat: 21.28,
              lng: -157.83,
              region: "Hawaii",
              locality: "Honolulu",
              rating: null,
              userRatingCount: null,
              primaryType: "restaurant",
            },
          },
        },
      ],
      eventCtx,
    );
    expect(items[0].prefill.place).toEqual({
      kind: "google",
      placeId: "g-yard-house",
      name: "Yard House",
      address: "2301 Kalakaua Ave, Honolulu",
      lat: 21.28,
      lng: -157.83,
      region: "Hawaii",
      locality: "Honolulu",
      icon: null,
    });
    expect(items[0].prefill.autoResolvePlace).toBeNull();
  });

  it("配車の移動は乗車地・降車地を両方とも事前入力する", () => {
    const candidate = (placeId: string, name: string) => ({
      placeId,
      name,
      formattedAddress: "",
      lat: 21.3,
      lng: -157.9,
      region: "HI",
      locality: "Honolulu",
      rating: null,
      userRatingCount: null,
      primaryType: null,
    });
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: {
            ...eventDraft({
              kind: "transit",
              title: "移動",
              departLocation: "412 Lewers St, Honolulu, HI 96815, US",
              arriveLocation: "Daniel K. Inouye International Airport",
            }),
            resolvedDeparturePlace: candidate("g-pickup", "412 Lewers St"),
            resolvedArrivalPlace: candidate(
              "g-hnl",
              "ダニエル・K・イノウエ国際空港",
            ),
          },
        },
      ],
      eventCtx,
    );
    expect(items[0].prefill.place).toMatchObject({
      kind: "google",
      placeId: "g-pickup",
    });
    expect(items[0].prefill.endPlace).toMatchObject({
      kind: "google",
      placeId: "g-hnl",
    });
  });

  // **Google で引けたらそれを使う。** 保存済みとの名前の照合は受け皿に置く
  // （placeMatch.ts 参照）。広い名前が具体的な店を飲み込む方向に外れるため
  // （実データ: 地名「Waikiki」が「Hula Grill Waikiki」を飲み込んだ）。
  // 同じ場所に寄せる目的は、確定時に同じ Google の場所 ID の行を再利用する
  // ことで達成される。
  it("降車地は保存済みの場所より解決済みの候補を優先する", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: {
            ...eventDraft({
              kind: "transit",
              title: "移動",
              departLocation: "412 Lewers St",
              arriveLocation: "ダニエル・K・イノウエ国際空港",
            }),
            resolvedArrivalPlace: {
              placeId: "g-hnl",
              name: "ダニエル・K・イノウエ国際空港",
              formattedAddress: "",
              lat: 21.3,
              lng: -157.9,
              region: "HI",
              locality: "Honolulu",
              rating: null,
              userRatingCount: null,
              primaryType: null,
            },
          },
        },
      ],
      {
        ...eventCtx,
        places: [
          {
            id: "saved-hnl",
            name: "ダニエル・K・イノウエ国際空港",
            formattedAddress: null,
          },
        ],
      },
    );
    expect(items[0].prefill.endPlace).toMatchObject({
      kind: "google",
      placeId: "g-hnl",
    });
  });

  // 受け皿の側。カードの明細表記のように Google で引けない名前は、ここでしか
  // 既存の場所に寄せられない。
  it("降車地が Google で引けなければ、保存済みの場所に寄せる", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: eventDraft({
            kind: "transit",
            title: "移動",
            departLocation: "412 Lewers St",
            arriveLocation: "ダニエル・K・イノウエ国際空港",
          }),
        },
      ],
      {
        ...eventCtx,
        places: [
          {
            id: "saved-hnl",
            name: "ダニエル・K・イノウエ国際空港",
            formattedAddress: null,
          },
        ],
      },
    );
    expect(items[0].prefill.endPlace).toEqual({
      kind: "saved",
      id: "saved-hnl",
      name: "ダニエル・K・イノウエ国際空港",
    });
  });

  it("降車地が解決できなくても、抽出した文字列を自由入力として残す", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: eventDraft({
            kind: "transit",
            title: "移動",
            service: "ride",
            departLocation: "988 Halekauwila St, Honolulu, HI 96814, US",
            arriveLocation: "2259 Kalakaua Ave, Honolulu, HI 96815, US",
          }),
        },
      ],
      eventCtx,
    );
    // 出発地は autoResolvePlace が受け皿になる（web は自動解決、RN は自由入力）。
    expect(items[0].prefill.autoResolvePlace).toMatchObject({
      name: "988 Halekauwila St, Honolulu, HI 96814, US",
    });
    // 到着地は受け皿が無く空になっていた。自由入力として残す。
    // 配車の乗り降りした場所は乗り物の場所ではないのでアイコンは付けない。
    expect(items[0].prefill.endPlace).toEqual({
      kind: "free",
      name: "2259 Kalakaua Ave, Honolulu, HI 96815, US",
      lat: null,
      lng: null,
      icon: null,
    });
  });

  it("transit（未解決フライト）は resolvedNamedPlace を無視する", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: {
            ...eventDraft({
              kind: "transit",
              title: "NRT-HNL",
              service: "flight",
              departLocation: "成田国際空港",
            }),
            // transit 用ではないので無視されるべき（誤って event.kind !== "transit"
            // のガードが外れていないかの回帰チェック）。
            resolvedNamedPlace: {
              placeId: "g-wrong",
              name: "誤った候補",
              formattedAddress: "",
              lat: 0,
              lng: 0,
              region: null,
              locality: null,
              rating: null,
              userRatingCount: null,
              primaryType: null,
            },
          },
        },
      ],
      eventCtx,
    );
    expect(items[0].prefill.place).toBeNull();
    expect(items[0].prefill.autoResolvePlace).toEqual({
      name: "成田国際空港",
      address: null,
      searchQuery: undefined,
      icon: "airport",
    });
  });

  it("タイトル空はフォールバック見出し（prefill.title は空のまま）", () => {
    const items = deriveEventDraftItems(
      [
        {
          id: "d1",
          email_id: "e-d1",
          kind: "event",
          payload: eventDraft({ title: "" }),
        },
      ],
      eventCtx,
    );
    expect(items[0].labelParts[0]).toBe("無題の予定");
    expect(items[0].prefill.title).toBe("");
  });
});

describe("draftToScheduleEvent", () => {
  const base: EventDraftItem = {
    id: "d1",
    draftIds: ["d1"],
    emailIds: ["e-d1"],
    anchorMin: null,
    labelParts: ["NRT-HNL", "8/1 21:00 → 8/1 09:35"],
    date: "2026-08-01",
    time: "21:00",
    tz: "Pacific/Honolulu",
    prefill: {
      kind3: "transit",
      tzDisambig: null,
      title: "NRT-HNL",
      booked: false,
      note: null,
      endDate: "2026-08-01",
      endTime: "09:35",
      departTz: "Asia/Tokyo",
      arriveTz: "Pacific/Honolulu",
      place: null,
      endPlace: null,
      autoResolvePlace: null,
      flightNumber: null,
    },
  };

  it("transit は departTz/arriveTz を持つ疑似イベントになる", () => {
    const ev = draftToScheduleEvent(base, "me");
    expect(ev.id).toBe(draftEventId("d1"));
    expect(ev.isDraft).toBe(true);
    expect(ev.kind).toBe("transit");
    expect(ev.startAt).toBe("2026-08-01T21:00");
    expect(ev.endAt).toBe("2026-08-01T09:35");
    expect(ev.startTz).toBe("Asia/Tokyo");
    expect(ev.endTz).toBe("Pacific/Honolulu");
    expect(ev.participantMemberIds).toEqual([]); // 全員のシュガー
    expect(ev.createdByMemberId).toBe("me");
  });

  // かつては「endTime が無いので endAt は null」を仕様として固定していたが、
  // それだと複数日の宿泊が初日だけの1日予定に化けていた（実機で発覚）。
  // 終日は時刻を持たないので、日付だけで組み立てるのが正しい。
  it("allday は終了日まで伸びる（時刻を持たないので日付で組み立てる）", () => {
    const ev = draftToScheduleEvent(
      {
        ...base,
        prefill: {
          ...base.prefill,
          kind3: "allday",
          endDate: "2026-08-03",
          endTime: null,
          departTz: null,
          arriveTz: null,
        },
      },
      "me",
    );
    expect(ev.allDay).toBe(true);
    expect(ev.kind).toBe("normal");
    expect(ev.startAt).toBe("2026-08-01T00:00:00");
    expect(ev.endAt).toBe("2026-08-03T00:00:00");
    expect(ev.startTz).toBeNull();
  });
});

describe("draftEventId / draftIdFromEventId", () => {
  it("往復し、実イベント id は null", () => {
    expect(draftIdFromEventId(draftEventId("abc"))).toBe("abc");
    expect(draftIdFromEventId("evt-uuid")).toBeNull();
  });
});
