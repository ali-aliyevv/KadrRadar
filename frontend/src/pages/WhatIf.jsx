/**
 * What-if simulyatoru: HR-ın idarə edə biləcəyi parametrləri dəyiş — risk və maliyyə təsiri canlı yenilənir.
 * Yalnız şirkətin modelində olan parametrlər göstərilir; diapazonlar şirkətin öz datasından götürülür.
 */
import { ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, RotateCcw, Save, Wallet, XOctagon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import api, { errorMessage } from '../api/client'
import EmployeePicker from '../components/EmployeePicker'
import { Recommendations, RiskGauge, ShapChart } from '../components/PredictionViews'
import { Button, Card, CardHeader, ErrorAlert, Loading, NoModelState, PageHeader, RiskBadge } from '../components/ui'
import { useMeta } from '../hooks/useApi'
import { VALUE_LABELS, fmtMoney, valueLabel } from '../lib/labels'

// HR-ın təsir edə biləcəyi (idarə olunan) parametrlər. `fromData` — diapazon şirkətin datasından.
const CONTROLS = [
  { name: 'OverTime', type: 'toggle' },
  { name: 'MonthlyIncome', type: 'range', min: 300, max: 20000, step: 50, fmt: fmtMoney, fromData: true },
  { name: 'PercentSalaryHike', type: 'range', min: 0, max: 30, step: 1, fmt: (v) => `${v}%`, fromData: true },
  { name: 'StockOptionLevel', type: 'range', min: 0, max: 3, step: 1 },
  { name: 'JobLevel', type: 'range', min: 1, max: 5, step: 1 },
  { name: 'JobSatisfaction', type: 'range', min: 1, max: 4, step: 1 },
  { name: 'EnvironmentSatisfaction', type: 'range', min: 1, max: 4, step: 1 },
  { name: 'WorkLifeBalance', type: 'range', min: 1, max: 4, step: 1 },
  { name: 'JobInvolvement', type: 'range', min: 1, max: 4, step: 1 },
  { name: 'RelationshipSatisfaction', type: 'range', min: 1, max: 4, step: 1 },
  { name: 'YearsSinceLastPromotion', type: 'range', min: 0, max: 15, step: 1, fmt: (v) => `${v} il`, capBy: 'YearsAtCompany' },
  { name: 'TrainingTimesLastYear', type: 'range', min: 0, max: 6, step: 1 },
  { name: 'DistanceFromHome', type: 'range', min: 0, max: 30, step: 1, fmt: (v) => `${v} km`, fromData: true },
  { name: 'BusinessTravel', type: 'select' },
]

/** Kontrolun diapazonunu şirkətin datasına uyğunlaşdırır (məs. maaş: 400–6000 ₼). */
function resolveControl(c, f) {
  if (!c.fromData || f?.data_min === undefined) return c
  const span = f.data_max - f.data_min
  const step = c.name === 'MonthlyIncome' ? (span > 20000 ? 100 : span > 5000 ? 50 : 10) : c.step
  const pad = c.name === 'MonthlyIncome' ? Math.round(span * 0.25) : 0 // maaş artımı üçün yuxarıda ehtiyat
  return {
    ...c,
    step,
    min: Math.floor(f.data_min / step) * step,
    max: Math.ceil((f.data_max + pad) / step) * step,
  }
}

const show = (c, v) => (v === null || v === undefined ? '—' : String(c.fmt ? c.fmt(v) : valueLabel(c.name, v)))

function Control({ c, label, value, base, maxCap, onChange }) {
  const changed = value !== base
  const display = show(c, value)
  return (
    <div className={`rounded-lg border p-3 transition-colors ${changed ? 'border-brand-500/40 bg-brand-50/50' : 'border-line'}`}>
      <div className="mb-2 flex items-center justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular text-right text-xs">
          <span className="font-semibold text-ink">{display}</span>
          {changed && <span className="ml-1 text-ink-2">(əvvəl: {show(c, base)})</span>}
        </span>
      </div>
      {c.type === 'toggle' ? (
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-xs">
          {['No', 'Yes'].map((v) => (
            <button key={v} type="button" onClick={() => onChange(v)} className={`rounded-md py-1.5 font-medium ${value === v ? 'bg-white shadow-sm' : 'text-ink-2'}`}>
              {VALUE_LABELS.OverTime[v]}
            </button>
          ))}
        </div>
      ) : c.type === 'select' ? (
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} className="h-9 w-full rounded-lg border border-line bg-white px-2 text-sm">
          <option value="">—</option>
          {Object.entries(VALUE_LABELS[c.name]).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      ) : (
        <input
          type="range"
          min={c.min}
          max={Math.max(c.min, Math.min(c.max, maxCap ?? c.max))}
          step={c.step}
          value={value ?? c.min}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      )}
    </div>
  )
}

/** Ssenarinin maliyyə təsiri: gözlənilən itki, qənaət, tədbirin xərci və xalis fayda (12 ay). */
function FinancialPanel({ fin }) {
  const good = fin.net_benefit >= 0
  const hasCost = fin.annual_intervention_cost > 0
  const roi = hasCost ? fin.expected_saving / fin.annual_intervention_cost : null
  const Row = ({ label, value, strong, hint }) => (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="text-sm text-ink-2">
        {label}
        {hint && <span className="block text-[11px]">{hint}</span>}
      </span>
      <span className={`tabular text-right ${strong ? 'text-base font-semibold text-ink' : 'text-sm font-medium'}`}>{value}</span>
    </div>
  )
  return (
    <Card className="mt-6">
      <CardHeader
        title="Maliyyə təsiri"
        subtitle="Gözlənilən itki = ayrılma ehtimalı × işçini əvəzləmə xərci · 12 aylıq üfüq"
        action={<Wallet size={18} className="text-ink-2" aria-hidden />}
      />
      <div className="grid gap-x-8 px-5 pb-5 md:grid-cols-2">
        <div className="divide-y divide-line">
          <Row label="İşçini əvəzləmə xərci" value={fmtMoney(fin.replacement_cost)} hint="axtarış, adaptasiya, itirilmiş məhsuldarlıq" />
          <Row label="Gözlənilən itki — hazırda" value={fmtMoney(fin.expected_loss_before)} />
          <Row label="Gözlənilən itki — ssenaridə" value={fmtMoney(fin.expected_loss_after)} />
        </div>
        <div className="divide-y divide-line">
          <Row label="Riskin azalmasından qənaət" value={fmtMoney(fin.expected_saving)} />
          <Row label="Tədbirin illik xərci" value={fmtMoney(fin.annual_intervention_cost)} hint={hasCost ? 'maaş artımı × 12 ay' : 'maaş dəyişməyib'} />
          <Row label="Xalis fayda" value={fmtMoney(fin.net_benefit)} strong />
        </div>
      </div>
      <div className={`mx-5 mb-5 flex items-start gap-2 rounded-lg px-4 py-3 text-sm ${good ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-900'}`}>
        {good ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden /> : <XOctagon size={16} className="mt-0.5 shrink-0" aria-hidden />}
        <span>
          {good ? 'Sərfəli tədbir' : 'Bu formada sərfəli deyil'}
          {roi !== null && ` — hər xərclənən 1 vahid ${roi.toFixed(1).replace('.', ',')} vahid itkinin qarşısını alır`}
          {!hasCost && fin.expected_saving > 0 && ' — maaş artımı tələb etmədən riski azaldır'}
          .
        </span>
      </div>
    </Card>
  )
}

export default function WhatIf() {
  const { meta, error: metaError } = useMeta()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const [base, setBase] = useState(null)
  const [employee, setEmployee] = useState(null)
  const [scenario, setScenario] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(null)
  const reqId = useRef(0)
  const empId = params.get('employee')

  // Baza profil: URL-dəki işçi → Predict səhifəsindən ötürülən dəyərlər → default
  useEffect(() => {
    if (!meta) return
    if (empId) {
      api.get(`/employees/${empId}`)
        .then(({ data }) => {
          const profile = Object.fromEntries(Object.keys(meta.default).map((k) => [k, data[k]]))
          setEmployee(data)
          setBase(profile)
          setScenario(profile)
        })
        .catch((err) => setError(errorMessage(err)))
    } else {
      const profile = location.state?.values ?? meta.default
      setEmployee(null)
      setBase({ ...profile })
      setScenario({ ...profile })
    }
  }, [meta, empId, location.state])

  const changes = useMemo(() => {
    if (!base || !scenario) return {}
    return Object.fromEntries(Object.entries(scenario).filter(([k, v]) => base[k] !== v))
  }, [base, scenario])

  // Canlı yeniləmə: dəyişiklikdən 250 ms sonra sorğu göndərilir
  useEffect(() => {
    if (!base) return
    const id = ++reqId.current
    const t = setTimeout(async () => {
      setBusy(true)
      try {
        const { data } = await api.post('/whatif', { base, changes })
        if (id === reqId.current) {
          setResult(data)
          setError(null)
        }
      } catch (err) {
        if (id === reqId.current) setError(errorMessage(err))
      } finally {
        if (id === reqId.current) setBusy(false)
      }
    }, 250)
    return () => clearTimeout(t)
  }, [base, changes])

  async function saveScenario() {
    try {
      const { data } = await api.post('/whatif', { base, changes, save: true, employee_id: employee?.id ?? null })
      setSaved(data.modified.history_id)
      setTimeout(() => setSaved(null), 3000)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  if (metaError) return <ErrorAlert message={metaError} />
  if (meta && !meta.has_model)
    return (
      <>
        <PageHeader title="Ssenari simulyatoru" subtitle="HR qərarlarının ayrılma riskinə və xərcə təsiri" />
        <NoModelState />
      </>
    )
  if (!meta || !scenario) return error ? <ErrorAlert message={error} /> : <Loading />

  const labelOf = Object.fromEntries(meta.features.map((f) => [f.name, f.label]))
  const featureOf = Object.fromEntries(meta.features.map((f) => [f.name, f]))
  const controls = CONTROLS.filter((c) => featureOf[c.name]?.in_model).map((c) => resolveControl(c, featureOf[c.name]))
  const fin = result?.financial
  const delta = result?.delta ?? 0
  const DeltaIcon = delta < -0.001 ? ArrowDownRight : delta > 0.001 ? ArrowUpRight : ArrowRight

  return (
    <>
      <PageHeader
        title="Ssenari simulyatoru"
        subtitle="HR qərarlarının (maaş, əlavə iş, yüksəliş və s.) ayrılma riskinə təsirini sınaqdan keçirin"
        actions={
          <>
            <Button variant="secondary" icon={RotateCcw} onClick={() => setScenario({ ...base })} disabled={!Object.keys(changes).length}>Sıfırla</Button>
            <Button icon={Save} onClick={saveScenario} disabled={!result}>{saved ? 'Yadda saxlanıldı ✓' : 'Ssenarini saxla'}</Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card>
          <CardHeader title="Parametrlər" subtitle={employee ? `Baza profil: ${employee.full_name}` : 'Baza profil: tipik işçi (median dəyərlər)'} />
          <div className="space-y-3 px-5 pb-5">
            <EmployeePicker onSelect={(e) => setParams({ employee: e.id })} placeholder="Simulyasiya üçün işçi seçin..." />
            <div className="grid gap-3 sm:grid-cols-2">
              {controls.length === 0 && (
                <p className="text-sm text-ink-2 sm:col-span-2">Modelinizdə HR-ın idarə edə biləcəyi parametr yoxdur. Datanıza maaş, əlavə iş, məmnunluq kimi sahələr əlavə edin.</p>
              )}
              {controls.map((c) => (
                <Control
                  key={c.name}
                  c={c}
                  label={labelOf[c.name]}
                  value={scenario[c.name]}
                  base={base[c.name]}
                  maxCap={c.capBy ? scenario[c.capBy] : undefined}
                  onChange={(v) => setScenario((s) => ({ ...s, [c.name]: v }))}
                />
              ))}
            </div>
          </div>
        </Card>

        <div className="space-y-6">
          <ErrorAlert message={error} />
          {result && (
            <div className={busy ? 'opacity-70 transition-opacity' : 'transition-opacity'}>
              <Card className="p-5">
                <div className="grid items-center gap-4 md:grid-cols-[1fr_auto_1fr]">
                  <div className="text-center">
                    <p className="mb-2 text-xs font-medium text-ink-2 uppercase">Hazırkı vəziyyət</p>
                    <p className="tabular text-3xl font-semibold">{(result.original.probability * 100).toFixed(1)}%</p>
                    <div className="mt-2"><RiskBadge level={result.original.risk_level} /></div>
                  </div>
                  <div className="flex flex-col items-center">
                    <DeltaIcon size={28} className={delta < 0 ? 'text-green-700' : delta > 0 ? 'text-red-700' : 'text-ink-2'} />
                    <p className={`tabular text-sm font-semibold ${delta < 0 ? 'text-green-700' : delta > 0 ? 'text-red-700' : 'text-ink-2'}`}>
                      {delta > 0 ? '+' : ''}{(delta * 100).toFixed(1)} faiz bəndi
                    </p>
                  </div>
                  <RiskGauge probability={result.modified.probability} level={result.modified.risk_level} thresholds={meta.risk_thresholds} />
                </div>
                {result.changed_features.length > 0 && (
                  <div className="mt-4 border-t border-line pt-3 text-xs text-ink-2">
                    Dəyişdirilən: {result.changed_features.map((f) => labelOf[f]).join(', ')}
                  </div>
                )}
              </Card>

              {fin?.replacement_cost != null && <FinancialPanel fin={fin} />}

              <Card className="mt-6">
                <CardHeader title="HR tövsiyələri" subtitle="Ssenaridəki profil üçün qalan risk faktorlarına əsasən" />
                <div className="px-5 pb-5"><Recommendations items={result.modified.recommendations} /></div>
              </Card>

              <Card className="mt-6 pb-4">
                <CardHeader title="Ssenari üzrə SHAP faktorları" />
                <div className="px-2"><ShapChart explanation={result.modified.explanation} max={8} /></div>
              </Card>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
