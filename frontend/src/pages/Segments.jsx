/** Risk seqmentləri: KMeans klasterlərinin PCA səpələnmə qrafiki və seqment profilləri. */
import { useMemo, useState } from 'react'
import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { ApiError, Card, CardHeader, Loading, PageHeader } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { CHART, SEGMENT_COLORS, axisProps } from '../lib/colors'
import { VALUE_LABELS, fmtMoney, fmtNum, fmtPct, valueLabel } from '../lib/labels'

function PointTip({ active, payload }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-lg">
      <p className="tabular font-semibold">{fmtPct(p.probability)} <span className="font-normal text-ink-2">risk</span></p>
      <p className="font-medium">{p.name}</p>
      <p className="text-ink-2">{(valueLabel('JobRole', p.job_role) ?? '—')} · {(valueLabel('Department', p.department) ?? '—')}</p>
    </div>
  )
}

export default function Segments() {
  const { data, loading, error, code, reload } = useApi('/segments')
  const [hidden, setHidden] = useState({})

  const bySegment = useMemo(() => {
    const groups = {}
    for (const p of data?.points ?? []) (groups[p.segment] ||= []).push(p)
    return groups
  }, [data])

  if (loading && !data) return <Loading />
  if (error)
    return (
      <>
        <PageHeader title="Risk seqmentləri" subtitle="İşçilərin oxşar profillərə görə qruplaşdırılması (K-orta klasterləşdirmə)" />
        <ApiError error={error} code={code} onRetry={reload} />
      </>
    )

  const ev = data.explained_variance ?? []
  return (
    <>
      <PageHeader
        title="Risk seqmentləri"
        subtitle="K-orta klasterləşdirmə (əsas HR göstəriciləri + proqnozlaşdırılan risk), əsas komponentlər analizi ilə 2 ölçülü təsvir"
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="pb-4">
          <CardHeader
            title="Seqmentlərin xəritəsi"
            subtitle={`Əsas komponentlər analizi ilə 2 ölçülü təsvir: 1-ci ox ${fmtPct(ev[0])}, 2-ci ox ${fmtPct(ev[1])} variasiyanı izah edir. Seqmenti gizlətmək üçün legendə klikləyin.`}
          />
          <div className="px-2">
            <ResponsiveContainer width="100%" height={420}>
              <ScatterChart margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid stroke={CHART.grid} />
                <XAxis type="number" dataKey="x" name="1-ci ox" {...axisProps} tickFormatter={(v) => v.toFixed(0)} />
                <YAxis type="number" dataKey="y" name="2-ci ox" {...axisProps} width={36} tickFormatter={(v) => v.toFixed(0)} />
                <ZAxis range={[28, 28]} />
                <Tooltip content={<PointTip />} />
                {data.profiles.map((p) =>
                  hidden[p.segment] ? null : (
                    <Scatter
                      key={p.segment}
                      name={p.name}
                      data={bySegment[p.segment]}
                      fill={SEGMENT_COLORS[p.segment]}
                      fillOpacity={0.75}
                      stroke={CHART.gap}
                      strokeWidth={0.5}
                      isAnimationActive={false}
                    />
                  ),
                )}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-2 px-5">
            {data.profiles.map((p) => (
              <button
                key={p.segment}
                onClick={() => setHidden((h) => ({ ...h, [p.segment]: !h[p.segment] }))}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${hidden[p.segment] ? 'border-line text-ink-2 opacity-50' : 'border-line text-ink'}`}
                aria-pressed={!hidden[p.segment]}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: SEGMENT_COLORS[p.segment] }} />
                {p.name} ({p.size})
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Seqmentlərin müqayisəsi" subtitle="Orta proqnoz riski və faktiki ayrılma faizi" />
          <div className="space-y-4 px-5 pb-5">
            {data.profiles.map((p) => (
              <div key={p.segment}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-2 font-medium">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: SEGMENT_COLORS[p.segment] }} />
                    {p.name}
                  </span>
                  <span className="tabular text-xs text-ink-2">{fmtNum(p.size)} işçi · {fmtPct(p.share, 0)}</span>
                </div>
                <div className="grid grid-cols-[90px_1fr_48px] items-center gap-2 text-xs">
                  <span className="text-ink-2">Orta risk</span>
                  <div className="h-2 rounded bg-slate-100"><div className="h-2 rounded" style={{ width: `${p.avg_risk * 100}%`, background: SEGMENT_COLORS[p.segment] }} /></div>
                  <span className="tabular text-right font-medium">{fmtPct(p.avg_risk, 0)}</span>
                  <span className="text-ink-2">Faktiki</span>
                  <div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-slate-400" style={{ width: `${(p.actual_attrition_rate ?? 0) * 100}%` }} /></div>
                  <span className="tabular text-right font-medium">{fmtPct(p.actual_attrition_rate, 0)}</span>
                </div>
              </div>
            ))}
            <p className="border-t border-line pt-3 text-xs text-ink-2">
              Siluet balı (klaster sayı k=2…6): {Object.entries(data.silhouette_scores ?? {}).map(([k, v]) => `k=${k}: ${v.toFixed(2)}`).join(' · ')}. Şərh üçün k={data.n_segments} seçilib.
            </p>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        {data.profiles.map((p) => (
          <Card key={p.segment} className="overflow-hidden">
            <div className="h-1.5" style={{ background: SEGMENT_COLORS[p.segment] }} />
            <div className="p-5">
              <p className="font-semibold">{p.name}</p>
              <p className="tabular text-xs text-ink-2">{fmtNum(p.size)} işçi · {p.high_risk_count} yüksək riskli</p>
              <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                <dt className="text-ink-2">Orta yaş</dt><dd className="tabular text-right">{p.avg_age}</dd>
                <dt className="text-ink-2">Orta gəlir</dt><dd className="tabular text-right">{fmtMoney(p.avg_income)}</dd>
                <dt className="text-ink-2">Orta staj</dt><dd className="tabular text-right">{p.avg_years_at_company} il</dd>
                <dt className="text-ink-2">İşdən məmnunluq</dt><dd className="tabular text-right">{p.avg_job_satisfaction} / 4</dd>
                <dt className="text-ink-2">Əlavə iş payı</dt><dd className="tabular text-right">{fmtPct(p.overtime_rate, 0)}</dd>
              </dl>
              <p className="mt-4 text-xs text-ink-2">
                Əsasən: {(valueLabel('Department', p.top_department) ?? '—')} · {(valueLabel('JobRole', p.top_job_role) ?? '—')}
              </p>
              <ul className="mt-3 space-y-1 border-t border-line pt-3 text-xs">
                {p.traits.map((t) => <li key={t}>• {t}</li>)}
              </ul>
            </div>
          </Card>
        ))}
      </div>
    </>
  )
}
