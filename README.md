# MOUSE DECK

**An unofficial, lightweight Windows desktop hub, customizable screen overlay & real-time Virtual BMS for gaming mice.**

Built with **Tauri v2 + React + Rust**. Direct USB HID communication, instant onboard settings sync, a customizable always-on-top Desktop Overlay, automatic GitHub Releases update notifications, and a real-hardware calibrated Virtual Battery Management System (BMS).

![MOUSE DECK Home (English)](./docs/screenshots/home-en.png)

> **日本語版はこちら** → [日本語 README](#mouse-deck日本語)

---

## About the Developer

I am a hobbyist with no formal or specialist programming background, building tools like this for fun using AI.  
Because this is a personal, non-professional project, there may be rough edges or unexpected bugs — feedback, bug reports, and ideas are always welcome!

---

## Download (Windows 10 / 11 x64)

- **Official Website & Live Web Demo**: [**https://mouse-deck.dr3ko.workers.dev/en**](https://mouse-deck.dr3ko.workers.dev/en) *(One-click direct `.exe` download + interactive browser UI preview)*
1. Or open the [**Latest Release**](https://github.com/tttdattt/mouse-deck/releases/latest) page on GitHub.
2. Download the latest `MOUSE-DECK-v*-win-x64.exe` asset and double-click to launch (no installation required).
3. You can switch between **English** and **Japanese** anytime under `Settings → General → Language`.

> **Note**: Because this is an unsigned indie open-source app, Windows Defender SmartScreen may show a warning on first launch. Click **More info → Run anyway** if you trust the build, or build from source below.

---

## Supported Mice (68 Models · Auto-Detected)

- **All LAMZU Lineups (21 Models · Aurora · NORDIC 4K · CRYSTAL WIRELESS · BK)**:
  - **Original LAMZU MAYA (OG / V1 · 8K Receiver & Wired USB)** *(Real-hardware calibrated Virtual BMS V16)*
  - **Aurora PAW3950 / 8K Generation (`0x37B0` / `0x373E`)**: **MAYA X** (incl. Fnatic / Aimlabs / REJECT / EDG / TYLOO / Cyber Editions), **PARO AURORA** (incl. REJECT Edition), **INCA**, **TACHI**, **THORN Aurora**, **Atlantis Mini Aurora**
  - **Aurora V2 Dual-8K / 50,000 DPI Generation (`0x37B0`)**: **MAYA X V2**, **MAYA S V2**, **THORN V2**, **ORCUS**, **Atlantis Mini V2**
  - **NORDIC 4K & CRYSTAL WIRELESS Generation (`0x3554` · CompX Report-8)**: **Atlantis OG V2 PRO / 4K**, **Atlantis MINI PRO / 4K**, **THORN / THORN 4K / Fnatic THORN 4K**, **MAYA 4K**, **PARO (Crystal)**, **Atlantis MINI Champion Edition**, **MAYA Doodle / Fnatic MAYA 8K**
  - **BK Generation (`0x25A7`)**: **Atlantis OG (V1 / V2)**, **Atlantis MINI**
  - *Note: Models beyond Original LAMZU MAYA are built directly against LAMZU's official drivers (Aurora, NORDIC, CRYSTAL WIRELESS, BK) and community specs — please report any hardware quirks via GitHub Issues or DM.*
- **WLMOUSE Lineup (13 Models · CompX 8K / WebHID Generation)**:
  - **Beast X Series**: **Beast X**, **Beast X Mini**, **Beast X Max**, **Beast X Pro**, **Beast X Mini Pro**, **Beast X V2**, **Beast Miao**, **Beast G**
  - **Other WLMOUSE Flagships**: **Sword X**, **Strider**, **Ying**, **Huan**, **Huan M**
  - *Includes official color preset / EID image matching and CompX Report-8 protocol support.*
- **Attack Shark Lineup (34 Models · CompX Report-8 8K & Beken-OEM Tri-Mode)**:
  - **CompX Report-8 8K / PAW3950 & PAW3955MAX Generation (`0x3554`, `cid = 124`)**: **R2**, **R3**, **R5 ULTRA**, **R5 TURBO** (& Dune Edition), **R6**, **R11 ULTRA**, **RS3 ULTRA**, **RS6 ULTRA**, **V2 AIR**, **V5**, **V8**, **F1 AIR**, **X11 ULTRA**, **X8 ULTRA**, **X8 ULTIMATE**, **MEGA B2** (& Knight-Errant Edition)
  - **Beken-OEM Tri-Mode Generation (`0x1D57` · 1K/4K Dongle & Wired USB-C)**: **X11**, **X11 SE**, **X11 PRO V2**, **X1**, **X3**, **X3 PRO**, **X3 MAX**, **X6**, **X8 SE**, **X8 PLUS**, **X8 PRO**, **R1**, **V3**, **V3 PRO**, **V6**, **G3**, **G3 PRO**, **F1**

---

## Key Features

### My Mouse Collection & Multi-Mouse Simultaneous Battery Monitoring
- **My Mouse Collection**: Register multiple mice into your personal collection with custom nicknames, **official color presets / automatic EID color detection**, and one-click active mouse switching directly from the header or startup Connection Gate.
- **Stage 2 Simultaneous Battery Monitoring**: Monitor live battery percentages, charging states, and Virtual BMS estimates across all connected mice in your collection simultaneously — even while another mouse is currently selected as active.

### Customizable Desktop Overlay (Always-on-Top HUD)
- Place a sleek HUD on **any connected monitor** using 4-corner presets or the interactive minimap (`Settings → Desktop Overlay`).
- Freely arrange 6 toggleable tiles (`Battery`, `DPI`, `Hz`, `Mode`, `Profile`, `Connection`) inside a 4-corner resizable frame with toggleable **Auto-Arrange** overlap prevention, or snap with **Auto-Layout** (`1-Row`, `1-Column`, `2-Column Grid`).
- Customize **Opacity**, **Scale**, **Tile Background ON/OFF (transparent mode)**, **Text Color**, and **Border ON/OFF** (border automatically matches text color).
- **Locked (Click-Through)** mode passes clicks straight through to your game; **Unlocked** mode clips the Win32 hitbox strictly to enabled tiles (`SetWindowRgn`), letting you click `DPI / Hz / Mode / Profile` and hover `Battery` for runtime / charge ETA without blocking empty desktop space.

### Taskbar Display & Click-Through (Lock Taskbar Widget)
- **Pin live `Battery %`, `DPI`, and `Polling Rate (Hz)` badges** directly on your Windows taskbar (`Settings → Display → Taskbar Display`).
- Click the taskbar badges to quickly cycle DPI stages, switch polling rates, or hover Battery to inspect remaining runtime / charge ETA.
- Enable **Lock Taskbar Widget (Click-Through)** to make the taskbar badges completely non-interactive (`WS_EX_TRANSPARENT`) so accidental clicks never interrupt your workflow or game.

### Real-Hardware Calibrated Virtual BMS (V16) & Per-Mouse Specs
- Continuously adapts remaining runtime to your personal active/idle ratio and polling rate.
- Learns real battery capacity (Kalman filter) and USB charging speed (Charge ETA) automatically, with **isolated per-mouse BMS state files** so swapping mice on the same PC never mixes learning data.
- **Per-Mouse Spec Profiles (`specs/<device>.json`)**: Automatically fetches only the hardware & battery spec for your currently connected mouse (with built-in offline fallback).

### Guides, Notifications, Auto-Updates & Anonymous Battery Telemetry
- **My Mouse Collection & Unified Supported Devices**: Manage multiple mice across **USB Wired / 2.4GHz Receiver / Bluetooth** with official transparent product photos across **306 color & edition variations**, standalone edition cards (`LAMZU MAYA DOODLE`, `Fnatic x LAMZU MAYA 8K / MAYA X 8K / THORN 4K`, `WLMOUSE Beast X — Fabulous Beasts`, `WLMOUSE Sword X — Sword of Coming`, etc.), and a full-page Supported Devices view (shared identically with the official website `/devices`) featuring a 7-item data-driven filter drawer (Polling Rate, Sensor, Switch, Connectivity, plus dual-handle DPI / Battery / Release Year range sliders). Access **Support & Feedback** (Copy Diagnostics + X / Discord) anytime under `Settings → System`.
- **Dual Built-in Guide**: Includes both an **App Guide** and a **Per-Mouse Hardware Guide** that automatically matches your connected mouse.
- **Windows Notifications**: Native MOUSE DECK notifications for Low Battery, Custom Charge Target, Full Charge, and new App Updates (all configurable under `Settings → Notifications`).
- **One-Click Top-Bar Auto-Updates**: Checks GitHub Releases for new versions and shows an **"Update Available"** pill in the top bar (both on the Collection screen and while configuring a mouse). Clicking the pill — or clicking the Windows update toast notification — opens an update confirmation modal showing the version transition (`v1.8.x → v1.8.y`), localized release notes, and automatic restart notice, followed by a "What's New" modal on first launch after updating.
- **Anonymous Battery Telemetry (Enabled by Default, Toggleable Anytime)**: Periodically sends strictly anonymous aggregate battery/BMS metrics tied to a one-way hashed anonymous ID (device model, polling rate, performance mode, language, app & firmware version, learned capacity mAh, average current mA, remaining hours) to improve community battery specs. **Zero personal data** (no IP storage, PC name, username, serial number, keystrokes, or cursor coordinates) is ever collected, and you can turn it **OFF** anytime in `Settings → System`.
- **Bilingual UI**: Switch between **English** and **Japanese** anytime in `Settings → General → Language`.

---

## For Developers: HID Protocol Notes & Build from Source

### USB HID Quick Notes (LAMZU MAYA)
- Full working Rust implementation: [`src-tauri/src/hid_protocol.rs`](./src-tauri/src/hid_protocol.rs) (and [`src-tauri/src/x11_protocol.rs`](./src-tauri/src/x11_protocol.rs) for Attack Shark X11).
- **IDs (Original LAMZU MAYA)**: VID `0x37B0` — PID `0x0015` (8K Dongle), `0x0013` (1K Dongle), `0x0011` (Wired USB).
- **Packet format**: 64-byte HID Feature Reports (65 bytes including leading Report ID `0x00` on Windows).
- **Stability tip over 2.4GHz**: Adding a short `~35ms` delay between sending a Feature Report and reading the response — and validating `resp[0] == 0xA1` plus matching target/group/opcode bytes — prevents stale or dropped reads.

### Build from Source

```bash
npm install
npx tauri dev               # Development mode
npx tauri build --no-bundle # Standalone release .exe
```

---

## Disclaimer & License

This project is an **unofficial community-made tool** and is not affiliated with LAMZU, WLMOUSE, or Attack Shark. Use at your own risk.  
Released under the [MIT License](./LICENSE).

---

# MOUSE DECK（日本語）

**ゲーミングマウス向けの非公式・軽量 Windows デスクトップ管理アプリ＆カスタムオーバーレイ＆仮想バッテリー管理（BMS）ツールです。**

**Tauri v2 + React + Rust** で動作し、直接 USB HID 通信によるオンボード設定、自由配置デスクトップオーバーレイ、GitHub Releases 連動のアップデート通知、実測キャリブレーション済み仮想バッテリー管理システム（BMS）を備えています。

![MOUSE DECK ホーム画面（日本語）](./docs/screenshots/home-ja.png)

---

## 開発者について

専門知識のない個人が、趣味で AI を使って楽しみながら開発しているアプリです。  
プロの開発ではないため至らない点や不具合が出る可能性もありますが、感想・バグ報告・改善案などがあればいつでも歓迎です！

---

## ダウンロード・使い方（Windows 10 / 11 x64）

- **公式 Web サイト ＆ ブラウザデモ**: [**https://mouse-deck.dr3ko.workers.dev/jp**](https://mouse-deck.dr3ko.workers.dev/jp) *（ワンクリック直接ダウンロード ＋ ブラウザ上で UI 体験可能）*
1. または GitHub の [**最新リリース（Latest Release）**](https://github.com/tttdattt/mouse-deck/releases/latest) ページを開きます。
2. 最新の `MOUSE-DECK-v*-win-x64.exe` をダウンロードしてダブルクリックで起動します（インストール不要）。
3. 言語はアプリ内の **`設定 → 一般 → 言語（Settings → General → Language）`** からいつでも **日本語 / English** を切り替えられます。

> **注意**: 個人開発の未署名オープンソースアプリのため、初回起動時に Windows Defender SmartScreen の警告が出る場合があります。信頼できる場合は **詳細情報 → 実行** をクリックするか、下記の手順でソースからビルドしてご利用ください。

---

## 対応マウス（全 68 機種 · 接続するだけで自動判別）

- **LAMZU 全ラインナップ（21 機種 · Aurora・NORDIC 4K・CRYSTAL WIRELESS・BK 全 4 系統）**:
  - **初代 LAMZU MAYA（無印 OG / V1 · 8K レシーバー＆有線 USB）** *（実機キャリブレーション済み仮想 BMS V16 対応）*
  - **Aurora PAW3950 / 8K 世代（`0x37B0` / `0x373E`）**: **MAYA X**（Fnatic / Aimlabs / REJECT / EDG / TYLOO / Cyber 版含む）、**PARO AURORA**（REJECT 版含む）、**INCA**、**TACHI**、**THORN Aurora**、**Atlantis Mini Aurora**
  - **Aurora V2 Dual-8K / 50,000 DPI 世代（`0x37B0`）**: **MAYA X V2**、**MAYA S V2**、**THORN V2**、**ORCUS**、**Atlantis Mini V2**
  - **NORDIC 4K ＆ CRYSTAL WIRELESS 世代（`0x3554` · CompX Report-8）**: **Atlantis OG V2 PRO / 4K**、**Atlantis MINI PRO / 4K**、**THORN / THORN 4K / Fnatic THORN 4K**、**MAYA 4K**、**PARO（初期 Crystal）**、**Atlantis MINI Champion Edition**、**MAYA Doodle / Fnatic MAYA 8K**
  - **BK 世代（`0x25A7`）**: **Atlantis OG（V1 / V2）**、**Atlantis MINI**
  - *※ 初代 LAMZU MAYA 以外のモデルは LAMZU 公式ソフト（Aurora / NORDIC / CRYSTAL WIRELESS / BK）の一次情報およびコミュニティ調査をもとに組み込んでいます。実機での違和感や不具合があればお気軽にご報告ください。*
- **WLMOUSE ラインナップ（13 機種 · CompX 8K / WebHID 世代）**:
  - **Beast X シリーズ**: **Beast X**、**Beast X Mini**、**Beast X Max**、**Beast X Pro**、**Beast X Mini Pro**、**Beast X V2**、**Beast Miao**、**Beast G**
  - **その他フラッグシップ**: **Sword X**、**Strider**、**Ying**、**Huan**、**Huan M**
  - *公式カラープリセット・EID 自動画像マッチングおよび CompX Report-8 通信に対応。*
- **Attack Shark ラインナップ（34 機種 · CompX Report-8 8K ＆ Beken-OEM トライモード）**:
  - **CompX Report-8 8K / PAW3950・PAW3955MAX 世代（`0x3554`・`cid = 124`）**: **R2**、**R3**、**R5 ULTRA**、**R5 TURBO**（Dune 版含む）、**R6**、**R11 ULTRA**、**RS3 ULTRA**、**RS6 ULTRA**、**V2 AIR**、**V5**、**V8**、**F1 AIR**、**X11 ULTRA**、**X8 ULTRA**、**X8 ULTIMATE**、**MEGA B2**（Knight-Errant 版含む）
  - **Beken-OEM トライモード世代（`0x1D57` · 1K/4K レシーバー＆有線 USB-C）**: **X11**、**X11 SE**、**X11 PRO V2**、**X1**、**X3**、**X3 PRO**、**X3 MAX**、**X6**、**X8 SE**、**X8 PLUS**、**X8 PRO**、**R1**、**V3**、**V3 PRO**、**V6**、**G3**、**G3 PRO**、**F1**

---

## 主な機能

### マイマウスコレクション ＆ 複数マウス同時バッテリー監視
- **マイマウスコレクション**: 複数のマウスを登録し、カスタムニックネームや **公式カラープリセット / EID による自動カラー判別** 付きで管理可能。ヘッダーや起動時の接続画面からワンクリックで操作対象マウスを切り替えられます。
- **Stage 2 複数マウス同時バッテリー監視**: 別のマウスをアクティブ操作している間も、コレクション内の接続中マウスすべてのバッテリー残量・充電状態・仮想 BMS 予測をバックグラウンドで同時監視します。

### 自由配置デスクトップオーバーレイ（最前面表示 HUD）
- 接続している**どのモニターにも**、4 隅プリセットまたはミニマップ操作で HUD を配置できます（`設定 → デスクトップオーバーレイ`）。
- 6 種類のタイル（`バッテリー` / `DPI` / `Hz` / `モード` / `プロファイル` / `接続状態`）を 4 隅リサイズ可能な枠内に自由配置でき、重なり防止の **自動配列（Auto-Arrange）** や **自動整列（1 列・1 行・2 列グリッド）** にも対応。
- **不透明度**・**サイズ**・**タイル背景 ON/OFF（透明モード）**・**文字色**・**枠線 ON/OFF**（枠線は文字色に自動連動）をカスタマイズ可能。
- **固定（クリック透過）** モードではクリックがそのままゲームへ透過し、**解除** モードでは有効なタイル本体のみに当たり判定を絞る（`SetWindowRgn`）ため、余白を邪魔せず `DPI / Hz / モード / プロファイル` のクリック操作や `バッテリー` ホバーでの残り時間・充電予想時間の確認ができます。

### タスクバー常駐表示 ＆ クリック透過（タスクバーウィジェット固定）
- Windows タスクバーに `バッテリー残量 %`・`DPI`・`ポーリングレート (Hz)` のバッジを直接常駐表示できます（`設定 → 表示 → タスクバー表示`）。
- バッジをクリックして DPI ステージやポーリングレートを素早く切り替えたり、バッテリーにカーソルを合わせて残り時間・充電予想時間を確認可能。
- **タスクバーウィジェット固定（クリック透過）** を ON にすると操作を完全に無効化（`WS_EX_TRANSPARENT`）でき、作業中やゲーム中の誤クリックを防げます。

### 実測キャリブレーション済み仮想 BMS（V16）＆ 機種別スペック自動取得
- 自分の操作・待機比率やポーリングレートに合わせて残り稼働時間を継続的に学習・補正します。
- 実バッテリー容量（カルマンフィルタ）と USB 充電速度（Charge ETA）を自動学習し、**機種ごとに分離された学習ファイル**を使うため、同じ PC で複数マウスを繋ぎ替えてもデータが混ざりません。
- **機種別スペック（`specs/<device>.json`）**: 現在接続中のマウス 1 機種分の仕様・バッテリーデータのみを自動取得します（オフライン時は内蔵スペックに自動フォールバック）。

### ガイド・通知・自動アップデート・匿名バッテリー計測データ
- **マイマウスコレクション ＆ アプリ・Web 統一の対応デバイス一覧**: **USB 有線 / 2.4GHz レシーバー / Bluetooth** の 3 系統接続に対応し、全 35 機種・**306 バリエーションの透過公式写真**、コラボ／特別エディションの独立カード表示（`LAMZU MAYA DOODLE`、`Fnatic x LAMZU MAYA 8K / MAYA X 8K / THORN 4K`、`WLMOUSE Beast X — Fabulous Beasts`、`WLMOUSE Sword X — Sword of Coming` 等）、公式サイト `/devices` と完全同一のフル画面対応デバイス一覧（実データ駆動の 7 項目絞り込みドロワー付き）を内蔵。`設定 → システム` からいつでも **サポート・お問い合わせ（診断情報コピー・X / Discord）** を利用できます。
- **2 種類の内蔵ガイド**: アプリ共通の **アプリガイド** と、接続中のマウスに合わせた **マウス別ガイド** を内蔵。
- **Windows 通知**: バッテリー低下・目標充電量到達・満充電・新バージョン通知を MOUSE DECK のアイコン＆タイトルで通知（`設定 → 通知` から個別に ON/OFF 可能）。
- **自動アップデート（上部バー＆通知からワンクリック）**: GitHub Releases から最新バージョンを確認し、更新があるときは通常画面・コレクション画面を問わず上部バーに **「アプリの更新があります」** ピルを表示。ピルまたは Windows のアップデート通知をクリックすると、バージョン遷移（`v1.8.x → v1.8.y`）・今回の変更点・自動再起動の案内付き確認モーダルが開き、ワンクリックで更新できます（更新後の初回起動時に日英の変更点モーダルを自動表示）。
- **匿名バッテリー計測データの提供（初期値 ON・いつでも OFF 可能）**: 機種別のバッテリー予測精度を高めるため、PC 環境から不可逆ハッシュ化した匿名 ID に紐づく統計（機種 ID・ポーリングレート・動作モード・言語・アプリ/FW バージョン・学習容量 mAh・平均消費電流 mA・残り時間）のみを定期送信します。IP 保存・PC 名・ユーザー名・シリアル番号・キー入力・カーソル座標などの**個人情報は一切収集せず**、`設定 → システム` からいつでも **OFF** にできます。
- **日英バイリンガル UI**: `設定 → 一般 → 言語` からいつでも **日本語 / English** を切り替え可能。

---

## 開発者向け：HID 通信メモ ＆ ソースからのビルド

### USB HID 通信の要点（LAMZU MAYA）
- 実際に動作する Rust 実装：[`src-tauri/src/hid_protocol.rs`](./src-tauri/src/hid_protocol.rs)（Attack Shark X11 用は [`src-tauri/src/x11_protocol.rs`](./src-tauri/src/x11_protocol.rs)）
- **USB ID（初代 LAMZU MAYA）**: VID `0x37B0` — PID `0x0015`（8K ドングル）/ `0x0013`（1K ドングル）/ `0x0011`（有線 USB）
- **パケット形式**: 64 バイトの HID Feature Report（Windows では先頭に Report ID `0x00` を付けた 65 バイト）
- **2.4GHz 無線時の安定化のコツ**: Feature Report 送信からレスポンス読み取りの間に `約 35ms` のウェイトを入れ、`resp[0] == 0xA1` および target / group / opcode バイトの一致を検証することで、古いパケットや取りこぼしを防げます。

### ソースからのビルド手順

```bash
npm install
npx tauri dev               # 開発モード
npx tauri build --no-bundle # 単体リリース用 .exe をビルド
```

---

## 免責事項・ライセンス

本プロジェクトは個人が作成した**非公式のコミュニティツール**であり、LAMZU・WLMOUSE・Attack Shark などの各メーカーとは一切関係ありません。ご利用は自己責任でお願いいたします。  
ライセンスは [MIT License](./LICENSE) のもとで公開されています。
