import { MinuteTape, PrintWatch, readBook, niceStep } from './orderflow.js'

// Live market feed for the Flow Map: Binance USDⓈ-M perpetuals (public, no key), fetched by the
// browser itself. Perpetuals are where crypto volume trades; XAUUSDT is Binance's gold
// perpetual, a proxy for gold flow and not COMEX.
const REST = 'https://fapi.binance.com'
const WS = 'wss://fstream.binance.com/market/stream?streams='

export const MARKETS = {
  BTC: { label: 'BTC',  symbol: 'BTCUSDT', dp: 1, bigPrint: 100000, pair: 'BTCUSD' },
  ETH: { label: 'ETH',  symbol: 'ETHUSDT', dp: 2, bigPrint: 75000,  pair: 'ETHUSD' },
  XAU: { label: 'Gold', symbol: 'XAUUSDT', dp: 2, bigPrint: 25000,  pair: 'XAUUSD' },
}
export const INTERVALS = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000 }

async function get(path, params, signal) {
  const r = await fetch(`${REST}${path}?${new URLSearchParams(params)}`, { signal })
  if (!r.ok) throw new Error(r.status === 451 || r.status === 403 ? 'Binance is not available from this location' : r.status === 429 || r.status === 418 ? 'Binance rate limit reached, try again in a minute' : `Binance returned ${r.status}`)
  return r.json()
}
const candle = (k) => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5], q: +k[7], n: k[8], b: +k[9] })

// Starts a feed and calls onUpdate(snapshot) at most twice a second. Returns stop().
export function startFeed(market, interval, onUpdate) {
  const { symbol, bigPrint } = MARKETS[market]
  const abort = new AbortController(), { signal } = abort
  const s = { status: 'loading', error: null, closed: [], last: null, days: [], weeks: [], oi: null, top: null, crowd: null, book: null, blocks: null, tape: null, prints: [], printLimit: bigPrint, trades: 0, tick: 0 }
  const watch = new PrintWatch(bigPrint)
  let ws, retry = 0, dirty = false, lastMsg = 0, stopped = false
  const timers = []
  const touch = () => { dirty = true }

  const setCandle = (c) => {
    if (!s.last || c.t === s.last.t) s.last = c
    else if (c.t > s.last.t) { s.closed = [...s.closed, s.last].slice(-700); s.last = c }
  }

  async function loadCandles() {
    const [k, m] = await Promise.all([
      get('/fapi/v1/klines', { symbol, interval, limit: 600 }, signal),
      get('/fapi/v1/klines', { symbol, interval: '1m', limit: 1500 }, signal),
    ])
    const all = k.map(candle)
    if (all.length < 60) throw new Error('Not enough price history for this market')
    s.closed = all.slice(0, -1); s.last = all.at(-1)
    s.tape ??= new MinuteTape(niceStep(s.last.c * 0.00005))
    m.forEach(x => s.tape.bar(candle(x)))
    touch()
  }

  async function loadContext() {
    const params = { symbol, period: interval, limit: 60 }
    const jobs = {
      oi: get('/futures/data/openInterestHist', params, signal).then(r => r.map(x => ({ t: x.timestamp, v: +x.sumOpenInterest, usd: +x.sumOpenInterestValue }))),
      top: get('/futures/data/topLongShortPositionRatio', params, signal).then(r => r.map(x => ({ t: x.timestamp, long: +x.longAccount }))),
      crowd: get('/futures/data/globalLongShortAccountRatio', params, signal).then(r => r.map(x => ({ t: x.timestamp, long: +x.longAccount }))),
      days: get('/fapi/v1/klines', { symbol, interval: '1d', limit: 2 }, signal).then(r => r.map(candle)),
      weeks: get('/fapi/v1/klines', { symbol, interval: '1w', limit: 2 }, signal).then(r => r.map(candle)),
    }
    if (market !== 'XAU') jobs.blocks = loadBlocks(market, signal)
    // Each source stands alone: one failing leaves its own panel empty, not the desk.
    await Promise.all(Object.entries(jobs).map(async ([k, p]) => { try { s[k] = await p } catch { /* keep the previous reading */ } }))
    touch()
  }

  const loadBook = async () => { try { s.book = readBook(await get('/fapi/v1/depth', { symbol, limit: 1000 }, signal)); touch() } catch { /* optional */ } }

  function connect() {
    if (stopped) return
    const name = symbol.toLowerCase()
    ws = new WebSocket(`${WS}${name}@aggTrade/${name}@kline_${interval}/${name}@kline_1m`)
    ws.onopen = async () => {
      const again = retry > 0
      retry = 0; lastMsg = Date.now()
      if (again) { s.tape?.gap(Date.now()); try { await loadCandles() } catch { /* the stream itself will catch up */ } }
      s.status = 'live'; touch()
    }
    ws.onmessage = (e) => {
      lastMsg = Date.now()
      const { data: d } = JSON.parse(e.data)
      if (d.e === 'aggTrade') {
        const x = { t: d.T, p: +d.p, q: +d.q, buy: !d.m }
        s.tape?.trade(x); watch.push(x); s.trades++
      } else if (d.e === 'kline') {
        const k = d.k, c = { t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v, q: +k.q, n: k.n, b: +k.V }
        if (k.i === '1m') s.tape?.bar(c)
        if (k.i === interval) setCandle(c)
      }
      touch()
    }
    ws.onclose = () => {
      if (stopped) return
      s.status = 'reconnecting'; touch()
      timers.push(setTimeout(connect, Math.min(30000, 1000 * 2 ** retry++)))
    }
  }

  ;(async () => {
    try {
      await loadCandles()
      const recent = await get('/fapi/v1/aggTrades', { symbol, limit: 1000 }, signal).catch(() => [])
      recent.forEach(x => watch.push({ t: x.T, p: +x.p, q: +x.q, buy: !x.m }))
      if (stopped) return
      s.status = 'connecting'; touch()
      connect(); loadContext(); loadBook()
      timers.push(setInterval(loadContext, 60000), setInterval(loadBook, 15000),
        setInterval(() => { if (s.status === 'live' && Date.now() - lastMsg > 30000) ws.close() }, 5000))
    } catch (e) {
      if (stopped) return
      s.status = 'error'; s.error = e instanceof TypeError ? 'Could not reach Binance. Check your connection or ad blocker.' : e.message; touch()
    }
  })()

  timers.push(setInterval(() => {
    if (!dirty) return
    dirty = false
    s.prints = watch.prints.filter(p => p.usd >= watch.limit); s.printLimit = watch.limit; s.tick++
    onUpdate({ ...s })
  }, 500))

  return () => { stopped = true; abort.abort(); timers.forEach(t => { clearTimeout(t); clearInterval(t) }); if (ws) { ws.onclose = null; ws.close() } }
}

// Block trades are negotiated privately and reported by Deribit: the clearest institutional
// footprint that is free. Legs of one block are grouped back together.
async function loadBlocks(ccy, signal) {
  const q = new URLSearchParams({ currency: ccy, kind: 'option', count: 1000 })
  const r = await fetch(`https://www.deribit.com/api/v2/public/get_last_trades_by_currency?${q}`, { signal })
  if (!r.ok) throw new Error('Deribit unavailable')
  const by = new Map()
  for (const t of (await r.json()).result.trades) {
    if (!t.block_trade_id) continue
    const b = by.get(t.block_trade_id) ?? { id: t.block_trade_id, t: t.timestamp, usd: 0, legs: [] }
    b.usd += t.amount * t.index_price
    const [, expiry, strike, cp] = t.instrument_name.split('-')
    b.legs.push({ side: t.direction, amount: t.amount, expiry, strike: +strike, type: cp === 'C' ? 'call' : 'put' })
    by.set(t.block_trade_id, b)
  }
  return [...by.values()].sort((a, b) => b.t - a.t).slice(0, 12)
}

// GLD levels are in ETF dollars. Convert with gold's price at the moment GLD last traded, so an
// overnight move in gold does not drag yesterday's strikes along with it.
export async function goldAt(ms) {
  const k = await get('/fapi/v1/klines', { symbol: 'XAUUSDT', interval: '5m', startTime: ms, limit: 1 })
  if (!k.length) throw new Error('No gold price at the GLD timestamp')
  return +k[0][4]
}
