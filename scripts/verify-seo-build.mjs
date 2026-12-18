import assert from 'node:assert/strict'
import { readFile, access } from 'node:fs/promises'
import { JSDOM } from 'jsdom'

const origin = 'https://games.haoping.tw'
const read = (path) => readFile(new URL(`../dist/${path}`, import.meta.url), 'utf8')
const sitemap = new JSDOM(await read('sitemap.xml'), { contentType: 'application/xml' }).window.document
const urls = [...sitemap.querySelectorAll('url > loc')].map((node) => node.textContent)
const infoRoutes = ['/about', '/contact', '/privacy', '/terms'].flatMap(path => [path, '/en' + path])
assert.equal(urls.length, 20 + infoRoutes.length)
for (const route of infoRoutes) assert.ok(urls.includes(origin + route), route)
assert.ok(urls.includes(`${origin}/games/reaction-time`), 'Reaction Time must have a Chinese index entry')
assert.ok(urls.includes(`${origin}/games/tissue-roll`), 'Tissue Roll must have a Chinese index entry')
assert.ok(urls.includes(`${origin}/games/cola-shake`), 'Cola Shake must have a Chinese index entry')
assert.ok(urls.includes(`${origin}/games/window-wipe`), 'Window Wipe must have a Chinese index entry')
assert.ok(urls.includes(`${origin}/games/shape-sense`), 'Shape Sense must have a Chinese index entry')
assert.ok(urls.includes(`${origin}/en/games/shape-sense`), 'Shape Sense must have an English index entry')
assert.equal(new Set(urls).size, urls.length, 'Sitemap URLs must be unique')
const titles = new Set()
for (const url of urls) {
  assert.equal(new URL(url).origin, origin)
  const pathname = new URL(url).pathname
  const file = pathname === '/' ? 'index.html' : `${pathname.slice(1)}.html`
  const document = new JSDOM(await read(file)).window.document
  assert.equal(document.querySelector('link[rel="canonical"]')?.href, url, file)
  assert.equal(document.querySelector('meta[property="og:url"]')?.content, url, file)
  assert.equal(document.querySelector('meta[name="robots"]')?.content, 'index, follow', file)
  assert.ok(document.querySelector('meta[name="description"]')?.content, file)
  assert.ok(document.querySelector('#root h1')?.textContent, `Missing non-JS content: ${file}`)
  const english = pathname === '/en' || pathname.startsWith('/en/')
  assert.equal(document.documentElement.lang, english ? 'en' : 'zh-Hant', file)
  const info = infoRoutes.includes(pathname)
  if (info || pathname === '/' || pathname === '/en') {
    for (const route of infoRoutes.filter(path => path.startsWith('/en/') === english)) {
      assert.ok(document.querySelector(`#root a[href="${route}"]`), file)
    }
  }
  if (pathname.includes('/games/')) {
    const related = [...document.querySelectorAll('.game-note a')].map(a => a.getAttribute('href'))
    assert.equal(new Set(related).size, 3, file)
    assert.ok(related.every(path => path !== pathname && urls.includes(origin + path) && path.startsWith('/en') === english), file)
  } else if (!info) assert.equal(document.querySelectorAll(english ? '#root a[href^="/en/games/"]' : '#root a[href^="/games/"]').length, english ? 6 : 12, file)
  if (english) {
    assert.ok(!/[\u3400-\u9fff]/.test(document.querySelector('#root').textContent), file)
    const alternates = [...document.querySelectorAll('link[hreflang]')]
    assert.equal(alternates.length, 2, file)
    assert.ok(alternates.some(link => link.hreflang === 'en' && link.href === url), file)
    assert.ok(alternates.some(link => link.hreflang === 'zh-Hant'), file)
  }
  assert.ok(document.title && !titles.has(document.title), `Missing or duplicate title: ${file}`)
  const siteName = english ? 'Got a Minute?' : '有空再來玩'
  const titleParts = document.title.split(english ? ' | ' : '｜')
  const heading = document.querySelector('#root h1').textContent
  assert.equal(titleParts.at(-1), siteName, file)
  assert.equal(document.querySelector('meta[property="og:site_name"]')?.content, siteName, file)
  assert.equal(document.querySelector('meta[property="og:title"]')?.content, document.title, file)
  assert.equal(document.querySelector('meta[name="twitter:title"]')?.content, document.title, file)
  if (pathname === '/' || pathname === '/en') {
    assert.equal(heading, english ? siteName : '免費網頁小遊戲，挑一款就開玩', file)
    assert.deepEqual(titleParts, [english ? 'Free Browser Games' : '免費網頁小遊戲，免下載直接玩', siteName], file)
    if (!english) {
      assert.ok(document.querySelector('meta[name="description"]').content.includes('免費網頁小遊戲'), file)
    }
  } else if (info) {
    assert.deepEqual(titleParts, [heading, siteName])
    assert.ok(document.querySelector('article h2'), file)
    assert.equal(document.querySelector('[aria-current="page"]')?.getAttribute('href'), pathname)
    if (pathname.endsWith('/contact')) assert.ok(document.querySelector('a[href^="mailto:"]'), file)
  } else {
    assert.equal(titleParts.length, 3, file)
    assert.equal(titleParts[0], heading, file)
    assert.ok(titleParts[1].trim(), `Missing gameplay descriptor: ${file}`)
  }
  const websiteData = document.querySelector('script[type="application/ld+json"]')
  if (pathname === '/') {
    assert.deepEqual(JSON.parse(websiteData?.textContent ?? 'null'), {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      url,
      name: '有空再來玩',
      alternateName: 'Got a Minute?',
    })
  } else {
    if (!info && pathname !== '/en') {
      const game = JSON.parse(websiteData.textContent)
      assert.equal(game['@type'], 'VideoGame')
      assert.equal(game.url, url)
      assert.equal(game.name, heading)
      assert.equal(game.image, document.querySelector('meta[property="og:image"]').content)
      await access(new URL('../dist' + new URL(game.image).pathname, import.meta.url))
    } else assert.equal(websiteData, null, file)
  }
  titles.add(document.title)
  const script = document.querySelector('script[type="module"][src]')
  assert.ok(script, `React entry point missing: ${file}`)
  await access(new URL(`../dist${script.getAttribute('src')}`, import.meta.url))
}
const robots = await read('robots.txt')
for (const agent of ['*', 'OAI-SearchBot', 'ChatGPT-User']) {
  assert.ok(robots.includes(`User-agent: ${agent}\nAllow: /`), agent)
}
assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`))
assert.ok(!/Disallow:\s*\//i.test(robots))
const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'))
assert.deepEqual(config.rewrites, [{ source: '/en', destination: '/en.html' }, { source: '/en/games/:game', destination: '/en/games/:game.html' }, { source: '/games/:game', destination: '/games/:game.html' }, ...infoRoutes.sort((a, b) => Number(a.startsWith('/en/')) - Number(b.startsWith('/en/'))).map(source => ({ source, destination: source + '.html' }))])
console.log(`SEO build verified: ${urls.length} unique titles and canonicals, site names, non-JS content, crawlable links, assets, sitemap and robots rules.`)
