/**
 * Model və versiyalar: aktiv modelin xülasəsi, model kartı, yenidən öyrətmə, versiya tarixçəsi (rollback),
 * metriklər, ROC/PR əyriləri, confusion matrix, feature importance və qlobal SHAP.
 */
import {
  AlertTriangle, Award, CheckCircle2, History as HistoryIcon, Info, Loader2, Lock, RefreshCw, RotateCcw,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import api, { errorMessage } from '../api/client'
import {
  ApiError, Button, Card, CardHeader, ChartTooltip, ErrorAlert, Legend, Loading, Modal, PageHeader, ProgressBar, Select,
} from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useTraining } from '../context/TrainingContext'
import { useApi } from '../hooks/useApi'
import { CHART, MODEL_COLORS, axisProps, explainerLabel, modelLabel } from '../lib/colors'
import { fmtDate, fmtNum, fmtPct } from '../lib/labels'

const METRICS = [
  ['accuracy', 'Düzgünlük'],
  ['precision', 'Dəqiqlik'],
  ['recall', 'Əhatə'],
  ['f1', 'F1 balı'],
  ['roc_auc', 'ROC-AUC'],
  ['pr_auc', 'PR-AUC'],
]
const SOURCE_LABEL = { csv: 'IBM datası', database: 'Şirkət datası', bootstrap: 'İlkin' }
const CARD_ICON = {
  ok: { icon: CheckCircle2, cls: 'text-green-800 bg-green-50 border-green-200' },
  info: { icon: Info, cls: 'text-ink bg-slate-50 border-line' },
  warning: { icon: AlertTriangle, cls: 'text-amber-900 bg-amber-50 border-amber-200' },
}
const fix = (v, d = 3) => (v === null || v === undefined ? '—' : Number(v).toFixed(d))

function ConfusionMatrix({ name, cm }) {
  const [[tn, fp], [fn, tp]] = cm
  const max = Math.max(tn, fp, fn, tp) || 1
  const cell = (v, label, correct) => (
    <div
      className="flex flex-col items-center justify-center rounded-md p-2 text-center"
      style={{ background: correct ? `rgba(37,125,224,${0.12 + 0.6 * (v / max)})` : `rgba(244,114,48,${0.1 + 0.5 * (v / max)})` }}
    >
      <span className="tabular text-lg font-semibold">{v}</span>
      <span className="text-[10px] text-ink-2">{label}</span>
    </div>
  )
  return (
    <div>
      <p className="mb-2 text-sm font-medium">{name}</p>
      <div className="grid grid-cols-[auto_1fr_1fr] gap-1 text-[11px]">
        <span />
        <span className="text-center text-ink-2">Proqnoz: Qalır</span>
        <span className="text-center text-ink-2">Proqnoz: Ayrılır</span>
        <span className="flex items-center pr-1 text-ink-2">Faktiki: Qalıb</span>
        {cell(tn, 'Doğru: qalır', true)}
        {cell(fp, 'Yalançı həyəcan', false)}
        <span className="flex items-center pr-1 text-ink-2">Faktiki: Ayrılıb</span>
        {cell(fn, 'Buraxılmış', false)}
        {cell(tp, 'Doğru: ayrılır', true)}
      </div>
    </div>
  )
}

/** Yenidən öyrətmə — hamıya görünür, yalnız admin başlada bilər. */
function RetrainCard({ labeledCount }) {
  const { isAdmin, organization } = useAuth()
  const { status, running, track } = useTraining()
  const [source, setSource] = useState('database')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState(null)

  async function start() {
    setConfirm(false)
    setError(null)
    try {
      const { data } = await api.post('/models/retrain', { source })
      track(data)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const sources = [{ value: 'database', label: `Şirkət datası (${fmtNum(labeledCount)} etiketli işçi)` }]
  if (organization?.is_demo) sources.push({ value: 'csv', label: 'Orijinal IBM CSV faylı' })

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-center gap-2">
        <RefreshCw size={18} className="text-brand-600" aria-hidden />
        <p className="font-semibold">Yenidən öyrət</p>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink-2">
        Yeni data əlavə olunduqda modeli yeniləyin. 4 alqoritm yenidən müqayisə olunur, ən yaxşısı yeni versiya kimi
        aktivləşir və bütün işçilərin riski yenidən hesablanır. Köhnə versiyalar saxlanılır.
      </p>
      <div className="mt-4 space-y-3">
        <Select value={source} onChange={setSource} options={sources} className={!isAdmin ? 'pointer-events-none opacity-60' : ''} />
        {isAdmin ? (
          <Button icon={RefreshCw} className="w-full" onClick={() => setConfirm(true)} disabled={running}>
            {running ? 'Öyrədilir…' : 'Modeli yenidən öyrət'}
          </Button>
        ) : (
          <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-ink-2">
            <Lock size={14} className="mt-0.5 shrink-0" aria-hidden /> Yenidən öyrətmə yalnız şirkət admini üçündür.
          </div>
        )}
      </div>
      {running && (
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs">
            <span className="inline-flex items-center gap-1.5">
              <Loader2 size={13} className="animate-spin" /> {status.stage}
            </span>
            <span className="tabular">{status.progress}%</span>
          </div>
          <ProgressBar value={status.progress} />
        </div>
      )}
      {!running && status?.state === 'completed' && status.finished_at && (
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-green-800">
          <CheckCircle2 size={13} aria-hidden /> Son öyrətmə: {fmtDate(status.finished_at)} · v{status.version}
        </p>
      )}
      {status?.state === 'failed' && (
        <div className="mt-3">
          <ErrorAlert message={`Öyrətmə uğursuz oldu: ${status.error}`} />
        </div>
      )}
      {error && (
        <div className="mt-3">
          <ErrorAlert message={error} />
        </div>
      )}

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Yenidən öyrətməni təsdiqləyin">
        <p className="text-sm">
          Yeni model versiyası yaradılacaq və avtomatik aktivləşəcək. Nəticə bəyənilməsə, versiyalar cədvəlindən əvvəlkinə qayıtmaq olar.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(false)}>
            Ləğv et
          </Button>
          <Button onClick={start}>Başlat</Button>
        </div>
      </Modal>
    </Card>
  )
}

function Versions({ versions, onActivated }) {
  const { isAdmin } = useAuth()
  const { running, notifyModelChanged } = useTraining()
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  async function activate(v) {
    setBusy(v.id)
    setError(null)
    try {
      await api.post(`/models/versions/${v.id}/activate`)
      notifyModelChanged()
      onActivated()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card className="mt-6">
      <CardHeader
        title="Model versiyaları"
        subtitle="Hər öyrətmə yeni versiya yaradır. Yeni versiya pis nəticə versə, əvvəlkini bir kliklə bərpa edin."
        action={<HistoryIcon size={18} className="text-ink-2" aria-hidden />}
      />
      {error && (
        <div className="px-5 pb-3">
          <ErrorAlert message={error} />
        </div>
      )}
      <div className="overflow-x-auto pb-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-line bg-slate-50 text-left text-xs text-ink-2">
              <th className="px-5 py-2.5 font-medium">Versiya</th>
              <th className="px-3 py-2.5 font-medium">Alqoritm</th>
              <th className="px-3 py-2.5 text-right font-medium">ROC-AUC</th>
              <th className="px-3 py-2.5 text-right font-medium">PR-AUC</th>
              <th className="px-3 py-2.5 text-right font-medium">F1</th>
              <th className="px-3 py-2.5 text-right font-medium">Nümunə</th>
              <th className="px-3 py-2.5 text-right font-medium">Xüsusiyyət</th>
              <th className="px-3 py-2.5 font-medium">Mənbə</th>
              <th className="px-3 py-2.5 font-medium">Tarix</th>
              <th className="px-5 py-2.5 text-right font-medium">Vəziyyət</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {versions.map((v, i) => {
              const prev = versions[i + 1]
              const delta = prev ? v.roc_auc - prev.roc_auc : null
              return (
                <tr key={v.id} className={v.is_active ? 'bg-brand-50/60' : ''}>
                  <td className="px-5 py-2.5 font-semibold">v{v.version}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: MODEL_COLORS[v.best_model] }} />
                    {modelLabel(v.best_model)}
                  </td>
                  <td className="tabular px-3 py-2.5 text-right">
                    {fix(v.roc_auc)}
                    {delta !== null && Math.abs(delta) >= 0.001 && (
                      <span className={`ml-1 text-xs ${delta > 0 ? 'text-green-700' : 'text-red-700'}`}>
                        {delta > 0 ? '▲' : '▼'}
                        {Math.abs(delta).toFixed(3)}
                      </span>
                    )}
                  </td>
                  <td className="tabular px-3 py-2.5 text-right">{fix(v.pr_auc)}</td>
                  <td className="tabular px-3 py-2.5 text-right">{fix(v.f1)}</td>
                  <td className="tabular px-3 py-2.5 text-right">{fmtNum(v.n_samples)}</td>
                  <td className="tabular px-3 py-2.5 text-right">{v.n_features}</td>
                  <td className="px-3 py-2.5 text-ink-2">{SOURCE_LABEL[v.data_source] ?? v.data_source}</td>
                  <td className="px-3 py-2.5 text-xs whitespace-nowrap text-ink-2">
                    {fmtDate(v.created_at)} · {v.created_by === 'system' ? 'sistem' : v.created_by}
                  </td>
                  <td className="px-5 py-2.5 text-right">
                    {v.is_active ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-500 px-2 py-0.5 text-[11px] text-white">
                        <CheckCircle2 size={11} aria-hidden /> Aktiv
                      </span>
                    ) : isAdmin ? (
                      <Button size="sm" variant="secondary" icon={RotateCcw} loading={busy === v.id} disabled={running || Boolean(busy)} onClick={() => activate(v)}>
                        Aktivləşdir
                      </Button>
                    ) : (
                      <span className="text-xs text-ink-2">Arxiv</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

/** Model yoxdur: data varsa admin buradan da öyrətməyə başlaya bilər. */
function NoModel({ error, code, onRetry }) {
  const summary = useApi(code === 'no_model' ? '/data/summary' : null)
  const labeled = summary.data?.labeled ?? 0
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="xl:col-span-2">
        <ApiError error={error} code={code} onRetry={onRetry} />
      </div>
      {code === 'no_model' && summary.data?.can_train && <RetrainCard labeledCount={labeled} />}
    </div>
  )
}

export default function Models() {
  const { modelRevision } = useTraining()
  const { data, loading, error, code, reload } = useApi('/models')
  const versions = useApi('/models/versions')
  const [fiModel, setFiModel] = useState(null)

  const reloadModels = reload
  const reloadVersions = versions.reload
  useEffect(() => {
    if (modelRevision) {
      reloadModels()
      reloadVersions()
    }
  }, [modelRevision, reloadModels, reloadVersions])

  if (loading && !data) return <Loading />
  if (error)
    return (
      <>
        <PageHeader title="Model və versiyalar" subtitle="Şirkətinizə xüsusi öyrədilmiş proqnoz modeli" />
        <NoModel error={error} code={code} onRetry={reload} />
      </>
    )

  const names = Object.keys(data.models)
  const best = data.best_model
  const bestTest = data.models[best].test
  const selected = fiModel && data.models[fiModel] ? fiModel : best
  const metricBars = METRICS.map(([key, label]) => ({
    metric: label,
    ...Object.fromEntries(names.map((n) => [n, data.models[n].test[key]])),
  }))
  const legendItems = names.map((n) => ({ label: modelLabel(n), color: MODEL_COLORS[n] }))
  const cls = data.class_distribution ?? {}
  const positiveRate = cls.left && (cls.left + cls.stayed) ? cls.left / (cls.left + cls.stayed) : null

  return (
    <>
      <PageHeader
        title="Model və versiyalar"
        subtitle={`v${data.version ?? '—'} · ${fmtNum(data.n_samples)} nümunə (öyrətmə ${fmtNum(data.n_train)} / test ${fmtNum(data.n_test)}) · SMOTE balanslaşdırma · ${data.cv_folds} qatlı çarpaz yoxlama · ${data.features?.length} xüsusiyyət · ${fmtDate(data.trained_at)}`}
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center gap-2">
            <Award size={18} className="text-brand-600" aria-hidden />
            <p className="font-semibold">Aktiv model: {modelLabel(best)}</p>
          </div>
          <p className="mt-1 text-xs text-ink-2">Çarpaz yoxlamada ROC-AUC-a görə avtomatik seçilib (bərabərlikdə PR-AUC)</p>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            {[
              ['ROC-AUC (test)', fix(bestTest.roc_auc)],
              ['PR-AUC (test)', fix(bestTest.pr_auc)],
              ['Əhatə (hədd 0,5)', fmtPct(bestTest.recall, 0)],
              ['Dəqiqlik (hədd 0,5)', fmtPct(bestTest.precision, 0)],
            ].map(([l, v]) => (
              <div key={l} className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-[11px] text-ink-2">{l}</dt>
                <dd className="tabular text-lg font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 rounded-lg border border-line px-3 py-2.5 text-xs leading-relaxed text-ink-2">
            <span className="font-medium text-ink">Optimal hədd: {fix(bestTest.best_threshold, 2)}</span> — F1-i maksimallaşdıran ehtimal
            həddi (F1 = {fix(bestTest.best_threshold_f1)}). PR-AUC-un təsadüfi səviyyəsi ayrılma faizinə bərabərdir:{' '}
            <span className="tabular">{fmtPct(positiveRate)}</span>.
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2">
            <Info size={18} className="text-brand-600" aria-hidden />
            <p className="font-semibold">Model kartı</p>
          </div>
          <p className="mt-1 text-xs text-ink-2">Modelin məhdudiyyətləri və etibarlılığı haqqında avtomatik qeydlər</p>
          <ul className="mt-4 space-y-2">
            {(data.model_card ?? []).map((w) => {
              const c = CARD_ICON[w.level] ?? CARD_ICON.info
              return (
                <li key={w.text} className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed ${c.cls}`}>
                  <c.icon size={14} className="mt-0.5 shrink-0" aria-hidden /> {w.text}
                </li>
              )
            })}
          </ul>
          <dl className="mt-4 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-ink-2">Sinif balansı (qalan / ayrılan)</dt>
              <dd className="tabular font-medium">
                {fmtNum(cls.stayed)} / {fmtNum(cls.left)}
              </dd>
            </div>
            {data.risk_scoring === 'out_of_fold' && (
              <div className="flex justify-between gap-3">
                <dt className="text-ink-2" title="Mövcud işçilərin riski həmin işçini öyrətmədə görməyən modeldən alınır — əzbərləmə (overfitting) effekti olmadan">
                  İşçi riskləri: çarpaz proqnoz (ROC-AUC)
                </dt>
                <dd className="tabular font-medium">{fix(data.oof_roc_auc)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-ink-2">SHAP izahedicisi</dt>
              <dd className="font-medium">{explainerLabel(data.shap_explainer)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-2">Öyrətmə müddəti</dt>
              <dd className="tabular font-medium">{data.training_duration_sec}s</dd>
            </div>
          </dl>
        </Card>

        <RetrainCard labeledCount={(cls.stayed ?? 0) + (cls.left ?? 0)} />
      </div>

      {versions.data?.length > 0 && <Versions versions={versions.data} onActivated={() => versions.reload()} />}

      <Card className="mt-6">
        <CardHeader title="Alqoritmlərin müqayisəsi" subtitle="Test dəsti (20%) və çarpaz yoxlama (orta ± std. sapma). Seçim meyarı: çarpaz yoxlamada ROC-AUC" />
        <div className="overflow-x-auto pb-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-line bg-slate-50 text-left text-xs text-ink-2">
                <th className="px-5 py-3 font-medium">Model</th>
                {METRICS.map(([k, l]) => (
                  <th key={k} className="px-4 py-3 text-right font-medium">
                    {l}
                  </th>
                ))}
                <th className="px-4 py-3 text-right font-medium">Çarpaz yoxlama ROC-AUC</th>
                <th className="px-4 py-3 text-right font-medium">Çarpaz yoxlama F1</th>
                <th className="px-5 py-3 text-right font-medium">Müddət</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {names.map((n) => {
                const m = data.models[n]
                const isBest = n === best
                return (
                  <tr key={n} className={isBest ? 'bg-brand-50/60' : ''}>
                    <td className="px-5 py-3 font-medium whitespace-nowrap">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: MODEL_COLORS[n] }} />
                      {modelLabel(n)}
                      {isBest && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-brand-500 px-2 py-0.5 text-[11px] text-white">
                          <Award size={11} /> Ən yaxşı
                        </span>
                      )}
                    </td>
                    {METRICS.map(([k]) => (
                      <td key={k} className="tabular px-4 py-3 text-right">
                        {fix(m.test[k])}
                      </td>
                    ))}
                    <td className="tabular px-4 py-3 text-right font-medium">
                      {fix(m.cv.roc_auc.mean)} <span className="text-xs font-normal text-ink-2">± {fix(m.cv.roc_auc.std)}</span>
                    </td>
                    <td className="tabular px-4 py-3 text-right">
                      {fix(m.cv.f1.mean)} <span className="text-xs text-ink-2">± {fix(m.cv.f1.std)}</span>
                    </td>
                    <td className="tabular px-5 py-3 text-right text-ink-2">{m.training_time_sec}s</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="pb-4">
          <CardHeader title="ROC əyriləri" subtitle="Test dəsti üzrə; diaqonal — təsadüfi təxmin" />
          <div className="px-2">
            <ResponsiveContainer width="100%" height={320}>
              <LineChart margin={{ top: 8, right: 20, left: 0, bottom: 16 }}>
                <CartesianGrid stroke={CHART.grid} />
                <XAxis type="number" dataKey="fpr" domain={[0, 1]} {...axisProps} label={{ value: 'Yalançı həyəcan payı (FPR)', position: 'insideBottom', offset: -8, fill: CHART.axis, fontSize: 12 }} />
                <YAxis type="number" dataKey="tpr" domain={[0, 1]} {...axisProps} width={44} label={{ value: 'Tapılma payı (TPR)', angle: -90, position: 'insideLeft', fill: CHART.axis, fontSize: 12 }} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke={CHART.axis} strokeDasharray="4 4" />
                <Tooltip content={<ChartTooltip formatter={(v) => v.toFixed(3)} labelFormatter={(l) => `FPR ${Number(l).toFixed(3)}`} />} />
                {names.map((n) => (
                  <Line key={n} data={data.models[n].test.roc_curve} dataKey="tpr" name={modelLabel(n)} stroke={MODEL_COLORS[n]} strokeWidth={2} dot={false} type="stepAfter" isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <Legend items={names.map((n) => ({ label: `${modelLabel(n)} · AUC ${fix(data.models[n].test.roc_auc)}`, color: MODEL_COLORS[n], line: true }))} />
        </Card>

        <Card className="pb-4">
          <CardHeader
            title="Dəqiqlik–əhatə (PR) əyriləri"
            subtitle="Balanssız datada ROC-dan daha informativdir; qırıq xətt — təsadüfi səviyyə (ayrılma faizi)"
          />
          <div className="px-2">
            <ResponsiveContainer width="100%" height={320}>
              <LineChart margin={{ top: 8, right: 20, left: 0, bottom: 16 }}>
                <CartesianGrid stroke={CHART.grid} />
                <XAxis type="number" dataKey="recall" domain={[0, 1]} {...axisProps} label={{ value: 'Əhatə', position: 'insideBottom', offset: -8, fill: CHART.axis, fontSize: 12 }} />
                <YAxis type="number" dataKey="precision" domain={[0, 1]} {...axisProps} width={44} label={{ value: 'Dəqiqlik', angle: -90, position: 'insideLeft', fill: CHART.axis, fontSize: 12 }} />
                {positiveRate && <ReferenceLine y={positiveRate} stroke={CHART.axis} strokeDasharray="4 4" />}
                <Tooltip content={<ChartTooltip formatter={(v) => v.toFixed(3)} labelFormatter={(l) => `Əhatə ${Number(l).toFixed(3)}`} />} />
                {names.map((n) => (
                  <Line key={n} data={data.models[n].test.pr_curve} dataKey="precision" name={modelLabel(n)} stroke={MODEL_COLORS[n]} strokeWidth={2} dot={false} type="linear" isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <Legend items={names.map((n) => ({ label: `${modelLabel(n)} · AP ${fix(data.models[n].test.pr_auc)}`, color: MODEL_COLORS[n], line: true }))} />
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="pb-4">
          <CardHeader title="Metriklərin müqayisəsi" subtitle="Test dəsti" />
          <div className="px-2">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={metricBars} margin={{ top: 8, right: 16, left: 0, bottom: 4 }} barGap={2}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="metric" {...axisProps} />
                <YAxis domain={[0, 1]} {...axisProps} width={40} axisLine={false} />
                <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip formatter={(v) => v.toFixed(3)} />} />
                {names.map((n) => (
                  <Bar key={n} dataKey={n} name={modelLabel(n)} fill={MODEL_COLORS[n]} radius={[4, 4, 0, 0]} maxBarSize={18} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Legend items={legendItems} />
        </Card>

        <Card>
          <CardHeader title="Qarışıqlıq matrisi" subtitle="Test dəsti, hədd 0,5" />
          <div className="grid gap-5 px-5 pb-5 sm:grid-cols-2">
            {names.map((n) => (
              <ConfusionMatrix key={n} name={modelLabel(n)} cm={data.models[n].test.confusion_matrix} />
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="pb-4">
          <CardHeader
            title="Xüsusiyyətlərin əhəmiyyəti"
            subtitle="Permutasiya üsulu: xüsusiyyət qarışdırılanda ROC-AUC nə qədər azalır (test dəsti)"
            action={<Select value={selected} onChange={setFiModel} options={names.map((n) => ({ value: n, label: modelLabel(n) }))} className="w-48" />}
          />
          <div className="px-2">
            <ResponsiveContainer width="100%" height={Math.max(220, data.models[selected].feature_importance.length * 28 + 30)}>
              <BarChart data={data.models[selected].feature_importance} layout="vertical" margin={{ top: 4, right: 56, left: 8, bottom: 4 }} barCategoryGap={4}>
                <CartesianGrid horizontal={false} stroke={CHART.grid} />
                <XAxis type="number" {...axisProps} />
                <YAxis type="category" dataKey="label" {...axisProps} width={200} axisLine={false} />
                <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip formatter={(v) => v.toFixed(4)} />} />
                <Bar dataKey="importance" name="Əhəmiyyət" fill={MODEL_COLORS[selected]} radius={[0, 4, 4, 0]} maxBarSize={18}>
                  <LabelList dataKey="importance" position="right" formatter={(v) => v.toFixed(3)} fill={CHART.axis} fontSize={11} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="pb-4">
          <CardHeader title={`Qlobal SHAP — ${modelLabel(best)}`} subtitle="Orta |SHAP| dəyəri: xüsusiyyətin proqnoza ümumi təsiri" />
          <div className="px-2">
            <ResponsiveContainer width="100%" height={Math.max(220, Math.min(15, data.global_shap.length) * 28 + 30)}>
              <BarChart data={data.global_shap.slice(0, 15)} layout="vertical" margin={{ top: 4, right: 56, left: 8, bottom: 4 }} barCategoryGap={4}>
                <CartesianGrid horizontal={false} stroke={CHART.grid} />
                <XAxis type="number" {...axisProps} />
                <YAxis type="category" dataKey="label" {...axisProps} width={200} axisLine={false} />
                <Tooltip cursor={{ fill: 'rgba(37,125,224,0.06)' }} content={<ChartTooltip formatter={(v) => v.toFixed(4)} />} />
                <Bar dataKey="mean_abs_shap" name="Orta |SHAP|" fill={CHART.rate} radius={[0, 4, 4, 0]} maxBarSize={18}>
                  <LabelList dataKey="mean_abs_shap" position="right" formatter={(v) => v.toFixed(3)} fill={CHART.axis} fontSize={11} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </>
  )
}
