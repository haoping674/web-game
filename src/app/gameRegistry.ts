export type GameId = 'fruitSum' | 'colorLinks' | 'sproutIsland' | 'ashbound' | 'slideTen' | 'secondSense' | 'lengthSense' | 'shapeSense' | 'tissueRoll' | 'colaShake' | 'reactionTime' | 'windowWipe'

export type GameDefinition = {
  id: GameId
  name: string
  eyebrow: string
  description: string
  route: `/games/${string}`
  status: 'available' | 'coming-soon'
  accent: string
}

export const GAME_REGISTRY = [
  {
    id: 'windowWipe',
    name: '把玻璃刮乾淨',
    eyebrow: 'AFTER THE RAIN',
    description: '拖著刮刀推開清潔液，慢慢看清雨後的小院。想再刮一次，隨時重置玻璃。',
    route: '/games/window-wipe',
    status: 'available',
    accent: '#456752',
  },
  {
    id: 'reactionTime',
    name: '反應力挑戰',
    eyebrow: 'REACTION TIME',
    description: '等到「按！」亮起就立刻點擊、觸碰或按空白鍵。每局測一次，看你的反應有多快。',
    route: '/games/reaction-time',
    status: 'available',
    accent: '#3e694c',
  },
  {
    id: 'colaShake',
    name: '可樂噴多遠',
    eyebrow: 'COLA SHAKE',
    description: '把泡沫搖到瓶頸，再慢慢扭開。看可樂噴出幾公分，挑戰線上前十名。',
    route: '/games/cola-shake',
    status: 'available',
    accent: '#a53b26',
  },
  {
    id: 'tissueRoll',
    name: '無限抽衛生紙',
    eyebrow: 'TISSUE PULL',
    description: '捏住面紙就能抽，也能抓起軟包往旁邊甩。想清理桌面時，點畫面右上角的重新開始圖示。',
    route: '/games/tissue-roll',
    status: 'available',
    accent: '#776047',
  },
  {
    id: 'shapeSense',
    name: '畫圖形挑戰',
    eyebrow: 'SHAPE SENSE',
    description: '用滑鼠或手指一筆畫出圓形、正三角形、正方形或正五邊形，放開後看得分與參考圖形。',
    route: '/games/shape-sense',
    status: 'available',
    accent: '#52664f',
  },
  {
    id: 'lengthSense',
    name: '長感挑戰',
    eyebrow: 'LENGTH SENSE · TRUST YOUR EYES',
    description: '看目標公分，拖曳調整線段。憑眼力確認，你的長度感差幾分毫？',
    route: '/games/length-sense',
    status: 'available',
    accent: '#337a78',
  },
  {
    id: 'secondSense',
    name: '秒感挑戰',
    eyebrow: 'SECOND SENSE · FEEL THE MOMENT',
    description: '按下開始，憑感覺按停。挑戰 1、3、5 秒，捕捉剛剛好的那一瞬。',
    route: '/games/second-sense',
    status: 'available',
    accent: '#a54e2e',
  },
  {
    id: 'slideTen',
    name: '滑滑湊十',
    eyebrow: 'SLIDE TEN · MAKE ROOM',
    description: '滑動水果，撞出剛好 10。趁新水果長出前，替果園清出空間。',
    route: '/games/slide-ten',
    status: 'available',
    accent: '#82604a',
  },
  {
    id: 'ashbound',
    name: '灰燼墓誌',
    eyebrow: 'ASHBOUND · DESCEND AGAIN',
    description: '選路、拾取遺物、安排每一回合。帶著餘火，深入無盡暗黑地城。',
    route: '/games/ashbound',
    status: 'available',
    accent: '#52664f',
  },
  {
    id: 'sproutIsland',
    name: '芽芽小島',
    eyebrow: 'GROW A LITTLE · DREAM FOREVER',
    description: '點點陽光，合成精靈。把小小的島，養成無限可能。',
    route: '/games/sprout-island',
    status: 'available',
    accent: '#467b48',
  },
  {
    id: 'fruitSum',
    name: 'Orchard Ten',
    eyebrow: 'NUMBER HARVEST',
    description: '框選數字水果，讓總和剛好等於 10。',
    route: '/games/fruit-sum',
    status: 'available',
    accent: '#b44c3c',
  },
  {
    id: 'colorLinks',
    name: 'Color Links',
    eyebrow: 'COLOR SIGNAL',
    description: '30 秒內點擊空格，連結上下左右的相同色塊。',
    route: '/games/color-links',
    status: 'available',
    accent: '#327b77',
  },
] as const satisfies readonly GameDefinition[]

export function getGameDefinition(id: GameId): GameDefinition {
  const definition = GAME_REGISTRY.find((game) => game.id === id)
  if (!definition) throw new Error(`Unknown game: ${id}`)
  return definition
}
