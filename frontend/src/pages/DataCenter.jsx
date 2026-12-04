/**
 * Data mərkəzi: şirkət öz işçi datasını (CSV/Excel) yükləyir → sütunlar avtomatik uyğunlaşdırılır →
 * keyfiyyət hesabatı → idxal → şirkətə xüsusi model fon rejimində öyrədilir.
 */
import {
  AlertTriangle, ArrowLeft, ArrowRight, BrainCircuit, CheckCircle2, Database, Download, FileSpreadsheet,
  FileUp, Info, Loader2, Sparkles, Trash2, UploadCloud, Users, Wand2, XOctagon,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api, { downloadFile, errorMessage } from '../api/client'
import {
  Button, Card, CardHeader, EmptyState, ErrorAlert, Loading, Modal, PageHeader, ProgressBar, Steps,
} from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useTraining } from '../context/TrainingContext'
import { useApi } from '../hooks/useApi'
import { modelLabel } from '../lib/colors'
import { fmtDate, fmtNum, fmtPct } from '../lib/labels'

const STEPS = ['Fayl', 'Sütunlar', 'Keyfiyyət', 'İdxal']

/** Keyfiyyət balı → status (rəng heç vaxt tək deyil: ikon + mətn). */
function scoreStatus(score) {
  if (score >= 80) return { label: 'Yaxşı', icon: CheckCircle2, cls: 'text-green-800 bg-green-50 ring-green-600/20', color: '#0aac23' }
  if (score >= 60) return { label: 'Qənaətbəxş', icon: AlertTriangle, cls: 'text-amber-800 bg-amber-50 ring-amber-600/25', color: '#fbb315' }
  return { label: 'Zəif', icon: XOctagon, cls: 'text-red-800 bg-red-50 ring-red-600/20', color: '#dc3c3d' }
}

function Stat({ icon: Icon, label, value, hint }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-sm text-ink-2">
        <Icon size={16} aria-hidden /> {label}
      </div>
      <p className="tabular mt-2 text-2xl font-semibold text-ink">{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-ink-2" title={typeof hint === 'string' ? hint : undefined}>{hint}</p>}
    </Card>
  )
}

/* ------------------------------------------------------------------ */
/* 1-ci addım: fayl seçimi                                             */
/* ------------------------------------------------------------------ */
function UploadStep({ onUploaded }) {
  const inputRef = useRef(null)
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  async function send(file) {
    setError(null)
    if (!/\.(csv|xlsx|xlsm)$/i.test(file.name)) {
      setError('Yalnız .csv və .xlsx faylları qəbul olunur')
      return
    }
    setBusy('upload')
    try {
      const form = new FormData()
      form.append('file', file)
      const { data } = await api.post('/data/upload', form)
      onUploaded(data)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  async function trySample() {
    setBusy('sample')
    try {
      const res = await api.get('/data/sample', { responseType: 'blob' })
      await send(new File([res.data], 'numune_sirket_600_isci.csv', { type: 'text/csv' }))
    } catch (err) {
      setError(errorMessage(err))
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      <ErrorAlert message={error} />
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          const f = e.dataTransfer.files?.[0]
          if (f) send(f)
        }}
        onClick={() => !busy && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
          drag ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-brand-500/60 hover:bg-slate-50'
        }`}
      >
        {busy === 'upload' ? (
          <Loader2 size={36} className="animate-spin text-brand-500" />
        ) : (
          <UploadCloud size={36} className="text-brand-500" aria-hidden />
        )}
        <p className="mt-3 font-medium text-ink">
          {busy === 'upload' ? 'Fayl oxunur və sütunlar tanınır…' : 'Faylı bura sürükləyin və ya seçin'}
        </p>
        <p className="mt-1 text-sm text-ink-2">CSV (vergül, nöqtəli vergül və ya tab) və ya Excel (.xlsx) · maks. 10 MB</p>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.xlsx,.xlsm"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) send(f)
          }}
        />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {[
          [Wand2, 'Sütun adları fərq etmir', '“Aylıq maaş”, “Maaş (AZN)”, “Salary” — sistem avtomatik tanıyır. Lazım olsa əl ilə düzəldirsiniz.'],
          [Sparkles, 'Dəyərlər normallaşdırılır', '“Bəli/Xeyr”, “1 200,50 ₼”, 1–5 və ya 1–10 şkalalar, tarixlər — hamısı standart formata çevrilir.'],
          [BrainCircuit, 'Tarixlərdən xüsusiyyətlər', 'İşə qəbul / çıxma / doğum tarixlərindən staj, yaş və ayrılma statusu özü hesablanır.'],
        ].map(([Icon, title, text]) => (
          <div key={title} className="rounded-lg bg-slate-50 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-ink">
              <Icon size={16} className="text-brand-600" aria-hidden /> {title}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-2">{text}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-4 py-3">
        <p className="text-sm text-ink-2">
          Faylınız hazır deyil? Azərbaycan formatında 600 işçilik nümunə faylla bütün prosesi sınayın.
        </p>
        <Button variant="secondary" size="sm" icon={FileSpreadsheet} loading={busy === 'sample'} disabled={Boolean(busy)} onClick={trySample}>
          Nümunə faylla sına
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 2-ci addım: sütunların uyğunlaşdırılması                           */
/* ------------------------------------------------------------------ */
function MappingStep({ upload, mapping, setMapping, onBack, onNext, busy, error }) {
  const groups = useMemo(() => {
    const g = {}
    upload.schema.forEach((f) => (g[f.group] ||= []).push(f))
    return g
  }, [upload.schema])
  const labelOf = useMemo(() => Object.fromEntries(upload.schema.map((f) => [f.name, f.label])), [upload.schema])

  const usage = Object.values(mapping).filter(Boolean).reduce((acc, f) => ({ ...acc, [f]: (acc[f] || 0) + 1 }), {})
  const duplicates = Object.keys(usage).filter((f) => usage[f] > 1)
  const mappedCount = Object.values(mapping).filter(Boolean).length
  const hasTarget = Object.values(mapping).some((f) => f === 'Attrition' || f === 'TerminationDate')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          <span className="font-medium text-ink">{upload.filename}</span> · {fmtNum(upload.rows)} sətir ·{' '}
          <span className="tabular font-medium text-ink">
            {mappedCount}/{upload.columns.length}
          </span>{' '}
          sütun uyğunlaşdırılıb
        </p>
        {!hasTarget && (
          <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs text-amber-800 ring-1 ring-amber-600/25">
            <AlertTriangle size={13} aria-hidden /> Ayrılma statusu və ya çıxma tarixi seçilməyib — model öyrədilə bilməz
          </p>
        )}
      </div>
      {duplicates.length > 0 && (
        <ErrorAlert message={`Eyni sahə bir neçə sütuna seçilib: ${duplicates.map((d) => labelOf[d]).join(', ')}`} />
      )}
      <ErrorAlert message={error} />

      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-ink-2">
            <tr>
              <th className="px-4 py-2.5 font-medium">Faylınızdakı sütun</th>
              <th className="px-4 py-2.5 font-medium">Nümunə dəyərlər</th>
              <th className="px-4 py-2.5 text-right font-medium">Dolu</th>
              <th className="px-4 py-2.5 font-medium">Sistemdəki sahə</th>
              <th className="px-4 py-2.5 font-medium">Tanınma</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {upload.columns.map((c) => {
              const value = mapping[c.name] ?? ''
              const dup = value && duplicates.includes(value)
              const auto = c.field && c.field === value
              return (
                <tr key={c.name} className={value ? '' : 'bg-slate-50/60'}>
                  <td className="px-4 py-2 font-medium text-ink">{c.name}</td>
                  <td className="max-w-[260px] px-4 py-2 text-xs text-ink-2">
                    <span className="line-clamp-2">{c.samples.join(' · ') || '—'}</span>
                  </td>
                  <td className="tabular px-4 py-2 text-right text-xs text-ink-2">{fmtPct(c.filled, 0)}</td>
                  <td className="px-4 py-2">
                    <select
                      aria-label={`${c.name} sütunu üçün sahə`}
                      value={value}
                      onChange={(e) => setMapping({ ...mapping, [c.name]: e.target.value || null })}
                      className={`h-9 w-full min-w-[220px] rounded-lg border bg-white px-2 text-sm focus:ring-2 focus:ring-brand-100 focus:outline-none ${
                        dup ? 'border-critical' : 'border-line focus:border-brand-500'
                      }`}
                    >
                      <option value="">— istifadə etmə —</option>
                      {Object.entries(groups).map(([g, fields]) => (
                        <optgroup key={g} label={g}>
                          {fields.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.label}
                              {f.key ? ' ★' : ''}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2 text-xs whitespace-nowrap">
                    {!value ? (
                      <span className="text-ink-2">Nəzərə alınmır</span>
                    ) : auto ? (
                      <span className="inline-flex items-center gap-1 text-green-800">
                        <Wand2 size={13} aria-hidden /> Avtomatik · {fmtPct(c.confidence, 0)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-brand-700">
                        <CheckCircle2 size={13} aria-hidden /> Əl ilə
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink-2">★ — proqnoz üçün ən vacib sahələr. Nə qədər çox sahə uyğunlaşdırılsa, model bir o qədər dəqiq olur.</p>

      <div className="flex justify-between">
        <Button variant="secondary" icon={ArrowLeft} onClick={onBack}>
          Başqa fayl
        </Button>
        <Button onClick={onNext} loading={busy} disabled={duplicates.length > 0 || mappedCount === 0}>
          Keyfiyyəti yoxla <ArrowRight size={16} />
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 3-cü addım: keyfiyyət hesabatı                                      */
/* ------------------------------------------------------------------ */
function ScoreRing({ score }) {
  const st = scoreStatus(score)
  const r = 42
  const c = 2 * Math.PI * r
  return (
    <div className="flex items-center gap-4">
      <svg width="104" height="104" viewBox="0 0 104 104" role="img" aria-label={`Keyfiyyət balı ${score} / 100`}>
        <circle cx="52" cy="52" r={r} fill="none" stroke="var(--chart-track)" strokeWidth="10" />
        <circle
          cx="52" cy="52" r={r} fill="none" stroke={st.color} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={`${(score / 100) * c} ${c}`} transform="rotate(-90 52 52)"
        />
        <text x="52" y="50" textAnchor="middle" className="fill-ink text-[26px] font-semibold">{score}</text>
        <text x="52" y="68" textAnchor="middle" className="fill-ink-2 text-[11px]">/ 100</text>
      </svg>
      <div>
        <p className="text-sm text-ink-2">Data keyfiyyəti</p>
        <span className={`mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ring-inset ${st.cls}`}>
          <st.icon size={14} aria-hidden /> {st.label}
        </span>
      </div>
    </div>
  )
}

function QualityStep({ report, onBack, onNext }) {
  const [showAll, setShowAll] = useState(false)
  const fields = showAll ? report.fields : report.fields.filter((f) => f.coverage < 1 || f.invalid || f.derived || f.note)
  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
        <ScoreRing score={report.quality_score} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Sətir', fmtNum(report.total_rows)],
            ['Statusu məlum', fmtNum(report.labeled_rows)],
            ['Ayrılan', fmtNum(report.positives)],
            ['Ayrılma faizi', fmtPct(report.attrition_rate)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-lg bg-slate-50 px-4 py-3">
              <p className="text-xs text-ink-2">{l}</p>
              <p className="tabular mt-1 text-xl font-semibold">{v}</p>
            </div>
          ))}
        </div>
      </div>

      {report.errors.map((e) => (
        <div key={e} role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <XOctagon size={16} className="mt-0.5 shrink-0" aria-hidden /> {e}
        </div>
      ))}
      {report.warnings.map((w) => (
        <div key={w} className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden /> {w}
        </div>
      ))}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-line p-4">
          <p className="text-sm font-medium">
            Modelə daxil olacaq xüsusiyyətlər: <span className="tabular">{report.model_features.length}</span>
          </p>
          <p className="mt-1 text-xs text-ink-2">Ən azı 50% dolu olan sahələr modelə daxil edilir; boşluqlar median/moda ilə doldurulur.</p>
          {report.can_train ? (
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-green-800">
              <CheckCircle2 size={15} aria-hidden /> Bu data ilə şirkətinizə xüsusi model öyrədilə bilər
            </p>
          ) : (
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-amber-800">
              <AlertTriangle size={15} aria-hidden /> Model öyrətmək üçün data kifayət deyil (idxal mümkündür)
            </p>
          )}
        </div>
        <div className="rounded-lg border border-line p-4">
          <p className="text-sm font-medium">Çatışmayan vacib sahələr</p>
          {report.missing_key_fields.length === 0 ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-green-800">
              <CheckCircle2 size={15} aria-hidden /> Bütün vacib sahələr mövcuddur
            </p>
          ) : (
            <>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {report.missing_key_fields.map((f) => (
                  <span key={f.field} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-ink">
                    {f.label}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-2">Bu sahələri gələcək idxallara əlavə etmək dəqiqliyi artıracaq.</p>
            </>
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-medium">Sahələr üzrə yoxlama</p>
          <button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Yalnız diqqət tələb edənlər' : `Hamısını göstər (${report.fields.length})`}
          </button>
        </div>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-ink-2">
              <tr>
                <th className="px-4 py-2 font-medium">Sahə</th>
                <th className="px-4 py-2 font-medium">Mənbə sütun</th>
                <th className="w-48 px-4 py-2 font-medium">Doluluq</th>
                <th className="px-4 py-2 text-right font-medium">Yanlış dəyər</th>
                <th className="px-4 py-2 font-medium">Qeyd</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {fields.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-sm text-green-800">
                    <CheckCircle2 size={15} className="mr-1 inline" aria-hidden /> Bütün sahələr tam doludur və düzgündür
                  </td>
                </tr>
              )}
              {fields.map((f) => (
                <tr key={f.field}>
                  <td className="px-4 py-2 font-medium">{f.label}</td>
                  <td className="px-4 py-2 text-ink-2">{f.derived ? <em>hesablanıb</em> : f.source || '—'}</td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2">
                      <ProgressBar value={Math.round(f.coverage * 100)} className="h-1.5" />
                      <span className="tabular w-10 text-right text-xs text-ink-2">{fmtPct(f.coverage, 0)}</span>
                    </div>
                  </td>
                  <td className={`tabular px-4 py-2 text-right ${f.invalid ? 'font-medium text-red-700' : 'text-ink-2'}`}>
                    {f.invalid || '—'}
                  </td>
                  <td className="px-4 py-2 text-xs text-ink-2">{f.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {report.preview?.rows?.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium">Standartlaşdırılmış datanın önizləməsi</p>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left text-ink-2">
                <tr>
                  {report.preview.columns.map((c) => (
                    <th key={c} className="px-3 py-2 font-medium whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.preview.rows.map((r, i) => (
                  <tr key={i}>
                    {report.preview.columns.map((c) => (
                      <td key={c} className="tabular px-3 py-1.5 whitespace-nowrap">{r[c] ?? <span className="text-ink-2">—</span>}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="flex justify-between">
        <Button variant="secondary" icon={ArrowLeft} onClick={onBack}>
          Sütunlara qayıt
        </Button>
        <Button onClick={onNext} disabled={!report.can_import}>
          Davam et <ArrowRight size={16} />
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 4-cü addım: idxal və öyrətmə                                        */
/* ------------------------------------------------------------------ */
function ImportStep({ report, hasData, onBack, onImport, busy, error, result, onReset }) {
  const { status, running } = useTraining()
  const [mode, setMode] = useState(hasData ? 'append' : 'replace')
  const [train, setTrain] = useState(report.can_train)

  if (result) {
    const trained = result.training
    // Eyni öyrətmə sessiyası: versiya nömrəsi öyrətmə zamanı təyin olunur, ona görə başlama vaxtı ilə müqayisə edilir
    const same = trained && status?.started_at === trained.started_at
    const done = same && status?.state === 'completed'
    const failed = same && status?.state === 'failed'
    return (
      <div className="space-y-5">
        <div className="flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">{fmtNum(result.imported)} işçi idxal edildi</p>
            <p className="text-green-800">{result.mode === 'replace' ? 'Köhnə data yeni fayl ilə əvəz olundu.' : 'Mövcud data yeniləndi və tamamlandı.'}</p>
          </div>
        </div>

        {trained && (
          <div className="rounded-lg border border-line p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 font-medium">
                {running ? <Loader2 size={18} className="animate-spin text-brand-500" /> : done ? <CheckCircle2 size={18} className="text-good" /> : <BrainCircuit size={18} />}
                {running ? 'Şirkətinizə xüsusi model öyrədilir' : done ? `Model v${status.version} hazırdır` : failed ? 'Öyrətmə uğursuz oldu' : 'Öyrətmə'}
              </p>
              <span className="tabular text-sm text-ink-2">{status?.progress ?? 0}%</span>
            </div>
            <ProgressBar value={status?.progress ?? 0} className="mt-3" />
            <p className="mt-2 text-xs text-ink-2">
              {running
                ? `${status?.stage} — 4 alqoritm (logistik reqressiya, təsadüfi meşə, qradiyent artırma, dayaq vektor maşını) çarpaz yoxlama ilə müqayisə olunur`
                : failed
                  ? status?.error
                  : done
                    ? 'Bütün işçilərin riski yeni model ilə yenidən hesablandı.'
                    : ''}
            </p>
            {done && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/" className="inline-flex h-9 items-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600">
                  İdarə panelinə keç
                </Link>
                <Link to="/models" className="inline-flex h-9 items-center rounded-lg border border-line px-4 text-sm font-medium hover:bg-slate-50">
                  Modelin keyfiyyətinə bax
                </Link>
                <Link to="/employees" className="inline-flex h-9 items-center rounded-lg border border-line px-4 text-sm font-medium hover:bg-slate-50">
                  Risk siyahısı
                </Link>
              </div>
            )}
          </div>
        )}
        <Button variant="secondary" icon={FileUp} onClick={onReset}>
          Yeni fayl yüklə
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <ErrorAlert message={error} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">İdxal rejimi</legend>
        <div className="grid gap-3 md:grid-cols-2">
          {[
            ['replace', 'Əvəz et', 'Şirkətin bütün mövcud işçi datası silinir və bu fayl ilə əvəz olunur. İlk yükləmə üçün tövsiyə olunur.'],
            ['append', 'Əlavə et / yenilə', 'Tabel nömrəsi eyni olan işçilər yenilənir, yeniləri əlavə olunur. Aylıq yeniləmələr üçün.'],
          ].map(([v, title, text]) => (
            <label
              key={v}
              className={`flex cursor-pointer gap-3 rounded-lg border p-4 transition-colors ${mode === v ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500' : 'border-line hover:bg-slate-50'}`}
            >
              <input type="radio" name="mode" value={v} checked={mode === v} onChange={() => setMode(v)} className="mt-1 accent-brand-500" />
              <span>
                <span className="block text-sm font-medium">{title}</span>
                <span className="mt-0.5 block text-xs text-ink-2">{text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className={`flex items-start gap-3 rounded-lg border border-line p-4 ${report.can_train ? 'cursor-pointer' : 'opacity-60'}`}>
        <input type="checkbox" checked={train} disabled={!report.can_train} onChange={(e) => setTrain(e.target.checked)} className="mt-1 accent-brand-500" />
        <span>
          <span className="block text-sm font-medium">İdxaldan sonra modeli öyrət</span>
          <span className="mt-0.5 block text-xs text-ink-2">
            {report.can_train
              ? 'Yeni model versiyası yaradılır; əvvəlki versiyalar saxlanılır və istənilən vaxt geri qaytarıla bilər.'
              : 'Model üçün ən azı 100 statusu məlum işçi və 15 ayrılma halı lazımdır.'}
          </span>
        </span>
      </label>

      <div className="flex justify-between">
        <Button variant="secondary" icon={ArrowLeft} onClick={onBack}>
          Hesabata qayıt
        </Button>
        <Button icon={Database} loading={busy} onClick={() => onImport(mode, train && report.can_train)}>
          {fmtNum(report.total_rows)} işçini idxal et
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Səhifə                                                               */
/* ------------------------------------------------------------------ */
export default function DataCenter() {
  const { isAdmin, organization } = useAuth()
  const { status, running, modelRevision, track } = useTraining()
  const summary = useApi('/data/summary')
  const [step, setStep] = useState(0)
  const [upload, setUpload] = useState(null)
  const [mapping, setMapping] = useState({})
  const [report, setReport] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const { reload } = summary
  useEffect(() => {
    if (modelRevision) reload()
  }, [modelRevision, reload])

  function reset() {
    setStep(0)
    setUpload(null)
    setReport(null)
    setResult(null)
    setError(null)
  }

  function onUploaded(data) {
    setUpload(data)
    setMapping(Object.fromEntries(data.columns.map((c) => [c.name, c.field])))
    setError(null)
    setStep(1)
  }

  async function validate() {
    setBusy(true)
    setError(null)
    try {
      const { data } = await api.post('/data/validate', { upload_id: upload.upload_id, mapping })
      setReport(data)
      setStep(2)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function doImport(mode, train) {
    setBusy(true)
    setError(null)
    try {
      const { data } = await api.post('/data/import', { upload_id: upload.upload_id, mapping, mode, train })
      setResult(data)
      if (data.training) track(data.training)
      summary.reload()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function deleteAll() {
    setBusy(true)
    try {
      await api.delete('/data/employees')
      setConfirmDelete(false)
      summary.reload()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const s = summary.data
  const coverage = useMemo(() => (s?.coverage ?? []).slice().sort((a, b) => b.coverage - a.coverage), [s])

  return (
    <>
      <PageHeader
        title="Data mərkəzi"
        subtitle={`${organization?.name ?? 'Şirkət'} — işçi datasının yüklənməsi, keyfiyyəti və modelin öyrədilməsi`}
        actions={
          <>
            <Button variant="secondary" size="sm" icon={Download} onClick={() => downloadFile('/data/template', 'hr_data_sablon.csv')}>
              Boş şablon
            </Button>
            <Button variant="secondary" size="sm" icon={FileSpreadsheet} onClick={() => downloadFile('/data/sample', 'numune_sirket.csv')}>
              Nümunə fayl
            </Button>
            {s?.employees > 0 && (
              <Button variant="secondary" size="sm" icon={Download} onClick={() => downloadFile('/data/export', 'isci_datasi.csv')}>
                Datanı ixrac et
              </Button>
            )}
          </>
        }
      />

      {summary.loading && !s ? (
        <Loading />
      ) : summary.error ? (
        <ErrorAlert message={summary.error} onRetry={summary.reload} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat icon={Users} label="İşçilər" value={fmtNum(s.employees)} hint={`${fmtNum(s.active)} fəal · ${fmtNum(s.left)} ayrılmış`} />
            <Stat
              icon={Database}
              label="Öyrətmə üçün etiketli"
              value={fmtNum(s.labeled)}
              hint={s.can_train ? 'Model öyrətmək üçün kifayətdir' : 'Minimum: 100 işçi və 15 ayrılma halı'}
            />
            <Stat
              icon={BrainCircuit}
              label="Aktiv model"
              value={s.active_model ? `v${s.active_model.version}` : '—'}
              hint={s.active_model ? `${modelLabel(s.active_model.best_model)} · ROC-AUC ${s.active_model.roc_auc?.toFixed(3) ?? '—'}` : 'Hələ öyrədilməyib'}
            />
            <Stat
              icon={running ? Loader2 : CheckCircle2}
              label="Öyrətmə"
              value={running ? `${status?.progress ?? 0}%` : status?.state === 'failed' ? 'Xəta' : status?.state === 'completed' ? 'Tamamlandı' : 'Gözləmədə'}
              hint={running ? status?.stage : status?.finished_at ? `Son: ${fmtDate(status.finished_at)}` : 'Data idxalından sonra avtomatik başlayır'}
            />
          </div>

          <Card>
            <CardHeader
              title="Data idxalı"
              subtitle="Faylınızı yükləyin — qalanını sistem edəcək: sütunları tanıyır, dəyərləri təmizləyir, modeli öyrədir"
            />
            <div className="px-5 pb-5">
              {!isAdmin ? (
                <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-4 py-3 text-sm text-ink-2">
                  <Info size={16} className="mt-0.5 shrink-0" aria-hidden /> Data idxalı yalnız şirkət admini üçün açıqdır.
                  Yeni datanı yükləmək üçün adminə müraciət edin.
                </div>
              ) : (
                <>
                  <div className="mb-5 border-b border-line pb-4">
                    <Steps steps={STEPS} current={result ? 4 : step} />
                  </div>
                  {step === 0 && <UploadStep onUploaded={onUploaded} />}
                  {step === 1 && (
                    <MappingStep
                      upload={upload}
                      mapping={mapping}
                      setMapping={setMapping}
                      onBack={reset}
                      onNext={validate}
                      busy={busy}
                      error={error}
                    />
                  )}
                  {step === 2 && report && <QualityStep report={report} onBack={() => setStep(1)} onNext={() => setStep(3)} />}
                  {step === 3 && report && (
                    <ImportStep
                      report={report}
                      hasData={s.employees > 0}
                      onBack={() => setStep(2)}
                      onImport={doImport}
                      busy={busy}
                      error={error}
                      result={result}
                      onReset={reset}
                    />
                  )}
                </>
              )}
            </div>
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader title="Sahələrin doluluğu" subtitle="Bazadakı cari datada hər sahənin dolu olma faizi" />
              {coverage.length === 0 ? (
                <EmptyState icon={Database} title="Hələ data yoxdur" text="İlk faylınızı yükləyin." />
              ) : (
                <div className="max-h-[420px] space-y-2 overflow-y-auto px-5 pb-5">
                  {coverage.map((c) => (
                    <div key={c.field} className="flex items-center gap-3 text-sm">
                      <span className="w-48 shrink-0 truncate text-ink-2" title={c.label}>{c.label}</span>
                      <ProgressBar value={Math.round(c.coverage * 100)} className="h-1.5" />
                      <span className="tabular w-12 shrink-0 text-right text-xs text-ink-2">{fmtPct(c.coverage, 0)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <CardHeader title="İdxal tarixçəsi" subtitle="Son yükləmələr" />
              {s.imports.length === 0 ? (
                <EmptyState icon={FileUp} title="Hələ idxal edilməyib" text={organization?.is_demo ? 'Demo şirkətin datası IBM HR Analytics datasından avtomatik yüklənib.' : undefined} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-ink-2">
                      <tr className="border-b border-line">
                        <th className="px-5 py-2 font-medium">Fayl</th>
                        <th className="px-3 py-2 font-medium">Rejim</th>
                        <th className="px-3 py-2 text-right font-medium">Sətir</th>
                        <th className="px-3 py-2 text-right font-medium">Bal</th>
                        <th className="px-5 py-2 font-medium">Tarix</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {s.imports.map((i) => (
                        <tr key={i.id}>
                          <td className="max-w-[200px] truncate px-5 py-2 font-medium" title={i.filename}>{i.filename}</td>
                          <td className="px-3 py-2 text-ink-2">{i.mode === 'replace' ? 'Əvəz' : 'Əlavə'}</td>
                          <td className="tabular px-3 py-2 text-right">{fmtNum(i.rows_imported)}</td>
                          <td className="tabular px-3 py-2 text-right">{i.quality_score ?? '—'}</td>
                          <td className="px-5 py-2 text-xs whitespace-nowrap text-ink-2">
                            {fmtDate(i.created_at)} · {i.created_by}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          {isAdmin && s.employees > 0 && (
            <Card className="border-red-200">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="text-sm font-medium text-ink">Bütün işçi datasını sil</p>
                  <p className="text-xs text-ink-2">Model versiyaları saxlanılır. Bu əməliyyat geri qaytarılmır.</p>
                </div>
                <Button variant="danger" size="sm" icon={Trash2} onClick={() => setConfirmDelete(true)}>
                  Datanı sil
                </Button>
              </div>
            </Card>
          )}
        </div>
      )}

      <Modal open={confirmDelete} title="Bütün işçi datası silinsin?" onClose={() => setConfirmDelete(false)}>
        <p className="text-sm text-ink-2">
          Şirkətin <span className="tabular font-medium text-ink">{fmtNum(s?.employees)}</span> işçisinin bütün məlumatları silinəcək.
          Davam etmək istəyirsiniz?
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
            Ləğv et
          </Button>
          <Button variant="danger" loading={busy} onClick={deleteAll}>
            Bəli, sil
          </Button>
        </div>
      </Modal>
    </>
  )
}
