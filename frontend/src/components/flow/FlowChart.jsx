import { useEffect, useRef } from 'react'
import { createChart, CandlestickSeries, HistogramSeries, LineSeries, CrosshairMode } from 'lightweight-charts'
import { FlowOverlay, FOOTPRINT_SPACING, INK } from './overlay'
import { delta } from '../../lib/flow/orderflow'

const bar = (c) => ({ time: c.t / 1000, open: c.o, high: c.h, low: c.l, close: c.c })
const deltaBar = (c) => ({ time: c.t / 1000, value: delta(c), color: `rgba(${delta(c) >= 0 ? INK.buy : INK.sell},0.7)` })

// Candles with the overlay on top and delta / cumulative delta underneath.
// Mounted with a key per market and interval, so it never has to swap datasets.
export default function FlowChart({ closed, last, scene, footprint, dp, label }) {
  const host = useRef(null)
  const api = useRef(null)

  useEffect(() => {
    const chart = createChart(host.current, {
      autoSize: true,
      layout: { background: { color: '#09130f' }, textColor: '#9eab9f', fontFamily: "'Geist Mono Variable', monospace", fontSize: 11, panes: { separatorColor: '#1c2e26', separatorHoverColor: 'rgba(169,154,255,0.3)' } },
      grid: { vertLines: { color: 'rgba(235,229,211,0.03)' }, horzLines: { color: 'rgba(235,229,211,0.03)' } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: '#5d7066', labelBackgroundColor: '#14271f' }, horzLine: { color: '#5d7066', labelBackgroundColor: '#14271f' } },
      rightPriceScale: { borderColor: '#1c2e26', scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: { borderColor: '#1c2e26', timeVisible: true, secondsVisible: false, rightOffset: 14, barSpacing: 7, minBarSpacing: 1.5 },
    })
    // Bone and slate candles leave colour free to mean one thing: which side was aggressive.
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: '#d9d3c1', borderUpColor: '#d9d3c1', wickUpColor: '#a9ad9f', downColor: '#2f453b', borderDownColor: '#7e8f84', wickDownColor: '#7e8f84',
      priceFormat: { type: 'price', precision: dp, minMove: 10 ** -dp }, priceLineColor: '#a99aff', priceLineStyle: 1,
    })
    const hist = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false }, 1)
    const cvd = chart.addSeries(LineSeries, { color: '#ebe5d3', lineWidth: 1, priceScaleId: 'cvd', lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }, 1)
    chart.panes()[0].setStretchFactor(5); chart.panes()[1].setStretchFactor(1)
    const overlay = new FlowOverlay()
    candles.attachPrimitive(overlay)
    api.current = { chart, candles, hist, cvd, overlay, sum: 0 }
    return () => { api.current = null; chart.remove() }
  }, [dp])

  useEffect(() => {
    const a = api.current
    a.candles.setData(closed.map(bar)); a.hist.setData(closed.map(deltaBar))
    a.sum = 0
    a.cvd.setData(closed.map(c => ({ time: c.t / 1000, value: (a.sum += delta(c)) })))
  }, [closed])

  useEffect(() => {
    if (!last) return
    const a = api.current
    a.candles.update(bar(last)); a.hist.update(deltaBar(last)); a.cvd.update({ time: last.t / 1000, value: a.sum + delta(last) })
  }, [last, closed])

  useEffect(() => { api.current.overlay.set(scene) }, [scene])

  // Footprints need wide candles, so the layer brings its own zoom and gives it back after.
  const wide = useRef(false)
  useEffect(() => {
    if (footprint === wide.current) return
    wide.current = footprint
    const ts = api.current.chart.timeScale()
    ts.applyOptions({ barSpacing: footprint ? FOOTPRINT_SPACING * 1.25 : 7, rightOffset: footprint ? 1.6 : 14 })
    api.current.candles.priceScale().applyOptions({ scaleMargins: footprint ? { top: 0.16, bottom: 0.12 } : { top: 0.08, bottom: 0.08 } })
    ts.scrollToRealTime()
  }, [footprint])

  return <div className="fm-canvas" ref={host} role="img" aria-label={label} />
}
