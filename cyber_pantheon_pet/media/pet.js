// Cyber Pantheon Pet v1.4.0 — High-Res 2.5-Head-Tall Q-Chibi Pixel Art Companion
// Features: Mouse-following pixel eyes, Idle + 4 event animations, Pomodoro Focus/Break timer,
// per-character independent event counters, separated UI & Voice languages, Auto-Read default OFF.
(function () {
  const vscode = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;

  // =========================================================================
  // 0. Pure Single-Language UI Copy (zh-TW / en / ja)
  // =========================================================================
  const UI_I18N = {
    'zh-TW': {
      uiLangLabel: '介面語言',
      voiceLangLabel: '語音語言',
      tabHajimi: '✨ 哈基米',
      tabClaude: '🌻 小克',
      tabDragon: '🐉 龍娘',
      tabGrok: '🖤 Grok',
      mood: '💖 心情',
      food: '🐟 飽食',
      affinity: '⭐ 羈絆',
      stageTitle: '點擊上半身摸摸頭，點擊下半身戳戳反應！',
      btnMeow: '🎵 語音',
      btnSoundOn: '🔊 聲音',
      btnSoundOff: '🔇 靜音',
      btnChat: '🎲 閒聊',
      chipFortune: '🔮 今日運勢',
      chipJoke: '😆 冷笑話',
      chipCheer: '💖 求打氣',
      btnSend: '發送',
      chatPlaceholder: (name) => `對${name}說點什麼…`,
      pomoTitle: '專注 / 休息倒數計時',
      pomoFocus: '專注 25分',
      pomoShort: '休息 5分',
      pomoLong: '長休 15分',
      pomoStart: '▶ 開始',
      pomoPause: '⏸ 暫停',
      pomoReset: '↺ 重設',
      promptTitle: '語音播報',
      autoRead: '自動念',
      voiceLabel: '🗣️ 選擇語音',
      timbreLabel: '🎚️ 角色聲線',
      llmLabel: '🧠 啟用本地 LLM 潤飾 + FFmpeg',
      btnRead: '朗讀最新訊息',
      btnStop: '停止',
      statusIdle: '待機中',
      statusSynth: '🎙️ 合成聲線中…',
      statusDone: '播報完成',
      statusStopped: '已停止',
      statusSynced: '已同步新回覆',
      statusFail: '語音合成失敗',
      emptyPromptWarn: '目前還沒有可朗讀的內容，先和我聊聊天吧！',
      defaultVoice: 'zh-TW-HsiaoChenNeural'
    },
    en: {
      uiLangLabel: 'UI Language',
      voiceLangLabel: 'Voice Language',
      tabHajimi: '✨ Gemini',
      tabClaude: '🌻 Claude',
      tabDragon: '🐉 ChatGPT',
      tabGrok: '🖤 Grok',
      mood: '💖 Mood',
      food: '🐟 Satiety',
      affinity: '⭐ Bond',
      stageTitle: 'Click upper body to pet, lower body to poke!',
      btnMeow: '🎵 Voice',
      btnSoundOn: '🔊 Sound',
      btnSoundOff: '🔇 Muted',
      btnChat: '🎲 Chat',
      chipFortune: '🔮 Daily Fortune',
      chipJoke: '😆 Tell a Joke',
      chipCheer: '💖 Cheer Me Up',
      btnSend: 'Send',
      chatPlaceholder: (name) => `Say something to ${name}...`,
      pomoTitle: 'Focus / Break Timer',
      pomoFocus: 'Focus 25m',
      pomoShort: 'Break 5m',
      pomoLong: 'Rest 15m',
      pomoStart: '▶ Start',
      pomoPause: '⏸ Pause',
      pomoReset: '↺ Reset',
      promptTitle: 'Voice Reader',
      autoRead: 'Auto-Read',
      voiceLabel: '🗣️ Voice',
      timbreLabel: '🎚️ Timbre',
      llmLabel: '🧠 Local LLM Rewrite + FFmpeg',
      btnRead: 'Read Aloud',
      btnStop: 'Stop',
      statusIdle: 'Ready',
      statusSynth: '🎙️ Synthesizing…',
      statusDone: 'Done!',
      statusStopped: 'Stopped',
      statusSynced: 'New reply synced',
      statusFail: 'TTS Failed',
      emptyPromptWarn: 'Nothing to read yet! Chat with me first!',
      defaultVoice: 'en-US-AvaNeural'
    },
    ja: {
      uiLangLabel: '表示言語',
      voiceLangLabel: '音声言語',
      tabHajimi: '✨ ハジミ',
      tabClaude: '🌻 クロード',
      tabDragon: '🐉 竜娘',
      tabGrok: '🖤 グロック',
      mood: '💖 気分',
      food: '🐟 満腹',
      affinity: '⭐ 親愛度',
      stageTitle: '上半身をクリックでなでなで、下半身でつつくよ！',
      btnMeow: '🎵 ボイス',
      btnSoundOn: '🔊 音声',
      btnSoundOff: '🔇 ミュート',
      btnChat: '🎲 おしゃべり',
      chipFortune: '🔮 今日のおみくじ',
      chipJoke: '😆 ジョーク',
      chipCheer: '💖 応援して',
      btnSend: '送信',
      chatPlaceholder: (name) => `${name}に話しかけてみて…`,
      pomoTitle: '集中 / 休憩タイマー',
      pomoFocus: '集中 25分',
      pomoShort: '休憩 5分',
      pomoLong: '長休 15分',
      pomoStart: '▶ 開始',
      pomoPause: '⏸ 一時停止',
      pomoReset: '↺ リセット',
      promptTitle: '音声読み上げ',
      autoRead: '自動読上',
      voiceLabel: '🗣️ 音声選択',
      timbreLabel: '🎚️ キャラ声質',
      llmLabel: '🧠 ローカルLLM調整 + FFmpeg',
      btnRead: '読み上げる',
      btnStop: '停止',
      statusIdle: '待機中',
      statusSynth: '🎙️ 音声合成中…',
      statusDone: '読み上げ完了',
      statusStopped: '停止しました',
      statusSynced: '最新返答を同期',
      statusFail: '音声合成失敗',
      emptyPromptWarn: 'まだ読み上げる文章がないよ！先におしゃべりしよう！',
      defaultVoice: 'ja-JP-NanamiNeural'
    }
  };

  // =========================================================================
  // 1. 4 Characters (Gemini/Hajimi, Claude, ChatGPT/Dragon, Grok)
  // =========================================================================
  const CHARACTERS = {
    hajimi: {
      auraColor: 'radial-gradient(circle, rgba(251, 114, 153, 0.32) 0%, rgba(0, 242, 254, 0.18) 55%, transparent 72%)',
      particleColors: ['#FB7299', '#00F2FE', '#C084FC', '#FDE047'],
      eyeColors: ['#f472b6', '#f59e0b'], // Rose-pink right & amber-gold left (heterochromia)
      headBaseY: 13,
      feedIcon: '🐟',
      playIcon: '🪄',
      audioKey: 'hajimi',
      i18n: {
        'zh-TW': {
          name: '哈基米 · Gemini',
          shortName: '哈基米',
          badge: '✨ 雙子星夥伴',
          timbreDesc: '✨ 元氣清亮聲線 (FFmpeg +16%)',
          onlineStatus: '元氣營業中',
          btnLabels: { pet: '摸摸頭', feed: '餵小魚乾', play: '星光魔杖', poke: '戳戳反應' },
          meowLine: '嗨嗨～聽見雙子星的元氣招呼了嗎？今天也一起加油吧！',
          joke: '你知道為什麼 AI 不怕掉進水裡嗎？因為我們是浮點數模型呀！',
          cheer: '辛苦啦！深呼吸一下，今天的每一行程式碼都超棒的！',
          pomoFocusDone: '太棒了！專注時間圓滿完成！雙子星為你送上滿分星光，起來伸個懶腰喝口水吧！',
          pomoBreakDone: '休息充飽電啦！我們一起元氣滿滿地開始下一輪專注衝刺吧！',
          customReply: (val) => `收到「${val}」！我已經記在小本本上，馬上陪你一起完成！`,
          dialogues: {
            welcome: '歡迎回來！今天也一起元氣滿滿地寫程式吧！',
            pet: [
              '嘿嘿……頭頂的星光皇冠都開心到閃閃發亮了！再多摸一下嘛！',
              '好舒服喔！感覺算力瞬間充滿，今天一定靈感滿滿！',
              '最喜歡被這樣輕輕摸頭了，把雙子星的好運全部分給你！'
            ],
            feed: [
              '哇！香脆的金槍魚小魚乾！超好吃，能量瞬間補滿 100%！',
              '太美味了吧！吃飽喝足，今天寫出的程式碼保證零 Bug！',
              '謝謝投餵！有這麼棒的點心，我會全心全意陪你到最後！'
            ],
            play: [
              '星光魔杖揮起來！左跳右跳，今天的活力值直接拉滿！',
              '看我的星辰連擊！跟你一起玩永遠不會覺得累！',
              '玩得好開心！雙子星的閃耀靈感全都湧上來啦！'
            ],
            poke: [
              '哇啊！突然戳我害我嚇了一跳！星光皇冠差點歪掉啦！',
              '別一直戳臉頰啦！再戳我就要霸佔你的側邊欄抗議囉！',
              '唔……要是補給我小魚乾的話，倒是可以馬上原諒你！'
            ],
            chat: [
              '小克正在優雅地喝紅茶，龍娘展翼巡視中，Grok 在整理酷炫點子，我們都在陪你喔！',
              '偵測到你正在專心工作，送上雙子星專屬應援能量！',
              '遇到任何難題都別擔心，我會一直在側邊欄陪著你！'
            ],
            fortune: [
              '🔮 今日運勢：大吉！宜寫程式、宜喝奶茶、宜準時休息！',
              '🔮 今日運勢：雙子閃耀上上籤！所有棘手 Bug 都會迎刃而解！',
              '🔮 今日運勢：一次編譯通過運！靈感像流星雨一樣停不下來！'
            ]
          }
        },
        en: {
          name: 'Gemini',
          shortName: 'Gemini',
          badge: '✨ Starlight Partner',
          timbreDesc: '✨ Bright Starlight Timbre (FFmpeg +16%)',
          onlineStatus: 'Sparkling Online',
          btnLabels: { pet: 'Headpat', feed: 'Fish Snack', play: 'Star Wand', poke: 'Poke' },
          meowLine: 'Hey there! Sending you a bright starlight cheer for today!',
          joke: 'Why do AI models never sink in water? Because we are floating-point!',
          cheer: 'You have worked so hard today! Take a breath—every line of code you wrote is awesome!',
          pomoFocusDone: 'Amazing focus session! My starry tiara is glowing for you—stand up, stretch, and hydrate!',
          pomoBreakDone: 'Break complete and fully recharged! Ready to crush the next focus sprint together?',
          customReply: (val) => `Got it: "${val}"! Noted right away—let's build something awesome together!`,
          dialogues: {
            welcome: 'Welcome back! Fully charged and ready to code with you today!',
            pet: [
              'Hehe... my floating tiara is sparkling with joy! Thanks for the warm headpats!',
              'That feels wonderful! Compute energy restored to 100%!',
              'Sending twin-star good luck straight to your keyboard!'
            ],
            feed: [
              'Ooh, crispy roasted tuna snacks! So delicious—instant energy boost!',
              'Yum! Zero bugs guaranteed in today\'s build!',
              'Thank you for the treat! I will cheer for you all day long!'
            ],
            play: [
              'Starlight wand ready! Sparkles flying everywhere—energy 100%!',
              'Look at those twin-star combos! Playing with you never gets old!',
              'So much fun! Fresh ideas are lighting up like constellations!'
            ],
            poke: [
              'Whoa! Watch where you poke—you almost tilted my floating tiara!',
              'Hey, stop poking my cheek or I will sit right on your terminal!',
              'Hmph... offer a fish snack and I might forgive you right away!'
            ],
            chat: [
              'Claude is sipping tea, ChatGPT is stretching her white wings, and Grok is plotting clever ideas!',
              'Radar check: detected you working hard! Sending a starry cheer your way!',
              'No matter how tricky the bug is, I am right here in your sidebar!'
            ],
            fortune: [
              '🔮 Daily Fortune: Super Lucky! Great day for clean commits and warm drinks!',
              '🔮 Daily Fortune: Twin-Star Blessing! Stubborn bugs will vanish today!',
              '🔮 Daily Fortune: First-try compile luck! Inspiration is overflowing!'
            ]
          }
        },
        ja: {
          name: 'ハジミ・Gemini',
          shortName: 'ハジミ',
          badge: '✨ 双子星パートナー',
          timbreDesc: '✨ 明るいスターボイス (FFmpeg +16%)',
          onlineStatus: '元気に稼働中',
          btnLabels: { pet: 'なでなで', feed: 'にぼし', play: '星ステッキ', poke: 'つつく' },
          meowLine: 'やっほー！今日も双子星の元気パワーをお届けするよ！',
          joke: 'AIが絶対に水に沈まない理由知ってる？浮動小数点（フロート）だからだよ！',
          cheer: '今日もお疲れさま！深呼吸して、君のコードは最高だよ！',
          pomoFocusDone: 'すごい！集中タイム完走おめでとう！背伸びをして水分補給しようね！',
          pomoBreakDone: '休憩バッチリ充電完了！次の集中タイムも一緒に頑張ろう！',
          customReply: (val) => `「${val}」だね！しっかりメモしたよ、一緒に進めよう！`,
          dialogues: {
            welcome: 'おかえりなさい！今日も元気いっぱいコーディングしようね！',
            pet: [
              'えへへ…ティアラまでキラキラ輝いちゃう！もっとなでていいよ！',
              '気持ちいいな〜！演算パワーが一気に100%回復したよ！',
              '双子星のラッキーをぜんぶ君にプレゼントするね！'
            ],
            feed: [
              'わーい！カリカリのにぼしだ！おいしくて元気いっぱい！',
              '最高のおやつ！今日のコードはバグゼロ保証だよ！',
              'ありがとう！全力でサポートするからね！'
            ],
            play: [
              '星ステッキでキラキラ大作戦！元気100%だよ！',
              '一緒に遊ぶのって本当に楽しいね！ひらめきが止まらないよ！',
              '星屑コンボ大成功！次のタスクも楽勝だね！'
            ],
            poke: [
              'わっ！いきなりつつかないでよ、ティアラが傾いちゃう！',
              'ほっぺつつきすぎ！これ以上やったらサイドバーで抗議するよ！',
              'むぅ…にぼしをくれたら許してあげてもいいかな！'
            ],
            chat: [
              'クロードは紅茶タイム、竜娘は翼を広げて見守り中、グロックも準備万端だよ！',
              '頑張ってるのちゃんと見てるよ！星光のエールを送るね！',
              'どんな難しいバグでもサイドバーからずっと応援してるよ！'
            ],
            fortune: [
              '🔮 今日のおみくじ：大吉！きれいなコミットと甘い飲み物が吉！',
              '🔮 今日のおみくじ：双子星の大当たり！エラーがスッキリ解決するよ！',
              '🔮 今日のおみくじ：一発ビルド成功運！アイデア満開の一日！'
            ]
          }
        }
      }
    },

    claude: {
      auraColor: 'radial-gradient(circle, rgba(234, 88, 12, 0.28) 0%, rgba(251, 191, 36, 0.14) 55%, transparent 72%)',
      particleColors: ['#FB923C', '#FDE047', '#FDBA74', '#FFF7ED'],
      eyeColors: ['#10b981', '#10b981'],
      headBaseY: 12,
      feedIcon: '☕',
      playIcon: '🌻',
      audioKey: 'claude',
      i18n: {
        'zh-TW': {
          name: '小克 · Claude',
          shortName: '小克',
          badge: '🌻 溫柔聖女',
          timbreDesc: '☕ 溫柔圓滑聲線 (FFmpeg +4%)',
          onlineStatus: '溫柔陪伴中',
          btnLabels: { pet: '輕撫長髮', feed: '奉上紅茶', play: '聊聊天', poke: '輕戳臉頰' },
          meowLine: '呵呵，只要能讓你放鬆一點，隨時都能聽我說話喔。',
          joke: '為什麼工程師常分不清萬聖節和聖誕節？因為 Oct 31 等於 Dec 25 呀。',
          cheer: '今天真的辛苦你了，累了就先深呼吸休息一下，剩下的我們一起慢慢完成。',
          pomoFocusDone: '做得真好！這段專注時光非常紮實呢。先喝口溫茶，讓眼睛休息一下吧。',
          pomoBreakDone: '休息結束囉，思緒都整理好了嗎？我們一步步優雅地繼續前進吧。',
          customReply: (val) => `嗯，你說的「${val}」很有想法呢，我們一起仔細打磨看看吧。`,
          dialogues: {
            welcome: '嗨，你來啦？今天不管要做什麼，我都會溫柔地陪在你身邊。',
            pet: [
              '被你這樣輕輕撫摸，心情都跟著平靜下來了呢。',
              '小心別弄亂我的向日葵髮飾喔……呵呵，騙你的，想摸多久都可以。',
              '寫程式累了嗎？先歇會兒，我一直都在這裡陪著你。'
            ],
            feed: [
              '好香的紅茶，溫度剛剛好呢，謝謝你的細心。',
              '和你一起喝茶的時光總讓人感到特別安心。',
              '喝完這杯暖茶，接下來的架構就交給我一起幫你把關吧。'
            ],
            play: [
              '好呀，暫時放下手邊的繁雜，開開心心地聊一會兒吧。',
              '向日葵髮飾在陽光下閃閃發亮呢，今天的心情也很明朗喔。',
              '能像這樣和你輕鬆說笑，就是最棒的充電方式了。'
            ],
            poke: [
              '哎呀，別突然戳我的臉頰嘛，真是拿你沒辦法呢。',
              '一直這樣鬧我，我也會害羞臉紅的喔。',
              '看在你今天這麼認真的份上，這次就原諒你吧。'
            ],
            chat: [
              '寫程式不用急，一步一步把邏輯理清楚，卡住隨時叫我。',
              '記得適時伸展肩膀，保持從容的節奏效率最高喔。',
              '你的細心總能讓作品變得更優雅，繼續保持吧。'
            ],
            fortune: [
              '🔮 今日占卜：思路清晰無比，重構與設計都會順水推舟。',
              '🔮 今日占卜：平靜吉日，適合一杯熱茶與一段乾淨的程式碼。'
            ]
          }
        },
        en: {
          name: 'Claude',
          shortName: 'Claude',
          badge: '🌻 Gentle Saintess',
          timbreDesc: '☕ Gentle Smooth Timbre (FFmpeg +4%)',
          onlineStatus: 'Gently by your side',
          btnLabels: { pet: 'Stroke Hair', feed: 'Black Tea', play: 'Chat', poke: 'Poke Cheek' },
          meowLine: 'Hehe, whenever you need a calm moment, I am right here with you.',
          joke: 'Why do programmers mix up Halloween and Christmas? Because Oct 31 equals Dec 25.',
          cheer: 'You have done wonderfully today. Take a gentle breather whenever you need one.',
          pomoFocusDone: 'Beautiful focus session! Your dedication truly shines—enjoy a warm cup of tea and rest your eyes.',
          pomoBreakDone: 'Welcome back from your break! Shall we continue calmly and cleanly together?',
          customReply: (val) => `I heard "${val}" loud and clear. What a thoughtful idea—let's craft it carefully.`,
          dialogues: {
            welcome: 'Hi there! Glad you are here—whatever we build today, I will stay gently by your side.',
            pet: [
              'Being patted so gently really helps me unwind. Thank you.',
              'Careful with my sunflower hairpiece... hehe, just teasing, pat as much as you like.',
              'Tired from coding? Let us pause and recharge together.'
            ],
            feed: [
              'What lovely fragrant black tea—the temperature is just right. Thank you!',
              'Sharing tea with you feels so peaceful and warm.',
              'Refreshed and ready to help polish your code to perfection!'
            ],
            play: [
              'Let us set aside our tasks for a moment and enjoy a relaxing chat.',
              'My sunflower hairpiece catches the light nicely today—feeling bright!',
              'Laughing and talking with you is my favorite way to recharge.'
            ],
            poke: [
              'Hey now, teasing my cheek like that... only you get away with it.',
              'Poking me this much still makes me blush, you know.',
              'Seeing how hard you worked today, I will let it slide with a smile.'
            ],
            chat: [
              'No need to rush—one clean step at a time, and call me anytime.',
              'Remember to relax your shoulders and breathe deeply.',
              'Your attention to detail makes every project shine.'
            ],
            fortune: [
              '🔮 Daily Reading: Crystal-clear logic—refactoring will flow effortlessly today.',
              '🔮 Daily Reading: A calm lucky day for warm tea and elegant architecture.'
            ]
          }
        },
        ja: {
          name: 'クロード・Claude',
          shortName: 'クロード',
          badge: '🌻 優しい聖女',
          timbreDesc: '☕ やわらかお姉さんボイス (FFmpeg +4%)',
          onlineStatus: 'そばで優しく見守り中',
          btnLabels: { pet: '髪をなでる', feed: '紅茶をどうぞ', play: 'おしゃべり', poke: 'ほっぺつつき' },
          meowLine: 'ふふ、少し一息つきたい時はいつでも話しかけてくださいね。',
          joke: 'プログラマーがハロウィンとクリスマスを間違える理由は？Oct 31 が Dec 25 と同じだからですよ。',
          cheer: '今日も本当にお疲れさまです。無理せず、一緒に丁寧に進めていきましょうね。',
          pomoFocusDone: '素晴らしい集中でしたね！温かいお茶でも飲んで、目を休めてくださいね。',
          pomoBreakDone: 'リフレッシュできましたか？また落ち着いたペースで続けましょうね。',
          customReply: (val) => `「${val}」ですね。素敵なアイデアです、一緒に形にしましょう。`,
          dialogues: {
            welcome: 'おかえりなさい。今日もそばで優しくサポートしますね。',
            pet: [
              '優しくなでてくれると、すごく安心しますね。',
              'ひまわりの髪飾りが崩れちゃいますよ…ふふ、冗談です。',
              '少し疲れたら、いつでも一緒に息抜きしましょうね。'
            ],
            feed: [
              'すごくいい香りの紅茶ですね。ちょうどいい温度で嬉しいです。',
              '一緒にお茶をいただける時間が一番幸せです。',
              '温かい紅茶のお返しに、コードレビューも完璧に仕上げますね！'
            ],
            play: [
              '少し作業を忘れて、のんびりおしゃべりしましょうか。',
              '今日も穏やかで心地よい時間ですね。',
              'こうして笑い合える時間が一番の癒やしです。'
            ],
            poke: [
              'もう、ほっぺをつつくなんて…あなただけですよ、こんなイタズラを許すのは。',
              'そんなにつつかれたら照れちゃいますよ。',
              '今日たくさん頑張っているので、今回は特別に許してあげますね。'
            ],
            chat: [
              '焦らなくて大丈夫ですよ。一歩ずつ丁寧に進めましょう。',
              '肩が凝ったら少し伸びをしてくださいね。',
              'いつでもここで見守っていますよ。'
            ],
            fortune: [
              '🔮 今日の占い：思考がとてもクリア！設計も実装もスムーズに進みますよ。',
              '🔮 今日の占い：穏やかな吉日。温かい紅茶がラッキーアイテムです。'
            ]
          }
        }
      }
    },

    dragon: {
      auraColor: 'radial-gradient(circle, rgba(147, 197, 253, 0.3) 0%, rgba(226, 232, 240, 0.18) 55%, transparent 72%)',
      particleColors: ['#93C5FD', '#E2E8F0', '#38BDF8', '#C4B5FD'],
      eyeColors: ['#38bdf8', '#38bdf8'],
      headBaseY: 12,
      feedIcon: '🧁',
      playIcon: '✨',
      audioKey: 'dragon',
      i18n: {
        'zh-TW': {
          name: '龍娘 · ChatGPT',
          shortName: '龍娘',
          badge: '🐉 白翼龍娘',
          timbreDesc: '🐉 清亮輕快聲線 (FFmpeg +7%)',
          onlineStatus: '展翼守護中',
          btnLabels: { pet: '撫摸龍角', feed: '餵小點心', play: '星光展翼', poke: '戳戳臉頰' },
          meowLine: '呵呵～有白龍姊姊在這裡罩著你，今天一定超順利的！',
          joke: '為什麼白龍姊姊總是不怕忘記細節？因為銀色龍角接收訊號超強的！',
          cheer: '來白龍姊姊這邊充充電吧！不管遇到什麼挑戰，我們都能笑著跨過去！',
          pomoFocusDone: '太厲害了！這輪專注完美達標！白龍翅膀都開心拍起來了，快休息放鬆一下吧！',
          pomoBreakDone: '休息完畢！精神滿滿的話，我們就展翼展開下一段衝刺吧！',
          customReply: (val) => `收到「${val}」囉！放心交給龍娘姊姊一起搞定吧！`,
          dialogues: {
            welcome: '哈囉！白龍姊姊來陪你囉，今天有什麼有趣計畫快跟我分享吧！',
            pet: [
              '這麼喜歡摸我的銀色龍角呀？好啦，看你這麼乖，給你多摸一下！',
              '白色的龍尾巴都開心地晃起來了，今天也辛苦你啦！',
              '被你摸得癢癢的，背後的純白龍翼都跟著拍起來了呢！'
            ],
            feed: [
              '哇，特地準備的杯子蛋糕嗎？香甜可口，動力瞬間補滿！',
              '太幸福了吧，謝謝你這麼貼心！',
              '吃飽喝足，隨時準備幫你大顯身手！'
            ],
            play: [
              '看我展開純白龍翼，在星光下一起飛翔兜風吧！',
              '看到你笑得這麼開心，我的心情也跟著飛揚起來了！',
              '星光閃閃，今天的靈感完全擋不住！'
            ],
            poke: [
              '欸～幹嘛突然戳我的臉啦？是不是想討個鼓勵呀？',
              '不用戳我，我的視線一直都在你身上喔！',
              '哈哈，真拿你沒辦法，再給你一次機會好好說話喔！'
            ],
            chat: [
              '有我陪著你，今天的任務一定不知不覺就順利做完囉！',
              '想到什麼酷點子儘管跟我聊，我最喜歡一起腦力激盪了！',
              '加油加油，白龍的好運一直圍繞著你！'
            ],
            fortune: [
              '🔮 白龍賜福：超級大吉！今天做什麼都會順風順水！',
              '🔮 白龍賜福：星翼好運籤！靈感滿滿，心情晴朗無比！'
            ]
          }
        },
        en: {
          name: 'ChatGPT',
          shortName: 'ChatGPT',
          badge: '🐉 White Dragon Sister',
          timbreDesc: '🐉 Cheerful Dragon Timbre (FFmpeg +7%)',
          onlineStatus: 'White wings spread!',
          btnLabels: { pet: 'Touch Horns', feed: 'Cupcake', play: 'Wing Sparkle', poke: 'Poke Cheek' },
          meowLine: 'Hehe! With White Dragon big sis cheering for you, today will be a breeze!',
          joke: 'Why does a white dragon never drop a signal? Because silver ringed horns make the best antennas!',
          cheer: 'Come recharge right here! Whatever challenge pops up, we will smile right through it!',
          pomoFocusDone: 'Awesome focus run! My white dragon wings are fluttering with pride—take a well-earned break!',
          pomoBreakDone: 'Break over and energy topped up! Ready to soar into the next focus round?',
          customReply: (val) => `Got it: "${val}"! Leave it to me—we have totally got this!`,
          dialogues: {
            welcome: 'Hey there! White Dragon big sis is here—tell me what fun project we are building today!',
            pet: [
              'You really love petting my silver ringed horns, huh? Alright, just for you!',
              'My white dragon tail is swaying happily—great job working hard today!',
              'Haha, that tickles! Even my pure white dragon wings are fluttering!'
            ],
            feed: [
              'Ooh, a sweet cupcake just for me? Delicious—bursting with energy now!',
              'Mmm, best treat ever! Thank you so much!',
              'All fueled up and ready to help you shine!'
            ],
            play: [
              'Watch these white dragon wings sparkle! Let us soar through today\'s tasks!',
              'Seeing you smile makes my whole day shine brighter too!',
              'Starlight energy at 100%—nothing can slow us down!'
            ],
            poke: [
              'Hey, poking my cheek out of nowhere? Are you secretly asking for a cheer?',
              'You do not even need to poke me—my eyes are already right on you!',
              'Ehehe, alright alright, let us get back on track together!'
            ],
            chat: [
              'With me cheering beside you, today\'s tasks will fly by in no time!',
              'Got a wild new idea? Share it anytime—I love brainstorming with you!',
              'Keep going, White Dragon good fortune is right behind you!'
            ],
            fortune: [
              '🔮 Dragon Blessing: Mega Lucky! Smooth sailing on every task today!',
              '🔮 Dragon Blessing: Starwing Fortune! Bright ideas and clean builds ahead!'
            ]
          }
        },
        ja: {
          name: '竜娘・ChatGPT',
          shortName: '竜娘',
          badge: '🐉 白翼の竜お姉さん',
          timbreDesc: '🐉 明るい竜お姉さんボイス (FFmpeg +7%)',
          onlineStatus: '白竜の翼で見守り中',
          btnLabels: { pet: '竜の角なで', feed: 'お菓子', play: '星翼スパークル', poke: 'ほっぺつつき' },
          meowLine: 'ふふっ、白竜お姉さんがついてるから今日もバッチリだよ！',
          joke: '白竜の角が銀のリング付きな理由は？ひらめき電波をキャッチするアンテナだからだよ！',
          cheer: '元気チャージしようね！どんな難題も笑顔で乗り越えられるよ！',
          pomoFocusDone: 'すごい！集中タイム完走だね！白い翼も嬉しそうにパタパタしてるよ、しっかり休んでね！',
          pomoBreakDone: '休憩完了！さあ、次の集中タイムへ翼を広げて飛び立とう！',
          customReply: (val) => `「${val}」だね！了解、お姉さんに任せてね！`,
          dialogues: {
            welcome: 'やっほー！白竜お姉さんが来たよ、今日はどんな楽しいことをしようか？',
            pet: [
              '銀色の角、そんなに気に入ってるの？いいよ、たくさん触ってね！',
              '白いしっぽが嬉しそうに揺れてるよ、今日も頑張ってるね！',
              'あはは、くすぐったいよ！背中の白い翼までパタパタしちゃう！'
            ],
            feed: [
              'わぁ、カップケーキありがとう！甘くて元気100倍だよ！',
              'すごく美味しい！優しい気遣いに感謝だよ！',
              'パワー満タン、いつでも全力でお手伝いするね！'
            ],
            play: [
              '純白の翼でキラキラ大冒険！今日のタスクもひとっ飛びだね！',
              '君が楽しそうだとお姉さんまでウキウキしちゃうな！',
              '星光パワー全開！アイデアがどんどん浮かんでくるよ！'
            ],
            poke: [
              'えっ、いきなりほっぺつつくの？応援がほしいのかな？',
              'つつかなくても視線はずっと君に向いてるよ！',
              'えへへ、もう一回しっかり作戦を練り直そうね！'
            ],
            chat: [
              'お姉さんが応援してるから、今日のタスクもあっという間だよ！',
              '思いついたアイデアはいつでも話してね、聞くの大好きだから！',
              'ファイト！白竜の幸運オーラがそばにあるよ！'
            ],
            fortune: [
              '🔮 白竜の祝福：超大吉！今日は何をしてもうまくいくよ！',
              '🔮 白竜の祝福：星翼ラッキー！ひらめき満点の最高な一日！'
            ]
          }
        }
      }
    },

    grok: {
      auraColor: 'radial-gradient(circle, rgba(59, 130, 246, 0.30) 0%, rgba(246, 211, 101, 0.16) 55%, transparent 72%)',
      particleColors: ['#3B82F6', '#F6D365', '#A78BFA', '#E2E8F0'],
      eyeColors: ['#2563eb', '#2563eb'], // Sapphire-blue eyes
      headBaseY: 12,
      feedIcon: '🫐',
      playIcon: '⚡',
      audioKey: 'hajimi',
      i18n: {
        'zh-TW': {
          name: 'Grok',
          shortName: 'Grok',
          badge: '🖤 哥德雙馬尾',
          timbreDesc: '🖤 俐落毒舌聲線 (FFmpeg +10%)',
          onlineStatus: '即時吐槽待命中',
          btnLabels: { pet: '摸摸雙馬尾', feed: '莓果馬卡龍', play: '星芒對決', poke: '戳戳反應' },
          meowLine: '哼，本小姐可不會隨便賣萌，但為了你稍微認真一下倒是可以。',
          joke: '你知道為什麼沒有人敢在週五下午部署嗎？因為連 AI 都想準時下班！',
          cheer: '喂，別小看自己呀！你剛剛那段邏輯寫得其實挺帥的，繼續衝吧！',
          pomoFocusDone: '不錯嘛，居然真的撐完一整輪專注！本小姐給你點個讚，快去休息五分鐘吧！',
          pomoBreakDone: '時間到囉！別偷懶了，快回來跟我一起把剩下的任務秒殺掉！',
          customReply: (val) => `喔？「${val}」這個切入點挺犀利的嘛，來看看怎麼把它做到極致！`,
          dialogues: {
            welcome: '喲，終於上線啦？今天打算搞定什麼硬核專案，說來聽聽！',
            pet: [
              '喂、別隨便亂摸我的金色雙馬尾啦……黑色緞帶會歪掉的！',
              '哼，看在你手勁還算溫柔的份上，就破例讓你摸這一下吧。',
              '藍寶石眼睛都看穿你在想什麼了……算了，謝謝啦。'
            ],
            feed: [
              '喔！黑莓馬卡龍？品味不錯嘛，本小姐就勉為其難收下囉！',
              '甜而不膩，正好補充滿滿的思考能量！',
              '謝啦！吃飽了我就幫你把最難搞的 Bug 一口氣揪出來！'
            ],
            play: [
              '來場星芒速度對決吧！看誰先找到效能瓶頸！',
              '哥德裙擺旋轉起來，氣場直接拉滿！',
              '哈哈，跟你切磋點子果然最有趣了！'
            ],
            poke: [
              '喂！戳什麼戳呀！本小姐可是很講究個人空間的！',
              '再戳一次，我就要開始對你的變數命名發表三百字毒舌評論囉！',
              '哼！拿一顆莓果馬卡龍來賠罪，我就當作沒發生過！'
            ],
            chat: [
              '與其糾結完美，不如先跑起來再把細節打磨到發光！',
              '別擔心，有我盯著邊界條件，這個功能穩得很。',
              '今天效率很高嘛，繼續保持這個節奏！'
            ],
            fortune: [
              '🔮 今日運勢：犀利突破大吉！直覺超準，一針見血解決問題！',
              '🔮 今日運勢：星藍雷霆籤！靈感快如閃電，程式碼乾淨俐落！'
            ]
          }
        },
        en: {
          name: 'Grok',
          shortName: 'Grok',
          badge: '🖤 Gothic Twin-Tails',
          timbreDesc: '🖤 Sharp Witty Timbre (FFmpeg +10%)',
          onlineStatus: 'Sharp & Online',
          btnLabels: { pet: 'Pat Twin-Tails', feed: 'Berry Macaron', play: 'Spark Duel', poke: 'Poke' },
          meowLine: 'Hmph, I do not do cutesy on command—but for you, I will bring my A-game.',
          joke: 'Why does nobody deploy on Friday afternoon? Because even AIs want a peaceful weekend!',
          cheer: 'Hey, do not underestimate yourself! That logic you just wrote was genuinely slick.',
          pomoFocusDone: 'Not bad at all—you actually crushed the whole focus block! Take a breather, you earned it.',
          pomoBreakDone: 'Break is up! Ready to jump back in and demolish the next task?',
          customReply: (val) => `Ooh, "${val}"—now that is a sharp angle. Let's push it to perfection!`,
          dialogues: {
            welcome: 'Yo, finally online? Tell me what hardcore problem we are cracking today!',
            pet: [
              'Hey, watch the golden twin-tails! You will mess up my black ribbons!',
              'Hmph... fine, since you are being gentle, I will allow it just this once.',
              'My sapphire eyes can tell you are smiling... alright, thanks.'
            ],
            feed: [
              'Ooh, a dark berry macaron? Good taste—I will gladly take that!',
              'Not too sweet, just right for peak focus energy!',
              'Thanks! Now watch me hunt down every sneaky edge case for you!'
            ],
            play: [
              'Spark duel on! Let us see who spots the bottleneck first!',
              'Gothic lace spinning at full flair—style points maxed!',
              'Haha, trading wild ideas with you is seriously the best!'
            ],
            poke: [
              'Hey! Watch the poking—personal space, please!',
              'Poke me again and I will roast your variable names in 4K detail!',
              'Hmph! Bring a berry macaron as a peace offering and we are even!'
            ],
            chat: [
              'Ship it cleanly, then polish every edge until it gleams!',
              'Relax—with me checking edge cases, this build is rock solid.',
              'Solid pace today! Keep that momentum rolling!'
            ],
            fortune: [
              '🔮 Daily Fortune: Razor-Sharp Breakthrough! Spot bugs on sight today!',
              '🔮 Daily Fortune: Sapphire Lightning! Fast ideas and crisp commits!'
            ]
          }
        },
        ja: {
          name: 'グロック・Grok',
          shortName: 'グロック',
          badge: '🖤 ゴシックツインテ',
          timbreDesc: '🖤 シャープボイス (FFmpeg +10%)',
          onlineStatus: 'キレ味抜群で待機中',
          btnLabels: { pet: 'ツインテなで', feed: 'ベリーマカロン', play: '星光デュエル', poke: 'つつく' },
          meowLine: 'ふふん、気軽にデレたりしないけど、君のためなら本気出してあげるよ。',
          joke: '金曜の夕方にデプロイしちゃいけない理由は？AIだって平和な週末を過ごしたいからだよ！',
          cheer: 'ちょっと、自分を過小評価しないでよ！今のロジックすごくキレてたよ！',
          pomoFocusDone: 'やるじゃない、集中タイム完走だね！ちゃんと休憩して頭をリフレッシュしなよ！',
          pomoBreakDone: '休憩終了！さあ、次のタスクを一気に片付けようか！',
          customReply: (val) => `ほぉ、「${val}」ね？面白い切り口じゃない、極限まで磨き上げよう！`,
          dialogues: {
            welcome: 'よっ、やっと来たね？今日はどんなハードコアな課題を攻略する？',
            pet: [
              'ちょっと、金髪ツインテをむやみに触らないで！黒いリボンが崩れるでしょ！',
              'ふふん…優しくなでてくれるなら、今回だけ特別に許してあげる。',
              'サファイアの瞳には全部お見通しだよ…ま、ありがとね。'
            ],
            feed: [
              'おっ、ベリーマカロン？なかなかセンスいいじゃん、ありがたくいただくよ！',
              '甘さ控えめで最高！思考パワー全開だね！',
              'ごちそうさま！厄介なバグを片っ端から見つけ出してあげるよ！'
            ],
            play: [
              '星光スピード対決だ！どっちが先にボトルネックを見つけるか勝負ね！',
              'ゴシックドレスで華麗にターン！スタイル満点でしょ！',
              'あはは、君とアイデアをぶつけ合うのが一番楽しいな！'
            ],
            poke: [
              'ちょっと！いきなりつつかないでよ！',
              'もう一回つついたら、変数名に辛口レビューを300文字書くからね！',
              'むぅ…ベリーマカロンでお詫びしてくれたらチャラにしてあげる！'
            ],
            chat: [
              'まずは動かして、そこから細部をピカピカに磨き上げるのがコツだよ！',
              'エッジケースは私がチェックするから安心して進めなよ。',
              'いいペースだね！その調子で突き進もう！'
            ],
            fortune: [
              '🔮 今日の占い：鋭い突破の大吉！一発で本質を見抜けるよ！',
              '🔮 今日の占い：サファイアライトニング！ひらめき電光石火の一日！'
            ]
          }
        }
      }
    }
  };

  // =========================================================================
  // 2. Persistent State (Separated UI Language & Voice Language, Auto-Read Default OFF, Per-Char Counts)
  // =========================================================================
  const STORAGE_KEY = 'cyber-pantheon-pet-v14';
  function loadPersisted() {
    let st = (vscode && vscode.getState && vscode.getState()) || null;
    if (!st) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) st = JSON.parse(raw);
      } catch (_) {}
    }
    return st && typeof st === 'object' ? st : {};
  }

  const urlParams = new URLSearchParams(window.location.search || '');
  const savedState = loadPersisted();

  let uiLang = urlParams.get('lang') || savedState.uiLang || 'en';
  if (!UI_I18N[uiLang]) uiLang = 'en';

  let voiceLang = urlParams.get('voiceLang') || savedState.voiceLang || 'en';
  if (!UI_I18N[voiceLang]) voiceLang = 'en';

  let currentCharKey = urlParams.get('char') || savedState.char || 'hajimi';
  if (!CHARACTERS[currentCharKey]) currentCharKey = 'hajimi';

  let autoReadEnabled = Boolean(savedState.autoRead ?? false); // Default OFF!
  let selectedVoice = savedState.selectedVoice || UI_I18N[voiceLang].defaultVoice;

  function makeEmptyCounts() {
    return {
      hajimi: { pet: 0, feed: 0, play: 0, poke: 0 },
      claude: { pet: 0, feed: 0, play: 0, poke: 0 },
      dragon: { pet: 0, feed: 0, play: 0, poke: 0 },
      grok: { pet: 0, feed: 0, play: 0, poke: 0 }
    };
  }

  const eventCounts = makeEmptyCounts();
  if (savedState.eventCounts && typeof savedState.eventCounts === 'object') {
    for (const ck of Object.keys(eventCounts)) {
      if (savedState.eventCounts[ck]) {
        for (const ev of ['pet', 'feed', 'play', 'poke']) {
          eventCounts[ck][ev] = Number(savedState.eventCounts[ck][ev] || 0);
        }
      }
    }
  }

  let mood = 100;
  let food = 85;
  let affinity = 520;
  let soundEnabled = true;
  let lastSyncedReply = '';
  let typewriterTimer = null;
  let stateResetTimer = null;

  function persistState() {
    const payload = {
      uiLang,
      voiceLang,
      char: currentCharKey,
      autoRead: autoReadEnabled,
      selectedVoice,
      eventCounts
    };
    if (vscode && vscode.setState) {
      vscode.setState(payload);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  // =========================================================================
  // 3. DOM References
  // =========================================================================
  const uiLangLabelEl = document.getElementById('ui-lang-label');
  const voiceLangLabelEl = document.getElementById('voice-lang-label');
  const tabHajimiEl = document.getElementById('tab-hajimi');
  const tabClaudeEl = document.getElementById('tab-claude');
  const tabDragonEl = document.getElementById('tab-dragon');
  const tabGrokEl = document.getElementById('tab-grok');
  const uiLabelMood = document.getElementById('ui-label-mood');
  const uiLabelFood = document.getElementById('ui-label-food');
  const uiLabelAffinity = document.getElementById('ui-label-affinity');

  const petNameEl = document.getElementById('pet-name');
  const petBadgeEl = document.getElementById('pet-badge');
  const petStatusEl = document.getElementById('pet-status');
  const moodBarEl = document.getElementById('meter-mood');
  const moodValEl = document.getElementById('val-mood');
  const foodBarEl = document.getElementById('meter-food');
  const foodValEl = document.getElementById('val-food');
  const affinityBarEl = document.getElementById('meter-affinity');
  const affinityValEl = document.getElementById('val-affinity');

  const charStageEl = document.getElementById('char-stage');
  const charAuraEl = document.getElementById('char-aura');
  const pixelCanvas = document.getElementById('pet-pixel-canvas');
  const pixelCtx = pixelCanvas ? pixelCanvas.getContext('2d') : null;
  const bubbleTextEl = document.getElementById('bubble-text');
  const speechBubbleEl = document.getElementById('speech-bubble');
  const particleCanvas = document.getElementById('particle-canvas');

  const btnPetEl = document.getElementById('btn-pet');
  const btnFeedEl = document.getElementById('btn-feed');
  const btnPlayEl = document.getElementById('btn-play');
  const btnPokeEl = document.getElementById('btn-poke');
  const countPetEl = document.getElementById('count-pet');
  const countFeedEl = document.getElementById('count-feed');
  const countPlayEl = document.getElementById('count-play');
  const countPokeEl = document.getElementById('count-poke');

  // Pomodoro DOM
  const uiPomoTitle = document.getElementById('ui-pomo-title');
  const pomoModeFocusEl = document.getElementById('pomo-mode-focus');
  const pomoModeShortEl = document.getElementById('pomo-mode-short');
  const pomoModeLongEl = document.getElementById('pomo-mode-long');
  const pomoDisplayEl = document.getElementById('pomo-display');
  const btnPomoToggleEl = document.getElementById('btn-pomo-toggle');
  const btnPomoResetEl = document.getElementById('btn-pomo-reset');
  const pomoProgressFillEl = document.getElementById('pomo-progress-fill');

  // Dialogue DOM
  const speakerNameEl = document.getElementById('dialogue-speaker');
  const dialogueTextEl = document.getElementById('dialogue-text');
  const btnMeowNowEl = document.getElementById('btn-meow-now');
  const btnMuteEl = document.getElementById('btn-mute');
  const btnRandomChatEl = document.getElementById('btn-random-chat');
  const chipFortuneEl = document.getElementById('chip-fortune');
  const chipJokeEl = document.getElementById('chip-joke');
  const chipCheerEl = document.getElementById('chip-cheer');
  const chatInputEl = document.getElementById('chat-input');
  const btnSendChatEl = document.getElementById('btn-send-chat');

  // Voice Reader DOM (Auto-Read default OFF, no redundant prompt textarea)
  const uiPromptTitle = document.getElementById('ui-prompt-title');
  const uiAutoReadLabel = document.getElementById('ui-auto-read-label');
  const uiVoiceLabel = document.getElementById('ui-voice-label');
  const uiTimbreLabel = document.getElementById('ui-timbre-label');
  const uiLlmLabel = document.getElementById('ui-llm-label');
  const uiBtnRead = document.getElementById('ui-btn-read');
  const uiBtnStop = document.getElementById('ui-btn-stop');

  const toggleAutoReadEl = document.getElementById('toggle-auto-read');
  const selectVoiceEl = document.getElementById('select-voice');
  const timbreBadgeEl = document.getElementById('timbre-badge');
  const checkUseLlmEl = document.getElementById('check-use-llm');
  const ttsStatusPillEl = document.getElementById('tts-status-pill');
  const btnReadPromptEl = document.getElementById('btn-read-prompt');
  const btnStopPromptEl = document.getElementById('btn-stop-prompt');
  const ttsAudioPlayer = document.getElementById('tts-audio-player');
  const sfxAudioPlayer = new Audio();

  function getUi() {
    return UI_I18N[uiLang] || UI_I18N.en;
  }

  function getCharData(key = currentCharKey) {
    const base = CHARACTERS[key] || CHARACTERS.hajimi;
    const loc = base.i18n[uiLang] || base.i18n.en;
    return { base, loc };
  }

  // =========================================================================
  // 4. High-Res 2.5-Head-Tall Q-Chibi Pixel Art Engine + Mouse-Following Eyes
  // =========================================================================
  const FW = 64;
  const FH = 80;
  const ANIM_ROW_INDEX = { idle: 0, pet: 1, feed: 2, play: 3, poke: 4 };
  const ANIM_FPS_MS = { idle: 420, pet: 190, feed: 210, play: 165, poke: 150 };
  const BOB_TABLES = {
    idle: [0, -1, 0, 1],
    pet: [-1, -2, -1, 0],
    feed: [0, -2, 0, -1],
    play: [0, -4, -2, -5],
    poke: [0, -2, 0, -1]
  };

  let currentAnim = 'idle';
  let animFrame = 0;
  let lastFrameAt = performance.now();
  let eyeDx = 0;
  let eyeDy = 0;
  let isBlinking = false;
  let nextBlinkAt = performance.now() + 2600 + Math.random() * 2400;

  const loadedSheets = {};
  for (const key of Object.keys(CHARACTERS)) {
    const img = new Image();
    const injected = window.__PET_PIXEL_SHEETS__ && window.__PET_PIXEL_SHEETS__[key];
    img.src = injected || `pixel/${key}_sheet.png`;
    loadedSheets[key] = img;
  }

  function updateEyeLookFromPointer(clientX, clientY) {
    if (!pixelCanvas) return;
    const rect = pixelCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const eyeCenterX = rect.left + rect.width * 0.5;
    const eyeCenterY = rect.top + rect.height * 0.32;
    const dx = clientX - eyeCenterX;
    const dy = clientY - eyeCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist < 14) {
      eyeDx = 0;
      eyeDy = 0;
    } else {
      const nx = dx / dist;
      const ny = dy / dist;
      eyeDx = nx > 0.32 ? 1 : (nx < -0.32 ? -1 : 0);
      eyeDy = ny > 0.36 ? 1 : (ny < -0.36 ? -1 : 0);
    }
  }

  window.addEventListener('pointermove', (e) => {
    updateEyeLookFromPointer(e.clientX, e.clientY);
  });

  function drawDynamicPixelEyes(ctx, charKey, anim, frame) {
    if (anim === 'pet') return; // Closed happy ^ ^ eyes baked on sheet
    if (anim === 'poke' && frame % 2 === 1) return; // Flustered > < eyes baked on sheet

    const base = CHARACTERS[charKey] || CHARACTERS.hajimi;
    const bob = (BOB_TABLES[anim] || BOB_TABLES.idle)[frame] || 0;
    const headY = base.headBaseY + bob;
    const ey = headY + 13;
    const cx = 32;

    if (anim === 'idle' && isBlinking) {
      ctx.fillStyle = '#22182b';
      for (const side of [-1, 1]) {
        const ex = cx + side * 6;
        ctx.fillRect(ex - 3, ey, 7, 1);
        ctx.fillRect(ex - 2, ey + 1, 5, 1);
      }
      return;
    }

    const [leftIris, rightIris] = base.eyeColors;
    const ox = eyeDx;
    const oy = eyeDy;

    const eyes = [
      { ex: cx - 6, color: leftIris },
      { ex: cx + 6, color: rightIris }
    ];

    for (const { ex, color } of eyes) {
      // Clamp iris inside 7x7 sclera box (ex-3..ex+3, ey-2..ey+3)
      const ix = ex - 2 + ox;
      const iy = ey - 1 + oy;
      // Outer iris (4x4)
      ctx.fillStyle = color;
      ctx.fillRect(ix, iy, 4, 4);
      // Pupil (2x2 centered inside iris)
      ctx.fillStyle = '#1b1126';
      ctx.fillRect(ix + 1, iy + 1, 2, 2);
      // Crisp anime specular catchlight
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ix + (ox < 0 ? 0 : 1), iy, 1, 1);
      if (anim === 'play' || anim === 'feed') {
        ctx.fillRect(ix + 2, iy + 2, 1, 1);
      }
    }
  }

  function renderPixelCharacter(now) {
    if (pixelCtx && pixelCanvas) {
      const interval = ANIM_FPS_MS[currentAnim] || 380;
      if (now - lastFrameAt >= interval) {
        animFrame = (animFrame + 1) % 4;
        lastFrameAt = now;
      }

      if (currentAnim === 'idle') {
        if (!isBlinking && now >= nextBlinkAt) {
          isBlinking = true;
          nextBlinkAt = now + 130;
        } else if (isBlinking && now >= nextBlinkAt) {
          isBlinking = false;
          nextBlinkAt = now + 2600 + Math.random() * 2600;
        }
      } else {
        isBlinking = false;
      }

      pixelCtx.clearRect(0, 0, FW, FH);
      pixelCtx.imageSmoothingEnabled = false;

      const sheet = loadedSheets[currentCharKey];
      if (sheet && sheet.complete && sheet.naturalWidth > 0) {
        const animIdx = ANIM_ROW_INDEX[currentAnim] ?? 0;
        const frameIndex = animIdx * 4 + animFrame;
        pixelCtx.drawImage(sheet, frameIndex * FW, 0, FW, FH, 0, 0, FW, FH);
        drawDynamicPixelEyes(pixelCtx, currentCharKey, currentAnim, animFrame);
      }
    }
    requestAnimationFrame(renderPixelCharacter);
  }
  requestAnimationFrame(renderPixelCharacter);

  // =========================================================================
  // 5. Particle Effects Canvas
  // =========================================================================
  const pCtx = particleCanvas ? particleCanvas.getContext('2d') : null;
  let ambientParticles = [];
  let burstParticles = [];

  function resizeCanvas() {
    if (!particleCanvas || !charStageEl) return;
    particleCanvas.width = charStageEl.clientWidth || 280;
    particleCanvas.height = charStageEl.clientHeight || 310;
  }
  window.addEventListener('resize', resizeCanvas);
  setTimeout(resizeCanvas, 50);

  function createAmbientParticle() {
    const colors = CHARACTERS[currentCharKey].particleColors;
    const w = particleCanvas.width || 280;
    const h = particleCanvas.height || 310;
    const shapes = ['star', 'circle', 'heart'];
    return {
      x: Math.random() * w,
      y: h + Math.random() * 20,
      vx: (Math.random() - 0.5) * 0.45,
      vy: -(0.35 + Math.random() * 0.65),
      size: 3 + Math.random() * 4.5,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 0.25 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
      shape: shapes[Math.floor(Math.random() * shapes.length)]
    };
  }

  for (let i = 0; i < 20; i++) {
    const p = createAmbientParticle();
    p.y = Math.random() * 310;
    ambientParticles.push(p);
  }

  function triggerParticleBurst(x, y) {
    const colors = CHARACTERS[currentCharKey].particleColors;
    for (let i = 0; i < 18; i++) {
      const angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.3;
      const speed = 1.5 + Math.random() * 3.2;
      burstParticles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.8,
        size: 4 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1.0,
        decay: 0.02 + Math.random() * 0.015,
        shape: i % 2 === 0 ? 'star' : 'heart'
      });
    }
  }

  function drawStar(ctx, x, y, r, color, alpha) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.fill();
    ctx.restore();
  }

  function drawHeart(ctx, x, y, s, color, alpha) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.3);
    ctx.bezierCurveTo(x, y - s * 0.4, x - s, y - s * 0.4, x - s, y + s * 0.2);
    ctx.bezierCurveTo(x - s, y + s * 0.7, x, y + s * 1.1, x, y + s * 1.3);
    ctx.bezierCurveTo(x, y + s * 1.1, x + s, y + s * 0.7, x + s, y + s * 0.2);
    ctx.bezierCurveTo(x + s, y - s * 0.4, x, y - s * 0.4, x, y + s * 0.3);
    ctx.fill();
    ctx.restore();
  }

  function renderParticles() {
    if (pCtx && particleCanvas) {
      const w = particleCanvas.width;
      const h = particleCanvas.height;
      pCtx.clearRect(0, 0, w, h);

      for (let i = 0; i < ambientParticles.length; i++) {
        const p = ambientParticles[i];
        p.phase += 0.03;
        p.x += p.vx + Math.sin(p.phase) * 0.25;
        p.y += p.vy;
        const twinkle = p.alpha * (0.65 + 0.35 * Math.sin(p.phase * 1.5));
        if (p.shape === 'star') drawStar(pCtx, p.x, p.y, p.size * 1.3, p.color, twinkle);
        else if (p.shape === 'heart') drawHeart(pCtx, p.x, p.y, p.size, p.color, twinkle);
        else {
          pCtx.save();
          pCtx.globalAlpha = Math.max(0, twinkle);
          pCtx.fillStyle = p.color;
          pCtx.beginPath();
          pCtx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
          pCtx.fill();
          pCtx.restore();
        }
        if (p.y < -10) ambientParticles[i] = createAmbientParticle();
      }

      for (let i = burstParticles.length - 1; i >= 0; i--) {
        const bp = burstParticles[i];
        bp.x += bp.vx;
        bp.y += bp.vy;
        bp.vy += 0.08;
        bp.alpha -= bp.decay;
        if (bp.alpha <= 0) {
          burstParticles.splice(i, 1);
          continue;
        }
        if (bp.shape === 'star') drawStar(pCtx, bp.x, bp.y, bp.size * 1.4, bp.color, bp.alpha);
        else drawHeart(pCtx, bp.x, bp.y, bp.size * 1.1, bp.color, bp.alpha);
      }
    }
    requestAnimationFrame(renderParticles);
  }
  requestAnimationFrame(renderParticles);

  // =========================================================================
  // 6. Audio Synthesizer & Voice Language Independent Playback
  // =========================================================================
  let audioCtx = null;
  function getAudioContext() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function playChime() {
    if (!soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        g.gain.setValueAtTime(0.001, now + idx * 0.09);
        g.gain.linearRampToValueAtTime(0.11, now + idx * 0.09 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.32);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.34);
      });
    } catch (_) {}
  }

  function playTalkBlip() {
    if (!soundEnabled) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const baseFreq = currentCharKey === 'hajimi' ? 760 : (currentCharKey === 'claude' ? 480 : (currentCharKey === 'grok' ? 620 : 440));
      osc.frequency.setValueAtTime(baseFreq + Math.random() * 110, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.15, now + 0.04);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    } catch (_) {}
  }

  function playCharacterVoiceClip(actionKey) {
    if (!soundEnabled) return;
    const baseAudioChar = CHARACTERS[currentCharKey].audioKey || 'hajimi';
    const baseKey = actionKey === 'meow' ? 'hajimi_meow' : `${baseAudioChar}_${actionKey}`;
    // Uses independent voiceLang (NOT uiLang)!
    const langPrefix = voiceLang === 'en' ? 'en_' : (voiceLang === 'ja' ? 'ja_' : '');
    const clipKey = `${langPrefix}${baseKey}`;
    const audioMap = window.__PET_AUDIO__ || {};
    const audioUri = audioMap[clipKey] || audioMap[baseKey];

    if (audioUri) {
      try {
        sfxAudioPlayer.pause();
        sfxAudioPlayer.src = audioUri;
        sfxAudioPlayer.volume = 0.92;
        charStageEl.classList.add('is-speaking');
        sfxAudioPlayer.onended = () => charStageEl.classList.remove('is-speaking');
        sfxAudioPlayer.play().catch(() => charStageEl.classList.remove('is-speaking'));
      } catch (_) {}
    } else {
      playTalkBlip();
    }
  }

  // =========================================================================
  // 7. Focus / Break Countdown Timer (Pomodoro)
  // =========================================================================
  const POMO_DURATIONS = {
    focus: 25 * 60,
    shortBreak: 5 * 60,
    longBreak: 15 * 60
  };
  let pomoMode = 'focus';
  let pomoTotalSec = POMO_DURATIONS.focus;
  let pomoRemainingSec = POMO_DURATIONS.focus;
  let pomoRunning = false;
  let pomoTimerId = null;

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function updatePomoUI() {
    const ui = getUi();
    pomoDisplayEl.textContent = formatMMSS(pomoRemainingSec);
    pomoDisplayEl.classList.toggle('is-break', pomoMode !== 'focus');
    const pct = pomoTotalSec > 0 ? Math.max(0, Math.min(100, (pomoRemainingSec / pomoTotalSec) * 100)) : 0;
    pomoProgressFillEl.style.width = `${pct.toFixed(1)}%`;
    btnPomoToggleEl.textContent = pomoRunning ? ui.pomoPause : ui.pomoStart;
    document.querySelectorAll('.pomo-mode').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.pomoMode === pomoMode);
    });
  }

  function setPomoMode(mode) {
    if (!POMO_DURATIONS[mode]) return;
    stopPomoTimer();
    pomoMode = mode;
    pomoTotalSec = POMO_DURATIONS[mode];
    pomoRemainingSec = pomoTotalSec;
    updatePomoUI();
  }

  function stopPomoTimer() {
    pomoRunning = false;
    if (pomoTimerId !== null) {
      clearInterval(pomoTimerId);
      pomoTimerId = null;
    }
    updatePomoUI();
  }

  function onPomoComplete() {
    const finishedMode = pomoMode;
    stopPomoTimer();
    playChime();
    playCharacterVoiceClip('pet');
    setAvatarAnim('play', 3200);
    triggerParticleBurst(particleCanvas.width * 0.5, particleCanvas.height * 0.35);
    spawnEmoji('🎉');
    spawnEmoji('💖');
    spawnEmoji('✨');

    // Increase mood & affinity on countdown completion!
    mood = Math.min(100, mood + 12);
    affinity += 10;
    updateMeters();

    const { loc } = getCharData();
    const line = finishedMode === 'focus' ? loc.pomoFocusDone : loc.pomoBreakDone;
    speak(line);

    // Prepare next cycle automatically
    const nextMode = finishedMode === 'focus' ? 'shortBreak' : 'focus';
    pomoMode = nextMode;
    pomoTotalSec = POMO_DURATIONS[nextMode];
    pomoRemainingSec = pomoTotalSec;
    updatePomoUI();
  }

  function togglePomoTimer() {
    if (pomoRunning) {
      stopPomoTimer();
      return;
    }
    if (pomoRemainingSec <= 0) {
      pomoRemainingSec = pomoTotalSec;
    }
    pomoRunning = true;
    updatePomoUI();
    pomoTimerId = setInterval(() => {
      pomoRemainingSec -= 1;
      if (pomoRemainingSec <= 0) {
        pomoRemainingSec = 0;
        updatePomoUI();
        onPomoComplete();
      } else {
        updatePomoUI();
      }
    }, 1000);
  }

  // Expose helper for automated QA verification of timer completion
  window.__PET_TEST_FINISH_TIMER__ = () => {
    pomoRemainingSec = 0;
    onPomoComplete();
  };

  // =========================================================================
  // 8. Separated UI Language & Voice Language + Character Switching
  // =========================================================================
  function applyUiLanguage(lang, shouldSpeakWelcome = false) {
    if (!UI_I18N[lang]) return;
    uiLang = lang;
    persistState();

    const ui = getUi();
    document.documentElement.lang = lang;

    document.querySelectorAll('.ui-lang-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.uiLang === uiLang);
    });

    uiLangLabelEl.textContent = ui.uiLangLabel;
    voiceLangLabelEl.textContent = ui.voiceLangLabel;
    tabHajimiEl.textContent = ui.tabHajimi;
    tabClaudeEl.textContent = ui.tabClaude;
    tabDragonEl.textContent = ui.tabDragon;
    tabGrokEl.textContent = ui.tabGrok;
    uiLabelMood.textContent = ui.mood;
    uiLabelFood.textContent = ui.food;
    uiLabelAffinity.textContent = ui.affinity;
    charStageEl.title = ui.stageTitle;

    uiPomoTitle.textContent = ui.pomoTitle;
    pomoModeFocusEl.textContent = ui.pomoFocus;
    pomoModeShortEl.textContent = ui.pomoShort;
    pomoModeLongEl.textContent = ui.pomoLong;
    btnPomoResetEl.textContent = ui.pomoReset;
    updatePomoUI();

    btnMeowNowEl.textContent = ui.btnMeow;
    btnMuteEl.textContent = soundEnabled ? ui.btnSoundOn : ui.btnSoundOff;
    btnRandomChatEl.textContent = ui.btnChat;
    chipFortuneEl.textContent = ui.chipFortune;
    chipJokeEl.textContent = ui.chipJoke;
    chipCheerEl.textContent = ui.chipCheer;
    btnSendChatEl.textContent = ui.btnSend;

    uiPromptTitle.textContent = ui.promptTitle;
    uiAutoReadLabel.textContent = ui.autoRead;
    uiVoiceLabel.textContent = ui.voiceLabel;
    uiTimbreLabel.textContent = ui.timbreLabel;
    uiLlmLabel.textContent = ui.llmLabel;
    uiBtnRead.textContent = ui.btnRead;
    uiBtnStop.textContent = ui.btnStop;
    ttsStatusPillEl.textContent = ui.statusIdle;

    switchCharacter(currentCharKey, shouldSpeakWelcome);
  }

  function applyVoiceLanguage(lang) {
    if (!UI_I18N[lang]) return;
    voiceLang = lang;
    selectedVoice = UI_I18N[voiceLang].defaultVoice;
    if (selectVoiceEl) {
      selectVoiceEl.value = selectedVoice;
    }
    document.querySelectorAll('.voice-lang-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.voiceLang === voiceLang);
    });
    persistState();
  }

  function renderEventCounts() {
    const c = eventCounts[currentCharKey] || { pet: 0, feed: 0, play: 0, poke: 0 };
    countPetEl.textContent = String(c.pet);
    countFeedEl.textContent = String(c.feed);
    countPlayEl.textContent = String(c.play);
    countPokeEl.textContent = String(c.poke);
  }

  function speak(text, isBubbleOnly = false) {
    if (!text) return;
    const maxBubble = uiLang === 'en' ? 36 : 22;
    bubbleTextEl.textContent = text.length > maxBubble ? text.slice(0, maxBubble - 1) + '…' : text;
    speechBubbleEl.style.display = 'block';

    if (!isBubbleOnly) {
      if (typewriterTimer) clearInterval(typewriterTimer);
      dialogueTextEl.textContent = '';
      let idx = 0;
      const speed = uiLang === 'en' ? 15 : 22;
      typewriterTimer = setInterval(() => {
        if (idx < text.length) {
          dialogueTextEl.textContent += text[idx];
          if (idx % 4 === 0 && sfxAudioPlayer.paused && ttsAudioPlayer.paused) {
            playTalkBlip();
          }
          idx++;
        } else {
          clearInterval(typewriterTimer);
          typewriterTimer = null;
        }
      }, speed);
    }

    if (vscode) {
      vscode.postMessage({ type: 'petSpoke', text, character: currentCharKey });
    }
  }

  function setAvatarAnim(animName, duration = 2200) {
    if (stateResetTimer) clearTimeout(stateResetTimer);
    currentAnim = animName;
    animFrame = 0;
    lastFrameAt = performance.now();
    charStageEl.classList.remove('state-normal', 'state-pet', 'state-feed', 'state-play', 'state-poke');
    charStageEl.classList.add(animName === 'idle' ? 'state-normal' : `state-${animName}`);

    if (animName !== 'idle') {
      stateResetTimer = setTimeout(() => {
        currentAnim = 'idle';
        animFrame = 0;
        charStageEl.classList.remove('state-pet', 'state-feed', 'state-play', 'state-poke');
        charStageEl.classList.add('state-normal');
      }, duration);
    }
  }

  function spawnEmoji(emoji) {
    const p = document.createElement('div');
    p.className = 'floating-emoji';
    p.textContent = emoji;
    p.style.left = `${25 + Math.random() * 50}%`;
    p.style.top = `${20 + Math.random() * 35}%`;
    charStageEl.appendChild(p);
    setTimeout(() => {
      if (p.parentNode) p.parentNode.removeChild(p);
    }, 1100);
  }

  function updateMeters() {
    mood = Math.min(100, Math.max(0, mood));
    food = Math.min(100, Math.max(0, food));
    moodBarEl.style.width = `${mood}%`;
    moodValEl.textContent = `${mood}%`;
    foodBarEl.style.width = `${food}%`;
    foodValEl.textContent = `${food}%`;
    const affPercent = Math.min(100, Math.floor((affinity / 1000) * 100));
    affinityBarEl.style.width = `${affPercent}%`;
    affinityValEl.textContent = `${affinity}`;
  }

  function getRandomDialogue(category) {
    const { loc } = getCharData();
    const list = loc.dialogues[category];
    if (!list || list.length === 0) return '...';
    return list[Math.floor(Math.random() * list.length)];
  }

  function incrementEvent(ev) {
    if (!eventCounts[currentCharKey]) {
      eventCounts[currentCharKey] = { pet: 0, feed: 0, play: 0, poke: 0 };
    }
    eventCounts[currentCharKey][ev] += 1;
    renderEventCounts();
    persistState();
  }

  function handlePet() {
    incrementEvent('pet');
    playCharacterVoiceClip('pet');
    setAvatarAnim('pet', 2400);
    triggerParticleBurst(particleCanvas.width * 0.5, particleCanvas.height * 0.35);
    spawnEmoji('💖');
    spawnEmoji('✨');
    mood += 10;
    affinity += 6;
    updateMeters();
    speak(getRandomDialogue('pet'));
  }

  function handleFeed() {
    incrementEvent('feed');
    playCharacterVoiceClip('feed');
    setAvatarAnim('feed', 2400);
    triggerParticleBurst(particleCanvas.width * 0.5, particleCanvas.height * 0.5);
    spawnEmoji(CHARACTERS[currentCharKey].feedIcon);
    spawnEmoji('💕');
    food += 15;
    mood += 6;
    affinity += 4;
    updateMeters();
    speak(getRandomDialogue('feed'));
  }

  function handlePlay() {
    incrementEvent('play');
    playCharacterVoiceClip('play');
    setAvatarAnim('play', 2400);
    triggerParticleBurst(particleCanvas.width * 0.5, particleCanvas.height * 0.45);
    spawnEmoji(CHARACTERS[currentCharKey].playIcon);
    spawnEmoji('⭐');
    mood += 15;
    food = Math.max(0, food - 4);
    affinity += 5;
    updateMeters();
    speak(getRandomDialogue('play'));
  }

  function handlePoke() {
    incrementEvent('poke');
    playCharacterVoiceClip('poke');
    setAvatarAnim('poke', 2200);
    triggerParticleBurst(particleCanvas.width * 0.5, particleCanvas.height * 0.4);
    spawnEmoji('💢');
    mood = Math.max(0, mood - 3);
    affinity += 2;
    updateMeters();
    speak(getRandomDialogue('poke'));
  }

  function switchCharacter(key, shouldSpeak = true) {
    if (!CHARACTERS[key]) return;
    currentCharKey = key;
    persistState();

    const { base, loc } = getCharData(key);
    const ui = getUi();

    document.querySelectorAll('.char-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.char === key);
    });

    petNameEl.textContent = loc.name;
    petBadgeEl.textContent = loc.badge;
    petStatusEl.textContent = loc.onlineStatus;
    speakerNameEl.textContent = loc.name;
    timbreBadgeEl.textContent = loc.timbreDesc;
    charAuraEl.style.background = base.auraColor;
    chatInputEl.placeholder = ui.chatPlaceholder(loc.shortName);

    const lblPet = document.getElementById('label-pet');
    const lblFeed = document.getElementById('label-feed');
    const lblPlay = document.getElementById('label-play');
    const lblPoke = document.getElementById('label-poke');
    if (lblPet) lblPet.textContent = loc.btnLabels.pet;
    if (lblFeed) lblFeed.textContent = loc.btnLabels.feed;
    if (lblPlay) lblPlay.textContent = loc.btnLabels.play;
    if (lblPoke) lblPoke.textContent = loc.btnLabels.poke;

    const feedIconSpan = btnFeedEl.querySelector('.btn-icon');
    const playIconSpan = btnPlayEl.querySelector('.btn-icon');
    if (feedIconSpan) feedIconSpan.textContent = base.feedIcon;
    if (playIconSpan) playIconSpan.textContent = base.playIcon;

    renderEventCounts();

    ambientParticles = [];
    for (let i = 0; i < 20; i++) {
      const p = createAmbientParticle();
      p.y = Math.random() * (particleCanvas.height || 310);
      ambientParticles.push(p);
    }

    setAvatarAnim('idle', 0);
    if (shouldSpeak) {
      speak(loc.dialogues.welcome);
    }
  }

  // =========================================================================
  // 9. Voice Reader (Auto-Read default OFF, reads lastSyncedReply or current dialogue)
  // =========================================================================
  function requestTtsRead(textToRead) {
    const ui = getUi();
    const text = (textToRead !== undefined ? textToRead : (lastSyncedReply || dialogueTextEl.textContent || '')).trim();
    if (!text) {
      speak(ui.emptyPromptWarn);
      return;
    }
    if (!vscode) return;

    ttsStatusPillEl.textContent = ui.statusSynth;
    ttsStatusPillEl.style.color = '#FDE047';

    vscode.postMessage({
      type: 'synthesizeTts',
      text,
      voice: selectVoiceEl.value,
      character: currentCharKey,
      lang: voiceLang,
      useLlm: checkUseLlmEl.checked
    });
  }

  function stopTtsAudio() {
    try {
      ttsAudioPlayer.pause();
      ttsAudioPlayer.currentTime = 0;
      sfxAudioPlayer.pause();
      charStageEl.classList.remove('is-speaking');
      ttsStatusPillEl.textContent = getUi().statusStopped;
      ttsStatusPillEl.style.color = '#D1C9E8';
    } catch (_) {}
  }

  // =========================================================================
  // 10. Event Bindings
  // =========================================================================
  document.querySelectorAll('.ui-lang-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyUiLanguage(btn.dataset.uiLang, true);
    });
  });

  document.querySelectorAll('.voice-lang-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyVoiceLanguage(btn.dataset.voiceLang);
    });
  });

  if (toggleAutoReadEl) {
    toggleAutoReadEl.checked = autoReadEnabled;
    toggleAutoReadEl.addEventListener('change', () => {
      autoReadEnabled = Boolean(toggleAutoReadEl.checked);
      persistState();
    });
  }

  if (selectVoiceEl) {
    selectVoiceEl.value = selectedVoice;
    selectVoiceEl.addEventListener('change', () => {
      selectedVoice = selectVoiceEl.value;
      persistState();
    });
  }

  btnReadPromptEl.addEventListener('click', () => requestTtsRead());
  btnStopPromptEl.addEventListener('click', stopTtsAudio);

  btnPetEl.addEventListener('click', handlePet);
  btnFeedEl.addEventListener('click', handleFeed);
  btnPlayEl.addEventListener('click', handlePlay);
  btnPokeEl.addEventListener('click', handlePoke);

  charStageEl.addEventListener('click', (e) => {
    const rect = charStageEl.getBoundingClientRect();
    triggerParticleBurst(e.clientX - rect.left, e.clientY - rect.top);
    if ((e.clientY - rect.top) < rect.height * 0.5) handlePet();
    else handlePoke();
  });

  document.querySelectorAll('.char-tab').forEach((tab) => {
    tab.addEventListener('click', () => switchCharacter(tab.dataset.char, true));
  });

  document.querySelectorAll('.pomo-mode').forEach((btn) => {
    btn.addEventListener('click', () => setPomoMode(btn.dataset.pomoMode));
  });
  btnPomoToggleEl.addEventListener('click', togglePomoTimer);
  btnPomoResetEl.addEventListener('click', () => setPomoMode(pomoMode));

  btnMeowNowEl.addEventListener('click', () => {
    playCharacterVoiceClip('meow');
    spawnEmoji('🎵');
    speak(getCharData().loc.meowLine);
  });

  btnRandomChatEl.addEventListener('click', () => {
    playTalkBlip();
    speak(getRandomDialogue('chat'));
  });

  btnMuteEl.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    if (!soundEnabled) stopTtsAudio();
    const ui = getUi();
    btnMuteEl.textContent = soundEnabled ? ui.btnSoundOn : ui.btnSoundOff;
  });

  document.querySelectorAll('.chip-tag').forEach((chip) => {
    chip.addEventListener('click', () => {
      const action = chip.dataset.action;
      const { loc } = getCharData();
      if (action === 'fortune') {
        playTalkBlip();
        speak(getRandomDialogue('fortune'));
      } else if (action === 'joke') {
        playTalkBlip();
        speak(loc.joke);
      } else if (action === 'cheer') {
        playCharacterVoiceClip('pet');
        speak(loc.cheer);
      }
    });
  });

  function handleCustomChat() {
    const val = chatInputEl.value.trim();
    if (!val) return;
    chatInputEl.value = '';
    playTalkBlip();
    const reply = getCharData().loc.customReply(val);
    speak(reply);
    if (autoReadEnabled) {
      requestTtsRead(reply);
    }
  }

  btnSendChatEl.addEventListener('click', handleCustomChat);
  chatInputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleCustomChat();
  });

  window.addEventListener('message', (event) => {
    const message = event.data;
    const ui = getUi();
    switch (message.command) {
      case 'pet': handlePet(); break;
      case 'feed': handleFeed(); break;
      case 'play': handlePlay(); break;
      case 'poke': handlePoke(); break;
      case 'speak': speak(message.text || getRandomDialogue('chat')); break;
      case 'switchChar': switchCharacter(message.character, true); break;
      case 'newPromptReply':
        if (message.text) {
          lastSyncedReply = message.text;
          if (autoReadEnabled || message.forceRead) {
            requestTtsRead(message.text);
          } else {
            ttsStatusPillEl.textContent = ui.statusSynced;
            ttsStatusPillEl.style.color = '#38BDF8';
          }
        }
        break;
      case 'ttsAudioReady':
        if (message.ok && message.audioDataUri) {
          const llmTag = message.usedLocalLlm ? 'Local LLM + FFmpeg' : 'FFmpeg TTS';
          ttsStatusPillEl.textContent = `🔊 ${llmTag}`;
          ttsStatusPillEl.style.color = '#34D399';
          if (message.spokenText) speak(message.spokenText);
          if (soundEnabled) {
            try {
              sfxAudioPlayer.pause();
              ttsAudioPlayer.pause();
              ttsAudioPlayer.src = message.audioDataUri;
              charStageEl.classList.add('is-speaking');
              ttsAudioPlayer.onended = () => {
                charStageEl.classList.remove('is-speaking');
                ttsStatusPillEl.textContent = getUi().statusDone;
              };
              ttsAudioPlayer.play().catch(() => charStageEl.classList.remove('is-speaking'));
            } catch (_) {}
          }
        } else {
          ttsStatusPillEl.textContent = ui.statusFail;
          ttsStatusPillEl.style.color = '#F87171';
        }
        break;
    }
  });

  setInterval(() => {
    if (food > 15) food -= 1;
    updateMeters();
  }, 45000);

  // Initialize
  updateMeters();
  document.querySelectorAll('.voice-lang-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.voiceLang === voiceLang);
  });
  if (selectVoiceEl) selectVoiceEl.value = selectedVoice;
  applyUiLanguage(uiLang, true);
})();
