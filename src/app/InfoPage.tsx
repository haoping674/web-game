import { contactEmail, infoPages } from './infoPages.ts'
import { localizedPath, SITE_NAMES, type Locale } from './locale.ts'

type Props = { locale: Locale; base: string; route?: string }

export function InfoLinks({ locale, base, route }: Props) {
  return <nav className="info-links" aria-label={locale === 'en' ? 'Site information' : '網站資訊'}>
    {Object.entries(infoPages[locale]).map(([path, page]) =>
      <a key={path} href={base + localizedPath(path, locale).slice(1)} aria-current={path === route ? 'page' : undefined}>{page.title}</a>
    )}
  </nav>
}

export function InfoPage({ locale, base, route }: Props & { route: string }) {
  const page = infoPages[locale][route]
  const english = locale === 'en'
  return <main className="platform-shell home-shell arcade-home info-shell">
    <header className="platform-header">
      <div className="platform-wordmark"><span aria-hidden="true">✦</span>{SITE_NAMES[locale]}</div>
      <a className="platform-home-button" href={base + localizedPath('/', locale).slice(1)}>
        <span aria-hidden="true">←</span>{english ? 'Back to games' : '返回遊戲廳'}
      </a>
    </header>
    <article>
      <h1>{page.title}</h1>
      {(route === '/privacy' || route === '/terms') && <time dateTime="2026-12-18">{english ? 'Updated December 18, 2026' : '更新日期 2026 年 12 月 18 日'}</time>}
      <p>{page.intro}</p>
      {route === '/contact' && <a className="info-email" href={'mailto:' + contactEmail}>{contactEmail}</a>}
      {page.sections.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
      {route === '/about' && <a href="https://haoping.tw/">{english ? 'Visit my portfolio' : '看看我的其他作品'} ↗</a>}
      {route === '/privacy' && <a href={'mailto:' + contactEmail}>{contactEmail}</a>}
    </article>
    <InfoLinks locale={locale} base={base} route={route} />
  </main>
}
