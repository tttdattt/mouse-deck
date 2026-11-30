# MAYA DECK

**An unofficial, lightweight Windows desktop hub & real-time battery manager for the standard LAMZU MAYA (8K wireless).**

Built with **Tauri v2 + React + Rust**. Direct USB HID communication, instant settings sync, and a real-hardware calibrated Virtual Battery Management System (BMS) that automatically adapts to your mouse and usage style.

> **日本語の説明はページ後半にあります** → [日本語 README](#maya-deck-日本語)

---

## Download (Windows 10 / 11 x64)

1. Open the [**Latest Release**](https://github.com/tttdattt/maya-deck/releases/latest) page.
2. Download `MAYA-DECK-v1.0.0-win-x64.exe` and double-click to launch (no installation required).

> **Note**: Because this is an unsigned indie open-source app, Windows Defender SmartScreen may show a warning on first launch. Click **More info → Run anyway** if you trust the build, or build from source below.

---

## Key Features

### Mouse Configuration
- **DPI Stages**: Configure up to 6 DPI stages, active stage switching, and custom stage colors.
- **Sensor & Performance**: Polling rate (`125 Hz` – `8000 Hz`), Lift-Off Distance (LOD), Motion Sync, High-Speed Mode, 20K FPS, Angle Snapping, Ripple Control, Debounce Time, and Sleep Timer.
- **Buttons & Macros**: Remap mouse buttons and create/edit custom keyboard/mouse macros.

### Real-Hardware Calibrated Virtual BMS (V16)
Standard wireless mice only report coarse 1% battery steps with non-linear LiPo voltage curves. MAYA DECK runs a physics-based Virtual BMS in Rust that learns automatically as you use your mouse:
- **Remaining Runtime Estimation**: Continuously adapts to your personal active/idle ratio and polling rate.
- **Automatic Capacity Learning (Kalman Filter)**: Adapts to your individual battery's real capacity over normal discharge cycles — whether brand-new or aged.
- **Charge Time (ETA) Learning**: Automatically learns your USB port / charger speed to estimate time to `100%` or a custom target `%`.
- **Battery Health (SOH)**: Real-hardware calibrated for `8000 Hz / High-Speed ON / 20K FPS ON` (appears automatically once enough mid-band discharge data is collected).

### Desktop Integration & UI
- **System Tray & Taskbar Widget**: Live battery percentage and status directly in the Windows tray / taskbar.
- **OSD Overlay & Alerts**: Optional on-screen notifications for DPI changes and low-battery warnings.
- **Bilingual UI**: Switch between **English** and **Japanese** anytime in `Settings → Language`.

---

## Supported Hardware

- **Verified**: Standard **LAMZU MAYA** (300 mAh battery, 8K wireless receiver / USB wired).
- **Other Models** (e.g., **MAYA V2**, MAYA X, MAYA Fnatic, Atlantis): **Not supported (compatibility not verified)**. USB PIDs, HID protocols, or battery capacities may differ.

---

## Build from Source

### Prerequisites
- [Node.js](https://nodejs.org/) (v20+)
- [Rust](https://www.rust-lang.org/) (stable)
- Windows 10/11 with WebView2 Runtime

### Commands
```bash
npm install

# Development mode
npm run tauri dev

# Release build (standalone .exe)
npx tauri build --no-bundle
```
The compiled executable will be output to `src-tauri/target/release/lamzu-maya-hub.exe`.

### Run Tests
```bash
# Frontend tests
npx tsx --test src/utils/formatTime.test.ts src/services/mouseApi.test.ts

# Rust BMS & HID unit tests
cd src-tauri && cargo test --lib
```

---

## Disclaimer & License

This project is an **unofficial community-made tool** and is not affiliated with, endorsed by, or supported by LAMZU. Use at your own risk.

Released under the [MIT License](./LICENSE).

---

# MAYA DECK（日本語）

**標準版 LAMZU MAYA（8K ワイヤレス対応）向けの非公式・軽量 Windows デスクトップ管理アプリです。**

**Tauri v2 + React + Rust** で動作し、USB HID 通信による各種設定変更と、実機計測でキャリブレーションされた **仮想バッテリー管理システム（Virtual BMS）** による高精度な残り時間・充電時間・劣化度（SOH）予測を備えています。

## ダウンロード・使い方（Windows 10 / 11 64bit）

1. [**Releases（最新リリース）**](https://github.com/tttdattt/maya-deck/releases/latest) を開きます。
2. `MAYA-DECK-v1.0.0-win-x64.exe` をダウンロードしてダブルクリックで起動します（インストール不要）。
3. 日本語表示にする場合は、アプリ内の **`Settings → Language`** から **日本語** を選択してください。

> ※ 個人開発の未署名アプリのため、初回起動時に Windows の SmartScreen 警告が表示される場合があります。内容を確認のうえ「詳細情報 → 実行」で起動するか、ソースコードからご自身でビルドしてください。

## 主な機能

- **マウス設定**: DPI ステージ（最大6段階）・ポーリングレート（最大 8000 Hz）・LOD・Motion Sync・ハイスピード / 20K FPS・アングルスナップ・リップル制御・デバウンス・スリープ時間
- **ボタン割り当て & マクロ**: 各ボタンのリマップとマクロ作成・編集
- **自動学習つき仮想 BMS（V16）**:
  - **残り稼働時間の高精度予測**: 使う人の操作頻度やスリープ比率に合わせて自動適応します。
  - **個体差の自動学習（カルマンフィルタ）**: 新品でも少し劣化した個体でも、普段どおり使っているだけでそのマウスの実容量を自動学習します。
  - **充電完了までの残り時間（Charge ETA）**: 繋いでいる USB ポートや充電器の速度を自動学習します。
  - **バッテリー健全度（SOH）**: 実機キャリブレーション済みの `8000Hz / ハイスピード ON / 20K ON` 環境で一定量放電すると、劣化度（%）が自動表示されます。
- **Windows 常駐機能**: システムトレイ残量表示・タスクバーウィジェット・DPI 変更 OSD・低バッテリー通知

## 対応機種

- **動作確認済み**: 標準版 **LAMZU MAYA**（300 mAh / 8K レシーバー・有線接続）
- **その他のモデル（新型 MAYA V2・MAYA X など）**: **未対応（実機での互換性は未確認）**です。USB ID・通信仕様・バッテリー容量が異なる可能性があり、動作保証外となります。

## 免責事項・ライセンス

本アプリは個人が作成した**非公式ツール**であり、LAMZU 社とは一切関係ありません。ご利用は自己責任でお願いいたします。  
ライセンスは [MIT License](./LICENSE) です。
