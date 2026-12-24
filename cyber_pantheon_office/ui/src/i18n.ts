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
  tokShort: string;
  close: string;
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
  depts: Record<string, DeptCopy>;
}

export const I18N: Record<Lang, Dict> = {
  'zh-TW': {
    brandTitle: 'CYBER PANTHEON OFFICE',
    brandSubPrefix: '星界萬神殿像素辦公室',
    zeroToken: '零 Token 即時輪詢',
    live: '連線中',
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
    tokShort: 'TOK',
    close: '關閉 ✕',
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
        role: 'Manager 倉庫、雲端同步、Linux/EffectCraft 維運與 Antigravity 插件',
      },
      'chat-handler': {
        name: 'CHAT HANDLER',
        sub: '社群通訊部',
        zone: '公關櫃檯',
        role: '多平台公關發布、社群調度與郵件/對話分流',
      },
    },
  },
  en: {
    brandTitle: 'CYBER PANTHEON OFFICE',
    brandSubPrefix: 'Pixel Office Simulation',
    zeroToken: 'Zero Token Refresh',
    live: 'LIVE',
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
    tokShort: 'TOK',
    close: 'CLOSE ✕',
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
        role: 'Manager repo, Drive sync, Linux/EffectCraft ops & Antigravity plugins',
      },
      'chat-handler': {
        name: 'CHAT HANDLER',
        sub: 'Comms & PR',
        zone: 'Comms Desk',
        role: 'Multi-platform PR, community dispatch & email/chat triage',
      },
    },
  },
  ja: {
    brandTitle: 'CYBER PANTHEON OFFICE',
    brandSubPrefix: '星界パンテオン・ピクセルオフィス',
    zeroToken: 'ゼロトークン自動更新',
    live: '接続中',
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
    tokShort: 'TOK',
    close: '閉じる ✕',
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
        role: 'Managerリポジトリ・Drive同期・Linux/EffectCraft運用・プラグイン開発',
      },
      'chat-handler': {
        name: 'CHAT HANDLER',
        sub: '広報連絡部',
        zone: 'コミュニケーションデスク',
        role: 'マルチプラットフォーム広報・コミュニティ対応・メール/チャット整理',
      },
    },
  },
};

