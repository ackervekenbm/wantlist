// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

// Regenerates the README screenshots in docs/screenshots/ from made-up ideas
// (scripts/seed-demo.ts), in a temporary data folder of its own.
//
//   npm run build
//   npm i --no-save playwright && npx playwright install chromium
//   node scripts/screenshots.mjs
//
// Playwright is not a dependency on purpose: only this script and the banner need it.
import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const { chromium } = await import('playwright').catch(() => {
  console.error('Needs Playwright: npm i --no-save playwright && npx playwright install chromium')
  process.exit(1)
})

const PORT = 3994
const APP = `http://localhost:${PORT}`
const OUT = resolve('docs/screenshots')
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESKTOP = { viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 }
const SHOTS = [
  ['home-phone', '/', PHONE, 'light'],
  ['idea-phone', '/#/idea/4', PHONE, 'light'],
  ['idea-phone-dark', '/#/idea/3', PHONE, 'dark'],
  ['idea-desktop', '/#/idea/4', DESKTOP, 'light'],
  ['style-blueprint', '/#/idea/4', PHONE, 'light', 'blueprint'],
  ['style-blueprint-dark', '/#/idea/3', PHONE, 'dark', 'blueprint'],
  ['style-gift-wrap', '/#/idea/4', PHONE, 'light', 'gift-wrap'],
  ['style-gift-wrap-dark', '/#/idea/3', PHONE, 'dark', 'gift-wrap'],
]

// Our own drawings: a shop's photo is not ours to publish.
const TINTS = ['#2c5b4b', '#9c6a14', '#a2402b']
const DRAWINGS = {
  lamp: '<path d="M150 322h110M205 322V176L282 116" fill="none" stroke="C" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><path d="M262 82l66 62-84 20z" fill="C"/><path d="M252 172l76-20 26 96H214z" fill="#f2d48a" opacity=".55"/>',
  kettle: '<path d="M140 180h130l22 140H118z" fill="C"/><path d="M168 180q38-62 76 0" fill="none" stroke="C" stroke-width="12"/><path d="M276 214q50-4 58-50l16 6q-6 74-66 82z" fill="C"/><path d="M118 210q-46 4-32 80" fill="none" stroke="C" stroke-width="14"/>',
  slipper: '<path d="M96 252q8-62 72-56 32 34 82 40 62 8 70 50 0 20-20 20H116q-22 0-20-54z" fill="C"/><path d="M100 306h216" stroke="#5b5247" stroke-width="12" stroke-linecap="round"/>',
  mill: '<path d="M172 320l14-110q-22-22 0-46h28q22 24 0 46l14 110z" fill="C"/><circle cx="200" cy="140" r="24" fill="C"/>',
}
const drawing = (url) => {
  const [, name, i] = /\/(\w+)-(\d)\.svg$/.exec(url)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#efe8dc"/>${DRAWINGS[name].replaceAll('C', TINTS[i - 1])}</svg>`
}

const data = await mkdtemp(join(tmpdir(), 'wantlist-demo-'))
execFileSync('npx', ['tsx', 'scripts/seed-demo.ts', data], { stdio: 'inherit' })
// Only these settings. The keys are fake and nothing is queued, so no search is ever sent.
const env = { PATH: process.env.PATH, PORT: String(PORT), DATA_DIR: data, GEMINI_API_KEY: 'demo', SERPER_API_KEY: 'demo' }
const server = spawn('node', ['dist-server/server/index.js'], { env, stdio: 'inherit' })

try {
  for (let i = 0; !(await fetch(APP).catch(() => null))?.ok; i++) {
    if (i === 50 || server.exitCode !== null) throw new Error('The app did not start. Run npm run build first.')
    await new Promise((done) => setTimeout(done, 200))
  }
  await mkdir(OUT, { recursive: true })
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  for (const [name, path, device, colorScheme, style = 'quote-slip'] of SHOTS) {
    const page = await browser.newPage({ ...device, colorScheme, reducedMotion: 'reduce' })
    await page.addInitScript((id) => localStorage.setItem('wantlist.style', id), style)
    page.on('pageerror', (error) => console.error('page error:', error.message))
    await page.route('https://photos.example/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: drawing(route.request().url()) }))
    await page.goto(APP + path, { waitUntil: 'networkidle' })
    await page.screenshot({ path: join(OUT, `${name}.png`) })
    console.log('wrote', `${name}.png`)
    await page.close()
  }
  await browser.close()
} finally {
  server.kill()
  await rm(data, { recursive: true, force: true })
}
