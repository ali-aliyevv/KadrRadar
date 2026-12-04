/** Data analizi: filtrlər (şöbə, vəzifə, cins, yaş) və interaktiv qrafiklər. */
import { Filter, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts'
import { RateBarChart, StackedCountChart } from '../components/charts'
import { Button, Card, CardHeader, ErrorAlert, Input, KpiCard, Legend, Loading, PageHeader, Select } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { CHART, axisProps } from '../lib/colors'
import { VALUE_LABELS, fmtMoney, fmtNum, fmtPct, currencySymbol } from '../lib/labels'

// Filtr seçimləri şirkətin öz datasından gəlir (şöbə və vəzifə adları hər şirkətdə fərqlidir)
const opts = (feature, values = []) => values.map((v) => ({ value: v, label: VALUE_LABELS[feature]?.[v] ?? v }))

// Dinamik qrafik üçün ölçülər
const DIMENSIONS = [
  { key: 'by_department', label: 'Şöbə', feature: 'Department' },
  { key: 'by_job_role', label: 'Vəzifə', feature: 'JobRole' },
  { key: 'by_age_group', label: 'Yaş qrupu' },
  { key: 'by_income_band', label: 'Aylıq gəlir' },
  { key: 'by_tenure', label: 'Şirkətdə staj' },
  { key: 'by_marital_status', label: 'Ailə vəziyyəti', feature: 'MaritalStatus' },
  { key: 'by_business_travel', label: 'Ezamiyyət', feature: 'BusinessTravel' },
  { key: 'by_education_field', label: 'Təhsil sahəsi', feature: 'EducationField' },
  { key: 'by_gender', label: 'Cins', feature: 'Gender' },
  { key: 'by_overtime', label: 'Əlavə iş saatı', feature: 'OverTime' },
  { key: 'by_job_satisfaction', label: 'İşdən məmnunluq', feature: 'JobSatisfaction' },
  { key: 'by_environment_satisfaction', label: 'Mühitdən məmnunluq', feature: 'EnvironmentSatisfaction' },
  { key: 'by_work_life_balance', label: 'İş-həyat balansı', feature: 'WorkLifeBalance' },
]

const EMPTY = { department: '', job_role: '', gender: '', age_min: '', age_max: '' }

function ScatterTip({ active, payload }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-medium">{p.name}</p>
      <p className="tabular mt-1">
        <span className="font-semibold">{fmtMoney(p.income)}</span> <span className="text-ink-2">aylıq gəlir</span>
      </p>
      <p className="tabular">
        <span className="font-semibold">{p.age}</span> <span className="text-ink-2">yaş</span>
      </p>
      <p className="text-ink-2">{p.attrition === 'Yes' ? 'Ayrılıb' : 'Qalıb'}</p>
    </div>
  )
}

export default function Analytics() {
  const [draft, setDraft] = useState(EMPTY)
  const [filters, setFilters] = useState(EMPTY)
  const [dimension, setDimension] = useState('by_job_role')
  const [metric, setMetric] = useState('rate')
  const params = useMemo(
    () => Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '' && v !== null)),
    [filters],
  )
  const { data, loading, error, reload } = useApi('/dashboard/analytics', params)
  const { data: options } = useApi('/dashboard/filters')
  const [ageLo, ageHi] = options?.age_range ?? [16, 80]
  const dimensions = DIMENSIONS.filter((d) => !data || (data[d.key]?.length ?? 0) > 0)

  const dim = dimensions.find((d) => d.key === dimension) ?? dimensions[0] ?? DIMENSIONS[0]
  const fmtName = (feature) => (n) => (feature ? VALUE_LABELS[feature]?.[n] ?? n : n)
  const scatter = useMemo(() => {
    const rows = data?.scatter ?? []
    return { stayed: rows.filter((r) => r.attrition !== 'Yes'), left: rows.filter((r) => r.attrition === 'Yes') }
  }, [data])

  const apply = (e) => {
    e?.preventDefault()
    const clamp = (v) => (v === '' ? '' : Math.max(16, Math.min(Number(v), 80)))
    let [min, max] = [clamp(draft.age_min), clamp(draft.age_max)]
    if (min !== '' && max !== '' && max < min) [min, max] = [max, min]
    setFilters({ ...draft, age_min: min, age_max: max })
  }

  return (
    <>
      <PageHeader title="Data analizi" subtitle="Filtrləri seçin — bütün qrafiklər seçilmiş işçi qrupuna görə yenilənir" />

      {/* Filtrlər bir sırada, qrafiklərin üstündə */}
      <Card className="mb-6 p-4">
        <form onSubmit={apply} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_160px_100px_100px_auto]">
          <Select label="Şöbə" value={draft.department} onChange={(v) => setDraft({ ...draft, department: v })} options={opts('Department', options?.departments)} placeholder="Bütün şöbələr" />
          <Select label="Vəzifə" value={draft.job_role} onChange={(v) => setDraft({ ...draft, job_role: v })} options={opts('JobRole', options?.job_roles)} placeholder="Bütün vəzifələr" />
          <Select label="Cins" value={draft.gender} onChange={(v) => setDraft({ ...draft, gender: v })} options={opts('Gender', options?.genders)} placeholder="Hamısı" />
          <Input label="Yaş (min)" type="number" min={16} max={80} placeholder={String(ageLo)} value={draft.age_min} onChange={(e) => setDraft({ ...draft, age_min: e.target.value })} />
          <Input label="Yaş (maks)" type="number" min={16} max={80} placeholder={String(ageHi)} value={draft.age_max} onChange={(e) => setDraft({ ...draft, age_max: e.target.value })} />
          <div className="flex gap-2">
            <Button type="submit" icon={Filter}>Tətbiq et</Button>
            <Button type="button" variant="ghost" icon={RotateCcw} onClick={() => { setDraft(EMPTY); setFilters(EMPTY) }} aria-label="Sıfırla" />
          </div>
        </form>
      </Card>

      <ErrorAlert message={error} onRetry={reload} />
      {loading && !data && <Loading />}
      {data && (
        <div className={loading ? 'opacity-60 transition-opacity' : ''}>
          {data.count === 0 ? (
            <Card className="p-10 text-center text-sm text-ink-2">Seçilmiş filtrlərə uyğun işçi tapılmadı.</Card>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard label="Seçilmiş işçilər" value={fmtNum(data.count)} hint={`${fmtNum(data.kpis.left_employees)} nəfər ayrılıb`} />
                <KpiCard label="Ayrılma faizi" value={fmtPct(data.kpis.attrition_rate)} tone="warn" />
                <KpiCard label="Orta aylıq gəlir" value={fmtMoney(data.kpis.avg_monthly_income)} tone="good" />
                <KpiCard label="Əlavə iş saatı payı" value={fmtPct(data.kpis.overtime_rate)} hint={`Yüksək riskli fəal: ${data.kpis.high_risk_active}`} tone="danger" />
              </div>

              {/* İnteraktiv: istənilən ölçünü seçmək */}
              <Card className="mt-6">
                <CardHeader
                  title="Dinamik müqayisə"
                  subtitle="Ölçünü və göstəricini seçin"
                  action={
                    <div className="flex flex-wrap gap-2">
                      <Select value={dimension} onChange={setDimension} options={dimensions.map((d) => ({ value: d.key, label: d.label }))} className="w-48" />
                      <Select value={metric} onChange={setMetric} options={[{ value: 'rate', label: 'Ayrılma faizi' }, { value: 'count', label: 'İşçi sayı' }]} className="w-40" />
                    </div>
                  }
                />
                <div className="px-2 pb-4">
                  {metric === 'rate' ? (
                    <RateBarChart data={data[dim.key] ?? []} nameFormatter={fmtName(dim.feature)} />
                  ) : (
                    <StackedCountChart data={data[dim.key] ?? []} nameFormatter={(n) => String(fmtName(dim.feature)(n)).slice(0, 14)} height={300} />
                  )}
                </div>
              </Card>

              <div className="mt-6 grid gap-6 xl:grid-cols-2">
                <Card>
                  <CardHeader title="Yaş və gəlir" subtitle="Hər nöqtə bir işçidir (maks. 600 nümunə)" />
                  <div className="px-2">
                    <ResponsiveContainer width="100%" height={300}>
                      <ScatterChart margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
                        <CartesianGrid stroke={CHART.grid} />
                        <XAxis type="number" dataKey="age" name="Yaş" {...axisProps} domain={['dataMin - 2', 'dataMax + 2']} />
                        <YAxis type="number" dataKey="income" name="Gəlir" {...axisProps} width={56} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}K` : v)} />
                        <ZAxis range={[36, 36]} />
                        <Tooltip content={<ScatterTip />} />
                        <Scatter name="Qalan" data={scatter.stayed} fill={CHART.stayed} fillOpacity={0.55} />
                        <Scatter name="Ayrılan" data={scatter.left} fill={CHART.left} fillOpacity={0.9} stroke={CHART.gap} strokeWidth={1} />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                  <Legend items={[{ label: 'Qalan', color: CHART.stayed }, { label: 'Ayrılan', color: CHART.left }]} />
                  <div className="h-4" />
                </Card>
                {[
                  ['by_income_band', 'Gəlir diapazonu üzrə ayrılma', `Aylıq gəlir (${currencySymbol()}), kvintillər`, null, 300],
                  ['by_tenure', 'Şirkətdə staj üzrə ayrılma', null, null],
                  ['by_job_satisfaction', 'İşdən məmnunluq üzrə ayrılma', '1 — aşağı, 4 — çox yüksək', 'JobSatisfaction'],
                  ['by_marital_status', 'Ailə vəziyyəti üzrə ayrılma', null, 'MaritalStatus'],
                  ['by_work_life_balance', 'İş-həyat balansı üzrə ayrılma', null, 'WorkLifeBalance'],
                  ['by_job_level', 'Vəzifə səviyyəsi üzrə ayrılma', '1 — başlanğıc, 5 — rəhbər', null],
                ]
                  .filter(([key]) => data[key]?.length > 0)
                  .map(([key, title, subtitle, feature, height]) => (
                    <Card key={key}>
                      <CardHeader title={title} subtitle={subtitle} />
                      <div className="px-2 pb-4">
                        <RateBarChart data={data[key]} nameFormatter={fmtName(feature)} height={height} />
                      </div>
                    </Card>
                  ))}
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}
