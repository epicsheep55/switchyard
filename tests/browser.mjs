// Browser acceptance against the same standalone document we ship.
// Uses a fresh, temporary browser context. No account, user profile or server.
import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'

const url = new URL('../dist/index.html', import.meta.url).href
const chrome = process.env.CHROME_BIN
const launch = disabled =>
  chromium.launch({
    ...(chrome ? { executablePath: chrome } : { channel: 'chrome' }),
    headless: true,
    args: [
      '--mute-audio',
      ...(disabled ? ['--disable-webgl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    ],
  })

async function visit(browser, width, height, hash = '') {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', offline: true })
  const failures = []
  page.setDefaultTimeout(16000)
  page.on('pageerror', e => failures.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') failures.push(m.text())
  })
  page.on('request', r => {
    if (/^https?:/.test(r.url())) failures.push('Network request to ' + r.url())
  })
  await page.goto(url + hash)
  await page.waitForSelector('body.ready')
  await page.waitForSelector('#boot', { state: 'hidden' })
  return {
    page,
    failures,
    click: selector => page.locator(selector).click(),
    text: selector => page.locator(selector).innerText(),
    attr: (selector, name) => page.locator(selector).getAttribute(name),
    async cursor(value) {
      await page.locator('#scrub').fill(String(value))
      await page.waitForFunction(n => +document.getElementById('scrub').value === n, value)
    },
    async check() {
      assert.deepEqual(failures, [])
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
    },
  }
}

async function desktop(browser) {
  const { page, click, attr, text, cursor, check } = await visit(browser, 1366, 768)
  assert.equal(await attr('#stage', 'data-view'), 'yard')
  assert.equal(await text('#verdict h2'), 'Conflict found')
  assert.equal(await text('#tally button:nth-child(3) .mono'), '84')
  await page.waitForFunction(() => document.getElementById('yard').width > 100)
  await click('#labels button:first-child')
  await page.waitForSelector('#labels button[aria-pressed="true"]')
  await click('#home')
  await click('#near')
  await click('#far')
  await click('#night')
  assert.equal(await attr('#night', 'aria-pressed'), 'true')
  await click('#night')
  await click('#sound')
  assert.equal(await attr('#sound', 'aria-pressed'), 'true')
  await click('#sound')
  await click('#plan')
  await cursor(7)
  const light = '[data-ref="eastGo"]'
  await page.waitForFunction(q => document.querySelector(q)?.getAttribute('opacity') === '1', light)
  await click('#guard')
  await page.waitForFunction(q => document.querySelector(q)?.getAttribute('opacity') === '.16', light)
  assert.equal(await text('#verdict h2'), 'All schedules clear')
  await click('#next')
  assert.match(await text('#event'), /guard holds R2/i)
  await click('#details')
  assert.match(await text('#content'), /45 states/)
  await click('#inspect')
  assert.equal(await page.locator('#drawing [role=option]').count(), 45)
  await page.locator('.at-plot').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await click('#jump')
  await click('#guard')
  await click('#matrix')
  assert.equal(await page.locator('#matrixRows tr').count(), 8)
  await click('#matrixRows tr:nth-child(3) button')
  assert.equal(await text('#verdict h2'), 'Deadlock found')
  await click('#next')
  await click('#next')
  assert.match(await text('#event'), /Deadlock/)
  await click('[data-bit="2"]')
  assert.equal(await text('#title'), 'Interlocked')
  await click('#dispatch')
  await click('#choices button:nth-child(2)')
  await page.waitForFunction(() => document.getElementById('stepBadge').textContent === '01 / 12')
  assert.match(await text('#event'), /^R2/)
  await click('#hideManual')
  await click('#fleet button:last-child')
  await page.selectOption('#policy', '5')
  assert.equal(await text('#stats div:last-child b'), '2,225,214')
  await click('#trace')
  await click('[data-outcome="1"]')
  await page.locator('#rank').fill('1143913')
  assert.ok(await page.locator('#applyPath').isDisabled())
  await page.locator('#rank').fill('1143912')
  await click('#applyPath')
  await cursor(16)
  assert.match(await text('#event'), /occupied block/)
  await click('#trace')
  const [download] = await Promise.all([page.waitForEvent('download'), click('#save')])
  const exported = readFileSync(await download.path())
  const { replay } = JSON.parse(exported)
  assert.equal(replay, 'v1/4/5/0/3211111133330000/16')
  await page.setInputFiles('#file', {
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"switchyard-replay","replay":"<bad token>"}'),
  })
  await page.waitForSelector('#fileError:not(:empty)')
  await click('#defaultPath')
  assert.equal(await text('#stepBadge'), '00 / 08')
  await click('#trace')
  await page.setInputFiles('#file', { name: 'valid.json', mimeType: 'application/json', buffer: exported })
  await page.waitForSelector('#modal', { state: 'hidden' })
  assert.equal(await text('#stepBadge'), '16 / 16')
  await click('#speed')
  await click('#speed')
  await click('#speed')
  await click('#play')
  await page.waitForFunction(() => document.getElementById('play').textContent === 'Replay', undefined, {
    timeout: 25000,
  })
  assert.match(await text('#event'), /occupied block/)
  await click('#expand')
  assert.equal(await page.locator('aside').isVisible(), false)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('aside').isVisible(), true)
  await check()
  await page.close()
  console.log(
    'Desktop passed: 3D, diagram, signals, verified guard, atlas, comparison, manual branch, playback, export and import.'
  )
}

async function compact(browser) {
  const { page, click, text, check } = await visit(browser, 390, 844, '#v1/2/1/1/001100100111/8')
  assert.match(await text('#event'), /guard holds R2/i)
  await click('#graph')
  await page.waitForSelector('.at-plot')
  assert.equal(await page.locator('.at-plot [role=option]').count(), 45)
  await click('#close')
  await click('#fleet button:last-child')
  await page.selectOption('#policy', '5')
  for (const [width, height] of [
    [320, 640],
    [360, 740],
    [390, 844],
    [430, 780],
    [680, 900],
    [768, 1024],
    [930, 675],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await check()
    const overlap = await page.evaluate(() => {
      const selectors = ['.bar', '.stage-top', '.timeline', '.player', '#rules', '#report', '#tally']
      return selectors.filter(s => {
        const el = document.querySelector(s)
        return el.scrollWidth > el.clientWidth + 1
      })
    })
    assert.deepEqual(overlap, [], 'overflow at ' + width)
  }
  await page.close()
  console.log('Responsive layout passed: a shared supervised intervention and 10 viewport sizes.')
}

async function ticketOffice(browser) {
  const { page, click, text, check } = await visit(browser, 390, 844, '#tickets/2/1')
  await page.waitForSelector('dialog.ticketDialog[open]')
  assert.equal(await text('#naiveResult b'), '2 / 1')
  assert.equal(await text('#atomicResult b'), '1 / 1')
  assert.match(await text('#saleSummary'), /zero rows/)
  await click('#backSale')
  assert.equal(await text('#naiveResult b'), '1 / 1')
  await click('#nextSale')
  await click('#runSale')
  await page.waitForFunction(() => document.getElementById('runSale').textContent === 'Replay')
  assert.equal(await text('#atomicResult b'), '1 / 1')
  await page.selectOption('#buyers', '5')
  await page.selectOption('#seats', '5')
  assert.equal(await text('#naiveResult b'), '5 / 5')
  assert.equal(await page.locator('#transactions button').count(), 10)
  await page.selectOption('#seats', '4')
  await click('.sql summary')
  assert.match(await text('#sqlCmd'), /--saved 5 4 --gate atomic/)
  assert.match(await text('#traceCmd'), /--trace ticket-office-5-4\.json/)
  const [download] = await Promise.all([page.waitForEvent('download'), click('#saleSave')])
  assert.equal(download.suggestedFilename(), 'ticket-office-5-4.json')
  const saved = JSON.parse(readFileSync(new URL('../docs/results.json', import.meta.url), 'utf8'))
  const expected = saved.ticketOffice.find(t => t.buyers === 5 && t.seats === 4)
  assert.deepEqual(JSON.parse(readFileSync(await download.path())), expected)
  await check()
  await click('#close')
  await click('#tickets')
  assert.equal(await text('#naiveResult b'), '2 / 1')
  await click('#close')
  await check()
  await page.close()
  console.log('Ticket office passed on mobile, including equal supply and excess demand.')
}

async function fallback(browser) {
  const { page, click, attr, check } = await visit(browser, 390, 844)
  assert.equal(await attr('#stage', 'data-view'), 'plan')
  assert.ok(await page.locator('#three').isDisabled())
  await click('#guard')
  await check()
  await page.close()
  console.log('No WebGL passed: track plan remains usable.')
}

for (const disabled of [false, true]) {
  const browser = await launch(disabled)
  try {
    if (disabled) await fallback(browser)
    else {
      await desktop(browser)
      await compact(browser)
      await ticketOffice(browser)
    }
  } finally {
    await browser.close()
  }
}
