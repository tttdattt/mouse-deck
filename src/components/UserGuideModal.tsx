import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { DeviceKind } from '../types/mouse';
import { Language, useI18n } from '../i18n';

export type GuideSectionId = 'overview' | 'bms' | 'controls' | 'device' | 'performance';

type CanonicalSectionId = 'overview' | 'bms' | 'controls' | 'device';

interface UserGuideModalProps {
  open: boolean;
  onClose: () => void;
  initialSection?: GuideSectionId;
  initialLang?: Language;
  deviceKind?: DeviceKind;
}

interface GuideEntry {
  heading: string;
  tag?: string;
  body: string;
  bullets?: string[];
}

interface GuideSectionContent {
  id: CanonicalSectionId;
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

function toCanonicalSection(section?: GuideSectionId): CanonicalSectionId {
  if (section === 'bms' || section === 'controls' || section === 'device') {
    return section;
  }
  if (section === 'performance') {
    return 'device';
  }
  return 'overview';
}

function buildGuideContent(lang: Language, deviceKind: DeviceKind): GuideLocaleContent {
  if (lang === 'ja') {
    const isX11 = deviceKind === 'attack-shark-x11';
    const deviceLabel = isX11 ? 'ATTACK SHARK X11' : '初代 LAMZU MAYA';

    const commonSections: GuideSectionContent[] = [
      {
        id: 'overview',
        navLabel: 'アプリ概要',
        title: 'アプリ概要・基本操作',
        lead: `MOUSE DECK は、接続中の ${deviceLabel} を軽量かつ快適に管理できるデスクトップハブです。`,
        entries: [
          {
            heading: '対応マウスの自動判別',
            tag: '初代 LAMZU MAYA / Attack Shark X11',
            body: '初代 LAMZU MAYA（8K レシーバー対応）と Attack Shark X11（PAW3311）の自動判別に対応しています。接続したマウスに応じて操作項目・ポーリングレート選択肢・専用ガイドが自動で切り替わります。',
          },
          {
            heading: '5 タブ構成と統合ホーム画面',
            tag: 'ホーム | ボタン | マクロ | バッテリー | 設定',
            body: '画面は全 5 タブで構成されています。起動直後の「ホーム」タブにバッテリー概要・DPI・ポーリングレート・各種センサー調整を集約し、詳細なバッテリー診断は「バッテリー」、割り当てやマクロは「ボタン」「マクロ」タブで行えます。',
          },
          {
            heading: 'オンボード同期と自動保存',
            tag: 'リアルタイム同期',
            body: '変更した設定は接続中のマウスへ自動で同期され、ヘッダー右上の保存ステータスから同期状態を確認できます。複数プロファイルを切り替えて用途ごとに使い分けられます。',
          },
          {
            heading: '表示言語・ガイド・アップデート',
            tag: '設定 → 一般 / システム',
            body: 'アプリ全体の表示言語とガイド再表示は「設定 → 一般」から操作できます。Git タグ連動のバージョン確認・ワンクリック更新は「設定 → システム」、起動時のアップデート通知は「設定 → 通知」から管理できます。',
          },
        ],
      },
      {
        id: 'bms',
        navLabel: 'バッテリー診断',
        title: 'Virtual BMS・バッテリー診断',
        lead: isX11
          ? '公式スペック＋コミュニティ基準の電力モデルを搭載。ホームタブ上部のバッテリー概要で残り時間と精密残量をすぐ確認でき、バッテリータブでは消費電流・寿命・使用状況ログまで詳しく確認できます。'
          : '実機キャリブレーション済み（V16）の電力モデルを搭載。ホームタブ上部のバッテリー概要で残り時間と精密残量をすぐ確認でき、バッテリータブでは消費電流・寿命・使用状況ログまで詳しく確認できます。',
        entries: [
          {
            heading: '精密バッテリー残量と本体表示の違い',
            tag: isX11
              ? '公式スペック＋コミュニティ基準 · ホーム ＆ バッテリー'
              : '実機校正 V16 · ホーム ＆ バッテリー',
            body: isX11
              ? 'マウス本体の残量報告は負荷による電圧変動が大きく粗い整数刻みです。公式スペック＋コミュニティ基準をベースにした Virtual BMS がアクティブ・アイドル・スリープ時の消費電流を連続積算し、本体％の合間を 0.01% 単位で滑らかに推定します。'
              : 'マウス本体の残量報告は負荷による電圧変動が大きく粗い整数刻みです。実機キャリブレーション済み（V16）の Virtual BMS がアクティブ・アイドル・スリープ時の消費電流を連続積算し、本体％の合間を 0.01% 単位で滑らかに推定します。',
          },
          {
            heading: '推定残り駆動時間の予測ロジック',
            tag: '短期・長期の稼働率',
            body: '直近の短期稼働率と普段の長期稼働率にモード別の消費電力モデルを組み合わせ、「普段使いペースの残り時間」と「連続操作ベース予測」を算出します。残り 1 時間未満になると自動的に分表示へ切り替わります。',
          },
          {
            heading: 'バッテリー寿命と学習リセット',
            tag: '計測中 → 確定',
            body: '充放電サイクルを通じて実効容量と内部抵抗を自動学習します。初期状態は「計測中」、学習が進むと「暫定値」、十分なデータが揃うと「校正済み」へ移行します。推定が大きくずれた場合のみ、「設定 → システム → メンテナンス」から学習データを初期化できます。',
          },
          {
            heading: '充電時間予測・通知・目標充電',
            tag: '設定 → 通知',
            body: '有線充電中は満充電までの残り時間を予測します。「設定 → 通知 → バッテリー通知」を展開すると、低残量通知・満充電通知に加え、任意の目標残量（50〜99%）までの充電時間予測と通知を管理できます。',
          },
          {
            heading: '接続マウスのスペック自動取得 ＆ 機種別学習分離',
            tag: 'オンライン同期 · 機種別自動分離',
            body: '接続中のマウス 1 機種分のスペック定義を自動で取得し、バッテリー残量や残り駆動時間の予測モデルへ反映します（オフライン環境でもアプリ内蔵スペックでそのまま動作）。複数のマウスを繋ぎ替えて使っても、BMS 学習データと充電学習データは機種ごとに自動分離して保存されるため、互いの学習が混ざることはありません。',
          },
          {
            heading: '匿名バッテリーデータの提供',
            tag: '設定 → システム · デフォルト オン',
            body: '機種ごとのバッテリー予測精度を向上させるため、匿名化されたバッテリー統計（機種 ID・ポーリングレート・動作モード（通常 / Hyper / 20K）・学習容量 mAh・平均消費電流 mA・残り時間・FW 版・表示言語（EN / JA））のみを送信します（初期設定はオン）。PC 名・ユーザー名・IP・キー入力などの個人情報は一切送信せず、「設定 → システム」からいつでもオフにできます。',
          },
        ],
      },
      {
        id: 'controls',
        navLabel: 'ボタン・マクロ・オーバーレイ',
        title: 'ボタン・マクロ・トレイ・オーバーレイ',
        lead: 'ボタン割り当て・マクロ編集・タスクバー常駐・デスクトップオーバーレイを一元管理できます。',
        entries: [
          {
            heading: 'ボタン割り当てと左クリック保護',
            tag: 'ボタンタブ',
            body: 'マウス各ボタンへマウス機能・連射・キーボード・メディア・ショートカット・DPI 操作・マクロ・無効を自由に割り当てられます。誤って操作不能にならないよう、主要ボタンのうち最低 1 つは常に左クリックを維持する安全保護が働きます。',
          },
          {
            heading: 'マクロ記録とディレイ制御',
            tag: 'マクロタブ',
            body: '最大 30 スロットのオンボードマクロを録画または手動ステップ追加で作成できます。実測ディレイとカスタムディレイ（固定 ms・最小間隔・個別編集）を切り替え可能です。',
          },
          {
            heading: 'トレイ常駐 ＆ タスクバー表示（クリック透過対応）',
            tag: '設定 → 一般 / 表示',
            body: '「設定 → 一般」のトレイ常駐でウィンドウを閉じても裏で監視を継続でき、「設定 → 表示」のタスクバー表示（マスター ON/OFF ＋ 詳細アコーディオン）からトレイ残量アイコン・バッテリー残量・DPI・ポーリングレートの表示をまとめて管理できます。さらに「クリック操作を無効化（裏へ貫通）」をオンにするとウィジェットが完全固定され、クリックやホバーが裏のタスクバーへそのまま反応します。',
          },
          {
            heading: 'デスクトップオーバーレイ HUD',
            tag: '設定 → 表示',
            body: '画面上にバッテリー・DPI・Hz・モード・プロファイル・接続状態を常時表示できます。詳細設定は折りたたみアコーディオン式で、必要なときだけ開いて編集できます。',
            bullets: [
              'クリック挙動：「固定」はゲームやデスクトップへ完全クリック透過。「解除」はタイルクリックで DPI・Hz・モード・プロファイルを切替でき、バッテリータイルにカーソルを合わせると残り時間・充電予想時間を確認できます。',
              '0px 画面端配置 ＆ ミニマップ位置調整：4 隅プリセット・16:9 ミニマップ上のドラッグ・X/Y スライダー（0%〜100%）で画面端 0px まで隙間なく自由に配置できます。',
              'カスタム配置エディター：各タイルの実寸サイズで枠内の 0px 端まで自由にドラッグ移動でき、枠の四隅ハンドルからサイズ調整可能。「自動配列（重なり防止）」の ON/OFF にも対応しています。',
              '見た目カスタマイズ：不透明度・大きさ・文字色・枠線に加え、「背景色」の ON/OFF トグルで背景をオフにするとタイル背景が透明（背景なし）になります。',
              '余白透過：解除モードでも反応するのはタイル本体のみで、周囲の余白は常にデスクトップへクリック透過します。',
            ],
          },
        ],
      },
    ];

    const deviceSection: GuideSectionContent = isX11
      ? {
          id: 'device',
          navLabel: 'ATTACK SHARK X11',
          title: 'ATTACK SHARK X11 専用ガイド',
          lead: '接続中の ATTACK SHARK X11 のハードウェア仕様に合わせた接続・センサー・充電ドック運用ガイドです。',
          entries: [
            {
              heading: '2.4GHz 無線 ＆ 有線 USB 接続',
              tag: '最大 1,000 Hz',
              body: '付属 2.4GHz レシーバーによる低遅延ワイヤレス接続と、USB-C 有線接続（充電同時動作）に対応します。USB ケーブルを接続すると自動的に有線モードへ切り替わり、充電状態の計測が始まります。',
            },
            {
              heading: 'PAW3311 光学センサー ＆ DPI ステージ',
              tag: '最大 22,000 DPI',
              body: 'ホームタブから DPI ステージ数・各ステージの感度・識別 LED カラーを設定できます。ゲーム用途や作業用途に合わせて複数ステージを登録しておくと、マウス側の DPI ボタンから素早く切り替えられます。',
            },
            {
              heading: 'ポーリングレート・デバウンス・スリープ時間',
              tag: '省電力 ＆ 応答性バランス',
              body: '125 / 250 / 500 / 1,000 Hz からポーリングレートを選択できます。競技用途では 1,000 Hz 推奨、バッテリー持ちを重視する日常作業では 500 Hz 以下と短めのスリープ時間設定が効果的です。',
            },
            {
              heading: 'マグネット充電ドック ＆ バッテリー運用',
              tag: 'ドック充電対応',
              body: '使用後にマグネット充電ドックへ置くだけで手軽に充電できます。外付けドック充電後でも Virtual BMS が残量変化を検知して自動で仮想残量を再同期します。',
            },
          ],
        }
      : {
          id: 'device',
          navLabel: '初代 LAMZU MAYA',
          title: '初代 LAMZU MAYA 専用ガイド',
          lead: '接続中の初代 LAMZU MAYA / 8K レシーバーのハードウェア仕様に合わせた性能・センサー・底面ボタンガイドです。',
          entries: [
            {
              heading: '2.4GHz 8K レシーバー ＆ 有線 1K モード',
              tag: '500–8,000 Hz / 125–1,000 Hz',
              body: '初代 LAMZU MAYA 8K レシーバー接続時は 500〜8,000 Hz（最小 0.125 ms 間隔）の超低遅延ポーリングに対応します。USB 有線接続時は自動的に 125〜1,000 Hz モード（充電同時動作）へ切り替わります。',
            },
            {
              heading: 'Hyper Mode ＆ 20K FPS 連動',
              tag: 'PAW3950 競技モード',
              body: 'Hyper Mode はセンサーと無線 MCU を常時最高クロックで駆動して遅延を最小化します。20K FPS トラッキングモードはセンサーのスキャンレートを 20,000 FPS に固定する拡張設定で、Hyper Mode がオンのときのみ有効化できます（Hyper Mode オフ時は自動連動でオフになります）。',
            },
            {
              heading: 'PAW3950 センサーチューニング ＆ DPI',
              tag: '50〜30,000 DPI · LOD 0.7 / 1 / 2mm',
              body: '1〜5 段階の DPI ステージ（50 DPI 刻み・X/Y 軸個別設定対応）と、各種センサー補正をホームタブでプロファイルごとに調整できます。',
              bullets: [
                'LOD（0.7 / 1 / 2 mm）：マウスを持ち上げたときにトラッキングが切れる検知高度。',
                'Motion Sync：センサー読み取りを USB ポーリング周期へ同期して追従間隔を均一化。',
                'Ripple Control / Angle Snapping / 角度調整（-30°〜+30°） / デバウンス（0〜15 ms）。',
              ],
            },
            {
              heading: '底面 DPI スイッチ ＆ オンボード 3 プロファイル',
              tag: '上面 5 ボタン ＋ 底面スイッチ',
              body: 'ボタンタブの「底面」ビューから、底面物理スイッチの機能を DPI 順送り・LOD 切替・ポーリングレート切替・競技モード切替のいずれかに割り当てられます。すべての設定は本体オンボードの 3 プロファイルへ保存されます。',
            },
          ],
        };

    return {
      modalTitle: 'MOUSE DECK ユーザーガイド',
      modalSubtitle: `アプリ共通ガイド ＆ ${deviceLabel} 専用リファレンス`,
      langSwitchAria: 'ガイドの表示言語',
      closeAria: 'ユーザーガイドを閉じる',
      closeButton: '閉じる',
      prevButton: '前の項目',
      nextButton: '次の項目',
      sections: [...commonSections, deviceSection],
    };
  }

  // English content
  const isX11 = deviceKind === 'attack-shark-x11';
  const deviceLabel = isX11 ? 'ATTACK SHARK X11' : 'Original LAMZU MAYA';

  const commonSections: GuideSectionContent[] = [
    {
      id: 'overview',
      navLabel: 'App Overview',
      title: 'App Overview & Setup',
      lead: `MOUSE DECK is a lightweight desktop hub tailored for managing your connected ${deviceLabel} mouse.`,
      entries: [
        {
          heading: 'Automatic Mouse Detection',
          tag: 'Original LAMZU MAYA / Attack Shark X11',
          body: 'Automatically detects Original LAMZU MAYA (8K Receiver) and Attack Shark X11 (PAW3311), tailoring polling options, sensor controls, and this dedicated hardware guide to your connected mouse.',
        },
        {
          heading: '5-Tab Layout & Unified Home',
          tag: 'Home | Buttons | Macros | Battery | Settings',
          body: 'Controls are organized across 5 focused tabs. Home combines your Battery Overview, DPI stages, Polling Rate, and sensor tuning in one view, while deep battery analytics live in Battery and remapping/macros live in Buttons & Macros.',
        },
        {
          heading: 'Automatic Onboard Sync',
          tag: 'Live Sync',
          body: 'Changes synchronize automatically to your mouse onboard memory. You can verify live sync status from the top-right header indicator and switch between saved profiles anytime.',
        },
        {
          heading: 'Language, Guides & Updates',
          tag: 'Settings → General / System',
          body: 'Switch between English and Japanese or reopen Guides under Settings → General. Check for Git tag-synced releases and install one-click updates under Settings → System, and manage update notifications under Settings → Notifications.',
        },
      ],
    },
    {
      id: 'bms',
      navLabel: 'Virtual BMS',
      title: 'Virtual BMS & Battery Diagnostics',
      lead: isX11
        ? 'Powered by an official specs + community baseline discharge model. Monitor remaining runtime and precision battery level right at the top of Home, or open Battery for power draw, health, and usage telemetry.'
        : 'Powered by a hardware-calibrated (V16) discharge model. Monitor remaining runtime and precision battery level right at the top of Home, or open Battery for power draw, health, and usage telemetry.',
      entries: [
        {
          heading: 'Precision Battery Level vs. Hardware %',
          tag: isX11
            ? 'Official Spec + Community Baseline · Home & Battery'
            : 'Calibrated V16 · Home & Battery',
          body: isX11
            ? 'Hardware battery reports jump in coarse 1% steps under load. Built on official specs and community baseline data, Virtual BMS continuously integrates active, idle, and sleep current draw to estimate smooth 0.01% precision between hardware steps.'
            : 'Hardware battery reports jump in coarse 1% steps under load. Our hardware-calibrated (V16) Virtual BMS continuously integrates active, idle, and sleep current draw to estimate smooth 0.01% precision between hardware steps.',
        },
        {
          heading: 'Remaining Runtime Forecast',
          tag: 'Short & Long-Term Duty',
          body: 'Combines your short-term and long-term activity rates with per-mode power models to forecast both typical mixed-use runtime and continuous active runtime. Durations under 1 hour display in minutes.',
        },
        {
          heading: 'Battery Health & Learning Reset',
          tag: 'Measuring → Calibrated',
          body: 'Tracks effective capacity and internal resistance across charge cycles, progressing from Measuring to Provisional and Calibrated. If estimates ever drift, reset only the learning data under Settings → System → Maintenance.',
        },
        {
          heading: 'Wired Charge ETA, Alerts & Target Charge',
          tag: 'Settings → Notifications',
          body: 'While charging via USB, Virtual BMS forecasts remaining time to full charge. Expand Battery Notifications under Settings → Notifications to configure Low Battery, Full Charge, and custom Target Charge (50%–99%) alerts and ETA.',
        },
        {
          heading: 'Automatic Mouse Spec Sync & Per-Model Learning Isolation',
          tag: 'Online Sync · Isolated per Model',
          body: 'Automatically retrieves the hardware spec definition for your currently connected mouse model and applies it to battery and runtime forecasts (seamlessly falling back to built-in specs when offline). Even when switching between multiple mice, both BMS discharge learning and charge learning data are stored separately per mouse model so calibration never mixes.',
        },
        {
          heading: 'Anonymous Battery Telemetry',
          tag: 'Settings → System · On by Default',
          body: 'Enabled by default to improve per-model battery prediction accuracy by sharing only anonymous battery statistics (model ID, polling rate, operating mode (Standard / Hyper / 20K), learned capacity in mAh, average current draw in mA, remaining runtime, firmware version, and display language (EN / JA)). Zero personal data (no PC name, username, IP address, or keystrokes) is ever sent, and you can turn it off anytime under Settings → System.',
        },
      ],
    },
    {
      id: 'controls',
      navLabel: 'Controls & Overlay',
      title: 'Buttons, Macros, Tray & Overlay',
      lead: 'Customize hardware switches, record onboard macros, and display live telemetry via the Windows taskbar or Desktop Overlay.',
      entries: [
        {
          heading: 'Button Remapping & Left-Click Guard',
          tag: 'Buttons Tab',
          body: 'Remap buttons across Mouse, Rapid Fire, Keyboard, Media, Shortcut, DPI, Macro, and Disable categories. To prevent lockout, at least one main button must always remain assigned to Left Click.',
        },
        {
          heading: 'Macro Editor & Delay Modes',
          tag: '30 Onboard Slots',
          body: 'Build up to 30 macros with real-time recording or manual Delay, Mouse, and Keyboard steps. Switch between Recorded Delay and Custom Delay (Fixed, Minimum, or Individual per-step timing).',
        },
        {
          heading: 'Tray Resident & Taskbar Display (Click-Through Lock)',
          tag: 'Settings → General / Display',
          body: 'Keep battery tracking active in the system tray under Settings → General. Under Settings → Display, toggle Taskbar Display and expand its accordion to manage the Tray Battery Icon alongside Battery Level, DPI, and Polling Rate items. Turn on Click-Through (Lock Taskbar Widget) to lock the widget in place so clicks and hover pass directly through to the taskbar behind it.',
        },
        {
          heading: 'Desktop Overlay HUD',
          tag: 'Settings → Display',
          body: 'Pin live Battery, DPI, Hz, Mode, Profile, and Connection tiles directly on any monitor. Detailed controls stay neatly tucked inside a collapsible accordion until needed.',
          bullets: [
            'Click Behavior: Locked passes all clicks through to games and desktop. Unlocked lets you click tiles to cycle settings and hover Battery for runtime & charge ETA details.',
            'Flush 0px Edge Positioning & Minimap: Place the overlay right up to true 0px screen edges using 4-corner presets, interactive 16:9 minimap dragging, or 0%–100% X/Y sliders.',
            'Custom Layout Editor: Drag compact, true-sized tiles freely right up to 0px frame edges and resize from all 4 corners. Toggle Auto-Arrange ON/OFF to automatically prevent tile overlaps.',
            'Appearance & Transparent Background: Adjust opacity, scale, text color, and borders, or switch Background OFF to render tiles with a transparent background.',
            'Tight Live Hit-Testing: Even in Unlocked mode, only the tiles themselves capture clicks — all surrounding space stays click-through to the desktop.',
          ],
        },
      ],
    },
  ];

  const deviceSection: GuideSectionContent = isX11
    ? {
        id: 'device',
        navLabel: 'ATTACK SHARK X11',
        title: 'ATTACK SHARK X11 Hardware Guide',
        lead: 'Dedicated reference for your connected ATTACK SHARK X11 wireless mouse, sensor settings, and magnetic charging dock.',
        entries: [
          {
            heading: '2.4GHz Wireless & Wired USB Connection',
            tag: 'Up to 1,000 Hz',
            body: 'Supports low-latency 2.4GHz wireless via the bundled receiver and USB-C wired operation with simultaneous charging. Plugging in the USB cable automatically switches to Wired mode and starts charge estimation.',
          },
          {
            heading: 'PAW3311 Optical Sensor & DPI Stages',
            tag: 'Up to 22,000 DPI',
            body: 'Configure active DPI stages, per-stage sensitivity values, and indicator colors directly on the Home tab so you can cycle smoothly between desktop work and gaming sensitivity.',
          },
          {
            heading: 'Polling Rate, Debounce & Sleep Timer',
            tag: 'Latency vs. Battery Life',
            body: 'Choose between 125, 250, 500, and 1,000 Hz polling rates. Use 1,000 Hz for competitive responsiveness or 500 Hz with a shorter sleep timeout to maximize multi-day wireless battery endurance.',
          },
          {
            heading: 'Magnetic Charging Dock & Battery Sync',
            tag: 'Dock Charging',
            body: 'Set the mouse on its magnetic charging dock between sessions to top up effortlessly. When lifted off the dock, Virtual BMS detects the state jump and resynchronizes virtual battery level automatically.',
          },
        ],
      }
    : {
        id: 'device',
        navLabel: 'Original LAMZU MAYA',
        title: 'Original LAMZU MAYA Hardware Guide',
        lead: 'Dedicated reference for your connected Original LAMZU MAYA mouse and 8K Receiver.',
        entries: [
          {
            heading: '2.4GHz 8K Receiver & Wired 1K Mode',
            tag: '500–8,000 Hz / 125–1,000 Hz',
            body: 'Over 2.4GHz with the Original LAMZU MAYA 8K Receiver, select polling rates from 500 Hz up to 8,000 Hz (0.125 ms interval). Over Wired USB, the mouse operates in 125–1,000 Hz mode with charging active.',
          },
          {
            heading: 'Hyper Mode & 20K FPS Interlock',
            tag: 'PAW3950 Competitive Modes',
            body: 'Hyper Mode locks the sensor and wireless MCU at peak clock for minimal latency at higher battery draw. 20K FPS locks sensor scanning at 20,000 FPS and requires Hyper Mode ON — disabling Hyper Mode turns 20K FPS off automatically.',
          },
          {
            heading: 'PAW3950 Sensor Tuning & DPI Stages',
            tag: '50–30,000 DPI · LOD 0.7 / 1 / 2mm',
            body: 'Configure 1–5 onboard DPI stages in 50-DPI increments (including independent X / Y sensitivity) alongside fine tracking parameters on the Home tab:',
            bullets: [
              'LOD (0.7 / 1 / 2 mm): Lift-off height where tracking cuts off when repositioning.',
              'Motion Sync: Aligns optical sensor reads to USB polling intervals for uniform spacing.',
              'Ripple Control, Angle Snapping, Angle Tuning (-30° to +30°), and Debounce (0–15 ms).',
            ],
          },
          {
            heading: 'Bottom DPI Switch & 3 Onboard Profiles',
            tag: 'Top 5 Buttons + Underside Switch',
            body: 'Switch to the Bottom view in the Buttons tab to assign the physical underside switch to DPI Cycle, LOD Toggle, Polling Rate, or Hyper Mode. All settings persist across 3 onboard hardware profiles.',
          },
        ],
      };

  return {
    modalTitle: 'MOUSE DECK User Guide',
    modalSubtitle: `App Guide & ${deviceLabel} Reference`,
    langSwitchAria: 'Guide display language',
    closeAria: 'Close user guide',
    closeButton: 'Close',
    prevButton: 'Previous',
    nextButton: 'Next',
    sections: [...commonSections, deviceSection],
  };
}

const SECTION_ICONS: Record<CanonicalSectionId, React.ReactNode> = {
  overview: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="2.5" y="3" width="13" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.35" />
      <line x1="2.5" y1="6.8" x2="15.5" y2="6.8" stroke="currentColor" strokeWidth="1.2" />
      <line x1="5.5" y1="10.2" x2="12.5" y2="10.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  ),
  bms: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="1.8" y="4.8" width="12.4" height="8.4" rx="1.6" stroke="currentColor" strokeWidth="1.35" />
      <path d="M16 7.4V10.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M4.6 9H6.5L7.6 7L9.1 11L10.3 9H11.6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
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
  device: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="4.5" y="2" width="9" height="14" rx="4.5" stroke="currentColor" strokeWidth="1.35" />
      <line x1="9" y1="4.8" x2="9" y2="7.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  ),
};

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  open,
  onClose,
  initialSection = 'overview',
  initialLang,
  deviceKind = 'lamzu-maya',
}) => {
  const { lang: appLang } = useI18n();
  const [guideLang, setGuideLang] = useState<Language>(() => initialLang ?? appLang);
  const [activeSection, setActiveSection] = useState<CanonicalSectionId>(() =>
    toCanonicalSection(initialSection)
  );
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setGuideLang(initialLang ?? appLang);
      setActiveSection(toCanonicalSection(initialSection));
    }
  }, [open, appLang, initialLang, initialSection]);

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeSection, guideLang, deviceKind]);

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

  const locale = buildGuideContent(guideLang, deviceKind);
  const currentIdx = Math.max(
    0,
    locale.sections.findIndex((s) => s.id === activeSection)
  );
  const currentSection = locale.sections[currentIdx] ?? locale.sections[0];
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
          data-device-kind={deviceKind}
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

              <div
                ref={contentScrollRef}
                className="flex-1 min-h-0 overflow-y-auto subtle-scrollbar px-6 py-6 sm:px-8 sm:py-7"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`${guideLang}-${deviceKind}-${currentSection.id}`}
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
                    </header>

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
