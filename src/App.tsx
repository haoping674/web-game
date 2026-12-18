import { InfoPage } from './app/InfoPage'
import { infoPages } from './app/infoPages'
import { translate } from './app/translate'
import { localeFromPath, withoutLocale, localizedPath, ENGLISH_GAME_IDS } from './app/locale'
import { EnglishHomePage } from './app/EnglishHomePage'
import { GameGuide } from './shared/components/GameGuide'
import { GameActivityContext } from './hooks/useGameActivity'
import { PwaUpdateNotice } from './components/PwaUpdateNotice'
import { Component, lazy, Suspense, useCallback, useEffect, useState, type ErrorInfo, type ReactNode } from 'react'
import { HomePage } from './app/HomePage'
import { GAME_REGISTRY } from './app/gameRegistry'
import { updatePageMetadata } from './app/seoDocument'
import { HOME_ROUTE, navigate, useAppPathname } from './app/router'
import { AppHeader } from './shared/components/AppHeader'
import { useRouteFocus } from './app/useRouteFocus'
import { PlatformSettingsDialog } from './shared/components/PlatformSettingsDialog'
import { readAppStorage, saveAppStorage, type AppStorage, type GlobalSettings } from './shared/storage/appStorage'
import './index.css'
import './app/game-theme.css'

const FruitSumGame = lazy(() => import('./games/fruit-sum/FruitSumGame'))
const ColorLinksGame = lazy(() => import('./games/color-links/ColorLinksGame'))
const SproutIslandGame = lazy(() => import('./games/sprout-island/SproutIslandGame'))
const AshboundGame = lazy(() => import('./games/ashbound/AshboundGame'))
const SlideTenGame = lazy(() => import('./games/slide-ten/SlideTenGame'))
const SecondSenseGame = lazy(() => import('./games/second-sense/SecondSenseGame'))
const ReactionTimeGame = lazy(() => import('./games/reaction-time/ReactionTimeGame'))
const LengthSenseGame = lazy(() => import('./games/length-sense/LengthSenseGame'))
const ShapeSenseGame = lazy(() => import('./games/shape-sense/ShapeSenseGame'))
const TissueRollGame = lazy(() => import('./games/tissue-roll/TissueRollGame'))
const ColaShakeGame = lazy(() => import('./games/cola-shake/ColaShakeGame'))
const WindowWipeGame = lazy(() => import('./games/window-wipe/WindowWipeGame'))

type RouteErrorBoundaryProps = { children: ReactNode; onHome: () => void }
type RouteErrorBoundaryState = { failed: boolean }

class RouteErrorBoundary extends Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Game module failed to load', error, info)
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <section className="route-fallback" role="alert">
        <p className="eyebrow">LOAD INTERRUPTED</p>
        <h1>{translate("遊戲暫時無法載入")}</h1>
        <p>{translate("請確認網路狀態後再試一次，或先返回遊戲廳。")}</p>
        <button type="button" className="primary-button" onClick={() => window.location.reload()}>{translate("重新載入")}</button>
        <button type="button" className="text-button" onClick={this.props.onHome}>{translate("返回遊戲廳")}</button>
      </section>
    )
  }
}

function RouteLoading() {
  return (
    <section className="route-loading" role="status" aria-live="polite">
      <span aria-hidden="true">✦</span>
      <p>{translate("正在準備遊戲…")}</p>
    </section>
  )
}

function App() {
  const [fullPathname, navigateTo] = useAppPathname()
  useRouteFocus(fullPathname)
  const locale = localeFromPath(fullPathname)
  const pathname = withoutLocale(fullPathname)
  const go = useCallback((route: string) => navigateTo(localizedPath(route, locale)), [navigateTo, locale])
  const [storage, setStorage] = useState<AppStorage>(readAppStorage)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [gameActivity, setGameActivity] = useState({ pathname: '', active: false })
  const reportGameActivity = useCallback((active: boolean) => {
    setGameActivity({ pathname, active })
  }, [pathname])
  const fruitRoute = '/games/fruit-sum'
  const colorRoute = '/games/color-links'
  const isInfo = Object.hasOwn(infoPages[locale], pathname)
  const knownRoute = isInfo || pathname === HOME_ROUTE || GAME_REGISTRY.some((game) => game.route === pathname && (locale !== 'en' || ENGLISH_GAME_IDS.some(id => id === game.id)))

  useEffect(() => {
    if (knownRoute) updatePageMetadata(fullPathname)
  }, [fullPathname, knownRoute])

  useEffect(() => {
    if (!knownRoute) navigate(HOME_ROUTE, { replace: true })
  }, [knownRoute])

  useEffect(() => {
    document.documentElement.dataset.effectIntensity = storage.globalSettings.effectIntensity
    return () => {
      delete document.documentElement.dataset.effectIntensity
    }
  }, [storage.globalSettings.effectIntensity])

  const refreshStorage = useCallback(() => setStorage(readAppStorage()), [])
  const updateSettings = useCallback((globalSettings: GlobalSettings) => {
    setStorage((current) => saveAppStorage({ ...current, globalSettings }))
  }, [])
  const returnHome = useCallback(() => go(HOME_ROUTE), [go])
  const openSettings = useCallback(() => {
    if (pathname !== HOME_ROUTE) window.dispatchEvent(new Event('orchard-arcade:settings-open'))
    setSettingsOpen(true)
  }, [pathname])

  if (!knownRoute) return null

  return (
    <GameActivityContext.Provider value={reportGameActivity}>
      {isInfo ? <InfoPage locale={locale} route={pathname} base={import.meta.env.BASE_URL} /> : pathname === HOME_ROUTE ? (
        locale === 'en' ? <EnglishHomePage data={storage} onSettings={openSettings} /> : <HomePage data={storage} onNavigate={go} onSettings={openSettings} />
      ) : (
        <main id="game-content" className="platform-shell game-route-shell">
          <a className="home-skip-link" href="#game-content" onClick={(event) => {
            const heading = event.currentTarget.closest('main')?.querySelector('h1')
            if (!heading) return
            event.preventDefault()
            heading.tabIndex = -1
            heading.focus()
          }}>{locale === 'en' ? 'Skip to game' : '跳到遊戲'}</a>
          <AppHeader compact onHome={returnHome} onSettings={openSettings} />
          <RouteErrorBoundary key={fullPathname} onHome={returnHome}>
            <Suspense fallback={<RouteLoading />}>
              {pathname === '/games/reaction-time' ? (
                <ReactionTimeGame onProgressChange={refreshStorage} platformSettingsOpen={settingsOpen} />
              ) : pathname === '/games/cola-shake' ? (
                <ColaShakeGame globalSettings={storage.globalSettings} platformSettingsOpen={settingsOpen} />
              ) : pathname === '/games/tissue-roll' ? (
                <TissueRollGame globalSettings={storage.globalSettings} progress={storage.games.tissueRoll} onProgressChange={refreshStorage} platformSettingsOpen={settingsOpen} />
              ) : pathname === '/games/window-wipe' ? (
                <WindowWipeGame globalSettings={storage.globalSettings} platformSettingsOpen={settingsOpen} />
              ) : pathname === '/games/shape-sense' ? (
                <ShapeSenseGame progress={storage.games.shapeSense} onProgressChange={refreshStorage} platformSettingsOpen={settingsOpen} />
              ) : pathname === '/games/length-sense' ? (
                <LengthSenseGame globalSettings={storage.globalSettings} onProgressChange={refreshStorage} platformSettingsOpen={settingsOpen} />
              ) : pathname === '/games/second-sense' ? (
                <SecondSenseGame globalSettings={storage.globalSettings} onProgressChange={refreshStorage} platformSettingsOpen={settingsOpen} />
              ) : pathname === '/games/slide-ten' ? (
                <SlideTenGame globalSettings={storage.globalSettings} onProgressChange={refreshStorage} platformSettingsOpen={settingsOpen} />
              ) : pathname === fruitRoute ? (
                <FruitSumGame
                  globalSettings={storage.globalSettings}
                  onProgressChange={refreshStorage}
                  platformSettingsOpen={settingsOpen}
                />
              ) : pathname === colorRoute ? (
                <ColorLinksGame
                  globalSettings={storage.globalSettings}
                  onProgressChange={refreshStorage}
                  platformSettingsOpen={settingsOpen}
                />
              ) : pathname === '/games/sprout-island' ? (
                <SproutIslandGame globalSettings={storage.globalSettings} onProgressChange={refreshStorage} />
              ) : pathname === '/games/ashbound' ? (
                <AshboundGame globalSettings={storage.globalSettings} onProgressChange={refreshStorage} />
              ) : null}
            </Suspense>
          </RouteErrorBoundary>
          <GameGuide key={`guide-${fullPathname}`} pathname={pathname} />
        </main>
      )}
      {settingsOpen ? (
        <PlatformSettingsDialog
          settings={storage.globalSettings}
          onChange={updateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
      <PwaUpdateNotice isGameActive={gameActivity.pathname === pathname && gameActivity.active && !settingsOpen} />
    </GameActivityContext.Provider>
  )
}

export default App
