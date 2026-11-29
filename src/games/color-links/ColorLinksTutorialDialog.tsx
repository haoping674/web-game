import { translate, isEnglish } from '../../app/translate'
import { useState } from 'react'
import { OverlayDialog } from '../../components/OverlayDialog'
import { findMatchesAtCell } from './board'
import { COLOR_LINKS_CONFIG } from './config'
import type { ColorLinksBoard, MatchGroup } from './types'
import './color-links-practice.css'

const steps = [
  {
    title: '先找空格',
    description: '只能點擊空格。它會向上、右、下、左四個方向，尋找每個方向最近的一顆色塊。',
    illustration: 'origin',
  },
  {
    title: '連結兩個同色訊號',
    description: '試著點按中間的空格。它會將左右兩個有相同符號的色塊連起來。',
    illustration: 'match',
  },
  {
    title: '30 秒內清空棋盤',
    description: `每局固定 ${COLOR_LINKS_CONFIG.initialTileCount} 塊。無路可走時會自動重排，最後無法配對的零星色塊會自動收尾。30 秒內清空會記錄完成秒數；未完成則記錄消除數。`,
    illustration: 'clear',
  },
] as const

type IllustrationKind = Exclude<(typeof steps)[number]['illustration'], 'match'>

type ColorLinksTutorialDialogProps = {
  onComplete: () => void
  onSkip: () => void
}

const PRACTICE_BOARD: ColorLinksBoard = [
  ['teal', null, 'teal'],
  [null, 'coral', null],
]

function ColorLinksPractice() {
  const [matches, setMatches] = useState<MatchGroup[]>([])
  const linked = matches.length > 0

  return (
    <div className={`color-practice${linked ? ' is-linked' : ''}`}>
      <div className="color-practice-board">
        {[0, 2].map(column => {
          const cleared = matches.some(match => match.tiles.some(tile => tile.row === 0 && tile.column === column))
          return <span key={column} className={`color-practice-tile color-practice-teal${cleared ? ' is-cleared' : ''}`} style={{ gridColumn: column + 1 }} aria-hidden="true">{cleared ? '' : '≋'}</span>
        })}
        <button type="button" className="color-practice-origin" aria-label={translate('點空格練習連線')}
          aria-disabled={linked}
          onClick={() => { if (!linked) setMatches(findMatchesAtCell(PRACTICE_BOARD, { row: 0, column: 1 })) }}>
          <span aria-hidden="true">{linked ? '✓' : '+'}</span>
        </button>
        <span className="color-practice-tile color-practice-coral" aria-hidden="true">●</span>
      </div>
      <p role="status" className="color-practice-status">{linked ? translate('連線成功！左右兩個色塊消除了。') : ''}</p>
    </div>
  )
}

function ColorLinksTutorialIllustration({ kind }: { kind: IllustrationKind }) {
  if (kind === 'origin') {
    return (
      <svg viewBox="0 0 300 156" role="img" aria-label={translate("空格向四個方向尋找最近色塊的示意圖")}>
        <g className="color-tutorial-grid">
          <path d="M63 30 H237 M63 78 H237 M63 126 H237 M63 30 V126 M121 30 V126 M179 30 V126 M237 30 V126" />
        </g>
        <rect className="color-tutorial-empty" x="128" y="55" width="44" height="44" rx="10" />
        <path className="color-tutorial-reticle" d="M150 42 V49 M150 105 V114 M115 77 H123 M177 77 H185" />
        <rect className="color-tutorial-tile is-coral" x="72" y="58" width="38" height="38" rx="9" /><text x="91" y="84">●</text>
        <rect className="color-tutorial-tile is-teal" x="190" y="58" width="38" height="38" rx="9" /><text x="209" y="84">≋</text>
        <rect className="color-tutorial-tile is-amber" x="131" y="108" width="38" height="38" rx="9" /><text x="150" y="134">◆</text>
        <text className="color-tutorial-caption" x="150" y="20">{translate("從空格向四方向讀取訊號")}</text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 300 156" role="img" aria-label={translate("連結成功後色塊消除並留下新空格的示意圖")}>
      <g className="color-tutorial-grid is-soft">
        <path d="M78 38 H222 M78 78 H222 M78 118 H222 M78 38 V118 M126 38 V118 M174 38 V118 M222 38 V118" />
      </g>
      <rect className="color-tutorial-empty" x="129" y="57" width="42" height="42" rx="10" />
      <circle className="color-tutorial-burst" cx="150" cy="78" r="31" />
      <path className="color-tutorial-spark" d="M150 37 V48 M150 108 V119 M109 78 H120 M180 78 H191 M121 49 L129 57 M171 99 L179 107 M179 49 L171 57 M129 99 L121 107" />
      <text className="color-tutorial-score" x="150" y="86">＋3</text>
      <text className="color-tutorial-caption" x="150" y="142">{translate("持續連結，直到所有色塊都消失")}</text>
    </svg>
  )
}

export function ColorLinksTutorialDialog({ onComplete, onSkip }: ColorLinksTutorialDialogProps) {
  const [step, setStep] = useState(0)
  const current = steps[step]!
  const isLastStep = step === steps.length - 1

  return (
    <OverlayDialog label={translate("Color Links 新手教學")} onClose={onSkip}>
      <p className="eyebrow color-tutorial-kicker">{translate("新手引導 ")}{step + 1} / {steps.length}</p>
      <div className="color-links-tutorial-illustration">
        {current.illustration === 'match' ? <ColorLinksPractice /> : <ColorLinksTutorialIllustration kind={current.illustration} />}
      </div>
      <h2>{translate(current.title)}</h2>
      <p>{translate(current.description)}</p>
      <div className="color-tutorial-progress" aria-label={isEnglish() ? `Step ${step + 1} of ${steps.length}` : `第 ${step + 1} 步，共 ${steps.length} 步`}>
        {steps.map((item, index) => <span key={item.title} className={index === step ? 'is-current' : index < step ? 'is-complete' : ''} />)}
      </div>
      <div className="dialog-actions color-tutorial-actions">
        <button type="button" className="primary-button color-primary" onClick={() => isLastStep ? onComplete() : setStep((value) => value + 1)}>
          {isLastStep ? translate('開始串聯') : translate('下一步')}
        </button>
        <button type="button" className="text-button" onClick={onSkip}>{translate("略過說明並開始")}</button>
      </div>
    </OverlayDialog>
  )
}
