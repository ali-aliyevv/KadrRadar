/** Proqnoz tarixçəsi: kim, nə vaxt, hansı nəticə. Admin hamını, HR menecer özünü görür. */
import { ChevronDown, ChevronRight, History as HistoryIcon, Trash2 } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import api, { errorMessage } from '../api/client'
import { Card, EmptyState, ErrorAlert, Loading, PageHeader, Pagination, RiskBadge, Select } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useApi } from '../hooks/useApi'
import { modelLabel } from '../lib/colors'
import { HISTORY_KIND, fmtDate, fmtPct, valueLabel } from '../lib/labels'

function Details({ item }) {
  const d = item.details || {}
  if (item.kind === 'batch') {
    return (
      <p className="text-xs text-ink-2">
        Fayl: <b className="text-ink">{d.filename}</b> · {d.rows} sətir · yüksək: {d.high}, orta: {d.medium}, aşağı: {d.low}
      </p>
    )
  }
  return (
    <div className="space-y-2 text-xs">
      {item.kind === 'whatif' && (
        <p className="text-ink-2">
          Əvvəlki risk: <b className="text-ink">{fmtPct(d.original_probability)}</b> · dəyişiklik:{' '}
          <b className="text-ink">{d.delta > 0 ? '+' : ''}{(d.delta * 100).toFixed(1)} f.b.</b> · {Object.entries(d.changes || {}).map(([k, v]) => `${k} → ${valueLabel(k, v)}`).join(', ')}
        </p>
      )}
      {d.top_factors?.length > 0 && <p className="text-ink-2">Əsas risk faktorları: <b className="text-ink">{d.top_factors.join(', ')}</b></p>}
      {item.input_data && (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(item.input_data).map(([k, v]) => (
            <span key={k} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-ink-2">{k}: <span className="text-ink">{String(valueLabel(k, v))}</span></span>
          ))}
        </div>
      )}
    </div>
  )
}

export default function HistoryPage() {
  const { isAdmin } = useAuth()
  const [kind, setKind] = useState('')
  const [risk, setRisk] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(null)
  const [actionError, setActionError] = useState(null)
  const params = useMemo(() => ({ page, page_size: 20, ...(kind && { kind }), ...(risk && { risk_level: risk }) }), [page, kind, risk])
  const { data, loading, error, reload } = useApi('/history', params)

  async function remove(id) {
    try {
      await api.delete(`/history/${id}`)
      reload()
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader title="Proqnoz tarixçəsi" subtitle={isAdmin ? 'Bütün istifadəçilərin proqnozları' : 'Sizin etdiyiniz proqnozlar'} />
      <div className="mb-4"><ErrorAlert message={actionError} /></div>
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-line p-4">
          <Select value={kind} onChange={(v) => { setKind(v); setPage(1) }} options={Object.entries(HISTORY_KIND).map(([value, label]) => ({ value, label }))} placeholder="Bütün növlər" className="w-52" />
          <Select value={risk} onChange={(v) => { setRisk(v); setPage(1) }} options={[{ value: 'high', label: 'Yüksək' }, { value: 'medium', label: 'Orta' }, { value: 'low', label: 'Aşağı' }]} placeholder="Bütün risklər" className="w-44" />
        </div>
        {error ? (
          <div className="p-4"><ErrorAlert message={error} onRetry={reload} /></div>
        ) : !data ? (
          <Loading />
        ) : data.items.length === 0 ? (
          <EmptyState icon={HistoryIcon} title="Tarixçə boşdur" text="Fərdi, toplu və ya ssenari proqnozu etdikdə burada görünəcək." />
        ) : (
          <div className={`overflow-x-auto ${loading ? 'opacity-60' : ''}`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-slate-50 text-left text-xs text-ink-2">
                  <th className="w-8 px-3 py-3" />
                  <th className="px-4 py-3 font-medium">Tarix</th>
                  <th className="px-4 py-3 font-medium">İstifadəçi</th>
                  <th className="px-4 py-3 font-medium">Növ</th>
                  <th className="px-4 py-3 font-medium">İşçi</th>
                  <th className="px-4 py-3 font-medium">Nəticə</th>
                  <th className="px-4 py-3 font-medium">Model</th>
                  {isAdmin && <th className="px-4 py-3" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((h) => (
                  <Fragment key={h.id}>
                    <tr className="cursor-pointer hover:bg-slate-50/70" onClick={() => setOpen(open === h.id ? null : h.id)}>
                      <td className="px-3 py-3 text-ink-2">{open === h.id ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{fmtDate(h.created_at)}</td>
                      <td className="px-4 py-3">{h.username}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{HISTORY_KIND[h.kind] ?? h.kind}</td>
                      <td className="px-4 py-3">{h.employee_name ?? <span className="text-ink-2">—</span>}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <RiskBadge level={h.risk_level} probability={h.probability} />
                        {h.kind === 'batch' && <span className="ml-1 text-xs text-ink-2">(orta)</span>}
                      </td>
                      <td className="px-4 py-3 text-ink-2">{modelLabel(h.model_name)}</td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          <button
                            title="Sil"
                            aria-label="Sil"
                            onClick={(e) => { e.stopPropagation(); remove(h.id) }}
                            className="rounded-md p-1.5 text-ink-2 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      )}
                    </tr>
                    {open === h.id && (
                      <tr className="bg-slate-50/60">
                        <td />
                        <td colSpan={isAdmin ? 7 : 6} className="px-4 py-3"><Details item={h} /></td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />}
      </Card>
    </>
  )
}
