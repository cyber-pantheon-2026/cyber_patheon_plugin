export type Lang = 'zh-TW' | 'en' | 'ja';

export interface DeptCopy {
  name: string;
  sub: string;
  zone: string;
  role: string;
}

export interface Dict {
  brandTitle: string;
  brandSubPrefix: string;
  zeroToken: string;
  live: string;
  demo: string;
  demoBanner: string;
  dismiss: string;
  retrying: string;
  offline: string;
  upd: string;
  off: string;
  refresh: string;
  syncing: string;
  allWorkspaces: string;
  wsHoldHint: string;
  filterAll: string;
  filterActive: string;
  roomsRunning: string;
  activeLabel: string;
  subagentsLabel: string;
  tokensLabel: string;
  noRoomsMatch: string;
  status: Record<'WORKING' | 'THINKING' | 'IDLE' | 'OFFLINE' | 'CANCELLING', string>;
  statusTip: string;
  themes: Record<'cozy_wood' | 'cyber_violet' | 'midnight_neon', string>;
  decos: Record<'plants' | 'coffee_bar' | 'cat_tree' | 'neon_sign' | 'bookshelves', string>;
  footActive: string;
  footTotal: string;
  historyShow: string;
  historyHide: string;
  nappingStatus: string;
  tokShort: string;
  close: string;
  back: string;
  openDeptChat: string;
  openSubChat: string;
  openingChat: string;
  openedChat: string;
  openedLog: string;
  copiedLink: string;
  copyFailed: string;
  editDept: string;
  subtitleLabel: string;
  descriptionLabel: string;
  customBadge: string;
  saveBtn: string;
  cancelBtn: string;
  resetAutoBtn: string;
  inspectSubagent: string;
  subagentDetails: string;
  parentDept: string;
  ioCacheLabel: string;
  deptTokenShareKpi: string;
  ofDeptPool: string;
  stepCountLabel: string;
  subTokenBreakdown: string;
  deptTokenShare: string;
  parentLeadTag: string;
  thisSubTag: string;
  otherSiblings: string;
  poolShort: string;
  details: string;
  role: string;
  summary: string;
  chat: string;
  copy: string;
  copied: string;
  modelSteps: string;
  stepsUnit: string;
  updated: string;
  ago: string;
  source: string;
  telemetry: string;
  activeSubagents: string;
  runningCancelling: string;
  totalSubagents: string;
  ofOrg: string;
  last24h: string;
  updatedIn24h: string;
  tokenUsage: string;
  turnsUnit: string;
  inTok: string;
  outTok: string;
  cacheTok: string;
  noTokenRecords: string;
  charts: string;
  seatStates: string;
  listed: string;
  noSubagents: string;
  runShort: string;
  idleShort: string;
  cancelShort: string;
  activity24h: string;
  oneBlock: string;
  orgSubagents: string;
  sqrtTotalActive: string;
  tokenBreakdown: string;
  sqrtScale: string;
  inputLabel: string;
  outputLabel: string;
  cacheReadLabel: string;
  subagentsHeading: string;
  ofTotal: string;
  errConnect: string;
  loadingSub: string;
  now: string;
  secUnit: string;
  minUnit: string;
  hourUnit: string;
  dayUnit: string;
  sortActive: string;
  sortAZ: string;
  sortZA: string;
  sortLabel: string;
  range1M: string;
  range1W: string;
  range1D: string;
  range5H: string;
  last5h: string;
  last7d: string;
  last30d: string;
  updatedInRange: string;
  activity5h: string;
  activity7d: string;
  activity30d: string;
  analyticsBtn: string;
  overviewTitle: string;
  overviewWsCompare: string;
  overviewDeptCompare: string;
  overviewRank: string;
  overviewWorkspace: string;
  overviewDepts: string;
  overviewActive: string;
  overviewSubagents: string;
  overviewTokens: string;
  overviewShare: string;
  overviewSwitchAll: string;
  overviewTotalTokens: string;
  overviewTotalWorkspaces: string;
  overviewNoData: string;
  depts: Record<string, DeptCopy>;
}

export const I18N: Record<Lang, Dict> = {
  'zh-TW': {
    brandTitle: 'CYBER PANTHEON OFFICE',
    brandSubPrefix: '星界萬神殿像素辦公室',
    zeroToken: '零 Token 即時輪詢',
    live: '連線中',
    demo: '展示模式',
    demoBanner: '展示模式 — 尚未偵測到本地 Antigravity 資料庫，啟動 Antigravity 後將自動切換為即時遙測。',
    dismiss: '關閉提示',
    retrying: '重連中',
    offline: '離線',
    upd: '更新',
    off: '停止',
    refresh: '重新整理',
    syncing: '同步中…',
    allWorkspaces: '全部工作區',
    wsHoldHint: '按住拖曳至項目放開即可切換',
    filterAll: '全部',
    filterActive: '執行中',
    roomsRunning: '間執行中',
    activeLabel: '執行中',
    subagentsLabel: '子代理',
    tokensLabel: 'TOKENS',
    noRoomsMatch: '目前篩選條件無符合的部門房間',
    status: {
      WORKING: '執行中',
      THINKING: '思考中',
      IDLE: '待機',
      OFFLINE: '離線',
      CANCELLING: '中止中',
    },
    statusTip: 'RUNNING 超過 2 分鐘無新輸出會顯示為「思考中」',
    themes: {
      cozy_wood: '溫馨木質',
      cyber_violet: '賽博紫光',
      midnight_neon: '午夜霓虹',
    },
    decos: {
      plants: '植栽',
      coffee_bar: '咖啡吧',
      cat_tree: '貓跳台',
      neon_sign: '霓虹燈',
      bookshelves: '書櫃',
    },
    footActive: '執行中',
    footTotal: '總計',
    historyShow: '歷史',
    historyHide: '收合歷史',
    nappingStatus: '午休中',
    tokShort: 'TOK',
    close: '關閉 ✕',
    back: '← 返回',
    openDeptChat: '前往部門對話',
    openSubChat: '前往子代理對話',
    openingChat: '開啟中…',
    openedChat: '已開啟！',
    openedLog: '已開啟紀錄！',
    copiedLink: '已複製連結！',
    copyFailed: '無法複製',
    editDept: '✎ 編輯',
    subtitleLabel: '副標題',
    descriptionLabel: '部門描述',
    customBadge: '自訂',
    saveBtn: '儲存',
    cancelBtn: '取消',
    resetAutoBtn: '重設為自動',
    inspectSubagent: '檢視子代理詳細分析',
    subagentDetails: '子代理資訊',
    parentDept: '所屬部門',
    ioCacheLabel: '輸入 / 輸出 / 快取',
    deptTokenShareKpi: '部門 TOKEN 佔比',
    ofDeptPool: '佔部門總池',
    stepCountLabel: '執行步數',
    subTokenBreakdown: '子代理 TOKEN 組成',
    deptTokenShare: '部門 TOKEN 佔比對照',
    parentLeadTag: '部門主對話',
    thisSubTag: '此子代理',
    otherSiblings: '其他子代理',
    poolShort: '總池',
    details: '部門資訊',
    role: '職責',
    summary: '近期摘要',
    chat: '對話連結',
    copy: '複製',
    copied: '已複製！',
    modelSteps: '模型 / 步數',
    stepsUnit: '步',
    updated: '最後更新',
    ago: '前',
    source: '資料來源',
    telemetry: '即時遙測',
    activeSubagents: '執行中子代理',
    runningCancelling: 'RUNNING + CANCELLING',
    totalSubagents: '累計子代理',
    ofOrg: '佔全組織',
    last24h: '過去 24 小時',
    updatedIn24h: '24H 內活躍',
    tokenUsage: 'TOKEN 用量',
    turnsUnit: '輪',
    inTok: '輸入',
    outTok: '輸出',
    cacheTok: '快取',
    noTokenRecords: '尚無本地 transcript Token 紀錄',
    charts: '統計圖表',
    seatStates: '座位狀態',
    listed: '筆列出',
    noSubagents: '尚無子代理紀錄',
    runShort: '執行',
    idleShort: '待機',
    cancelShort: '中止',
    activity24h: '24 小時活躍度',
    oneBlock: '每格 =',
    orgSubagents: '各部門子代理分佈',
    sqrtTotalActive: '√ 比例 · 總計 / 執行中',
    tokenBreakdown: 'TOKEN 組成拆解',
    sqrtScale: '√ 比例',
    inputLabel: '輸入',
    outputLabel: '輸出',
    cacheReadLabel: '快取讀取',
    subagentsHeading: '子代理清單',
    ofTotal: '共',
    errConnect: '無法連線至 Antigravity',
    loadingSub: '正在載入像素辦公室遙測資料…',
    now: '剛剛',
    secUnit: '秒',
    minUnit: '分',
    hourUnit: '時',
    dayUnit: '天',
    sortActive: '活躍優先',
    sortAZ: 'A-Z',
    sortZA: 'Z-A',
    sortLabel: '排序',
    range1M: '月',
    range1W: '週',
    range1D: '日',
    range5H: '5小時',
    last5h: '過去 5 小時',
    last7d: '過去 7 天',
    last30d: '過去 30 天',
    updatedInRange: '區間內活躍',
    activity5h: '5 小時活躍度',
    activity7d: '7 天活躍度',
    activity30d: '30 天活躍度',
    analyticsBtn: '工作區總覽分析',
    overviewTitle: '工作區比較總覽',
    overviewWsCompare: '跨工作區比較 · TOKEN 消耗排行',
    overviewDeptCompare: '工作區內部門比較 · TOKEN 消耗排行',
    overviewRank: '排行',
    overviewWorkspace: '工作區',
    overviewDepts: '部門數',
    overviewActive: '活躍中',
    overviewSubagents: '子代理',
    overviewTokens: 'TOKEN 消耗',
    overviewShare: '佔比',
    overviewSwitchAll: '查看全部工作區比較',
    overviewTotalTokens: '總 TOKEN 消耗',
    overviewTotalWorkspaces: '工作區數',
    overviewNoData: '尚無可比較的統計資料',
    depts: {
      orchestrator: {
        name: 'ORCHESTRATOR',
        sub: '總控中樞',
        zone: '指揮艦橋',
        role: '跨部門策略統籌、/swarm 協同調度與任務派發',
      },
      'video-dev': {
        name: 'VIDEO DEV',
        sub: '影音製作部',
        zone: '影棚側翼',
        role: 'MV 分鏡腳本、Google Flow 影片、Flow Music 與 EffectCraft 剪輯',
      },
      'web-dev': {
        name: 'WEB DEV',
        sub: '網站開發部',
        zone: '前端實驗室',
        role: '官方主頁、games.json 遊戲目錄與 GitHub Pages 部署',
      },
      'game-dev': {
        name: 'GAME DEV',
        sub: '遊戲研發部',
        zone: '街機工坊',
        role: '互動網頁小遊戲與星界萬神殿可玩體驗開發',
      },
      'game-artist': {
        name: 'GAME ARTIST',
        sub: '遊戲美術部',
        zone: '美術畫室',
        role: '角色像素精靈、場景圖塊、UI 美術、動畫表與視覺指導',
      },
      'tech-support': {
        name: 'TECH SUPPORT',
        sub: '技術基建部',
        zone: '維運機房',
        role: 'Manager 倉庫、雲端同步、Linux/EffectCraft 維運與開發工具鏈',
      },
      'chat-handler': {
        name: 'CHAT HANDLER',
        sub: '社群通訊部',
        zone: '公關櫃檯',
        role: '多平台公關發布、社群調度與郵件/對話分流',
      },
      'plugin-dev': {
        name: 'PLUGIN DEV',
        sub: '插件研發部',
        zone: '插件工坊',
        role: 'Antigravity MCP App 插件、桌寵擴充與互動 UI 系統開發',
      },
    },
  },
  en: {
    brandTitle: 'CYBER PANTHEON OFFICE',
    brandSubPrefix: 'Pixel Office Simulation',
    zeroToken: 'Zero Token Refresh',
    live: 'LIVE',
    demo: 'DEMO',
    demoBanner: 'Demo Mode — No local Antigravity database detected yet. Live telemetry will activate automatically once Antigravity runs.',
    dismiss: 'Dismiss',
    retrying: 'RETRY',
    offline: 'OFFLINE',
    upd: 'UPD',
    off: 'OFF',
    refresh: 'REFRESH',
    syncing: 'SYNC…',
    allWorkspaces: 'ALL WORKSPACES',
    wsHoldHint: 'Hold & drag to item, release to select',
    filterAll: 'ALL',
    filterActive: 'ACTIVE',
    roomsRunning: 'ROOMS RUNNING',
    activeLabel: 'ACTIVE',
    subagentsLabel: 'SUBAGENTS',
    tokensLabel: 'TOKENS',
    noRoomsMatch: 'NO ROOMS MATCH CURRENT FILTERS',
    status: {
      WORKING: 'WORKING',
      THINKING: 'THINKING',
      IDLE: 'IDLE',
      OFFLINE: 'OFFLINE',
      CANCELLING: 'CANCELLING',
    },
    statusTip: 'RUNNING with no update for 2 min => THINKING',
    themes: {
      cozy_wood: 'Cozy Wood',
      cyber_violet: 'Cyber Violet',
      midnight_neon: 'Midnight Neon',
    },
    decos: {
      plants: 'PLANT',
      coffee_bar: 'COFFEE',
      cat_tree: 'CAT',
      neon_sign: 'NEON',
      bookshelves: 'BOOKS',
    },
    footActive: 'ACTIVE',
    footTotal: 'TOTAL',
    historyShow: 'HISTORY',
    historyHide: 'HIDE HISTORY',
    nappingStatus: 'NAPPING',
    tokShort: 'TOK',
    close: 'CLOSE ✕',
    back: '← Back',
    openDeptChat: 'Open Chat',
    openSubChat: 'Open Subagent Chat',
    openingChat: 'OPENING…',
    openedChat: 'OPENED!',
    openedLog: 'OPENED LOG!',
    copiedLink: 'COPIED LINK!',
    copyFailed: 'COPY FAILED',
    editDept: '✎ Edit',
    subtitleLabel: 'SUBTITLE',
    descriptionLabel: 'DESCRIPTION',
    customBadge: 'CUSTOM',
    saveBtn: 'Save',
    cancelBtn: 'Cancel',
    resetAutoBtn: 'Reset to Auto',
    inspectSubagent: 'Inspect subagent analytics',
    subagentDetails: 'SUBAGENT DETAILS',
    parentDept: 'PARENT DEPT',
    ioCacheLabel: 'IN / OUT / CACHE',
    deptTokenShareKpi: 'DEPT TOKEN SHARE',
    ofDeptPool: 'OF DEPT POOL',
    stepCountLabel: 'STEP COUNT',
    subTokenBreakdown: 'SUBAGENT TOKEN BREAKDOWN',
    deptTokenShare: 'DEPARTMENT TOKEN SHARE',
    parentLeadTag: 'DEPT LEAD',
    thisSubTag: 'THIS SUB',
    otherSiblings: 'OTHER SUBS',
    poolShort: 'POOL',
    details: 'DETAILS',
    role: 'ROLE',
    summary: 'SUMMARY',
    chat: 'CHAT',
    copy: 'COPY',
    copied: 'COPIED!',
    modelSteps: 'MODEL / STEPS',
    stepsUnit: 'steps',
    updated: 'UPDATED',
    ago: 'ago',
    source: 'SOURCE',
    telemetry: 'TELEMETRY',
    activeSubagents: 'ACTIVE SUBAGENTS',
    runningCancelling: 'RUNNING + CANCELLING',
    totalSubagents: 'TOTAL SUBAGENTS',
    ofOrg: 'OF ORG',
    last24h: 'LAST 24H',
    updatedIn24h: 'UPDATED IN 24H',
    tokenUsage: 'TOKEN USAGE',
    turnsUnit: 'TURNS',
    inTok: 'IN',
    outTok: 'OUT',
    cacheTok: 'CACHE',
    noTokenRecords: 'No transcript token records yet',
    charts: 'CHARTS',
    seatStates: 'SEAT STATES',
    listed: 'LISTED',
    noSubagents: 'NO SUBAGENTS',
    runShort: 'RUN',
    idleShort: 'IDLE',
    cancelShort: 'CANCEL',
    activity24h: 'ACTIVITY 24H',
    oneBlock: '1 BLOCK =',
    orgSubagents: 'ORG SUBAGENTS',
    sqrtTotalActive: '√ SCALE · TOTAL / ACTIVE',
    tokenBreakdown: 'TOKEN BREAKDOWN',
    sqrtScale: '√ SCALE',
    inputLabel: 'INPUT',
    outputLabel: 'OUTPUT',
    cacheReadLabel: 'CACHE READ',
    subagentsHeading: 'SUBAGENTS',
    ofTotal: 'OF',
    errConnect: 'Unable to connect to Antigravity',
    loadingSub: 'Loading pixel office telemetry…',
    now: 'now',
    secUnit: 's',
    minUnit: 'm',
    hourUnit: 'h',
    dayUnit: 'd',
    sortActive: 'ACTIVE',
    sortAZ: 'A-Z',
    sortZA: 'Z-A',
    sortLabel: 'Sort',
    range1M: '1M',
    range1W: '1W',
    range1D: '1D',
    range5H: '5H',
    last5h: 'LAST 5H',
    last7d: 'LAST 7D',
    last30d: 'LAST 30D',
    updatedInRange: 'UPDATED IN RANGE',
    activity5h: 'ACTIVITY 5H',
    activity7d: 'ACTIVITY 7D',
    activity30d: 'ACTIVITY 30D',
    analyticsBtn: 'Workspace Analytics Overview',
    overviewTitle: 'WORKSPACE COMPARISON OVERVIEW',
    overviewWsCompare: 'CROSS-WORKSPACE COMPARISON · TOKEN RANKING',
    overviewDeptCompare: 'WORKSPACE DEPARTMENTS · TOKEN RANKING',
    overviewRank: 'RANK',
    overviewWorkspace: 'WORKSPACE',
    overviewDepts: 'DEPTS',
    overviewActive: 'ACTIVE',
    overviewSubagents: 'SUBAGENTS',
    overviewTokens: 'TOKENS',
    overviewShare: 'SHARE',
    overviewSwitchAll: 'Compare All Workspaces',
    overviewTotalTokens: 'TOTAL TOKENS',
    overviewTotalWorkspaces: 'WORKSPACES',
    overviewNoData: 'No comparison telemetry yet',
    depts: {
      orchestrator: {
        name: 'ORCHESTRATOR',
        sub: 'Command Center',
        zone: 'Command Bridge',
        role: 'Cross-department strategy, /swarm coordination & task routing',
      },
      'video-dev': {
        name: 'VIDEO DEV',
        sub: 'Video Production',
        zone: 'Studio Wing',
        role: 'MV storyboards, Google Flow video, Flow Music & EffectCraft',
      },
      'web-dev': {
        name: 'WEB DEV',
        sub: 'Web Engineering',
        zone: 'Frontend Lab',
        role: 'Official homepage, games.json catalog & GitHub Pages deployment',
      },
      'game-dev': {
        name: 'GAME DEV',
        sub: 'Game Engineering',
        zone: 'Arcade Forge',
        role: 'Interactive web mini-games & Cyber Pantheon playable experiences',
      },
      'game-artist': {
        name: 'GAME ARTIST',
        sub: 'Game Art',
        zone: 'Art Atelier',
        role: 'Game character sprites, tilesets, UI art, animation sheets & visual direction',
      },
      'tech-support': {
        name: 'TECH SUPPORT',
        sub: 'Infra & Ops',
        zone: 'Ops & Infra',
        role: 'Manager repo, Drive sync, Linux/EffectCraft ops & dev tooling',
      },
      'chat-handler': {
        name: 'CHAT HANDLER',
        sub: 'Comms & PR',
        zone: 'Comms Desk',
        role: 'Multi-platform PR, community dispatch & email/chat triage',
      },
      'plugin-dev': {
        name: 'PLUGIN DEV',
        sub: 'Plugin Engineering',
        zone: 'Plugin Workshop',
        role: 'Antigravity MCP App plugins, desktop pets & UI extensions',
      },
    },
  },
  ja: {
    brandTitle: 'CYBER PANTHEON OFFICE',
    brandSubPrefix: '星界パンテオン・ピクセルオフィス',
    zeroToken: 'ゼロトークン自動更新',
    live: '接続中',
    demo: 'デモ',
    demoBanner: 'デモモード — ローカルの Antigravity DB が見つかりません。Antigravity 起動後に自動でリアルタイム計測へ切り替わります。',
    dismiss: '閉じる',
    retrying: '再接続',
    offline: 'オフライン',
    upd: '更新',
    off: '停止',
    refresh: '更新',
    syncing: '同期中…',
    allWorkspaces: 'すべてのワークスペース',
    wsHoldHint: '押したまま選んで離すと切替',
    filterAll: 'すべて',
    filterActive: '稼働中',
    roomsRunning: '室稼働中',
    activeLabel: '稼働中',
    subagentsLabel: 'サブエージェント',
    tokensLabel: 'TOKENS',
    noRoomsMatch: '条件に一致する部門ルームがありません',
    status: {
      WORKING: '作業中',
      THINKING: '思考中',
      IDLE: '待機中',
      OFFLINE: 'オフライン',
      CANCELLING: '中止中',
    },
    statusTip: 'RUNNING のまま 2 分以上更新がない場合は「思考中」表示になります',
    themes: {
      cozy_wood: 'コージーウッド',
      cyber_violet: 'サイバーバイオレット',
      midnight_neon: 'ミッドナイトネオン',
    },
    decos: {
      plants: '観葉植物',
      coffee_bar: 'コーヒー',
      cat_tree: 'キャット',
      neon_sign: 'ネオン',
      bookshelves: '本棚',
    },
    footActive: '稼働中',
    footTotal: '合計',
    historyShow: '履歴',
    historyHide: '履歴を隠す',
    nappingStatus: 'お昼寝中',
    tokShort: 'TOK',
    close: '閉じる ✕',
    back: '← 戻る',
    openDeptChat: 'チャットを開く',
    openSubChat: 'サブエージェント会話',
    openingChat: '開いています…',
    openedChat: '開きました！',
    openedLog: 'ログを開きました！',
    copiedLink: 'リンクをコピー！',
    copyFailed: 'コピー失敗',
    editDept: '✎ 編集',
    subtitleLabel: 'サブタイトル',
    descriptionLabel: '説明',
    customBadge: 'カスタム',
    saveBtn: '保存',
    cancelBtn: 'キャンセル',
    resetAutoBtn: '自動に戻す',
    inspectSubagent: 'サブエージェント詳細を表示',
    subagentDetails: 'サブエージェント詳細',
    parentDept: '所属部門',
    ioCacheLabel: '入力 / 出力 / キャッシュ',
    deptTokenShareKpi: '部門トークン比率',
    ofDeptPool: '部門合計比',
    stepCountLabel: 'ステップ数',
    subTokenBreakdown: 'サブエージェント内訳',
    deptTokenShare: '部門トークン比較',
    parentLeadTag: '部門メイン',
    thisSubTag: '対象',
    otherSiblings: '他のサブ',
    poolShort: '合計',
    details: '部門詳細',
    role: '担当領域',
    summary: '直近サマリー',
    chat: '会話リンク',
    copy: 'コピー',
    copied: 'コピー済！',
    modelSteps: 'モデル / ステップ',
    stepsUnit: 'ステップ',
    updated: '最終更新',
    ago: '前',
    source: 'データソース',
    telemetry: 'テレメトリ',
    activeSubagents: '稼働中サブエージェント',
    runningCancelling: 'RUNNING + CANCELLING',
    totalSubagents: '累計サブエージェント',
    ofOrg: '組織比率',
    last24h: '直近 24 時間',
    updatedIn24h: '24時間以内に更新',
    tokenUsage: 'トークン使用量',
    turnsUnit: 'ターン',
    inTok: '入力',
    outTok: '出力',
    cacheTok: 'キャッシュ',
    noTokenRecords: 'ローカル transcript のトークン記録はまだありません',
    charts: 'チャート',
    seatStates: '座席ステータス',
    listed: '件表示',
    noSubagents: 'サブエージェントなし',
    runShort: '稼働',
    idleShort: '待機',
    cancelShort: '中止',
    activity24h: '24時間アクティビティ',
    oneBlock: '1ブロック =',
    orgSubagents: '部門別サブエージェント',
    sqrtTotalActive: '√ スケール · 合計 / 稼働中',
    tokenBreakdown: 'トークン内訳',
    sqrtScale: '√ スケール',
    inputLabel: '入力',
    outputLabel: '出力',
    cacheReadLabel: 'キャッシュ読込',
    subagentsHeading: 'サブエージェント一覧',
    ofTotal: '全',
    errConnect: 'Antigravity に接続できません',
    loadingSub: 'ピクセルオフィスのテレメトリを読込中…',
    now: 'たった今',
    secUnit: '秒',
    minUnit: '分',
    hourUnit: '時間',
    dayUnit: '日',
    sortActive: '稼働優先',
    sortAZ: 'A-Z',
    sortZA: 'Z-A',
    sortLabel: '並び替え',
    range1M: '1ヶ月',
    range1W: '1週間',
    range1D: '1日',
    range5H: '5時間',
    last5h: '直近 5 時間',
    last7d: '直近 7 日間',
    last30d: '直近 30 日間',
    updatedInRange: '期間内に更新',
    activity5h: '5時間アクティビティ',
    activity7d: '7日間アクティビティ',
    activity30d: '30日間アクティビティ',
    analyticsBtn: 'ワークスペース比較分析',
    overviewTitle: 'ワークスペース比較オーバービュー',
    overviewWsCompare: 'ワークスペース横断比較 · トークン消費ランキング',
    overviewDeptCompare: 'ワークスペース内比較 · トークン消費ランキング',
    overviewRank: '順位',
    overviewWorkspace: 'ワークスペース',
    overviewDepts: '部門数',
    overviewActive: '稼働中',
    overviewSubagents: 'サブ代理',
    overviewTokens: 'トークン消費',
    overviewShare: '比率',
    overviewSwitchAll: '全ワークスペース比較へ',
    overviewTotalTokens: '総トークン消費',
    overviewTotalWorkspaces: 'ワークスペース数',
    overviewNoData: '比較可能な統計データがまだありません',
    depts: {
      orchestrator: {
        name: 'ORCHESTRATOR',
        sub: '統括中枢',
        zone: 'コマンドブリッジ',
        role: '部門横断の戦略統括・/swarm 協調制御・タスク振り分け',
      },
      'video-dev': {
        name: 'VIDEO DEV',
        sub: '映像制作部',
        zone: 'スタジオウィング',
        role: 'MV絵コンテ・Google Flow映像・Flow Music・EffectCraft編集',
      },
      'web-dev': {
        name: 'WEB DEV',
        sub: 'Web開発部',
        zone: 'フロントエンドラボ',
        role: '公式ホームページ・games.jsonカタログ・GitHub Pages公開',
      },
      'game-dev': {
        name: 'GAME DEV',
        sub: 'ゲーム開発部',
        zone: 'アーケード工房',
        role: 'ブラウザミニゲームと星界パンテオンのプレイ体験開発',
      },
      'game-artist': {
        name: 'GAME ARTIST',
        sub: 'ゲーム美術部',
        zone: 'アートアトリエ',
        role: 'ドット絵スプライト・タイルセット・UIアート・アニメーション制作',
      },
      'tech-support': {
        name: 'TECH SUPPORT',
        sub: '技術基盤部',
        zone: 'インフラ運用室',
        role: 'Managerリポジトリ・Drive同期・Linux/EffectCraft運用・開発ツール',
      },
      'chat-handler': {
        name: 'CHAT HANDLER',
        sub: '広報連絡部',
        zone: 'コミュニケーションデスク',
        role: 'マルチプラットフォーム広報・コミュニティ対応・メール/チャット整理',
      },
      'plugin-dev': {
        name: 'PLUGIN DEV',
        sub: 'プラグイン開発部',
        zone: 'プラグイン工房',
        role: 'Antigravity MCP App プラグイン・デスクトップペット・UI拡張開発',
      },
    },
  },
};
