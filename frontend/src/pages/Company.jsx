/** Şirkət parametrləri (valyuta, işçini əvəzləmə xərci) və komanda idarəsi. */
import { Building2, Info, Save, Shield, Trash2, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import api, { errorMessage } from '../api/client'
import { Button, Card, CardHeader, ErrorAlert, Input, Loading, Modal, PageHeader, Select } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useApi } from '../hooks/useApi'
import { fmtDate } from '../lib/labels'

const CURRENCIES = [
  { value: 'AZN', label: 'AZN — Azərbaycan manatı (₼)' },
  { value: 'USD', label: 'USD — ABŞ dolları ($)' },
  { value: 'EUR', label: 'EUR — Avro (€)' },
  { value: 'TRY', label: 'TRY — Türk lirəsi (₺)' },
  { value: 'RUB', label: 'RUB — Rus rublu (₽)' },
  { value: 'GBP', label: 'GBP — Funt sterlinq (£)' },
]
const ROLES = [
  { value: 'hr_manager', label: 'HR menecer' },
  { value: 'admin', label: 'Administrator' },
]
const EMPTY_USER = { username: '', full_name: '', email: '', password: '', role: 'hr_manager' }

function SettingsCard() {
  const { organization, isAdmin, updateOrganization } = useAuth()
  const [form, setForm] = useState(organization)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => setForm(organization), [organization])
  if (!form) return null
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setMsg(null)
    try {
      const { data } = await api.patch('/org', {
        name: form.name.trim(),
        industry: form.industry,
        currency: form.currency,
        replacement_cost_months: Number(form.replacement_cost_months),
      })
      updateOrganization(data)
      setMsg('Parametrlər yadda saxlanıldı')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Şirkət parametrləri" subtitle="Maliyyə hesablamaları (gözlənilən itki, ssenari analizi) bu parametrlərə əsaslanır" />
      <form onSubmit={save} className="space-y-4 px-5 pb-5">
        <ErrorAlert message={error} />
        {msg && <p className="rounded-lg bg-green-50 px-4 py-2.5 text-sm text-green-800">{msg}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Şirkətin adı" value={form.name} onChange={(e) => set('name')(e.target.value)} disabled={!isAdmin || form.is_demo} required minLength={2} />
          <Input label="Sahə" value={form.industry ?? ''} onChange={(e) => set('industry')(e.target.value)} disabled={!isAdmin} />
          <Select label="Valyuta" value={form.currency} onChange={set('currency')} options={CURRENCIES} className={!isAdmin ? 'pointer-events-none opacity-60' : ''} />
          <Input
            label="Bir işçini əvəzləmə xərci (aylıq maaş ilə)"
            type="number"
            step="0.5"
            min="0.5"
            max="36"
            value={form.replacement_cost_months}
            onChange={(e) => set('replacement_cost_months')(e.target.value)}
            disabled={!isAdmin}
            required
          />
        </div>
        <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-4 py-3 text-xs leading-relaxed text-ink-2">
          <Info size={15} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            Bir işçinin ayrılması şirkətə axtarış, müsahibə, adaptasiya və itirilmiş məhsuldarlıq xərci yaradır. Beynəlxalq
            araşdırmalar bunu illik maaşın 30–200%-i (≈ 4–24 aylıq maaş) qiymətləndirir; mütəxəssis vəzifələri üçün daha çox.
            Sistem gözlənilən itkini <span className="font-medium text-ink">ehtimal × aylıq maaş × bu əmsal</span> kimi hesablayır.
          </span>
        </div>
        {isAdmin && (
          <div className="flex justify-end">
            <Button type="submit" icon={Save} loading={saving}>
              Yadda saxla
            </Button>
          </div>
        )}
      </form>
    </Card>
  )
}

function TeamCard() {
  const { user: me, isAdmin } = useAuth()
  const users = useApi('/org/users')
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_USER)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [toDelete, setToDelete] = useState(null)

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }))

  async function create(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.post('/org/users', { ...form, username: form.username.trim() })
      setOpen(false)
      setForm(EMPTY_USER)
      users.reload()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function changeRole(u, role) {
    try {
      await api.patch(`/org/users/${u.id}/role`, { role })
      users.reload()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await api.delete(`/org/users/${toDelete.id}`)
      setToDelete(null)
      users.reload()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Komanda"
        subtitle="Administrator: data yükləyir, modeli öyrədir, komandanı idarə edir · HR menecer: proqnoz və analiz"
        action={
          isAdmin && (
            <Button size="sm" icon={UserPlus} onClick={() => setOpen(true)}>
              Üzv əlavə et
            </Button>
          )
        }
      />
      {users.loading && !users.data ? (
        <Loading />
      ) : users.error || (error && !open && !toDelete) ? (
        <div className="px-5 pb-5">
          <ErrorAlert message={users.error || error} onRetry={users.error ? users.reload : () => setError(null)} />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-y border-line bg-slate-50">
                <th className="px-5 py-2.5 font-medium">İstifadəçi</th>
                <th className="px-3 py-2.5 font-medium">E-poçt</th>
                <th className="px-3 py-2.5 font-medium">Rol</th>
                <th className="px-3 py-2.5 font-medium">Qoşulub</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.data.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold">
                        {(u.full_name || u.username).charAt(0).toUpperCase()}
                      </span>
                      <div className="leading-tight">
                        <p className="font-medium">
                          {u.full_name || u.username} {u.id === me?.id && <span className="text-xs font-normal text-ink-2">(siz)</span>}
                        </p>
                        <p className="text-xs text-ink-2">@{u.username}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">{u.email}</td>
                  <td className="px-3 py-2.5">
                    {isAdmin && u.id !== me?.id ? (
                      <select
                        aria-label={`${u.username} rolu`}
                        value={u.role}
                        onChange={(e) => changeRole(u, e.target.value)}
                        className="h-8 rounded-lg border border-line bg-white px-2 text-sm"
                      >
                        {ROLES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-sm">
                        {u.role === 'admin' && <Shield size={13} className="text-brand-600" aria-hidden />}
                        {ROLES.find((r) => r.value === u.role)?.label}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-ink-2">{fmtDate(u.created_at)}</td>
                  <td className="px-5 py-2.5 text-right">
                    {isAdmin && u.id !== me?.id && (
                      <button
                        onClick={() => setToDelete(u)}
                        className="rounded-md p-1.5 text-ink-2 hover:bg-red-50 hover:text-critical"
                        aria-label={`${u.username} sil`}
                        title="Sil"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} title="Komandaya üzv əlavə et" onClose={() => setOpen(false)}>
        <form onSubmit={create} className="space-y-4">
          <ErrorAlert message={error} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="İstifadəçi adı" value={form.username} onChange={set('username')} required minLength={3} />
            <Input label="Ad, soyad" value={form.full_name} onChange={set('full_name')} />
            <Input label="E-poçt" type="email" value={form.email} onChange={set('email')} required />
            <Input label="İlkin şifrə" type="password" value={form.password} onChange={set('password')} required minLength={6} autoComplete="new-password" />
          </div>
          <Select label="Rol" value={form.role} onChange={set('role')} options={ROLES} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Ləğv et
            </Button>
            <Button type="submit" loading={busy} icon={UserPlus}>
              Əlavə et
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(toDelete)} title="Üzv silinsin?" onClose={() => setToDelete(null)}>
        <p className="text-sm text-ink-2">
          <span className="font-medium text-ink">{toDelete?.full_name || toDelete?.username}</span> komandadan silinəcək və sistemə daxil ola
          bilməyəcək. Onun proqnoz tarixçəsi saxlanılır.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setToDelete(null)}>
            Ləğv et
          </Button>
          <Button variant="danger" loading={busy} onClick={remove}>
            Sil
          </Button>
        </div>
      </Modal>
    </Card>
  )
}

export default function Company() {
  const { organization } = useAuth()
  return (
    <>
      <PageHeader
        title="Şirkət və komanda"
        subtitle={organization?.is_demo ? 'Demo şirkət — IBM HR Analytics datası ilə' : 'Şirkətinizin parametrləri və istifadəçiləri'}
        actions={
          <span className="inline-flex items-center gap-2 text-sm text-ink-2">
            <Building2 size={16} aria-hidden /> {organization?.name}
          </span>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[2fr_3fr]">
        <SettingsCard />
        <TeamCard />
      </div>
    </>
  )
}
