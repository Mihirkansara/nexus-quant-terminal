// The candlestick N. Under 64px the bolder seven-candle cut is used so the candles stay distinct.
export default function NexusMark({ size = 32, className }) {
  return (
    <img className={className} src={size < 64 ? '/nexus-mark-small.svg' : '/nexus-mark.svg'} width={size} height={size}
      alt="" style={{ flexShrink: 0, display: 'block' }} />
  )
}
