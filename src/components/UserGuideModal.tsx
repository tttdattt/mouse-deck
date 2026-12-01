import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Language, useI18n } from '../i18n';
import { MouseDeviceKind } from '../types/mouse';

export type GuideSectionId = 'overview' | 'mouse' | 'bms' | 'performance' | 'controls';

interface UserGuideModalProps {
  open: boolean;
  deviceKind?: MouseDeviceKind | null;
  onClose: () => void;
  initialSection?: GuideSectionId;
  initialLang?: Language;
}

interface GuideEntry {
  heading: string;
  tag?: string;
  body: string;
  bullets?: string[];
}

interface GuideSectionContent {
  id: GuideSectionId;
  navLabel: string;
  title: string;
  lead: string;
  entries: GuideEntry[];
}

interface GuideLocaleContent {
  modalTitle: string;
  modalSubtitle: string;
  langSwitchAria: string;
  closeAria: string;
  closeButton: string;
  prevButton: string;
  nextButton: string;
  sections: GuideSectionContent[];
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const GUIDE_CONTENT: Record<Language, GuideLocaleContent> = {
  en: {
    modalTitle: 'MOUSE DECK User Guide',
    modalSubtitle: 'App Guide & Per-Mouse Hardware Reference',
    langSwitchAria: 'Guide display language',
    closeAria: 'Close user guide',
    closeButton: 'Close',
    prevButton: 'Previous',
    nextButton: 'Next',
    sections: [
      {
        id: 'overview',
        navLabel: 'App Guide',
        title: 'MOUSE DECK App Guide',
        lead: 'MOUSE DECK is a lightweight unofficial desktop hub for gaming mice with real-time Virtual BMS, customizable Desktop Overlay, and auto-update notifications.',
        entries: [
          {
            heading: 'Supported Mice (Auto-Detected)',
            tag: 'LAMZU MAYA / Attack Shark X11',
            body: 'Automatically detects Original LAMZU MAYA (8K Receiver / Wired) and Attack Shark X11 (PAW3311 2.4GHz / Wired) when plugged in. See the Mouse Guide tab for per-mouse specs and hardware tips.',
          },
          {
            heading: 'Desktop Overlay (Always-on-Top HUD)',
            tag: 'Settings → Desktop Overlay',
            body: 'Place a customizable HUD on any connected monitor using 4-corner presets or the interactive minimap. Arrange tiles freely inside the frame, adjust opacity/scale/colors/border, and toggle Locked (click-through for gaming) vs. Unlocked (click DPI/Hz/Mode/Profile directly, hover Battery for details).',
          },
          {
            heading: 'App Updates & Notifications',
            tag: 'Settings → App Updates',
            body: 'MOUSE DECK checks GitHub Releases for new versions automatically (can be toggled ON/OFF in Settings). You can also check manually and update with one click.',
          },
          {
            heading: 'Language & Guide Access',
            tag: 'English / 日本語',
            body: 'Switch the app interface between English and Japanese anytime in Settings → Language (saved automatically). Reopen this manual from Settings → User Guide.',
          },
        ],
      },
      {
        id: 'mouse',
        navLabel: 'Mouse Guide',
        title: 'Mouse Hardware Guide',
        lead: 'Dedicated specifications, connection modes, and tuning tips for your connected mouse.',
        entries: [],
      },
      {
        id: 'bms',
        navLabel: 'Virtual BMS',
        title: 'Virtual BMS & Battery Diagnostics',
        lead: 'Check remaining runtime and precision battery level right at the top of Home, or open Battery for full Virtual BMS diagnostics, current draw, health, and usage logs.',
        entries: [
          {
            heading: 'Precision Battery Level vs. Device-Reported %',
            tag: 'Home & Battery',
            body: 'Mouse hardware reports battery in coarse integer steps that fluctuate under load. Virtual BMS integrates active, idle, and sleep current draw continuously (coulomb counting) to estimate smooth 0.01% precision between firmware steps.',
          },
          {
            heading: 'Remaining Runtime Forecast',
            tag: 'Short & Long-Term Duty',
            body: 'Estimates both typical mixed-use runtime and continuous active runtime by combining your short-term and long-term mouse activity rates with per-mode power profiles. Durations under 1 hour automatically display in minutes.',
          },
          {
            heading: 'Post-Unplug Voltage Stabilization Guard',
            tag: '45 min Guard',
            body: 'Immediately after unplugging USB charging, Li-Po cell voltage settles downward over time. A 45-minute stabilization guard runs automatically after unplugging so transient voltage sag does not skew capacity learning.',
          },
          {
            heading: 'Sleep Resume & External Charging Auto-Sync',
            tag: 'Auto-Resync',
            body: 'When your PC wakes from sleep or the mouse is charged via a separate wall charger or another PC, Virtual BMS detects the state discontinuity and resynchronizes virtual SoC automatically.',
          },
          {
            heading: 'Battery Health (SOH) & Per-Mode Learning',
            tag: 'Measuring → Calibrated',
            body: 'Tracks effective battery capacity (mAh) and internal resistance (mΩ) across real usage cycles. Health starts as Measuring, moves to Provisional, and locks to Calibrated once enough clean discharge/charge data is collected.',
            bullets: [
              'Per-mode bands (Low/High Hz × Standard/Hyper) learn automatically during normal use.',
              'If SOH estimates drift significantly, you can reset only the SOH learning data at the bottom of Settings.',
            ],
          },
          {
            heading: 'Wired Charge ETA & Target Charge Level',
            tag: '99% Finishing · 50–99% Target',
            body: 'While charging via USB, Virtual BMS forecasts remaining time to 100%. During finishing trickle-charge the display holds at 99% until charging fully completes (100%). Enable Target Charge ETA in Settings to track time to any custom goal (50%–99%).',
          },
        ],
      },
      {
        id: 'performance',
        navLabel: 'Home (DPI & Performance)',
        title: 'Home: DPI, Performance & Sensor',
        lead: 'All sensitivity, polling rate, competitive mode, and sensor tuning controls are unified on the Home tab per profile.',
        entries: [
          {
            heading: 'Wireless 8K vs. Wired 1K Polling',
            tag: '500–8000 Hz / 125–1000 Hz',
            body: 'With the 8K Receiver connected over 2.4GHz Wireless, polling rates from 500 Hz up to 8,000 Hz (0.125 ms interval) are available. Over Wired USB, the mouse operates in 125–1,000 Hz mode. Higher polling rates deliver smoother motion at higher battery draw.',
          },
          {
            heading: 'Hyper Mode & 20K FPS Interlock',
            tag: 'Competitive Modes',
            body: 'Hyper Mode keeps the sensor and MCU in a high-responsiveness competitive state, reducing wake/tracking latency while increasing current draw. 20K FPS unlocks maximum sensor frame scanning and requires Hyper Mode ON — disabling Hyper Mode automatically turns 20K FPS OFF.',
          },
          {
            heading: 'Sensor Tracking & Click Tuning',
            tag: 'Optical Tuning',
            body: 'Adjust sensor tracking and switch filtering to match your pad, grip, and aim preferences:',
            bullets: [
              'LOD (0.7 / 1 / 2 mm): Lift-off height where tracking cuts off when lifting the mouse.',
              'Motion Sync: Aligns sensor frames to USB polling intervals for ultra-consistent spacing (~1 polling cycle delay).',
              'Ripple Control: Smooths high-frequency micro-jitter at very high DPI (> 3200 DPI).',
              'Angle Snapping: Straightens nearly horizontal/vertical strokes (recommended OFF for raw FPS aim).',
              'Debounce (0–15 ms): Filters mechanical switch chatter; lower values reduce click latency.',
              'Angle Tuning (-30° to +30°) & Sleep Timer: Rotates sensor axis to fit grip angle and sets idle sleep timeout.',
            ],
          },
          {
            heading: 'DPI Stages & Independent X / Y',
            tag: '50–30,000 DPI',
            body: 'Configure 1 to 5 active DPI stages in 50-DPI increments with per-stage indicator LED colors. Enable Independent X / Y DPI to set separate horizontal and vertical sensitivities on any stage.',
          },
        ],
      },
      {
        id: 'controls',
        navLabel: 'Buttons, Macros & Tray',
        title: 'Buttons, Macros, Tray & Logs',
        lead: 'Customize every hardware switch, build onboard macros, and monitor live mouse telemetry right from your Windows taskbar.',
        entries: [
          {
            heading: 'Main 5 Buttons & Bottom DPI Switch',
            tag: 'Left-Click Guard',
            body: 'Switch between Top and Bottom mouse diagrams to remap Left, Right, Middle, Forward, and Back across 8 categories (Mouse, Rapid Fire, Keyboard, Media, Shortcut, DPI, Macro, Disable) plus set the bottom button to DPI Cycle, LOD, Polling Rate, or Game Mode. For safety, at least one of the 5 main buttons must always remain Left Click.',
          },
          {
            heading: 'Macro Editor & Delay Modes',
            tag: '30 Onboard Slots',
            body: 'Create up to 30 onboard macros via live keyboard recording or manual Delay / Mouse / Key step insertion. Choose between Recorded Delay (preserves typing rhythm) and Custom Delay (Fixed ms, Minimum / No Delay, or Individual per-step editing). Assign macros with Repeat N Times, Hold to Repeat, or Toggle execution.',
          },
          {
            heading: 'Tray Resident, Taskbar Status & OSD',
            tag: 'Windows Integration',
            body: 'Configure background operation and quick glances in Settings → System & Tray:',
            bullets: [
              'Tray Resident Mode: Closing the window hides MOUSE DECK to the system tray so Virtual BMS keeps tracking continuously.',
              'Taskbar Live Status: Show Battery %, DPI value, Polling Rate (K), and a quick mode cycle control directly in the taskbar area.',
              'In-Game OSD: Displays subtle on-screen notifications when switching DPI stages or competitive modes.',
              'Auto-Start Modes: Launch normally, minimized to taskbar, or silently in the system tray when Windows boots.',
            ],
          },
          {
            heading: 'Usage Telemetry & CSV Log Directory',
            tag: 'Battery Tab',
            body: 'Inspect live session active time, click/scroll counts, movement packets, and per-mode learning updates on the Battery tab. Click Change next to the log path on the Battery tab to select a custom folder for daily CSV telemetry logs.',
          },
        ],
      },
    ],
  },
  ja: {
    modalTitle: 'MOUSE DECK ユーザーガイド',
    modalSubtitle: 'アプリ共通ガイド ＆ マウス別ハードウェア解説',
    langSwitchAria: 'ガイドの表示言語',
    closeAria: 'ユーザーガイドを閉じる',
    closeButton: '閉じる',
    prevButton: '前の項目',
    nextButton: '次の項目',
    sections: [
      {
        id: 'overview',
        navLabel: 'アプリガイド',
        title: 'MOUSE DECK アプリガイド',
        lead: 'MOUSE DECK は、仮想バッテリー管理（BMS）・自由配置デスクトップオーバーレイ・自動更新通知を備えた軽量な非公式マウス管理ハブです。',
        entries: [
          {
            heading: '対応マウス（自動判別）',
            tag: 'LAMZU MAYA / Attack Shark X11',
            body: '初代 LAMZU MAYA（8K レシーバー / 有線）および Attack Shark X11（PAW3311 / 2.4GHz・有線）を接続するだけで自動判別します。機種ごとの仕様や注意点は「マウス別ガイド」タブで確認できます。',
          },
          {
            heading: 'デスクトップオーバーレイ（最前面 HUD）',
            tag: '設定 → デスクトップオーバーレイ',
            body: '好きなモニターの4隅またはミニマップの自由位置にオーバーレイを配置できます。不透明度・サイズ・背景色・文字色・枠線やタイル配置を自由にカスタムでき、固定（クリック透過）と解除（クリック切替＆バッテリーホバー詳細）を切り替えられます。',
          },
          {
            heading: '最新バージョン確認 ＆ アップデート通知',
            tag: '設定 → アプリのアップデート',
            body: 'GitHub Releases から最新バージョンを自動確認し、更新があれば通知します（ON/OFF 可能）。設定画面から手動チェック・ワンクリック更新も行えます。',
          },
          {
            heading: '言語切替とガイドの再表示',
            tag: 'English / 日本語',
            body: 'アプリ本体の表示言語は「設定 → 表示言語（Language）」からいつでも切り替えできます（自動保存）。本マニュアルは「設定 → ユーザーガイド」からいつでも開けます。',
          },
        ],
      },
      {
        id: 'mouse',
        navLabel: 'マウス別ガイド',
        title: 'マウス別ハードウェアガイド',
        lead: '接続中のマウスに合わせた専用スペック・接続仕様・おすすめ設定のガイドです。',
        entries: [],
      },
      {
        id: 'bms',
        navLabel: 'バッテリー診断',
        title: 'Virtual BMS・バッテリー診断',
        lead: 'ホームタブ上部のバッテリー概要で残り時間と精密残量をすぐ確認でき、バッテリータブでは消費電流・寿命（SOH）・使用状況ログまで詳しく確認できます。',
        entries: [
          {
            heading: '精密バッテリー残量と本体表示の違い',
            tag: 'ホーム ＆ バッテリー',
            body: 'マウス本体の残量報告は負荷による電圧変動が大きく粗い整数刻みです。Virtual BMS はアクティブ・アイドル・スリープ時の消費電流を連続積算（クーロン積算）し、本体％の合間を 0.01% 単位で滑らかに推定します。',
          },
          {
            heading: '推定残り駆動時間の予測ロジック',
            tag: '短期・長期の稼働率',
            body: '直近の短期稼働率と普段の長期稼働率にモード別の消費電力モデルを組み合わせ、「普段使いペースの残り時間」と「連続操作ベース予測」を算出します。残り 1 時間未満になると自動的に分表示へ切り替わります。',
          },
          {
            heading: '抜線直後の電圧安定ガード',
            tag: '45 分ガード',
            body: '有線充電ケーブルを抜いた直後は Li-Po バッテリーの電圧が一時的に降下して安定するまで時間がかかります。抜線後 45 分間は自動ガードが働き、過渡的な電圧低下による学習のズレを防ぎます。',
          },
          {
            heading: 'スリープ復帰・外部充電時の自動同期',
            tag: '自動リシンク',
            body: 'PC のスリープ復帰後や、別 PC・充電器などで外部充電を行った場合でも、残量の不連続を自動検出して内部の仮想残量をスムーズに再同期します。',
          },
          {
            heading: 'バッテリー寿命（SOH）と学習状況の見方',
            tag: '計測中 → 確定',
            body: '充放電サイクルを通じて実効容量（mAh）と内部抵抗（mΩ）を自動学習します。初期状態は「計測中」、一定の学習が進むと「暫定」、十分なデータが揃うと「確定」へ移行します。',
            bullets: [
              'モード別学習（低/高 Hz × 通常/競技）は普段使いするだけで自動的に精度が上がります。',
              '寿命推定が大きくズレた場合のみ、設定タブ最下部の「バッテリー寿命の学習リセット」で学習データだけを初期化できます。',
            ],
          },
          {
            heading: '有線充電 ETA と目標残量予測',
            tag: '仕上げ充電 99% · 目標 50〜99%',
            body: '有線充電中は 100% までの残り充電時間を自動予測します。仕上げ充電（トリクル）中は完了まで 99% 表示を保ち、完全満充電で 100% になります。設定タブの「目標充電残量までの時間予測」を ON にすると、任意の目標％（50〜99%）までの残り時間も併せて確認できます。',
          },
        ],
      },
      {
        id: 'performance',
        navLabel: 'ホーム（DPI・性能）',
        title: 'ホーム：DPI・性能・センサー設定',
        lead: 'DPI ステージ、ポーリングレート、競技モード、各種センサー補正はすべてホームタブに集約されており、プロファイルごとに最適化できます。',
        entries: [
          {
            heading: '8K 無線と 1K 有線のポーリングレート',
            tag: '500–8000 Hz / 125–1000 Hz',
            body: '2.4GHz 8K レシーバー接続時は 500〜8,000 Hz（最小 0.125 ms 間隔）、有線 USB 接続時は 125〜1,000 Hz の選択肢に自動適応します。レートが高いほどカーソル追従が滑らかになりますが、バッテリー消費も増加します。',
          },
          {
            heading: 'Hyper Mode と 20K FPS の連動',
            tag: '競技向け・消費電力増',
            body: 'Hyper Mode（競技モード）はセンサーと MCU を低遅延・高応答状態に保ち、競技 FPS での応答性を高めます（バッテリー消費増）。20K FPS はセンサーのフレームレートを最大化する拡張設定で、Hyper Mode が ON のときのみ有効化できます（Hyper Mode を OFF にすると自動連動で OFF になります）。',
          },
          {
            heading: '各種センサー補正・クリック調整',
            tag: 'センサーチューニング',
            body: 'マウスパッドや持ち方に合わせてセンサー特性を微調整できます：',
            bullets: [
              'LOD（0.7 / 1 / 2 mm）：マウスを持ち上げたときにトラッキングが切れる高さ。',
              'Motion Sync：センサー読み取りを USB ポーリング周期に同期し追従を均一化（約 1 周期分の微小遅延）。',
              'Ripple Control：高 DPI（3,200 DPI 超）時の微細なカーソルブレを平滑化。',
              'Angle Snapping：水平・垂直に近い軌跡を直線補正（FPS エイムでは通常 OFF 推奨）。',
              'デバウンス（0〜15 ms）：スイッチのチャタリング（誤ダブルクリック）防止時間。短いほど応答が速くなります。',
              '角度調整（-30°〜+30°）・スリープ時間：手首の傾きに合わせたセンサー軸補正と、無操作時の省電力移行時間。',
            ],
          },
          {
            heading: 'DPI ステージと X / Y 独立設定',
            tag: '50〜30,000 DPI',
            body: '1〜5 段階の DPI ステージを 50 DPI 刻みで設定し、ステージごとに識別カラー（LED 色）を指定できます。「X / Y 軸の個別 DPI 設定」を ON にすると、横軸と縦軸で異なる感度を個別に設定できます。',
          },
        ],
      },
      {
        id: 'controls',
        navLabel: 'ボタン・マクロ・常駐',
        title: 'ボタン・マクロ・常駐・ログ',
        lead: 'ボタン割り当て・オンボードマクロ・Windows タスクトレイ常駐・タスクバー表示までを一元管理できます。',
        entries: [
          {
            heading: 'メイン 5 ボタン＆底面 DPI ボタン',
            tag: '左クリック必須ルール',
            body: 'マウス上面／底面ビューを切り替え、主要 5 ボタンへ 8 カテゴリ（マウス・連射・キーボード・メディア・ショートカット・DPI・マクロ・無効）を自由に割り当てられます。底面ボタンは「DPI 切替 / LOD / ポーリングレート / ゲームモード」から選択可能です。安全保護のため、メイン 5 ボタンのうち最低 1 つは常に「左クリック」である必要があります。',
          },
          {
            heading: 'マクロ記録とディレイモード',
            tag: '最大 30 スロット',
            body: '最大 30 個のオンボードマクロを作成できます。リアルタイム録画または手動での「待機時間 / マウス / キー」追加に対応し、実測ディレイとカスタムディレイ（固定 ms・最小間隔・ステップ個別編集）を切り替え可能です。ボタン割り当て時は「回数指定 / 押下中リピート / トグル」から実行方式を選べます。',
          },
          {
            heading: 'トレイ常駐・タスクバー表示・OSD 通知',
            tag: 'Windows 連携',
            body: '設定タブの「システム ＆ トレイ常駐」からバックグラウンド動作と常時表示を細かく制御できます：',
            bullets: [
              'タスクトレイ常駐モード：ウィンドウを閉じても終了せず裏で監視を続け、Virtual BMS の学習を継続します。',
              'タスクバー常駐ステータス：通知領域にバッテリー残量（%）・DPI 数値・ポーリングレート（K）とモード切替を表示できます。',
              'ゲーム中 OSD 通知：DPI 変更や競技モード切替時に控えめな画面通知を表示します。',
              'Windows 自動起動：通常起動・最小化起動・トレイ起動の 3 パターンから選べます。',
            ],
          },
          {
            heading: '使用状況テレメトリとログ保存先',
            tag: 'バッテリータブ',
            body: 'バッテリータブの「マウスの使用状況」では、セッション稼働時間・クリック／スクロール数・移動パケット数・日次 CSV ログファイルを確認できます。ログ保存先の「変更」ボタンから、任意の保存フォルダへいつでも変更可能です。',
          },
        ],
      },
    ],
  },
};

const MOUSE_GUIDES: Record<'lamzu-maya' | 'attack-shark-x11', Record<Language, GuideEntry[]>> = {
  'lamzu-maya': {
    en: [
      {
        heading: 'Original LAMZU MAYA (OG / 8K Receiver)',
        tag: 'PAW3395 · 300 mAh · 8000 Hz',
        body: 'Verified on the Original LAMZU MAYA (VID 0x37B0 / PID 0x0015 8K Dongle, 0x0011 Wired, 0x0013 1K Dongle). Note: MAYA V2 and MAYA X use different hardware IDs and are currently unverified.',
      },
      {
        heading: 'Wireless 8K & Competitive Modes',
        tag: '500–8000 Hz · Hyper · 20K FPS',
        body: 'Supports up to 8,000 Hz over the 8K Receiver (125–1,000 Hz wired). Hyper Mode reduces wake/tracking latency, and 20K FPS maximizes sensor scan rate (requires Hyper Mode ON).',
      },
      {
        heading: 'Real-Hardware Calibrated Virtual BMS',
        tag: 'V16 Calibrated',
        body: 'Includes real-hardware calibrated 8K RF current (17 mA link) and Li-Po discharge curve knots. Battery Health (SOH) unlocks automatically on 8000 Hz / Hyper / 20K after ~30% cumulative mid-band discharge.',
      },
    ],
    ja: [
      {
        heading: '初代 LAMZU MAYA（無印 / 8K レシーバー）',
        tag: 'PAW3395 · 300 mAh · 最大 8000 Hz',
        body: '初代 LAMZU MAYA（VID 0x37B0 / 8K レシーバー 0x0015・有線 0x0011・1K 0x0013）で実機検証済みです。※ 新型 MAYA V2 / MAYA X は別ハードウェアのため互換性未確認です。',
      },
      {
        heading: '8K ワイヤレス ＆ 競技モード',
        tag: '500–8000 Hz · Hyper · 20K FPS',
        body: '8K レシーバー接続時は最大 8,000 Hz（有線時は最大 1,000 Hz）に対応。Hyper Mode で低遅延化し、20K FPS で最大スキャンレートを有効にできます（Hyper Mode ON が必須）。',
      },
      {
        heading: '実機キャリブレーション済み Virtual BMS',
        tag: 'V16 校正済み',
        body: '実測した 8K 消費電流と Li-Po 放電カーブを組み込んでいます。8000 Hz / Hyper / 20K 環境で中残量帯を合計 30% ほど放電すると、バッテリー健全度（SOH）が自動表示されます。',
      },
    ],
  },
  'attack-shark-x11': {
    en: [
      {
        heading: 'Attack Shark X11 (Standard · PAW3311)',
        tag: 'PAW3311 · 50–22,000 DPI · 1000 Hz',
        body: 'Supports Attack Shark X11 via 2.4GHz Receiver (VID 0x1D57 / PID 0xFA60) and Wired USB-C (PID 0xFA55). Note: Bluetooth mode does not expose the vendor HID control interface — use 2.4GHz or Wired USB for configuration.',
      },
      {
        heading: 'DPI, Polling Rate & Sensor Tuning',
        tag: '125–1000 Hz · 5 Stages',
        body: 'Uses the PAW3311 sensitivity codec (50–22,000 DPI) with per-stage RGB colors, Angle Snapping, Ripple Control, and 125 / 250 / 500 / 1,000 Hz polling rate. Debounce snaps to hardware 2 ms steps (4–50 ms).',
      },
      {
        heading: 'Battery Events & Charging Dock',
        tag: 'Interrupt-IN Live Sync',
        body: 'X11 pushes battery %, charging/full status, and bottom DPI button events over HID Report 0x03 automatically. Close the official Attack Shark driver while using MOUSE DECK to avoid USB HID conflicts.',
      },
    ],
    ja: [
      {
        heading: 'Attack Shark X11（PAW3311 標準モデル）',
        tag: 'PAW3311 · 50–22,000 DPI · 最大 1000 Hz',
        body: 'Attack Shark X11 の 2.4GHz レシーバー（VID 0x1D57 / PID 0xFA60）および有線 USB-C（PID 0xFA55）に対応しています。※ Bluetooth 接続では設定用 HID が使えないため、設定時は 2.4GHz または有線で接続してください。',
      },
      {
        heading: 'DPI・ポーリングレート・センサー設定',
        tag: '125–1000 Hz · 5 ステージ',
        body: 'PAW3311 専用コーデックで 50〜22,000 DPI・ステージ別カラー・アングルスナップ・リップル制御・ポーリングレート（125 / 250 / 500 / 1000 Hz）を直接書き込みます。デバウンスは実機仕様の 2 ms 刻み（4 ms〜）に自動調整されます。',
      },
      {
        heading: 'バッテリー通知と注意点',
        tag: 'リアルタイムイベント受信',
        body: '充電ドック／USB 充電状態や残量％、本体 DPI ボタン切替は HID イベント（0x03）で自動反映されます。通信競合を避けるため、Attack Shark 公式ソフトとは同時に起動しないでください。',
      },
    ],
  },
};

const SECTION_ICONS: Record<GuideSectionId, React.ReactNode> = {
  overview: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="2.5" y="2.5" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.35" />
      <rect x="10" y="2.5" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.35" />
      <rect x="2.5" y="10" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.35" />
      <rect x="10" y="10" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  ),
  mouse: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="4.5" y="2" width="9" height="14" rx="4.5" stroke="currentColor" strokeWidth="1.35" />
      <line x1="9" y1="4.8" x2="9" y2="7.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  ),
  bms: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="1.8" y="4.8" width="12.4" height="8.4" rx="1.6" stroke="currentColor" strokeWidth="1.35" />
      <path d="M16 7.4V10.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M4.6 9H6.5L7.6 7L9.1 11L10.3 9H11.6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  performance: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.35" />
      <path d="M9 5.2V9L11.8 10.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  controls: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="2" y="3" width="14" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.35" />
      <line x1="2.2" y1="11.6" x2="15.8" y2="11.6" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="13.2" cy="13.3" r="0.75" fill="currentColor" />
      <line x1="4.6" y1="13.3" x2="8.2" y2="13.3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  ),
};

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  open,
  deviceKind,
  onClose,
  initialSection = 'overview',
  initialLang,
}) => {
  const { lang: appLang } = useI18n();
  const [guideLang, setGuideLang] = useState<Language>(() => initialLang ?? appLang);
  const [activeSection, setActiveSection] = useState<GuideSectionId>(initialSection);
  const [selectedMouseGuide, setSelectedMouseGuide] = useState<'lamzu-maya' | 'attack-shark-x11'>(
    () => (deviceKind === 'attack-shark-x11' ? 'attack-shark-x11' : 'lamzu-maya')
  );
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setGuideLang(initialLang ?? appLang);
      setActiveSection(initialSection);
      if (deviceKind === 'attack-shark-x11' || deviceKind === 'lamzu-maya') {
        setSelectedMouseGuide(deviceKind);
      }
    }
  }, [open, appLang, initialLang, initialSection, deviceKind]);

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeSection, guideLang]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const locale = GUIDE_CONTENT[guideLang];
  const currentIdx = Math.max(
    0,
    locale.sections.findIndex((s) => s.id === activeSection)
  );
  const rawSection = locale.sections[currentIdx] ?? locale.sections[0];
  const currentSection =
    rawSection.id === 'mouse'
      ? { ...rawSection, entries: MOUSE_GUIDES[selectedMouseGuide][guideLang] }
      : rawSection;
  const prevSection = currentIdx > 0 ? locale.sections[currentIdx - 1] : null;
  const nextSection =
    currentIdx < locale.sections.length - 1 ? locale.sections[currentIdx + 1] : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-guide-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[860px] h-[min(84vh,680px)] bg-[#141417] border border-white/15 shadow-[0_28px_72px_rgba(0,0,0,0.82)] flex flex-col overflow-hidden"
          >
            {/* Top Bar */}
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0 bg-[#141417]">
              <div className="min-w-0">
                <h2
                  id="user-guide-modal-title"
                  className="text-base sm:text-lg font-semibold tracking-tight text-[#F4F4F6] truncate"
                >
                  {locale.modalTitle}
                </h2>
                <p className="text-[11px] font-mono text-[#8E8E96] mt-0.5 truncate">
                  {locale.modalSubtitle}
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {/* Modal-local English / 日本語 toggle */}
                <div
                  role="radiogroup"
                  aria-label={locale.langSwitchAria}
                  className="inline-flex items-center border border-white/15 bg-[#111113] p-0.5"
                >
                  {(
                    [
                      { code: 'en', label: 'English' },
                      { code: 'ja', label: '日本語' },
                    ] as const
                  ).map((option) => {
                    const selected = guideLang === option.code;
                    return (
                      <button
                        key={option.code}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setGuideLang(option.code)}
                        className={`relative px-2.5 py-1 text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                          selected
                            ? 'text-[#111113]'
                            : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {selected && (
                          <motion.span
                            layoutId="guide-lang-segment"
                            transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                            className="absolute inset-0 bg-[#FF5500]"
                            aria-hidden="true"
                          />
                        )}
                        <span className="relative z-10">{option.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Close icon button */}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={locale.closeAria}
                  className="w-8 h-8 border border-white/10 hover:border-white/30 text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.96] flex items-center justify-center transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path
                      d="M2.25 2.25L9.75 9.75M9.75 2.25L2.25 9.75"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="square"
                    />
                  </svg>
                </button>
              </div>
            </div>

            {/* 2-Pane Body: Left Section Navigation + Right Scrollable Reference */}
            <div className="flex-1 min-h-0 flex flex-col md:flex-row">
              {/* Navigation Sidebar (vertical on md+, horizontal tab strip on small screens) */}
              <nav
                aria-label={locale.modalTitle}
                className="md:w-[228px] shrink-0 border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#111113]/65 flex md:flex-col overflow-x-auto md:overflow-y-auto subtle-scrollbar"
              >
                {locale.sections.map((section) => {
                  const isActive = section.id === currentSection.id;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => setActiveSection(section.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative px-5 py-3.5 md:py-4 flex items-center gap-3 text-left text-xs font-medium whitespace-nowrap md:whitespace-normal transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none ${
                        isActive
                          ? 'text-[#F4F4F6] bg-white/[0.03]'
                          : 'text-[#8E8E96] hover:text-[#F4F4F6] hover:bg-white/[0.015]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="user-guide-nav-indicator"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="absolute bottom-0 left-0 right-0 h-[2px] md:top-0 md:bottom-0 md:right-auto md:w-[2px] md:h-auto bg-[#FF5500] pointer-events-none"
                          aria-hidden="true"
                        />
                      )}
                      <span className={isActive ? 'text-[#FF5500]' : 'text-[#8E8E96]'}>
                        {SECTION_ICONS[section.id]}
                      </span>
                      <span className="leading-snug">{section.navLabel}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Scrollable Content Pane */}
              <div
                ref={contentScrollRef}
                className="flex-1 min-h-0 overflow-y-auto subtle-scrollbar px-6 py-6 sm:px-8 sm:py-7"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`${guideLang}-${currentSection.id}`}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                    className="space-y-6 max-w-[65ch]"
                  >
                    <header className="space-y-2 pb-5 border-b border-white/[0.08]">
                      <h3 className="text-lg font-semibold tracking-tight text-[#F4F4F6]">
                        {currentSection.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                        {currentSection.lead}
                      </p>
                      {currentSection.id === 'mouse' && (
                        <div className="pt-2 flex flex-wrap items-center gap-2">
                          {(
                            [
                              { id: 'lamzu-maya', label: 'Original LAMZU MAYA (8K)' },
                              { id: 'attack-shark-x11', label: 'Attack Shark X11' },
                            ] as const
                          ).map((m) => {
                            const active = selectedMouseGuide === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setSelectedMouseGuide(m.id)}
                                className={`px-3 py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                                  active
                                    ? 'border-[#FF5500] bg-[#FF5500]/15 text-[#FF5500]'
                                    : 'border-white/15 text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/30'
                                }`}
                              >
                                {m.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </header>

                    {/* Clean single-level cards separated cleanly (no nested cards) */}
                    <div className="space-y-3.5">
                      {currentSection.entries.map((entry) => (
                        <article
                          key={entry.heading}
                          className="p-4 bg-white/[0.02] border border-white/[0.08] space-y-2"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h4 className="text-sm font-medium text-[#F4F4F6]">
                              {entry.heading}
                            </h4>
                            {entry.tag && (
                              <span className="text-[11px] font-mono tabular-nums text-[#FF5500]">
                                {entry.tag}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-[#C8C8CE] leading-relaxed">
                            {entry.body}
                          </p>

                          {entry.bullets && entry.bullets.length > 0 && (
                            <ul className="pt-1.5 space-y-1.5 border-t border-white/[0.06]">
                              {entry.bullets.map((bullet) => (
                                <li
                                  key={bullet}
                                  className="flex items-start gap-2.5 text-xs text-[#A1A1AA] leading-relaxed"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="mt-[7px] w-1 h-1 bg-[#FF5500] shrink-0"
                                  />
                                  <span>{bullet}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      ))}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {/* Bottom Footer Bar: Section Prev/Next + Close */}
            <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#111113]/70 flex items-center justify-between gap-4 shrink-0 text-xs">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  disabled={!prevSection}
                  onClick={() => prevSection && setActiveSection(prevSection.id)}
                  className="py-1.5 text-[#8E8E96] hover:text-[#F4F4F6] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  ← {prevSection ? prevSection.navLabel : locale.prevButton}
                </button>
                <span aria-hidden="true" className="text-white/15">|</span>
                <button
                  type="button"
                  disabled={!nextSection}
                  onClick={() => nextSection && setActiveSection(nextSection.id)}
                  className="py-1.5 text-[#8E8E96] hover:text-[#F4F4F6] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  {nextSection ? nextSection.navLabel : locale.nextButton} →
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.98] text-[#F4F4F6] font-medium transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
              >
                {locale.closeButton}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
