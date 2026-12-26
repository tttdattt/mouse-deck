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
      bluetooth: string;
      ariaPrefix: string;
    };
    battery: {
      charging: string;
      discharging: string;
      ariaPrefix: string;
      tooltipRemaining: (rem: string, active: string, draw: string) => string;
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
    updateAvailable: string;
    exitDemo: string;
    downloadApp: string;
    backToSite: string;
    backToCollection: string;
    backToCollectionTooltip: string;
  };
  connectionGate: {
    brand: string;
    langSwitchAria: string;
    waitingTitle: string;
    waitingSub: string;
    connectBtn: string;
    connectingBtn: string;
    tryDemoBtn: string;
    notFoundNotice: string;
    confirm: {
      title: string;
      subtitle: string;
      fieldModel: string;
      fieldConnection: string;
      fieldSensor: string;
      fieldSpecs: string;
      modeWireless: string;
      modeWired: string;
      yesBtn: string;
      noBtn: string;
    };
    misdetect: {
      title: string;
      message: string;
      copyDiagnostics: string;
      copied: string;
      contactTitle: string;
      xLabel: string;
      discordLabel: string;
      copyDiscordAria: string;
      retryBtn: string;
      retryingBtn: string;
      backBtn: string;
    };
  };
  collection: {
    title: string;
    subtitle: string;
    demoBanner: string;
    rescanBtn: string;
    rescanningBtn: string;
    addDeviceBtn: string;
    onlineCount: (online: number, total: number) => string;
    statusOnlineWireless: string;
    statusOnlineWired: string;
    statusOnlineBluetooth: string;
    statusCharging: string;
    statusOffline: string;
    batteryUnknown: string;
    activeLabel: string;
    favoriteAria: string;
    specsBtnAria: (name: string) => string;
    menuAria: (name: string) => string;
    menuViewSpecs: string;
    menuSetFavorite: string;
    menuUnsetFavorite: string;
    menuChooseColorPreset: string;
    menuChangeImage: string;
    menuResetImage: string;
    menuRemove: string;
    allHiddenNotice: string;
    allHiddenSub: string;
    emptyTitle: string;
    emptySub: string;
    galleryModeOn: string;
    galleryModeOff: string;
    galleryModeToggleAria: string;
    returnConfirmDialog: {
      kicker: string;
      title: string;
      body: string;
      cancel: string;
      confirm: string;
    };
    dongleCandidate: {
      selectTitle: string;
      selectSubtitle: string;
      correctTitle: string;
      correctSubtitle: string;
      wrongMouseLink: string;
      currentLabel: string;
      notListedSelect: string;
      notListedCorrect: string;
      notListedTitle: string;
      notListedBody: string;
      openCommunity: string;
      openContact: string;
      backToList: string;
      emptyCandidates: string;
    };
    colorPresetDialog: {
      kicker: string;
      subtitle: string;
      searchPlaceholder: string;
      noMatches: string;
      selectedBadge: string;
      resetToDefault: string;
      close: string;
      editionSectionLabel: string;
      colorSectionLabel: string;
      hardwareLockedBadge: string;
      hardwareLockedHint: string;
      singleColorHint: string;
      applyBtn: string;
    };
    switchDialog: {
      kicker: string;
      title: string;
      body: (name: string) => string;
      confirm: string;
      cancel: string;
      specSensor: string;
      specWeight: string;
      specMaxPolling: string;
    };
    devAddAllModelsBtn: string;
    devResetBtn: string;
    exportBtn: string;
    exportDialog: {
      kicker: string;
      title: string;
      templateLabel: string;
      templateX: string;
      templateSquare: string;
      templateStory: string;
      themeLabel: string;
      themeDark: string;
      themeMinimal: string;
      previewLabel: string;
      totalDevices: (count: number) => string;
      downloadBtn: string;
      copyBtn: string;
      copiedBtn: string;
      copyFailed: string;
      emptyNotice: string;
    };
    offlineDialog: {
      kicker: string;
      title: (name: string) => string;
      body: string;
      waitingHint: string;
      connectedReady: string;
      switchNowBtn: string;
      rescanBtn: string;
      cancel: string;
    };
    removeDialog: {
      kicker: string;
      title: string;
      body: (name: string) => string;
      confirm: string;
      cancel: string;
    };
    addDialog: {
      kicker: string;
      title: string;
      subtitle: string;
      searchPlaceholder: string;
      allBrands: string;
      addedLabel: string;
      addBtn: string;
      noMatches: string;
      close: string;
    };
    addWizard: {
      step1Kicker: string;
      step1Title: string;
      step1Methods: [string, string, string];
      step1Guide: string;
      detectBtn: string;
      detectingBtn: string;
      rescanHintBtn: string;
      detectedCount: (count: number) => string;
      notFoundTitle: string;
      notFoundSub: string;
      selectToContinueHint: string;
      viewSupportedLink: string;
      catalogKicker: string;
      catalogTitle: string;
      catalogSubtitle: string;
      catalogBackToStep1: string;
      catalogViewSpecsHint: string;
      step2Kicker: string;
      step2Title: string;
      step2Subtitle: string;
      step2AutoDetectedBadge: string;
      step2StandardModelHint: string;
      step2BackBtn: string;
      step2RegisterBtn: string;
      step2RegisteringBtn: string;
    };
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
    stageCountTitleMax: (max: number) => string;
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
    bluetoothMode: string;
    lod: string;
    lodSub: string;
    lodAria: string;
    lodModeStandard: string;
    lodModePrecise: string;
    preciseLodAria: string;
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
      '15min': string;
      '20min': string;
      '25min': string;
      '30min': string;
      Off: string;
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
    buttonCombinations: string;
    hyperDialog: {
      kicker: string;
      title: string;
      body: string;
      confirm: string;
    };
    help: {
      pollingRate: string;
      lod: string;
      preciseLod: string;
      debounce: string;
      angleTune: string;
      sleepTime: string;
      sensorSection: string;
      hyperMode: string;
      fps20k: string;
      motionSync: string;
      angleSnap: string;
      rippleControl: string;
      buttonCombinations: string;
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
    todayUsage: string;
    todayDrain: (value: string) => string;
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
    estimateBasisTitle: string;
    estimateBasisSummary: (params: {
      pollingHz: string;
      modeLabel: string;
      expectedHours: string;
      official1k: string;
      dutyPct: string;
    }) => string;
    estimateBasisPollingMode: string;
    estimateBasisOfficial1k: string;
    estimateBasisExpectedAtHz: string;
    estimateBasisActiveDuty: string;
    weeklyTitle: string;
    weeklyModeUsage: string;
    weeklyModeDrain: string;
    weeklyNoData: string;
    weeklyTotalUsage: string;
    weeklyTotalDrain: string;
    weeklyTooltipUsage: (value: string) => string;
    weeklyTooltipDrain: (value: string) => string;
    chargeHistoryTitle: string;
    chargeCyclesLabel: string;
    chargeCyclesUnit: string;
    lastFullChargeLabel: string;
    unrecorded: string;
    changeLogFolderLink: string;
    logFolderUpdated: string;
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
      todayUsage: string;
      mouseUsage: string;
      activityRate: string;
      perModeLearning: string;
      lowBatteryNotify: string;
      fullBatteryNotify: string;
    };
  };
  buttons: {
    mouseViewSwitch: string;
    mouseViewShapeHelp: string;
    universalShapeHelp: string;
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
    sectionCollection: string;
    sectionDisplay: string;
    sectionNotifications: string;
    sectionSystem: string;
    languageTitle: string;
    languageJa: string;
    languageEn: string;
    startupBehaviorTitle: string;
    startupBehaviorOptions: {
      collection: string;
      last_active: string;
      favorite: string;
    };
    collectionGrayOfflineTitle: string;
    collectionHideOfflineTitle: string;
    collectionGalleryModeTitle: string;
    backToCollectionTitle: string;
    backToCollectionDesc: string;
    backToCollectionButton: string;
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
    mouseModelTitle: string;
    mouseFwTitle: string;
    wiredConnected: string;
    wiredDisconnected: string;
    simulateWiredTitle: string;
    dongleFwTitle: string;
    dongleConnected: string;
    dongleDisconnected: string;
    bluetoothConnected: string;
    bluetoothDisconnected: string;
    hardwareSpecsTitle: string;
    simulateDongleTitle: string;
    maintenanceTitle: string;
    disconnectMouseTitle: string;
    disconnectMouseDesc: string;
    disconnectMouseButton: string;
    supportTitle: string;
    supportDesc: string;
    supportCopyDiagnostics: string;
    supportCopyBtn: string;
    supportCopied: string;
    supportXLabel: string;
    supportDiscordLabel: string;
    supportCopyDiscordAria: string;
    supportEmailLabel: string;
    supportOpenContactBtn: string;
    supportLogFolderLabel: string;
    supportLogFolderBtn: string;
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
    disconnectDialog: {
      title: string;
      body: string;
      cancel: string;
      confirm: string;
    };
    help: {
      trayResident: string;
      trayBatteryIcon: string;
      taskbarSettings: string;
      chargeTarget: string;
      telemetryOptIn: string;
      factoryReset: string;
      startupBehavior: string;
      collectionGrayOffline: string;
      collectionHideOffline: string;
      collectionGalleryMode: string;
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
      bluetooth: string;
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
  guide: {
    bmsTier: {
      empirical: string;
      specBaseline: string;
    };
    welcome: {
      title: string;
      langSwitchAria: string;
      unconnectedTitle: string;
      unconnectedBody: string;
      connectedTitle: (deviceName: string) => string;
      connectedBody: (params: {
        deviceName: string;
        specSummary: string;
        bmsTier: string;
      }) => string;
      bmsHighlightTitle: string;
      bmsHighlightBody: string;
      trayHighlightTitle: string;
      trayHighlightBody: string;
      footerNote: string;
      openFullGuide: string;
      cta: string;
    };
    userGuide: {
      modalTitle: string;
      modalSubtitle: (deviceName: string) => string;
      langSwitchAria: string;
      closeAria: string;
      closeButton: string;
      prevButton: string;
      nextButton: string;
      overviewNav: string;
      overviewTitle: string;
      overviewLead: (deviceName: string) => string;
      overviewAutoDetectHeading: string;
      overviewAutoDetectTag: string;
      overviewAutoDetectBody: string;
      overviewTabsHeading: string;
      overviewTabsTag: string;
      overviewTabsBody: string;
      overviewSyncHeading: string;
      overviewSyncTag: string;
      overviewSyncBody: (profileCount: number) => string;
      overviewLangHeading: string;
      overviewLangTag: string;
      overviewLangBody: string;
      bmsNav: string;
      bmsTitle: string;
      bmsLead: (bmsTier: string) => string;
      bmsPrecisionHeading: string;
      bmsPrecisionTag: (bmsTier: string) => string;
      bmsPrecisionBody: (bmsTier: string) => string;
      bmsRuntimeHeading: string;
      bmsRuntimeTag: string;
      bmsRuntimeBody: string;
      bmsTodayUsageHeading: string;
      bmsTodayUsageTag: string;
      bmsTodayUsageBody: string;
      bmsChargeHeading: string;
      bmsChargeTag: string;
      bmsChargeBody: string;
      bmsSpecSyncHeading: string;
      bmsSpecSyncTag: string;
      bmsSpecSyncBody: string;
      bmsTelemetryHeading: string;
      bmsTelemetryTag: string;
      bmsTelemetryBody: string;
      controlsNav: string;
      controlsTitle: string;
      controlsLead: string;
      controlsButtonsHeading: string;
      controlsButtonsTag: string;
      controlsButtonsBody: string;
      controlsMacroHeading: string;
      controlsMacroTag: (slots: number) => string;
      controlsMacroBody: (slots: number) => string;
      controlsTrayHeading: string;
      controlsTrayTag: string;
      controlsTrayBody: string;
      controlsOverlayHeading: string;
      controlsOverlayTag: string;
      controlsOverlayBody: string;
      controlsOverlayBullets: string[];
      deviceTitle: (deviceName: string) => string;
      deviceLead: (deviceName: string) => string;
      deviceSpecsHeading: string;
      deviceSpecsBody: (params: {
        deviceName: string;
        sensor?: string;
        batteryCapacityMah?: number;
        maxWirelessHz: number;
        minDpi: number;
        maxDpi: number;
        dpiStep: number;
        bmsTier: string;
      }) => string;
      deviceSpecsBullets: {
        sensor: (sensor: string) => string;
        battery: (mah: number) => string;
        polling: (wirelessRange: string, wiredRange: string) => string;
        dpi: (minDpi: number, maxDpi: number, dpiStep: number, stages: number) => string;
        bms: (tier: string) => string;
      };
      devicePollingHeading: string;
      devicePollingTag: (wirelessRange: string, wiredRange: string) => string;
      devicePollingBody: (params: {
        deviceName: string;
        wirelessRange: string;
        wiredRange: string;
        maxWirelessHz: number;
      }) => string;
      deviceHyperHeading: string;
      deviceHyperTag: (has20k: boolean) => string;
      deviceHyperBody: (has20k: boolean) => string;
      deviceFeaturesHeading: string;
      deviceFeaturesTag: (count: number) => string;
      deviceFeaturesBody: (debounceMin: number, debounceMax: number) => string;
      deviceBottomDpiHeading: string;
      deviceBottomDpiTag: (profileCount: number) => string;
      deviceBottomDpiBody: (profileCount: number, optionsText: string) => string;
      deviceDockHeading: string;
      deviceDockTag: string;
      deviceDockBody: string;
      featureLabels: {
        lod: (options: string) => string;
        preciseLod: (options: string) => string;
        motionSync: string;
        angleTune: string;
        rippleControl: string;
        angleSnap: string;
        hyperMode: string;
        fps20k: string;
        buttonCombinations: string;
        xyIndependent: string;
        bottomDpi: string;
        onboardMacros: (slots: number) => string;
        profiles: (count: number) => string;
      };
    };
  };
  webLanding: {
    navTryDemo: string;
    navDevices: string;
    navFinder: string;
    langSwitchAria: string;
    heroKicker: string;
    heroTitle: string;
    heroSub: string;
    downloadPrimary: string;
    tryDemoSecondary: string;
    metaOs: string;
    metaPortable: string;
    screenshotAlt: string;
    carouselAria: string;
    carouselPrevAria: string;
    carouselNextAria: string;
    carouselDotAria: (index: number, total: number, label: string) => string;
    carouselSlidePreview: string;
    carouselSlideCollection: string;
    carouselVideoPlay: string;
    carouselVideoPause: string;
    carouselVideoPlayAria: string;
    carouselVideoPauseAria: string;
    carouselFullscreenOpen: string;
    carouselFullscreenExit: string;
    carouselFullscreenDialogAria: string;
    carouselZoomInAria: string;
    carouselZoomOutAria: string;
    carouselZoomResetAria: string;
    screenshotFallbackTitle: string;
    screenshotFallbackSub: string;
    screenshotFallbackBtn: string;
    featuresSectionTitle: string;
    featuresSectionKicker: string;
    viewSupportedDevicesLink: string;
    features: Array<{
      id: string;
      title: string;
      body: string;
      tag: string;
    }>;
    smartScreenTitle: string;
    smartScreenBody: string;
    smartScreenSteps: string;
    smartScreenNote: string;
    footerAbout: string;
    footerAboutLinkLabel: string;
    footerAboutLinkAria: string;
    footerContact: string;
    footerTerms: string;
    footerPrivacy: string;
    footerX: string;
    footerDiscord: string;
    footerGithub: string;
    copyBtn: string;
    copiedBtn: string;
    copyDiscordAria: string;
  };
  announcements: {
    sectionKicker: string;
    sectionTitle: string;
    modalTitle: string;
    bellAria: (unread: number) => string;
    unreadBadgeAria: (unread: number) => string;
    pinnedLabel: string;
    filterAll: string;
    categories: {
      upcoming_update: string;
      upcoming_device: string;
      changelog: string;
    };
    emptyAll: string;
    emptyCategory: string;
    openLink: string;
    moreBtn: string;
    closeBtn: string;
  };
  webDevices: {
    backToHome: string;
    backToCollection: string;
    kicker: string;
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    searchClearAria: string;
    brandFilterLabel: string;
    brandAll: string;
    filterButton: string;
    filterDrawerTitle: string;
    filterDrawerCloseAria: string;
    filterDrawerReset: string;
    filterDrawerApply: (count: number) => string;
    clearAllFilters: string;
    removeFilterAria: (label: string) => string;
    filterPollingTitle: string;
    filterPollingWireless: string;
    filterPollingWired: string;
    filterSensorTitle: string;
    filterMainSwitchTitle: string;
    filterShowAll: (remaining: number) => string;
    filterShowLess: string;
    filterConnectivityTitle: string;
    connectivityWired: string;
    connectivityWireless: string;
    connectivityBluetooth: string;
    filterMaxDpiTitle: string;
    filterBatteryTitle: string;
    filterReleaseYearTitle: string;
    rangeMinAria: (label: string) => string;
    rangeMaxAria: (label: string) => string;
    featureFilterLabel: string;
    filter8k: string;
    filterDual8k: string;
    filterEmpirical: string;
    showingCount: (shown: number) => string;
    resetFilters: string;
    loadingText: string;
    errorTitle: string;
    errorDescription: string;
    retryBtn: string;
    emptyTitle: string;
    emptyDescription: string;
    emptyDatasetTitle: string;
    emptyDatasetDescription: string;
    specBrand: string;
    specShapeSize: string;
    specPolling: string;
    specSensor: string;
    variationsCount: (count: number) => string;
    colorsCount: (count: number) => string;
    editionsCount: (count: number) => string;
    extraEditionsCount: (count: number) => string;
    sortLabel: string;
    sortRecommended: string;
    sortReleaseDesc: string;
    sortReleaseAsc: string;
    sortWeightAsc: string;
    sortWeightDesc: string;
    sortNameAsc: string;
    shuffleRecommendedAria: string;
    finderLink: string;
    footerRequestHint: string;
  };
  mouseFinder: {
    kicker: string;
    title: string;
    subtitle: string;
    backToDevices: string;
    backToHome: string;
    loadingText: string;
    errorTitle: string;
    errorDescription: string;
    retryBtn: string;
    stepCounter: (current: number, total: number) => string;
    matchingCount: (count: number) => string;
    prevStep: string;
    nextStep: string;
    skipStep: string;
    neutralSkipLabel: string;
    showResults: string;
    skipToResults: string;
    changeMode: string;
    roles: {
      gate: string;
      fit: string;
      preference: string;
    };
    landing: {
      modesHeading: string;
      visualCaption: string;
      visualScaleText: string;
      openCompareDirectly: string;
      modes: {
        quick: {
          title: string;
          desc: string;
          countLabel: string;
        };
        normal: {
          title: string;
          desc: string;
          countLabel: string;
        };
        deep: {
          title: string;
          desc: string;
          countLabel: string;
        };
      };
    };
    questions: {
      referenceMouse: {
        title: string;
        searchPlaceholder: (total: number) => string;
        skipBtn: string;
        clearMouse: string;
        noMatch: string;
        selectedHint: string;
      };
      referenceAdjust: {
        title: string;
        subtitle: string;
        size: {
          label: string;
          smaller: string;
          same: string;
          larger: string;
        };
        weight: {
          label: string;
          lighter: string;
          same: string;
          heavier: string;
        };
        moreDetailsToggle: string;
        fineShapeHeading: string;
        length: {
          label: string;
          shorter: string;
          same: string;
          longer: string;
        };
        width: {
          label: string;
          narrower: string;
          same: string;
          wider: string;
        };
        palmContact: {
          label: string;
          less: string;
          same: string;
          more: string;
        };
        sideButtons: {
          label: string;
          fewerMisclicks: string;
          betterMore: string;
          ok: string;
        };
        painPointsHeading: string;
        painPointsHint: string;
        painPoints: {
          pinky_cramp: string;
          slippery: string;
          click_too_heavy: string;
          click_too_light: string;
          side_button_misclick: string;
          side_button_hard_to_press: string;
          palm_fatigue: string;
        };
      };
      useCase: {
        title: string;
        hint: string;
        fpsTps: string;
        mmoMoba: string;
        allRound: string;
        workPortable: string;
        any: string;
      };
      grip: {
        title: string;
        palmShort: string;
        clawShort: string;
        fingertipShort: string;
        palm: string;
        claw: string;
        fingertip: string;
        any: string;
        clawSubtypes: {
          rear: string;
          middle: string;
          fingertipLeaning: string;
          none: string;
        };
      };
      movementStyle: {
        title: string;
        hint: string;
        aimHeading: string;
        aimWrist: string;
        aimArm: string;
        aimMixed: string;
        liftHeading: string;
        liftOften: string;
        liftSometimes: string;
        liftRarely: string;
        any: string;
      };
      handSize: {
        title: string;
        measureHint: string;
        rulerFallbackHint: string;
        tipLabel: string;
        wristLabel: string;
        small: string;
        medium: string;
        large: string;
        any: string;
      };
      connectivity: {
        title: string;
        hint: string;
        wireless24g: string;
        bluetooth: string;
        wired: string;
        any: string;
        matchModeLabel: string;
        matchAll: string;
        matchAny: string;
      };
      shape: {
        title: string;
        symmetrical: string;
        ergonomicRight: string;
        ergonomicLeft: string;
        any: string;
        leftHandedCheckbox: string;
        leftHint: string;
      };
      weight: {
        title: string;
        ultralight: string;
        light: string;
        medium: string;
        heavy: string;
        any: string;
      };
      sideButtons: {
        title: string;
        hint: string;
        none: string;
        onePlus: string;
        exactTwo: string;
        two: string;
        threePlus: string;
        any: string;
      };
      charging: {
        title: string;
        lightweightOverBattery: string;
        longBattery: string;
        any: string;
      };
      shellPreference: {
        title: string;
        hint: string;
        holesHeading: string;
        holesSolid: string;
        holesPerforatedOk: string;
        materialHeading: string;
        materialResin: string;
        materialMetalCarbon: string;
        either: string;
        skipBoth: string;
      };
      handWidth: {
        title: string;
        measureHint: string;
        measureSubHint: string;
        narrow: string;
        medium: string;
        wide: string;
        any: string;
      };
      palmContact: {
        title: string;
        full: string;
        balanced: string;
        minimal: string;
        any: string;
      };
      polling: {
        title: string;
        hint: string;
        learnMoreLink: string;
        modalTitle: string;
        overviewHeading: string;
        overviewBody: string;
        benefitHeading: string;
        benefitBody: string;
        cautionHeading: string;
        cautionBody: string;
        guideHeading: string;
        guideBody: string;
        hz8000: string;
        hz4000: string;
        hz1000: string;
        any: string;
      };
      clickFeel: {
        title: string;
        lightFast: string;
        crispFirm: string;
        any: string;
      };
      releaseFreshness: {
        title: string;
        preferNew: string;
        preferClassic: string;
        any: string;
      };
    };
    results: {
      modeBestMatch: string;
      modeCompare: string;
      matchScoreLabel: string;
      matchScoreInsufficientHint: string;
      topPickBadge: string;
      candidateRank: (rank: number) => string;
      roleLabels: {
        top_match: string;
        alt_brand: string;
        lighter_pick: string;
        steady_pick: string;
        runner_up: string;
      };
      siblingsToggleShow: (count: number) => string;
      siblingsToggleHide: string;
      pageIndicator: (current: number, total: number) => string;
      totalAnalyzed: (total: number) => string;
      viewSpecsBtn: string;
      specsShortBtn: string;
      addToCompareBtn: string;
      inCompareBadge: string;
      actionMoreCandidates: string;
      actionEditConditions: string;
      actionRestart: string;
      subSectionTitle: string;
      subSectionDesc: string;
      subAngleLabels: {
        alt_brand: string;
        alt_lighter: string;
        alt_size: string;
        alt_pick: string;
      };
      specWeight: string;
      specDimensions: string;
      specShapeSize: string;
      specSensor: string;
      specPolling: string;
      specConnectivity: string;
      specReleaseYear: string;
      specBattery: string;
      compareTitle: string;
      compareCount: (current: number, max: number) => string;
      compareScaleBadge: string;
      compareHint: string;
      compareSelectHint: string;
      alignLabel: string;
      alignCenter: string;
      alignRear: string;
      alignFront: string;
      gridScaleLegend: string;
      appearanceOriginal: string;
      appearanceTint: string;
      dragToReorderHint: string;
      dragHandleAria: string;
      baselineTag: string;
      opacityLabel: string;
      tintLabel: string;
      showLayerAria: string;
      hideLayerAria: string;
      removeFromCompareAria: string;
      addAnyModelBtn: string;
      addAnyModelPlaceholder: (total: number) => string;
      addAnyModelEmpty: string;
      compareMaxReached: string;
      diffLength: string;
      diffWidth: string;
      diffHeight: string;
      diffWeight: string;
      diffBaseLabel: string;
      quickSummaryLabel: string;
      redoSpecificQuestion: string;
      noConditionsSelected: string;
      singleEditUpdateBtn: string;
      questionShortLabels: Record<
        | 'referenceMouse'
        | 'referenceAdjust'
        | 'useCase'
        | 'grip'
        | 'movementStyle'
        | 'handSize'
        | 'connectivity'
        | 'shape'
        | 'weight'
        | 'sideButtons'
        | 'charging'
        | 'shellPreference'
        | 'handWidth'
        | 'palmContact'
        | 'polling'
        | 'clickFeel'
        | 'releaseFreshness',
        string
      >;
      filters: {
        brandLabel: string;
        brandAll: string;
        eraLabel: string;
        eraAll: string;
        eraRecent: string;
        eraClassic: string;
        shellLabel: string;
        shellAll: string;
        shellSolid: string;
        shellPerforated: string;
        shellMagnesium: string;
        switchLabel: string;
        switchAll: string;
        switchOptical: string;
        switchMechanical: string;
        clearFilters: string;
        filteredEmptyTitle: string;
        filteredEmptyAction: string;
      };
    };
  };
  webAbout: {
    kicker: string;
    title: string;
    backToHome: string;
    developerHeading: string;
    developerBody: string;
    backgroundHeading: string;
    backgroundBody: string;
    valuesHeading: string;
    values: Array<{
      id: 'lightweight' | 'clean' | 'accurate' | 'transparent';
      title: string;
      body: string;
    }>;
    linksHeading: string;
    linksBody: string;
  };
  webTerms: {
    kicker: string;
    title: string;
    subtitle: string;
    lastUpdatedLabel: string;
    lastUpdatedDate: string;
    backToHome: string;
    navAria: string;
    section1Nav: string;
    section2Nav: string;
    section3Nav: string;
    section4Nav: string;
    section1Heading: string;
    section1Paragraphs: string[];
    section2Heading: string;
    section2Paragraphs: string[];
    section2AntiCheatTitle: string;
    section2AntiCheatBody: string;
    section3Heading: string;
    section3LicenseTitle: string;
    section3LicenseBody: string;
    section3ProhibitedTitle: string;
    section3ProhibitedItems: string[];
    section4Heading: string;
    section4AmendmentTitle: string;
    section4AmendmentBody: string;
    section4ContactTitle: string;
    section4ContactBody: string;
    section4ContactLinkLabel: string;
  };
  webPrivacy: {
    kicker: string;
    title: string;
    subtitle: string;
    lastUpdatedLabel: string;
    lastUpdatedDate: string;
    backToHome: string;
    navAria: string;
    section1Nav: string;
    section2Nav: string;
    section3Nav: string;
    section4Nav: string;
    section1Heading: string;
    section1Lead: string;
    section1TelemetryTitle: string;
    section1TelemetryBadge: string;
    section1TelemetryBody: string;
    section1TelemetryItems: string[];
    section1WebsiteTitle: string;
    section1WebsiteBody: string;
    section1NeverTitle: string;
    section1NeverBody: string;
    section1NeverItems: string[];
    section2Heading: string;
    section2OptOutTitle: string;
    section2OptOutBody: string;
    section2OptOutSteps: string[];
    section2LocalTitle: string;
    section2LocalBody: string;
    section2LocalDeleteNote: string;
    section3Heading: string;
    section3Lead: string;
    section3ColService: string;
    section3ColPurpose: string;
    section3Endpoints: Array<{
      service: string;
      purpose: string;
    }>;
    section4Heading: string;
    section4AmendmentTitle: string;
    section4AmendmentBody: string;
    section4ContactTitle: string;
    section4ContactBody: string;
    section4ContactLinkLabel: string;
  };
  webContact: {
    kicker: string;
    title: string;
    subtitle: string;
    backToHome: string;
    backToSettings: string;
    navAria: string;
    section1Nav: string;
    section2Nav: string;
    formHeading: string;
    formLead: string;
    fieldNameLabel: string;
    fieldNameOptional: string;
    fieldNamePlaceholder: string;
    fieldEmailLabel: string;
    fieldEmailRequired: string;
    fieldEmailPlaceholder: string;
    fieldCategoryLabel: string;
    categories: {
      bug: string;
      device: string;
      feature: string;
      legal: string;
      other: string;
    };
    fieldSubjectLabel: string;
    fieldSubjectRequired: string;
    fieldSubjectPlaceholder: string;
    fieldMessageLabel: string;
    fieldMessageRequired: string;
    fieldMessagePlaceholder: string;
    fieldMessageHint: string;
    fieldDiagnosticsLabel: string;
    fieldDiagnosticsOptional: string;
    fieldDiagnosticsWebPlaceholder: string;
    fieldDiagnosticsWebHint: string;
    fieldDiagnosticsAppPlaceholder: string;
    fieldDiagnosticsAppIdleHint: string;
    fieldDiagnosticsAppHint: string;
    addDiagnosticsBtn: string;
    removeDiagnosticsBtn: string;
    submitBtn: string;
    submittingBtn: string;
    successTitle: string;
    successBody: string;
    sendAnotherBtn: string;
    errorTitle: string;
    errorDirectEmailNote: string;
    errors: {
      invalid_email: string;
      subject_required: string;
      subject_too_long: string;
      message_too_short: string;
      message_too_long: string;
      diagnostics_too_long: string;
      rate_limited: string;
      delivery_failed: string;
      network_error: string;
      unknown: string;
    };
    leaveConfirm: {
      title: string;
      body: string;
      discardBtn: string;
      backBtn: string;
    };
    directHeading: string;
    directLead: string;
    directXLabel: string;
    directDiscordLabel: string;
    directEmailLabel: string;
    copyEmailAria: string;
    discordCommunityTitle: string;
    discordCommunityDesc: string;
    discordCommunityBtn: string;
  };
  hardwareSpecs: {
    modalKicker: string;
    tierEmpirical: string;
    tierSpecBaseline: string;
    empty: string;
    variationsColorTitle: string;
    variationsEditionTitle: string;
    edition: string;
    brand: string;
    sensor: string;
    trackingSpeed: string;
    mcu: string;
    mainSwitch: string;
    encoder: string;
    weight: string;
    dimensions: string;
    shapeSize: string;
    shellMaterial: string;
    coating: string;
    feet: string;
    buttonCount: string;
    connectivity: string;
    maxPolling: string;
    dpiRange: string;
    batteryCapacity: string;
    officialRuntime: string;
    includedDongle: string;
    releaseYear: string;
    wirelessShort: string;
    wiredShort: string;
    dpiStepSuffix: (step: number) => string;
    officialHoursValue: (hours: number) => string;
    buttonCountValue: (count: number) => string;
    copyLink: string;
    linkCopied: string;
  };
  webDemoLock: {
    badgeLabel: string;
    modalKicker: string;
    modalDescription: string;
    downloadLatestBtn: string;
    viewDownloadPageBtn: string;
    lockedFeatureHint: string;
  };
  updateCompletedModal: {
    title: string;
    whatsNewLabel: string;
    fallbackNotes: string;
    confirmBtn: string;
    closeAria: string;
  };
  updateConfirmModal: {
    title: string;
    description: string;
    whatsNewLabel: string;
    fallbackNotes: string;
    cancelBtn: string;
    updateBtn: string;
    updatingBtn: string;
    retryBtn: string;
    errorMessage: string;
    closeAria: string;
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
        bluetooth: 'Bluetooth',
        ariaPrefix: '接続状態',
      },
      battery: {
        charging: '充電中',
        discharging: '放電中',
        ariaPrefix: 'バッテリー残量',
        tooltipRemaining: (rem, active, draw) =>
          `残り${rem} (連続操作 ${active}) · 消費 ${draw}`,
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
      updateAvailable: 'アプリの更新があります',
      exitDemo: 'デモ終了・接続へ',
      downloadApp: 'Windows 版をダウンロード',
      backToSite: 'サイトへ戻る',
      backToCollection: 'コレクション',
      backToCollectionTooltip: 'コレクションに戻る',
    },
    connectionGate: {
      brand: 'MOUSE DECK',
      langSwitchAria: '表示言語の切替',
      waitingTitle: 'マウスが接続されていません',
      waitingSub: '接続して最高のマウス管理体験を始めましょう',
      connectBtn: '接続する',
      connectingBtn: '接続確認中...',
      tryDemoBtn: 'デモを見る',
      notFoundNotice:
        'マウスが見つかりませんでした。USB またはレシーバーの接続を確認してください',
      confirm: {
        title: '接続が確認できました',
        subtitle: 'あなたのマウスはこれですか？',
        fieldModel: '検出モデル',
        fieldConnection: '接続方式',
        fieldSensor: 'センサー',
        fieldSpecs: '最大仕様',
        modeWireless: '2.4GHz 無線',
        modeWired: '有線接続',
        yesBtn: 'はい、このマウスです',
        noBtn: '違うマウスです',
      },
      misdetect: {
        title: '検出サポート',
        message:
          'マウスが正しく検出されていない可能性があります。再試行するか、開発者までお問い合わせください。',
        copyDiagnostics: '診断情報をコピー',
        copied: 'コピーしました',
        contactTitle: '開発者への連絡先',
        xLabel: 'X (Twitter)',
        discordLabel: 'Discord ID',
        copyDiscordAria: 'Discord ID をコピー',
        retryBtn: '再試行',
        retryingBtn: '再確認中...',
        backBtn: '戻る',
      },
    },
    collection: {
      title: 'マイマウスコレクション',
      subtitle: '使うマウスを選択',
      demoBanner: 'Web ライブデモ · 3 ブランドのマウスを切り替えて全機能を体験できます',
      rescanBtn: '再スキャン',
      rescanningBtn: 'スキャン中...',
      addDeviceBtn: 'デバイスを追加',
      onlineCount: (online, total) => `${online} / ${total} オンライン`,
      statusOnlineWireless: '2.4GHz',
      statusOnlineWired: '有線接続',
      statusOnlineBluetooth: 'Bluetooth',
      statusCharging: '充電中',
      statusOffline: 'オフライン',
      batteryUnknown: '--%',
      activeLabel: '選択中',
      favoriteAria: 'お気に入りマウス',
      specsBtnAria: (name) => `${name} の詳細スペックを表示`,
      menuAria: (name) => `${name} のメニューを開く`,
      menuViewSpecs: '詳細スペック',
      menuSetFavorite: 'お気に入りに設定',
      menuUnsetFavorite: 'お気に入りを解除',
      menuChooseColorPreset: '公式カラー・コラボを選択',
      menuChangeImage: '画像を変更',
      menuResetImage: '画像を初期状態に戻す',
      menuRemove: 'コレクションから削除',
      allHiddenNotice: 'オフラインのマウスが非表示になっています',
      allHiddenSub: 'マウスを接続するか、「設定」または再スキャンから確認してください。',
      emptyTitle: 'まだマウスが登録されていません',
      emptySub: '対応マウスを接続すると自動でコレクションに追加されます。',
      galleryModeOn: '閲覧モード ON',
      galleryModeOff: '閲覧モード OFF',
      galleryModeToggleAria: '閲覧モードを切り替え',
      returnConfirmDialog: {
        kicker: 'コレクションへ戻る',
        title: 'コレクションに戻りますか？',
        body: 'バッテリーの学習は継続されます。',
        cancel: 'キャンセル',
        confirm: '戻る',
      },
      dongleCandidate: {
        selectTitle: '接続中のマウスを選択',
        selectSubtitle: '同じドングルを使う複数モデルが見つかりました',
        correctTitle: 'この中にありますか？',
        correctSubtitle: '正しいモデルを選ぶと即座に切り替わります',
        wrongMouseLink: '違うマウスですか？',
        currentLabel: '現在',
        notListedSelect: 'この中にない場合',
        notListedCorrect: '一覧に見つからない場合',
        notListedTitle: '未対応モデルのご案内',
        notListedBody:
          'まだ登録されていないモデルです。コミュニティまたはお問い合わせからお知らせください。',
        openCommunity: 'コミュニティで報告',
        openContact: 'お問い合わせへ',
        backToList: '候補一覧に戻る',
        emptyCandidates: '共通ドングルに該当する候補が見つかりませんでした。',
      },
      colorPresetDialog: {
        kicker: 'エディション・カラー選択',
        subtitle: 'モデル固有のエディションとカラーバリエーションを選択できます。',
        searchPlaceholder: 'カラー名で検索...',
        noMatches: '該当するカラーが見つかりません',
        selectedBadge: '選択中',
        resetToDefault: '初期状態に戻す',
        close: '閉じる',
        editionSectionLabel: 'エディション',
        colorSectionLabel: 'カラーバリエーション',
        hardwareLockedBadge: '自動判別済み',
        hardwareLockedHint: '接続中の実機 ID からエディションが自動判別されているため固定されています。',
        singleColorHint: 'このエディションは専用カラー 1 種のみです。',
        applyBtn: '適用する',
      },
      switchDialog: {
        kicker: 'デバイス選択',
        title: 'このマウスを使いますか？',
        body: (name) => `${name} の設定画面を開きます。`,
        confirm: '使う',
        cancel: 'キャンセル',
        specSensor: 'センサー',
        specWeight: '重量',
        specMaxPolling: '最大ポーリング',
      },
      devAddAllModelsBtn: '全モデル追加',
      devResetBtn: 'リセット',
      exportBtn: '画像を書き出す',
      exportDialog: {
        kicker: 'COLLECTION EXPORT',
        title: 'コレクション画像を書き出す',
        templateLabel: 'レイアウトサイズ',
        templateX: 'X (1200×675)',
        templateSquare: '正方形 (1080×1080)',
        templateStory: '縦長 (1080×1920)',
        themeLabel: '背景テーマ',
        themeDark: 'ダーク',
        themeMinimal: 'ミニマル',
        previewLabel: 'プレビュー',
        totalDevices: (count) => `登録マウス ${count} 台`,
        downloadBtn: 'PNG をダウンロード',
        copyBtn: 'クリップボードにコピー',
        copiedBtn: 'コピーしました',
        copyFailed: 'コピーに失敗しました（PNG ダウンロードをご利用ください）',
        emptyNotice: 'コレクションにマウスが登録されていません。',
      },
      offlineDialog: {
        kicker: 'オフラインデバイス',
        title: (name) => `${name} はオフラインです`,
        body: '現在接続されていません。USB ケーブルまたは 2.4GHz レシーバーを接続してください。',
        waitingHint: '接続を自動で検知しています...',
        connectedReady: '接続を検出しました。設定画面を開けます。',
        switchNowBtn: 'このマウスを使う',
        rescanBtn: '再スキャン',
        cancel: 'キャンセル',
      },
      removeDialog: {
        kicker: 'コレクション削除',
        title: 'コレクションから削除しますか？',
        body: (name) =>
          `${name} をコレクション一覧から削除します。マウス本体の設定やバッテリー学習データは消えません。`,
        confirm: '削除する',
        cancel: 'キャンセル',
      },
      addDialog: {
        kicker: '対応デバイス一覧',
        title: 'デバイスを手動追加',
        subtitle: 'まだ接続していない対応マウスを事前にコレクションへ登録できます。',
        searchPlaceholder: 'モデル名・ブランド・エディション名で検索...',
        allBrands: 'すべて',
        addedLabel: '登録済み',
        addBtn: '追加',
        noMatches: '該当する対応マウスが見つかりません',
        close: '閉じる',
      },
      addWizard: {
        step1Kicker: 'STEP 1 / 2 · 未登録デバイスの検出',
        step1Title: '新しいマウスを追加',
        step1Methods: ['USB 有線', '2.4GHz レシーバー', 'Bluetooth'],
        step1Guide: 'のいずれかの方法でマウスを接続してください。',
        detectBtn: 'マウスを検出',
        detectingBtn: '検出中...',
        rescanHintBtn: 'もう一度検出する',
        detectedCount: (count) => `未登録の接続マウスを ${count} 台検出しました`,
        notFoundTitle: '未登録の接続マウスが見つかりませんでした',
        notFoundSub:
          'マウスの電源や USB ケーブル・2.4GHz レシーバー・Bluetooth 接続を確認して、もう一度検出してください。',
        selectToContinueHint: 'クリックして次へ',
        viewSupportedLink: '対応デバイス一覧を見る',
        catalogKicker: '対応デバイス一覧',
        catalogTitle: 'MOUSE DECK 対応マウス',
        catalogSubtitle: 'クリックすると各機種の詳細ハードウェアスペックを確認できます。',
        catalogBackToStep1: '検出画面へ戻る',
        catalogViewSpecsHint: '詳細スペック',
        step2Kicker: 'STEP 2 / 2 · エディション・カラー選択',
        step2Title: 'エディション・カラーを確認',
        step2Subtitle: 'お手持ちのカラーバリエーションまたはコラボモデルを選択して登録します。',
        step2AutoDetectedBadge: '自動判別済み',
        step2StandardModelHint: '標準モデルとしてコレクションへ登録します。',
        step2BackBtn: '戻る',
        step2RegisterBtn: 'コレクションに登録',
        step2RegisteringBtn: '登録中...',
      },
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
      stageCountTitleMax: (max) => `DPIステージ数 (1〜${max}段階)`,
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
      bluetoothMode: 'Bluetooth',
      lod: 'LOD (リフトオフディスタンス)',
      lodSub: '検知高度',
      lodAria: 'LOD選択',
      lodModeStandard: '標準',
      lodModePrecise: '精密 (0.1mm)',
      preciseLodAria: '精密 LOD 選択 (mm)',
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
        '15min': '15分',
        '20min': '20分',
        '25min': '25分',
        '30min': '30分',
        Off: 'オフ',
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
      buttonCombinations: 'ボタン組み合わせ操作',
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
        preciseLod:
          '対応センサーでは 0.7mm〜1.7mm の範囲を 0.1mm 刻みで細かく設定できます。マウスパッドの厚みや表面素材に合わせて最適化できます。',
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
        buttonCombinations:
          'オンにすると、マウス本体のボタン同時押しで DPI やポーリングレートをアプリを開かずに切り替えられます。誤操作を防ぎたい場合はオフにしてください。',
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
      todayUsage: '今日の使用時間',
      todayDrain: (value) => `今日の消費 ${value}`,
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
      estimateBasisTitle: '推定の根拠',
      estimateBasisSummary: ({ pollingHz, modeLabel, expectedHours, official1k, dutyPct }) =>
        `${pollingHz} · ${modeLabel}（1000Hz 公称 ${official1k} → 現在設定目安 ${expectedHours} · 稼働率 ${dutyPct}）`,
      estimateBasisPollingMode: '現在の設定',
      estimateBasisOfficial1k: '公称最大 (1K)',
      estimateBasisExpectedAtHz: '現在設定の目安',
      estimateBasisActiveDuty: 'アクティブ稼働率',
      weeklyTitle: '過去 7 日間の使用・消費',
      weeklyModeUsage: '使用時間',
      weeklyModeDrain: '消費量 (%)',
      weeklyNoData: '直近 7 日間の履歴データはまだありません',
      weeklyTotalUsage: '7日間合計使用',
      weeklyTotalDrain: '7日間合計消費',
      weeklyTooltipUsage: (value) => `使用時間: ${value}`,
      weeklyTooltipDrain: (value) => `消費量: -${value}`,
      chargeHistoryTitle: '充電サイクルと満充電履歴',
      chargeCyclesLabel: '充電サイクル',
      chargeCyclesUnit: '回',
      lastFullChargeLabel: '最終満充電',
      unrecorded: '--',
      changeLogFolderLink: 'ログ保存フォルダを変更',
      logFolderUpdated: '保存先フォルダを変更しました',
      help: {
        virtualBms:
          'マウスの実使用データと本体からのバッテリー情報を組み合わせて学習し、残り駆動時間・精密残量・消費状況をリアルタイムに解析する仮想バッテリー管理システムです。',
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
        todayUsage:
          '今日マウスを操作した累計時間と、放電によるバッテリー消費量の合計を表示します。日付が変わると自動でリセットされます。',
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
      mouseViewShapeHelp:
        'ボタン配置の確認・選択用として全機種共通のマウスイラストを表示しています。実際の本体形状や底面レイアウトとは異なる場合があります。',
      universalShapeHelp:
        '本アプリでは、すべての対応機種で共通の標準マウス図（6ボタン基準）を使用しています。ボタン番号と割り当て位置の目安としてご利用ください。',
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
      sectionCollection: 'コレクション・起動',
      sectionDisplay: '表示',
      sectionNotifications: '通知',
      sectionSystem: 'システム',
      languageTitle: '表示言語',
      languageJa: '日本語',
      languageEn: 'English',
      startupBehaviorTitle: '起動時の画面',
      startupBehaviorOptions: {
        collection: 'コレクション画面',
        last_active: '前回の状態を維持（推奨）',
        favorite: 'お気に入りマウス',
      },
      collectionGrayOfflineTitle: 'オフラインのマウスをグレー表示',
      collectionHideOfflineTitle: 'オフラインのマウスを非表示',
      collectionGalleryModeTitle: '閲覧モード',
      backToCollectionTitle: 'マイマウスコレクション',
      backToCollectionDesc: '登録済みのマウス一覧画面へ戻り、別のマウスへ切り替えたり管理したりできます。',
      backToCollectionButton: 'コレクションに戻る',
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
      mouseModelTitle: 'マウス名',
      mouseFwTitle: 'マウス本体ファームウェア',
      wiredConnected: '有線: 接続中',
      wiredDisconnected: '有線: 未接続',
      simulateWiredTitle: 'クリックで有線接続状態を切替',
      dongleFwTitle: '2.4GHz ドングルファームウェア',
      dongleConnected: '2.4GHz レシーバー: 接続中',
      dongleDisconnected: '2.4GHz レシーバー: 未接続',
      bluetoothConnected: 'Bluetooth: 接続中',
      bluetoothDisconnected: 'Bluetooth: 未接続',
      hardwareSpecsTitle: 'ハードウェアスペック',
      simulateDongleTitle: 'クリックで 2.4GHz レシーバー接続状態を切替',
      maintenanceTitle: 'メンテナンス',
      disconnectMouseTitle: 'マウス接続の解除',
      disconnectMouseDesc: '現在のマウスとの接続を切り、最初の接続待機画面へ戻ります。',
      disconnectMouseButton: '接続を切る',
      supportTitle: 'サポート・お問い合わせ',
      supportDesc: '不具合や誤認識、ご要望がある場合は診断情報を添えてご連絡ください。',
      supportCopyDiagnostics: '診断情報をコピー',
      supportCopyBtn: 'コピー',
      supportCopied: 'コピーしました',
      supportXLabel: 'X (Twitter)',
      supportDiscordLabel: 'Discord',
      supportCopyDiscordAria: 'Discord ID をコピー',
      supportEmailLabel: 'メールでお問い合わせ',
      supportOpenContactBtn: 'お問い合わせを開く',
      supportLogFolderLabel: 'バッテリーログ保存先',
      supportLogFolderBtn: 'フォルダを変更',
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
      disconnectDialog: {
        title: 'マウスの接続を解除しますか？',
        body: '現在のマウスとの接続を解除し、最初の接続待機画面に戻ります。マウス本体の設定は消えません。',
        cancel: 'キャンセル',
        confirm: '接続を解除',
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
        factoryReset:
          '全プロファイル・DPI・ボタン割り当て・登録マクロを工場出荷時設定へ戻します。',
        startupBehavior:
          'アプリ起動時に最初に開く画面を選びます。「前回の状態を維持（推奨）」では、マウス画面で終了した場合は次回も同じマウス画面、コレクション画面で終了した場合は次回もコレクション画面を開きます（対象マウスが未接続の場合はコレクション画面を表示）。',
        collectionGrayOffline:
          'オンにすると、コレクション画面で未接続のマウスカードをグレースケールで控えめに表示します。',
        collectionHideOffline:
          'オンにすると、接続中（オンライン）のマウスだけをコレクション画面に表示します。',
        collectionGalleryMode:
          'コレクション画面の余計な表示を省き、マウスを綺麗に鑑賞できます。コレクション画面でも左画面端にカーソルを合わせると閲覧モードのオン／オフができます。',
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
        bluetooth: 'Bluetooth',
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
    guide: {
      bmsTier: {
        empirical: '実機キャリブレーション済み（V16）',
        specBaseline: '公式スペック基準＋自動学習モデル',
      },
      welcome: {
        title: 'MOUSE DECK へようこそ',
        langSwitchAria: 'ガイドの表示言語',
        unconnectedTitle: 'マイマウスコレクション（自動判別）',
        unconnectedBody:
          '26 メーカー・675 機種の対応マウスをコレクションで一括管理し、複数台の接続状態やバッテリー残量をひと目で確認しながらワンクリックで切り替えられます。',
        connectedTitle: (deviceName) => `接続中：${deviceName}`,
        connectedBody: ({ deviceName, specSummary, bmsTier }) =>
          `${deviceName}（${specSummary}）を検出しました。${bmsTier} による Virtual BMS と機種仕様に合わせた設定項目を利用できます。`,
        bmsHighlightTitle: 'コレクション一括管理 ＆ Virtual BMS',
        bmsHighlightBody:
          '複数マウスのバッテリー残量を一覧表示しつつ、普段使いで残り時間や充電時間を自動学習。自由配置できるデスクトップオーバーレイも搭載しています。',
        trayHighlightTitle: 'トレイ常駐・タスクバー・自動更新',
        trayHighlightBody:
          'ウィンドウを閉じてもトレイ常駐でき、タスクバー表示や上部バーからのワンクリック更新にも対応しています。',
        footerNote:
          'アプリ本体の言語変更やこの案内の再表示は、いつでも「設定 → 一般」から行えます。',
        openFullGuide: '詳しいガイドを見る',
        cta: 'はじめる',
      },
      userGuide: {
        modalTitle: 'MOUSE DECK ユーザーガイド',
        modalSubtitle: (deviceName) => `アプリ共通ガイド ＆ ${deviceName} リファレンス`,
        langSwitchAria: 'ガイドの表示言語',
        closeAria: 'ユーザーガイドを閉じる',
        closeButton: '閉じる',
        prevButton: '前の項目',
        nextButton: '次の項目',
        overviewNav: 'アプリ概要',
        overviewTitle: 'アプリ概要・基本操作',
        overviewLead: (deviceName) =>
          `MOUSE DECK は、接続中の ${deviceName} をはじめ 26 メーカー・675 機種の対応マウスを一括管理できる軽量デスクトップハブです。`,
        overviewAutoDetectHeading: 'マイマウスコレクション・マウスファインダー・マウス比較',
        overviewAutoDetectTag: '26 メーカー · 675 機種対応',
        overviewAutoDetectBody:
          '「+ デバイスを追加」の 2 ステップウィザード（USB 有線・2.4GHz レシーバー・Bluetooth での検出 → エディション／カラー選択）で簡単にコレクションへ登録でき、複数台の接続状態やバッテリー残量を一覧で確認できます。対応デバイス一覧から手のサイズや持ち方に合う候補を探すマウスファインダーや、最大 6 台のエディション／カラー実像を 1:1 実寸キャリブレーション付きで重ねられる独立したマウス比較ページも利用できます。',
        overviewTabsHeading: '5 タブ構成と統合ホーム画面',
        overviewTabsTag: 'ホーム | ボタン | マクロ | バッテリー | 設定',
        overviewTabsBody:
          '画面は全 5 タブで構成されています。起動直後の「ホーム」タブにバッテリー概要・DPI・ポーリングレート・各種センサー調整を集約し、詳細なバッテリー診断は「バッテリー」、割り当てやマクロは「ボタン」「マクロ」タブで行えます。',
        overviewSyncHeading: 'オンボード同期と自動保存',
        overviewSyncTag: 'リアルタイム同期',
        overviewSyncBody: (profileCount) =>
          profileCount > 1
            ? `変更した設定は接続中のマウスへ自動で同期され、ヘッダー右上の保存ステータスから同期状態を確認できます。最大 ${profileCount} つのオンボードプロファイルを切り替えて用途ごとに使い分けられます。`
            : '変更した設定は接続中のマウスへ自動で同期され、ヘッダー右上の保存ステータスから同期状態を確認できます。',
        overviewLangHeading: '表示言語・ガイド・アップデート',
        overviewLangTag: '設定 → 一般 / 上部バー',
        overviewLangBody:
          'アプリ全体の表示言語とガイド再表示は「設定 → 一般」から操作できます。新しいバージョンがあるときは通常画面・コレクション画面どちらの上部バーにも「アプリの更新があります」が表示され、クリックして変更点を確認したうえですぐに自動再起動つきでアップデートできます。起動時のアップデート通知は「設定 → 通知」から管理できます。',
        bmsNav: 'バッテリー診断',
        bmsTitle: 'Virtual BMS・バッテリー診断',
        bmsLead: (bmsTier) =>
          `${bmsTier} を搭載。ホームタブ上部のバッテリー概要で残り時間と精密残量をすぐ確認でき、バッテリータブでは消費電流・寿命・使用状況ログまで詳しく確認できます。`,
        bmsPrecisionHeading: '精密バッテリー残量と本体表示の違い',
        bmsPrecisionTag: (bmsTier) => `${bmsTier} · ホーム ＆ バッテリー`,
        bmsPrecisionBody: (bmsTier) =>
          `マウス本体の残量報告は負荷による電圧変動が大きく粗い整数刻みです。${bmsTier} を採用した Virtual BMS がアクティブ・アイドル・スリープ時の消費電流を連続積算し、本体％の合間を 0.01% 単位で滑らかに推定します。`,
        bmsRuntimeHeading: '推定残り駆動時間の予測ロジック',
        bmsRuntimeTag: '短期・長期の稼働率',
        bmsRuntimeBody:
          '直近の短期稼働率と普段の長期稼働率にモード別の消費電力モデルを組み合わせ、「普段使いペースの残り時間」と「連続操作ベース予測」を算出します。残り 1 時間未満になると自動的に分表示へ切り替わります。',
        bmsTodayUsageHeading: '今日の使用時間とバッテリー消費',
        bmsTodayUsageTag: '日次トラッキング',
        bmsTodayUsageBody:
          'バッテリータブでは、今日マウスを操作した累計時間と放電によるバッテリー消費量の合計を確認できます。日々の使用時間や消費ペースの目安として活用でき、日付が変わると自動でリセットされます。',
        bmsChargeHeading: '充電時間予測・通知・目標充電',
        bmsChargeTag: '設定 → 通知',
        bmsChargeBody:
          '有線充電中は満充電までの残り時間を予測します。「設定 → 通知 → バッテリー通知」を展開すると、低残量通知・満充電通知に加え、任意の目標残量（50〜99%）までの充電時間予測と通知を管理できます。',
        bmsSpecSyncHeading: '接続マウスのスペック自動取得 ＆ 機種別学習分離',
        bmsSpecSyncTag: 'オンライン同期 · 機種別自動分離',
        bmsSpecSyncBody:
          '接続中のマウス 1 機種分のスペック定義を自動で取得し、バッテリー残量や残り駆動時間の予測モデルへ反映します（オフライン環境でもアプリ内蔵スペックでそのまま動作）。複数のマウスを繋ぎ替えて使っても、BMS 学習データと充電学習データは機種ごとに自動分離して保存されるため、互いの学習が混ざることはありません。',
        bmsTelemetryHeading: '匿名バッテリーデータの提供',
        bmsTelemetryTag: '設定 → システム · デフォルト オン',
        bmsTelemetryBody:
          '機種ごとのバッテリー予測精度を向上させるため、匿名化されたバッテリー統計（機種 ID・ポーリングレート・動作モード（通常 / Hyper / 20K）・学習容量 mAh・平均消費電流 mA・残り時間・FW 版・表示言語（EN / JA））のみを送信します（初期設定はオン）。PC 名・ユーザー名・IP・キー入力などの個人情報は一切送信せず、「設定 → システム」からいつでもオフにできます。',
        controlsNav: 'ボタン・マクロ・オーバーレイ',
        controlsTitle: 'ボタン・マクロ・トレイ・オーバーレイ',
        controlsLead:
          'ボタン割り当て・マクロ編集・タスクバー常駐・デスクトップオーバーレイを一元管理できます。',
        controlsButtonsHeading: 'ボタン割り当てと左クリック保護',
        controlsButtonsTag: 'ボタンタブ',
        controlsButtonsBody:
          'マウス各ボタンへ対応カテゴリの機能を自由に割り当てられます。ボタンタブでは全機種共通の標準マウス図（6 ボタン基準）を位置の目安として表示し、誤って操作不能にならないよう主要ボタンのうち最低 1 つは常に左クリックを維持する安全保護が働きます。',
        controlsMacroHeading: 'マクロ記録とディレイ制御',
        controlsMacroTag: (slots) =>
          slots > 0 ? `オンボード ${slots} スロット` : 'マクロ非対応機種',
        controlsMacroBody: (slots) =>
          slots > 0
            ? `最大 ${slots} スロットのオンボードマクロを録画または手動ステップ追加で作成できます。実測ディレイとカスタムディレイ（固定 ms・最小間隔・個別編集）を切り替え可能です。`
            : '現在接続中の機種はオンボードマクロの保存に対応していません。対応機種を接続するとマクロ編集・割り当てを利用できます。',
        controlsTrayHeading: 'トレイ常駐 ＆ タスクバー表示（クリック透過対応）',
        controlsTrayTag: '設定 → 一般 / 表示',
        controlsTrayBody:
          '「設定 → 一般」のトレイ常駐でウィンドウを閉じても裏でバッテリー学習を継続でき、「設定 → 表示」のタスクバー表示（マスター ON/OFF ＋ 詳細アコーディオン）からトレイ残量アイコン・バッテリー残量・DPI・ポーリングレートの表示をまとめて管理できます。さらに「クリック操作を無効化（裏へ貫通）」をオンにするとウィジェットが完全固定され、クリックやホバーが裏のタスクバーへそのまま反応します。',
        controlsOverlayHeading: 'デスクトップオーバーレイ HUD',
        controlsOverlayTag: '設定 → 表示',
        controlsOverlayBody:
          '画面上にバッテリー・DPI・Hz・モード・プロファイル・接続状態を常時表示できます。詳細設定は折りたたみアコーディオン式で、必要なときだけ開いて編集できます。',
        controlsOverlayBullets: [
          'クリック挙動：「固定」はゲームやデスクトップへ完全クリック透過。「解除」はタイルクリックで DPI・Hz・モード・プロファイルを切替でき、バッテリータイルにカーソルを合わせると残り時間・充電予想時間を確認できます。',
          '0px 画面端配置 ＆ ミニマップ位置調整：4 隅プリセット・16:9 ミニマップ上のドラッグ・X/Y スライダー（0%〜100%）で画面端 0px まで隙間なく自由に配置できます。',
          'カスタム配置エディター：各タイルの実寸サイズで枠内の 0px 端まで自由にドラッグ移動でき、枠の四隅ハンドルからサイズ調整可能。「自動配列（重なり防止）」の ON/OFF にも対応しています。',
          '見た目カスタマイズ：不透明度・大きさ・文字色・枠線に加え、「背景色」の ON/OFF トグルで背景をオフにするとタイル背景が透明（背景なし）になります。',
          '余白透過：解除モードでも反応するのはタイル本体のみで、周囲の余白は常にデスクトップへクリック透過します。',
        ],
        deviceTitle: (deviceName) => `${deviceName} ハードウェアガイド`,
        deviceLead: (deviceName) =>
          `接続中の ${deviceName} のハードウェア仕様と対応機能に合わせて自動生成されたリファレンスです。`,
        deviceSpecsHeading: 'ハードウェア仕様サマリー',
        deviceSpecsBody: ({ deviceName, maxWirelessHz, minDpi, maxDpi, dpiStep, bmsTier }) =>
          `${deviceName} は無線最大 ${maxWirelessHz.toLocaleString('en-US')} Hz、${minDpi.toLocaleString('en-US')}〜${maxDpi.toLocaleString('en-US')} DPI（${dpiStep} DPI 刻み）に対応しています。バッテリー推定には「${bmsTier}」を使用します。`,
        deviceSpecsBullets: {
          sensor: (sensor) => `搭載センサー：${sensor}`,
          battery: (mah) => `公称バッテリー容量：${mah} mAh`,
          polling: (wirelessRange, wiredRange) =>
            `ポーリングレート：無線 ${wirelessRange} / 有線 ${wiredRange}`,
          dpi: (minDpi, maxDpi, dpiStep, stages) =>
            `DPI 設定：${minDpi.toLocaleString('en-US')}〜${maxDpi.toLocaleString('en-US')} DPI（${dpiStep} 刻み · 最大 ${stages} ステージ）`,
          bms: (tier) => `Virtual BMS 校正ティア：${tier}`,
        },
        devicePollingHeading: '2.4GHz 無線 ＆ USB 有線接続',
        devicePollingTag: (wirelessRange, wiredRange) => `${wirelessRange} / ${wiredRange}`,
        devicePollingBody: ({ deviceName, wirelessRange, wiredRange, maxWirelessHz }) =>
          `${deviceName} は 2.4GHz 無線接続で ${wirelessRange}（最大 ${maxWirelessHz.toLocaleString('en-US')} Hz）に対応し、USB 有線接続時は自動的に有線モード（${wiredRange}・充電同時動作）へ切り替わります。応答性重視では高レート、バッテリー持ち重視では低レートと短めのスリープ時間設定が効果的です。`,
        deviceHyperHeading: 'Hyper Mode ＆ 競技パフォーマンス設定',
        deviceHyperTag: (has20k) => (has20k ? 'Hyper Mode · 20K FPS 連動' : 'Hyper Mode 対応'),
        deviceHyperBody: (has20k) =>
          has20k
            ? 'Hyper Mode はセンサーと無線 MCU を常時最高クロックで駆動して遅延を最小化します。20K FPS トラッキングモードはセンサーのスキャンレートを 20,000 FPS に固定する拡張設定で、Hyper Mode がオンのときのみ有効化できます（Hyper Mode オフ時は自動連動でオフになります）。'
            : 'Hyper Mode を有効にするとセンサーと無線 MCU を高クロックで維持し、競技用途での応答遅延を最小化します（バッテリー消費は増加します）。',
        deviceFeaturesHeading: '対応センサー・チューニング機能',
        deviceFeaturesTag: (count) => `${count} 機能に対応`,
        deviceFeaturesBody: (debounceMin, debounceMax) =>
          `ホームタブからデバウンスタイム（${debounceMin}〜${debounceMax} ms）やスリープ時間に加え、この機種でサポートされている以下の調整機能を利用できます。`,
        deviceBottomDpiHeading: '底面 DPI スイッチ ＆ オンボードプロファイル',
        deviceBottomDpiTag: (profileCount) =>
          profileCount > 1
            ? `底面スイッチ対応 · ${profileCount} プロファイル`
            : '底面スイッチ対応',
        deviceBottomDpiBody: (profileCount, optionsText) =>
          `ボタンタブの「底面」ビューから、底面物理スイッチへ「${optionsText}」を割り当てられます。${
            profileCount > 1
              ? `すべての設定は本体オンボードの ${profileCount} プロファイルへ保存されます。`
              : '変更した設定は本体オンボードメモリへ保存されます。'
          }`,
        deviceDockHeading: 'マグネット充電ドック ＆ バッテリー同期',
        deviceDockTag: '充電ドック対応',
        deviceDockBody:
          '使用後に専用充電ドックへ置くだけで手軽に充電できます。外付けドック充電後でも Virtual BMS が残量変化を検知して自動で仮想残量を再同期します。',
        featureLabels: {
          lod: (options) => `LOD 調整（${options}）：マウス持ち上げ時のトラッキング切断高度`,
          preciseLod: (options) => `精密 LOD（${options}）：0.1mm 刻みでの検知高度微調整`,
          motionSync: 'Motion Sync：センサー読み取りを USB ポーリング周期へ同期',
          angleTune: 'Angle Tune（角度調整 -30°〜+30°）：持ち方の傾き補正',
          rippleControl: 'Ripple Control：高 DPI 時の微細なジッターを抑制',
          angleSnap: 'Angle Snapping：直線移動の補正',
          hyperMode: 'Hyper Mode：センサー ＆ MCU 最高クロック維持',
          fps20k: '20K FPS スキャン：センサー読取レート 20,000 FPS 固定',
          buttonCombinations: 'ボタン組み合わせ操作：ボタン同時押しでの DPI・Hz 切替',
          xyIndependent: 'X / Y 軸独立 DPI：横方向・縦方向を個別に感度設定',
          bottomDpi: '底面 DPI スイッチ割り当て：底面物理ボタンの機能変更',
          onboardMacros: (slots) => `オンボードマクロ：最大 ${slots} スロット保存対応`,
          profiles: (count) => `オンボードプロファイル：${count} プロファイル切替対応`,
        },
      },
    },
    webLanding: {
      navTryDemo: 'ブラウザで試す',
      navDevices: '対応デバイス一覧',
      navFinder: 'マウスファインダー',
      langSwitchAria: '表示言語の切替',
      heroKicker: 'WINDOWS DESKTOP HUB · DIRECT USB HID',
      heroTitle: 'MOUSE DECK',
      heroSub: 'ゲーミングマウスの設定とバッテリー管理を、このアプリ 1 つで。',
      downloadPrimary: 'Windows 版をダウンロード',
      tryDemoSecondary: 'デモを試す',
      metaOs: 'Windows 10/11 (x64)',
      metaPortable: 'インストール不要',
      screenshotAlt: 'MOUSE DECK メイン画面のスクリーンショット',
      carouselAria: 'アプリ画面スクリーンショット',
      carouselPrevAria: '前の画面へ',
      carouselNextAria: '次の画面へ',
      carouselDotAria: (index, total, label) => `${label}（${index} / ${total}）を表示`,
      carouselSlidePreview: 'プレビュー動画',
      carouselSlideCollection: 'コレクション',
      carouselVideoPlay: '再生',
      carouselVideoPause: '一時停止',
      carouselVideoPlayAria: 'プレビュー動画を再生（Space キー）',
      carouselVideoPauseAria: 'プレビュー動画を一時停止（Space キー）',
      carouselFullscreenOpen: '全画面で見る',
      carouselFullscreenExit: '全画面を終了',
      carouselFullscreenDialogAria: 'スクリーンショット全画面表示',
      carouselZoomInAria: '拡大',
      carouselZoomOutAria: '縮小',
      carouselZoomResetAria: '倍率を 100% にリセット',
      screenshotFallbackTitle: 'ライブ UI デモをブラウザですぐ体験',
      screenshotFallbackSub:
        'DPI・ポーリングレート・ボタン割り当て・仮想 BMS ダッシュボードの操作感をそのまま確認できます。',
      screenshotFallbackBtn: 'ライブデモを開く',
      featuresSectionKicker: 'FEATURES',
      featuresSectionTitle: 'マウス設定もバッテリー確認も、これひとつでシンプルに',
      viewSupportedDevicesLink: '対応デバイス一覧を見る',
      features: [
        {
          id: 'bms',
          tag: 'BATTERY',
          title: 'あと何時間使えるかを高精度に予測',
          body: '普段の使い方をもとに、残り使用時間・充電完了までの目安・今日の使用量をリアルタイムに表示。\n試合の途中で電池切れになる不安をなくします。',
        },
        {
          id: 'overlay',
          tag: 'OVERLAY & TASKBAR',
          title: 'ゲーム中も作業中も、画面やタスクバーで一目で確認',
          body: '画面の好きな位置に置けるオーバーレイと、Windows タスクバー＆トレイ常駐の両方に対応。\nアプリを開かずに、バッテリー残量・DPI・Hz をいつでも確認できます。',
        },
        {
          id: 'multi-mouse',
          tag: 'ALL-IN-ONE',
          title: 'DPI・Hz・ボタン設定を、1 つのアプリでまとめて管理',
          body: 'DPI・最大 8K ポーリングレート・LOD・ボタン割り当てまで細かく調整可能。\n複数メーカーの対応マウスを、メーカーごとの専用ソフトを入れずにまとめて管理できます。',
        },
        {
          id: 'oss',
          tag: 'LIGHTWEIGHT & OPEN',
          title: '軽快に動く、超軽量設計',
          body: 'ダウンロードした実行ファイルからすぐ起動でき、常駐時のメモリ消費も最小限に抑えます。\nアプリ内からの自動アップデートに対応し、ソースコードも GitHub で公開しています。',
        },
      ],
      smartScreenTitle: '初回起動時のご案内（Windows Defender SmartScreen）',
      smartScreenBody:
        '未署名のオープンソースアプリのため、初回起動時に Windows の保護警告が表示される場合があります。警告画面内の「詳細情報」をクリックし、続けて「実行」を押して起動してください。',
      smartScreenSteps: '詳細情報 → 実行',
      smartScreenNote:
        '初回起動時に Windows の保護警告が出た場合は「詳細情報」→「実行」から起動してください。',
      footerAbout: '趣味で AI を活用しながら開発している個人オープンソースプロジェクトです。',
      footerAboutLinkLabel: 'MOUSE DECK について',
      footerAboutLinkAria: 'MOUSE DECK について（開発者紹介・作った経緯）を見る',
      footerContact: 'お問い合わせ',
      footerTerms: '利用規約',
      footerPrivacy: 'プライバシーポリシー',
      footerX: 'X (Twitter)',
      footerDiscord: 'コミュニティ',
      footerGithub: 'GitHub',
      copyBtn: 'コピー',
      copiedBtn: 'コピーしました',
      copyDiscordAria: 'Discord ID をコピー',
    },
    announcements: {
      sectionKicker: 'ANNOUNCEMENTS',
      sectionTitle: 'お知らせ・更新情報',
      modalTitle: 'お知らせ',
      bellAria: (unread) =>
        unread > 0 ? `お知らせを開く（未読 ${unread} 件）` : 'お知らせを開く',
      unreadBadgeAria: (unread) => `未読 ${unread} 件`,
      pinnedLabel: '固定',
      filterAll: 'すべて',
      categories: {
        upcoming_update: 'アップデート予定',
        upcoming_device: '追加デバイス予定',
        changelog: '更新',
      },
      emptyAll: '現在お知らせはありません。',
      emptyCategory: 'このカテゴリのお知らせはありません。',
      openLink: '詳細を見る',
      moreBtn: 'もっと見る',
      closeBtn: '閉じる',
    },
    webDevices: {
      backToHome: 'トップへ戻る',
      backToCollection: 'コレクションに戻る',
      kicker: 'SUPPORTED HARDWARE',
      title: '対応デバイス一覧',
      subtitle:
        'MOUSE DECK に対応しているゲーミングマウスの一覧です。モデル名・ブランド・エディション名から検索できます。',
      searchPlaceholder: 'モデル名・ブランド・エディション名で検索...',
      searchClearAria: '検索キーワードをクリア',
      brandFilterLabel: 'メーカー',
      brandAll: 'すべて',
      filterButton: '絞り込み',
      filterDrawerTitle: '絞り込み条件',
      filterDrawerCloseAria: '絞り込みパネルを閉じる',
      filterDrawerReset: '条件をリセット',
      filterDrawerApply: (count) => `適用（${count}件表示）`,
      clearAllFilters: 'すべてクリア',
      removeFilterAria: (label) => `${label} を解除`,
      filterPollingTitle: '最大ポーリング',
      filterPollingWireless: '無線',
      filterPollingWired: '有線',
      filterSensorTitle: 'センサー',
      filterMainSwitchTitle: 'メインスイッチ',
      filterShowAll: (remaining) => `すべて表示（+${remaining}件）`,
      filterShowLess: '折りたたむ',
      filterConnectivityTitle: '接続方式',
      connectivityWired: 'USB 有線',
      connectivityWireless: '2.4GHz 無線',
      connectivityBluetooth: 'Bluetooth',
      filterMaxDpiTitle: '最大 DPI',
      filterBatteryTitle: 'バッテリー容量 (mAh)',
      filterReleaseYearTitle: '発売年',
      rangeMinAria: (label) => `${label} の最小値`,
      rangeMaxAria: (label) => `${label} の最大値`,
      featureFilterLabel: '特徴',
      filter8k: '8K 対応',
      filterDual8k: 'Dual-8K',
      filterEmpirical: '実機検証済み',
      showingCount: (shown) => `${shown} 機種`,
      resetFilters: 'フィルタをリセット',
      loadingText: '最新の対応デバイス一覧を読み込んでいます...',
      errorTitle: '対応デバイス一覧を取得できませんでした',
      errorDescription: '通信環境をご確認のうえ、しばらくしてから再度お試しください。',
      retryBtn: '再試行',
      emptyTitle: '条件に一致するデバイスがありません',
      emptyDescription: '検索キーワードや絞り込み条件を変更するか、フィルタをリセットしてください。',
      emptyDatasetTitle: '対応デバイス情報がまだ公開されていません',
      emptyDatasetDescription: 'しばらくしてから再度ご確認ください。',
      specBrand: 'メーカー',
      specShapeSize: '形状 / サイズ',
      specPolling: '最大ポーリング',
      specSensor: 'センサー',
      variationsCount: (count) => `${count} バリエーション`,
      colorsCount: (count) => `${count} カラー`,
      editionsCount: (count) => `${count} エディション`,
      extraEditionsCount: (count) => `+${count} エディション`,
      sortLabel: '並び替え',
      sortRecommended: 'おすすめ',
      sortReleaseDesc: '発売が新しい順',
      sortReleaseAsc: '発売が古い順',
      sortWeightAsc: '軽い順',
      sortWeightDesc: '重い順',
      sortNameAsc: '名前順 (A–Z)',
      shuffleRecommendedAria: 'おすすめをシャッフルし直す',
      finderLink: '自分に合ったモデルを探す',
      footerRequestHint: 'お探しのマウスがない場合は →',
    },
    mouseFinder: {
      kicker: 'マウスファインダー',
      title: 'マウスファインダー',
      subtitle:
        '持ち方や手の大きさから候補を絞り込み、実寸サイズで重ねて比較できます。',
      backToDevices: '対応デバイス一覧へ戻る',
      backToHome: 'トップへ戻る',
      loadingText: '対応マウスデータを読み込み中...',
      errorTitle: 'マウスデータを読み込めませんでした',
      errorDescription: 'ネットワーク接続をご確認のうえ、再試行してください。',
      retryBtn: '再読み込み',
      stepCounter: (current, total) => `質問 ${current} / ${total}`,
      matchingCount: (count) => `該当 ${count} 機種`,
      prevStep: '前の質問へ',
      nextStep: '次へ',
      skipStep: 'スキップして次へ',
      neutralSkipLabel: 'どちらでもよい（スキップ）',
      showResults: '診断結果を見る',
      skipToResults: '結果を見る',
      changeMode: 'モードを選び直す',
      roles: {
        gate: '必須条件',
        fit: '適合',
        preference: '好み',
      },
      landing: {
        modesHeading: '診断モードを選択',
        visualCaption: '最大 3 台を同じ縮尺で重ね、長さや横幅・くびれの違いを見比べられます。',
        visualScaleText: '実寸比（1 マス = 10 mm）',
        openCompareDirectly: '診断せずマウス比較だけ使う',
        modes: {
          quick: {
            title: '最速',
            desc: '今のマウスや持ち方・動かし方・必須条件からすぐに見つける',
            countLabel: '6〜7 問',
          },
          normal: {
            title: 'ノーマル',
            desc: '形・重さ・サイドボタン・充電や本体の作りまでしっかり探す',
            countLabel: '10〜12 問',
          },
          deep: {
            title: 'Deep',
            desc: '手の横幅・支え方・ポーリングレート・クリック感まで細かく診断する',
            countLabel: '14〜16 問',
          },
        },
      },
      questions: {
        referenceMouse: {
          title: '今使っている、または以前使ったことがあるマウスはありますか？',
          searchPlaceholder: (total) =>
            total > 0
              ? `全 ${total} 機種からモデル名・メーカー名で検索...`
              : 'モデル名・メーカー名で検索...',
          skipBtn: '分からない／初めて買う（スキップ）',
          clearMouse: '選び直す',
          noMatch: '該当するモデルが見つかりません',
          selectedHint: 'このモデルを基準に、変えたい点や不満点を比べます',
        },
        referenceAdjust: {
          title: '今のマウスと比べてどう変えたいですか？',
          subtitle: '変えたい項目だけ選んでください',
          size: {
            label: 'サイズ',
            smaller: '小さくしたい',
            same: '同じくらいがいい',
            larger: '大きくしたい',
          },
          weight: {
            label: '重さ',
            lighter: '軽くしたい',
            same: '同じくらいがいい',
            heavier: '重くてもいい',
          },
          moreDetailsToggle: 'さらに気になる点があれば（痛み・滑り・誤爆など）',
          fineShapeHeading: '個別調整（全体サイズより優先）',
          length: {
            label: '長さ',
            shorter: '短く',
            same: 'そのまま',
            longer: '長く',
          },
          width: {
            label: '横幅',
            narrower: '細く',
            same: 'そのまま',
            wider: '太く',
          },
          palmContact: {
            label: '手のひらの支え',
            less: '低く・平ら',
            same: 'そのまま',
            more: 'しっかり',
          },
          sideButtons: {
            label: 'サイドボタン',
            fewerMisclicks: '誤爆を減らす',
            betterMore: '押しやすく',
            ok: '問題なし',
          },
          painPointsHeading: '気になる不満（複数選択）',
          painPointsHint: 'なければそのまま次へ',
          painPoints: {
            pinky_cramp: '小指・薬指の擦れ',
            slippery: '滑りやすい',
            click_too_heavy: 'クリックが重い',
            click_too_light: 'クリックの誤爆',
            side_button_misclick: 'サイドボタンの誤爆',
            side_button_hard_to_press: 'サイドボタンが押しにくい',
            palm_fatigue: '手首・手のひらの疲れ',
          },
        },
        useCase: {
          title: '主な使い方',
          hint: '用途の参考として使用します',
          fpsTps: 'FPS・競技',
          mmoMoba: 'MMO・MOBA',
          allRound: 'ゲーム＋普段使い（兼用）',
          workPortable: '普段使い・仕事',
          any: 'こだわらない（スキップ）',
        },
        grip: {
          title: '持ち方',
          palmShort: 'かぶせ持ち',
          clawShort: 'つかみ持ち',
          fingertipShort: 'つまみ持ち',
          palm: 'かぶせ持ち（全体）',
          claw: 'つかみ持ち',
          fingertip: 'つまみ持ち（指先のみ）',
          any: 'わからない（スキップ）',
          clawSubtypes: {
            rear: '後ろ当て',
            middle: '真ん中',
            fingertipLeaning: '指先寄り',
            none: '指定なし',
          },
        },
        movementStyle: {
          title: '動かし方・持ち上げ頻度',
          hint: '動かし方と持ち上げ頻度は別々に選べます',
          aimHeading: '主な動かし方',
          aimWrist: '手首中心',
          aimArm: '腕中心',
          aimMixed: '手首・腕の併用',
          liftHeading: '持ち上げ頻度',
          liftOften: '多い',
          liftSometimes: '普通',
          liftRarely: '少ない',
          any: 'わからない（スキップ）',
        },
        handSize: {
          title: '手の大きさ（長さ）',
          measureHint: '測り方：中指の先〜手首の最初のしわまで',
          rulerFallbackHint: '定規がなければスマホ縦約 15cm・一万円札横 16cm を目安に',
          tipLabel: '中指の先',
          wristLabel: '手首の最初のしわ',
          small: '小さめ（S：17.5cm 以下）',
          medium: '普通（M：17.5cm 超〜19.0cm 未満）',
          large: '大きめ（L：19.0cm 以上）',
          any: 'わからない（スキップ）',
        },
        connectivity: {
          title: '接続方法・操作する手',
          hint: '必要な接続方法を選択（複数可）',
          wireless24g: '2.4GHz 無線',
          bluetooth: 'Bluetooth',
          wired: '有線',
          any: 'こだわらない（スキップ）',
          matchModeLabel: '複数選択時の条件',
          matchAll: 'すべて対応（AND）',
          matchAny: 'どれか対応（OR）',
        },
        shape: {
          title: '形状の好み',
          symmetrical: '左右対称',
          ergonomicRight: 'エルゴノミクス',
          ergonomicLeft: 'エルゴノミクス（左手用）',
          any: 'どちらでもよい（スキップ）',
          leftHandedCheckbox: '左手で操作する',
          leftHint: '左右対称・左手用エルゴを優先します',
        },
        weight: {
          title: '好みの重さ',
          ultralight: '超軽量（45g 以下）',
          light: '軽量（45g 超〜58g）',
          medium: '標準（58g 超〜75g）',
          heavy: '重め（75g 超）',
          any: 'こだわらない（スキップ）',
        },
        sideButtons: {
          title: 'サイドボタン数',
          hint: '必要なボタン数（必須条件）',
          none: 'なし',
          onePlus: '1 個以上',
          exactTwo: 'ちょうど 2 個',
          two: '2 個以上',
          threePlus: '3 個以上',
          any: 'こだわらない（スキップ）',
        },
        charging: {
          title: '軽さと電池持ち、どちらを優先？',
          lightweightOverBattery: '軽さ優先',
          longBattery: '電池持ち優先',
          any: 'どちらでもよい（スキップ）',
        },
        shellPreference: {
          title: '本体の穴と素材',
          hint: '穴の有無と素材は別々に選べます',
          holesHeading: '穴の有無',
          holesSolid: '穴なし（標準）',
          holesPerforatedOk: '穴あき可',
          materialHeading: '素材・質感',
          materialResin: '樹脂（標準）',
          materialMetalCarbon: '金属・カーボン',
          either: 'どちらでもよい',
          skipBoth: 'こだわらない（スキップ）',
        },
        handWidth: {
          title: '手の横幅',
          measureHint: '測り方：親指を除いた指の付け根付近の横幅',
          measureSubHint: '定規がなければ、クレジットカード・キャッシュカードの長い辺（約 8.5cm）と比べると目安になります',
          narrow: '細め（8.0cm 未満）',
          medium: '普通（8.0cm 以上 9.0cm 未満）',
          wide: '広め（9.0cm 以上）',
          any: 'わからない（スキップ）',
        },
        palmContact: {
          title: '手のひらの支え位置',
          full: '後ろ側',
          balanced: '真ん中',
          minimal: 'あまり当てない',
          any: 'こだわらない（スキップ）',
        },
        polling: {
          title: 'ポーリングレート',
          hint: '最低限ほしい水準（上位対応機も含みます）',
          learnMoreLink: 'ポーリングレートとは？',
          modalTitle: 'ポーリングレートとは？',
          overviewHeading: '概要',
          overviewBody: 'マウスから PC へ操作情報を送る回数です（1K＝1 秒間に 1,000 回 ／ 8K＝8,000 回）。',
          benefitHeading: '変わること',
          benefitBody: '遅延がわずかに短くなり、240Hz 以上の高リフレッシュレートモニターでは視点移動がより滑らかに感じられます。',
          cautionHeading: '注意点',
          cautionBody: '8K にするとワイヤレスの電池持ちが大きく短くなり、PC（CPU）への負荷も増えます。',
          guideHeading: '選び方の目安',
          guideBody: '多くの人は 1K〜4K で十分です。8K は 240Hz 以上のモニターと高性能 PC で競技 FPS を遊ぶ人向けです。',
          hz8000: '8K',
          hz4000: '4K 以上',
          hz1000: 'こだわらない（1K 標準）',
          any: 'こだわらない（1K 標準）',
        },
        clickFeel: {
          title: 'クリック感の好み',
          lightFast: '軽め・速め',
          crispFirm: 'しっかり・硬め',
          any: 'どちらでもよい（スキップ）',
        },
        releaseFreshness: {
          title: 'モデルの発売時期',
          preferNew: '新しいモデル優先',
          preferClassic: '定番・実績重視',
          any: 'こだわらない',
        },
      },
      results: {
        modeBestMatch: 'ベストマッチ',
        modeCompare: '複数候補・マウス比較',
        matchScoreLabel: 'マッチ度',
        matchScoreInsufficientHint: '条件を増やすとマッチ度を表示',
        topPickBadge: 'ベストマッチ',
        candidateRank: (rank) => `候補 #${rank}`,
        roleLabels: {
          top_match: 'いちばん近い本命',
          alt_brand: '別メーカーの有力対抗',
          lighter_pick: '軽さ・取り回し寄せ',
          steady_pick: '安定感・使い勝手寄せ',
          runner_up: '次点の有力候補',
        },
        siblingsToggleShow: (count) => `近似モデル ${count} 台を見る`,
        siblingsToggleHide: '近似モデルを閉じる',
        pageIndicator: (current, total) => `${current} / ${total}`,
        totalAnalyzed: (total) => `全 ${total} 機種`,
        viewSpecsBtn: '詳細スペックを見る',
        specsShortBtn: 'スペック',
        addToCompareBtn: '比較に追加',
        inCompareBadge: '比較中',
        actionMoreCandidates: 'ほかの候補を探す',
        actionEditConditions: '条件を変更する',
        actionRestart: '再診断する',
        subSectionTitle: 'こちらもどうですか？',
        subSectionDesc: 'メイン候補とは別切り口（別メーカーの近い形状・軽量モデル・サイズ違い）の提案です。',
        subAngleLabels: {
          alt_brand: '近い形状の別メーカー',
          alt_lighter: 'より軽量な代替案',
          alt_size: 'サイズ違いの別案',
          alt_pick: '注目のおすすめ別案',
        },
        specWeight: '重量',
        specDimensions: 'サイズ',
        specShapeSize: '形状 / サイズ',
        specSensor: 'センサー',
        specPolling: '最大ポーリング',
        specConnectivity: '接続方式',
        specReleaseYear: '発売年',
        specBattery: 'バッテリー',
        compareTitle: '実寸シルエット重ね合わせ比較',
        compareCount: (current, max) => `${current} / ${max} 台`,
        compareScaleBadge: '実寸比',
        compareHint: '最大 3 台を実寸のまま重ねて、サイズや形状の違いを比較できます。',
        compareSelectHint: '下の一覧またはモデル追加から比較したい 2〜3 台を選んでください。',
        alignLabel: '揃え基準',
        alignCenter: '中心基準',
        alignRear: 'リア基準',
        alignFront: 'フロント基準',
        gridScaleLegend: '1 マス = 10 mm',
        appearanceOriginal: '実像',
        appearanceTint: '色付き',
        dragToReorderHint: 'カードをドラッグして重ね順・比較基準を変更',
        dragHandleAria: 'ドラッグして並び替え',
        baselineTag: '基準',
        opacityLabel: '濃さ',
        tintLabel: '色付き',
        showLayerAria: '表示する',
        hideLayerAria: '非表示にする',
        removeFromCompareAria: '比較から外す',
        addAnyModelBtn: '好きなモデルを追加',
        addAnyModelPlaceholder: (total) =>
          total > 0 ? `メーカー名・モデル名で検索（全 ${total} 機種）...` : 'メーカー名・モデル名で検索...',
        addAnyModelEmpty: '該当するモデルが見つかりません',
        compareMaxReached: '最大 3 台まで同時に重ねられます（外してから追加してください）',
        diffLength: '全長',
        diffWidth: '全幅',
        diffHeight: '高さ',
        diffWeight: '重量',
        diffBaseLabel: '差分基準モデル',
        quickSummaryLabel: '現在の条件',
        redoSpecificQuestion: '特定の質問をやり直す',
        noConditionsSelected: '条件は未設定です',
        singleEditUpdateBtn: '更新',
        questionShortLabels: {
          referenceMouse: '基準マウス',
          referenceAdjust: '変えたい点・不満',
          useCase: '主な使い方',
          grip: '持ち方',
          movementStyle: '動かし方・持ち上げ',
          handSize: '手の長さ',
          connectivity: '接続・操作する手',
          shape: '形状',
          weight: '重さ',
          sideButtons: 'サイドボタン数',
          charging: '軽さ vs 充電',
          shellPreference: '本体の穴・素材',
          handWidth: '手の横幅',
          palmContact: '手のひらの支え',
          polling: 'ポーリングレート',
          clickFeel: 'クリック感',
          releaseFreshness: '発売時期',
        },
        filters: {
          brandLabel: 'メーカー',
          brandAll: 'すべて',
          eraLabel: '発売世代',
          eraAll: 'すべて',
          eraRecent: '2025–2026 新作',
          eraClassic: '定番・〜2024',
          shellLabel: '外観・素材',
          shellAll: 'すべて',
          shellSolid: '穴なし',
          shellPerforated: '穴あき',
          shellMagnesium: '金属・カーボン',
          switchLabel: 'スイッチ',
          switchAll: 'すべて',
          switchOptical: '光学',
          switchMechanical: 'メカニカル',
          clearFilters: '絞込解除',
          filteredEmptyTitle: 'この絞り込み条件に一致する候補がありません',
          filteredEmptyAction: '絞り込みを解除して全候補を表示',
        },
      },
    },
    webAbout: {
      kicker: 'ABOUT',
      title: 'MOUSE DECK について',
      backToHome: 'トップへ戻る',
      developerHeading: '開発者について',
      developerBody:
        '専門知識のない個人が、趣味で AI を使いながら開発しています。プロの開発ではないので至らない点もありますが、自分が普段使いする道具として気になるところをコツコツ直しながら作っています。',
      backgroundHeading: '作った経緯',
      backgroundBody:
        'もともとは自分が使っていた LAMZU MAYA 専用（旧名：MAYA DECK）として作り始めました。公式ソフトが重かったり、メーカーごとに別々のアプリを入れるのが面倒だったり、バッテリー残量が大雑把で「あとどれくらい使えるか」分かりにくいのが気になっていたのがきっかけです。実機での計測をもとにバッテリーの残り時間を推定する仕組みを作り、そのあと「他のマウスもまとめて 1 つで管理できたほうが楽だな」と思って名前を MOUSE DECK に変更。現在は 26 メーカー・675 機種に対応し、Web・アプリの両方でマウスファインダーや最大 6 台のマウス比較も行える形に広がっています。',
      valuesHeading: '意識していること',
      values: [
        {
          id: 'lightweight',
          title: '軽くて邪魔にならないこと',
          body: '常駐しても重くならず、画面の端やタスクバーに静かに収まること。',
        },
        {
          id: 'clean',
          title: '余計なものを置かないこと',
          body: '不要なボタンや紛らわしい表示をなるべく減らし、すぐ触れるシンプルな UI にすること。',
        },
        {
          id: 'accurate',
          title: 'できるだけ正確に',
          body: '26 メーカー・675 機種のスペック・寸法・エディション写真などを公式情報をもとに揃え、マウス比較や診断でもアプリと Web で同じ体験にすること。',
        },
        {
          id: 'transparent',
          title: 'オープンで透明に',
          body: 'コードは GitHub で公開しており、匿名バッテリー計測も個人情報は含めず設定からいつでもオフにできます。実寸キャリブレーション等の設定も端末内のみに保存されます。',
        },
      ],
      linksHeading: 'GitHub',
      linksBody:
        'MOUSE DECK のソースコードは GitHub で公開しています。オープンソースとして、誰でもコードの閲覧や確認ができます。',
    },
    webTerms: {
      kicker: 'TERMS OF USE',
      title: '利用規約',
      subtitle:
        'MOUSE DECK（Windows デスクトップアプリおよび公式サイト）のご利用条件、免責事項、および禁止事項について定めています。',
      lastUpdatedLabel: '最終更新日',
      lastUpdatedDate: '2026年12月25日',
      backToHome: 'トップへ戻る',
      navAria: 'ページ内ナビゲーション',
      section1Nav: '位置づけ・商標',
      section2Nav: '免責事項',
      section3Nav: 'ライセンス・禁止事項',
      section4Nav: '規約の変更・お問い合わせ',
      section1Heading: '本アプリの位置づけ・商標について',
      section1Paragraphs: [
        'MOUSE DECK（以下「本ソフトウェア」）は、個人が無償で開発・公開している非公式のオープンソースソフトウェアです。',
        '本ソフトウェアおよび公式サイトは、対応一覧に掲載されている 26 メーカー・675 機種その他いかなるハードウェアメーカー・ブランドとも提携、公認、または後援関係にありません。',
        '本ソフトウェアおよび公式サイト上に記載されている各メーカー名、製品名、ロゴマーク等の商標権・知的財産権は、すべて各権利者に帰属します。',
      ],
      section2Heading: '免責事項',
      section2Paragraphs: [
        '本ソフトウェアは無償かつ「現状有姿（AS-IS）」で提供されます。開発者は、本ソフトウェアの特定目的への適合性、完全性、正確性、有用性、および継続的な提供・動作について、明示黙示を問わず一切の保証を行いません。',
        'USB HID 通信によるハードウェア設定の書き換え、仮想 BMS によるバッテリー残量・残り使用時間の推定表示、バッテリー寿命・劣化への影響、マウスファインダーの診断結果・マウス比較（画面設定による実寸較正を含む）の参考表示、およびアプリ内自動アップデート機能の利用は、すべて利用者自身の責任において行うものとします。',
        '本ソフトウェアの利用または利用不能によって生じたデバイスの不具合、設定の初期化、データの消失、業務やプレイの中断その他一切の直接的・間接的損害について、開発者に故意または重大な過失がある場合を除き、開発者は一切の責任を負いません。',
      ],
      section2AntiCheatTitle: 'ゲームおよびアンチチート規約上の注意',
      section2AntiCheatBody:
        'マクロ機能やボタン割り当て変更機能は、プレイするオンラインゲーム・大会レギュレーション・アンチチートシステムの方針により制限または禁止されている場合があります。各ゲームの利用規約およびルールを事前に確認し、利用者自身の責任で適切にご利用ください。',
      section3Heading: 'ライセンス・禁止事項',
      section3LicenseTitle: '利用許諾・ライセンス',
      section3LicenseBody:
        '本ソフトウェアは個人利用において無料でご利用いただけます。ソースコードの閲覧・改変・再配布等の条件は、GitHub リポジトリに掲載されているオープンソースライセンスに準拠します。',
      section3ProhibitedTitle: '禁止事項',
      section3ProhibitedItems: [
        '本ソフトウェアのバイナリに対する悪意ある改変、および公式配布物や開発者になりすました不正な再配布行為',
        '公開 API・ダウンロード配信経路・匿名計測エンドポイントに対する過度な負荷送信、不正アクセス、改ざん、その他運営を妨害する行為',
        'セキュリティ機構の回避や悪用を目的としたリバースエンジニアリング、解析、その他法令・公序良俗または第三者の権利を侵害する行為',
      ],
      section4Heading: '規約の変更・お問い合わせ',
      section4AmendmentTitle: '規約の変更',
      section4AmendmentBody:
        '開発者は、機能変更や法令上の要請等に応じて、本規約の内容を随時変更できるものとします。変更後の規約は、本ページに掲載された時点から効力を生じます。',
      section4ContactTitle: 'お問い合わせ',
      section4ContactBody:
        '本規約に関するご質問、不具合・セキュリティ報告、権利者様からのご連絡は、お問い合わせページよりご連絡ください。',
      section4ContactLinkLabel: 'お問い合わせページへ',
    },
    webPrivacy: {
      kicker: 'PRIVACY POLICY',
      title: 'プライバシーポリシー',
      subtitle:
        'MOUSE DECK（Windows デスクトップアプリおよび公式サイト）における情報の取り扱い、オプトアウト手順、および外部通信先について定めています。',
      lastUpdatedLabel: '最終更新日',
      lastUpdatedDate: '2026年12月25日',
      backToHome: 'トップへ戻る',
      navAria: 'ページ内ナビゲーション',
      section1Nav: '取得する情報と利用目的',
      section2Nav: 'データの管理とオプトアウト',
      section3Nav: '外部サービスとの通信先',
      section4Nav: '変更・お問い合わせ',
      section1Heading: '取得する情報と利用目的',
      section1Lead:
        '本ソフトウェアは透明性を重視し、機能改善に必要な最小限の匿名データ以外の取得・外部送信を行いません。',
      section1TelemetryTitle: 'デスクトップアプリの匿名利用状況テレメトリ',
      section1TelemetryBadge: '設定からいつでもオフ可能',
      section1TelemetryBody:
        '対応ハードウェアのプロファイル改善、仮想 BMS のバッテリー予測精度向上、および匿名の全体オンライン／オフライン集計を目的として、Windows アプリから以下の匿名統計データを Cloudflare Workers へ送信します。',
      section1TelemetryItems: [
        'ランダムに生成された匿名識別 ID（端末や個人を特定しないランダム値）',
        '接続デバイスの種別、ポーリングレート、接続モード（有線 / 2.4GHz 無線 / Bluetooth 等）',
        'バッテリー学習メトリクス（推定容量、消費電流、残り使用時間予測、BMS 信頼度等）',
        'ファームウェアバージョン、アプリバージョン、OS 大区分（Windows 10 / 11 等）',
        '起動・終了時の匿名ハートビート（オンライン／オフライン総数の集計に使用）および HID 通信エラー回数',
      ],
      section1WebsiteTitle: '公式サイトのダウンロード計測・ブラウザ内ローカル保存',
      section1WebsiteBody:
        '公式サイトから Windows 版バイナリをダウンロードする際、配布状況の把握を目的として、バージョン、ファイル名、表示言語、国・地域の区分、参照元ドメイン、およびブラウザ・OS 種別を集計記録しています。また、マウス比較の画面設定（モニター解像度・インチ・微調整値）、表示言語、お問い合わせフォームの下書きは利用者のブラウザ内（localStorage / sessionStorage）にのみ保存され、サーバーへ送信されません。IP アドレスや個人を特定できる情報は記録・保存しません。',
      section1NeverTitle: '一切収集・送信しない情報',
      section1NeverBody:
        '個人情報や入力操作に関するデータは、本ソフトウェアのどの機能においても収集・外部送信・サーバー保存を行いません。',
      section1NeverItems: [
        'PC 名、OS ユーザー名、メールアドレス等の個人を特定できる情報（お問い合わせフォームで自ら送信した場合を除く）',
        'IP アドレス（サーバー側にも一切保存しません）',
        'デバイスのハードウェアシリアル番号',
        'キー入力履歴、ボタン割り当て・マクロの具体的な内容',
        'マウスカーソル座標、画面内容、アクティブウィンドウ情報',
      ],
      section2Heading: 'データの管理とオプトアウト',
      section2OptOutTitle: 'テレメトリ送信のオプトアウト手順',
      section2OptOutBody:
        'デスクトップアプリからの匿名テレメトリ送信は、アプリ内の設定画面からいつでもオフにできます。無効化した時点から計測データの外部送信は直ちに停止されます。',
      section2OptOutSteps: [
        'MOUSE DECK アプリを開き、上部タブから「設定（Settings）」を選択する',
        '「プライバシー / 匿名テレメトリ」項目のトグルスイッチを OFF に切り替える',
      ],
      section2LocalTitle: 'ローカル設定データ（アプリ・Web）の保存場所と削除方法',
      section2LocalBody:
        'デスクトップアプリのプロファイル設定、マイマウスコレクション、カスタム画像、およびバッテリー使用履歴ログは、利用者の PC 内のローカルデータフォルダ（例：%APPDATA%\\MOUSE DECK\\ または実行ファイルと同一フォルダ内の設定ファイル）にのみ保存されます。また、Web サイトのマウス比較の画面設定（モニター解像度・インチ・微調整値）や言語設定はブラウザの localStorage にのみ保存され、クラウドへ自動アップロードされることはありません。',
      section2LocalDeleteNote:
        'データを完全に削除したい場合は、アプリを終了したうえで上記ローカルデータフォルダまたはアプリ本体の実行ファイルを削除してください。Web 側の保存設定はブラウザのサイトデータ削除からいつでも消去できます。',
      section3Heading: '外部サービスとの通信先',
      section3Lead:
        '本ソフトウェアおよび公式サイトが行う外部ネットワーク通信は、以下のサービスのみに限定されています。',
      section3ColService: '通信先サービス',
      section3ColPurpose: '利用目的',
      section3Endpoints: [
        {
          service: 'GitHub Releases',
          purpose: '最新バージョンのアップデート確認および公式リリースバイナリのダウンロード',
        },
        {
          service: 'GitHub Raw',
          purpose: '対応デバイスカタログ、ハードウェアスペック定義、カラープリセット等の静的メタデータ取得',
        },
        {
          service: 'Cloudflare Workers',
          purpose:
            '公式サイトの配信、お知らせの配信・オンライン人数表示、ダウンロード統計集計、およびオプトアウト可能な匿名テレメトリの受信',
        },
      ],
      section4Heading: 'ポリシーの変更・お問い合わせ',
      section4AmendmentTitle: 'プライバシーポリシーの変更',
      section4AmendmentBody:
        '開発者は、機能変更や法令上の要請等に応じて、本ポリシーを随時改定できるものとします。改定後の内容は、本ページに掲載された時点から効力を生じます。',
      section4ContactTitle: 'お問い合わせ',
      section4ContactBody:
        '本ポリシーやデータの取り扱いに関するご質問・ご要望は、お問い合わせページよりご連絡ください。',
      section4ContactLinkLabel: 'お問い合わせページへ',
    },
    webContact: {
      kicker: 'CONTACT',
      title: 'お問い合わせ',
      subtitle:
        '不具合の報告、対応デバイスの追加要望、機能要望、規約やプライバシーに関するご質問はこちらからお送りください。（通常48時間以内に、内容を確認のうえ順次ご返信いたします）',
      backToHome: 'トップへ戻る',
      backToSettings: '設定に戻る',
      navAria: 'ページ内ナビゲーション',
      section1Nav: 'メールフォーム',
      section2Nav: 'その他の連絡先',
      formHeading: 'メールお問い合わせ',
      formLead: '内容を確認のうえ、必要に応じてご入力いただいたメールアドレスへ返信します。',
      fieldNameLabel: 'お名前 / ハンドルネーム',
      fieldNameOptional: '任意',
      fieldNamePlaceholder: '例：Taro / @handle',
      fieldEmailLabel: '返信先メールアドレス',
      fieldEmailRequired: '必須',
      fieldEmailPlaceholder: 'you@example.com',
      fieldCategoryLabel: 'カテゴリ',
      categories: {
        bug: '不具合報告',
        device: '対応デバイスの追加要望',
        feature: '機能要望',
        legal: '規約・プライバシー',
        other: 'その他',
      },
      fieldSubjectLabel: '件名',
      fieldSubjectRequired: '必須',
      fieldSubjectPlaceholder: '例：〇〇マウスのバッテリー残量が正しく表示されない',
      fieldMessageLabel: 'お問い合わせ内容',
      fieldMessageRequired: '必須',
      fieldMessagePlaceholder:
        'ご利用中のマウス機種名や発生状況、ご要望の内容などを簡潔にご記入ください。',
      fieldMessageHint: '5〜2,000 文字で入力してください',
      fieldDiagnosticsLabel: '診断情報',
      fieldDiagnosticsOptional: '任意',
      fieldDiagnosticsWebPlaceholder:
        'アプリの設定 → サポート・お問い合わせ からコピーした診断情報を貼り付けてください。',
      fieldDiagnosticsWebHint:
        '不具合の調査やデバイス対応の確認に役立ちます（任意・最大 4,000 文字）',
      fieldDiagnosticsAppPlaceholder:
        '「診断情報を追加」を押すと、現在のアプリ・接続デバイス情報が自動で入力されます。',
      fieldDiagnosticsAppIdleHint:
        'ボタンを押すと現在のアプリ・接続デバイス情報が添付されます。もう一度押すと解除できます。',
      fieldDiagnosticsAppHint: '自動取得された診断情報のため手動編集はできません。',
      addDiagnosticsBtn: '診断情報を追加',
      removeDiagnosticsBtn: '診断情報を解除',
      submitBtn: '送信する',
      submittingBtn: '送信中...',
      successTitle: '送信しました',
      successBody:
        'お問い合わせを受け付けました。内容を確認のうえ、必要に応じてご入力いただいたメールアドレスへ返信します。',
      sendAnotherBtn: '別のお問い合わせを送る',
      errorTitle: '送信できませんでした',
      errorDirectEmailNote: '問題が解消しない場合は、以下のメールアドレスへ直接お送りください：',
      errors: {
        invalid_email: '有効なメールアドレスを入力してください。',
        subject_required: '件名を入力してください。',
        subject_too_long: '件名は 300 文字以内で入力してください。',
        message_too_short: 'お問い合わせ内容は 5 文字以上で入力してください。',
        message_too_long: 'お問い合わせ内容は 2,000 文字以内で入力してください。',
        diagnostics_too_long: '診断情報は 4,000 文字以内で入力してください。',
        rate_limited: '短時間に送信が集中しています。しばらく時間をおいてから再度お試しください。',
        delivery_failed: 'メールの送信処理に失敗しました。しばらくしてから再度お試しください。',
        network_error:
          '送信サーバーへ接続できませんでした。通信状況をご確認のうえ再度お試しください。',
        unknown: '送信中に予期しないエラーが発生しました。時間をおいて再度お試しください。',
      },
      leaveConfirm: {
        title: '設定画面に戻りますか？',
        body: '入力中の内容はそのまま保持されます。またこの画面に戻れば続きから入力できます。',
        discardBtn: '破棄',
        backBtn: '戻る',
      },
      directHeading: 'その他の連絡先',
      directLead: 'SNS やメールから直接ご連絡いただくことも可能です。',
      directXLabel: 'X (Twitter)',
      directDiscordLabel: 'Discord',
      directEmailLabel: 'Email',
      copyEmailAria: 'メールアドレスをコピー',
      discordCommunityTitle: '公式 Discord コミュニティ',
      discordCommunityDesc:
        '質問・機種リクエスト・不具合報告・コレクション画像の共有などはDiscordで受け付けています。',
      discordCommunityBtn: 'Discordコミュニティに参加',
    },
    hardwareSpecs: {
      modalKicker: '詳細スペック',
      tierEmpirical: '実機検証済み',
      tierSpecBaseline: '公式ドライバ準拠',
      empty: '表示可能なハードウェアスペック情報がありません。',
      variationsColorTitle: 'カラー',
      variationsEditionTitle: 'エディション',
      edition: 'エディション / カラー',
      brand: 'ブランド',
      sensor: 'センサー',
      trackingSpeed: '最大速度 / 加速度',
      mcu: 'MCU',
      mainSwitch: 'メインスイッチ',
      encoder: 'エンコーダー',
      weight: '重量',
      dimensions: 'サイズ',
      shapeSize: '形状 / サイズ',
      shellMaterial: '筐体素材',
      coating: 'コーティング',
      feet: 'マウスソール',
      buttonCount: 'ボタン数',
      connectivity: '接続方式',
      maxPolling: '最大ポーリング',
      dpiRange: 'DPI 範囲 / 刻み',
      batteryCapacity: 'バッテリー容量',
      officialRuntime: '公称持続時間',
      includedDongle: '同梱レシーバー',
      releaseYear: '発売年',
      wirelessShort: '無線',
      wiredShort: '有線',
      dpiStepSuffix: (step) => `${step} 刻み`,
      officialHoursValue: (hours) => `${hours} 時間 @ 1000Hz`,
      buttonCountValue: (count) => `${count}`,
      copyLink: 'リンクをコピー',
      linkCopied: 'リンクをコピーしました',
    },
    webDemoLock: {
      badgeLabel: 'Windows',
      modalKicker: 'Windows アプリ版限定機能',
      modalDescription: 'この機能は Windows アプリ版（無料）で利用できます。',
      downloadLatestBtn: '今すぐダウンロード（最新）',
      viewDownloadPageBtn: 'ダウンロードページで詳しく見る',
      lockedFeatureHint: 'Windows アプリ版で利用可能',
    },
    updateCompletedModal: {
      title: 'アップデートが完了しました',
      whatsNewLabel: '主な変更点',
      fallbackNotes: '最新バージョンへの更新が正常に適用されました。',
      confirmBtn: 'OK',
      closeAria: '閉じる',
    },
    updateConfirmModal: {
      title: 'アップデートしますか？',
      description: 'アップデートを適用すると、アプリは自動的に再起動されます。',
      whatsNewLabel: '主な変更点',
      fallbackNotes: '最新バージョンの機能改善・不具合修正が含まれます。',
      cancelBtn: 'キャンセル',
      updateBtn: 'アップデート',
      updatingBtn: 'アップデート中...',
      retryBtn: '再試行',
      errorMessage: 'アップデートの適用に失敗しました。ネットワーク環境を確認して再試行してください。',
      closeAria: '閉じる',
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
        bluetooth: 'Bluetooth',
        ariaPrefix: 'Connection mode',
      },
      battery: {
        charging: 'Charging',
        discharging: 'Discharging',
        ariaPrefix: 'Battery level',
        tooltipRemaining: (rem, active, draw) =>
          `Est. ${rem} (Active ${active}) · Draw ${draw}`,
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
      updateAvailable: 'Update Available',
      exitDemo: 'Exit Demo',
      downloadApp: 'Download App',
      backToSite: 'Back to Site',
      backToCollection: 'Collection',
      backToCollectionTooltip: 'Back to Collection',
    },
    connectionGate: {
      brand: 'MOUSE DECK',
      langSwitchAria: 'Switch display language',
      waitingTitle: 'No Mouse Connected',
      waitingSub: 'Connect your mouse to start the ultimate mouse management experience',
      connectBtn: 'Connect',
      connectingBtn: 'Checking...',
      tryDemoBtn: 'Try Demo',
      notFoundNotice:
        'No mouse found. Please check your USB cable or wireless receiver connection.',
      confirm: {
        title: 'Connection Confirmed',
        subtitle: 'Is this your mouse?',
        fieldModel: 'Model',
        fieldConnection: 'Connection',
        fieldSensor: 'Sensor',
        fieldSpecs: 'Max Spec',
        modeWireless: '2.4GHz Wireless',
        modeWired: 'Wired',
        yesBtn: 'Yes, this is my mouse',
        noBtn: "No, that's not right",
      },
      misdetect: {
        title: 'Detection Support',
        message:
          'Your mouse may not have been detected correctly. Please retry or contact the developer.',
        copyDiagnostics: 'Copy Diagnostics',
        copied: 'Copied',
        contactTitle: 'Contact Developer',
        xLabel: 'X (Twitter)',
        discordLabel: 'Discord ID',
        copyDiscordAria: 'Copy Discord ID',
        retryBtn: 'Retry',
        retryingBtn: 'Retrying...',
        backBtn: 'Back',
      },
    },
    collection: {
      title: 'My Mouse Collection',
      subtitle: 'Select a mouse to use',
      demoBanner: 'Web Live Demo · Switch across 3 mouse brands and test every feature live',
      rescanBtn: 'Rescan',
      rescanningBtn: 'Scanning...',
      addDeviceBtn: 'Add Device',
      onlineCount: (online, total) => `${online} / ${total} Online`,
      statusOnlineWireless: '2.4GHz',
      statusOnlineWired: 'Wired',
      statusOnlineBluetooth: 'Bluetooth',
      statusCharging: 'Charging',
      statusOffline: 'Offline',
      batteryUnknown: '--%',
      activeLabel: 'Active',
      favoriteAria: 'Favorite mouse',
      specsBtnAria: (name) => `View hardware specs for ${name}`,
      menuAria: (name) => `Open menu for ${name}`,
      menuViewSpecs: 'Hardware Specs',
      menuSetFavorite: 'Set as Favorite',
      menuUnsetFavorite: 'Remove Favorite',
      menuChooseColorPreset: 'Choose Official Color / Edition',
      menuChangeImage: 'Change Image',
      menuResetImage: 'Reset to Default Image',
      menuRemove: 'Remove from Collection',
      allHiddenNotice: 'Offline mice are currently hidden',
      allHiddenSub: 'Connect a mouse, rescan, or adjust visibility in Settings.',
      emptyTitle: 'No Mice Registered Yet',
      emptySub: 'Connect any supported mouse and it will be added to your collection automatically.',
      galleryModeOn: 'Gallery Mode ON',
      galleryModeOff: 'Gallery Mode OFF',
      galleryModeToggleAria: 'Toggle Gallery Mode',
      returnConfirmDialog: {
        kicker: 'Return to Collection',
        title: 'Return to Collection?',
        body: 'Battery learning will continue.',
        cancel: 'Cancel',
        confirm: 'Return',
      },
      dongleCandidate: {
        selectTitle: 'Select Connected Mouse',
        selectSubtitle: 'Multiple models share this dongle',
        correctTitle: 'Is your mouse listed?',
        correctSubtitle: 'Select the right model to switch immediately',
        wrongMouseLink: 'Wrong mouse?',
        currentLabel: 'Current',
        notListedSelect: 'Not listed here?',
        notListedCorrect: 'Not in this list?',
        notListedTitle: 'Model Not Listed',
        notListedBody:
          'This model is not registered yet. Let us know via Community or Contact.',
        openCommunity: 'Report in Community',
        openContact: 'Contact Us',
        backToList: 'Back to list',
        emptyCandidates: 'No candidate models were found for this shared dongle.',
      },
      colorPresetDialog: {
        kicker: 'Edition & Color',
        subtitle: 'Select the edition and color variant for this mouse.',
        searchPlaceholder: 'Search color...',
        noMatches: 'No matching colors found',
        selectedBadge: 'Selected',
        resetToDefault: 'Reset to Default',
        close: 'Close',
        editionSectionLabel: 'Edition',
        colorSectionLabel: 'Color Variant',
        hardwareLockedBadge: 'Auto-Detected',
        hardwareLockedHint: 'Edition is locked because it was automatically detected from the hardware ID.',
        singleColorHint: 'This edition has a single dedicated colorway.',
        applyBtn: 'Apply',
      },
      switchDialog: {
        kicker: 'Select Device',
        title: 'Use this mouse?',
        body: (name) => `Open settings for ${name}.`,
        confirm: 'Use',
        cancel: 'Cancel',
        specSensor: 'Sensor',
        specWeight: 'Weight',
        specMaxPolling: 'Max Polling',
      },
      devAddAllModelsBtn: 'Add All Models',
      devResetBtn: 'Reset',
      exportBtn: 'Export Image',
      exportDialog: {
        kicker: 'COLLECTION EXPORT',
        title: 'Export Collection Image',
        templateLabel: 'Template Size',
        templateX: 'X (1200×675)',
        templateSquare: 'Square (1080×1080)',
        templateStory: 'Story (1080×1920)',
        themeLabel: 'Background Theme',
        themeDark: 'Dark',
        themeMinimal: 'Minimal',
        previewLabel: 'Preview',
        totalDevices: (count) => `${count} ${count === 1 ? 'Mouse' : 'Mice'}`,
        downloadBtn: 'Download PNG',
        copyBtn: 'Copy to Clipboard',
        copiedBtn: 'Copied',
        copyFailed: 'Copy failed — please use Download PNG instead.',
        emptyNotice: 'No mice are registered in your collection yet.',
      },
      offlineDialog: {
        kicker: 'Offline Device',
        title: (name) => `${name} is offline`,
        body: 'This mouse is currently disconnected. Please connect its USB cable or 2.4GHz receiver.',
        waitingHint: 'Waiting for connection automatically...',
        connectedReady: 'Connection detected. Ready to open settings.',
        switchNowBtn: 'Use This Mouse',
        rescanBtn: 'Rescan',
        cancel: 'Cancel',
      },
      removeDialog: {
        kicker: 'Remove Device',
        title: 'Remove from collection?',
        body: (name) =>
          `Remove ${name} from your collection list. Onboard mouse settings and battery learning data will remain intact.`,
        confirm: 'Remove',
        cancel: 'Cancel',
      },
      addDialog: {
        kicker: 'Supported Catalog',
        title: 'Add Device Manually',
        subtitle: 'Pre-register a supported mouse into your collection before connecting it.',
        searchPlaceholder: 'Search by model, brand, or edition...',
        allBrands: 'All',
        addedLabel: 'Added',
        addBtn: 'Add',
        noMatches: 'No matching supported mice found',
        close: 'Close',
      },
      addWizard: {
        step1Kicker: 'STEP 1 / 2 · DETECT NEW DEVICE',
        step1Title: 'Add a New Mouse',
        step1Methods: ['USB Wired', '2.4GHz Receiver', 'Bluetooth'],
        step1Guide: 'Connect your mouse using any of the methods above.',
        detectBtn: 'Detect Mouse',
        detectingBtn: 'Detecting...',
        rescanHintBtn: 'Detect Again',
        detectedCount: (count) => `Found ${count} unregistered connected ${count === 1 ? 'mouse' : 'mice'}`,
        notFoundTitle: 'No unregistered connected mice found',
        notFoundSub:
          'Make sure the mouse is powered on and connected via USB, 2.4GHz receiver, or Bluetooth, then try detecting again.',
        selectToContinueHint: 'Select to continue',
        viewSupportedLink: 'View Supported Devices',
        catalogKicker: 'SUPPORTED DEVICES',
        catalogTitle: 'Supported Gaming Mice',
        catalogSubtitle: 'Click any model to inspect its full hardware specifications.',
        catalogBackToStep1: 'Back to Detection',
        catalogViewSpecsHint: 'View Specs',
        step2Kicker: 'STEP 2 / 2 · EDITION & COLOR',
        step2Title: 'Confirm Edition & Color',
        step2Subtitle: 'Choose your official color variant or collaboration edition to complete registration.',
        step2AutoDetectedBadge: 'Auto-Detected',
        step2StandardModelHint: 'Ready to register as the standard edition.',
        step2BackBtn: 'Back',
        step2RegisterBtn: 'Add to Collection',
        step2RegisteringBtn: 'Registering...',
      },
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
      stageCountTitleMax: (max) => `DPI Stages (1–${max})`,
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
      bluetoothMode: 'Bluetooth',
      lod: 'LOD (Lift-Off Distance)',
      lodSub: 'Cutoff Height',
      lodAria: 'Select lift-off distance',
      lodModeStandard: 'Standard',
      lodModePrecise: 'Precise (0.1mm)',
      preciseLodAria: 'Select precise lift-off distance (mm)',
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
        '15min': '15m',
        '20min': '20m',
        '25min': '25m',
        '30min': '30m',
        Off: 'Off',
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
      buttonCombinations: 'Button Combinations',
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
        preciseLod:
          'Fine-tunes lift-off cutoff height from 0.7mm to 1.7mm in 0.1mm increments on supported sensors, ideal for matching specific mousepad surfaces.',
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
        buttonCombinations:
          'Allows switching DPI or polling rate directly using hardware button combinations on the mouse. Turn off to prevent accidental triggers.',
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
      todayUsage: "Today's Usage",
      todayDrain: (value) => `Today's drain ${value}`,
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
      estimateBasisTitle: 'Estimate Basis',
      estimateBasisSummary: ({ pollingHz, modeLabel, expectedHours, official1k, dutyPct }) =>
        `${pollingHz} · ${modeLabel} (1K rated ${official1k} → Est. at current Hz ${expectedHours} · Active duty ${dutyPct})`,
      estimateBasisPollingMode: 'Active Mode',
      estimateBasisOfficial1k: 'Rated Max (1K)',
      estimateBasisExpectedAtHz: 'Expected at Current Hz',
      estimateBasisActiveDuty: 'Active Duty',
      weeklyTitle: 'Last 7 Days Usage & Drain',
      weeklyModeUsage: 'Usage Time',
      weeklyModeDrain: 'Drain (%)',
      weeklyNoData: 'No daily history recorded in the last 7 days yet.',
      weeklyTotalUsage: '7-Day Usage',
      weeklyTotalDrain: '7-Day Drain',
      weeklyTooltipUsage: (value) => `Usage: ${value}`,
      weeklyTooltipDrain: (value) => `Drain: -${value}`,
      chargeHistoryTitle: 'Charge Cycles & Last Full Charge',
      chargeCyclesLabel: 'Charge Cycles',
      chargeCyclesUnit: 'cycles',
      lastFullChargeLabel: 'Last Full Charge',
      unrecorded: '--',
      changeLogFolderLink: 'Change log folder',
      logFolderUpdated: 'Log directory updated',
      help: {
        virtualBms:
          'Virtual Battery Management System that combines real mouse activity with hardware battery telemetry to estimate runtime, precision SoC, and power usage in real time.',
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
        todayUsage:
          'Shows cumulative active mouse usage time today and total battery percentage consumed by discharge. Resets automatically each day.',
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
      mouseViewShapeHelp:
        'A universal mouse diagram is used for button mapping across all supported models. The actual physical shape and bottom layout of your mouse may differ.',
      universalShapeHelp:
        'This app uses a universal standard 6-button mouse diagram across all supported models. Use it as a visual reference for button numbers and assignment positions.',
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
      sectionCollection: 'Collection & Startup',
      sectionDisplay: 'Display',
      sectionNotifications: 'Notifications',
      sectionSystem: 'System',
      languageTitle: 'Language',
      languageJa: '日本語',
      languageEn: 'English',
      startupBehaviorTitle: 'Startup Screen',
      startupBehaviorOptions: {
        collection: 'Collection',
        last_active: 'Resume last screen (Recommended)',
        favorite: 'Favorite Mouse',
      },
      collectionGrayOfflineTitle: 'Gray Out Offline Mice',
      collectionHideOfflineTitle: 'Hide Offline Mice',
      collectionGalleryModeTitle: 'Gallery Mode',
      backToCollectionTitle: 'My Mouse Collection',
      backToCollectionDesc: 'Return to your registered mice overview to switch devices or manage your collection.',
      backToCollectionButton: 'Back to Collection',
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
      mouseModelTitle: 'Mouse Model',
      mouseFwTitle: 'Mouse Firmware',
      wiredConnected: 'Wired: Connected',
      wiredDisconnected: 'Wired: Disconnected',
      simulateWiredTitle: 'Click to toggle simulated wired USB connection',
      dongleFwTitle: '2.4GHz Dongle Firmware',
      dongleConnected: '2.4GHz Receiver: Connected',
      dongleDisconnected: '2.4GHz Receiver: Disconnected',
      bluetoothConnected: 'Bluetooth: Connected',
      bluetoothDisconnected: 'Bluetooth: Disconnected',
      hardwareSpecsTitle: 'Hardware Specifications',
      simulateDongleTitle: 'Click to toggle simulated 2.4GHz receiver connection',
      maintenanceTitle: 'Maintenance',
      disconnectMouseTitle: 'Disconnect Mouse',
      disconnectMouseDesc: 'Disconnect the current mouse session and return to the connection screen.',
      disconnectMouseButton: 'Disconnect',
      supportTitle: 'Support & Feedback',
      supportDesc: 'Report bugs, misdetections, or share feedback with diagnostics attached.',
      supportCopyDiagnostics: 'Copy Diagnostics',
      supportCopyBtn: 'Copy',
      supportCopied: 'Copied',
      supportXLabel: 'X (Twitter)',
      supportDiscordLabel: 'Discord',
      supportCopyDiscordAria: 'Copy Discord ID',
      supportEmailLabel: 'Email Inquiry',
      supportOpenContactBtn: 'Open Contact Form',
      supportLogFolderLabel: 'Battery Log Directory',
      supportLogFolderBtn: 'Change Folder',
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
      disconnectDialog: {
        title: 'Disconnect mouse?',
        body: 'Disconnect from the current mouse and return to the startup connection screen. Your onboard mouse settings will not be erased.',
        cancel: 'Cancel',
        confirm: 'Disconnect',
      },
      help: {
        trayResident:
          'Keeps battery learning active in the system tray instead of exiting when you close the window.',
        trayBatteryIcon:
          'Replaces the system tray icon with a live battery percentage indicator.',
        taskbarSettings:
          'Manage the tray battery icon and live taskbar telemetry items (Battery Level, DPI, Polling Rate) together. Turn on Click-Through to lock the widget in place so clicks and hover pass directly through to the taskbar behind it.',
        chargeTarget:
          'During wired charging, shows an extra ETA and alert for reaching a custom target charge level (50%–99%).',
        telemetryOptIn:
          'To improve battery prediction accuracy per mouse model, only anonymous statistics (model ID, polling rate, operating mode (Standard / Hyper / 20K), learned capacity in mAh, average current draw in mA, remaining runtime, firmware version, and display language (EN / JA)) are sent. No personal information such as PC name, username, IP address, or keystrokes is ever transmitted, and you can turn this off anytime.',
        factoryReset:
          'Resets all profiles, DPI stages, button bindings, and macro slots back to factory defaults.',
        startupBehavior:
          'Choose which screen opens when launching MOUSE DECK. "Resume last screen (Recommended)" reopens whichever screen was active when you closed the app (falls back to Collection if that mouse is offline).',
        collectionGrayOffline:
          'Applies a subtle grayscale treatment to disconnected mouse cards in My Mouse Collection.',
        collectionHideOffline:
          'Shows only currently connected (online) mice on the My Mouse Collection screen.',
        collectionGalleryMode:
          'Hides extra UI on the Collection screen so you can admire your mice cleanly. You can also toggle Gallery Mode by hovering near the bottom-left edge of the Collection screen.',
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
        bluetooth: 'Bluetooth',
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
    guide: {
      bmsTier: {
        empirical: 'Hardware-Calibrated (V16)',
        specBaseline: 'Official Spec Baseline + Auto-Learning Model',
      },
      welcome: {
        title: 'Welcome to MOUSE DECK',
        langSwitchAria: 'Guide display language',
        unconnectedTitle: 'My Mouse Collection (Auto-Detect)',
        unconnectedBody:
          'Manage 26 brands and 675 supported mice together in one collection—monitor battery levels side by side and switch with a single click.',
        connectedTitle: (deviceName) => `Connected: ${deviceName}`,
        connectedBody: ({ deviceName, specSummary, bmsTier }) =>
          `Detected ${deviceName} (${specSummary}). Controls and Virtual BMS (${bmsTier}) are automatically tailored to your mouse.`,
        bmsHighlightTitle: 'Multi-Mouse Collection & Virtual BMS',
        bmsHighlightBody:
          'Track battery levels across your collection while automatically learning runtime and charge ETA, paired with a customizable desktop overlay.',
        trayHighlightTitle: 'Tray Resident, Taskbar & Updates',
        trayHighlightBody:
          'Stay resident in the system tray when closed, show live telemetry on your taskbar, and install new releases in one click right from the top bar.',
        footerNote:
          'You can change the app language or reopen this guide anytime under Settings → General.',
        openFullGuide: 'Open Full Guide',
        cta: 'Get Started',
      },
      userGuide: {
        modalTitle: 'MOUSE DECK User Guide',
        modalSubtitle: (deviceName) => `App Guide & ${deviceName} Reference`,
        langSwitchAria: 'Guide display language',
        closeAria: 'Close user guide',
        closeButton: 'Close',
        prevButton: 'Previous',
        nextButton: 'Next',
        overviewNav: 'App Overview',
        overviewTitle: 'App Overview & Setup',
        overviewLead: (deviceName) =>
          `MOUSE DECK is a lightweight desktop hub for managing your ${deviceName} and 675 supported mice across 26 brands in one place.`,
        overviewAutoDetectHeading: 'My Mouse Collection, MOUSE FINDER & Mouse Compare',
        overviewAutoDetectTag: '26 Brands · 675 Models',
        overviewAutoDetectBody:
          'Register new mice in two steps via "+ Add Device" (detect over USB Wired, 2.4GHz Receiver, or Bluetooth, then choose your edition or color) and monitor online status and battery levels side by side. From the Supported Devices view you can also launch MOUSE FINDER to narrow down candidates by hand size and grip, or open the standalone Mouse Compare page to overlay up to 6 models with edition/color photos and 1:1 physical screen calibration.',
        overviewTabsHeading: '5-Tab Layout & Unified Home',
        overviewTabsTag: 'Home | Buttons | Macros | Battery | Settings',
        overviewTabsBody:
          'Controls are organized across 5 focused tabs. Home combines your Battery Overview, DPI stages, Polling Rate, and sensor tuning in one view, while deep battery analytics live in Battery and remapping/macros live in Buttons & Macros.',
        overviewSyncHeading: 'Automatic Onboard Sync',
        overviewSyncTag: 'Live Sync',
        overviewSyncBody: (profileCount) =>
          profileCount > 1
            ? `Changes synchronize automatically to your mouse onboard memory. Verify live sync status from the top-right header indicator and switch across up to ${profileCount} onboard profiles anytime.`
            : 'Changes synchronize automatically to your mouse onboard memory. You can verify live sync status from the top-right header indicator anytime.',
        overviewLangHeading: 'Language, Guides & Updates',
        overviewLangTag: 'Settings → General / Top Bar',
        overviewLangBody:
          'Switch between English and Japanese or reopen guides under Settings → General. Whenever a new version is available, an "Update Available" button appears in the top bar on both the main hub and collection screen—click it to review release notes and update with automatic restart. Manage startup update notifications under Settings → Notifications.',
        bmsNav: 'Virtual BMS',
        bmsTitle: 'Virtual BMS & Battery Diagnostics',
        bmsLead: (bmsTier) =>
          `Powered by ${bmsTier}. Monitor remaining runtime and precision battery level right at the top of Home, or open Battery for power draw, health, and usage telemetry.`,
        bmsPrecisionHeading: 'Precision Battery Level vs. Hardware %',
        bmsPrecisionTag: (bmsTier) => `${bmsTier} · Home & Battery`,
        bmsPrecisionBody: (bmsTier) =>
          `Hardware battery reports jump in coarse 1% steps under load. Using ${bmsTier}, Virtual BMS continuously integrates active, idle, and sleep current draw to estimate smooth 0.01% precision between hardware steps.`,
        bmsRuntimeHeading: 'Remaining Runtime Forecast',
        bmsRuntimeTag: 'Short & Long-Term Duty',
        bmsRuntimeBody:
          'Combines your short-term and long-term activity rates with per-mode power models to forecast both typical mixed-use runtime and continuous active runtime. Durations under 1 hour display in minutes.',
        bmsTodayUsageHeading: "Today's Usage & Battery Drain",
        bmsTodayUsageTag: 'Daily Tracking',
        bmsTodayUsageBody:
          'Track your cumulative mouse usage time today alongside total battery percentage consumed by discharge directly in the Battery tab. Totals reset automatically at midnight each day.',
        bmsChargeHeading: 'Wired Charge ETA, Alerts & Target Charge',
        bmsChargeTag: 'Settings → Notifications',
        bmsChargeBody:
          'While charging via USB, Virtual BMS forecasts remaining time to full charge. Expand Battery Notifications under Settings → Notifications to configure Low Battery, Full Charge, and custom Target Charge (50%–99%) alerts and ETA.',
        bmsSpecSyncHeading: 'Automatic Mouse Spec Sync & Per-Model Learning Isolation',
        bmsSpecSyncTag: 'Online Sync · Isolated per Model',
        bmsSpecSyncBody:
          'Automatically retrieves the hardware spec definition for your currently connected mouse model and applies it to battery and runtime forecasts (seamlessly falling back to built-in specs when offline). Even when switching between multiple mice, both BMS discharge learning and charge learning data are stored separately per mouse model so calibration never mixes.',
        bmsTelemetryHeading: 'Anonymous Battery Telemetry',
        bmsTelemetryTag: 'Settings → System · On by Default',
        bmsTelemetryBody:
          'Enabled by default to improve per-model battery prediction accuracy by sharing only anonymous battery statistics (model ID, polling rate, operating mode (Standard / Hyper / 20K), learned capacity in mAh, average current draw in mA, remaining runtime, firmware version, and display language (EN / JA)). Zero personal data (no PC name, username, IP address, or keystrokes) is ever sent, and you can turn it off anytime under Settings → System.',
        controlsNav: 'Controls & Overlay',
        controlsTitle: 'Buttons, Macros, Tray & Overlay',
        controlsLead:
          'Customize hardware switches, record onboard macros, and display live telemetry via the Windows taskbar or Desktop Overlay.',
        controlsButtonsHeading: 'Button Remapping & Left-Click Guard',
        controlsButtonsTag: 'Buttons Tab',
        controlsButtonsBody:
          'Remap buttons across all categories supported by your mouse. A universal 6-button mouse diagram is displayed as a visual reference for button positions, and at least one main button always stays assigned to Left Click to prevent lockout.',
        controlsMacroHeading: 'Macro Editor & Delay Modes',
        controlsMacroTag: (slots) =>
          slots > 0 ? `${slots} Onboard Slots` : 'No Onboard Macros',
        controlsMacroBody: (slots) =>
          slots > 0
            ? `Build up to ${slots} onboard macros with real-time recording or manual Delay, Mouse, and Keyboard steps. Switch between Recorded Delay and Custom Delay (Fixed, Minimum, or Individual per-step timing).`
            : 'Your currently connected mouse does not support onboard macro storage. Connect a macro-capable mouse to edit and assign onboard macros.',
        controlsTrayHeading: 'Tray Resident & Taskbar Display (Click-Through Lock)',
        controlsTrayTag: 'Settings → General / Display',
        controlsTrayBody:
          'Keep battery tracking active in the system tray under Settings → General. Under Settings → Display, toggle Taskbar Display and expand its accordion to manage the Tray Battery Icon alongside Battery Level, DPI, and Polling Rate items. Turn on Click-Through (Lock Taskbar Widget) to lock the widget in place so clicks and hover pass directly through to the taskbar behind it.',
        controlsOverlayHeading: 'Desktop Overlay HUD',
        controlsOverlayTag: 'Settings → Display',
        controlsOverlayBody:
          'Pin live Battery, DPI, Hz, Mode, Profile, and Connection tiles directly on any monitor. Detailed controls stay neatly tucked inside a collapsible accordion until needed.',
        controlsOverlayBullets: [
          'Click Behavior: Locked passes all clicks through to games and desktop. Unlocked lets you click tiles to cycle settings and hover Battery for runtime & charge ETA details.',
          'Flush 0px Edge Positioning & Minimap: Place the overlay right up to true 0px screen edges using 4-corner presets, interactive 16:9 minimap dragging, or 0%–100% X/Y sliders.',
          'Custom Layout Editor: Drag compact, true-sized tiles freely right up to 0px frame edges and resize from all 4 corners. Toggle Auto-Arrange ON/OFF to automatically prevent tile overlaps.',
          'Appearance & Transparent Background: Adjust opacity, scale, text color, and borders, or switch Background OFF to render tiles with a transparent background.',
          'Tight Live Hit-Testing: Even in Unlocked mode, only the tiles themselves capture clicks — all surrounding space stays click-through to the desktop.',
        ],
        deviceTitle: (deviceName) => `${deviceName} Hardware Guide`,
        deviceLead: (deviceName) =>
          `Automatically generated hardware reference tailored to your connected ${deviceName} specification.`,
        deviceSpecsHeading: 'Hardware Spec Summary',
        deviceSpecsBody: ({ deviceName, maxWirelessHz, minDpi, maxDpi, dpiStep, bmsTier }) =>
          `${deviceName} supports up to ${maxWirelessHz.toLocaleString('en-US')} Hz wireless polling and ${minDpi.toLocaleString('en-US')}–${maxDpi.toLocaleString('en-US')} DPI (${dpiStep} DPI steps), paired with ${bmsTier} battery estimation.`,
        deviceSpecsBullets: {
          sensor: (sensor) => `Optical Sensor: ${sensor}`,
          battery: (mah) => `Rated Battery Capacity: ${mah} mAh`,
          polling: (wirelessRange, wiredRange) =>
            `Polling Rate: Wireless ${wirelessRange} / Wired ${wiredRange}`,
          dpi: (minDpi, maxDpi, dpiStep, stages) =>
            `DPI Range: ${minDpi.toLocaleString('en-US')}–${maxDpi.toLocaleString('en-US')} DPI (${dpiStep}-DPI step · up to ${stages} stages)`,
          bms: (tier) => `Virtual BMS Calibration Tier: ${tier}`,
        },
        devicePollingHeading: '2.4GHz Wireless & Wired USB Connection',
        devicePollingTag: (wirelessRange, wiredRange) => `${wirelessRange} / ${wiredRange}`,
        devicePollingBody: ({ deviceName, wirelessRange, wiredRange, maxWirelessHz }) =>
          `${deviceName} supports ${wirelessRange} over 2.4GHz wireless (up to ${maxWirelessHz.toLocaleString('en-US')} Hz) and switches automatically to Wired USB (${wiredRange}) with charging active when plugged in. Use higher polling for competitive responsiveness or lower polling with a shorter sleep timer to extend battery life.`,
        deviceHyperHeading: 'Hyper Mode & Competitive Performance',
        deviceHyperTag: (has20k) =>
          has20k ? 'Hyper Mode · 20K FPS Interlock' : 'Hyper Mode Supported',
        deviceHyperBody: (has20k) =>
          has20k
            ? 'Hyper Mode locks the sensor and wireless MCU at peak clock for minimal latency at higher battery draw. 20K FPS locks sensor scanning at 20,000 FPS and requires Hyper Mode ON — disabling Hyper Mode turns 20K FPS off automatically.'
            : 'Hyper Mode keeps the sensor and wireless MCU running at peak clock to minimize competitive click and tracking latency (increases battery draw).',
        deviceFeaturesHeading: 'Supported Sensor & Tuning Features',
        deviceFeaturesTag: (count) => `${count} Features Supported`,
        deviceFeaturesBody: (debounceMin, debounceMax) =>
          `Configure debounce (${debounceMin}–${debounceMax} ms), sleep timeout, and the following hardware-supported features directly on the Home tab:`,
        deviceBottomDpiHeading: 'Bottom DPI Switch & Onboard Profiles',
        deviceBottomDpiTag: (profileCount) =>
          profileCount > 1
            ? `Underside Switch · ${profileCount} Profiles`
            : 'Underside Switch Supported',
        deviceBottomDpiBody: (profileCount, optionsText) =>
          `Switch to the Bottom view in the Buttons tab to assign the physical underside switch to ${optionsText}. ${
            profileCount > 1
              ? `All settings persist across ${profileCount} onboard hardware profiles.`
              : 'Changes persist directly to onboard mouse memory.'
          }`,
        deviceDockHeading: 'Magnetic Charging Dock & Battery Sync',
        deviceDockTag: 'Dock Charging',
        deviceDockBody:
          'Set the mouse on its dedicated charging dock between sessions to top up effortlessly. When lifted off the dock, Virtual BMS detects the state jump and resynchronizes virtual battery level automatically.',
        featureLabels: {
          lod: (options) => `Lift-Off Distance (${options}): Tracking cut-off height when lifted`,
          preciseLod: (options) => `Precise LOD (${options}): Fine 0.1mm lift-off height tuning`,
          motionSync: 'Motion Sync: Aligns optical sensor reads to USB polling intervals',
          angleTune: 'Angle Tuning (-30° to +30°): Compensates for natural grip rotation',
          rippleControl: 'Ripple Control: Reduces high-DPI micro-jitter',
          angleSnap: 'Angle Snapping: Smooths straight-line cursor movement',
          hyperMode: 'Hyper Mode: Peak sensor & wireless MCU clock for minimal latency',
          fps20k: '20K FPS Scan: Locks optical sensor scan rate to 20,000 FPS',
          buttonCombinations: 'Button Combinations: Hardware button combos to switch DPI / polling rate',
          xyIndependent: 'Independent X / Y DPI: Separate horizontal and vertical sensitivity',
          bottomDpi: 'Bottom DPI Switch: Remappable underside hardware button',
          onboardMacros: (slots) => `Onboard Macros: Up to ${slots} hardware slots`,
          profiles: (count) => `Onboard Profiles: Switch across ${count} stored profiles`,
        },
      },
    },
    webLanding: {
      navTryDemo: 'Try in Browser',
      navDevices: 'Devices',
      navFinder: 'MOUSE FINDER',
      langSwitchAria: 'Switch display language',
      heroKicker: 'WINDOWS DESKTOP HUB · DIRECT USB HID',
      heroTitle: 'MOUSE DECK',
      heroSub: 'Gaming mouse settings and battery management in one app.',
      downloadPrimary: 'Download for Windows',
      tryDemoSecondary: 'Try Demo',
      metaOs: 'Windows 10/11 (x64)',
      metaPortable: 'No Install Required',
      screenshotAlt: 'MOUSE DECK desktop interface screenshot',
      carouselAria: 'Application screenshots',
      carouselPrevAria: 'Previous screenshot',
      carouselNextAria: 'Next screenshot',
      carouselDotAria: (index, total, label) => `Show ${label} (${index} of ${total})`,
      carouselSlidePreview: 'Preview Video',
      carouselSlideCollection: 'Collection',
      carouselVideoPlay: 'Play',
      carouselVideoPause: 'Pause',
      carouselVideoPlayAria: 'Play preview video (Space)',
      carouselVideoPauseAria: 'Pause preview video (Space)',
      carouselFullscreenOpen: 'View fullscreen',
      carouselFullscreenExit: 'Exit Fullscreen',
      carouselFullscreenDialogAria: 'Fullscreen screenshot viewer',
      carouselZoomInAria: 'Zoom in',
      carouselZoomOutAria: 'Zoom out',
      carouselZoomResetAria: 'Reset zoom to 100%',
      screenshotFallbackTitle: 'Explore the Live Interactive UI in Your Browser',
      screenshotFallbackSub:
        'Test DPI stages, polling rates, button remapping, and the Virtual BMS dashboard directly in the web demo.',
      screenshotFallbackBtn: 'Launch Live Demo',
      featuresSectionKicker: 'FEATURES',
      featuresSectionTitle: 'Mouse settings and battery tracking, made simple',
      viewSupportedDevicesLink: 'View Supported Devices',
      features: [
        {
          id: 'bms',
          tag: 'BATTERY',
          title: 'Accurate Remaining Battery Time',
          body: 'Learns from your actual usage to display remaining hours, time until full charge, and daily usage in real time.\nNo more mid-match battery surprises.',
        },
        {
          id: 'overlay',
          tag: 'OVERLAY & TASKBAR',
          title: 'Check Status Anywhere on Screen or Taskbar',
          body: 'Supports both a free-layout on-screen overlay and a Windows taskbar & tray widget.\nCheck battery level, DPI, and Hz anytime without opening the app.',
        },
        {
          id: 'multi-mouse',
          tag: 'ALL-IN-ONE',
          title: 'DPI, Polling Rate & Buttons in One Clean App',
          body: 'Fine-tune DPI stages, up to 8K polling rate, LOD, and button bindings in detail.\nManage supported mice from multiple brands in one app without brand-specific software.',
        },
        {
          id: 'oss',
          tag: 'LIGHTWEIGHT & OPEN',
          title: 'Ultra-Lightweight & Fast',
          body: 'Launch straight from the downloaded executable with minimal background memory usage.\nSupports in-app auto-updates, with full source code published on GitHub.',
        },
      ],
      smartScreenTitle: 'First Launch Note (Windows Defender SmartScreen)',
      smartScreenBody:
        'Because MOUSE DECK is an unsigned open-source app, Windows Defender SmartScreen may display a warning on first launch. Click "More info" and then "Run anyway" to open the app.',
      smartScreenSteps: 'More info → Run anyway',
      smartScreenNote:
        'If Windows Defender SmartScreen appears on first launch, click "More info" → "Run anyway".',
      footerAbout: 'An independent open-source project built as a hobby with AI.',
      footerAboutLinkLabel: 'About',
      footerAboutLinkAria: 'About MOUSE DECK',
      footerContact: 'Contact',
      footerTerms: 'Terms of Use',
      footerPrivacy: 'Privacy Policy',
      footerX: 'X (Twitter)',
      footerDiscord: 'Community',
      footerGithub: 'GitHub',
      copyBtn: 'Copy',
      copiedBtn: 'Copied',
      copyDiscordAria: 'Copy Discord ID',
    },
    announcements: {
      sectionKicker: 'ANNOUNCEMENTS',
      sectionTitle: 'News & Updates',
      modalTitle: 'Announcements',
      bellAria: (unread) =>
        unread > 0 ? `Open announcements (${unread} unread)` : 'Open announcements',
      unreadBadgeAria: (unread) => `${unread} unread`,
      pinnedLabel: 'Pinned',
      filterAll: 'All',
      categories: {
        upcoming_update: 'Upcoming Updates',
        upcoming_device: 'Upcoming Devices',
        changelog: 'Update',
      },
      emptyAll: 'No announcements at the moment.',
      emptyCategory: 'No announcements in this category.',
      openLink: 'Learn more',
      moreBtn: 'MORE',
      closeBtn: 'Close',
    },
    webDevices: {
      backToHome: 'Back',
      backToCollection: 'Back to Collection',
      kicker: 'SUPPORTED HARDWARE',
      title: 'Supported Devices',
      subtitle: 'Browse gaming mice supported by MOUSE DECK by model, brand, or edition.',
      searchPlaceholder: 'Search by model, brand, or edition...',
      searchClearAria: 'Clear search query',
      brandFilterLabel: 'Brand',
      brandAll: 'All',
      filterButton: 'Filters',
      filterDrawerTitle: 'Filter Devices',
      filterDrawerCloseAria: 'Close filters',
      filterDrawerReset: 'Reset',
      filterDrawerApply: (count) => `Apply (${count} shown)`,
      clearAllFilters: 'Clear all',
      removeFilterAria: (label) => `Remove ${label}`,
      filterPollingTitle: 'Max Polling Rate',
      filterPollingWireless: 'Wireless',
      filterPollingWired: 'Wired',
      filterSensorTitle: 'Sensor',
      filterMainSwitchTitle: 'Main Switch',
      filterShowAll: (remaining) => `Show all (+${remaining})`,
      filterShowLess: 'Show less',
      filterConnectivityTitle: 'Connectivity',
      connectivityWired: 'USB Wired',
      connectivityWireless: '2.4GHz Wireless',
      connectivityBluetooth: 'Bluetooth',
      filterMaxDpiTitle: 'Max DPI',
      filterBatteryTitle: 'Battery Capacity (mAh)',
      filterReleaseYearTitle: 'Release Year',
      rangeMinAria: (label) => `Minimum ${label}`,
      rangeMaxAria: (label) => `Maximum ${label}`,
      featureFilterLabel: 'Features',
      filter8k: '8K Capable',
      filterDual8k: 'Dual-8K',
      filterEmpirical: 'Verified on Hardware',
      showingCount: (shown) => (shown === 1 ? '1 model' : `${shown} models`),
      resetFilters: 'Reset filters',
      loadingText: 'Loading supported devices...',
      errorTitle: 'Unable to load supported devices',
      errorDescription: 'Please check your connection and try again.',
      retryBtn: 'Retry',
      emptyTitle: 'No matching devices found',
      emptyDescription: 'Try adjusting your search or filter selections, or reset all filters.',
      emptyDatasetTitle: 'No devices published yet',
      emptyDatasetDescription: 'Please check back shortly.',
      specBrand: 'Brand',
      specShapeSize: 'Shape / Size',
      specPolling: 'Max Polling Rate',
      specSensor: 'Sensor',
      variationsCount: (count) => `${count} Variations`,
      colorsCount: (count) => (count === 1 ? '1 Color' : `${count} Colors`),
      editionsCount: (count) => (count === 1 ? '1 Edition' : `${count} Editions`),
      extraEditionsCount: (count) => (count === 1 ? '+1 Edition' : `+${count} Editions`),
      sortLabel: 'Sort',
      sortRecommended: 'Recommended',
      sortReleaseDesc: 'Newest first',
      sortReleaseAsc: 'Oldest first',
      sortWeightAsc: 'Lightest first',
      sortWeightDesc: 'Heaviest first',
      sortNameAsc: 'Name (A–Z)',
      shuffleRecommendedAria: 'Reshuffle recommendations',
      finderLink: 'Find the right mouse for you',
      footerRequestHint: 'Missing a mouse? →',
    },
    mouseFinder: {
      kicker: 'MOUSE FINDER',
      title: 'MOUSE FINDER',
      subtitle:
        'Narrow down models by your grip and hand size, then compare them overlaid at true physical scale.',
      backToDevices: 'Back to Supported Devices',
      backToHome: 'Back to Home',
      loadingText: 'Loading supported mouse catalog...',
      errorTitle: 'Failed to load mouse catalog',
      errorDescription: 'Please check your connection and try again.',
      retryBtn: 'Retry',
      stepCounter: (current, total) => `STEP ${current} / ${total}`,
      matchingCount: (count) => `${count} matching`,
      prevStep: 'Previous',
      nextStep: 'Next',
      skipStep: 'Skip',
      neutralSkipLabel: 'No preference (Skip)',
      showResults: 'See Recommendations',
      skipToResults: 'See Results',
      changeMode: 'Change Mode',
      roles: {
        gate: 'Must-Have',
        fit: 'Fit',
        preference: 'Preference',
      },
      landing: {
        modesHeading: 'Choose a Mode',
        visualCaption: 'Overlay up to 3 mice at the same scale to compare length, width, and waist contours.',
        visualScaleText: 'True Scale (1 grid = 10 mm)',
        openCompareDirectly: 'Open Mouse Compare Directly',
        modes: {
          quick: {
            title: 'Quick',
            desc: 'Find great upgrades fast from your current mouse, grip, movement, and must-haves',
            countLabel: '6–7 questions',
          },
          normal: {
            title: 'Normal',
            desc: 'Dial in shape, weight, side buttons, charging, and shell preferences',
            countLabel: '10–12 questions',
          },
          deep: {
            title: 'Deep',
            desc: 'Fine-tune down to hand width, palm support, polling rate, and click feel',
            countLabel: '14–16 questions',
          },
        },
      },
      questions: {
        referenceMouse: {
          title: 'Is there a mouse you use now or have used before?',
          searchPlaceholder: (total) =>
            total > 0
              ? `Search all ${total} models by brand or name...`
              : 'Search by brand or model...',
          skipBtn: 'Not sure / First mouse (Skip)',
          clearMouse: 'Change',
          noMatch: 'No matching models found',
          selectedHint: 'We will compare your desired changes and pain points against this model',
        },
        referenceAdjust: {
          title: 'Compared to your current mouse?',
          subtitle: 'Change only what you want',
          size: {
            label: 'Size',
            smaller: 'Smaller',
            same: 'About the same',
            larger: 'Larger',
          },
          weight: {
            label: 'Weight',
            lighter: 'Lighter',
            same: 'About the same',
            heavier: 'Heavier OK',
          },
          moreDetailsToggle: 'More details (pain, slip, misclicks, etc.)',
          fineShapeHeading: 'Individual overrides (takes priority over overall size)',
          length: {
            label: 'Length',
            shorter: 'Shorter',
            same: 'Keep same',
            longer: 'Longer',
          },
          width: {
            label: 'Width',
            narrower: 'Narrower',
            same: 'Keep same',
            wider: 'Wider',
          },
          palmContact: {
            label: 'Palm support',
            less: 'Lower / flat',
            same: 'Keep same',
            more: 'Fuller',
          },
          sideButtons: {
            label: 'Side Buttons',
            fewerMisclicks: 'Fewer misclicks',
            betterMore: 'Easier to press',
            ok: 'No issue',
          },
          painPointsHeading: 'Specific issues (multi-select)',
          painPointsHint: 'Skip if none apply',
          painPoints: {
            pinky_cramp: 'Ring / pinky rub',
            slippery: 'Slippery grip',
            click_too_heavy: 'Heavy clicks',
            click_too_light: 'Accidental clicks',
            side_button_misclick: 'Side button misclicks',
            side_button_hard_to_press: 'Hard-to-press side buttons',
            palm_fatigue: 'Hand / wrist fatigue',
          },
        },
        useCase: {
          title: 'Primary Use',
          hint: 'Used for general context',
          fpsTps: 'FPS / Competitive',
          mmoMoba: 'MMO / MOBA',
          allRound: 'Gaming + Everyday (Hybrid)',
          workPortable: 'Work & Everyday',
          any: 'No preference (Skip)',
        },
        grip: {
          title: 'Grip Style',
          palmShort: 'Palm Grip',
          clawShort: 'Claw Grip',
          fingertipShort: 'Fingertip Grip',
          palm: 'Palm (Full contact)',
          claw: 'Claw',
          fingertip: 'Fingertip (Fingers only)',
          any: 'Not sure (Skip)',
          clawSubtypes: {
            rear: 'Rear palm',
            middle: 'Mid palm',
            fingertipLeaning: 'Fingertip-leaning',
            none: 'No preference',
          },
        },
        movementStyle: {
          title: 'Aiming & Lift Frequency',
          hint: 'Select aiming style and lift frequency separately',
          aimHeading: 'Aiming style',
          aimWrist: 'Wrist',
          aimArm: 'Arm',
          aimMixed: 'Wrist & Arm',
          liftHeading: 'Lift frequency',
          liftOften: 'Frequent',
          liftSometimes: 'Moderate',
          liftRarely: 'Rare',
          any: 'Not sure (Skip)',
        },
        handSize: {
          title: 'Hand Size (Length)',
          measureHint: 'Measure from tip of middle finger to first wrist crease',
          rulerFallbackHint: 'No ruler? A typical smartphone is ~15 cm tall and a banknote is ~16 cm long',
          tipLabel: 'Tip of middle finger',
          wristLabel: 'First wrist crease',
          small: 'Small (S: 17.5cm or under)',
          medium: 'Medium (M: over 17.5cm to under 19.0cm)',
          large: 'Large (L: 19.0cm or over)',
          any: 'Not sure (Skip)',
        },
        connectivity: {
          title: 'Connectivity & Hand',
          hint: 'Select required modes (multi-select)',
          wireless24g: '2.4GHz Wireless',
          bluetooth: 'Bluetooth',
          wired: 'Wired',
          any: 'No preference (Skip)',
          matchModeLabel: 'Multi-select rule',
          matchAll: 'All selected (AND)',
          matchAny: 'Any selected (OR)',
        },
        shape: {
          title: 'Shape Preference',
          symmetrical: 'Symmetrical',
          ergonomicRight: 'Ergonomic',
          ergonomicLeft: 'Ergonomic (Left-handed)',
          any: 'Either (Skip)',
          leftHandedCheckbox: 'Left-handed use',
          leftHint: 'Prioritizes symmetrical and left-handed ergonomic models',
        },
        weight: {
          title: 'Weight Preference',
          ultralight: 'Ultralight (45g or under)',
          light: 'Light (over 45g–58g)',
          medium: 'Standard (over 58g–75g)',
          heavy: 'Heavy (over 75g)',
          any: 'No preference (Skip)',
        },
        sideButtons: {
          title: 'Side Buttons',
          hint: 'Minimum button count (must-have)',
          none: 'None',
          onePlus: '1 or more',
          exactTwo: 'Exactly 2',
          two: '2 or more',
          threePlus: '3 or more',
          any: 'No preference (Skip)',
        },
        charging: {
          title: 'Weight vs. Battery Life',
          lightweightOverBattery: 'Lighter weight',
          longBattery: 'Longer battery',
          any: 'Either (Skip)',
        },
        shellPreference: {
          title: 'Shell Holes & Material',
          hint: 'Select holes and material independently',
          holesHeading: 'Shell holes',
          holesSolid: 'Solid (Standard)',
          holesPerforatedOk: 'Perforated OK',
          materialHeading: 'Body material',
          materialResin: 'Resin / Plastic (Standard)',
          materialMetalCarbon: 'Metal / Carbon',
          either: 'Either',
          skipBoth: 'No preference (Skip)',
        },
        handWidth: {
          title: 'Hand Width',
          measureHint: 'Measure across the knuckle line (excluding the thumb)',
          measureSubHint: 'No ruler? Compare against the long edge of a credit or debit card (~8.5 cm)',
          narrow: 'Narrow (under 8.0 cm)',
          medium: 'Average (8.0 cm to under 9.0 cm)',
          wide: 'Wide (9.0 cm and above)',
          any: 'Not sure (Skip)',
        },
        palmContact: {
          title: 'Palm Support Position',
          full: 'Rear',
          balanced: 'Center',
          minimal: 'Minimal contact',
          any: 'No preference (Skip)',
        },
        polling: {
          title: 'Polling Rate',
          hint: 'Minimum level needed (higher-rate models stay included)',
          learnMoreLink: 'What is polling rate?',
          modalTitle: 'What is Polling Rate?',
          overviewHeading: 'Overview',
          overviewBody: 'How many times per second your mouse reports input to your PC (1K = 1,000 times/sec, 8K = 8,000 times/sec).',
          benefitHeading: 'What Changes',
          benefitBody: 'Input latency drops slightly, and camera movement feels smoother on 240Hz+ high-refresh monitors.',
          cautionHeading: 'Things to Keep in Mind',
          cautionBody: 'Running at 8K significantly shortens wireless battery life and increases CPU usage.',
          guideHeading: 'How to Choose',
          guideBody: '1K–4K is plenty for most players. 8K is best for competitive FPS on a 240Hz+ monitor and high-end PC.',
          hz8000: '8K',
          hz4000: '4K+',
          hz1000: 'No preference (1K standard)',
          any: 'No preference (1K standard)',
        },
        clickFeel: {
          title: 'Click Feel',
          lightFast: 'Light & quick',
          crispFirm: 'Crisp & firm',
          any: 'Either (Skip)',
        },
        releaseFreshness: {
          title: 'Release Year',
          preferNew: 'Prefer newer models',
          preferClassic: 'Proven classics',
          any: 'No preference',
        },
      },
      results: {
        modeBestMatch: 'Best Match',
        modeCompare: 'Compare & Overlay',
        matchScoreLabel: 'Match',
        matchScoreInsufficientHint: 'Answer more to see match %',
        topPickBadge: 'Best Match',
        candidateRank: (rank) => `Pick #${rank}`,
        roleLabels: {
          top_match: 'Closest Match',
          alt_brand: 'Close Contender · Other Brand',
          lighter_pick: 'Lighter & Nimbler Option',
          steady_pick: 'Steadier / Longer-Battery Option',
          runner_up: 'Strong Runner-Up',
        },
        siblingsToggleShow: (count) => `View ${count} similar model${count > 1 ? 's' : ''}`,
        siblingsToggleHide: 'Hide similar models',
        pageIndicator: (current, total) => `${current} / ${total}`,
        totalAnalyzed: (total) => `${total} models`,
        viewSpecsBtn: 'View Full Specs',
        specsShortBtn: 'Specs',
        addToCompareBtn: 'Compare',
        inCompareBadge: 'Comparing',
        actionMoreCandidates: 'Find Other Candidates',
        actionEditConditions: 'Edit Conditions',
        actionRestart: 'Start Over',
        subSectionTitle: 'You Might Also Like',
        subSectionDesc: 'Alternative angles beyond the top picks — similar shapes from other brands, lighter options, or alternate sizes.',
        subAngleLabels: {
          alt_brand: 'Similar Shape · Other Brand',
          alt_lighter: 'Lighter Alternative',
          alt_size: 'Alternate Size',
          alt_pick: 'Notable Alternative',
        },
        specWeight: 'Weight',
        specDimensions: 'Dimensions',
        specShapeSize: 'Shape / Size',
        specSensor: 'Sensor',
        specPolling: 'Max Polling',
        specConnectivity: 'Connectivity',
        specReleaseYear: 'Release Year',
        specBattery: 'Battery',
        compareTitle: 'True-Scale Silhouette Overlay',
        compareCount: (current, max) => `${current} / ${max}`,
        compareScaleBadge: 'True Scale',
        compareHint: 'Overlay up to 3 mice at true physical scale to compare size and shape differences.',
        compareSelectHint: 'Select 2–3 models below or add any mouse from the full catalog.',
        alignLabel: 'Alignment',
        alignCenter: 'Center',
        alignRear: 'Rear',
        alignFront: 'Front',
        gridScaleLegend: '1 grid = 10 mm',
        appearanceOriginal: 'Actual',
        appearanceTint: 'Tint',
        dragToReorderHint: 'Drag cards to reorder layers & baseline',
        dragHandleAria: 'Drag to reorder',
        baselineTag: 'Baseline',
        opacityLabel: 'Strength',
        tintLabel: 'Tinted',
        showLayerAria: 'Show layer',
        hideLayerAria: 'Hide layer',
        removeFromCompareAria: 'Remove from comparison',
        addAnyModelBtn: 'Add Any Model',
        addAnyModelPlaceholder: (total) =>
          total > 0 ? `Search brand or model (${total} models)...` : 'Search brand or model...',
        addAnyModelEmpty: 'No matching models found',
        compareMaxReached: 'Up to 3 mice can be overlaid at once (remove one to add another)',
        diffLength: 'Length',
        diffWidth: 'Width',
        diffHeight: 'Height',
        diffWeight: 'Weight',
        diffBaseLabel: 'Baseline Model',
        quickSummaryLabel: 'Current Criteria',
        redoSpecificQuestion: 'Edit a specific question',
        noConditionsSelected: 'No criteria set yet',
        singleEditUpdateBtn: 'Update',
        questionShortLabels: {
          referenceMouse: 'Reference Mouse',
          referenceAdjust: 'Changes & Discomfort',
          useCase: 'Use Case',
          grip: 'Grip Style',
          movementStyle: 'Aim & Lift Style',
          handSize: 'Hand Length',
          connectivity: 'Connectivity & Hand',
          shape: 'Shape',
          weight: 'Weight',
          sideButtons: 'Side Buttons',
          charging: 'Weight vs Battery',
          shellPreference: 'Shell & Material',
          handWidth: 'Hand Width',
          palmContact: 'Palm Support',
          polling: 'Polling Rate',
          clickFeel: 'Click Feel',
          releaseFreshness: 'Release Freshness',
        },
        filters: {
          brandLabel: 'Brand',
          brandAll: 'All',
          eraLabel: 'Release Era',
          eraAll: 'All',
          eraRecent: '2025–2026 New',
          eraClassic: 'Classics (≤2024)',
          shellLabel: 'Shell',
          shellAll: 'All',
          shellSolid: 'Solid',
          shellPerforated: 'Perforated',
          shellMagnesium: 'Magnesium / Carbon',
          switchLabel: 'Switch',
          switchAll: 'All',
          switchOptical: 'Optical',
          switchMechanical: 'Mechanical',
          clearFilters: 'Reset Filters',
          filteredEmptyTitle: 'No candidates match the selected filters',
          filteredEmptyAction: 'Clear filters to show all matches',
        },
      },
    },
    webAbout: {
      kicker: 'ABOUT',
      title: 'About MOUSE DECK',
      backToHome: 'Back to Home',
      developerHeading: 'About',
      developerBody:
        'Built as a hobby by an independent developer without a formal programming background, working alongside AI. It may have rough edges here and there, so I keep refining the little details that matter to me as an everyday tool.',
      backgroundHeading: 'Background',
      backgroundBody:
        'MOUSE DECK originally started as "MAYA DECK", a small personal tool built just for my own LAMZU MAYA. Official drivers felt heavy, juggling separate apps per brand was tedious, and rough battery percentages never really told me how many hours were left. After building a hardware-calibrated battery estimator to solve that, I wanted to manage my other mice in the same lightweight app — so it became MOUSE DECK. Today it supports 675 models across 26 brands, along with MOUSE FINDER recommendations and Mouse Compare for up to 6 mice on both desktop and web.',
      valuesHeading: 'What I Care About',
      values: [
        {
          id: 'lightweight',
          title: 'Lightweight & unobtrusive',
          body: 'Stays light even while resident in the background, sitting quietly on the edge of your screen or taskbar.',
        },
        {
          id: 'clean',
          title: 'Clean & clutter-free',
          body: 'Minimizes unnecessary buttons and noisy indicators so the controls you actually need stay simple and immediate.',
        },
        {
          id: 'accurate',
          title: 'Accurate & consistent',
          body: 'Specs, dimensions, editions, and photos across 26 brands and 675 models are aligned with official data for consistent comparison and diagnostics across app and web.',
        },
        {
          id: 'transparent',
          title: 'Open & transparent',
          body: 'Source code is open on GitHub, anonymous telemetry never includes personal data and can be turned off anytime in Settings, and web calibration stays local in your browser.',
        },
      ],
      linksHeading: 'GitHub',
      linksBody:
        'The MOUSE DECK source code is publicly available on GitHub. As an open-source project, anyone can inspect and review the code.',
    },
    webTerms: {
      kicker: 'TERMS OF USE',
      title: 'Terms of Use',
      subtitle:
        'Governs the terms of use, disclaimers, license scope, and prohibited acts for the MOUSE DECK Windows desktop application and official website.',
      lastUpdatedLabel: 'Last updated',
      lastUpdatedDate: 'December 25, 2026',
      backToHome: 'Back to Home',
      navAria: 'On-page navigation',
      section1Nav: 'Positioning & Trademarks',
      section2Nav: 'Disclaimer',
      section3Nav: 'License & Prohibited Acts',
      section4Nav: 'Amendments & Contact',
      section1Heading: 'Positioning & Trademarks',
      section1Paragraphs: [
        'MOUSE DECK ("the Software") is free, unofficial, open-source software developed and published independently by an individual developer.',
        'Neither the Software nor this website is affiliated with, endorsed by, or sponsored by any of the 26 hardware brands (675 models) or any other manufacturer listed.',
        'All brand names, product names, and logos appearing in the Software or on this website are trademarks or registered trademarks of their respective owners.',
      ],
      section2Heading: 'Disclaimer',
      section2Paragraphs: [
        'The Software is provided free of charge on an "AS-IS" and "AS-AVAILABLE" basis. The developer makes no express or implied warranties regarding fitness for a particular purpose, completeness, accuracy, reliability, or continued availability.',
        'Writing hardware settings over USB HID, relying on Virtual BMS battery and runtime estimates, any impact on battery longevity, using MOUSE FINDER recommendations or Mouse Compare measurements (including Display Settings calibration) as reference guides, and applying in-app automatic updates are performed solely at the user\'s own risk.',
        'Except in cases of willful misconduct or gross negligence by the developer, the developer assumes no liability for any direct, indirect, incidental, or consequential damages arising from the use or inability to use the Software—including device malfunction, unexpected settings resets, data loss, or interruption of use.',
      ],
      section2AntiCheatTitle: 'Notice on Games & Anti-Cheat Policies',
      section2AntiCheatBody:
        'Macro execution and button remapping features may be restricted or prohibited under the terms of service, tournament regulations, or anti-cheat policies of certain games. Users are solely responsible for verifying and complying with applicable game rules before using these features.',
      section3Heading: 'License & Prohibited Acts',
      section3LicenseTitle: 'License & Personal Use',
      section3LicenseBody:
        'The Software is free for personal use. Viewing, modifying, and redistributing the source code are governed by the open-source license published in the official GitHub repository.',
      section3ProhibitedTitle: 'Prohibited Acts',
      section3ProhibitedItems: [
        'Maliciously modifying binaries of the Software, or redistributing altered builds while impersonating the official distribution or developer',
        'Sending excessive traffic, attempting unauthorized access, tampering, or otherwise disrupting public APIs, download routes, or telemetry endpoints',
        'Reverse engineering for abuse or bypassing security controls, using the Software for unlawful purposes, or infringing upon third-party rights',
      ],
      section4Heading: 'Amendments & Contact',
      section4AmendmentTitle: 'Changes to These Terms',
      section4AmendmentBody:
        'The developer may update these Terms of Use as needed to reflect functional changes or legal requirements. Revised terms take effect upon publication on this page.',
      section4ContactTitle: 'Contact',
      section4ContactBody:
        'For questions regarding these terms, bug or security reports, or rights-holder inquiries, please reach out via our Contact page.',
      section4ContactLinkLabel: 'Go to Contact Page',
    },
    webPrivacy: {
      kicker: 'PRIVACY POLICY',
      title: 'Privacy Policy',
      subtitle:
        'Explains what data MOUSE DECK (Windows desktop application and official website) collects, how to opt out or delete local data, and which external services are contacted.',
      lastUpdatedLabel: 'Last updated',
      lastUpdatedDate: 'December 25, 2026',
      backToHome: 'Back to Home',
      navAria: 'On-page navigation',
      section1Nav: 'Data Collected & Purpose',
      section2Nav: 'Data Control & Opt-Out',
      section3Nav: 'External Services',
      section4Nav: 'Changes & Contact',
      section1Heading: 'Information Collected & Purpose',
      section1Lead:
        'MOUSE DECK is built with transparency in mind and strictly limits external communication to minimal, non-identifying technical data.',
      section1TelemetryTitle: 'Anonymous Desktop App Telemetry',
      section1TelemetryBadge: 'Opt-out anytime in Settings',
      section1TelemetryBody:
        'To improve supported hardware profiles, Virtual BMS battery prediction accuracy, and aggregate anonymous online/offline presence counts, the Windows desktop app sends anonymous technical telemetry to our Cloudflare Workers endpoint.',
      section1TelemetryItems: [
        'A randomly generated anonymous identifier (non-personal, non-device-identifying)',
        'Device kind, polling rate, and connection mode (wired / 2.4GHz wireless / Bluetooth, etc.)',
        'Battery learning metrics (estimated capacity, current draw, remaining runtime estimate, BMS confidence)',
        'Firmware version, app version, and major OS category (e.g., Windows 10 / 11)',
        'Anonymous launch and exit heartbeats (used for aggregate online/offline counts) and HID communication error counts',
      ],
      section1WebsiteTitle: 'Official Website Download Stats & Local Browser Storage',
      section1WebsiteBody:
        'When downloading release binaries from the official website, aggregate metrics—version, filename, display language, country/region bucket, referrer domain, and browser/OS type—are recorded solely to understand release adoption. In addition, Mouse Compare Display Settings (monitor resolution, diagonal inches, fine-tune scale), display language, and contact form drafts are stored strictly locally in your browser (localStorage / sessionStorage) and are never uploaded to a server. IP addresses and personally identifiable information are never stored.',
      section1NeverTitle: 'Information Never Collected or Transmitted',
      section1NeverBody:
        'Personal data and user input contents are strictly never collected, transmitted, or stored by the Software or its backend:',
      section1NeverItems: [
        'PC name, OS username, email address, or any personally identifiable information (except when voluntarily submitted via the Contact form)',
        'IP addresses (never persisted on the server)',
        'Hardware serial numbers',
        'Keystroke history, button bindings, or macro definitions',
        'Cursor coordinates, screen contents, or active window details',
      ],
      section2Heading: 'Data Management & Opt-Out',
      section2OptOutTitle: 'How to Opt Out of Telemetry',
      section2OptOutBody:
        'You can disable anonymous desktop app telemetry at any time from Settings. Telemetry transmission stops immediately once turned off.',
      section2OptOutSteps: [
        'Open MOUSE DECK and navigate to the "Settings" tab in the top bar',
        'Toggle off the "Privacy / Anonymous Telemetry" option',
      ],
      section2LocalTitle: 'Local Storage Location & Deletion (App & Web)',
      section2LocalBody:
        'Your desktop app profiles, My Mouse Collection entries, custom images, and battery usage logs are stored exclusively in your local PC data folder (e.g., %APPDATA%\\MOUSE DECK\\ or alongside the standalone executable). On the website, Mouse Compare Display Settings (monitor resolution, diagonal inches, fine-tune scale) and UI preferences are stored solely in your browser localStorage and are never uploaded to the cloud.',
      section2LocalDeleteNote:
        'To permanently remove desktop data, close the application and delete the local data folder and standalone executable. Website Display Settings and preference data can be cleared anytime via your browser site-data settings.',
      section3Heading: 'External Services & Endpoints',
      section3Lead:
        'All external network communication made by the desktop app and official website is strictly limited to the following services:',
      section3ColService: 'External Service',
      section3ColPurpose: 'Purpose',
      section3Endpoints: [
        {
          service: 'GitHub Releases',
          purpose: 'Checking for app updates and downloading official release binaries',
        },
        {
          service: 'GitHub Raw',
          purpose: 'Fetching static metadata such as supported device catalogs, hardware specs, and color presets',
        },
        {
          service: 'Cloudflare Workers',
          purpose:
            'Hosting the official website, announcements, live online user counts, aggregate download stats, and opt-out anonymous telemetry ingestion',
        },
      ],
      section4Heading: 'Policy Changes & Contact',
      section4AmendmentTitle: 'Changes to This Policy',
      section4AmendmentBody:
        'The developer may update this Privacy Policy as needed to reflect functional changes or legal requirements. Revised terms take effect upon publication on this page.',
      section4ContactTitle: 'Contact',
      section4ContactBody:
        'For questions or requests regarding this Privacy Policy or data handling practices, please reach out via our Contact page.',
      section4ContactLinkLabel: 'Go to Contact Page',
    },
    webContact: {
      kicker: 'CONTACT',
      title: 'Contact',
      subtitle:
        'Send us bug reports, device support requests, feature suggestions, or questions about our terms and privacy policy. (We typically review and reply in order within 48 hours.)',
      backToHome: 'Back to Home',
      backToSettings: 'Back to Settings',
      navAria: 'On-page navigation',
      section1Nav: 'Email Form',
      section2Nav: 'Direct Channels',
      formHeading: 'Email Inquiry Form',
      formLead:
        'We will review your message and reply to the email address you provided if needed.',
      fieldNameLabel: 'Name / Handle',
      fieldNameOptional: 'Optional',
      fieldNamePlaceholder: 'e.g. Alex / @handle',
      fieldEmailLabel: 'Reply Email Address',
      fieldEmailRequired: 'Required',
      fieldEmailPlaceholder: 'you@example.com',
      fieldCategoryLabel: 'Category',
      categories: {
        bug: 'Bug Report',
        device: 'Device Support Request',
        feature: 'Feature Request',
        legal: 'Terms & Privacy',
        other: 'Other',
      },
      fieldSubjectLabel: 'Subject',
      fieldSubjectRequired: 'Required',
      fieldSubjectPlaceholder: 'e.g. Battery percentage not updating on [mouse model]',
      fieldMessageLabel: 'Message',
      fieldMessageRequired: 'Required',
      fieldMessagePlaceholder:
        'Briefly describe your mouse model, steps to reproduce, or details about your request.',
      fieldMessageHint: '5 to 2,000 characters',
      fieldDiagnosticsLabel: 'Diagnostics',
      fieldDiagnosticsOptional: 'Optional',
      fieldDiagnosticsWebPlaceholder:
        'Paste diagnostics copied from Settings → Support & Feedback in the desktop app.',
      fieldDiagnosticsWebHint:
        'Helpful for troubleshooting bugs or checking hardware support (optional, up to 4,000 characters).',
      fieldDiagnosticsAppPlaceholder:
        'Click "Add Diagnostics" to automatically attach your current app and device info.',
      fieldDiagnosticsAppIdleHint:
        'Click to attach current app & device diagnostics. Click again to remove.',
      fieldDiagnosticsAppHint: 'Auto-populated from the app (read-only).',
      addDiagnosticsBtn: 'Add Diagnostics',
      removeDiagnosticsBtn: 'Remove Diagnostics',
      submitBtn: 'Send Message',
      submittingBtn: 'Sending...',
      successTitle: 'Message Sent',
      successBody:
        'Your inquiry has been sent. We will review it and reply to the email address you provided if needed.',
      sendAnotherBtn: 'Send Another Message',
      errorTitle: 'Unable to Send',
      errorDirectEmailNote: 'If the issue persists, you can email us directly at:',
      errors: {
        invalid_email: 'Please enter a valid email address.',
        subject_required: 'Please enter a subject.',
        subject_too_long: 'Please keep the subject within 300 characters.',
        message_too_short: 'Please enter at least 5 characters in your message.',
        message_too_long: 'Please keep your message within 2,000 characters.',
        diagnostics_too_long: 'Please keep diagnostics within 4,000 characters.',
        rate_limited: 'Too many requests in a short period. Please wait a moment and try again.',
        delivery_failed: 'Failed to deliver your message. Please try again shortly.',
        network_error:
          'Could not reach the contact server. Please check your connection and try again.',
        unknown: 'An unexpected error occurred while sending. Please try again later.',
      },
      leaveConfirm: {
        title: 'Return to Settings?',
        body: 'Your draft will be kept as is. You can return to this screen anytime to continue where you left off.',
        discardBtn: 'Discard',
        backBtn: 'Back',
      },
      directHeading: 'Direct Channels',
      directLead: 'You can also reach out directly via social channels or email.',
      directXLabel: 'X (Twitter)',
      directDiscordLabel: 'Discord',
      directEmailLabel: 'Email',
      copyEmailAria: 'Copy email address',
      discordCommunityTitle: 'Official Discord Community',
      discordCommunityDesc:
        'Questions, mouse requests, bug reports, and collection image sharing are all welcome on our Discord.',
      discordCommunityBtn: 'Join our Discord',
    },
    hardwareSpecs: {
      modalKicker: 'HARDWARE SPECS',
      tierEmpirical: 'Hardware Verified',
      tierSpecBaseline: 'Official Driver Baseline',
      empty: 'No detailed hardware specifications available.',
      variationsColorTitle: 'Color',
      variationsEditionTitle: 'Edition',
      edition: 'Edition / Color',
      brand: 'Brand',
      sensor: 'Sensor',
      trackingSpeed: 'Max Speed / Accel',
      mcu: 'MCU',
      mainSwitch: 'Main Switches',
      encoder: 'Scroll Encoder',
      weight: 'Weight',
      dimensions: 'Dimensions',
      shapeSize: 'Shape / Size',
      shellMaterial: 'Shell Material',
      coating: 'Coating',
      feet: 'Mouse Feet',
      buttonCount: 'Buttons',
      connectivity: 'Connectivity',
      maxPolling: 'Max Polling Rate',
      dpiRange: 'DPI Range / Step',
      batteryCapacity: 'Battery Capacity',
      officialRuntime: 'Rated Battery Life',
      includedDongle: 'Included Receiver',
      releaseYear: 'Release Year',
      wirelessShort: 'Wireless',
      wiredShort: 'Wired',
      dpiStepSuffix: (step) => `${step} step`,
      officialHoursValue: (hours) => `${hours} h @ 1000Hz`,
      buttonCountValue: (count) => `${count}`,
      copyLink: 'Copy link',
      linkCopied: 'Link copied',
    },
    webDemoLock: {
      badgeLabel: 'Windows',
      modalKicker: 'Windows Desktop App Feature',
      modalDescription: 'This feature is available in the free Windows desktop app.',
      downloadLatestBtn: 'Download Latest',
      viewDownloadPageBtn: 'View Download Page',
      lockedFeatureHint: 'Available in Windows App',
    },
    updateCompletedModal: {
      title: 'Update Complete',
      whatsNewLabel: "What's New",
      fallbackNotes: 'The latest version has been successfully applied.',
      confirmBtn: 'Got it',
      closeAria: 'Close',
    },
    updateConfirmModal: {
      title: 'Update MOUSE DECK?',
      description: 'The app will automatically restart after installing the update.',
      whatsNewLabel: "What's New",
      fallbackNotes: 'Includes stability improvements and the latest hardware support.',
      cancelBtn: 'Cancel',
      updateBtn: 'Update',
      updatingBtn: 'Updating...',
      retryBtn: 'Retry',
      errorMessage: 'Failed to install the update. Please check your connection and try again.',
      closeAria: 'Close',
    },
  },
};
