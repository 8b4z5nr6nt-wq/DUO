# 住所・支払い情報を追加登録しない、本人限定のDUO

現在の方法は **Cloudflare Workers Free + GitHubログイン**です。住所・カード・超過課金への同意が必要になったCloudflare Zero Trust / Accessの申込みは使いません。GitHubリポジトリは非公開のままです。

すでに作成した `duo-private` Workerと、既存のGitHubアカウントを使います。サイトの入口で本人を確認し、許可したGitHubの数値IDと一致する人だけへHTML・JS・CSS・manifest・アイコン・Service Workerを返します。学習問題・回答・履歴はIndexedDBに保存します。アカウント同期を有効にした端末ではCloudflareにも保存します。GitHubに送信するのは認証に必要な情報のみです。

## 無料で利用するための条件

- Cloudflareの **Workers & Pages → Plans / Usage** で、Workersの契約が **Free** であることを確認します。Zero TrustのFreeとは別です。有料プランには変更しません。
- Workers Freeには1日10万リクエスト、CPU時間10msなどの上限があります。上限に達した場合はエラーで止まり、Freeのままで利用上限を超える追加料金を支払う契約には進みません。
- このアプリは `assets.run_worker_first: true` を維持します。Cloudflare公式仕様では、無料枠を超えると429を返し、認証を飛ばして静的ファイルを一般公開しません。
- Freeの申込みや既存アカウントで別の請求登録画面が出たら、そのまま進まず確認してください。既存の有料契約・別サービスの料金まで、このコードで無効にすることはできません。
- これは第三者の無料枠を利用する方法です。将来の料金・利用規約の変更を永久に保証するものではありません。現在の契約・上限は管理画面と公式資料で確認します。

## 初回設定

### 1. WorkerのURLを確認

Cloudflareの画面から、WorkerのURLは `https://duo-private.6hm8jp7tv6.workers.dev` と確認済みです。独自ドメイン購入は不要です。このURLを `APP_ORIGIN` としてコードに設定しています。

Workerは、認証設定が未完了なら503を返し、学習画面やファイルを表示しません。Zero Trustの請求先住所フォームは送信しません。以前のAccess保護を有効にしていた場合は、新しいGitHubログインの検証後にその保護を解除します。

### 2. GitHubにDUO専用のOAuth Appを登録

[GitHubの新規OAuth App登録](https://github.com/settings/applications/new)を、DUOの所有者アカウントで開きます。GitHub公式のOAuth App登録項目はアプリ名・ホームページURL・説明・コールバックURLで、住所やカード情報は入力しません。

| 項目                       | 入力内容                                                   |
| -------------------------- | ---------------------------------------------------------- |
| Application name           | `DUO personal login`                                       |
| Homepage URL               | `https://duo-private.6hm8jp7tv6.workers.dev`               |
| Application description    | 任意。空欄で構いません                                     |
| Authorization callback URL | `https://duo-private.6hm8jp7tv6.workers.dev/auth/callback` |

Device Flowを有効にする必要はありません。`Register application` 後の **Client ID** を確認し、**Generate a new client secret** でSecretを作成します。過去に他の権限を与えたOAuth Appを流用せず、DUO専用に作成してください。

OAuth Appの登録名やホームページURLなどは公開される情報です。学習画面・リポジトリ・個人の学習データが公開されるわけではありません。

### 3. CloudflareのWorkerに設定

#### すでに「ビルド」の欄にSecretを登録した場合

今回の画面では、**設定（Settings）→ ビルド（Builds）→ 変数とシークレット（Variables and secrets）** に登録されています。値を表示したり、入力し直したりする必要はありません。名前が `GITHUB_CLIENT_SECRET`、種類が **Secret** であることを確認します。

同じビルド設定の上方にある **デプロイコマンド（Deploy command）** を `npm run deploy:private` に変更して保存し、ビルドを再実行します。**ビルドコマンド（Build command）** は `npm run build` のままです。

この専用コマンドはビルド環境のSecretを標準入力からWranglerへ渡し、アプリを配信するWorkerと同じバージョンに暗号化Secretとして登録します。値をコマンド引数、一時ファイル、ログ、フロントエンドのビルドへ書きません。配信先はこのリポジトリの `wrangler.jsonc` に固定しています。登録不足や処理の失敗は値を含まない日本語で知らせます。

#### 実行時のSecretへ直接登録する場合

標準の配信コマンド `npx wrangler deploy` を使う場合は、**duo-private → 設定（Settings）→ 変数とシークレット（Variables and Secrets）** の実行時設定に登録します。こちらは **ビルド** 内にある同名の欄とは別です。

| 名前                   | 種類             | 値                           |
| ---------------------- | ---------------- | ---------------------------- |
| `GITHUB_CLIENT_SECRET` | Secret（暗号化） | 手順2で生成したClient Secret |

`APP_ORIGIN`（配信URL）、`GITHUB_OWNER_ID`（本人の数値ID）、`GITHUB_CLIENT_ID`（作成したOAuth Appの公開識別子）は `wrangler.jsonc` に設定済みです。この3つを管理画面へ追加する必要はありません。上の表にあるSecretだけを管理画面に入力します。配信URLやOAuth Appを変更する場合は、対応するコードの設定も更新してください。ユーザー名の変更や他人の表示名に依存して許可しません。個別のメールアドレス登録も不要です。

Client Secret・パスワード・確認コードはチャット、README、GitHubのコードに書かないでください。SecretはCloudflareの設定画面へ直接入力します。

古い `ACCESS_TEAM_URL` / `ACCESS_AUD` / `ACCESS_OWNER_EMAIL` がある場合、新しい配信処理では使用しません。`keep_vars: true` で設定は再配信時にも保持されます。

#### 「設定が未完了」と表示される場合

新しい配信処理は、確認が必要な設定の**名前だけ**を表示します。Secretや設定値そのものは表示しません。表示された設定名を確認してください。

- `GITHUB_CLIENT_SECRET（未登録）`：ビルド用に登録済みなら、上記の配信コマンド `npm run deploy:private` に変更して再実行します。標準の `npx wrangler deploy` では、ビルド用の登録だけでは実行中のWorkerへ届きません。実行時のSecretへ直接登録して保存・デプロイする方法も使えます。
- Secretの形式を確認する表示：Client IDではなく、GitHubの **Generate a new client secret** で生成したSecretかを、利用者自身の画面で確認します。Secretの値をチャットやスクリーンショットへ送る必要はありません。
- `APP_ORIGIN` / `GITHUB_OWNER_ID` / `GITHUB_CLIENT_ID`：コード側に設定済みなので、GitHub連携の配信対象が `main` で最新ビルドが成功しているかを確認します。
- 具体的な設定名が出ない古い表示のままなら、Cloudflareの最新ビルドと再配信を確認し、ページを再読み込みします。

「設定が未完了」は値が未登録・形式不正であることを示し、Secretの値がGitHubの登録と一致しているかまでは判定しません。ここを通過した後の認証エラーは別途確認します。

### 4. 配信・本人確認

CloudflareのGitHub連携で非公開DUOの `main` を使い、ビルドコマンド `npm run build` で再配信します。配信コマンドは、ビルド用Secretを使う場合は `npm run deploy:private`、実行時Secretへ直接登録した場合は `npx wrangler deploy` です。Worker名は `duo-private` です。この方法で新しく有料プランを選ぶ必要はありません。

サイトを開くと「GitHubでログイン」が表示されます。GitHubにログインし、専用OAuth Appを承認します。リポジトリやメールを読む権限は要求しません。公開プロフィールの数値IDだけで本人を確認し、一致したらDUOを表示します。他のGitHubアカウントではログイン完了せず、学習ファイルを返しません。

#### 「本人確認ができませんでした」と表示される場合

Safariで `/auth/login` を開いて最初からやり直します。GitHubから戻るまで同じタブを使います。エラー画面には、日本語の理由、固定の確認コード、「もう一度GitHubでログイン」のリンクを表示します。確認を依頼するときは **`DUO-A01` などの確認コードだけ**を伝えれば十分です。認証後のURL、Cookie、Secret、GitHubの応答本文は送信不要です。

| 確認コード | 確認する内容                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| `DUO-A01`  | ログイン開始時のCookieがない。同じSafariタブで開始し、途中でブラウザやアプリを切り替えていないか確認 |
| `DUO-A02`  | 認証の開始情報が不正・期限切れ・別の開始情報と不一致。最初からやり直す                               |
| `DUO-A03`  | GitHubがClient ID／Client Secretの組合せを拒否。同じOAuth Appの設定か確認                            |
| `DUO-A04`  | GitHubがコールバックURLを拒否。登録した戻り先と `/auth/callback` を含む配信URLを確認                 |
| `DUO-A05`  | GitHubの認証コード／PKCE確認が失敗。前の認証結果を再読み込みせず、最初からやり直す                   |
| `DUO-A06`  | GitHubがメール未確認を通知。GitHub側でメールアドレスを確認する。DUOへのメール登録は不要              |
| `DUO-A07`  | GitHubとのトークン交換で通信・HTTP・応答形式・その他のエラー                                         |
| `DUO-A08`  | トークンの形式、または権限がアプリの条件と不一致                                                     |
| `DUO-A09`  | GitHubのプロフィール取得に失敗                                                                       |
| `DUO-A10`  | GitHubが返した本人IDが許可されたIDと不一致                                                           |
| `DUO-A11`  | 承認の取り消し、必要な認証結果の不足、不正なコールバック                                             |
| `DUO-A12`  | DUOでのログインCookie発行など、その他の処理失敗                                                      |

これらは原因を絞るための分類です。例えば通信失敗とGitHub側の障害は同じコードになるため、コードだけで必ず原因が確定するわけではありません。GitHubの既知のエラー名だけを固定文へ変換し、Secret・トークン・認証コード・state・アカウント情報・任意のエラー文を画面やログへ出しません。本人IDの照合やCookie検証を省略してログインさせる処理はありません。

## 安全性と保存内容

- OAuthのstateとPKCE（S256）を使い、別ブラウザの認証結果を取り込まないようにします。認証途中のCookieは10分で期限切れです。
- GitHubのトークン交換はWorkerからHTTPSで行います。Client Secretをブラウザへ配信しません。GitHubのアクセストークンは本人のプロフィール取得時だけに使い、その後保存しません。
- GitHubへの2種類の通信には、Workersが対応する `redirect: "manual"` を使い、リダイレクト先へSecretやトークンを送りません。トークン交換の3xx応答とプロフィール取得の非成功応答は拒否します。Workersでは `redirect: "error"` を指定すると送信前に例外になるため、この指定は使いません。
- アプリ自身が作るログインCookieは `__Host-` / HttpOnly / Secure / SameSite=Lax、署名・用途・発行者・配信URL・本人ID・期限を検証します。オンラインのログイン期間は7日です。Secret変更で既存セッションを無効にできます。
- `/auth/*` はService Workerでキャッシュせず、ログイン・コールバック・ログアウトを常にネットワークへ送ります。認証ページをオフラインのアプリとして保存しません。
- 公開鍵取得やZero Trustの支払い契約は不要です。同期には wrangler.jsonc の SYNC に紐付けた SQLite Durable Object を使います。
- 認証設定不足、偽造Cookie、本人以外、GitHubの認証障害は、いずれも学習ファイルを返さず終了します。

## iPhone・iPadとオフライン

Safariで本人ログインし、「オフライン準備完了」を確認してからホーム画面に追加します。ホーム画面アプリのCookie・保存領域はOSによりSafariタブと分かれることがあり、もう一度GitHubログインが必要な場合があります。

一度保存したアプリは、通信を切っても検索・学習・履歴保存ができます。認証はネットワーク配信への入口であり、保存済みのオフラインアプリやIndexedDBを遠隔で削除・ロックする仕組みではありません。ログアウトやGitHubでの承認取り消しだけでは、端末に保存済みのアプリ・データを消しません。オンラインセッションも発行済みの7日期限までは有効なため、即時に全セッションを無効にする場合はSecretを変更します。

## 検証

GitHub Actionsは手動実行のみです。コード更新による自動のActions実行を止め、ローカルの検証コマンドで確認できるようにしています。

```sh
npm ci
npm test
npm run build
npm run cloudflare:check
npm run deploy:private -- --dry-run
npm run test:oauth-runtime
npm run test:pages
npm run test:private
```

- 学習ロジック6件、認証フロー・設定診断14件、配信時のSecret保護5件、合計25件の単体テスト。GitHubの応答は架空のものに置き換え、本人のみ許可・state・PKCE・最小権限・期限・偽造・他人・外部障害・CSRF、設定診断で値を漏らさないことを確認します。ログイン失敗の分類はHTTP成功／失敗の両方、任意のGitHubエラー文が画面に出ないこと、再試行リンクとCookieの破棄、リダイレクトを追わないことも確認します。配信テストは架空のSecretとローカルの子プロセスを使い、実際のPOSIXパイプで値が届くこと、引数・子の環境・出力に漏れないこと、設定不足・起動失敗・配信失敗で停止することを確認します。
- `cloudflare:check` は配信せず、Workerをローカルでビルドします。
- `deploy:private -- --dry-run` も配信しません。Secretは不要で、環境にあっても子へ渡さず、CloudflareへのSecret送信・アップロードを行いません。実配信のラッパーはCloudflare BuildsのLinux環境向けです。機密保護のためWranglerの生ログは表示せず、固定の完了・失敗メッセージを出します。
- `test:oauth-runtime` は、Cloudflareと同じworkerd実行環境でログイン開始からCookie発行・本人用ファイルの配信までを確認します。GitHubの応答だけをローカルで置き換え、実際の `fetch` とPOST本文、PKCE、トークン交換先・プロフィール取得先のリダイレクト拒否、GitHubの設定エラーと本人以外の拒否を検証します。外部へ通信せず、認証情報は架空です。Node.js側で `fetch` 自体を置き換える単体テストでは検出できなかった、Workersで未対応の通信オプションを検出します。
- `test:pages` はサブディレクトリでのPWA検証で、Web公開はしません。
- `test:private` は実際のローカルWorkers実行環境を一時HTTPSで起動し、未認証の全ファイルを拒否すること、認証エラー画面と再試行リンクを表示すること、試験用の署名済み本人Cookieでアプリを開けること、オフラインの検索・学習・履歴保存、認証URLをキャッシュしないことをChromiumで確認します。TLSは一時生成した試験証明書を限定して信頼し、外部通信の検証を無効にしません。

実際のGitHubログイン往復、CloudflareのFree契約・配信URL、Safari実機での認証とホーム画面起動は、利用者のアカウント設定後の確認が必要です。それらが終わるまで、本人限定サイトの利用開始完了とは扱いません。

## 公式資料

- [Workers料金・Freeプラン](https://developers.cloudflare.com/workers/platform/pricing/)
- [Workersの上限](https://developers.cloudflare.com/workers/platform/limits/#daily-requests)
- [静的アセットの無料枠超過時の動作](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
- [コードと同じバージョンへのSecret登録](https://developers.cloudflare.com/workers/configuration/secrets/#upload-secrets-alongside-code)
- [Workers Buildsの配信コマンド・変数・権限](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [GitHub OAuth App登録](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)
- [GitHub OAuthとPKCE](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)
- [GitHub OAuthの最小権限](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps)
- [GitHubのトークン交換エラー](https://docs.github.com/en/apps/oauth-apps/maintaining-oauth-apps/troubleshooting-oauth-app-access-token-request-errors)
- [WorkersのRequestとリダイレクトの制約](https://developers.cloudflare.com/workers/runtime-apis/request/)

## アカウント同期の運用

GitHub Pages と本人用 Worker の同期画面からのみ使います。GitHubのプロフィール確認後、Workerは5分間有効な使い切りの連携コードを発行します。開始時の端末に保存した検証値と照合して、端末ごとに7日間の同期セッションを発行します。本人用サイトを開くCookieと同期セッションは独立しており、同期の解除は同期画面から行います。オフラインで解除した場合、端末の認証情報は消去され、サーバー側のセッションは期限で失効します。

保存先は許可済みGitHub数値IDに対応する AccountSync です。クラウドには圧縮した全教科バックアップの最新版と認証情報のハッシュなどを保存します。読み書きは /auth/sync で認証し、保存時には版番号が一致した場合のみ置き換えます。同期の認証情報と比較用の前回データはエクスポート対象外です。本人アカウントの変更や他の環境への移設時は、端末に残った以前の教材やセッションを引き継がないように注意してください。
