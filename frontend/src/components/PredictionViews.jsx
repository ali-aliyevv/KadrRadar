/** Proqnoz nəticəsinin vizual komponentləri: risk göstəricisi, SHAP faktorları, HR tövsiyələri. */
import { Lightbulb } from 'lucide-react'
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CHART, axisProps, explainerLabel } from '../lib/colors'
import { PRIORITY, RISK, valueLabel } from '../lib/labels'
import { Legend, RiskBadge } from './ui'

/** Yarımdairəvi risk göstəricisi (SVG). Həddlər: 35% və 65%. */
export function RiskGauge({ probability, level, thresholds = { low: 0.35, high: 0.65 } }) {
  const r = 80
  const cx = 100
  const cy = 95
  const polar = (p) => {
    const a = Math.PI * (1 - p)
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)]
  }
  const arc = (from, to) => {
    const [x1, y1] = polar(from)
    const [x2, y2] = polar(to)
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`
  }
  const [nx, ny] = polar(Math.min(Math.max(probability, 0), 1))
  const gap = 0.008 // zonalar arasında kiçik boşluq
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 115" className="w-full max-w-[260px]" role="img" aria-label={`Ayrılma ehtimalı ${(probability * 100).toFixed(1)}%`}>
        <path d={arc(0, thresholds.low - gap)} stroke={RISK.low.color} strokeWidth="14" fill="none" strokeLinecap="butt" opacity="0.9" />
        <path d={arc(thresholds.low + gap, thresholds.high - gap)} stroke={RISK.medium.color} strokeWidth="14" fill="none" opacity="0.9" />
        <path d={arc(thresholds.high + gap, 1)} stroke={RISK.high.color} strokeWidth="14" fill="none" opacity="0.9" />
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={CHART.ink} strokeWidth="3" strokeLinecap="round" style={{ transition: 'all .4s ease' }} />
        <circle cx={cx} cy={cy} r="6" fill={CHART.ink} />
      </svg>
      <p className="tabular -mt-1 text-4xl font-semibold">{(probability * 100).toFixed(1)}%</p>
      <p className="mb-2 text-xs text-ink-2">ayrılma ehtimalı</p>
      <RiskBadge level={level} size="lg" />
    </div>
  )
}

function ShapTip({ active, payload }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="max-w-xs rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-lg">
      <p className="tabular font-semibold">{p.shap_value > 0 ? '+' : ''}{p.shap_value.toFixed(3)}</p>
      <p className="font-medium">{p.label}</p>
      <p className="text-ink-2">Dəyər: {String(valueLabel(p.feature, p.value))}</p>
      <p className="text-ink-2">{p.shap_value > 0 ? 'Riski artırır' : 'Riski azaldır'}</p>
    </div>
  )
}

/** SHAP faktorları — müsbət (qırmızı) riski artırır, mənfi (mavi) azaldır. */
export function ShapChart({ explanation, max = 10 }) {
  const rows = explanation.factors.slice(0, max).map((f) => ({
    ...f,
    name: `${f.label} = ${String(valueLabel(f.feature, f.value)).slice(0, 14)}`,
  }))
  return (
    <>
      <ResponsiveContainer width="100%" height={rows.length * 32 + 30}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }} barCategoryGap={5}>
          <XAxis type="number" {...axisProps} tickFormatter={(v) => v.toFixed(1)} />
          <YAxis type="category" dataKey="name" {...axisProps} tick={{ fill: CHART.axis, fontSize: 11 }} width={270} axisLine={false} />
          <ReferenceLine x={0} stroke={CHART.axis} />
          <Tooltip content={<ShapTip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
          <Bar dataKey="shap_value" maxBarSize={20} radius={4}>
            {rows.map((r) => (
              <Cell key={r.feature} fill={r.shap_value > 0 ? CHART.increase : CHART.decrease} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <Legend
        items={[
          { label: 'Riski artırır', color: CHART.increase },
          { label: 'Riski azaldır', color: CHART.decrease },
        ]}
      />
      <p className="px-5 pt-2 text-[11px] text-ink-2">
        SHAP dəyərləri ({explanation.space === 'log-odds' ? 'loqit şkalası' : 'ehtimal şkalası'}, {explainerLabel(explanation.explainer)} izahedici) —
        hər xüsusiyyətin bu işçi üçün proqnoza töhfəsi.
      </p>
    </>
  )
}

export function Recommendations({ items }) {
  return (
    <ul className="space-y-3">
      {items.map((r) => (
        <li key={r.title} className="rounded-lg border border-line p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Lightbulb size={16} className="text-brand-600" aria-hidden />
            <p className="text-sm font-semibold">{r.title}</p>
            <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${PRIORITY[r.priority].cls}`}>
              {PRIORITY[r.priority].label}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-ink-2">{r.text}</p>
          {r.label && <p className="mt-1 text-[11px] text-ink-2">Əsas faktor: {r.label}</p>}
        </li>
      ))}
    </ul>
  )
}
