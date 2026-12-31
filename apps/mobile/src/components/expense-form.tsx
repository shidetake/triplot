import DateTimePicker from "@react-native-community/datetimepicker";
import { useMemo, useRef, useState } from "react";
import {
  Alert,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

// フォーム本体はホスト側のスクロール器がスクロールを持つので、ルートは View
// （二重スクロール回避）。通貨・カテゴリのシートの中だけ自前でスクロールする。
import { useLocale, useTranslations } from "use-intl";

import type { PlaceInput } from "@triplot/shared/data/place";
import {
  createExpense,
  deleteExpenseReturning,
  restoreExpense,
  updateExpense,
  type ExpenseFields,
} from "@triplot/shared/data/expenses";
import {
  CUSTOM_CATEGORY_ICON,
  createExpenseCategory,
} from "@triplot/shared/data/categories";
import { pickCategoryColor } from "@triplot/shared/categoryColor";
import {
  deriveSplitSelection,
  deriveSplitSubmission,
} from "@triplot/shared/expenseSplit";
import { parseExpensePrice } from "@triplot/shared/expensePrice";
import { formatRate } from "@triplot/shared/formatRate";
import { initialRate } from "@triplot/shared/import/draftRate";
import { tzDisplayLabel } from "@triplot/shared/timezones";
import type { ExpenseDraftItem } from "@triplot/shared/import/drafts";
import {
  dedupeTzCandidates,
  resolveExpenseTz,
  timelineFor,
  type TripTzTimeline,
  type TzCandidate,
} from "@triplot/shared/schedule";
import type { Category, ExpenseRow } from "@triplot/shared/tripDerive";
import type { Currency, Visibility } from "@triplot/shared/types/database";

import { useAutoResolvePlace } from "@/lib/useAutoResolvePlace";
import { CurrencyPickerModal } from "./currency-picker";
import { chipDateText, InlineNativePicker, PickerChip } from "./datetime-field";
import { ColorDisc } from "./color-badge";
import { PageSheet } from "./page-sheet";
import { ExpenseCategoryIcon } from "./expense-category-icon";
import {
  CheckIcon,
  ChevronIcon,
  PlusIcon,
  SaveIcon,
  TrashIcon,
  XIcon,
} from "./icons";
import { PlacePicker } from "./place-picker";
import { SheetScroll } from "./sheet-scroll";
import { SheetTitle } from "./sheet-title";
import { SubmitButton } from "./submit-button";
import { ToggleChip } from "./toggle-chip";
import { CompactSegment, VisibilitySegment } from "./visibility-segment";
import { useClearDraft, useDraft } from "@/components/form-host";
import { supabase } from "@/lib/supabase";
import { useUndoable } from "@/lib/undoable";
import { useInvalidateTrip } from "@/lib/useTripDetail";
import { type Theme, useTheme, useThemedStyles } from "@/lib/theme";

type Member = {
  id: string;
  display_name: string;
  color: number | null;
};

// 費用フォーム（RN 版）。web の components/expense-form.tsx と同じ入力項目・
// 同じ導出ロジック（splittable/split_member_ids・TZ再解決・レート既定）。
// 検証後は shared の createExpense/updateExpense を直接呼ぶ（server action 不要、
// RLS + RPC 内検証が守る）。
export function ExpenseForm({
  tripId,
  members,
  myMemberId,
  defaultCurrency,
  initialCurrency,
  categories,
  initialCategoryId,
  averageRates,
  initialPaidAt,
  places,
  biasCenter,
  tzTimeline,
  editExpense,
  draft,
  onDone,
  onSuccess,
}: {
  tripId: string;
  members: Member[];
  myMemberId: string;
  defaultCurrency: Currency;
  initialCurrency: Currency;
  categories: Category[];
  initialCategoryId: string;
  averageRates: Partial<Record<Currency, number>>;
  initialPaidAt: string;
  places: { id: string; name: string }[];
  // 場所欄の Google サジェストの地理バイアス（旅行の既存ピンの重心）。
  biasCenter?: { lat: number; lng: number };
  tzTimeline: TripTzTimeline;
  editExpense?: ExpenseRow;
  // メール取り込みの未確定下書きの確定フロー。create モードの事前入力として
  // 使う（editExpense と排他）。確定処理自体は onSuccess 側（呼び出し元）。
  draft?: ExpenseDraftItem;
  onDone: () => void;
  // 追加/更新が成功したときだけ呼ぶ（キャンセルでは呼ばれない）。追加成功時は
  // 作成した費用の id が渡る（取り込み下書きの確定リンクに使う）。
  onSuccess?: (expenseId?: string) => void;
}) {
  const t = useTranslations("expense");
  const locale = useLocale();
  const tCommon = useTranslations("common");
  const tCat = useTranslations("categories");
  const tValidation = useTranslations("validation");
  // 追加したときに付く色（既存のどの色相からも一番離れたもの）。
  const nextCategoryColor = pickCategoryColor(categories.map((c) => c.color));
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const isEdit = !!editExpense;
  const clearDraft = useClearDraft();

  const [price, setPrice] = useDraft(
    "price",
    isEdit
      ? String(editExpense.local_price)
      : draft
        ? String(draft.initialPrice)
        : "",
  );
  const [localCurrency, setLocalCurrency] = useDraft<Currency>(
    "localCurrency",
    isEdit
      ? editExpense.local_currency
      : (draft?.initialCurrency ?? initialCurrency),
  );
  // 実績の平均 → 取り込み時の市場レート、の順（draftRate.ts。web と共通）。
  // 値の下に出す注記も同じ判定から作る（分岐をここで書き直さない）。
  const rateOf = (c: Currency) =>
    initialRate({ currency: c, defaultCurrency, averageRates, draft });
  const rateFor = (c: Currency): string => {
    const r = rateOf(c);
    return r === null ? "" : r.source === "same" ? "1" : formatRate(r.rate);
  };
  // 値の出どころを一言添える（何も無ければ「1 USD = ? JPY」のガイド）。
  const rateHint = (r: ReturnType<typeof rateOf>): string =>
    r === null || r.source === "same"
      ? t("unknownRate", { from: localCurrency, to: defaultCurrency })
      : t(r.source === "average" ? "averageRate" : "marketRate", {
          from: localCurrency,
          rate: formatRate(r.rate),
          to: defaultCurrency,
        });
  const [rateInput, setRateInput] = useDraft("rateInput", () =>
    isEdit ? String(editExpense.rate_to_default) : rateFor(localCurrency),
  );
  const [categoryId, setCategoryId] = useDraft(
    "categoryId",
    isEdit
      ? editExpense.category_id
      : (draft?.initialCategoryId ?? initialCategoryId),
  );
  const [place, setPlace] = useDraft<PlaceInput>("place", () => {
    if (isEdit) return { kind: "saved", placeId: editExpense.place_id };
    // 下書き: 保存済みマッチ／事前解決済みの Google の場所（resolveNamedPlace
    // 参照）はそれを、無ければ抽出した店名を自由入力テキストとして事前入力
    // （開いた後に下の useAutoResolvePlace が Google の場所へ丸める）。
    if (draft?.initialPlace?.kind === "saved") {
      return { kind: "saved", placeId: draft.initialPlace.id };
    }
    if (draft?.initialPlace?.kind === "google") {
      const p = draft.initialPlace;
      return {
        kind: "google",
        placeId: p.placeId,
        name: p.name,
        address: p.address,
        lat: p.lat,
        lng: p.lng,
        region: p.region,
        locality: p.locality,
        icon: p.icon,
      };
    }
    if (draft?.autoResolvePlace)
      return { kind: "free", label: draft.autoResolvePlace.name };
    return { kind: "saved", placeId: null };
  });
  // 下書き由来の自由入力の場所は、開いた時に Google の場所へ丸める
  // （web の place-picker の autoResolve と同じ。詳細は useAutoResolvePlace）。
  const { resolving: resolvingPlace } = useAutoResolvePlace({
    autoResolve: draft?.autoResolvePlace ?? null,
    biasCenter,
    enabled: !isEdit && place.kind === "free",
    onResolved: setPlace,
  });
  const [note, setNote] = useDraft(
    "note",
    // 取り込みの下書きは「何を買ったか」をメモに持つ（web と同じ）。
    isEdit ? (editExpense.note ?? "") : (draft?.initialNote ?? ""),
  );
  const [visibility, setVisibility] = useDraft<Visibility>(
    "visibility",
    isEdit ? editExpense.visibility : "shared",
  );
  const [payer, setPayer] = useDraft(
    "payer",
    isEdit ? editExpense.payer_member_id : myMemberId,
  );
  const [payerOpen, setPayerOpen] = useState(false);
  // 年表は人ごと（timelineFor 参照）。費用の TZ は支払った人の年表で引く。
  // 自分だけの費用の支払者は自分（保存する値・DB と同じ。web と同じ）。
  const effectivePayer = visibility === "private" ? myMemberId : payer;
  const payerTimeline = useMemo(
    () => timelineFor(tzTimeline, [effectivePayer]),
    [tzTimeline, effectivePayer],
  );

  // 日付と時刻。時刻は「指定したい人だけ」展開するトグル（未展開は 00:00 送信
  // ＝一覧で時刻非表示。web と同じ）。
  const initPaidAtDate = isEdit
    ? editExpense.paid_at.slice(0, 10)
    : (draft?.initialPaidAt ?? initialPaidAt);
  const initPaidAtTime = isEdit
    ? editExpense.paid_at.slice(11, 16)
    : (draft?.initialTime ?? "00:00");
  const [paidAtDate, setPaidAtDate] = useDraft("paidAtDate", initPaidAtDate);
  const [paidAtTime, setPaidAtTime] = useDraft("paidAtTime", initPaidAtTime);
  const [showTime, setShowTime] = useDraft(
    "showTime",
    initPaidAtTime !== "00:00",
  );
  // inline ピッカーの開閉（同時に開くのは1つだけ）。「＋時刻を指定」は
  // タップと同時にホイールを開く（チップだけ出す方式だともう1タップ要る、
  // という実機フィードバック対応）。
  const [openPicker, setOpenPicker] = useState<"date" | "time" | null>(null);

  // 費用の発生TZ（乗継日の曖昧解決）。web と同じ契約。
  const initResolution = resolveExpenseTz(initPaidAtDate, payerTimeline);
  // 下書きから開いたときは、下書きが決めた側を初期選択にする（経度→時刻の
  // 2段で決めている。deriveExpenseDraftItems 参照）。これが無いと移動日は
  // 常に先頭候補＝出発側になり、到着後の支払いが出発地のTZで開く。
  const editDisambig =
    initResolution.kind !== "ambiguous"
      ? null
      : isEdit
        ? editExpense.tzDisambigTransitId && editExpense.tzDisambigSide
          ? {
              transitId: editExpense.tzDisambigTransitId,
              side: editExpense.tzDisambigSide,
            }
          : initResolution.options[0]
        : (draft?.tzDisambig ?? initResolution.options[0]);
  const [tzDisambigTransitId, setTzDisambigTransitId] = useState<string | null>(
    editDisambig?.transitId ?? null,
  );
  const [tzDisambigSide, setTzDisambigSide] = useState<
    "depart" | "arrive" | null
  >(editDisambig?.side ?? null);
  const selectTz = (c: TzCandidate) => {
    setTzDisambigTransitId(c.transitId);
    setTzDisambigSide(c.side);
  };
  const tzRes = useMemo(
    () => resolveExpenseTz(paidAtDate, payerTimeline),
    [paidAtDate, payerTimeline],
  );
  const multiTz = payerTimeline.transits.length > 0;
  const currentTz =
    tzRes.kind === "single"
      ? tzRes.tz
      : (tzRes.options.find(
          (o) =>
            o.transitId === tzDisambigTransitId && o.side === tzDisambigSide,
        )?.tz ?? tzRes.options[0].tz);

  const onDateChange = (newDate: string) => {
    setPaidAtDate(newDate);
    const r = resolveExpenseTz(newDate, payerTimeline);
    if (r.kind === "single") {
      setTzDisambigTransitId(null);
      setTzDisambigSide(null);
    } else {
      selectTz(r.options[0]);
    }
  };
  // 払った人が変わると年表も変わる（別行動していれば移動日の候補が違う）。
  // 選んでいた側がまだ候補にあれば保ち、無ければ日付を変えた時と同じ既定に戻す。
  const choosePayer = (id: string) => {
    setPayer(id);
    const r = resolveExpenseTz(paidAtDate, timelineFor(tzTimeline, [id]));
    if (r.kind === "single") {
      setTzDisambigTransitId(null);
      setTzDisambigSide(null);
      return;
    }
    const kept = r.options.find(
      (o) => o.transitId === tzDisambigTransitId && o.side === tzDisambigSide,
    );
    selectTz(kept ?? r.options[0]);
  };

  // 保存された値からフォームの選択状態に戻す（保存の逆写像。web と同じ1つの
  // 判定＝expenseSplit.ts）。
  const initSelection = isEdit
    ? deriveSplitSelection({
        splittable: editExpense.splittable,
        splitEveryone: editExpense.split_everyone,
        splitMemberIds: editExpense.split_member_ids,
        payerMemberId: editExpense.payer_member_id,
        activeMemberIds: members.map((m) => m.id),
      })
    : { mode: "all" as const, selectedMemberIds: members.map((m) => m.id) };
  const [selectedSplits, setSelectedSplits] = useDraft<Set<string>>(
    "selectedSplits",
    () => new Set(initSelection.selectedMemberIds),
  );
  const splitsMatchAll =
    selectedSplits.size === members.length &&
    members.every((m) => selectedSplits.has(m.id));
  // 編集時のモードも保存された値から戻す（選択内容がたまたま全員と一致するかで
  // 推測しない）。
  const [splitMode, setSplitMode] = useDraft<"all" | "custom">(
    "splitMode",
    initSelection.mode,
  );
  const toggleSplit = (id: string) => {
    setSelectedSplits((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size > 1) next.delete(id); // 最後の1人は外せない
      } else {
        next.add(id);
      }
      return next;
    });
  };
  // 保存する3つの値は shared が決める（web と同じ1つの判定。expenseSplit.ts）。
  const {
    splittable,
    splitEveryone,
    splitMemberIds: splitIds,
  } = deriveSplitSubmission({
    visibility,
    payerMemberId: payer,
    selectedMemberIds: Array.from(selectedSplits),
    everyone: splitMode === "all",
    activeMemberIds: members.map((m) => m.id),
  });
  const onlyPayer = !splittable && visibility === "shared";
  const splitLabel =
    onlyPayer && payer === myMemberId
      ? t("splitSelfOnly")
    : splitsMatchAll
      ? t("splitAll")
      : t("splitSome");

  // 通貨選択（CurrencyPickerModal が主要通貨→全通貨の並びを持つ）。
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);

  // カテゴリ選択シートの中でカテゴリを足せる（新しいカテゴリが欲しくなるのは
  // 「選ぼうとしたが当てはまるものが無い」瞬間だけなので、必要になった場所に
  // 手段を置く）。改名・削除は選ぶことの一部ではないので、ここには置かず
  // 費用カテゴリ管理のまま → docs/ui-guidelines.md「一覧の行から消せるように
  // するときの作法」。
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  // 完了キー（onSubmitEditing）とフォーカス外れ（onBlur）が続けて発火するので、
  // 1 回の追加につき保存を 1 回に抑える（管理シートと同じ理由）。
  const savingCategoryRef = useRef(false);
  const invalidateTrip = useInvalidateTrip(tripId);
  // 元に戻した後も再取得が要る（消した時は onDone で閉じて親が取り直すが、
  // 戻すのはフォームが閉じた後に起きる）。
  const runUndoable = useUndoable(invalidateTrip);

  const saveNewCategory = () => {
    if (savingCategoryRef.current) return;
    const name = newCategoryName.trim();
    setAddingCategory(false);
    setNewCategoryName("");
    if (!name) return;
    savingCategoryRef.current = true;
    void createExpenseCategory(supabase, tripId, name).then(async (r) => {
      savingCategoryRef.current = false;
      if (!r.ok) {
        Alert.alert(tCat("saveFailed"));
        return;
      }
      // 一覧が届いてから選ぶ（先に選ぶと、届くまでトリガの表示が空になる）。
      await invalidateTrip();
      setCategoryId(r.data.id);
      setCategoryOpen(false);
    });
  };

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sort_order - b.sort_order),
    [categories],
  );
  const selectedCategory =
    sortedCategories.find((c) => c.id === categoryId) ?? null;

  // デフォルトカテゴリ（key あり）は i18n 名、カスタムは DB の名前
  // （web の category-select と同じ解決）。
  const catName = (c: Category) => (c.key ? t(`cat.${c.key}`) : c.name);

  const canDelete =
    !!editExpense &&
    (editExpense.visibility === "private"
      ? editExpense.created_by_member_id === myMemberId
      : true);

  // 公開範囲を変えられるのは作成者だけ（web の canChangeVisibility と同じ）。
  const canChangeVisibility =
    !editExpense || editExpense.created_by_member_id === myMemberId;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const priceNum = parseExpensePrice(price);
    const rateNum = localCurrency === defaultCurrency ? 1 : Number(rateInput);
    if (priceNum === null) {
      setError(tValidation("priceInvalid"));
      return;
    }
    if (!Number.isFinite(rateNum) || rateNum <= 0) {
      setError(`${t("exchangeRate")}?`);
      return;
    }
    setBusy(true);
    setError(null);
    const fields: ExpenseFields = {
      localPrice: priceNum,
      localCurrency,
      rateToDefault: rateNum,
      categoryId,
      payerMemberId: visibility === "private" ? myMemberId : payer,
      visibility,
      splittable,
      splitEveryone,
      note: note.trim(),
      paidAt: `${paidAtDate}T${showTime ? paidAtTime : "00:00"}`,
      tzDisambigTransitId,
      tzDisambigSide,
      splitMemberIds: splitIds,
      place,
    };
    if (isEdit) {
      const result = await updateExpense(supabase, editExpense.id, fields);
      setBusy(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onSuccess?.();
    } else {
      const result = await createExpense(supabase, tripId, fields);
      setBusy(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // 作成した費用の id を渡す（取り込み下書きの確定リンクに使う）。
      onSuccess?.(result.data);
    }
    clearDraft(); // 成功＝この下書きは用済み
    onDone();
  };

  // 確認は挟まず、済ませてから戻せるようにする（ui-guidelines「確認とアンドゥは
  // 同じ問題への2つの答え」）。控えには割り勘の対象と、この費用として確定した
  // 取り込みの下書きの紐づけも入っている。
  const onDelete = () => {
    if (!editExpense) return;
    const id = editExpense.id;
    runUndoable({
      apply: () => deleteExpenseReturning(supabase, id),
      restore: (snapshot) => restoreExpense(supabase, snapshot),
      done: t("deleted"),
      failed: (error) => t("deleteFailed", { error }),
    });
    clearDraft(); // 対象が消えたので下書きも破棄
    onDone();
  };

  return (
    <View style={styles.content}>
      {/* シート先頭のタイトル。formSheet はナビヘッダーを出さないので、これで
          グラバー/コーナーぶんの余白を確保する（無いと価格/通貨の行がコーナーの
          丸みに食い込んでタップが拾われないことがある）。 */}
      <SheetTitle>{isEdit ? t("editFormLabel") : t("addAria")}</SheetTitle>
      {/* 価格 + 通貨: ラベル無し＋placeholder＝フィールド名（iOS カレンダー方式）。
          必須は * でなく「埋まるまで送信無効」。通貨は選択値（JPY 等）自体が説明。 */}
      <View style={styles.row2}>
        <View style={styles.grow}>
          <TextInput
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
            placeholder={t("price")}
            accessibilityLabel={t("price")}
            placeholderTextColor={theme.subtleForeground}
            style={styles.input}
          />
        </View>
        <Pressable
          onPress={() => {
            Keyboard.dismiss();
            setCurrencyOpen(true);
          }}
          accessibilityLabel={t("currency")}
          style={[styles.input, styles.selectTrigger]}
        >
          <Text style={styles.selectText}>{localCurrency}</Text>
          <ChevronIcon size={14} color={theme.subtleForeground} rotate={90} />
        </Pressable>
      </View>

      {/* 為替レート（外貨のときだけ） */}
      {localCurrency !== defaultCurrency && (
        <View>
          <Text style={styles.label}>
            {t("exchangeRate")} <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            value={rateInput}
            onChangeText={setRateInput}
            keyboardType="decimal-pad"
            placeholder={
              rateOf(localCurrency)
                ? formatRate(rateOf(localCurrency)!.rate)
                : t("placeholderRate")
            }
            placeholderTextColor={theme.subtleForeground}
            style={styles.input}
          />
          <Text style={styles.hint}>{rateHint(rateOf(localCurrency))}</Text>
        </View>
      )}

      {/* カテゴリ: web のドロップダウン相当＝選択値トリガ→タップでリスト。
          ラベル行＋全幅トリガの2行（1行だとトリガの開始位置がラベル幅ぶん
          右にずれて他のフィールドと揃わない、という実機フィードバック対応）。
          既定は「未分類」＝分類したい人だけ選ぶ。 */}
      <View>
        <Text style={styles.label}>{t("category")}</Text>
        <Pressable
          onPress={() => {
            Keyboard.dismiss();
            setCategoryOpen(true);
          }}
          accessibilityLabel={t("category")}
          style={[styles.input, styles.selectTrigger]}
        >
          <View style={styles.categoryValue}>
            {selectedCategory && (
              <ColorDisc color={selectedCategory.color} size={20}>
                {(glyph) => (
                  <ExpenseCategoryIcon
                    icon={selectedCategory.icon}
                    size={20}
                    inset={0.18}
                    color={glyph}
                  />
                )}
              </ColorDisc>
            )}
            <Text style={styles.selectText}>
              {selectedCategory ? catName(selectedCategory) : ""}
            </Text>
          </View>
          <ChevronIcon size={14} color={theme.subtleForeground} rotate={90} />
        </Pressable>
      </View>

      {/* 場所 */}
      <PlacePicker
        places={places}
        biasCenter={biasCenter}
        value={place}
        onChange={setPlace}
        placeholder={t("place")}
      />

      {/* 日付＋時刻: 「ラベル左・チップ右」1行＋タップで直下に inline
          ネイティブピッカー（予定フォームと同方式）。日付は選択＝確定で
          自動で閉じる。時刻は任意＝「＋時刻を指定」でその場にホイールが
          展開（勝手に閉じない・チップ再タップで閉じる）、× でやめる。 */}
      <View style={styles.dtRow}>
        <Text style={[styles.label, styles.labelInline]}>{t("date")}</Text>
        <View style={styles.dtPickers}>
          <PickerChip
            text={chipDateText(paidAtDate)}
            active={openPicker === "date"}
            onPress={() => setOpenPicker((p) => (p === "date" ? null : "date"))}
          />
          {showTime ? (
            <>
              <PickerChip
                text={paidAtTime}
                active={openPicker === "time"}
                onPress={() =>
                  setOpenPicker((p) => (p === "time" ? null : "time"))
                }
              />
              <Pressable
                onPress={() => {
                  setPaidAtTime("00:00");
                  setShowTime(false);
                  setOpenPicker(null);
                }}
                hitSlop={8}
                accessibilityLabel={t("removeTime")}
              >
                <XIcon size={16} color={theme.mutedForeground} />
              </Pressable>
            </>
          ) : (
            <Pressable
              onPress={() => {
                setPaidAtTime("12:00");
                setShowTime(true);
                // 追加と同時にその場のホイールを開く（チップを出すだけだと
                // もう1タップ要る）。
                setOpenPicker("time");
              }}
              style={styles.addTime}
            >
              <Text style={styles.addTimeText}>{t("addTime")}</Text>
            </Pressable>
          )}
        </View>
      </View>
      {openPicker === "date" && (
        <InlineNativePicker
          value={new Date(`${paidAtDate}T12:00:00`)}
          mode="date"
          onChange={(d) => {
            onDateChange(formatLocalDate(d));
            setOpenPicker(null); // 日付タップ＝確定で閉じる
          }}
        />
      )}
      {openPicker === "time" && showTime && (
        // ホイールも inline カレンダーと同じく中央揃え（固有幅を持つため）。
        <View style={styles.timeSpinnerWrap}>
          <DateTimePicker
            value={new Date(`${paidAtDate}T${paidAtTime}:00`)}
            mode="time"
            display="spinner"
            onChange={(_, d) => {
              if (d) setPaidAtTime(formatLocalTime(d));
            }}
          />
        </View>
      )}

      {/* 乗継日の TZ 選択（時刻指定時のみ・web と同じ契約）。セグメント＋
          同一 TZ の候補は畳む（予定フォームと同じ）。 */}
      {showTime &&
        multiTz &&
        (tzRes.kind === "ambiguous" ? (
          <View>
            <Text style={styles.hint}>{t("transitDay")}</Text>
            <View style={styles.tzOptions}>
              <CompactSegment
                options={dedupeTzCandidates(tzRes.options).map((opt) => ({
                  key: opt.tz,
                  // 予定フォーム・web と同じ表示名（「日本」「ハワイ」）。
                  label: tzDisplayLabel(opt.tz, locale),
                }))}
                value={
                  tzRes.options.find(
                    (o) =>
                      o.transitId === tzDisambigTransitId &&
                      o.side === tzDisambigSide,
                  )?.tz ?? ""
                }
                onChange={(tz) => {
                  const opt = tzRes.options.find((o) => o.tz === tz);
                  if (opt) selectTz(opt);
                }}
              />
            </View>
          </View>
        ) : (
          <Text style={styles.hint}>{t("localTz", { tz: currentTz })}</Text>
        ))}

      {/* メモ */}
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder={t("memo")}
        accessibilityLabel={t("memo")}
        placeholderTextColor={theme.subtleForeground}
        style={styles.input}
      />

      {/* 公開範囲: iOS 標準の排他選択＝セグメント。 */}
      <View style={styles.inlineRow}>
        <Text style={[styles.label, styles.labelInline]}>
          {t("visibility")}
        </Text>
        <VisibilitySegment
          value={visibility}
          onChange={setVisibility}
          readOnly={!canChangeVisibility}
        />
      </View>

      {/* 支払った人（shared かつ複数メンバーのときだけ・既定は自分で折りたたみ） */}
      {visibility === "shared" && members.length > 1 && (
        <View>
          <Pressable
            onPress={() => setPayerOpen((v) => !v)}
            style={styles.disclosure}
            hitSlop={{ top: 10, bottom: 10 }}
          >
            <Text style={styles.disclosureLabel}>
              {t("payer", {
                name: members.find((m) => m.id === payer)?.display_name ?? "?",
              })}
            </Text>
            {/* 閉じているとき右向き、開いたら下向き（ui-guidelines）。 */}
            <ChevronIcon
              size={16}
              color={theme.mutedForeground}
              rotate={payerOpen ? 90 : 0}
            />
          </Pressable>
          {payerOpen && (
            <View style={styles.chipWrap}>
              {members.map((m) => (
                <ToggleChip
                  key={m.id}
                  on={m.id === payer}
                  hue={m.color}
                  label={m.display_name}
                  onPress={() => choosePayer(m.id)}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {/* 割り勘対象 */}
      {visibility === "shared" && members.length > 1 && (
        <View>
          <Pressable
            onPress={() => {
              if (splitMode === "all") {
                setSplitMode("custom");
              } else {
                setSplitMode("all");
                setSelectedSplits(new Set(members.map((m) => m.id)));
              }
            }}
            style={styles.disclosure}
            hitSlop={{ top: 10, bottom: 10 }}
          >
            <Text style={styles.disclosureLabel}>
              {t("splitTargets", {
                label: splitMode === "all" ? t("splitAll") : splitLabel,
              })}
            </Text>
            {/* 閉じているとき右向き、開いたら下向き（ui-guidelines）。 */}
            <ChevronIcon
              size={16}
              color={theme.mutedForeground}
              rotate={splitMode === "custom" ? 90 : 0}
            />
          </Pressable>
          {splitMode === "custom" && (
            <View style={styles.chipWrap}>
              {members.map((m) => (
                <ToggleChip
                  key={m.id}
                  on={selectedSplits.has(m.id)}
                  hue={m.color}
                  label={m.display_name}
                  onPress={() => toggleSplit(m.id)}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {/* フッター: [削除(編集時)] + [送信 flex-1]（web のフォームフッターと同型） */}
      <View style={styles.footer}>
        {canDelete && (
          <Pressable
            onPress={onDelete}
            style={styles.deleteButton}
            accessibilityLabel={tCommon("delete")}
          >
            <TrashIcon size={18} color={theme.destructiveText} />
          </Pressable>
        )}
        <SubmitButton
          onPress={() => void submit()}
          // 場所の自動解決中も送信させない。解決前に保存すると
          // 自由入力の場所で確定してしまう（useAutoResolvePlace）。
          busy={busy || resolvingPlace}
          // 必須（価格、通貨が違う時は為替レートも）は * でなく
          // 「埋まるまで送信無効」で表現（iOS 方式）。
          disabled={
            price.trim() === "" ||
            (localCurrency !== defaultCurrency && rateInput.trim() === "")
          }
          style={styles.submitButton}
          accessibilityLabel={isEdit ? tCommon("save") : t("addAria")}
        >
          {/* 編集は「保存」、新規は「追加」。読み上げ名（accessibilityLabel）は
              元から切り替えていたのに、アイコンだけ＋のままだった。 */}
          {isEdit ? (
            <SaveIcon size={20} color={theme.primaryForeground} />
          ) : (
            <PlusIcon size={20} color={theme.primaryForeground} />
          )}
        </SubmitButton>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      <CurrencyPickerModal
        visible={currencyOpen}
        value={localCurrency}
        onSelect={(c) => {
          setLocalCurrency(c);
          setRateInput(rateFor(c));
        }}
        onClose={() => setCurrencyOpen(false)}
        title={t("currency")}
      />

      {/* カテゴリ選択（通貨・コピー元と同じ器＝PageSheet。取っ手と中央寄せの
          見出しを他のシートに揃えるため、器は1つに集約している）。 */}
      <PageSheet
        visible={categoryOpen}
        onClose={() => setCategoryOpen(false)}
        title={t("category")}
      >
        <SheetScroll contentContainerStyle={styles.pickerList}>
          {sortedCategories.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => {
                setCategoryId(c.id);
                setCategoryOpen(false);
              }}
              style={styles.pickerRow}
            >
              <ColorDisc color={c.color} size={20}>
                {(glyph) => (
                  <ExpenseCategoryIcon
                    icon={c.icon}
                    size={20}
                    inset={0.18}
                    color={glyph}
                  />
                )}
              </ColorDisc>
              <Text
                style={[
                  styles.pickerText,
                  c.id === categoryId && styles.pickerTextOn,
                ]}
              >
                {catName(c)}
              </Text>
              {c.id === categoryId && (
                <CheckIcon size={16} color={theme.foreground} />
              )}
            </Pressable>
          ))}
          {addingCategory ? (
            <View style={styles.pickerAddRow}>
              {/* 追加したときに実際に付く色を先に見せる。 */}
              <ColorDisc color={nextCategoryColor} size={20}>
                {(glyph) => (
                  <ExpenseCategoryIcon
                    icon={CUSTOM_CATEGORY_ICON}
                    size={20}
                    inset={0.18}
                    color={glyph}
                  />
                )}
              </ColorDisc>
              <TextInput
                autoFocus
                value={newCategoryName}
                onChangeText={setNewCategoryName}
                placeholder={tCat("nameLabel")}
                placeholderTextColor={theme.subtleForeground}
                style={[styles.input, styles.pickerAddInput]}
                onBlur={saveNewCategory}
                onSubmitEditing={saveNewCategory}
                returnKeyType="done"
              />
              <Pressable
                onPress={() => {
                  setAddingCategory(false);
                  setNewCategoryName("");
                }}
                hitSlop={8}
                accessibilityLabel={tCommon("cancel")}
              >
                <XIcon size={16} color={theme.mutedForeground} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => setAddingCategory(true)}
              style={styles.pickerAddButton}
            >
              <PlusIcon size={16} color={theme.mutedForeground} />
              <Text style={styles.pickerAddLabel}>{tCat("add")}</Text>
            </Pressable>
          )}
        </SheetScroll>
      </PageSheet>
    </View>
  );
}

// DateTimePicker の Date → ローカル日付/時刻文字列（UTC ずれ防止のため手組み）。
function formatLocalDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function formatLocalTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    // 上端は SheetTitle 側の paddingTop（グラバー/コーナー分の余白）に任せる。
    content: { paddingHorizontal: 16, gap: 14, paddingBottom: 48 },
    row2: { flexDirection: "row", gap: 8 },
    grow: { flex: 1 },
    label: {
      fontSize: 14,
      fontWeight: "500",
      marginBottom: 4,
      color: t.foreground,
    },
    required: { color: t.destructiveText },
    input: {
      height: 36,
      borderWidth: 1,
      borderColor: t.fgAlpha(0.2),
      borderRadius: 6,
      paddingHorizontal: 10,
      fontSize: 14,
      minWidth: 72,
      color: t.foreground,
    },
    selectTrigger: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
    },
    selectText: { fontSize: 14, color: t.foreground },
    categoryValue: { flexDirection: "row", alignItems: "center", gap: 6 },
    hint: { marginTop: 4, fontSize: 12, color: t.mutedForeground },
    // 日付＋時刻の「ラベル左・チップ右」行（予定フォームの開始/終了と同形）。
    dtRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    dtPickers: { flexDirection: "row", alignItems: "center", gap: 8 },
    // label の marginBottom は上置き用なので、横並び行では打ち消す。
    labelInline: { marginBottom: 0 },
    addTime: {
      height: 36,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: t.fgAlpha(0.2),
      borderRadius: 6,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 10,
    },
    addTimeText: { fontSize: 12, color: t.mutedForeground },
    // TZ曖昧解決のラジオは横並び（web と同じ。縦積みは場所を食う）。
    tzOptions: {
      marginTop: 6,
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 12,
    },
    inlineRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    disclosure: { flexDirection: "row", alignItems: "center", gap: 4 },
    // **フォームのフィールドラベルは高濃度**（ui-guidelines「テキスト色の階層」）。
    // 周りのラベルと同じにする——同じ役目なのに色が違うと、こちらだけ別物に見える。
    disclosureLabel: {
      fontSize: 14,
      fontWeight: "500",
      color: t.foreground,
    },
    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
    footer: { flexDirection: "row", gap: 8, marginTop: 8 },
    deleteButton: {
      width: 44,
      height: 44,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: t.destructiveBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    // 見た目（高さ・角丸・primary 塗り）は SubmitButton が持つ。ここは配置だけ。
    submitButton: { flex: 1 },
    disabled: { opacity: 0.5 },
    error: {
      fontSize: 14,
      color: t.errorText,
      backgroundColor: t.errorBg,
      borderRadius: 6,
      padding: 10,
    },
    // 通貨/カテゴリ選択モーダル共通（ヘッダー＝タイトル＋×、行＝値＋補足＋✓）。
    pickerList: { padding: 16, paddingTop: 4 },
    timeSpinnerWrap: { alignItems: "center" },
    pickerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.fgAlpha(0.08),
    },
    pickerText: { fontSize: 14, color: t.foreground, flex: 1 },
    pickerTextOn: { fontWeight: "700" },
    // 追加行（費用カテゴリ管理と同形）。破線＝「まだ実体が無い」。
    pickerAddRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
    },
    pickerAddInput: { flex: 1 },
    pickerAddButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 8,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: t.fgAlpha(0.2),
      borderRadius: 6,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    pickerAddLabel: { fontSize: 14, color: t.mutedForeground },
  });
