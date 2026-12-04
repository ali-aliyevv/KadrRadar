/** Dashboard və analiz səhifələrində təkrar istifadə olunan qrafiklər. */
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CHART, axisProps } from '../lib/colors'
import { fmtPct } from '../lib/labels'
import { ChartTooltip, Legend } from './ui'

/** Qrup üzrə ayrılma faizi — üfüqi bar, dəyər etiketi barın sonunda. */
export function RateBarChart({ data, nameFormatter = (n) => n, height, color = CHART.rate }) {
  const rows = data.map((d) => ({ ...d, label: nameFormatter(d.name) }))
  const h = height ?? Math.max(160, rows.length * 34 + 30)
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 48, left: 8, bottom: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke={CHART.grid} />
        <XAxis type="number" {...axisProps} tickFormatter={(v) => fmtPct(v, 0)} domain={[0, 'auto']} />
        <YAxis type="category" dataKey="label" {...axisProps} width={150} axisLine={false} />
        <Tooltip
          cursor={{ fill: 'rgba(37,125,224,0.06)' }}
          content={
            <ChartTooltip
              formatter={(v, _n, p) => `${fmtPct(v)} (${p.payload.left}/${p.payload.total})`}
            />
          }
        />
        <Bar dataKey="attrition_rate" name="Ayrılma faizi" fill={color} radius={[0, 4, 4, 0]} maxBarSize={22}>
          <LabelList dataKey="attrition_rate" position="right" formatter={(v) => fmtPct(v)} fill={CHART.axis} fontSize={12} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Qalan / ayrılan işçilərin sayı — yığılmış sütunlar (seqmentlər arasında 2px boşluq). */
export function StackedCountChart({ data, nameFormatter = (n) => n, height = 260 }) {
  const rows = data.map((d) => ({ ...d, label: nameFormatter(d.name) }))
  return (
    <>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="label" {...axisProps} interval={0} />
          <YAxis {...axisProps} axisLine={false} width={44} />
          <Tooltip
            cursor={{ fill: 'rgba(37,125,224,0.06)' }}
            content={<ChartTooltip formatter={(v) => v.toLocaleString('az-AZ')} />}
          />
          <Bar dataKey="stayed" name="Qalan" stackId="a" fill={CHART.stayed} stroke={CHART.gap} strokeWidth={1} maxBarSize={48} />
          <Bar dataKey="left" name="Ayrılan" stackId="a" fill={CHART.left} stroke={CHART.gap} strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={48} />
        </BarChart>
      </ResponsiveContainer>
      <Legend
        items={[
          { label: 'Qalan', color: CHART.stayed },
          { label: 'Ayrılan', color: CHART.left },
        ]}
      />
    </>
  )
}
