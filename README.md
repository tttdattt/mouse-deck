# MOUSE DECK

**An unofficial, lightweight Windows desktop hub, customizable screen overlay & real-time Virtual BMS for gaming mice.**

Built with **Tauri v2 + React + Rust**. Direct USB HID communication, instant onboard settings sync across **31 brands / 800 models**, a customizable always-on-top Desktop Overlay, automatic GitHub Releases update notifications, and a real-hardware calibrated Virtual Battery Management System (BMS).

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

## Supported Mice (31 Brands · 800 Models · Auto-Detected)

- **Full HID Control (`715` models)** + **Pure Driverless Hardware Detection (`85` models)**
- **Supported Brands**: **Pulsar** (80), **AJAZZ** (68), **ATK** (66), **ZOWIE** (48), **G-Wolves** (46), **MCHOSE** (44), **VGN** (44), **ASUS ROG** (39), **Darmoshark** (36), **Attack Shark** (34), **SteelSeries** (34), **Logitech G** (33), **Razer** (32), **Keychron** (25), **LAMZU** (21), **Pwnage** (17), **Endgame Gear** (16), **Finalmouse** (16), **RAWM** (16), **VAXEE** (16), **VXE** (16), **WLMOUSE** (13), **Ninjutso** (12), **Waizowl** (8), **Scyrox** (6), **GravaStar** (5), **HITSCAN** (3), **AIM1** (2), **Lemokey** (2), **SONY INZONE** (1), **WALLHACK** (1)
- Browse the complete, always-up-to-date list with filters, specs, and color/edition previews on the [**Supported Devices page**](https://mouse-deck.dr3ko.workers.dev/en/devices).

---

## Key Features

### My Mouse Collection & Multi-Mouse Simultaneous Battery Monitoring
- **My Mouse Collection**: Manage multiple mice across **USB Wired / 2.4GHz Receiver / Bluetooth** with custom nicknames, official color & edition presets, and one-click active mouse switching from the header or startup Connection Gate.
- **Simultaneous Battery Monitoring**: Monitor live battery percentages, charging states, and Virtual BMS estimates across all connected mice in your collection simultaneously — even while another mouse is currently selected as active.

### Customizable Desktop Overlay (Always-on-Top HUD)
- Place a sleek HUD on **any connected monitor** using 4-corner presets or the interactive minimap (`Settings → Desktop Overlay`).
- Freely arrange 6 toggleable tiles (`Battery`, `DPI`, `Hz`, `Mode`, `Profile`, `Connection`) inside a 4-corner resizable frame with toggleable **Auto-Arrange** overlap prevention, or snap with **Auto-Layout** (`1-Row`, `1-Column`, `2-Column Grid`).
- Customize **Opacity**, **Scale**, **Tile Background ON/OFF (transparent mode)**, **Text Color**, and **Border ON/OFF**.
- **Locked (Click-Through)** mode passes clicks straight through to your game; **Unlocked** mode clips the Win32 hitbox strictly to enabled tiles (`SetWindowRgn`), letting you click `DPI / Hz / Mode / Profile` and hover `Battery` for runtime / charge ETA without blocking empty desktop space.

### Taskbar Display & Click-Through (Lock Taskbar Widget)
- **Pin live `Battery %`, `DPI`, and `Polling Rate (Hz)` badges** directly on your Windows taskbar (`Settings → Display → Taskbar Display`).
- Click badges to quickly cycle DPI stages or polling rates, or hover Battery to inspect remaining runtime / charge ETA.
- Enable **Lock Taskbar Widget (Click-Through)** (`WS_EX_TRANSPARENT`) to prevent accidental clicks during work or gameplay.

### Real-Hardware Calibrated Virtual BMS & Spec-Driven Engine
- Continuously adapts remaining runtime to your personal active/idle ratio and polling rate, learning real battery capacity (Kalman filter) and USB charging speed (Charge ETA) in isolated per-mouse state files.
- **Spec-Driven Architecture (`specs/<device>.json`)**: Hardware capabilities, wired-only behavior, connectivity modes, and battery specs are driven directly by per-model JSON profiles (with offline fallback).

### Unified Devices View, Guides, Auto-Updates & Anonymous Telemetry
- **Full-Page Supported Devices View**: Identical to the official website `/devices`, with a 7-item data-driven filter drawer and 2-tier Edition → Color previews.
- **Dual Built-in Guide & Windows Notifications**: App Guide + per-mouse Hardware Guide, plus native Windows notifications for Low Battery, Custom Charge Target, Full Charge, and new App Updates.
- **One-Click Top-Bar Auto-Updates**: Checks GitHub Releases and shows an **"Update Available"** pill with localized release notes and automatic restart, plus a "What's New" modal after updating.
- **Anonymous Battery Telemetry (Optional, Toggleable Anytime)**: Sends strictly anonymous aggregate battery/BMS metrics tied to a one-way hashed ID to improve community battery specs. Zero personal data is ever collected, and you can turn it **OFF** anytime in `Settings → System`.
- **Bilingual UI**: Switch between **English** and **Japanese** anytime in `Settings → General → Language`.

---

## For Developers: Build from Source

```bash
npm install
npm run verify:release      # Strict spec/HID validation + tsc + TS tests + cargo test
npx tauri dev               # Development mode
npx tauri build --no-bundle # Standalone release .exe
```

---

## Disclaimer & License

This project is an **unofficial community-made tool** and is not affiliated with any supported mouse manufacturer. Use at your own risk.  
Released under the [MIT License](./LICENSE).

---

# MOUSE DECK（日本語）

**ゲーミングマウス向けの非公式・軽量 Windows デスクトップ管理アプリ＆カスタムオーバーレイ＆仮想バッテリー管理（BMS）ツールです。**

**Tauri v2 + React + Rust** で動作し、**31 メーカー / 800 機種** の自動検出・直接 USB HID 通信によるオンボード設定、自由配置デスクトップオーバーレイ、GitHub Releases 連動のアップデート通知、実測キャリブレーション済み仮想バッテリー管理システム（BMS）を備えています。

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

## 対応マウス（31 メーカー · 800 機種 · 接続するだけで自動判別）

- **フル HID 制御対応（`715` 機種）** ＋ **純粋ドライバーレス実機検出（`85` 機種）**
- **対応メーカー**: **Pulsar** (80), **AJAZZ** (68), **ATK** (66), **ZOWIE** (48), **G-Wolves** (46), **MCHOSE** (44), **VGN** (44), **ASUS ROG** (39), **Darmoshark** (36), **Attack Shark** (34), **SteelSeries** (34), **Logitech G** (33), **Razer** (32), **Keychron** (25), **LAMZU** (21), **Pwnage** (17), **Endgame Gear** (16), **Finalmouse** (16), **RAWM** (16), **VAXEE** (16), **VXE** (16), **WLMOUSE** (13), **Ninjutso** (12), **Waizowl** (8), **Scyrox** (6), **GravaStar** (5), **HITSCAN** (3), **AIM1** (2), **Lemokey** (2), **SONY INZONE** (1), **WALLHACK** (1)
- 全機種の詳細スペック・絞り込み検索・カラー／エディション一覧は [**対応デバイス一覧ページ**](https://mouse-deck.dr3ko.workers.dev/jp/devices) からいつでも確認できます。

---

## 主な機能

### マイマウスコレクション ＆ 複数マウス同時バッテリー監視
- **マイマウスコレクション**: **USB 有線 / 2.4GHz レシーバー / Bluetooth** の 3 系統接続に対応し、カスタムニックネームや公式カラー／エディション付きで複数台を管理可能。ヘッダーや起動時の接続画面からワンクリックで操作対象を切り替えられます。
- **複数マウス同時バッテリー監視**: 別のマウスをアクティブ操作している間も、コレクション内の接続中マウスすべてのバッテリー残量・充電状態・仮想 BMS 予測をバックグラウンドで同時監視します。

### 自由配置デスクトップオーバーレイ（最前面表示 HUD）
- 接続している**どのモニターにも**、4 隅プリセットまたはミニマップ操作で HUD を配置できます（`設定 → デスクトップオーバーレイ`）。
- 6 種類のタイル（`バッテリー` / `DPI` / `Hz` / `モード` / `プロファイル` / `接続状態`）を 4 隅リサイズ可能な枠内に自由配置でき、重なり防止の **自動配列（Auto-Arrange）** や **自動整列（1 列・1 行・2 列グリッド）** にも対応。
- **不透明度**・**サイズ**・**タイル背景 ON/OFF（透明モード）**・**文字色**・**枠線 ON/OFF** をカスタマイズ可能。
- **固定（クリック透過）** モードではクリックがそのままゲームへ透過し、**解除** モードでは有効なタイル本体のみに当たり判定を絞る（`SetWindowRgn`）ため、余白を邪魔せず操作できます。

### タスクバー常駐表示 ＆ クリック透過（タスクバーウィジェット固定）
- Windows タスクバーに `バッテリー残量 %`・`DPI`・`ポーリングレート (Hz)` のバッジを直接常駐表示できます（`設定 → 表示 → タスクバー表示`）。
- バッジをクリックして DPI ステージやポーリングレートを素早く切り替えたり、バッテリーホバーで残り時間・充電予想時間を確認可能。
- **タスクバーウィジェット固定（クリック透過）**（`WS_EX_TRANSPARENT`）で作業中・ゲーム中の誤クリックを防止します。

### 実測キャリブレーション済み仮想 BMS ＆ Spec 駆動エンジン
- 自分の操作・待機比率やポーリングレートに合わせて残り稼働時間を継続学習し、実バッテリー容量（カルマンフィルタ）と USB 充電速度（Charge ETA）を機種別の分離ファイルで自動学習します。
- **Spec 駆動アーキテクチャ（`specs/<device>.json`）**: 機能・有線専用判定・接続系統・バッテリー仕様をすべて機種別 JSON から駆動します（オフライン時は内蔵スペックへ自動フォールバック）。

### 対応デバイス一覧・ガイド・自動アップデート・匿名計測データ
- **アプリ・Web 統一の対応デバイス一覧**: 公式サイト `/devices` と完全同一のフル画面一覧（7 項目絞り込みドロワー・`エディション → カラー` 2 階層切替）を内蔵。
- **2 種類の内蔵ガイド ＆ Windows 通知**: アプリガイドとマウス別ハードウェアガイドに加え、バッテリー低下・目標充電量到達・満充電・新バージョン通知に対応。
- **自動アップデート**: GitHub Releases を確認し、上部バーの「アプリの更新があります」ピルや通知からワンクリック更新＆更新後の変更点モーダル表示に対応。
- **匿名バッテリー計測データの提供（初期値 ON・いつでも OFF 可能）**: 不可逆ハッシュ化した匿名 ID に紐づくバッテリー統計のみを送信（個人情報は一切収集しません）。`設定 → システム` からいつでも OFF にできます。
- **日英バイリンガル UI**: `設定 → 一般 → 言語` からいつでも **日本語 / English** を切り替え可能。

---

## 開発者向け：ソースからのビルド手順

```bash
npm install
npm run verify:release      # 厳格スペック/HID検証 + tsc + TSテスト + cargo test
npx tauri dev               # 開発モード
npx tauri build --no-bundle # 単体リリース用 .exe をビルド
```

---

## 免責事項・ライセンス

本プロジェクトは個人が作成した**非公式のコミュニティツール**であり、対応する各マウスメーカーとは一切関係ありません。ご利用は自己責任でお願いいたします。  
ライセンスは [MIT License](./LICENSE) のもとで公開されています。
