/** Toplu proqnoz: CSV yüklə → nəticə cədvəli → CSV/Excel kimi endir. */
import { AlertTriangle, Download, FileDown, FileSpreadsheet, UploadCloud } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import api, { downloadFile, errorMessage } from '../api/client'
import { Button, Card, CardHeader, ErrorAlert, KpiCard, Loading, NoModelState, PageHeader, RiskBadge, Select } from '../components/ui'
import { useMeta } from '../hooks/useApi'
import { VALUE_LABELS, fmtMoney, fmtPct, valueLabel } from '../lib/labels'

export default function Batch() {
  const { meta } = useMeta()
  const [file, setFile] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [drag, setDrag] = useState(false)
  const [riskFilter, setRiskFilter] = useState('')
  const [page, setPage] = useState(1)
  const inputRef = useRef(null)
  const PAGE = 25

  const rows = useMemo(() => {
    const list = result?.rows ?? []
    return [...list].filter((r) => !riskFilter || r.risk_level === riskFilter).sort((a, b) => b.probability - a.probability)
  }, [result, riskFilter])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))

  function pick(f) {
    setError(null)
    if (f && !f.name.toLowerCase().endsWith('.csv')) {
      setError('Yalnız .csv faylları qəbul olunur')
      return
    }
    setFile(f)
  }

  async function upload() {
    if (!file) return
    setLoading(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('file', file)
      const { data } = await api.post('/predict/batch', form)
      setResult(data)
      setPage(1)
      setRiskFilter('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const download = (format) =>
    downloadFile(`/predict/batch/${result.batch_id}/download`, `kadr_riski_${result.batch_id.slice(0, 8)}.${format}`, { format })
      .catch((err) => setError(errorMessage(err)))

  if (!meta) return <Loading />
  if (!meta.has_model)
    return (
      <>
        <PageHeader title="Toplu proqnoz" subtitle="CSV faylındakı bütün işçilər üçün risk bir anda" />
        <NoModelState />
      </>
    )
  const nFeatures = meta.features.filter((f) => f.in_model).length

  return (
    <>
      <PageHeader
        title="Toplu proqnoz"
        subtitle="Namizədlər və ya bazada olmayan işçilər üçün CSV yükləyin — risk bir anda hesablanacaq (bazaya yazılmır)"
        actions={<Button variant="secondary" icon={FileDown} onClick={() => downloadFile('/predict/template', 'toplu_proqnoz_sablonu.csv').catch((e) => setError(errorMessage(e)))}>Nümunə CSV şablonu</Button>}
      />

      <Card className="p-5">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]) }}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${drag ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-brand-500/50 hover:bg-slate-50'}`}
        >
          <UploadCloud size={32} className="text-brand-500" />
          <p className="mt-3 font-medium">{file ? file.name : 'CSV faylını bura sürükləyin və ya seçin'}</p>
          <p className="mt-1 text-xs text-ink-2">
            {file
              ? `${(file.size / 1024).toFixed(1)} KB`
              : `Maksimum 10 MB, 5000 sətir. Modeliniz ${nFeatures} sütundan istifadə edir — şablonu endirin; çatışmayan sütunlar median/moda ilə doldurulur.`}
          </p>
          <input ref={inputRef} type="file" accept=".csv" hidden onChange={(e) => pick(e.target.files[0])} />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button icon={FileSpreadsheet} onClick={upload} loading={loading} disabled={!file}>Proqnoz et</Button>
          {file && <Button variant="ghost" onClick={() => { setFile(null); if (inputRef.current) inputRef.current.value = '' }}>Faylı sil</Button>}
        </div>
        <div className="mt-4"><ErrorAlert message={error} /></div>
      </Card>

      {result && (
        <>
          {result.warnings?.map((w) => (
            <div key={w} className="mt-6 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden /> {w}
            </div>
          ))}
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Emal olunan sətir" value={result.total} hint={result.filename} />
            <KpiCard label="Yüksək risk" value={result.summary.high} hint={fmtPct(result.summary.high / result.total)} tone="danger" />
            <KpiCard label="Orta risk" value={result.summary.medium} hint={fmtPct(result.summary.medium / result.total)} tone="warn" />
            <KpiCard label="Orta ehtimal" value={fmtPct(result.avg_probability)} hint={`${result.summary.low} nəfər aşağı risk`} tone="good" />
          </div>

          <Card className="mt-6">
            <CardHeader
              title="Nəticələr"
              subtitle="Riskə görə azalan sırada"
              action={
                <div className="flex flex-wrap gap-2">
                  <Select
                    value={riskFilter}
                    onChange={(v) => { setRiskFilter(v); setPage(1) }}
                    options={[{ value: 'high', label: 'Yüksək' }, { value: 'medium', label: 'Orta' }, { value: 'low', label: 'Aşağı' }]}
                    placeholder="Bütün risklər"
                    className="w-40"
                  />
                  <Button variant="secondary" icon={Download} onClick={() => download('csv')}>CSV</Button>
                  <Button variant="secondary" icon={Download} onClick={() => download('xlsx')}>Excel</Button>
                </div>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-line bg-slate-50 text-left text-xs text-ink-2">
                    <th className="px-4 py-3 font-medium">Sətir</th>
                    <th className="px-4 py-3 font-medium">İdentifikator</th>
                    <th className="px-4 py-3 font-medium">Şöbə</th>
                    <th className="px-4 py-3 font-medium">Vəzifə</th>
                    <th className="px-4 py-3 text-right font-medium">Yaş</th>
                    <th className="px-4 py-3 text-right font-medium">Gəlir</th>
                    <th className="px-4 py-3 font-medium">Əlavə iş</th>
                    <th className="px-4 py-3 font-medium">Risk</th>
                    <th className="px-4 py-3 font-medium">Əsas risk faktoru</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.slice((page - 1) * PAGE, page * PAGE).map((r) => (
                    <tr key={r.row} className="hover:bg-slate-50/70">
                      <td className="tabular px-4 py-2.5 text-ink-2">{r.row}</td>
                      <td className="px-4 py-2.5 font-medium">{r.identifier}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">{(valueLabel('Department', r.data.Department) ?? '—')}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">{(valueLabel('JobRole', r.data.JobRole) ?? '—')}</td>
                      <td className="tabular px-4 py-2.5 text-right">{r.data.Age ?? '—'}</td>
                      <td className="tabular px-4 py-2.5 text-right">{fmtMoney(r.data.MonthlyIncome)}</td>
                      <td className="px-4 py-2.5">{(valueLabel('OverTime', r.data.OverTime) ?? '—')}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap"><RiskBadge level={r.risk_level} probability={r.probability} /></td>
                      <td className="px-4 py-2.5 text-ink-2">{r.top_factor ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-ink-2">
              <span className="tabular">{rows.length} sətir</span>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Əvvəlki</Button>
                <span className="tabular">{page} / {pages}</span>
                <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Növbəti</Button>
              </div>
            </div>
          </Card>
        </>
      )}
    </>
  )
}
