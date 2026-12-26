import { useId } from 'react'
import { SMALL_BODY, SMALL_RUNS } from '../lib/nexusCandles'

const W = 160, TOP = 2.5, H = 24, BW = SMALL_BODY * W

// The footer's lettering at header size: NEXUS in candles over QUANT TERMINAL, set to one width.
export default function NexusWordmark({ className }) {
  const id = useId()
  return (
    <svg className={className} viewBox={`0 0 ${W} 41`} role="img" aria-label="Nexus Quant Terminal" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id={`${id}h`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={W} y2="0">
          <stop offset="0" stopColor="#eba93a" /><stop offset="0.3" stopColor="#ebc864" /><stop offset="0.62" stopColor="#8fd383" /><stop offset="1" stopColor="#2cc78b" />
        </linearGradient>
        <linearGradient id={`${id}v`} gradientUnits="userSpaceOnUse" x1="0" y1={TOP} x2="0" y2={TOP + H}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" /><stop offset="0.45" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <g id={`${id}w`}>
          {SMALL_RUNS.map(([, x, top, bottom, up, down], i) => {
            const y = TOP + top * H, h = (bottom - top) * H, cx = x * W + BW / 2 - 0.4
            return (
              <g key={i}>
                <rect x={x * W} y={y} width={BW} height={h} rx="0.5" />
                {up === 1 && <rect x={cx} y={y - 1.2 - (i % 3) * 0.4} width="0.8" height="3" />}
                {down === 1 && <rect x={cx} y={y + h - 1} width="0.8" height={2.4 + (i % 2) * 0.6} />}
              </g>
            )
          })}
        </g>
      </defs>
      <use href={`#${id}w`} fill={`url(#${id}h)`} /><use href={`#${id}w`} fill={`url(#${id}v)`} />
      <text x="0" y="40" textLength={W} lengthAdjust="spacing" fill={`url(#${id}h)`} style={{ font: '650 9.6px var(--font-ui)', letterSpacing: 0 }}>QUANT TERMINAL</text>
    </svg>
  )
}
