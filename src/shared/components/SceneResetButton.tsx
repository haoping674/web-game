type SceneResetButtonProps = {
  onClick: () => void
  disabled?: boolean
}

export function SceneResetButton({ onClick, disabled }: SceneResetButtonProps) {
  return (
    <button type="button" className="immersive-reset" aria-label="重新開始" title="重新開始" disabled={disabled} onClick={onClick}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" width="20" height="20">
        <path d="M20 4v5h-5M19.6 8.7a8 8 0 1 0 .2 6.2" stroke="currentColor" strokeWidth="1.8"
          strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )
}
