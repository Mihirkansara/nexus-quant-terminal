import { useState, useEffect, useRef } from 'react'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { EngravedSeal } from '../components/BookSeal'
import NexusMark from '../components/NexusMark'
import NexusWordmark from '../components/NexusWordmark'
import FooterScene from '../components/FooterScene'
import DeskSheet from '../components/DeskSheet'
import ContactNote from '../components/ContactNote'
import MethodSeal from '../components/MethodSeal'
import { METHODS } from '../lib/methods'
import { DESKS } from '../desks'
import { PAIR_META } from '../store/portfolio'

const MICRO = 'NEXUS · DELTA · GAMMA · VEGA · THETA · RHO · VANNA · VOLGA · CHARM · SPEED · '
const INSTRUMENTS = Object.keys(PAIR_META).length

const SOURCES = ['Deribit', 'Yahoo Finance', 'CFTC Commitments of Traders', 'Forex Factory', 'OpenSky Network', 'USGS', 'RainViewer']

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function Slider({ id, label, sym, value, min, max, step, onChange, fmt }) {
  return (
    <label className="lp-slider" htmlFor={id}>
      <span className="lp-slider-sym">{sym}</span>
      <span className="lp-slider-name">{label}</span>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)} />
      <span className="lp-slider-val">{fmt(value)}</span>
    </label>
  )
}

export default function LandingPage({ onEnter }) {
  const [greeks, setGreeks] = useState({ delta: -0.12, gamma: 0.018, vega: 0.32 })
  const touched = useRef(false)
  const set = (k) => (v) => { touched.current = true; setGreeks(g => ({ ...g, [k]: v })) }

  // Until the visitor takes the controls, the seal drifts through a few books.
  useEffect(() => {
    if (reduceMotion()) return
    const books = [{ delta: 0.55, gamma: 0.006, vega: 0.8 }, { delta: -0.3, gamma: -0.03, vega: -0.6 }, { delta: 0.02, gamma: 0.035, vega: 0.15 }, { delta: -0.12, gamma: 0.018, vega: 0.32 }]
    let i = 0
    const id = setInterval(() => { if (!touched.current) setGreeks(books[i++ % books.length]) }, 3600)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="lp">
      <nav className="lp-nav" aria-label="Site">
        <a className="lp-brand" href="#top" aria-label="Nexus Terminal home"><NexusMark size={38} /><NexusWordmark className="lp-brand-word" /></a>
        <div className="lp-nav-links">
          <a href="#desks">Desks</a>
          <a href="#proof">In the terminal</a>
          <a href="#methods">Methods</a>
          <a href="#contact">Contact</a>
        </div>
        <button className="btn-primary lp-nav-cta" onClick={() => onEnter()}>Explore terminal<ArrowRight size={14} aria-hidden="true" /></button>
      </nav>

      <header className="lp-hero" id="top">
        <div className="lp-note">
          <div className="lp-note-micro lp-note-micro-top" aria-hidden="true">{MICRO.repeat(10)}</div>
          <span className="lp-corner lp-corner-tl" aria-hidden="true">Δ</span>
          <span className="lp-corner lp-corner-tr" aria-hidden="true">Γ</span>
          <span className="lp-corner lp-corner-bl" aria-hidden="true">ν</span>
          <span className="lp-corner lp-corner-br" aria-hidden="true">Θ</span>

          <div className="lp-note-face">
            <div className="lp-note-seal">
              <EngravedSeal greeks={greeks} size={340} />
              <fieldset className="lp-controls">
                <legend>Engrave a book</legend>
                <Slider id="s-d" label="Delta" sym="Δ" value={greeks.delta} min={-1} max={1} step={0.01} onChange={set('delta')} fmt={v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2)} />
                <Slider id="s-g" label="Gamma" sym="Γ" value={greeks.gamma} min={-0.08} max={0.08} step={0.001} onChange={set('gamma')} fmt={v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(3)} />
                <Slider id="s-v" label="Vega" sym="ν" value={greeks.vega} min={-1} max={1} step={0.01} onChange={set('vega')} fmt={v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2)} />
              </fieldset>
            </div>

            <div className="lp-note-copy">
              <h1 className="lp-h1">Desk-grade options analytics, with the working shown.</h1>
              <p className="lp-lede">
                Price, hedge and risk-manage FX, crypto and metals option books in one terminal: SABR and SVI fits on live
                Deribit smiles, full-revaluation VaR and ES, SPAN-style margin, dealer gamma and deep hedging. Every desk cites its method.
              </p>
              <div className="lp-ctas">
                <button className="btn-primary lp-cta" onClick={() => onEnter()}>Explore terminal<ArrowRight size={16} aria-hidden="true" /></button>
                <a className="btn-ghost lp-cta-ghost" href="#desks">See all {DESKS.length} desks<ChevronDown size={15} aria-hidden="true" /></a>
              </div>
              <div className="lp-serial" aria-label={`${DESKS.length} desks, ${INSTRUMENTS} instruments, ${METHODS.length} cited methods`}>
                <span>Nº</span> {String(DESKS.length).padStart(3, '0')} DESKS <i /> {String(INSTRUMENTS).padStart(3, '0')} INSTRUMENTS <i /> {String(METHODS.length).padStart(3, '0')} CITED METHODS
              </div>
            </div>
          </div>
          <div className="lp-note-micro lp-note-micro-bottom" aria-hidden="true">{MICRO.repeat(10)}</div>
        </div>
        <p className="lp-hero-note">The seal is the terminal's Book Seal: in the app it is drawn from your portfolio's live Greeks and re-engraves whenever a leg changes.</p>
      </header>

      <section className="lp-section" id="desks" aria-labelledby="desks-h">
        <div className="lp-section-head">
          <h2 id="desks-h" className="lp-h2">One book, {DESKS.length} lenses.</h2>
          <p>Every desk reads the same portfolio, so one changed strike reaches pricing, vol, risk and margin at once. Each note is engraved from its own maths, and the loupe shows the formula in it. Pick a note to open that desk.</p>
        </div>
        <p className="ds-hint">Drag the loupe to read each formula. Tap a note to open its desk.</p>
        <DeskSheet onOpen={onEnter} />
      </section>

      <section className="lp-section lp-proof" id="proof" aria-labelledby="proof-h">
        <div className="lp-section-head">
          <h2 id="proof-h" className="lp-h2">Numbers first, method underneath.</h2>
          <p>Captured from the terminal on a short BTC strangle with live Deribit data.</p>
        </div>
        <figure className="lp-plate lp-plate-main">
          <img src="/landing/terminal-risk.png" width="2880" height="1800" loading="lazy"
            alt="Nexus Risk Desk: VaR and ES by five methods, a filtered-historical P&L distribution and a green-zone backtest for a short BTC strangle." />
          <figcaption><b>Risk Desk.</b> VaR and ES by historical, filtered-historical, delta-gamma Cornish-Fisher, Student-t Monte Carlo and delta-normal methods, with a Kupiec and Christoffersen backtest.</figcaption>
        </figure>
        <div className="lp-plate-row">
          <figure className="lp-plate">
            <img src="/landing/terminal-vollab.png" width="2880" height="1800" loading="lazy"
              alt="Nexus Vol Lab: live Deribit BTC surface with raw-SVI fits per expiry and the ATM, risk-reversal and butterfly term structure." />
            <figcaption><b>Vol Lab.</b> Live Deribit surface, raw-SVI per expiry with a butterfly-arbitrage check.</figcaption>
          </figure>
          <figure className="lp-plate">
            <img src="/landing/terminal-positioning.png" width="2880" height="1800" loading="lazy"
              alt="Nexus Positioning desk: dealer gamma exposure profile across spot with the gamma flip, call wall and put wall." />
            <figcaption><b>Positioning.</b> Dealer gamma from open interest, the gamma flip, walls and max pain.</figcaption>
          </figure>
        </div>
      </section>

      <section className="lp-section" id="methods" aria-labelledby="methods-h">
        <div className="lp-section-head">
          <h2 id="methods-h" className="lp-h2">{METHODS.length} papers, one seal.</h2>
          <p>Read it like the rings of a tree, from {METHODS[0].year} at the centre to {METHODS[METHODS.length - 1].year} at the rim. Each ring is a paper the terminal cites, cut with the pattern of its own model.</p>
        </div>
        <MethodSeal onOpen={onEnter} />
        <p className="lp-sources"><b>Data from</b> {SOURCES.join(' · ')}</p>
      </section>

      <section className="lp-section" id="contact" aria-labelledby="contact-h">
        <ContactNote />
      </section>

      <footer className="lp-finale">
        <h2 className="lp-finale-h">Your book, engraved.</h2>
        <p>Load a structure, set the market, and read it through every desk.</p>
        <button className="btn-primary lp-cta lp-finale-cta" onClick={() => onEnter()}>Explore terminal<ArrowRight size={16} aria-hidden="true" /></button>
        <FooterScene />
        <div className="lp-finale-row">
          <span>© 2026 Mihir Kansara</span>
          <a href="#desks">Desks</a>
          <a href="#methods">Methods</a>
          <a href="#contact">Contact</a>
          <a href="#top">Back to top</a>
        </div>
      </footer>
    </div>
  )
}
