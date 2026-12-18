import type { Locale } from './locale.ts'

export const contactEmail = 'haoping.chang674@gmail.com'

type Page = {
  title: string
  intro: string
  sections: [string, string][]
}

export const infoPages: Record<Locale, Record<string, Page>> = {
  'zh-Hant': {
    '/about': {
      title: '關於我們',
      intro: '嗨，我是張皓評。我做了「有空再來玩」，讓你等車、等咖啡的幾分鐘，也能打開瀏覽器玩一局。',
      sections: [
        ['你心裡的一秒有多長？', '我喜歡把日常的小問題做成遊戲。「秒感挑戰」把時鐘藏起來，讓你憑感覺按停。「畫圖形挑戰」則在你畫完後疊上虛線，看看徒手畫的圓從哪裡開始歪掉。'],
        ['想放空，也可以', '有時候，只想把玻璃上的水痕刮乾淨，看看窗外的小院。這裡也有不用計分的遊戲，想停就停。'],
        ['在手機和電腦上玩', '遊戲免費，不用註冊。你可以把遊戲廳加到主畫面，下次直接打開。進度保存在這台裝置的瀏覽器，換裝置不會自動同步。'],
      ],
    },
    '/contact': {
      title: '聯絡方式',
      intro: '發現遊戲卡住、有新玩法想分享，或想談合作？歡迎直接寫信給我。',
      sections: [
        ['回報遊戲問題', '請告訴我遊戲名稱、裝置、瀏覽器，以及出問題前做了哪些操作。如果是從主畫面開啟，也請一起註明。附圖前請遮住個人資訊。'],
        ['處理排行榜或個人資料', '若要更正或移除紀錄，請附上遊戲名稱、榜上暱稱、分數與大約遊玩時間，方便我查找。請勿寄送密碼或身分證件。'],
        ['合作與內容授權', '請附上相關頁面、希望使用的內容與用途。若要反映侵權問題，也請提供原作連結和權利說明。'],
      ],
    },
    '/privacy': {
      title: '隱私權政策',
      intro: '我是張皓評，負責營運「有空再來玩」（games.haoping.tw）。你不需要建立帳號，也可以選擇不登錄排行榜。',
      sections: [
        ['保存在裝置上的資料', '瀏覽器會在本機保存設定、進度、最佳成績，以及你用過的排行榜暱稱和最近的登錄紀錄。為了加快載入及支援離線遊玩，瀏覽器也會快取網站檔案。清除本站資料會移除本機紀錄，無法復原，也不會刪除已送出的線上成績。'],
        ['排行榜會公開什麼？', '查詢排名資格時，遊戲會傳送榜單代號和本局分數。只有你選擇登錄時，才會一併傳送暱稱與防止重複登錄的識別碼。成功登錄後，資料庫會保存這些資料和時間。前十名的名次、暱稱與分數會公開，請避免使用真名或聯絡資訊。跌出前十名不代表紀錄已刪除。'],
        ['裝置動作', '玩「可樂噴多遠」時，若你允許使用動作感測器，遊戲會在裝置上計算搖晃幅度。排行榜不接收原始感測資料。你也可以用拖曳方式玩。'],
        ['連線、字型與廣告', '網站由 Vercel 提供主機服務，排行榜使用 Neon 資料庫。載入網站和 Google Fonts 字型時，服務商可能收到 IP 位址、瀏覽器資訊與請求時間，用來傳送檔案及維護服務安全。本站目前未啟用 Google AdSense 或廣告 Cookie。若日後導入廣告，會先更新這份政策。'],
        ['資料處理與保存', '我在台灣管理本站，服務商可能在其他國家或地區處理資料。排行榜紀錄用於排名及避免重複登錄，於維護榜單所需期間保存。來信地址、內容及附件只用於處理與追蹤你的請求，保存至處理及必要的後續聯繫結束。若缺少必要資訊，我可能無法查證或回覆。'],
        ['如何管理你的資料？', '你可以來信申請查詢、閱覽、取得複本、補充、更正、停止蒐集、處理或利用，或刪除個人資料。我可能需要先確認紀錄屬於你。政策更新時會在本頁標示日期。'],
      ],
    },
    '/terms': {
      title: '使用條款',
      intro: '這些條款適用於「有空再來玩」的網頁遊戲、主畫面應用程式與線上排行榜。',
      sections: [
        ['遊玩與存檔', '你可以免費遊玩。進度以本機紀錄為準，清除網站資料、更換瀏覽器或裝置都可能使你無法繼續原本的進度。離線時無法使用線上排行榜，部分遊戲也需要先連線載入。'],
        ['公平參賽', '請用自己實際玩出的成績登榜。請勿偽造成績、用腳本刷榜、冒用他人身分，或在暱稱中放入他人的個資、辱罵或廣告內容。我會視情況移除違規紀錄。'],
        ['分享與使用作品', '歡迎分享遊戲連結和自己的成績卡。程式、圖像、文字及音效的權利歸各自權利人所有。除法令或原授權允許外，重製、改作或將素材用於其他產品前，請先取得授權。'],
        ['更新與服務中斷', '遊戲可能因修正錯誤或調整玩法而更新，維護期間部分功能可能暫停。反應時間與長度等結果會受裝置影響，僅供娛樂。條款修改時會在本頁更新日期。'],
      ],
    },
  },
  en: {
    '/about': {
      title: 'About',
      intro: 'Hi, I’m Hao Ping Chang. I built Got a Minute? for the few minutes you have while waiting for a bus or a coffee.',
      sections: [
        ['How long is a second?', 'I turn everyday questions into little games. In Second Sense, you stop a timer without seeing the clock. In Shape Sense, a dashed outline shows exactly where your hand-drawn circle went off course.'],
        ['Play at your own pace', 'Play for free on your phone or computer without an account. Add the arcade to your home screen for a quick way back. Progress stays in this browser and does not sync across devices.'],
      ],
    },
    '/contact': {
      title: 'Contact',
      intro: 'Found a bug, have a game idea or want to work together? Email me directly.',
      sections: [
        ['Report a bug', 'Include the game, device, browser, steps to reproduce and whether you launched from the home screen. Hide personal details in screenshots.'],
        ['Request a change or deletion', 'For leaderboard requests, include the game, nickname, score and approximate play time. Please leave out passwords and identity documents.'],
        ['Licensing and rights', 'Include a link to the page, the material and your intended use. For a rights concern, include the original work and explain your rights.'],
      ],
    },
    '/privacy': {
      title: 'Privacy policy',
      intro: 'I’m Hao Ping Chang, the operator of games.haoping.tw. You can play without an account or posting to a leaderboard.',
      sections: [
        ['On your device', 'Your browser stores settings, progress, personal bests, leaderboard nickname and recent submission details locally. It caches files for faster loading and offline play. Clearing site data removes local records permanently but leaves online scores intact.'],
        ['Public leaderboards', 'Checking eligibility sends the board ID and score. Only submitting adds a nickname and a unique ID to prevent duplicate entries. Accepted records include a timestamp. The top ten ranks, nicknames and scores are public. Avoid real names or contact details. Records can remain after leaving the top ten.'],
        ['Motion controls', 'With permission, the cola game processes motion on your device. Raw sensor data is not sent to the leaderboard. Dragging also works.'],
        ['Connections, fonts and ads', 'Vercel hosts the site and Neon stores leaderboard records. Hosting and Google Fonts requests may provide your IP address, browser details and request time to providers for delivery and security. The site does not currently use AdSense or advertising cookies. I will update this policy before introducing ads.'],
        ['Processing and retention', 'I manage the site in Taiwan. Providers may process data abroad. Records are kept as needed to maintain rankings and prevent duplicates. I use your email address, message and attachments to handle your request and keep them through necessary follow-up. Without enough information I may be unable to verify or answer your request.'],
        ['Your choices', 'Email me to access, copy, supplement, correct or delete personal data, or request that collection, processing or use stop. I may need to verify that a record is yours. Updates will be dated here.'],
      ],
    },
    '/terms': {
      title: 'Terms of use',
      intro: 'These terms cover Got a Minute? games, the home screen app and online leaderboards.',
      sections: [
        ['Playing and saving', 'Games are free. Changing browsers or devices or clearing site data may leave saves unavailable. Leaderboards need a connection. Some games must first load online.'],
        ['Fair play', 'Post only scores you earned yourself. Avoid fake scores, bots, impersonation, private details, abusive names and advertising. I may remove entries that break these rules.'],
        ['Sharing and reuse', 'Share game links and your own score cards freely. Code, artwork, text and audio belong to their respective owners. Obtain permission before copying, adapting or redistributing materials unless applicable law or the original licence allows it.'],
        ['Updates', 'Games may change for fixes or gameplay adjustments. Maintenance may interrupt features. Timing and length results vary by device and are for entertainment only. Changes to these terms will be dated here.'],
      ],
    },
  },
}
