import { getGameDefinition, type GameId } from './gameRegistry.ts'
import { ENGLISH_GAME_IDS, ENGLISH_GAMES, localizedPath, type Locale } from './locale.ts'

type Note<Id> = [question: string, answer: string, first: Id, second: Id]
type EnglishId = typeof ENGLISH_GAME_IDS[number]

const chinese: Record<GameId, Note<GameId>> = {
  fruitSum: ['湊十時，先框兩顆還是四顆？', '假設同一排是 1、2、3、4，整排框起來總和是 10，能拿 4 分。旁邊的 6 和 4 也能湊十，但只拿 2 分。先看整個矩形，別漏算框內其他水果。', 'slideTen', 'colorLinks'],
  slideTen: ['為什麼看見 7 和 3，滑過去卻沒有消除？', '如果中間是空格，7 能一路滑到 3。換成 7、1、3 就不同了，沿途依序加起來是 11。先從另一個方向消掉中間的 1，再回來湊十。', 'fruitSum', 'colorLinks'],
  colorLinks: ['點哪一格能一次消掉三個方塊？', '從空格往上、下、左、右看。假設最近的上、左、右三格都是藍色，下方是紅色，點中間就能清掉三個藍塊。斜角的藍塊不算。', 'fruitSum', 'slideTen'],
  secondSense: ['秒數挑戰早按和晚按，扣分一樣嗎？', '挑戰 3 秒時，按在 2.850 秒和 3.150 秒都差了 150 毫秒，兩次都是 850 分。想練習盲按碼表，可以連玩三局同一個目標，看自己是否總在同一側按停。', 'reactionTime', 'lengthSense'],
  reactionTime: ['反應速度測試和按秒數有什麼不同？', '這裡從「按！」出現才開始計時，200 毫秒就是 0.2 秒。提早按會搶跑。如果想測自己能不能剛好按出 3 秒，試試下方的秒感挑戰。', 'secondSense', 'shapeSense'],
  lengthSense: ['同樣差 1 公分，為什麼分數不同？', '目標 5 公分、拉到 6 公分，誤差是 20%。目標 10 公分、拉到 11 公分，誤差只有 10%。想比較兩次的目測能力，先選相同的目標長度。', 'shapeSense', 'secondSense'],
  shapeSense: ['徒手畫圓時，圓心一定要在畫布中央嗎？', '不用。評分會依筆跡找出對應的參考圓。畫完先看虛線，若輪廓很貼合卻沒拿到高分，再檢查起點和終點有沒有接好，或是否多繞了一段。', 'lengthSense', 'reactionTime'],
  colaShake: ['手機沒有開啟動作感測，也能玩搖可樂遊戲嗎？', '可以。用手指按住瓶身來回拖動，電腦上則用滑鼠拖曳。先搖幾下，停下來再點瓶蓋。下一瓶試著搖久一點，比較兩次最遠落點差了幾公分。', 'tissueRoll', 'windowWipe'],
  tissueRoll: ['怎麼只撕下一角，不把整張衛生紙抽出來？', '先慢慢抽出一小段，放手讓面紙停在盒口。再捏住露出的上角，快速斜拉。想連續抽紙時，改從中間往上拉，整張離開盒口才會累計張數。', 'windowWipe', 'colaShake'],
  windowWipe: ['擦完玻璃還有一條水痕，怎麼辦？', '刮刀兩側會留下水珠。先從上往下刮一條，下一趟讓刀口稍微蓋住上一條的邊緣，把水痕一起帶走。也可以等水珠滑下來，再橫向收尾。', 'tissueRoll', 'colaShake'],
  sproutIsland: ['小島放滿精靈，還能繼續合成嗎？', '先找兩隻同級精靈，合成後就能空出一格。若每一隻等級都不同，再考慮送行。離開前可以先整理空間，回來時用累積的陽光種下新精靈。', 'ashbound', 'slideTen'],
  ashbound: ['地城冒險中，換上攻擊力更高的裝備一定划算嗎？', '先看敵人的下一步。如果這回合還打不倒對手，換裝又會失去護甲，先比較自己能不能撐過下一擊。再看回復技能還要幾回合才能用。', 'sproutIsland', 'colorLinks'],
}

const english: Record<EnglishId, Note<EnglishId>> = {
  secondSense: ['Does stopping early cost more than stopping late?', 'On a 3-second target, both 2.850 and 3.150 seconds miss by 150 milliseconds. Each scores 850 points. Try three rounds at the same target and check which way you tend to miss.', 'lengthSense', 'shapeSense'],
  shapeSense: ['Do I have to draw a circle in the center?', 'No. The reference circle follows your stroke. If the outline looks close but the score is low, check for a gap between the end points or an extra turn past the start.', 'lengthSense', 'secondSense'],
  lengthSense: ['Why does a one-centimeter miss change my score differently?', 'A 6 cm line for a 5 cm target is 20% too long. An 11 cm line for a 10 cm target is only 10% too long. Repeat the same target to compare guesses.', 'secondSense', 'shapeSense'],
  fruitSum: ['Which rectangle scores more?', 'A row of 1, 2, 3 and 4 earns four points. A pair of 6 and 4 earns two. Both add up to ten, so check for a larger group before clearing the obvious pair.', 'slideTen', 'colorLinks'],
  slideTen: ['Why did my 7 stop short of a 3?', 'A 7 can slide across an empty space to reach a 3. Put a 1 between them and the total becomes 11. Clear the 1 from another direction first.', 'fruitSum', 'colorLinks'],
  colorLinks: ['Can I clear three tiles at once?', 'Look outward from an empty cell. If the nearest tiles above, left and right are blue and the tile below is red, one click clears all three blue tiles. Diagonal tiles do not count.', 'fruitSum', 'slideTen'],
}

export function GameNote({ id, locale, base }: { id: GameId; locale: Locale; base: string }) {
  const en = locale === 'en'
  const [question, answer, ...related] = en ? english[id as EnglishId] : chinese[id]
  return <div className="game-note">
    <h3>{question}</h3>
    <p>{answer}</p>
    <nav aria-label={en ? 'Related games' : '相關遊戲'}>
      {related.map(key => {
        const game = getGameDefinition(key)
        return <a key={key} href={base + localizedPath(game.route, locale).slice(1)}>
          {en ? ENGLISH_GAMES[key as EnglishId].name : game.name}<span aria-hidden="true"> →</span>
        </a>
      })}
      <a href={base + localizedPath('/', locale).slice(1)}>{en ? 'All games' : '全部網頁小遊戲'}</a>
    </nav>
  </div>
}
