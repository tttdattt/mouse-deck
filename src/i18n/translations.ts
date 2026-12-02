export type Language = 'ja' | 'en';

export interface Translations {
  common: {
    on: string;
    off: string;
    active: string;
    cancel: string;
    close: string;
    change: string;
    delete: string;
    add: string;
    execute: string;
    measuring: string;
    measuringEllipsis: string;
    selected: string;
    unsupported: string;
    times: string;
    sec: string;
  };
  app: {
    loadingTitle: string;
    loadingSub: string;
    disconnectedTitle: string;
    disconnectedSub: string;
    simulateReconnectTitle: string;
  };
  header: {
    navAriaLabel: string;
    tabs: {
      Home: string;
      Battery: string;
      Buttons: string;
      Macro: string;
      Settings: string;
    };
    connection: {
      wireless: string;
      wired: string;
      ariaPrefix: string;
    };
    battery: {
      charging: string;
      discharging: string;
      ariaPrefix: string;
      tooltipRemaining: (rem: string, active: string, draw: string, health: string) => string;
      provisionalSuffix: string;
    };
    saveStatus: {
      saved: string;
      saving: string;
      error: string;
      ariaPrefix: string;
    };
    profile: {
      label: (id: number) => string;
      menuAriaLabel: string;
      listAriaLabel: string;
    };
    langSwitchAriaLabel: string;
    simulateDongleTitle: string;
  };
  home: {
    batteryOverview: string;
    batteryDetailsLink: string;
    chargeTimeToFull: string;
    activeContinuous: string;
    hardwareReported: string;
    dpiSectionTitle: string;
    stageColorLabel: string;
    performanceSectionTitle: string;
    fineSensorTuning: string;
  };
  dpi: {
    activeSensitivity: string;
    stageLabel: (num: number) => string;
    stageColorTitle: (color: string) => string;
    xAxis: string;
    yAxis: string;
    stageCountTitle: string;
    stageCountAria: string;
    stageCountOptionAria: (count: number) => string;
    xyIndependentTitle: string;
    xyIndependentOn: string;
    xyIndependentOff: string;
    inUse: string;
    sliderAria: (stageNum: number, axis?: 'x' | 'y') => string;
    inputAria: (stageNum: number, axis?: 'x' | 'y') => string;
    stepDownAria: (stageNum: number, axis?: 'y') => string;
    stepUpAria: (stageNum: number, axis?: 'y') => string;
    colorPresetAria: (stageNum: number, color: string) => string;
    customColorAria: (stageNum: number) => string;
    help: {
      stageCount: string;
      xyIndependent: string;
    };
  };
  performance: {
    pollingRate: string;
    pollingRateAria: string;
    wireless8kMode: string;
    wireless24gMode: string;
    wired1kMode: string;
    lod: string;
    lodSub: string;
    lodAria: string;
    debounce: string;
    debounceAria: string;
    angleTune: string;
    angleTuneAria: string;
    resetToZero: string;
    sleepTime: string;
    sleepTimeAria: string;
    sleepLabels: {
      '10s': string;
      '30s': string;
      '1min': string;
      '5min': string;
      '10min': string;
      '30min': string;
    };
    sensorSectionKicker: string;
    sensorSectionTitle: string;
    hyperMode: string;
    hyperModeActive: string;
    fps20k: string;
    fps20kAvailable: string;
    fps20kRequiresHyper: string;
    motionSync: string;
    angleSnap: string;
    rippleControl: string;
    hyperDialog: {
      kicker: string;
      title: string;
      body: string;
      confirm: string;
    };
    help: {
      pollingRate: string;
      lod: string;
      debounce: string;
      angleTune: string;
      sleepTime: string;
      sensorSection: string;
      hyperMode: string;
      fps20k: string;
      motionSync: string;
      angleSnap: string;
      rippleControl: string;
    };
  };
  battery: {
    sectionDiagnostics: string;
    accuracyLabel: string;
    confidence: {
      Low: string;
      Calibrating: string;
      Locked: string;
      Unknown: string;
    };
    unplugGuard: (sec: number) => string;
    remainingRuntime: string;
    rawPrediction: string;
    remainingChargeTime: string;
    chargeDone: string;
    chargeFinishingSoon: string;
    chargePaused: string;
    chargeTargetReached: (pct: number) => string;
    chargeTargetUntil: (pct: number, time: string) => string;
    chargeFullSub: string;
    precisionBattery: string;
    deviceReported: string;
    realtimeDraw: string;
    powerState: string;
    averageDraw: string;
    batteryHealth: string;
    sohStatus: {
      Calibrated: string;
      Provisional: string;
      Uncalibrated: string;
    };
    effectiveCapacity: string;
    internalResistance: string;
    sectionUsage: string;
    todayLog: string;
    logDir: string;
    activityRate: string;
    shortTerm: string;
    longTerm: string;
    sessionActiveTime: string;
    clicksAndScrolls: (clicks: string, scrolls: string) => string;
    packetsLabel: string;
    movementCounts: string;
    currentPollingRate: string;
    pollingModeTag: {
      fps20k: string;
      hyper: string;
      normal: string;
    };
    idleAndSleep: (idle: string, sleepPct: string) => string;
    perModeLearning: string;
    learningEmpty: string;
    bandLabels: Record<string, string>;
    bandInUse: string;
    bandCapacity: string;
    bandTraffic: string;
    bandUpdates: (count: string) => string;
    sectionNotifications: string;
    lowBatteryNotify: string;
    lowBatteryThreshold: string;
    lowBatteryThresholdAria: string;
    fullBatteryNotify: string;
    help: {
      virtualBms: string;
      confidenceLow: string;
      confidenceCalibrating: string;
      confidenceLocked: string;
      confidenceUnknown: string;
      accuracy: string;
      remainingRuntime: string;
      remainingChargeTime: string;
      precisionBattery: string;
      realtimeDraw: string;
      batteryHealth: string;
      mouseUsage: string;
      activityRate: string;
      perModeLearning: string;
      lowBatteryNotify: string;
      fullBatteryNotify: string;
    };
  };
  buttons: {
    mouseViewSwitch: string;
    topSideTab: string;
    bottomSideTab: string;
    topSvgAria: string;
    bottomSvgAria: string;
    svgLabels: {
      btnLeft: string;
      btnRight: string;
      btnMiddle: string;
      btnForward: string;
      btnBack: string;
      btnDPI: string;
    };
    listHeader: string;
    leftClickRequiredError: string;
    mainButtons: Record<
      'btnLeft' | 'btnRight' | 'btnMiddle' | 'btnForward' | 'btnBack',
      { name: string; sub: string }
    >;
    bottomBadge: string;
    bottomDpiName: string;
    bottomDpiSub: string;
    bottomDpiPanelTitle: string;
    bottomDpiPanelSub: string;
    bottomDpiOptions: Record<
      'DPILoop' | 'LOD' | 'PollingRate' | 'GameMode',
      { label: string; desc: string }
    >;
    assignPanelTitle: (buttonName: string) => string;
    categoryPrefix: string;
    categories: Record<
      'Mouse' | 'XClick' | 'Keyboard' | 'Media' | 'ShortCut' | 'DPI' | 'Macro' | 'Disable',
      string
    >;
    mouseFuncs: Record<
      'LeftClick' | 'RightClick' | 'MiddleClick' | 'Forward' | 'Back' | 'ScrollUp' | 'ScrollDown',
      string
    >;
    mediaFuncs: Record<
      'PlayPause' | 'Stop' | 'NextTrack' | 'PrevTrack' | 'VolumeUp' | 'VolumeDown' | 'Mute',
      string
    >;
    shortcutFuncs: Record<
      'Calculator' | 'MyComputer' | 'Browser' | 'Mail' | 'Search' | 'ShowDesktop',
      string
    >;
    dpiOps: Record<'DPILoop' | 'DPIUp' | 'DPIDown' | 'DPILock', string>;
    summary: {
      xClick: (count: number, intervalMs: number) => string;
      keyboard: (combo: string) => string;
      media: (label: string) => string;
      shortcut: (label: string) => string;
      dpiLock: (dpi: number) => string;
      macroDefaultName: (slotId: number) => string;
      macroHold: string;
      macroToggle: string;
      macroCount: (count: number) => string;
      disabled: string;
    };
    xClickCount: string;
    xClickInterval: string;
    modifiersLabel: string;
    assignedKeyLabel: string;
    dpiLockValueLabel: (maxDpi: number) => string;
    macroSlotSelectLabel: string;
    macroSlotSelectAria: string;
    macroSlotOption: (paddedId: string, name: string, created: boolean, count: number) => string;
    macroExecModeLabel: string;
    macroExecModes: {
      Count: string;
      Hold: string;
      Toggle: string;
    };
    macroRepeatLabel: string;
    disabledNotice: string;
    help: {
      safetyConstraint: string;
      bottomDpi: string;
      xClick: string;
      macroExecMode: string;
    };
  };
  macro: {
    slotListHeader: string;
    registeredCount: (count: number) => string;
    stepsShort: (count: number) => string;
    emptySlot: string;
    slotMeta: (paddedId: string, created: boolean) => string;
    defaultMacroName: (slotId: number) => string;
    macroNameAria: string;
    createNew: string;
    startRecord: string;
    stopRecord: string;
    clearAll: string;
    deleteSlot: string;
    delayModeTitle: string;
    delayModes: {
      RecordDelay: string;
      CustomDelay: string;
    };
    customSubModes: {
      Fixed: string;
      Minimum: string;
      Individual: string;
    };
    fixedDelayLabel: string;
    fixedDelayAria: string;
    manualInsertTitle: string;
    manualDelayLabel: string;
    manualDelayAria: string;
    manualMouseLabel: string;
    manualMouseBtnAria: string;
    manualMouseActionAria: string;
    manualKbLabel: string;
    manualKbKeyAria: string;
    manualKbActionAria: string;
    mouseKeys: Record<string, string>;
    actions: {
      Click: string;
      Down: string;
      Up: string;
    };
    actionsShort: {
      Click: string;
      Down: string;
      Up: string;
    };
    eventListTitle: (count: number) => string;
    recordingNow: string;
    emptyEvents: string;
    eventType: {
      Delay: string;
      MouseKey: string;
      KeyboardKey: string;
    };
    stepDelayAria: (stepNum: number) => string;
    moveUpAria: (stepNum: number) => string;
    moveDownAria: (stepNum: number) => string;
    removeStepAria: (stepNum: number) => string;
    clearDialog: {
      kicker: string;
      title: string;
      body: (paddedId: string, name: string, count: number) => string;
      confirm: string;
    };
    deleteDialog: {
      kicker: string;
      title: string;
      body: (paddedId: string, name: string) => string;
      confirm: string;
    };
    help: {
      delayMode: string;
      customFixed: string;
      customMinimum: string;
      customIndividual: string;
      manualInsert: string;
    };
  };
  settings: {
    sectionGeneral: string;
    sectionDisplay: string;
    sectionNotifications: string;
    sectionSystem: string;
    languageTitle: string;
    languageJa: string;
    languageEn: string;
    guidesTitle: string;
    quickGuideButton: string;
    userGuideButton: string;
    trayResidentTitle: string;
    autoStartTitle: string;
    autoStartDisabledHint: string;
    autoStartModeNormal: string;
    autoStartTrayTitle: string;
    autoStartMinimizedTitle: string;
    taskbarDisplayTitle: string;
    taskbarDisabledHint: string;
    taskbarActiveSummary: (count: number) => string;
    trayBatteryIconTitle: string;
    taskbarItems: {
      taskbarShowBattery: string;
      taskbarShowDpi: string;
      taskbarShowPolling: string;
    };
    taskbarClickThroughTitle: string;
    taskbarClickThroughDesc: string;
    batteryNotificationsTitle: string;
    batteryNotifySummaryOff: string;
    batteryNotifySummaryLow: (pct: number) => string;
    batteryNotifySummaryFull: string;
    batteryNotifySummaryTarget: (pct: number) => string;
    lowBatteryNotifyTitle: string;
    lowBatteryThresholdLabel: string;
    lowBatteryThresholdAria: string;
    fullBatteryNotifyTitle: string;
    chargeTargetTitle: string;
    chargeTargetValueLabel: string;
    chargeTargetSliderAria: string;
    appUpdateNotifyTitle: string;
    appUpdateTitle: string;
    appUpdateVersion: (version: string) => string;
    appUpdateCheckButton: string;
    appUpdateChecking: string;
    appUpdateUpToDate: string;
    appUpdateCheckedAt: (time: string) => string;
    appUpdateAvailable: (version: string) => string;
    appUpdateNewAvailable: string;
    appUpdateReleaseNotesOpen: string;
    appUpdateReleaseNotesClose: string;
    appUpdateInstallButton: string;
    appUpdateInstalling: string;
    appUpdateDone: string;
    appUpdateError: string;
    telemetryOptInTitle: string;
    deviceInfoTitle: string;
    mouseFwTitle: string;
    wiredConnected: string;
    wiredDisconnected: string;
    simulateWiredTitle: string;
    dongleFwTitle: string;
    dongleConnected: string;
    dongleDisconnected: string;
    simulateDongleTitle: string;
    maintenanceTitle: string;
    sohResetTitle: string;
    sohResetDone: string;
    sohResetError: string;
    sohResetConfirmPrompt: string;
    sohResetButton: string;
    sohResetting: string;
    factoryResetTitle: string;
    factoryResetButton: string;
    accordionOpen: string;
    accordionClose: string;
    resetDialog: {
      kicker: string;
      title: string;
      body: string;
      confirm: string;
    };
    help: {
      trayResident: string;
      trayBatteryIcon: string;
      taskbarSettings: string;
      chargeTarget: string;
      telemetryOptIn: string;
      sohReset: string;
      factoryReset: string;
    };
  };
  overlay: {
    sectionTitle: string;
    enableTitle: string;
    detailsOpen: string;
    detailsClose: string;
    detailsDisabledHint: string;
    activeTilesSummary: (count: number) => string;
    clickBehaviorTitle: string;
    clickBehaviorHelp: string;
    lockedLabel: string;
    unlockedLabel: string;
    monitorTitle: string;
    monitorAria: string;
    primaryBadge: string;
    positionTitle: string;
    anchors: {
      'top-left': string;
      'top-right': string;
      'bottom-left': string;
      'bottom-right': string;
      custom: string;
    };
    minimapAria: string;
    minimapHint: string;
    posXLabel: string;
    posYLabel: string;
    appearanceTitle: string;
    opacityLabel: string;
    scaleLabel: string;
    bgColorLabel: string;
    showBackgroundHelp: string;
    bgColorPickerAria: string;
    bgColorHexAria: string;
    textColorLabel: string;
    textColorPickerAria: string;
    textColorHexAria: string;
    showBorderLabel: string;
    showBorderHelp: string;
    visibleTilesTitle: string;
    tileNames: {
      battery: string;
      dpi: string;
      polling: string;
      mode: string;
      profile: string;
      connection: string;
    };
    layoutEditorTitle: string;
    layoutEditorHelp: string;
    autoArrangeToggleLabel: string;
    autoArrangeToggleHelp: string;
    autoArrange: {
      row: string;
      column: string;
      grid2: string;
    };
    frameSizeLabel: string;
    emptyTilesHint: string;
    resizeHandles: {
      nw: string;
      ne: string;
      sw: string;
      se: string;
    };
    hud: {
      tileLabels: {
        battery: string;
        dpi: string;
        polling: string;
        mode: string;
        profile: string;
        connection: string;
      };
      sleep: string;
      offline: string;
      wired: string;
      wireless: string;
      modeOff: string;
      modeHyper: string;
      mode20k: string;
      cycleDpiTitle: string;
      cyclePollingTitle: string;
      cycleModeTitle: string;
      cycleProfileTitle: string;
      hoverDetailRuntime: string;
      hoverDetailCharge: string;
    };
  };
}

export const translations: Record<Language, Translations> = {
  ja: {
    common: {
      on: 'オン',
      off: 'オフ',
      active: '有効中',
      cancel: 'キャンセル',
      close: '閉じる',
      change: '変更',
      delete: '削除',
      add: '+ 追加',
      execute: '実行',
      measuring: '計測中',
      measuringEllipsis: '計測中...',
      selected: '選択中',
      unsupported: '未対応',
      times: '回',
      sec: '秒',
    },
    app: {
      loadingTitle: 'デバイス情報を読み込み中...',
      loadingSub: '実機の状態と設定を同期しています',
      disconnectedTitle: 'マウスが接続されていません',
      disconnectedSub: 'レシーバーやケーブルの接続を確認してください',
      simulateReconnectTitle: 'クリックで再接続をシミュレート',
    },
    header: {
      navAriaLabel: '設定メニュータブ',
      tabs: {
        Home: 'ホーム',
        Battery: 'バッテリー',
        Buttons: 'ボタン',
        Macro: 'マクロ',
        Settings: '設定',
      },
      connection: {
        wireless: '2.4GHz 無線',
        wired: '有線接続',
        ariaPrefix: '接続状態',
      },
      battery: {
        charging: '充電中',
        discharging: '放電中',
        ariaPrefix: 'バッテリー残量',
        tooltipRemaining: (rem, active, draw, health) =>
          `残り${rem} (連続操作 ${active}) · 消費 ${draw} · バッテリー寿命 ${health}`,
        provisionalSuffix: ' (暫定)',
      },
      saveStatus: {
        saved: '最新を保存済み',
        saving: '保存中',
        error: '保存失敗',
        ariaPrefix: '保存ステータス',
      },
      profile: {
        label: (id) => `プロファイル ${id}`,
        menuAriaLabel: 'プロファイル選択メニュー',
        listAriaLabel: 'プロファイル一覧',
      },
      langSwitchAriaLabel: '表示言語の切替',
      simulateDongleTitle: 'クリックで 2.4GHz レシーバー接続状態のシミュレーションを切替',
    },
    home: {
      batteryOverview: 'バッテリー概要',
      batteryDetailsLink: 'バッテリー詳細',
      chargeTimeToFull: '満充電まで',
      activeContinuous: '生の予測値',
      hardwareReported: '本体表示',
      dpiSectionTitle: 'DPI コントロール',
      stageColorLabel: 'ステージカラー',
      performanceSectionTitle: 'パフォーマンス ＆ センサー',
      fineSensorTuning: 'センサー・スイッチ詳細調整',
    },
    dpi: {
      activeSensitivity: '現在のアクティブ感度',
      stageLabel: (num) => `ステージ 0${num}`,
      stageColorTitle: (color) => `ステージカラー: ${color}`,
      xAxis: 'X軸',
      yAxis: 'Y軸',
      stageCountTitle: 'DPIステージ数 (1〜5段階)',
      stageCountAria: 'DPIステージ数選択',
      stageCountOptionAria: (count) => `${count}段階`,
      xyIndependentTitle: 'X / Y 軸の個別DPI設定',
      xyIndependentOn: '個別調整 (オン)',
      xyIndependentOff: 'X/Y 同期 (オフ)',
      inUse: '使用中',
      sliderAria: (stageNum, axis) =>
        axis === 'x'
          ? `ステージ ${stageNum} X軸 DPIスライダー`
          : axis === 'y'
            ? `ステージ ${stageNum} Y軸 DPIスライダー`
            : `ステージ ${stageNum} DPIスライダー`,
      inputAria: (stageNum, axis) =>
        axis === 'x'
          ? `ステージ ${stageNum} X軸 DPI数値`
          : axis === 'y'
            ? `ステージ ${stageNum} Y軸 DPI数値`
            : `ステージ ${stageNum} DPI数値`,
      stepDownAria: (stageNum, axis) =>
        axis === 'y'
          ? `ステージ ${stageNum} Y軸のDPIを50下げる`
          : `ステージ ${stageNum} のDPIを50下げる`,
      stepUpAria: (stageNum, axis) =>
        axis === 'y'
          ? `ステージ ${stageNum} Y軸のDPIを50上げる`
          : `ステージ ${stageNum} のDPIを50上げる`,
      colorPresetAria: (stageNum, color) => `ステージ ${stageNum} のカラーを ${color} に設定`,
      customColorAria: (stageNum) => `ステージ ${stageNum} のカスタムカラーピッカー`,
      help: {
        stageCount:
          'マウス本体に保存して切り替えられるDPI段階の数（1〜5段階）を指定します。不要な段階を減らすと素早く目的の感度へ切り替えられます。',
        xyIndependent:
          'オンにすると、左右（X軸）と上下（Y軸）のカーソル感度を別々のDPI値で設定できます。',
      },
    },
    performance: {
      pollingRate: 'ポーリングレート',
      pollingRateAria: 'ポーリングレート選択',
      wireless8kMode: 'ワイヤレス 8K モード',
      wireless24gMode: 'ワイヤレス 2.4GHz',
      wired1kMode: '有線 / 1K モード',
      lod: 'LOD (リフトオフディスタンス)',
      lodSub: '検知高度',
      lodAria: 'LOD選択',
      debounce: 'デバウンスタイム',
      debounceAria: 'デバウンスタイム (ms)',
      angleTune: 'センサー角度調整',
      angleTuneAria: '角度調整 (度)',
      resetToZero: '0°に戻す',
      sleepTime: 'スリープ時間',
      sleepTimeAria: 'スリープ時間選択',
      sleepLabels: {
        '10s': '10秒',
        '30s': '30秒',
        '1min': '1分',
        '5min': '5分',
        '10min': '10分',
        '30min': '30分',
      },
      sensorSectionKicker: 'センサー＆競技モード設定',
      sensorSectionTitle: 'シグナル処理・トラッキング制御',
      hyperMode: '競技モード',
      hyperModeActive: '有効中',
      fps20k: '20K FPS トラッキングモード',
      fps20kAvailable: '操作可能',
      fps20kRequiresHyper: '※競技モード オン時のみ操作可能',
      motionSync: 'モーションシンク',
      angleSnap: 'アングルスナップ',
      rippleControl: 'リップルコントロール',
      hyperDialog: {
        kicker: '競技モード有効化の確認',
        title: '競技モードを有効にしますか？',
        body: 'オンにすると、センサーと無線MCUが常時ハイパフォーマンス状態で駆動し、「20K FPS トラッキングモード」の操作が可能になります。バッテリー消費量が増加しますがよろしいですか？',
        confirm: '有効にする',
      },
      help: {
        pollingRate:
          '1秒間にPCへ位置情報を送信する回数です。高いほど入力遅延が減り滑らかになりますが、バッテリー消費とCPU負荷が増加します。',
        lod: 'マウスをデスクから持ち上げた際、センサーが反応を止める高さ（0.7 / 1 / 2mm）です。低くするほど持ち直し時のカーソルブレを防げます。',
        debounce:
          'クリック時のチャタリング（意図しない二重入力）を防ぐ待機時間（0〜15ms）です。低いほど応答が速く、高いほど誤入力を防ぎます。',
        angleTune:
          'マウスの握り方や傾きに合わせて、センサーの水平軸を -30°〜+30° の範囲で補正します。',
        sleepTime:
          '無操作が続いたあと、マウスが省電力スリープへ移行するまでの待ち時間です。',
        sensorSection:
          'PAW3950 センサーと無線 MCU の内部クロックおよびトラッキング補正アルゴリズムを制御します。',
        hyperMode:
          'センサーと無線MCUを常時最高クロックで駆動し、ワイヤレス遅延を極限まで短縮します（バッテリー消費が増加します）。',
        fps20k:
          'センサーのスキャンレートを 20,000 FPS に固定し、高速フリック時の追従性を最大化します。競技モードがオフのときは自動でオフになります。',
        motionSync:
          'センサーのデータ読み取りを USB ポーリング周期と同期させ、トラッキングの均一性と安定性を高めます。',
        angleSnap:
          '水平・垂直方向の微細な手ブレを自動で直線に補正します。FPSなど精密なエイム操作ではオフが推奨されます。',
        rippleControl:
          '高DPI設定時（9,000 DPI以上）に発生しやすい微細な波形ジッターを平滑化し、カーソルのふらつきを抑えます。',
      },
    },
    battery: {
      sectionDiagnostics: 'バッテリー診断 (Virtual BMS)',
      accuracyLabel: '推定精度',
      confidence: {
        Low: '再学習中',
        Calibrating: 'キャリブレーション',
        Locked: '学習済み',
        Unknown: '計測中',
      },
      unplugGuard: (sec) => `抜線直後の電圧安定ガード中（残り ${sec}秒）`,
      remainingRuntime: '推定残り駆動時間',
      rawPrediction: '生の予測値',
      remainingChargeTime: '推定残り充電時間',
      chargeDone: '充電完了',
      chargeFinishingSoon: 'まもなく完了',
      chargePaused: '充電停止中',
      chargeTargetReached: (pct) => `${pct}% 到達済み`,
      chargeTargetUntil: (pct, time) => `${pct}% まで: ${time}`,
      chargeFullSub: '満充電（100%）までの予測時間',
      precisionBattery: '精密バッテリー残量',
      deviceReported: '本体表示',
      realtimeDraw: 'リアルタイム消費電流',
      powerState: '状態',
      averageDraw: '平均',
      batteryHealth: 'バッテリー寿命',
      sohStatus: {
        Calibrated: '校正済み',
        Provisional: '暫定値',
        Uncalibrated: '計測中',
      },
      effectiveCapacity: '実効容量',
      internalResistance: '内部抵抗',
      sectionUsage: 'マウスの使用状況',
      todayLog: '本日のログ',
      logDir: '保存先',
      activityRate: 'マウスの稼働率',
      shortTerm: '短期(7分)',
      longTerm: '長期(1時間)',
      sessionActiveTime: 'セッション稼働時間',
      clicksAndScrolls: (clicks, scrolls) => `クリック ${clicks} 回 · ホイール ${scrolls} 回`,
      packetsLabel: '通信パケット数 (pkts)',
      movementCounts: '移動カウント',
      currentPollingRate: '現在のポーリングレート',
      pollingModeTag: {
        fps20k: '20K',
        hyper: '競技',
        normal: '通常',
      },
      idleAndSleep: (idle, sleepPct) => `最後の操作から ${idle} · スリープ比率 ${sleepPct}`,
      perModeLearning: 'モード別の学習状況',
      learningEmpty: '学習データ計測中...',
      bandLabels: {
        LowHzStd: '1K 以下 · 通常',
        LowHzComp: '1K 以下 · 競技',
        HighHzStd: '2K〜8K · 通常',
        HighHzComp: '2K〜8K · 競技 / 20K',
      },
      bandInUse: '使用中',
      bandCapacity: '容量',
      bandTraffic: '通信量',
      bandUpdates: (count) => `学習 ${count} 回`,
      sectionNotifications: 'バッテリー通知設定',
      lowBatteryNotify: 'バッテリー低下時の Windows 通知',
      lowBatteryThreshold: '通知しきい値',
      lowBatteryThresholdAria: '通知しきい値パーセント',
      fullBatteryNotify: '充電完了時の Windows 通知',
      help: {
        virtualBms:
          'マウスの実使用データと本体からのバッテリー情報を組み合わせて学習し、残り駆動時間・精密残量・健康状態をリアルタイムに解析する仮想バッテリー管理システムです。',
        confidenceLow:
          '設定変更や充放電パターンの変化を検知したため、消費モデルを再学習しています。使い続けることで精度が安定します。',
        confidenceCalibrating:
          '普段の使用データを記録しながら消費モデルを自動調整している状態です。使用を重ねると「学習済み」に移行します。',
        confidenceLocked:
          '十分な使用データの学習が完了し、高精度な残量・駆動時間予測が行えている状態です。',
        confidenceUnknown:
          '実機からのバッテリーデータを受信して初期計測を行っています。',
        accuracy:
          '現在の消費モデルの信頼度（0〜100%）です。普段どおり操作して充放電を重ねるほど自動的に向上します。',
        remainingRuntime:
          '普段の操作リズムとスリープ比率を加味した推定残り時間です。下の「生の予測値」は連続操作し続けた場合の目安です。',
        remainingChargeTime:
          '有線充電時の現在速度から予測した満充電（または目標%）までの残り時間です。',
        precisionBattery:
          '本体から取得する1%刻みの残量を、消費電流と放電カーブで0.01%単位に補間した精密残量です。',
        realtimeDraw:
          '現在の動作モード・センサー状態から推定した瞬間消費電流（mA）と移動平均値です。',
        batteryHealth:
          'バッテリーの劣化度（SOH）です。充放電サイクルの蓄積により実効容量と内部抵抗を推定し、「計測中 → 暫定値 → 校正済み」と精度が上がります。',
        mouseUsage:
          '普段のマウス稼働量やモードごとの電池消費特性を自動記録・学習した統計データです。',
        activityRate:
          '直近7分間（短期）と1時間（長期）でマウスがアクティブに動いていた割合です。残り駆動時間の予測に反映されます。',
        perModeLearning:
          'ポーリングレート帯と競技モードの組み合わせ別に学習した実効容量・通信密度・更新回数です。',
        lowBatteryNotify:
          'バッテリー残量が指定したしきい値を下回った際、Windows ネイティブ通知で充電タイミングをお知らせします。',
        fullBatteryNotify:
          'バッテリー残量が 100% に到達し充電が完了した際、Windows ネイティブ通知でお知らせします。',
      },
    },
    buttons: {
      mouseViewSwitch: 'マウスビュー切替',
      topSideTab: '表面 (5ボタン)',
      bottomSideTab: '底面 (DPIボタン)',
      topSvgAria: 'マウス表面のボタン配置図',
      bottomSvgAria: 'マウス底面のボタン配置図',
      svgLabels: {
        btnLeft: '01 左クリック',
        btnRight: '02 右クリック',
        btnMiddle: '03 ホイール',
        btnForward: '04 進むボタン',
        btnBack: '05 戻るボタン',
        btnDPI: '底面 DPIボタン',
      },
      listHeader: 'ボタン割り当て一覧',
      leftClickRequiredError:
        '安全制約：主要5ボタンのうち最低1つは「左クリック」を維持する必要があります。',
      mainButtons: {
        btnLeft: { name: '左クリック', sub: 'メイン左ボタン' },
        btnRight: { name: '右クリック', sub: 'メイン右ボタン' },
        btnMiddle: { name: 'ホイールクリック', sub: 'スクロールホイール押し込み' },
        btnForward: { name: '進むボタン', sub: '左サイド前方ボタン' },
        btnBack: { name: '戻るボタン', sub: '左サイド後方ボタン' },
      },
      bottomBadge: '底面',
      bottomDpiName: '底面 DPIボタン',
      bottomDpiSub: '底面スイッチ専用割り当て',
      bottomDpiPanelTitle: '底面 DPIボタンの機能選択',
      bottomDpiPanelSub: '底面スイッチ専用',
      bottomDpiOptions: {
        DPILoop: { label: 'DPI順送り', desc: 'ステージ切替' },
        LOD: { label: 'LOD切替', desc: '0.7 / 1 / 2mm' },
        PollingRate: { label: 'ポーリングレート', desc: 'Hz 順送り切替' },
        GameMode: { label: '競技モード', desc: 'モード切替' },
      },
      assignPanelTitle: (buttonName) => `「${buttonName}」の割り当て設定`,
      categoryPrefix: '種別',
      categories: {
        Mouse: 'マウス機能',
        XClick: '連射機能',
        Keyboard: 'キーボード',
        Media: 'メディア操作',
        ShortCut: 'ショートカット',
        DPI: 'DPI操作',
        Macro: 'マクロ実行',
        Disable: '無効',
      },
      mouseFuncs: {
        LeftClick: '左クリック',
        RightClick: '右クリック',
        MiddleClick: 'ホイール押し込み',
        Forward: '進む',
        Back: '戻る',
        ScrollUp: 'スクロール上',
        ScrollDown: 'スクロール下',
      },
      mediaFuncs: {
        PlayPause: '再生 / 一時停止',
        Stop: '停止',
        NextTrack: '次の曲へ',
        PrevTrack: '前の曲へ',
        VolumeUp: '音量アップ',
        VolumeDown: '音量ダウン',
        Mute: 'ミュート',
      },
      shortcutFuncs: {
        Calculator: '電卓を起動',
        MyComputer: 'PC (エクスプローラー)',
        Browser: 'ブラウザを起動',
        Mail: 'メールを起動',
        Search: '検索を開く',
        ShowDesktop: 'デスクトップを表示',
      },
      dpiOps: {
        DPILoop: 'DPIステージ順送り',
        DPIUp: 'DPIステージを上げる',
        DPIDown: 'DPIステージを下げる',
        DPILock: 'DPIロック (押下中のみ固定)',
      },
      summary: {
        xClick: (count, intervalMs) => `連射 · ${count}回 / ${intervalMs}ms間隔`,
        keyboard: (combo) => `キー · ${combo}`,
        media: (label) => `メディア · ${label}`,
        shortcut: (label) => `ショートカット · ${label}`,
        dpiLock: (dpi) => `DPIロック · ${dpi} DPI`,
        macroDefaultName: (slotId) => `マクロ ${slotId}`,
        macroHold: '押下中ループ',
        macroToggle: 'トグル反復',
        macroCount: (count) => `${count}回実行`,
        disabled: '無効',
      },
      xClickCount: '連射回数',
      xClickInterval: '連射間隔 (最小 10ms)',
      modifiersLabel: '修飾キー（複数組み合わせ可）',
      assignedKeyLabel: '割り当てキー（文字またはキー名を入力）',
      dpiLockValueLabel: (maxDpi) =>
        `固定するDPI値 (50 – ${maxDpi.toLocaleString('en-US')} DPI)`,
      macroSlotSelectLabel: '割り当てるマクロスロット (1〜30)',
      macroSlotSelectAria: 'マクロスロット選択',
      macroSlotOption: (paddedId, name, created, count) =>
        `スロット #${paddedId} — ${name} ${created ? `(${count}件)` : '(未作成)'}`,
      macroExecModeLabel: 'マクロ実行モード',
      macroExecModes: {
        Count: '回数指定',
        Hold: '押下中ループ',
        Toggle: 'トグル反復',
      },
      macroRepeatLabel: '実行回数:',
      disabledNotice: 'このボタンは無効に設定されています。押下しても何も動作しません。',
      help: {
        safetyConstraint:
          '誤って操作不能になるのを防ぐため、主要5ボタンのうち最低1つは常に「左クリック」を維持する仕様になっています。',
        bottomDpi:
          'マウス底面にある物理スイッチを押したときの切り替え機能（DPI・LOD・ポーリングレート・競技モード）を選択します。',
        xClick:
          '1回のボタン押下で指定回数・指定間隔の連続クリックを送信します。',
        macroExecMode:
          '「回数指定」は指定回数実行、「押下中ループ」は押し続けている間ループ、「トグル反復」はもう一度押すまで反復します。',
      },
    },
    macro: {
      slotListHeader: 'マクロスロット一覧 (01 – 30)',
      registeredCount: (count) => `${count} / 30 登録済`,
      stepsShort: (count) => `${count} 件`,
      emptySlot: '空き',
      slotMeta: (paddedId, created) => `スロット #${paddedId} · ${created ? '設定済み' : '未作成'}`,
      defaultMacroName: (slotId) => `マクロ ${slotId}`,
      macroNameAria: 'マクロ名',
      createNew: '+ 新規マクロ作成',
      startRecord: '● 録画開始',
      stopRecord: '■ 録画を停止',
      clearAll: 'すべて消去',
      deleteSlot: 'スロット削除',
      delayModeTitle: 'ディレイモード切替',
      delayModes: {
        RecordDelay: '実測ディレイ',
        CustomDelay: 'カスタムディレイ',
      },
      customSubModes: {
        Fixed: '固定（任意ms）',
        Minimum: '最小（ディレイなし）',
        Individual: '個別',
      },
      fixedDelayLabel: '固定ディレイ時間',
      fixedDelayAria: '固定ディレイ時間 ms',
      manualInsertTitle: '手動イベント挿入',
      manualDelayLabel: '待機時間 (ディレイ)',
      manualDelayAria: '手動挿入ディレイ ms',
      manualMouseLabel: 'マウス入力',
      manualMouseBtnAria: '手動マウスボタン選択',
      manualMouseActionAria: '手動マウス動作選択',
      manualKbLabel: 'キーボード入力',
      manualKbKeyAria: '手動キーボードキー名',
      manualKbActionAria: '手動キーボード動作選択',
      mouseKeys: {
        LeftClick: '左クリック',
        RightClick: '右クリック',
        MiddleClick: 'ホイール',
        Forward: '進む',
        Back: '戻る',
      },
      actions: {
        Click: '単発クリック',
        Down: '押す',
        Up: '離す',
      },
      actionsShort: {
        Click: 'クリック',
        Down: '押す',
        Up: '離す',
      },
      eventListTitle: (count) => `登録イベント一覧 (${count} ステップ)`,
      recordingNow: 'キーボード入力をリアルタイム記録中...',
      emptyEvents: 'イベント未登録。「録画開始」または「+ 追加」から登録できます。',
      eventType: {
        Delay: '待機時間',
        MouseKey: 'マウス操作',
        KeyboardKey: 'キー入力',
      },
      stepDelayAria: (stepNum) => `ステップ ${stepNum} 待機時間 ms`,
      moveUpAria: (stepNum) => `ステップ ${stepNum} を上へ移動`,
      moveDownAria: (stepNum) => `ステップ ${stepNum} を下へ移動`,
      removeStepAria: (stepNum) => `ステップ ${stepNum} を削除`,
      clearDialog: {
        kicker: 'イベント一括消去の確認',
        title: '登録イベントをすべて消去しますか？',
        body: (paddedId, name, count) =>
          `スロット #${paddedId}「${name}」に登録されている全 ${count} ステップのイベントデータを消去します。マクロ名やスロット自体は維持されます。この操作は元に戻せません。`,
        confirm: 'すべて消去する',
      },
      deleteDialog: {
        kicker: 'マクロスロット削除の確認',
        title: 'このマクロスロットを削除しますか？',
        body: (paddedId, name) =>
          `スロット #${paddedId}「${name}」の設定および登録されているすべてのイベントデータを削除し、未作成（空き）状態に戻します。この操作は元に戻せません。`,
        confirm: 'スロットを削除する',
      },
      help: {
        delayMode:
          '「実測ディレイ」は録画時の入力間隔をそのまま再現し、「カスタムディレイ」は待機時間を固定・最小・個別で制御します。',
        customFixed: 'すべての待機イベントを指定したミリ秒（ms）に一括統一します。',
        customMinimum: '待機イベントを除去し、可能な限り最小間隔で連続実行します。',
        customIndividual: 'イベント一覧の各ディレイ値をステップごとに個別に編集できます。',
        manualInsert:
          '録画を使わずに、待機時間・マウス操作・キーボード入力を末尾へ1ステップずつ手動追加します。',
      },
    },
    settings: {
      sectionGeneral: '一般',
      sectionDisplay: '表示',
      sectionNotifications: '通知',
      sectionSystem: 'システム',
      languageTitle: '表示言語',
      languageJa: '日本語',
      languageEn: 'English',
      guidesTitle: 'ガイド',
      quickGuideButton: 'クイックガイド',
      userGuideButton: 'ユーザーガイド',
      trayResidentTitle: 'トレイ常駐',
      autoStartTitle: '自動起動',
      autoStartDisabledHint: 'オンにすると起動方法を設定できます',
      autoStartModeNormal: '通常起動',
      autoStartTrayTitle: 'トレイで起動',
      autoStartMinimizedTitle: '最小化して起動',
      taskbarDisplayTitle: 'タスクバー表示',
      taskbarDisabledHint: 'オンにすると表示項目を設定できます',
      taskbarActiveSummary: (count) => `${count} 項目オン`,
      trayBatteryIconTitle: 'トレイ残量アイコン',
      taskbarItems: {
        taskbarShowBattery: 'バッテリー残量',
        taskbarShowDpi: 'DPI',
        taskbarShowPolling: 'ポーリングレート',
      },
      taskbarClickThroughTitle: 'クリック操作を無効化（裏へ貫通）',
      taskbarClickThroughDesc:
        'オンにすると完全固定され、クリックやホバーが裏のタスクバーへそのまま反応します。',
      batteryNotificationsTitle: 'バッテリー通知',
      batteryNotifySummaryOff: 'すべてオフ',
      batteryNotifySummaryLow: (pct) => `低下 ${pct}%`,
      batteryNotifySummaryFull: '満充電',
      batteryNotifySummaryTarget: (pct) => `目標 ${pct}%`,
      lowBatteryNotifyTitle: 'バッテリー低下通知',
      lowBatteryThresholdLabel: '通知しきい値',
      lowBatteryThresholdAria: '通知しきい値パーセント',
      fullBatteryNotifyTitle: '満充電通知',
      chargeTargetTitle: '目標充電通知 / 時間予測',
      chargeTargetValueLabel: '目標残量',
      chargeTargetSliderAria: '目標充電残量パーセント',
      appUpdateNotifyTitle: 'アップデート通知',
      appUpdateTitle: 'アプリ更新',
      appUpdateVersion: (version) => `現在 ${version}`,
      appUpdateCheckButton: '更新を確認',
      appUpdateChecking: '確認中...',
      appUpdateUpToDate: '最新バージョンです',
      appUpdateCheckedAt: (time) => `${time} 確認済み`,
      appUpdateAvailable: (version) => `新しいバージョン ${version} が利用可能です`,
      appUpdateNewAvailable: '新しいバージョンがあります',
      appUpdateReleaseNotesOpen: '変更点を見る',
      appUpdateReleaseNotesClose: '変更点を閉じる',
      appUpdateInstallButton: '今すぐ更新',
      appUpdateInstalling: '更新中...',
      appUpdateDone: '更新を適用しました',
      appUpdateError: '確認に失敗しました',
      telemetryOptInTitle: '匿名バッテリーデータの提供',
      deviceInfoTitle: 'デバイス情報',
      mouseFwTitle: 'マウス本体ファームウェア',
      wiredConnected: '有線: 接続中',
      wiredDisconnected: '有線: 未接続',
      simulateWiredTitle: 'クリックで有線接続状態を切替',
      dongleFwTitle: '2.4GHz ドングルファームウェア',
      dongleConnected: '2.4GHz レシーバー: 接続中',
      dongleDisconnected: '2.4GHz レシーバー: 未接続',
      simulateDongleTitle: 'クリックで 2.4GHz レシーバー接続状態を切替',
      maintenanceTitle: 'メンテナンス',
      sohResetTitle: 'SOH 学習データのリセット',
      sohResetDone: 'リセット完了',
      sohResetError: 'リセットに失敗しました',
      sohResetConfirmPrompt: 'リセットしますか？',
      sohResetButton: '学習をリセット',
      sohResetting: 'リセット中...',
      factoryResetTitle: '工場出荷時リセット',
      factoryResetButton: '初期化を実行',
      accordionOpen: '詳細設定を開く',
      accordionClose: '閉じる',
      resetDialog: {
        kicker: 'ハードウェア設定の初期化',
        title: 'すべての設定を工場出荷時状態に戻しますか？',
        body: 'プロファイル 1〜3 の DPI、ポーリングレート、ボタン割り当て、および 30 スロットのマクロデータがすべて初期状態にリセットされます。この操作は元に戻せません。',
        confirm: '初期化する',
      },
      help: {
        trayResident:
          'ウィンドウを閉じても終了せずタスクトレイに常駐し、裏でバッテリー残量と学習を継続します。',
        trayBatteryIcon:
          '通知領域のアプリアイコンをバッテリー残量表示に切り替えます。',
        taskbarSettings:
          'トレイ残量アイコンおよびタスクバーに表示するステータス項目（バッテリー残量・DPI・ポーリングレート）を一括管理します。「クリック操作を無効化（裏へ貫通）」をオンにするとウィジェットが完全固定され、クリックやホバーが裏のタスクバーへそのまま反応します。',
        chargeTarget:
          '有線充電中、満充電とは別に指定した目標残量（50〜99%）までの予測残り時間と到達通知を有効にします。',
        telemetryOptIn:
          '機種ごとのバッテリー予測精度を上げるため、匿名統計（機種ID・ポーリングレート・動作モード（通常 / Hyper / 20K）・学習容量mAh・平均消費電流mA・残り時間・FW版・表示言語（EN / JA））のみを送信します。PC名・ユーザー名・IP・キー入力などの個人情報は一切送信せず、いつでもオフにできます。',
        sohReset:
          'バッテリー寿命（SOH）の推定が大きくずれた場合のみ学習データを初期化します。設定やログは消えません。',
        factoryReset:
          '全プロファイル・DPI・ボタン割り当て・登録マクロを工場出荷時設定へ戻します。',
      },
    },
    overlay: {
      sectionTitle: 'デスクトップオーバーレイ',
      enableTitle: 'デスクトップオーバーレイ',
      detailsOpen: '詳細設定を開く',
      detailsClose: '閉じる',
      detailsDisabledHint: 'オンにすると詳細設定を編集できます',
      activeTilesSummary: (count) => `${count} タイル表示`,
      clickBehaviorTitle: 'クリック挙動',
      clickBehaviorHelp:
        '「固定」はクリックが背後のゲームやデスクトップへ透過します。「解除」はタイルをクリックして DPI・Hz・モード・プロファイルを切り替えでき、バッテリータイルにカーソルを合わせると詳細カードが表示されます。',
      lockedLabel: '固定',
      unlockedLabel: '解除',
      monitorTitle: '表示モニター',
      monitorAria: '表示モニター選択',
      primaryBadge: 'メイン',
      positionTitle: 'モニター表示位置',
      anchors: {
        'top-left': '左上',
        'top-right': '右上',
        'bottom-left': '左下',
        'bottom-right': '右下',
        custom: '自由位置',
      },
      minimapAria: 'モニター配置ミニマップ',
      minimapHint: 'モニター内をドラッグして配置',
      posXLabel: '横位置',
      posYLabel: '縦位置',
      appearanceTitle: '見た目',
      opacityLabel: '不透明度',
      scaleLabel: '大きさ',
      bgColorLabel: '背景色',
      showBackgroundHelp:
        'オフにするとタイル背景が透明（背景なし）になり、カラー選択が折りたたまれます。',
      bgColorPickerAria: 'タイル背景色カラーピッカー',
      bgColorHexAria: 'タイル背景色 HEX 入力',
      textColorLabel: '文字色',
      textColorPickerAria: '文字色カラーピッカー',
      textColorHexAria: '文字色 HEX 入力',
      showBorderLabel: '枠線を表示',
      showBorderHelp: 'オンにすると文字色と同じ色の 1px 枠線をタイルへ適用します。',
      visibleTilesTitle: '表示タイル',
      tileNames: {
        battery: 'バッテリー',
        dpi: 'DPI',
        polling: 'Hz',
        mode: 'モード',
        profile: 'プロファイル',
        connection: '接続状態',
      },
      layoutEditorTitle: 'カスタム配置エディター',
      layoutEditorHelp:
        'タイルを枠内でドラッグして自由に並べ替え、枠の四隅ハンドルからサイズを調整できます。実オーバーレイでは有効タイル以外の余白はクリック透過になります。',
      autoArrangeToggleLabel: '自動配列',
      autoArrangeToggleHelp:
        'オン時はタイル移動・枠リサイズ・項目切替のたびに重なりを自動で押し出して防止します。オフにすると完全に自由配置できます。',
      autoArrange: {
        row: '横1列',
        column: '縦1列',
        grid2: '2列グリッド',
      },
      frameSizeLabel: '枠サイズ',
      emptyTilesHint: '表示タイルを 1 つ以上オンにすると配置プレビューが表示されます。',
      resizeHandles: {
        nw: '左上ハンドルで枠サイズを変更',
        ne: '右上ハンドルで枠サイズを変更',
        sw: '左下ハンドルで枠サイズを変更',
        se: '右下ハンドルで枠サイズを変更',
      },
      hud: {
        tileLabels: {
          battery: 'BAT',
          dpi: 'DPI',
          polling: 'HZ',
          mode: 'MODE',
          profile: 'PROF',
          connection: 'LINK',
        },
        sleep: 'SLEEP',
        offline: 'OFFLINE',
        wired: '有線',
        wireless: '2.4G',
        modeOff: '標準',
        modeHyper: '競技',
        mode20k: '20K',
        cycleDpiTitle: 'クリックで DPI ステージ切替',
        cyclePollingTitle: 'クリックでポーリングレート切替',
        cycleModeTitle: 'クリックでモード切替',
        cycleProfileTitle: 'クリックでプロファイル切替',
        hoverDetailRuntime: '残り稼働時間',
        hoverDetailCharge: '満充電まで',
      },
    },
  },

  en: {
    common: {
      on: 'ON',
      off: 'OFF',
      active: 'Active',
      cancel: 'Cancel',
      close: 'Close',
      change: 'Change',
      delete: 'Delete',
      add: '+ Add',
      execute: 'Confirm',
      measuring: 'Measuring',
      measuringEllipsis: 'Measuring...',
      selected: 'Selected',
      unsupported: 'Unsupported',
      times: 'x',
      sec: 's',
    },
    app: {
      loadingTitle: 'Loading device state...',
      loadingSub: 'Syncing hardware status and configuration',
      disconnectedTitle: 'Mouse Not Connected',
      disconnectedSub: 'Please check your receiver or USB cable connection',
      simulateReconnectTitle: 'Click to simulate reconnect',
    },
    header: {
      navAriaLabel: 'Settings menu tabs',
      tabs: {
        Home: 'Home',
        Battery: 'Battery',
        Buttons: 'Buttons',
        Macro: 'Macros',
        Settings: 'Settings',
      },
      connection: {
        wireless: '2.4GHz Wireless',
        wired: 'Wired',
        ariaPrefix: 'Connection mode',
      },
      battery: {
        charging: 'Charging',
        discharging: 'Discharging',
        ariaPrefix: 'Battery level',
        tooltipRemaining: (rem, active, draw, health) =>
          `Est. ${rem} (Active ${active}) · Draw ${draw} · Health ${health}`,
        provisionalSuffix: ' (Provisional)',
      },
      saveStatus: {
        saved: 'Saved',
        saving: 'Saving',
        error: 'Save Failed',
        ariaPrefix: 'Save status',
      },
      profile: {
        label: (id) => `Profile ${id}`,
        menuAriaLabel: 'Profile selector menu',
        listAriaLabel: 'Profile list',
      },
      langSwitchAriaLabel: 'Switch display language',
      simulateDongleTitle: 'Click to simulate 2.4GHz receiver connection',
    },
    home: {
      batteryOverview: 'Battery Overview',
      batteryDetailsLink: 'Battery Details',
      chargeTimeToFull: 'Est. Time to Full',
      activeContinuous: 'Active continuous',
      hardwareReported: 'Hardware reported',
      dpiSectionTitle: 'DPI Control',
      stageColorLabel: 'Stage Color',
      performanceSectionTitle: 'Performance & Sensor',
      fineSensorTuning: 'Sensor & Switch Tuning',
    },
    dpi: {
      activeSensitivity: 'Active Sensitivity',
      stageLabel: (num) => `Stage 0${num}`,
      stageColorTitle: (color) => `Stage color: ${color}`,
      xAxis: 'X',
      yAxis: 'Y',
      stageCountTitle: 'DPI Stages (1–5)',
      stageCountAria: 'Select DPI stage count',
      stageCountOptionAria: (count) => `${count} stages`,
      xyIndependentTitle: 'Independent X / Y DPI',
      xyIndependentOn: 'Independent (ON)',
      xyIndependentOff: 'Synced (OFF)',
      inUse: 'Active',
      sliderAria: (stageNum, axis) =>
        axis === 'x'
          ? `Stage ${stageNum} X-axis DPI slider`
          : axis === 'y'
            ? `Stage ${stageNum} Y-axis DPI slider`
            : `Stage ${stageNum} DPI slider`,
      inputAria: (stageNum, axis) =>
        axis === 'x'
          ? `Stage ${stageNum} X-axis DPI value`
          : axis === 'y'
            ? `Stage ${stageNum} Y-axis DPI value`
            : `Stage ${stageNum} DPI value`,
      stepDownAria: (stageNum, axis) =>
        axis === 'y'
          ? `Decrease Stage ${stageNum} Y-axis DPI by 50`
          : `Decrease Stage ${stageNum} DPI by 50`,
      stepUpAria: (stageNum, axis) =>
        axis === 'y'
          ? `Increase Stage ${stageNum} Y-axis DPI by 50`
          : `Increase Stage ${stageNum} DPI by 50`,
      colorPresetAria: (stageNum, color) => `Set Stage ${stageNum} color to ${color}`,
      customColorAria: (stageNum) => `Stage ${stageNum} custom color picker`,
      help: {
        stageCount:
          'Sets how many onboard DPI stages (1–5) are available when cycling sensitivity on the mouse. Fewer stages make switching faster.',
        xyIndependent:
          'When enabled, lets you configure horizontal (X) and vertical (Y) DPI sensitivity independently.',
      },
    },
    performance: {
      pollingRate: 'Polling Rate',
      pollingRateAria: 'Select polling rate',
      wireless8kMode: 'Wireless 8K Mode',
      wireless24gMode: 'Wireless 2.4GHz',
      wired1kMode: 'Wired / 1K Mode',
      lod: 'LOD (Lift-Off Distance)',
      lodSub: 'Cutoff Height',
      lodAria: 'Select lift-off distance',
      debounce: 'Debounce Time',
      debounceAria: 'Debounce time (ms)',
      angleTune: 'Angle Tuning',
      angleTuneAria: 'Sensor angle tuning (deg)',
      resetToZero: 'Reset 0°',
      sleepTime: 'Sleep Timer',
      sleepTimeAria: 'Select sleep timeout',
      sleepLabels: {
        '10s': '10s',
        '30s': '30s',
        '1min': '1m',
        '5min': '5m',
        '10min': '10m',
        '30min': '30m',
      },
      sensorSectionKicker: 'Sensor & Competitive Modes',
      sensorSectionTitle: 'Signal Processing & Tracking',
      hyperMode: 'Hyper Mode',
      hyperModeActive: 'Active',
      fps20k: '20K FPS Tracking Mode',
      fps20kAvailable: 'Available',
      fps20kRequiresHyper: 'Requires Hyper Mode ON',
      motionSync: 'Motion Sync',
      angleSnap: 'Angle Snapping',
      rippleControl: 'Ripple Control',
      hyperDialog: {
        kicker: 'Confirm Hyper Mode',
        title: 'Enable Hyper Mode?',
        body: 'Runs the sensor and wireless MCU at peak clock continuously for minimal latency and unlocks 20K FPS Tracking Mode. Battery consumption will increase. Continue?',
        confirm: 'Enable',
      },
      help: {
        pollingRate:
          'How often the mouse reports position to your PC per second. Higher Hz lowers latency and improves smoothness, at the cost of higher battery drain and CPU load.',
        lod: 'The height (0.7 / 1 / 2mm) at which the optical sensor stops tracking when lifted. Lower LOD reduces cursor drift during mouse repositioning.',
        debounce:
          'Click response filter (0–15ms) that suppresses accidental double-clicks. Lower values respond faster; higher values prevent switch chatter.',
        angleTune:
          'Rotates the sensor tracking axis (-30° to +30°) to match your natural wrist grip and swipe angle.',
        sleepTime:
          'Idle duration before the mouse enters low-power sleep mode to conserve battery.',
        sensorSection:
          'Controls the PAW3950 optical sensor clock, wireless MCU performance state, and tracking correction algorithms.',
        hyperMode:
          'Locks the sensor and wireless MCU at peak clock frequency to minimize wireless latency. Increases battery consumption.',
        fps20k:
          'Locks sensor scan rate to 20,000 FPS for maximum tracking precision during rapid flicks. Automatically turns off when Hyper Mode is disabled.',
        motionSync:
          'Synchronizes sensor data capture with the USB polling interval for more uniform and consistent tracking intervals.',
        angleSnap:
          'Smooths minor horizontal and vertical deviations into straight lines. Recommended OFF for competitive FPS aim.',
        rippleControl:
          'Applies high-DPI smoothing (9,000+ DPI) to reduce micro-jitter and wave artifacts in cursor movement.',
      },
    },
    battery: {
      sectionDiagnostics: 'Battery Diagnostics (Virtual BMS)',
      accuracyLabel: 'Accuracy',
      confidence: {
        Low: 'Re-learning',
        Calibrating: 'Calibrating',
        Locked: 'Calibrated',
        Unknown: 'Measuring',
      },
      unplugGuard: (sec) => `Post-unplug voltage guard (${sec}s remaining)`,
      remainingRuntime: 'Est. Remaining Runtime',
      rawPrediction: 'Active continuous',
      remainingChargeTime: 'Est. Charge Time Remaining',
      chargeDone: 'Fully Charged',
      chargeFinishingSoon: 'Finishing Soon',
      chargePaused: 'Charging Paused',
      chargeTargetReached: (pct) => `${pct}% Reached`,
      chargeTargetUntil: (pct, time) => `To ${pct}%: ${time}`,
      chargeFullSub: 'Estimated time to 100% full charge',
      precisionBattery: 'Precision Battery Level',
      deviceReported: 'Hardware reported',
      realtimeDraw: 'Real-Time Power Draw',
      powerState: 'State',
      averageDraw: 'Avg',
      batteryHealth: 'Battery Health (SOH)',
      sohStatus: {
        Calibrated: 'Calibrated',
        Provisional: 'Provisional',
        Uncalibrated: 'Measuring',
      },
      effectiveCapacity: 'Effective Cap.',
      internalResistance: 'Internal Res.',
      sectionUsage: 'Mouse Usage Telemetry',
      todayLog: "Today's log",
      logDir: 'Directory',
      activityRate: 'Mouse Activity Rate',
      shortTerm: 'Short (7m)',
      longTerm: 'Long (1h)',
      sessionActiveTime: 'Session Active Time',
      clicksAndScrolls: (clicks, scrolls) => `Clicks ${clicks} · Scrolls ${scrolls}`,
      packetsLabel: 'Packets Sent (pkts)',
      movementCounts: 'Movement counts',
      currentPollingRate: 'Active Polling Mode',
      pollingModeTag: {
        fps20k: '20K',
        hyper: 'Hyper',
        normal: 'Std',
      },
      idleAndSleep: (idle, sleepPct) => `Idle ${idle} · Sleep ratio ${sleepPct}`,
      perModeLearning: 'Per-Mode Learning Status',
      learningEmpty: 'Collecting learning data...',
      bandLabels: {
        LowHzStd: '≤ 1K · Standard',
        LowHzComp: '≤ 1K · Hyper',
        HighHzStd: '2K–8K · Standard',
        HighHzComp: '2K–8K · Hyper / 20K',
      },
      bandInUse: 'Active',
      bandCapacity: 'Cap.',
      bandTraffic: 'Load',
      bandUpdates: (count) => `${count} upd`,
      sectionNotifications: 'Battery Notifications',
      lowBatteryNotify: 'Low Battery Windows Notification',
      lowBatteryThreshold: 'Alert Threshold',
      lowBatteryThresholdAria: 'Low battery alert threshold percentage',
      fullBatteryNotify: 'Full Charge Windows Notification',
      help: {
        virtualBms:
          'Virtual Battery Management System that combines real mouse activity with hardware battery telemetry to estimate runtime, precision SoC, and battery health in real time.',
        confidenceLow:
          'Re-learning the power model after a settings or discharge pattern change. Accuracy will stabilize with normal use.',
        confidenceCalibrating:
          'Actively recording usage data and refining the discharge model. Transitions to Calibrated as samples accumulate.',
        confidenceLocked:
          'Sufficient usage data has been learned for high-confidence runtime and battery estimates.',
        confidenceUnknown:
          'Receiving initial telemetry from the device to begin measurement.',
        accuracy:
          'Confidence score (0–100%) of the current consumption model. Automatically improves as you use and charge the mouse.',
        remainingRuntime:
          'Estimated runtime factoring in your typical active/idle rhythm. "Active continuous" shows continuous non-stop usage.',
        remainingChargeTime:
          'Estimated time until 100% full charge (or your custom target %) based on current wired charging rate.',
        precisionBattery:
          'Interpolates the mouse hardware 1% battery steps to 0.01% precision using real-time power draw and discharge curve modeling.',
        realtimeDraw:
          'Estimated instantaneous current draw (mA) from the active polling/sensor mode alongside the moving average.',
        batteryHealth:
          'Estimated State of Health (SOH), effective capacity (mAh), and internal resistance (mΩ). Progresses from Measuring → Provisional → Calibrated over charge cycles.',
        mouseUsage:
          'Automatically logged usage statistics and per-mode battery drain characteristics.',
        activityRate:
          'Ratio of active mouse movement over the past 7 minutes (short-term) and 1 hour (long-term), used to weight runtime forecasts.',
        perModeLearning:
          'Learned effective capacity, packet density, and update counts separated by polling rate and competitive mode.',
        lowBatteryNotify:
          'Sends a native Windows notification when battery drops below your configured threshold.',
        fullBatteryNotify:
          'Sends a native Windows notification when wired charging reaches 100% completion.',
      },
    },
    buttons: {
      mouseViewSwitch: 'Mouse View',
      topSideTab: 'Top (5 Buttons)',
      bottomSideTab: 'Bottom (DPI Button)',
      topSvgAria: 'Top mouse button layout diagram',
      bottomSvgAria: 'Bottom mouse button layout diagram',
      svgLabels: {
        btnLeft: '01 Left Click',
        btnRight: '02 Right Click',
        btnMiddle: '03 Wheel',
        btnForward: '04 Forward',
        btnBack: '05 Back',
        btnDPI: 'Bottom DPI',
      },
      listHeader: 'Button Assignments',
      leftClickRequiredError:
        'Safety rule: At least 1 of the 5 main buttons must remain assigned to Left Click.',
      mainButtons: {
        btnLeft: { name: 'Left Click', sub: 'Primary left button' },
        btnRight: { name: 'Right Click', sub: 'Primary right button' },
        btnMiddle: { name: 'Middle Click', sub: 'Scroll wheel press' },
        btnForward: { name: 'Forward', sub: 'Front side button' },
        btnBack: { name: 'Back', sub: 'Rear side button' },
      },
      bottomBadge: 'BTM',
      bottomDpiName: 'Bottom DPI Button',
      bottomDpiSub: 'Dedicated underside switch',
      bottomDpiPanelTitle: 'Bottom DPI Switch Function',
      bottomDpiPanelSub: 'Underside switch only',
      bottomDpiOptions: {
        DPILoop: { label: 'DPI Cycle', desc: 'Cycle stages' },
        LOD: { label: 'LOD Toggle', desc: '0.7 / 1 / 2mm' },
        PollingRate: { label: 'Polling Rate', desc: 'Cycle Hz' },
        GameMode: { label: 'Hyper Mode', desc: 'Toggle mode' },
      },
      assignPanelTitle: (buttonName) => `Configure "${buttonName}"`,
      categoryPrefix: 'Type',
      categories: {
        Mouse: 'Mouse',
        XClick: 'Rapid Fire',
        Keyboard: 'Keyboard',
        Media: 'Media',
        ShortCut: 'Shortcut',
        DPI: 'DPI Control',
        Macro: 'Macro',
        Disable: 'Disabled',
      },
      mouseFuncs: {
        LeftClick: 'Left Click',
        RightClick: 'Right Click',
        MiddleClick: 'Middle Click',
        Forward: 'Forward',
        Back: 'Back',
        ScrollUp: 'Scroll Up',
        ScrollDown: 'Scroll Down',
      },
      mediaFuncs: {
        PlayPause: 'Play / Pause',
        Stop: 'Stop',
        NextTrack: 'Next Track',
        PrevTrack: 'Previous Track',
        VolumeUp: 'Volume Up',
        VolumeDown: 'Volume Down',
        Mute: 'Mute',
      },
      shortcutFuncs: {
        Calculator: 'Calculator',
        MyComputer: 'This PC (Explorer)',
        Browser: 'Web Browser',
        Mail: 'Mail App',
        Search: 'Search',
        ShowDesktop: 'Show Desktop',
      },
      dpiOps: {
        DPILoop: 'DPI Stage Cycle',
        DPIUp: 'DPI Stage Up',
        DPIDown: 'DPI Stage Down',
        DPILock: 'DPI Sniper Lock (Hold)',
      },
      summary: {
        xClick: (count, intervalMs) => `Rapid · ${count}x / ${intervalMs}ms`,
        keyboard: (combo) => `Key · ${combo}`,
        media: (label) => `Media · ${label}`,
        shortcut: (label) => `Shortcut · ${label}`,
        dpiLock: (dpi) => `DPI Lock · ${dpi} DPI`,
        macroDefaultName: (slotId) => `Macro ${slotId}`,
        macroHold: 'Hold Loop',
        macroToggle: 'Toggle Loop',
        macroCount: (count) => `Run ${count}x`,
        disabled: 'Disabled',
      },
      xClickCount: 'Burst Count',
      xClickInterval: 'Interval (Min 10ms)',
      modifiersLabel: 'Modifiers (combinable)',
      assignedKeyLabel: 'Assigned Key (character or key name)',
      dpiLockValueLabel: (maxDpi) =>
        `Locked DPI Value (50 – ${maxDpi.toLocaleString('en-US')} DPI)`,
      macroSlotSelectLabel: 'Macro Slot (1–30)',
      macroSlotSelectAria: 'Select macro slot',
      macroSlotOption: (paddedId, name, created, count) =>
        `Slot #${paddedId} — ${name} ${created ? `(${count})` : '(Empty)'}`,
      macroExecModeLabel: 'Execution Mode',
      macroExecModes: {
        Count: 'Repeat Count',
        Hold: 'Hold Loop',
        Toggle: 'Toggle Loop',
      },
      macroRepeatLabel: 'Repeat:',
      disabledNotice: 'This button is disabled and will not trigger any input when pressed.',
      help: {
        safetyConstraint:
          'To prevent accidental lockout, at least one of the 5 main buttons must always remain assigned to Left Click.',
        bottomDpi:
          'Selects which hardware setting is toggled when pressing the physical switch on the underside of the mouse.',
        xClick: 'Sends a burst of consecutive clicks at the specified count and interval on a single press.',
        macroExecMode:
          'Repeat Count runs N times; Hold Loop repeats while held; Toggle Loop repeats until pressed again.',
      },
    },
    macro: {
      slotListHeader: 'Macro Slots (01 – 30)',
      registeredCount: (count) => `${count} / 30 Used`,
      stepsShort: (count) => `${count}`,
      emptySlot: 'Empty',
      slotMeta: (paddedId, created) => `Slot #${paddedId} · ${created ? 'Configured' : 'Empty'}`,
      defaultMacroName: (slotId) => `Macro ${slotId}`,
      macroNameAria: 'Macro name',
      createNew: '+ New Macro',
      startRecord: '● Record',
      stopRecord: '■ Stop',
      clearAll: 'Clear Events',
      deleteSlot: 'Delete Slot',
      delayModeTitle: 'Delay Mode',
      delayModes: {
        RecordDelay: 'Recorded Delay',
        CustomDelay: 'Custom Delay',
      },
      customSubModes: {
        Fixed: 'Fixed (ms)',
        Minimum: 'Minimum (No Delay)',
        Individual: 'Individual',
      },
      fixedDelayLabel: 'Fixed Delay',
      fixedDelayAria: 'Fixed delay in ms',
      manualInsertTitle: 'Insert Step Manually',
      manualDelayLabel: 'Delay',
      manualDelayAria: 'Manual insert delay ms',
      manualMouseLabel: 'Mouse Input',
      manualMouseBtnAria: 'Select mouse button',
      manualMouseActionAria: 'Select mouse action',
      manualKbLabel: 'Keyboard Input',
      manualKbKeyAria: 'Keyboard key name',
      manualKbActionAria: 'Select keyboard action',
      mouseKeys: {
        LeftClick: 'Left Click',
        RightClick: 'Right Click',
        MiddleClick: 'Middle',
        Forward: 'Forward',
        Back: 'Back',
      },
      actions: {
        Click: 'Click',
        Down: 'Down',
        Up: 'Up',
      },
      actionsShort: {
        Click: 'Click',
        Down: 'Down',
        Up: 'Up',
      },
      eventListTitle: (count) => `Event Sequence (${count} steps)`,
      recordingNow: 'Recording keyboard input in real time...',
      emptyEvents: 'No events yet. Click "Record" or use "+ Add" above to build steps.',
      eventType: {
        Delay: 'Delay',
        MouseKey: 'Mouse',
        KeyboardKey: 'Key',
      },
      stepDelayAria: (stepNum) => `Step ${stepNum} delay ms`,
      moveUpAria: (stepNum) => `Move step ${stepNum} up`,
      moveDownAria: (stepNum) => `Move step ${stepNum} down`,
      removeStepAria: (stepNum) => `Delete step ${stepNum}`,
      clearDialog: {
        kicker: 'Confirm Clear Events',
        title: 'Clear all recorded events?',
        body: (paddedId, name, count) =>
          `Deletes all ${count} event steps in Slot #${paddedId} "${name}". The slot and macro name will be kept. This action cannot be undone.`,
        confirm: 'Clear All',
      },
      deleteDialog: {
        kicker: 'Confirm Delete Slot',
        title: 'Delete this macro slot?',
        body: (paddedId, name) =>
          `Deletes Slot #${paddedId} "${name}" and all its recorded events, resetting it to empty. This action cannot be undone.`,
        confirm: 'Delete Slot',
      },
      help: {
        delayMode:
          'Recorded Delay preserves your exact typing timing; Custom Delay lets you unify, strip, or individually edit step delays.',
        customFixed: 'Sets every delay step in this macro to the exact millisecond value you specify.',
        customMinimum: 'Removes all delay steps to execute inputs at the fastest possible interval.',
        customIndividual: 'Allows editing each delay step independently in the sequence list below.',
        manualInsert:
          'Append a single Delay, Mouse, or Keyboard step directly to the end of the sequence without recording.',
      },
    },
    settings: {
      sectionGeneral: 'General',
      sectionDisplay: 'Display',
      sectionNotifications: 'Notifications',
      sectionSystem: 'System',
      languageTitle: 'Language',
      languageJa: '日本語',
      languageEn: 'English',
      guidesTitle: 'Guides',
      quickGuideButton: 'Quick Guide',
      userGuideButton: 'User Guide',
      trayResidentTitle: 'Keep Running in System Tray',
      autoStartTitle: 'Launch at Startup',
      autoStartDisabledHint: 'Turn on to configure startup mode',
      autoStartModeNormal: 'Normal Window',
      autoStartTrayTitle: 'Start in System Tray',
      autoStartMinimizedTitle: 'Start Minimized',
      taskbarDisplayTitle: 'Taskbar Display',
      taskbarDisabledHint: 'Turn on to configure visible items',
      taskbarActiveSummary: (count) => `${count} enabled`,
      trayBatteryIconTitle: 'Tray Battery Icon',
      taskbarItems: {
        taskbarShowBattery: 'Battery Level',
        taskbarShowDpi: 'DPI',
        taskbarShowPolling: 'Polling Rate',
      },
      taskbarClickThroughTitle: 'Click-Through (Lock Taskbar Widget)',
      taskbarClickThroughDesc:
        'Locks the widget in place so clicks and hover pass directly through to the taskbar behind it.',
      batteryNotificationsTitle: 'Battery Notifications',
      batteryNotifySummaryOff: 'All off',
      batteryNotifySummaryLow: (pct) => `Low ${pct}%`,
      batteryNotifySummaryFull: 'Full',
      batteryNotifySummaryTarget: (pct) => `Target ${pct}%`,
      lowBatteryNotifyTitle: 'Low Battery Alert',
      lowBatteryThresholdLabel: 'Alert Threshold',
      lowBatteryThresholdAria: 'Low battery alert threshold percentage',
      fullBatteryNotifyTitle: 'Full Charge Alert',
      chargeTargetTitle: 'Target Charge Alert / ETA',
      chargeTargetValueLabel: 'Target Level',
      chargeTargetSliderAria: 'Target charge level percentage',
      appUpdateNotifyTitle: 'Update Notifications',
      appUpdateTitle: 'App Updates',
      appUpdateVersion: (version) => `Current ${version}`,
      appUpdateCheckButton: 'Check for Updates',
      appUpdateChecking: 'Checking...',
      appUpdateUpToDate: 'Up to date',
      appUpdateCheckedAt: (time) => `Checked ${time}`,
      appUpdateAvailable: (version) => `Version ${version} available`,
      appUpdateNewAvailable: 'New version available',
      appUpdateReleaseNotesOpen: 'View release notes',
      appUpdateReleaseNotesClose: 'Hide release notes',
      appUpdateInstallButton: 'Update Now',
      appUpdateInstalling: 'Updating...',
      appUpdateDone: 'Update installed',
      appUpdateError: 'Check failed',
      telemetryOptInTitle: 'Anonymous Battery Telemetry',
      deviceInfoTitle: 'Device Info',
      mouseFwTitle: 'Mouse Firmware',
      wiredConnected: 'Wired: Connected',
      wiredDisconnected: 'Wired: Disconnected',
      simulateWiredTitle: 'Click to toggle simulated wired USB connection',
      dongleFwTitle: '2.4GHz Dongle Firmware',
      dongleConnected: '2.4GHz Receiver: Connected',
      dongleDisconnected: '2.4GHz Receiver: Disconnected',
      simulateDongleTitle: 'Click to toggle simulated 2.4GHz receiver connection',
      maintenanceTitle: 'Maintenance',
      sohResetTitle: 'Reset SOH Learning Data',
      sohResetDone: 'Reset complete',
      sohResetError: 'Reset failed',
      sohResetConfirmPrompt: 'Reset SOH data?',
      sohResetButton: 'Reset Learning',
      sohResetting: 'Resetting...',
      factoryResetTitle: 'Factory Reset',
      factoryResetButton: 'Factory Reset',
      accordionOpen: 'Open Details',
      accordionClose: 'Close',
      resetDialog: {
        kicker: 'Confirm Hardware Reset',
        title: 'Restore all factory defaults?',
        body: 'Resets DPI stages, polling rates, button assignments across Profiles 1–3, and all 30 macro slots back to factory defaults. This cannot be undone.',
        confirm: 'Reset Now',
      },
      help: {
        trayResident:
          'Keeps monitoring battery telemetry in the system tray instead of exiting when you close the window.',
        trayBatteryIcon:
          'Replaces the system tray icon with a live battery percentage indicator.',
        taskbarSettings:
          'Manage the tray battery icon and live taskbar telemetry items (Battery Level, DPI, Polling Rate) together. Turn on Click-Through to lock the widget in place so clicks and hover pass directly through to the taskbar behind it.',
        chargeTarget:
          'During wired charging, shows an extra ETA and alert for reaching a custom target charge level (50%–99%).',
        telemetryOptIn:
          'To improve battery prediction accuracy per mouse model, only anonymous statistics (model ID, polling rate, operating mode (Standard / Hyper / 20K), learned capacity in mAh, average current draw in mA, remaining runtime, firmware version, and display language (EN / JA)) are sent. No personal information such as PC name, username, IP address, or keystrokes is ever transmitted, and you can turn this off anytime.',
        sohReset:
          'Resets only Battery Health (SOH) learning data if estimates drift significantly. Settings and CSV logs are preserved.',
        factoryReset:
          'Resets all profiles, DPI stages, button bindings, and macro slots back to factory defaults.',
      },
    },
    overlay: {
      sectionTitle: 'Desktop Overlay',
      enableTitle: 'Desktop Overlay',
      detailsOpen: 'Open Details',
      detailsClose: 'Close',
      detailsDisabledHint: 'Turn on to customize overlay settings',
      activeTilesSummary: (count) => `${count} tiles`,
      clickBehaviorTitle: 'Click Behavior',
      clickBehaviorHelp:
        'Locked lets clicks pass through to games and desktop. Unlocked lets you click DPI, Hz, Mode, and Profile tiles to cycle settings and hover the Battery tile for details.',
      lockedLabel: 'Locked',
      unlockedLabel: 'Unlocked',
      monitorTitle: 'Display Monitor',
      monitorAria: 'Select display monitor',
      primaryBadge: 'Primary',
      positionTitle: 'Monitor Position',
      anchors: {
        'top-left': 'Top Left',
        'top-right': 'Top Right',
        'bottom-left': 'Bottom Left',
        'bottom-right': 'Bottom Right',
        custom: 'Custom',
      },
      minimapAria: 'Monitor placement minimap',
      minimapHint: 'Drag indicator inside monitor to place',
      posXLabel: 'Horizontal',
      posYLabel: 'Vertical',
      appearanceTitle: 'Appearance',
      opacityLabel: 'Opacity',
      scaleLabel: 'Scale',
      bgColorLabel: 'Background',
      showBackgroundHelp:
        'Turn off to render tiles with a transparent background and collapse the color controls.',
      bgColorPickerAria: 'Tile background color picker',
      bgColorHexAria: 'Tile background HEX color',
      textColorLabel: 'Text Color',
      textColorPickerAria: 'Text color picker',
      textColorHexAria: 'Text HEX color',
      showBorderLabel: 'Show Border',
      showBorderHelp: 'Draws a 1px border on each tile using the selected text color.',
      visibleTilesTitle: 'Visible Tiles',
      tileNames: {
        battery: 'Battery',
        dpi: 'DPI',
        polling: 'Hz',
        mode: 'Mode',
        profile: 'Profile',
        connection: 'Connection',
      },
      layoutEditorTitle: 'Custom Layout Editor',
      layoutEditorHelp:
        'Drag tiles freely inside the frame and resize from any of the 4 corners. Empty frame space stays click-through on the live overlay.',
      autoArrangeToggleLabel: 'Auto-Arrange',
      autoArrangeToggleHelp:
        'Automatically pushes tiles apart to prevent overlaps when dragging, resizing the frame, or toggling tiles. Turn off for freeform overlap.',
      autoArrange: {
        row: '1 Row',
        column: '1 Column',
        grid2: '2-Col Grid',
      },
      frameSizeLabel: 'Frame',
      emptyTilesHint: 'Enable at least one tile below to preview and arrange.',
      resizeHandles: {
        nw: 'Drag top-left corner to resize frame',
        ne: 'Drag top-right corner to resize frame',
        sw: 'Drag bottom-left corner to resize frame',
        se: 'Drag bottom-right corner to resize frame',
      },
      hud: {
        tileLabels: {
          battery: 'BAT',
          dpi: 'DPI',
          polling: 'HZ',
          mode: 'MODE',
          profile: 'PROF',
          connection: 'LINK',
        },
        sleep: 'SLEEP',
        offline: 'OFFLINE',
        wired: 'Wired',
        wireless: '2.4G',
        modeOff: 'STD',
        modeHyper: 'HYPER',
        mode20k: '20K',
        cycleDpiTitle: 'Click to cycle DPI stage',
        cyclePollingTitle: 'Click to cycle polling rate',
        cycleModeTitle: 'Click to cycle mode',
        cycleProfileTitle: 'Click to cycle profile',
        hoverDetailRuntime: 'Est. Runtime',
        hoverDetailCharge: 'Est. Full Charge',
      },
    },
  },
};
