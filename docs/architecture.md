# アーキテクチャ概要

triplot のアーキテクチャ俯瞰（クライアント構成 ＋ 外部サービス）。詳細な機能設計は
[`import-flow.md`](./design/import-flow.md)・[`timezone.md`](./design/timezone.md) などの
個別ドキュメントを参照。

## クライアント構成（web ＋ ネイティブ）

triplot は **1 バックエンド（Supabase）＋ 複数クライアント**。方針は「**同じ描画ターゲット内では統一し、
ターゲットをまたぐ境界では分ける**」（**Discord と同じ思想**）。web を捨てて 1 UI に畳むことはしない。

- **web（広い画面＝PC/iPad ・ 狭い画面＝モバイル）** … Next.js 16（React DOM ＋ Tailwind）。Responsive で
  出し分ける（モバイル＝ボトムシート、広い画面＝ポップオーバー等）。この 2 つは **同一コードベース**。
- **ネイティブ（iOS ＋ Android）** … **Expo（React Native）** で UI を別実装。iOS/Android はここで **統一**
  （1 モバイルコードベース）。地図は react-native-maps（native）。シートは OS 標準（UIKit）のものを使い、
  web の `vaul` のような JS 実装のシートは持ち込まない（[ui-guidelines.md](./ui-guidelines.md) の
  「RN のシート（ボトムシート）は必ず OS ネイティブのものを使う」）。
- **共有するもの** … 型・純ロジック（`settlement` 等）・データアクセス層・Zod スキーマを `packages/shared`
  に置き web/native 双方から import（モノレポ）。**backend（Supabase の RLS/RPC）は全クライアント共通**。
- **共有しないもの** … UI。React DOM（web）と RN の native 部品（mobile）は描画層が別物なので **統一しない**
  （`react-native-web` で web まで畳むのは、良くできた既存 web を作り直す割に劣化するため不採用）。

```mermaid
flowchart TD
  subgraph clients[クライアント（UI は分ける）]
    web["web（Next.js / React DOM）<br/>広い画面 ＋ モバイル＝Responsive"]
    native["native（Expo / React Native）<br/>iOS ＋ Android＝統一"]
  end
  shared["packages/shared<br/>型・純ロジック・データ層・スキーマ"]
  be[("Supabase<br/>Postgres + RLS/RPC + Auth")]
  web --> shared
  native --> shared
  web --> be
  native --> be
```

> 「完全 1 コードベース」の意味は **(a) iOS＋Android の統一（RN）** と **(b) ロジック共有**であって、
> **web まで含めた 1 UI ではない**。Discord も web/desktop＝React DOM（Electron）、mobile＝RN で、有名な
> 「90% 共有」は iOS↔Android 間の話。triplot も同様に web は残す。

web と iOS は公開済み。Android は未着手。

## サービス構成

```mermaid
flowchart LR
  user([ユーザー<br/>ブラウザ])
  store([レシート送信元<br/>Uber / 銀行 / 店])

  dynadot[Dynadot<br/>レジストラ]

  subgraph cf[Cloudflare]
    dns[DNS<br/>ネームサーバ]
    email[Email Routing<br/>取り込みアドレスの規則]
    worker[Email Worker]
    heartbeat[Cron Worker<br/>毎分の心拍]
  end

  subgraph vercel[Vercel ・ hnd1 東京]
    app[Next.js 16 アプリ<br/>App Router]
    cron[Cron<br/>expire（日次）]
  end

  subgraph supa[Supabase ・ 東京 ap-northeast-1]
    pg[(Postgres<br/>+ RLS)]
    auth[Auth]
  end

  gw[Vercel AI Gateway<br/>gemini-2.5-flash]
  resend[Resend<br/>トランザクションメール]

  dynadot -. ネームサーバ委任 .-> dns
  user -->|HTTPS triplot.app| app
  app <-->|データ / RLS| pg
  app <-->|セッション| auth
  store -->|レシートを転送| email
  email --> worker
  worker -->|POST /api/inbound-email| app
  app -->|抽出 / マージ| gw
  app -->|フィードバック受付確認 / 管理者通知| resend
  cron -->|GET /api/cron/expire-inbound| app
  heartbeat -->|今やる仕事があるか| pg
  heartbeat -->|ある時だけ GET /api/cron/retry-extract| app
```

## 役割

| サービス | 役割 | 補足 |
|---|---|---|
| **Dynadot** | ドメインのレジストラ（`triplot.app` の登録・更新） | ネームサーバは Cloudflare に委任済み。DNS 自体は触らない |
| **Cloudflare** | DNS（ネームサーバ）＋ メール受信（Email Routing → Email Worker）＋ リトライ心拍（Cron Worker・毎分） | レシート転送メールを受けて Vercel に push。毎分 Supabase に仕事の有無を聞き、ある時だけ retry エンドポイントを叩く |
| **Vercel** | Next.js 16 アプリのホスティング＋ Cron | リージョン `hnd1`（東京）に固定。`main` に PR が入ると自動デプロイ |
| **Supabase** | Postgres（+ RLS）＋ Auth | 東京 `ap-northeast-1`。Vercel と同一都市圏に co-locate（RTT 削減） |
| **Vercel AI Gateway** | LLM アクセス（レシート抽出・マージ判定） | 既定モデル `google/gemini-2.5-flash` |
| **Resend** | トランザクションメール送信（フィードバック受付確認・管理者への新着通知） | `RESEND_API_KEY` 未設定なら送信をスキップ（ローカル/プレビューで機能自体は動く）。詳細は [`feedback.md`](./design/feedback.md) |
| **Google Cloud**（プロジェクト `935163799144`） | Google ログインの OAuth クライアント＋ Maps ＋ **People API** | web・iOS のクライアントは同じプロジェクト。**People API の有効化が要る**（下記） |

**People API を有効にしてあるのは、アバターのためだけ。** Google は写真を設定して
いないアカウントにも、頭文字入りの色付き丸を**画像として**返す。URL の形は本物の
写真と同じで区別がつかないため、有効化していないと「写真が無い人」を写真がある人
として扱ってしまい、旅行内でその人のメンバー色と表示名が出なくなる（アバターの
設計は [ui-guidelines.md](./ui-guidelines.md) の「定型部品」を参照）。

People API は写真ごとに `default` フラグを返し、これが生成画像かどうかを知る唯一の
正式な手段。必要なスコープ `userinfo.profile` はログイン時に既に付与されているので、
同意画面の変更も再同意も起きない。料金はかからない。

**判定に失敗した時は何もしない**（ログインを止めないため）。つまり有効化を忘れても
エラーは出ず、**アバターだけが静かにおかしくなる**。新しい Google Cloud プロジェクトに
移した時は、ここを忘れないこと。

## ドメインとルーティング

- 本番ドメイン: `https://triplot.app`（apex が canonical、`www` は apex へ 308 リダイレクト）。
- Vercel 向けレコードは Cloudflare 上で **DNS only（グレー雲）**。`*.vercel.app` もフォールバック/プレビュー用に残置。
- コードは origin 追従でドメイン非依存（URL のハードコード無し）。Supabase Auth の Site URL は `https://triplot.app`。

## デプロイとリージョン

- **デプロイ**: GitHub `main` に PR が入るとそれがトリガーの自動デプロイ（`main` へは PR からしか入れない）。`vercel` CLI の手動デプロイは使わない。
- **Vercel のプロジェクト設定**: Root Directory は `apps/web`（`vercel.json` もそこ）。「Include files outside the root directory」はオンにしておく（`@triplot/shared` を解決するため）。
- **環境変数のスコープ**: Production と Preview に別々に要る。Preview に無いとプレビューで Supabase のクライアントが作れず、`proxy.ts` ごと全ページが 500 になる（本番は動くので気付きにくい）。**プレビューの 500 を見たら、まず Preview スコープの環境変数を疑う。**
- **リージョン**: Vercel 関数 `hnd1` × Supabase `ap-northeast-1` を東京に揃え、サーバ側 Supabase クエリの太平洋越え RTT 積み上げを避ける。複数の独立クエリは `Promise.all` で並列化する方針。

## 定期実行（3系統）

| 駆動 | パス | 間隔 | 役割 |
|---|---|---|---|
| **Vercel Cron** | `/api/cron/expire-inbound` | 日次 | 90日経った未確定/失敗/合体の受信メール行を削除（保持最小化） |
| **Vercel Cron** | `/api/cron/user-stats-daily` | 日次（UTC 22:00＝日本の朝7時） | 登録ユーザー数・アクティブユーザー数をその日の値として記録（管理ページの推移グラフ） |
| **Supabase（pg_cron）** | Edge Function `rotate-apple-client-secret` | 週1（月曜 03:00 UTC） | web の「Apple でログイン」の client secret（最長6か月）を、前回から150日経っていたら作り直して認証設定に入れる。失敗したら管理者にメール。本番だけで動く（呼び先を Vault の `apple_secret_rotation_url` に置いた環境だけ） |
| **Cloudflare Cron Worker** | `/api/cron/retry-extract` | **毎分確かめ、仕事がある時だけ**（毎時0分は必ず） | 保留中の抽出を reconcile（まだ抽出していない pending・期限の来た error・枠の空いた over_quota） |

> **Apple の client secret だけ Supabase の中で回す理由**: 作り直しには Apple の鍵（.p8）と
> Supabase の管理用トークンが要る。どちらも強い鍵なので、web サーバー（Vercel）や GitHub に
> 置き場所を増やさず、Supabase の Function Secrets に閉じる。管理用トークンは範囲を絞ったもの
> （本番プロジェクトの Auth Config と Project Settings だけ）を使う。
>
> **なぜ Vercel と Cloudflare の2系統か**: Vercel Hobby の Cron は各1日1回（プラン全体）なので、分単位が要る
> リトライは Cloudflare の Cron Worker（毎分・無料・プラン非依存）に逃がす。心拍 Worker は
> 状態を持たない独立ユニット（メール Worker とは別物）。
>
> **なぜ先に Supabase へ聞くか**: Vercel Hobby の CPU の枠は月4時間で、超えると本番の web も
> 止まる。関数は中身が空振りでも起こすだけで CPU を使い、特にプレビュー（staging）は毎回ほぼ
> コールドスタートになるので、毎分叩くだけで枠の大半を使う。仕事の有無だけなら DB に1回聞けば
> 分かるので、Vercel を起こすのは仕事がある時に限る。叩く間隔を空ける形にしないのは、間が空くと
> 本番もコールドスタートになり、1回あたりの CPU が増えて減らないことがあるため。
> リトライの設計は [`import-flow.md`](./design/import-flow.md) のリトライ節を参照。

## 環境（本番／確認）— web・mobile 共通

triplot は web・mobile それぞれに「本番」と「確認用」の環境を持つ。**軸は共通**:
確認用は本番と**別の Supabase プロジェクト**（別データベース。本番データに触れない）を見る。
コードに環境分岐は無く、ビルド時に注入する環境変数だけで向き先が変わる。

```mermaid
flowchart LR
  subgraph prodenv["本番"]
    prodweb["web: main ブランチ<br/>→ triplot.app"]
    prodmobile["mobile: production ビルド<br/>→ TestFlight / App Store"]
  end
  subgraph stagingenv["確認用"]
    stagingweb["web: staging ブランチ<br/>→ Vercel Preview URL"]
    previewmobile["mobile: preview ビルド<br/>→ 実機へ直接インストール"]
  end
  prodweb --> prodsupa[("Supabase 本番<br/>cjkiglocsrtnohoxcnfh")]
  prodmobile --> prodsupa
  stagingweb --> stagingsupa[("Supabase staging<br/>xuytnpkvmiduffigimol")]
  previewmobile --> stagingsupa
```

| | 本番 | 確認用 |
|---|---|---|
| **web** | `main` ブランチ → `triplot.app`（push で自動公開） | `staging` ブランチ → Vercel Preview URL（Vercel にログイン済みのメンバーだけ閲覧可） |
| **mobile** | `production` ビルドプロファイル → App Store Connect に submit → TestFlight（Apple の処理待ち 5〜10分） | `preview` ビルドプロファイル → ad-hoc 配布で実機へ直接インストール（Apple の審査を一切通らず数十秒） |
| **DB** | `cjkiglocsrtnohoxcnfh`（東京） | `xuytnpkvmiduffigimol`（東京・本番と別プロジェクト） |
| **mobile bundle id** | `app.triplot.mobile` | `app.triplot.mobile.staging`（本番アプリと同じ端末に共存できる） |

**開発の流れ（web・mobile共通の考え方）**: 変更 → 確認用で見る → 問題なければ本番へ、の順を必ず踏む。
本番へ直接デプロイして確かめる運用はしない（本番=公開そのものなので、確認用と分ける意味が消える）。

- **mobile はさらに手前にシミュレータでの確認がある**（本番/確認用どちらのビルドも作らずローカルで動作確認。
  一番速いが実機固有の挙動は見れない）。3段階の使い分けと具体的なビルドコマンドは [`development.md`](./development.md) を参照。
- **web の staging・mobile の preview は、実装は違えど役割は同じ**（本番データに触れずに実機/ブラウザで
  確認する場所）。preview ビルドは TestFlight を経由しないぶん web の staging によく似ている
  （どちらも「公開前に一度見る場所」であって、TestFlight のような Apple 側の審査プロセスは無い）。
- migration を入れたときは、確認用の DB（staging）にも同じ migration を当てる。当て忘れると確認用だけ
  古いスキーマのまま動き、原因不明の不具合に見える。
- メール取り込みも確認用で確かめられる。確認用のアドレスは `receipts-staging+<token>@triplot.app` で、
  同じ Email Worker がローカルパートで確認用の受け口に振り分ける（詳細は [`import-flow.md`](design/import-flow.md)）。

## 人手の定期メンテナンス

上記はシステムが自動で回す定期実行。以下は外部プラットフォームの制約で**人手の対応が定期的に要るもの**（残件の Issue には置かない — 完了して閉じる残件ではなく恒久的に繰り返す運用作業のため）:

| 対象 | 周期 | 対応 |
|---|---|---|
| Apple Sign in の自動更新に使う管理用トークン | 1年（Supabase の上限） | 期限の30日前から毎週、管理者にメールが届く。届いたら Supabase の Account → Access Tokens で作り直す（Name `triplot-apple-secret-rotation`／Expires in 1年後／Resource access は Project で本番の triplot だけ／Permissions は Project Settings と Auth Config の Read-write だけ）。作ったら Function Secrets の `MANAGEMENT_API_TOKEN` と `MANAGEMENT_API_TOKEN_EXPIRES_AT`（YYYY-MM-DD）を入れ替え、古いトークンを消す。切れても即座には壊れない（使うのは client secret の作り直しの時だけで、その時に失敗メールが届き、client secret の期限まで約1か月やり直せる） |
| 手元から Supabase に入る管理用トークン（本番 `triplot-cli-production`・staging `triplot-cli-staging`） | 1年（期限 2027-10-23） | 知らせは来ない（管理者のカレンダーに期限の1か月前の予定を入れてある）。Supabase の Account → Access Tokens で同じ名前・同じ権限で作り直し、置き場所を書き換える（権限と置き場所は [`development.md`](development.md) の「Supabase の管理用トークン」）。切れると migration・型の生成・staging の調査が手元から動かなくなる（アプリは影響を受けない） |
| 手元から Vercel を触るトークン（`triplot-cli`） | 1年（2026-10-25 に作成） | 同上（同じ予定に入れてある）。作り直し方は [`development.md`](development.md) の「Vercel の CLI」。切れると `npm run vercel` が動かなくなる（デプロイは影響を受けない） |
| Apple Sign in の鍵まわり | 自動更新が失敗した時・トークンの期限切れ時 | client secret（最長6か月）そのものは上の定期実行が自動で作り直すので、普段は何もしない。**自動更新が失敗すると管理者にメールが届く**ので、その時に直す。疑うもの: Apple Developer の Keys で鍵（.p8）から Sign in with Apple が外れていないか（実例: 鍵の編集で外れていた）、Supabase の管理用トークン（Function Secrets の `MANAGEMENT_API_TOKEN`）が失効・期限切れしていないか。直せば翌週の実行で入れ替わる。急ぐ時は手で作る。鍵（.p8）の写しは手元に残していない（Function Secrets の値は読み出せない）ので、Apple Developer の Keys で鍵を作り直す: Sign in with Apple を付け、Primary App ID に `app.triplot.mobile` を選んで作成 → .p8 をダウンロード → Function Secrets の `APPLE_P8` と `APPLE_KEY_ID` を入れ替える → 自動更新は前回の記録から150日経つまで作り直さないので、今すぐ入れるには `node scripts/apple-client-secret.mjs --p8 <鍵> --key-id <Key ID> --team-id <Team ID>` で JWT を作り Supabase Dashboard（Auth → Providers → Apple → Secret Key）に貼る → 古い鍵を Apple Developer で無効にし、.p8 は手元から消す（手で入れた分は記録に残らないが、次の自動更新は入れ替えた鍵で前回の記録から150日後に走り、手で入れた client secret はそれより後まで有効なので途切れない）。**切れると web の「Apple でログイン」が失敗する**（iOS は端末の Apple ログインを使うので動き続け、気付きにくい。ログインの失敗でも管理者にメールが届く）。入れ替えの履歴は `apple_client_secret_rotations` テーブル |
