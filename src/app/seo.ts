import { infoPages } from './infoPages.ts'
import { localeFromPath, withoutLocale, ENGLISH_GAMES, ENGLISH_GAME_IDS, localizedPath, SITE_NAMES } from './locale.ts'
import { GAME_REGISTRY, type GameId } from './gameRegistry.ts'

export const SITE_ORIGIN = 'https://games.haoping.tw'
export const CHINESE_HOME_HEADING = ['免費網頁小遊戲，', '挑一款就開玩'] as const
export const CHINESE_HOME_INTRO = ['測反應速度、挑戰徒手畫圓、框選水果湊十，或玩搖可樂和抽衛生紙放鬆一下。', '手機和電腦免登入就能玩。'] as const
export const SITE_DESCRIPTION = `${SITE_NAMES['zh-Hant']}收錄 ${GAME_REGISTRY.length} 款免下載的免費網頁小遊戲。${CHINESE_HOME_INTRO.join('')}`

const HOME_TITLES = { 'zh-Hant': '免費網頁小遊戲，免下載直接玩', en: 'Free Browser Games' }

const CHINESE_GAME_SUBTITLES: Record<GameId, string> = {
  windowWipe: '擦窗戶解壓遊戲',
  reactionTime: '線上反應速度測試，毫秒計分',
  colaShake: '3D 搖可樂遊戲，手機搖晃或滑鼠拖曳',
  tissueRoll: '3D 抽衛生紙遊戲，撕紙揉紙解壓',
  lengthSense: '目測公分的長度估測遊戲',
  shapeSense: '徒手畫圓測試與多邊形評分',
  secondSense: '盲按碼表的秒數挑戰',
  slideTen: '滑動水果的湊十益智遊戲',
  ashbound: '回合制地城冒險 RPG',
  sproutIsland: '精靈合成與放置養成遊戲',
  fruitSum: '框選水果湊十遊戲',
  colorLinks: '30 秒同色方塊消除遊戲',
}

const GAME_SEARCH_DETAILS: Record<GameId, string> = {
  windowWipe: '沒有倒數和分數，戴上耳機聽刮刀滑過玻璃的聲音。',
  reactionTime: '線上測試反應時間，以毫秒顯示結果並記錄個人最佳成績。',
  colaShake: '手機可以直接搖晃，也能用滑鼠拖動瓶身，比比看最遠噴出幾公分。',
  tissueRoll: '切換軟包或硬盒，看看自己一共抽了多少張衛生紙。',
  shapeSense: '滿分 100 分，用重疊的虛線看出哪一段畫歪了。',
  lengthSense: '每次確認都能比對兩條線，查看誤差與精準分。',
  secondSense: '不用看碼表，測試自己早按或晚按了幾毫秒，挑戰滿分 1000 分。',
  slideTen: '預判每 4 秒補入的水果，連續消除，挑戰高分。',
  ashbound: '觀察敵人意圖，搭配技能和裝備，挑戰最深樓層。',
  sproutIsland: '離線也能累積最多 8 小時的陽光，養出 8 級精靈就能遠航。',
  fruitSum: '用手指或滑鼠拖出矩形，一次框到的水果越多，得分越高。',
  colorLinks: '找出能同時消除多個方塊的位置，挑戰最快清空紀錄。',
}

const ENGLISH_GAME_SUBTITLES: Record<keyof typeof ENGLISH_GAMES, string> = {
  lengthSense: 'Guess the Length in Centimeters',
  secondSense: 'Stop the Timer Challenge',
  shapeSense: 'Draw a Perfect Circle and Other Shapes',
  fruitSum: 'Make 10 Number Puzzle',
  colorLinks: 'Timed Color Matching Puzzle',
  slideTen: 'Sliding Number Puzzle',
}

export function pageMetadata(pathname: string, base = '/') {
  const locale = localeFromPath(pathname)
  const info = infoPages[locale][withoutLocale(pathname)]
  const isEnglish = locale === 'en'
  const game = GAME_REGISTRY.find((entry) => entry.route === withoutLocale(pathname))
  const englishGameId = ENGLISH_GAME_IDS.find(id => id === game?.id)
  const english = isEnglish && englishGameId ? ENGLISH_GAMES[englishGameId] : null
  const siteName = SITE_NAMES[locale]
  let titleParts = [info?.title ?? HOME_TITLES[locale]]
  if (isEnglish && english && englishGameId) {
    titleParts = [english.name, ENGLISH_GAME_SUBTITLES[englishGameId]]
  } else if (!isEnglish && game) {
    titleParts = [game.name, CHINESE_GAME_SUBTITLES[game.id]]
  }
  const route = localizedPath(info ? pathname : game?.route ?? '/', locale)
  const path = `${base.replace(/\/$/, '')}${route}`
  const url = SITE_ORIGIN + path
  const description = info?.intro ?? (isEnglish
    ? english?.description ?? 'Play free browser games on your phone or desktop. Test your timing and visual estimation, draw shapes freehand, or try number and color puzzles. No download needed.'
    : game ? game.description + ' ' + GAME_SEARCH_DETAILS[game.id] : SITE_DESCRIPTION)
  const preview = isEnglish && game?.id === 'secondSense' ? 'en-second-sense' : game?.route.slice('/games/'.length)
  const image = SITE_ORIGIN + base + (preview ? 'game-previews/' + preview + '.webp' : 'icons/orchard-ten-512.png')
  const structuredData = game ? {
    '@context': 'https://schema.org', '@type': 'VideoGame',
    name: english?.name ?? game.name, url, description, image, inLanguage: locale,
    gamePlatform: 'Web browser', isAccessibleForFree: true,
  } : pathname === '/' ? {
    '@context': 'https://schema.org', '@type': 'WebSite', url,
    name: SITE_NAMES['zh-Hant'], alternateName: SITE_NAMES.en,
  } : null
  return {
    locale,
    siteName,
    title: [...titleParts, siteName].join(isEnglish ? ' | ' : '｜'),
    description, url, image, structuredData,
    game,
  }
}


export function languageAlternates(pathname: string, base = '/') {
  const route = withoutLocale(pathname)
  if (route !== '/' && !infoPages.en[route] && !GAME_REGISTRY.some(game => game.route === route && ENGLISH_GAME_IDS.some(id => id === game.id))) return []
  return (['zh-Hant', 'en'] as const).map(locale => ({ locale, url: SITE_ORIGIN + base.replace(/\/$/, '') + localizedPath(route, locale) }))
}
