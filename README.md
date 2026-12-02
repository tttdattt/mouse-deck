# MOUSE DECK

**An unofficial, lightweight Windows desktop hub, customizable screen overlay & real-time Virtual BMS for gaming mice.**

Built with **Tauri v2 + React + Rust**. Direct USB HID communication, instant onboard settings sync, a customizable always-on-top Desktop Overlay, automatic GitHub Releases update notifications, and a real-hardware calibrated Virtual Battery Management System (BMS).

> **日本語の説明はページ後半にあります** → [日本語 README](#mouse-deck日本語)

---

## Download (Windows 10 / 11 x64)

1. Open the [**Latest Release**](https://github.com/tttdattt/mouse-deck/releases/latest) page.
2. Download the latest `MOUSE-DECK-v*-win-x64.exe` asset and double-click to launch (no installation required).

> **Note**: Because this is an unsigned indie open-source app, Windows Defender SmartScreen may show a warning on first launch. Click **More info → Run anyway** if you trust the build, or build from source below.

---

## Supported Mice (Auto-Detected)

- **Original LAMZU MAYA (OG / V1 · 8K Receiver & Wired USB)**:
  - Full configuration (up to 30,000 DPI, 8,000 Hz wireless / 1,000 Hz wired, LOD, Motion Sync, Hyper Mode, 20K FPS, Angle Tuning, Debounce, Buttons, 30 Macros)
  - Real-hardware calibrated Virtual BMS (V16) with Kalman capacity learning, Charge ETA, and Battery Health (SOH) on `8000 Hz / Hyper / 20K`
- **Attack Shark X11 (Standard · PAW3311 · 2.4GHz Receiver & Wired USB-C)**:
  - PAW3311 DPI codec (`50–22,000 DPI`, per-stage RGB colors), `125–1,000 Hz` polling rate, Angle Snapping, Ripple Control, Debounce, Sleep Timer, main button remapping, and live Interrupt-IN (`0x03`) battery & DPI events
- **Other Models** (e.g., **MAYA V2**, MAYA X, Atlantis): **Not supported (compatibility not verified)**.

---

## Key Features

### Customizable Desktop Overlay (Always-on-Top HUD)
- Place a sleek HUD on **any connected monitor** using 4-corner presets or the interactive minimap (`Settings → Desktop Overlay`).
- Freely arrange 6 toggleable tiles (`Battery`, `DPI`, `Hz`, `Mode`, `Profile`, `Connection`) inside a 4-corner resizable frame with toggleable **Auto-Arrange** overlap prevention, or snap with **Auto-Layout** (`1-Row`, `1-Column`, `2-Column Grid`).
- Customize **Opacity**, **Scale**, **Tile Background ON/OFF (transparent mode)**, **Text Color**, and **Border ON/OFF** (border automatically matches text color).
- **Locked (Click-Through)** mode passes clicks straight through to your game; **Unlocked** mode clips the Win32 hitbox strictly to enabled tiles (`SetWindowRgn`), letting you click `DPI / Hz / Mode / Profile` and hover `Battery` for runtime / charge ETA without blocking empty desktop space.

### Taskbar Display & Click-Through (Lock Taskbar Widget)
- Pin live `Battery %`, `DPI`, and `Polling Rate (Hz)` badges directly on your Windows taskbar (`Settings → System → Taskbar Display`).
- Click the taskbar badges to quickly cycle DPI stages, switch polling rates, or hover Battery to inspect remaining runtime / charge ETA.
- Enable **Lock Taskbar Widget (Click-Through)** to make the taskbar badges completely non-interactive (`WS_EX_TRANSPARENT`) so accidental clicks never interrupt your workflow or game.

### Real-Hardware Calibrated Virtual BMS (V16) & Per-Mouse Specs
- Continuously adapts remaining runtime to your personal active/idle ratio and polling rate.
- Learns real battery capacity (Kalman filter) and USB charging speed (Charge ETA) automatically, with **isolated per-mouse BMS state files** so swapping mice on the same PC never mixes learning data.
- **Per-Mouse Spec Profiles (`specs/<device>.json`)**: Automatically fetches only the hardware & battery spec for your currently connected mouse (with built-in offline fallback).

### App & Mouse Guides, Auto-Updates & Anonymous Battery Telemetry
- **Dual Built-in Guide**: Includes both an **App Guide** and a **Per-Mouse Hardware Guide** that automatically matches your connected mouse.
- **Auto-Update Notifications**: Automatically checks GitHub Releases for new versions (toggleable ON/OFF in `Settings → App Updates`) with one-click check & update.
- **Anonymous Battery Telemetry (Enabled by Default, Toggleable Anytime)**: Periodically sends strictly anonymous aggregate battery/BMS metrics (device model, polling rate, performance mode, language, app & firmware version, learned capacity mAh, average current mA, remaining hours) to improve community battery specs. **Zero personal data** (no IP storage, PC name, username, serial number, keystrokes, or cursor coordinates) is ever collected, and you can turn it **OFF** anytime in `Settings → System`.
- **Bilingual UI**: Switch between **English** and **Japanese** anytime in `Settings → Language`.

---

## Build from Source

```bash
npm install
npx tauri dev               # Development mode
npx tauri build --no-bundle # Standalone release .exe
```

## Disclaimer & License

This project is an **unofficial community-made tool** and is not affiliated with LAMZU or Attack Shark. Use at your own risk.  
Released under the [MIT License](./LICENSE).

---

# MOUSE DECK（日本語）

**ゲーミングマウス向けの非公式・軽量 Windows デスクトップ管理アプリ＆カスタムオーバーレイ＆仮想バッテリー管理（BMS）ツールです。**

**Tauri v2 + React + Rust** で動作し、USB HID 通信によるオンボード設定、自由配置デスクトップオーバーレイ、実測キャリブレーション済み仮想 BMS、最新バージョン自動通知機能を備えています。

## 対応マウス（接続するだけで自動判別）

- **初代 LAMZU MAYA（無印 / 8K レシーバー＆有線）**: フル設定（最大 30,000 DPI・8,000 Hz・Hyper / 20K FPS・LOD・Motion Sync・ボタン＆マクロ）＋ 実測キャリブレーション済み仮想 BMS（SOH 対応）
- **Attack Shark X11（PAW3311 / 2.4GHz レシーバー＆有線 USB-C）**: PAW3311 DPI（50〜22,000 DPI）・ステージ別カラー・125〜1,000 Hz・アングルスナップ・リップル制御・デバウンス・ボタン設定・リアルタイムバッテリー＆DPI イベント受信
- **その他のモデル（新型 MAYA V2・MAYA X など）**: **未対応（実機での互換性は未確認）**です。

## ダウンロード・使い方（Windows 10 / 11 64bit）

1. [**Releases（最新リリース）**](https://github.com/tttdattt/mouse-deck/releases/latest) を開きます。
2. 最新の `MOUSE-DECK-v*-win-x64.exe` をダウンロードしてダブルクリックで起動します（インストール不要）。
3. 日本語表示はアプリ内の **`Settings → Language`** から **日本語** を選択してください。

## 主な機能

- **自由配置デスクトップオーバーレイ**: 好きなモニターの 4 隅またはミニマップ上の自由位置に配置可能。4 隅リサイズ・自動配列（重なり防止）・不透明度・サイズ・タイル背景 ON/OFF（透明背景）・文字色・枠線 ON/OFF に対応。固定（クリック透過）／解除（タイル本体のみクリック反応＆バッテリーホバーで残り時間/充電予想時間表示）を切り替え可能。
- **タスクバー常駐表示 ＆ クリック透過（タスクバーウィジェット固定）**: Windows タスクバーにバッテリー残量・DPI・ポーリングレートを常駐表示（`設定 → システム`）。クリックで DPI/Hz 切り替えやホバーで残り時間・充電予想時間の確認ができ、誤クリックを防ぎたい場合は **タスクバー固定（クリック透過）** を ON にできます。
- **自動学習つき仮想 BMS（V16）＆ 機種別スペック自動取得**: 残り稼働時間・充電完了予想時間（Charge ETA）・個体容量・SOH 劣化度を自動学習。接続中のマウス1機種分のバッテリー仕様（`specs/<device>.json`）のみを自動取得（オフライン時は内蔵スペック）し、学習データも機種別ファイルに分離されるため複数マウスを繋ぎ替えても混ざりません。
- **アプリガイド ＆ マウス別ガイド**: 接続中のマウスに合わせた専用ガイドとアプリ共通ガイドを内蔵。
- **最新バージョン確認 ＆ アップデート通知**: GitHub Releases の新バージョンを自動チェックして通知（ON/OFF 可能）。
- **匿名バッテリー計測データの提供（初期値 ON・いつでも OFF 可能）**: 機種別のバッテリー予測精度を高めるため、匿名統計（機種ID・ポーリングレート・動作モード・言語・アプリ/FW バージョン・学習容量 mAh・平均消費電流 mA・残り時間）のみを送信します。PC名・ユーザー名・シリアル番号・キー入力・カーソル座標などの個人情報は一切送信せず、`設定 → システム` からいつでも OFF にできます。

## 免責事項・ライセンス

本アプリは個人が作成した**非公式ツール**であり、各メーカーとは一切関係ありません。ご利用は自己責任でお願いいたします。  
ライセンスは [MIT License](./LICENSE) です。
