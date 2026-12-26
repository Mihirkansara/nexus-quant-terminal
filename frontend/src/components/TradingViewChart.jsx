import { useState, useEffect, useRef } from 'react'
import { ChartCandlestick, RotateCcw } from 'lucide-react'
import { usePortfolioStore } from '../store/portfolio'

const SCRIPT = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js'
const LOAD_TIMEOUT = 20000

const tvSymbol = (pair) => (/^(BTC|ETH)/.test(pair) ? 'BITSTAMP:' : 'OANDA:') + pair

// TradingView's free Advanced Chart. It runs in TradingView's own iframe with their data, so
// nothing on it can be read back: the book keeps pricing from its own spot.
function Widget({ symbol, onRetry }) {
  const host = useRef(null)
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    const el = host.current
    let timeout
    const done = (s) => { clearTimeout(timeout); setStatus(s) }
    const onLoad = (e) => { if (e.target.tagName === 'IFRAME') done('ready') }
    el.addEventListener('load', onLoad, true) // iframe load does not bubble

    // Deferred so React's development double-mount never starts a widget it is about to remove.
    const start = setTimeout(() => {
      const slot = document.createElement('div')
      slot.className = 'tradingview-widget-container__widget'
      const script = document.createElement('script')
      script.src = SCRIPT
      script.async = true
      script.onerror = () => done('failed')
      script.textContent = JSON.stringify({
        autosize: true, symbol, interval: '60', timezone: 'Etc/UTC', theme: 'dark', style: '1', locale: 'en',
        backgroundColor: '#09130f', gridColor: 'rgba(235, 229, 211, 0.05)',
        allow_symbol_change: false, // the book chooses the instrument
        hide_side_toolbar: false, withdateranges: true, save_image: true, calendar: false,
        support_host: 'https://www.tradingview.com',
      })
      el.append(slot, script)
      timeout = setTimeout(() => setStatus(s => (s === 'loading' ? 'failed' : s)), LOAD_TIMEOUT)
    }, 0)

    return () => { clearTimeout(start); clearTimeout(timeout); el.removeEventListener('load', onLoad, true); el.replaceChildren() }
  }, [symbol])

  return (
    <div className="nx-tv-frame">
      <div className="tradingview-widget-container nx-tv-host" ref={host} />
      {status === 'loading' && <div className="nx-tv-state skeleton" role="status">Loading {symbol} from TradingView</div>}
      {status === 'failed' && (
        <div className="nx-tv-state" role="alert">
          <ChartCandlestick size={26} strokeWidth={1.4} aria-hidden="true" />
          <b>TradingView did not load</b>
          <span>Check your connection, or allow tradingview.com in your ad blocker.</span>
          <button className="btn-ghost" onClick={onRetry}><RotateCcw size={13} />Try again</button>
        </div>
      )}
    </div>
  )
}

export default function TradingViewChart() {
  const pair = usePortfolioStore(s => s.pair)
  const [attempt, setAttempt] = useState(0)
  const symbol = tvSymbol(pair)
  return (
    <div className="nx-tv">
      <Widget key={symbol + attempt} symbol={symbol} onRetry={() => setAttempt(a => a + 1)} />
      <div className="nx-tv-foot">
        <span>{symbol} · follows the book’s instrument</span>
        <a href={`https://www.tradingview.com/symbols/${symbol.replace(':', '-')}/`} target="_blank" rel="noopener nofollow noreferrer">{pair} chart by TradingView</a>
      </div>
    </div>
  )
}
