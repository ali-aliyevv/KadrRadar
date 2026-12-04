/** İşçilər: axtarış, filtr, sıralama, səhifələmə və CRUD əməliyyatları. */
import { ArrowDown, ArrowUp, ArrowUpDown, Database, Pencil, Plus, Search, SlidersHorizontal, Target, Trash2, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api, { errorMessage } from '../api/client'
import FeatureFields from '../components/FeatureFields'
import { Button, Card, EmptyState, ErrorAlert, Input, Loading, Modal, PageHeader, Pagination, RiskBadge, Select } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useApi, useMeta } from '../hooks/useApi'
import { VALUE_LABELS, fmtMoney, valueLabel } from '../lib/labels'

const opts = (feature, values = []) => values.map((v) => ({ value: v, label: VALUE_LABELS[feature]?.[v] ?? v }))

const COLUMNS = [
  { key: 'employee_number', label: '№', sortable: true },
  { key: 'full_name', label: 'Ad, soyad', sortable: true },
  { key: 'Department', label: 'Şöbə', sortable: true },
  { key: 'JobRole', label: 'Vəzifə', sortable: true },
  { key: 'Age', label: 'Yaş', sortable: true, num: true },
  { key: 'MonthlyIncome', label: 'Aylıq gəlir', sortable: true, num: true },
  { key: 'YearsAtCompany', label: 'Staj', sortable: true, num: true },
  { key: 'OverTime', label: 'Əlavə iş', sortable: true },
  { key: 'Attrition', label: 'Vəziyyət' },
  { key: 'risk_probability', label: 'Risk', sortable: true },
]

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

function EmployeeModal({ open, employee, meta, onClose, onSaved }) {
  const [values, setValues] = useState(null)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setError(null)
    setValues(employee ? { ...employee } : { ...meta.default, full_name: '', employee_number: '', Attrition: '' })
  }, [open, employee, meta])

  if (!open || !values) return null

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const payload = {
      ...Object.fromEntries(meta.features.map((f) => [f.name, values[f.name]])),
      full_name: values.full_name,
      employee_number: values.employee_number === '' || values.employee_number === null ? null : Number(values.employee_number),
      Attrition: values.Attrition || null,
    }
    try {
      const res = employee ? await api.put(`/employees/${employee.id}`, payload) : await api.post('/employees', payload)
      onSaved(res.data, Boolean(employee))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={employee ? 'İşçini redaktə et' : 'Yeni işçi'} wide>
      <form onSubmit={save} className="space-y-5">
        <ErrorAlert message={error} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Ad, soyad *" value={values.full_name} required minLength={2} onChange={(e) => setValues({ ...values, full_name: e.target.value })} />
          <Input label="İşçi nömrəsi" type="number" min={1} value={values.employee_number ?? ''} onChange={(e) => setValues({ ...values, employee_number: e.target.value })} />
          <Select
            label="Faktiki status"
            value={values.Attrition ?? ''}
            onChange={(v) => setValues({ ...values, Attrition: v })}
            options={[{ value: 'No', label: 'Fəal (qalıb)' }, { value: 'Yes', label: 'Ayrılıb' }]}
            placeholder="Naməlum (yeni işçi)"
          />
        </div>
        <FeatureFields meta={meta} values={values} onChange={setValues} columns={4} />
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>Ləğv et</Button>
          <Button type="submit" loading={saving}>{employee ? 'Yadda saxla' : 'Əlavə et'}</Button>
        </div>
        <p className="text-xs text-ink-2">Yadda saxladıqdan sonra işçinin risk səviyyəsi model tərəfindən avtomatik hesablanır.</p>
      </form>
    </Modal>
  )
}

export default function Employees() {
  const { isAdmin } = useAuth()
  const navigate = useNavigate()
  const { meta } = useMeta()
  const { data: options } = useApi('/dashboard/filters')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ department: '', risk_level: '', status: '' })
  const [sort, setSort] = useState({ by: 'risk_probability', dir: 'desc' })
  const [page, setPage] = useState(1)
  const [modal, setModal] = useState({ open: false, employee: null })
  const [toDelete, setToDelete] = useState(null)
  const [notice, setNotice] = useState(null)
  const [actionError, setActionError] = useState(null)
  const q = useDebounced(search)

  const params = useMemo(
    () => ({
      page, page_size: 15, sort_by: sort.by, sort_dir: sort.dir,
      ...(q && { search: q }),
      ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
    }),
    [page, sort, q, filters],
  )
  const { data, loading, error, reload } = useApi('/employees', params)

  useEffect(() => setPage(1), [q, filters])

  const toggleSort = (key) =>
    setSort((s) => (s.by === key ? { by: key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { by: key, dir: 'desc' }))

  const flash = (msg) => {
    setNotice(msg)
    setTimeout(() => setNotice(null), 3500)
  }

  async function confirmDelete() {
    try {
      await api.delete(`/employees/${toDelete.id}`)
      flash(`${toDelete.full_name} silindi`)
      setToDelete(null)
      reload()
    } catch (err) {
      setActionError(errorMessage(err))
      setToDelete(null)
    }
  }

  return (
    <>
      <PageHeader
        title="İşçilər"
        subtitle="Bütün işçilər və onların proqnozlaşdırılan ayrılma riski"
        actions={<Button icon={Plus} onClick={() => setModal({ open: true, employee: null })} disabled={!meta}>Yeni işçi</Button>}
      />

      {notice && <div className="mb-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</div>}
      <div className="mb-4"><ErrorAlert message={actionError} /></div>

      <Card>
        <div className="grid gap-3 border-b border-line p-4 md:grid-cols-[1fr_200px_170px_170px]">
          <label className="relative block">
            <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ad, işçi nömrəsi və ya vəzifə üzrə axtar..."
              className="h-10 w-full rounded-lg border border-line pr-3 pl-9 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
            />
          </label>
          <Select value={filters.department} onChange={(v) => setFilters({ ...filters, department: v })} options={opts('Department', options?.departments)} placeholder="Bütün şöbələr" />
          <Select
            value={filters.risk_level}
            onChange={(v) => setFilters({ ...filters, risk_level: v })}
            options={[{ value: 'high', label: 'Yüksək risk' }, { value: 'medium', label: 'Orta risk' }, { value: 'low', label: 'Aşağı risk' }]}
            placeholder="Bütün risklər"
          />
          <Select
            value={filters.status}
            onChange={(v) => setFilters({ ...filters, status: v })}
            options={[{ value: 'active', label: 'Fəal' }, { value: 'left', label: 'Ayrılıb' }]}
            placeholder="Bütün statuslar"
          />
        </div>

        {error ? (
          <div className="p-4"><ErrorAlert message={error} onRetry={reload} /></div>
        ) : !data ? (
          <Loading />
        ) : data.items.length === 0 ? (
          q || Object.values(filters).some(Boolean) ? (
            <EmptyState icon={Users} title="İşçi tapılmadı" text="Axtarış və ya filtrləri dəyişməyə cəhd edin." />
          ) : (
            <EmptyState
              icon={Users}
              title="Hələ işçi yoxdur"
              text="İşçiləri bir-bir əlavə edə və ya bütün siyahını Excel/CSV faylı ilə Data mərkəzindən yükləyə bilərsiniz."
              action={
                <Button icon={Database} onClick={() => navigate('/data')}>
                  Data mərkəzinə keç
                </Button>
              }
            />
          )
        ) : (
          <div className={`overflow-x-auto ${loading ? 'opacity-60' : ''}`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-slate-50 text-left text-xs text-ink-2">
                  {COLUMNS.map((c) => (
                    <th key={c.key} className={`px-3 py-3 font-medium whitespace-nowrap ${c.num ? 'text-right' : ''}`}>
                      {c.sortable ? (
                        <button onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 hover:text-ink">
                          {c.label}
                          {sort.by === c.key ? (sort.dir === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />) : <ArrowUpDown size={13} className="opacity-40" />}
                        </button>
                      ) : (
                        c.label
                      )}
                    </th>
                  ))}
                  <th className="px-3 py-3 text-right font-medium">Əməliyyatlar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70">
                    <td className="tabular px-3 py-3 text-ink-2">{e.employee_number ?? '—'}</td>
                    <td className="px-3 py-3 font-medium whitespace-nowrap">{e.full_name}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{(valueLabel('Department', e.Department) ?? '—')}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{(valueLabel('JobRole', e.JobRole) ?? '—')}</td>
                    <td className="tabular px-3 py-3 text-right">{e.Age ?? '—'}</td>
                    <td className="tabular px-3 py-3 text-right">{fmtMoney(e.MonthlyIncome)}</td>
                    <td className="tabular px-3 py-3 text-right">{e.YearsAtCompany == null ? '—' : `${e.YearsAtCompany} il`}</td>
                    <td className="px-3 py-3">{(valueLabel('OverTime', e.OverTime) ?? '—')}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {e.Attrition === 'Yes' ? <span className="text-ink-2">Ayrılıb</span> : e.Attrition === 'No' ? 'Fəal' : <span className="text-ink-2">Yeni</span>}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap"><RiskBadge level={e.risk_level} probability={e.risk_probability} /></td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-0.5">
                        <IconBtn title="Proqnoz və izah" icon={Target} disabled={!meta?.has_model} onClick={() => navigate(`/predict?employee=${e.id}`)} />
                        <IconBtn title="What-if simulyasiyası" icon={SlidersHorizontal} disabled={!meta?.has_model} onClick={() => navigate(`/whatif?employee=${e.id}`)} />
                        <IconBtn title="Redaktə et" icon={Pencil} onClick={() => setModal({ open: true, employee: e })} disabled={!meta} />
                        {isAdmin && <IconBtn title="Sil" icon={Trash2} danger onClick={() => setToDelete(e)} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />}
      </Card>

      {meta && (
        <EmployeeModal
          open={modal.open}
          employee={modal.employee}
          meta={meta}
          onClose={() => setModal({ open: false, employee: null })}
          onSaved={(emp, edited) => {
            setModal({ open: false, employee: null })
            flash(
              `${emp.full_name} ${edited ? 'yeniləndi' : 'əlavə edildi'}` +
                (emp.risk_probability != null ? ` — risk: ${(emp.risk_probability * 100).toFixed(0)}%` : ''),
            )
            reload()
          }}
        />
      )}

      <Modal open={Boolean(toDelete)} onClose={() => setToDelete(null)} title="İşçini sil">
        <p className="text-sm">
          <span className="font-medium">{toDelete?.full_name}</span> adlı işçini silmək istədiyinizə əminsiniz? Bu əməliyyat geri qaytarıla bilməz.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setToDelete(null)}>Ləğv et</Button>
          <Button variant="danger" icon={Trash2} onClick={confirmDelete}>Sil</Button>
        </div>
      </Modal>
    </>
  )
}

function IconBtn({ icon: Icon, title, danger, ...rest }) {
  return (
    <button
      title={title}
      aria-label={title}
      className={`rounded-md p-1.5 transition-colors disabled:opacity-40 ${danger ? 'text-ink-2 hover:bg-red-50 hover:text-red-700' : 'text-ink-2 hover:bg-slate-100 hover:text-ink'}`}
      {...rest}
    >
      <Icon size={16} />
    </button>
  )
}
