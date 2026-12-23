import { useMemo } from "react";
import { useColorScheme } from "react-native";

// web の globals.css のテーマトークン（oklch）を sRGB に焼き込んだ同値。
// テキスト/アイコンの中間色は半透明にしない（SVG のパスが重なる箇所で透明度が
// 二重にかかり黒ずむため。web も濃度を不透明値に焼き込んでいる）。
// ボーダー・hover 面だけは web と同じ「前景色の α 重ね」（fgAlpha）。
// セマンティック色（red/amber）の dark は ui-guidelines の「同色相の α 重ね」写像。
export const lightTheme = {
  dark: false,
  background: "#ffffff", // --background
  foreground: "#212121", // --foreground oklch(0.248) = 白地87%黒
  // 非活性/非選択の区別が弱いという実機フィードバックを受けて Material Design の
  // 60%黒(0.510)より明るく調整。docs/ui-guidelines.md「テキスト色の階層」参照。
  mutedForeground: "#808080", // --muted-foreground oklch(0.60)
  subtleForeground: "#9e9e9e", // --subtle-foreground oklch(0.699) = 38%
  primary: "#171717", // --primary oklch(0.205)
  primaryForeground: "#fafafa", // --primary-foreground oklch(0.985)
  // primary の面の上に重ねる α（web の bg-primary-foreground/N と同値）。
  primaryFgAlpha: (a: number) => `rgba(250,250,250,${a})`,
  secondary: "#f5f5f5", // --secondary/--muted/--accent oklch(0.97)
  // 前景色の α 重ね（ボーダー階段・hover/選択面）。
  fgAlpha: (a: number) => `rgba(0,0,0,${a})`,
  // destructive（削除ボタン: red-600 と枠 /20）
  destructiveText: "#dc2626",
  destructiveBorder: "rgba(220,38,38,0.2)",
  // エラー面（bg-red-50 / text-red-700〜900 相当）
  errorBg: "#fef2f2",
  errorText: "#b91c1c",
  // 警告 amber（面=50・枠=200・面上の文字=900・地の文字=700・塗りチップ=100）
  warnBg: "#fffbeb",
  warnBorder: "#fde68a",
  warnText: "#78350f",
  warnAccent: "#b45309",
  warnChipBg: "#fef3c7",
  // 追加候補/削除候補のプレビューペア（place-icon-picker。web: 追加=blue・削除=red）
  addChipBg: "#dbeafe", // blue-100
  addChipText: "#1e3a8a", // blue-900
  addAccent: "#2563eb", // blue-600（「＋」追加ボタン）
  removeChipBg: "#fee2e2", // red-100
  removeChipText: "#7f1d1d", // red-900
  // リンク・インラインのアクションテキスト（web: text-blue-600 / dark:blue-400）。
  // 値は addAccent と同じだが意味が別なので別トークンにする（ui-guidelines の
  // 「意味→見た目」の向きで持つ原則）。
  linkText: "#2563eb", // blue-600
  // カレンダーの「今」（現在時刻の線・丸と、今日の列の地）。値は
  // destructiveText と同じだが意味が別なので別トークンにする。
  now: "#dc2626", // red-600
  nowUnder: "rgba(220,38,38,0.1)", // 予定の下をくぐる所の線
  todayBg: "rgba(220,38,38,0.05)",
};

export type Theme = typeof lightTheme;

export const darkTheme: Theme = {
  dark: true,
  background: "#0a0a0a", // .dark --background oklch(0.145)
  foreground: "#fafafa",
  // 白地の反転（oklch 0.708）だと非活性/非選択が前景(0.985)に近く見えすぎるため
  // 前景との差を広げた値。詳細は docs/ui-guidelines.md「テキスト色の階層」。
  mutedForeground: "#717171", // oklch(0.55)
  subtleForeground: "#424242", // oklch(0.38)
  primary: "#e5e5e5", // .dark --primary oklch(0.922)
  primaryForeground: "#171717",
  primaryFgAlpha: (a: number) => `rgba(23,23,23,${a})`,
  secondary: "#262626", // oklch(0.269)
  fgAlpha: (a: number) => `rgba(255,255,255,${a})`,
  destructiveText: "#f87171", // red-400
  destructiveBorder: "rgba(248,113,113,0.2)",
  errorBg: "rgba(248,113,113,0.1)", // red-400/10
  errorText: "#fca5a5", // red-300
  warnBg: "rgba(251,191,36,0.1)", // amber-400/10
  warnBorder: "rgba(251,191,36,0.2)",
  warnText: "#fcd34d", // amber-300
  warnAccent: "#fbbf24", // amber-400
  warnChipBg: "rgba(251,191,36,0.2)",
  // 追加候補/削除候補のプレビューペア（ui-guidelines の同色相 α 重ね写像）
  addChipBg: "rgba(96,165,250,0.2)", // blue-400/20
  addChipText: "#bfdbfe", // blue-200
  addAccent: "#60a5fa", // blue-400
  removeChipBg: "rgba(248,113,113,0.2)", // red-400/20
  removeChipText: "#fecaca", // red-200
  linkText: "#60a5fa", // blue-400
  now: "#f87171", // red-400
  nowUnder: "rgba(248,113,113,0.1)",
  todayBg: "rgba(248,113,113,0.1)",
};

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? darkTheme : lightTheme;
}

// StyleSheet をテーマ関数化する時の定型。ファイル末尾に
// `const makeStyles = (t: Theme) => StyleSheet.create({...})` を置き、
// コンポーネント側で `const styles = useThemedStyles(makeStyles)`。
export function useThemedStyles<T>(make: (t: Theme) => T): T {
  const t = useTheme();
  return useMemo(() => make(t), [make, t]);
}
