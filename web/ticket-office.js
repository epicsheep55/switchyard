import { icon } from './icons.js'
import { number, pad } from './text.js'

const operations = { read: 'Read stock', book: 'Issued', reject: 'Declined' }
const policies = ['naive', 'atomic']
const options = (first, last) =>
  Array.from({ length: last - first + 1 }, (_, i) => `<option>${i + first}</option>`).join('')

/** Draw a single Blood witness twice, with identical buyer ordering. No SQL
 * or database runs in the browser. The linked adapter executes that same
 * schedule against real temporary SQLite files in a development checkout. */
export function ticketOffice(host, engine, initial, download) {
  const $ = id => host.querySelector('#' + id)
  let r = initial,
    step = 0,
    timer
  host.innerHTML = `
    <div class="salesTop">
      <div><h3 id="question"></h3><p>Two implementations. The same order of requests.</p></div>
      <div class="salesChoices">
        <label>Buyers<select id="buyers">${options(2, 5)}</select></label>
        <label>Seats<select id="seats"></select></label>
      </div>
    </div>
    <div class="tickets">
      <section class="pass bad"><div class="stub"><span>01</span> ${icon('ticket')}</div>
        <div class="passBody">
          <h3>Check, then write</h3><p>Trust the earlier stock reading.</p>
          <div class="passResult" id="naiveResult"></div>
          <div class="passCount" id="naiveCount"></div>
        </div></section>
      <section class="pass good"><div class="stub"><span>02</span> ${icon('guard')}</div>
        <div class="passBody">
          <h3>Conditional update</h3><p>Check stock again inside the write.</p>
          <div class="passResult" id="atomicResult"></div>
          <div class="passCount" id="atomicCount"></div>
        </div></section>
    </div>
    <div class="tourHead">
      <strong id="order"></strong>
      <div class="ticketActions">
        <button id="backSale" aria-label="Previous transaction step" class="square">${icon('prev')}</button>
        <button id="runSale" class="yellow">${icon('play')}Replay</button>
        <button id="nextSale" aria-label="Next transaction step" class="square">${icon('next')}</button>
      </div>
    </div>
    <div class="ledger"><div class="head"><span><bdi class="expandedLabel">Step / buyer</bdi><bdi class="compact">Buyer</bdi></span><span>Check, then write</span><span>Conditional update</span></div>
    <div id="transactions"></div></div>
    <p id="saleSummary" role="status" aria-live="polite"></p>
    <details class="sql"><summary>Reproduce this against SQLite</summary>
      <p>Blood explores every order within the selected limits. This browser shows the model. The local test replays its witness with a separate SQLite connection per buyer.</p>
      <pre><code>UPDATE stock SET remaining = remaining - 1
WHERE id = 1 <b>AND remaining &gt; 0</b>;</code></pre>
      <p>Only issue a ticket if one row changed, in the same transaction. Download the source from GitHub. From its root, use Python 3.11+ to replay this example. No build required.</p>
      <code id="sqlCmd"></code>
      <p>Or choose Save trace below, put the file in the project root and check it against the stored Blood output.</p>
      <code id="traceCmd"></code>
    </details>
    <div class="salesFooter"><button id="saleSave">${icon('save')}Save trace</button>
      <a href="https://github.com/epicsheep55/switchyard/blob/main/examples/ticket_office.py" target="_blank" rel="noopener noreferrer">${icon('github')}SQLite adapter</a>
    </div>`
  $('buyers').value = r.buyers
  function setSeats(count) {
    $('seats').innerHTML = options(1, +$('buyers').value)
    $('seats').value = count
  }
  setSeats(r.seats)
  function stop() {
    clearInterval(timer)
    timer = undefined
  }
  function message() {
    if (!step) return 'Each buyer reads the stock once, then requests a seat.'
    const stale = r.naive.replay[step - 1],
      guarded = r.atomic.replay[step - 1]
    if (stale.operation !== guarded.operation) {
      return `Buyer ${stale.buyer + 1} saw availability earlier. The first query oversells. The conditional update affects zero rows and refuses the sale.`
    }
    if (step === r.trace.length)
      return 'There are enough seats for everyone. Reduce the seat count to reproduce an oversell.'
    if (stale.operation === 'read')
      return `Buyer ${stale.buyer + 1} reads ${stale.remaining} available. No seat is held by a read.`
    return `Buyer ${stale.buyer + 1} gets a ticket. ${stale.remaining ? 'Remaining inventory is ' + stale.remaining + '.' : 'The last seat is now gone.'}`
  }
  function draw() {
    const end = step === r.trace.length
    $('order').textContent =
      `${pad(step)} / ${pad(r.trace.length)} · ${r.naive.failure ? 'Shortest oversell' : 'Example sale'}`
    $('runSale').innerHTML = timer ? icon('pause') + 'Pause' : icon('play') + (end ? 'Replay' : 'Play')
    $('backSale').disabled = step === 0
    $('nextSale').disabled = end
    for (const policy of policies) {
      const event = step ? r[policy].replay[step - 1] : { remaining: r.seats, sold: 0 }
      const node = $(policy + 'Result')
      node.innerHTML = `<b>${event.sold} / ${r.seats}</b><span>issued</span><strong>${event.remaining < 0 ? 'Oversold' : event.operation === 'reject' ? 'Rejected' : event.remaining === 0 ? 'Sold out' : 'Open'}</strong>`
      node.classList.toggle('negative', event.remaining < 0)
    }
    for (const [i, row] of Array.from($('transactions').children).entries()) {
      if (i + 1 === step) row.setAttribute('aria-current', 'step')
      else row.removeAttribute('aria-current')
      row.classList.toggle('future', i + 1 > step)
    }
    $('saleSummary').textContent = message()
  }
  function selectStep(n) {
    stop()
    step = n
    draw()
  }
  function load() {
    const { buyers, seats } = r
    $('question').textContent =
      seats === 1 ? 'Who gets the last seat?' : `Can ${buyers} buyers oversell ${seats} seats?`
    $('sqlCmd').textContent = `python examples/ticket_office.py --saved ${buyers} ${seats} --gate atomic`
    $('traceCmd').textContent =
      `python examples/ticket_office.py --trace ticket-office-${buyers}-${seats}.json`
    for (const policy of policies) {
      const { failure, success } = r[policy]
      $(policy + 'Count').textContent =
        `${number(failure)} of ${number(failure + success)} histories oversell`
    }
    $('transactions').replaceChildren(
      ...r.trace.map((buyer, i) => {
        const b = document.createElement('button')
        b.innerHTML =
          `<span><small>${pad(i + 1)}</small> <b>${buyer + 1}</b></span>` +
          policies
            .map(policy => {
              const e = r[policy].replay[i]
              return `<span class="${e.remaining < 0 ? 'over' : e.operation === 'reject' ? 'denied' : ''}">${operations[e.operation]}<small>${e.remaining} left</small></span>`
            })
            .join('')
        b.onclick = () => selectStep(i + 1)
        return b
      })
    )
    selectStep(r.trace.length)
  }
  $('buyers').onchange = () => {
    const n = +$('buyers').value
    setSeats(Math.min(n, r.seats))
    r = engine.tickets(n, +$('seats').value)
    load()
  }
  $('seats').onchange = () => {
    r = engine.tickets(r.buyers, +$('seats').value)
    load()
  }
  $('runSale').onclick = () => {
    if (timer) {
      stop()
      draw()
      return
    }
    if (step === r.trace.length) step = 0
    timer = setInterval(() => {
      step++
      if (step === r.trace.length) stop()
      draw()
    }, 1000)
    draw()
  }
  $('backSale').onclick = () => selectStep(Math.max(0, step - 1))
  $('nextSale').onclick = () => selectStep(Math.min(r.trace.length, step + 1))
  $('saleSave').onclick = () => download(`ticket-office-${r.buyers}-${r.seats}.json`, r)
  load()
  return stop
}
