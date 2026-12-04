/** Giriş və şirkət qeydiyyatı səhifəsi. */
import { BrainCircuit, Building2, Database, ShieldCheck, SlidersHorizontal, Wallet } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { errorMessage } from '../api/client'
import ThemeToggle from '../components/ThemeToggle'
import { Button, ErrorAlert, Input } from '../components/ui'
import { useAuth } from '../context/AuthContext'

const EMPTY = { username: '', password: '', email: '', full_name: '', company_name: '', industry: '' }

const FEATURES = [
  [Database, 'Öz HR datanızı yükləyin — Excel/CSV, Azərbaycan dilində sütunlar avtomatik tanınır'],
  [BrainCircuit, 'Şirkətinizə xüsusi model: 4 alqoritm müqayisə olunur, ən yaxşısı seçilir'],
  [ShieldCheck, 'SHAP ilə hər proqnozun şəffaf izahı və konkret tövsiyələr'],
  [Wallet, 'Riskin manatla qiyməti: gözlənilən itki və tədbirin xalis faydası'],
  [SlidersHorizontal, 'Ssenari simulyatoru, risk seqmentləri və model versiyaları'],
]

export default function Login() {
  const { login, registerCompany } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function onSubmit(e) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      if (mode === 'login') {
        await login(form.username.trim(), form.password)
        navigate('/')
      } else {
        await registerCompany({ ...form, username: form.username.trim(), company_name: form.company_name.trim() })
        navigate('/data') // yeni şirkət — birbaşa data yükləməyə
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      {/* Sol: təqdimat paneli */}
      <div className="hidden flex-col justify-between bg-gradient-to-br from-brand-700 to-brand-500 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="h-10 w-10 rounded-lg ring-2 ring-white/30" />
          <span className="text-lg font-semibold">KadrRadar</span>
        </div>
        <div>
          <h1 className="text-4xl leading-tight font-semibold">
            İşçi axınını əvvəlcədən görün, <br /> vaxtında qərar verin.
          </h1>
          <p className="mt-4 max-w-md text-white/80">
            Hər şirkət üçün öz datası əsasında öyrədilən HR qərar dəstək sistemi: kim, niyə və nə qədər xərclə gedə
            bilər — və bunun qarşısını necə almaq olar.
          </p>
          <ul className="mt-10 space-y-4 text-sm">
            {FEATURES.map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-3">
                <span className="shrink-0 rounded-lg bg-white/15 p-2">
                  <Icon size={18} />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/60">Datanız yalnız şirkətinizə görünür — hər şirkətin datası və modeli ayrıdır</p>
      </div>

      {/* Sağ: forma */}
      <div className="relative flex items-center justify-center bg-surface p-6">
        <ThemeToggle className="absolute top-4 right-4" />
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-semibold">{mode === 'login' ? 'Sistemə daxil olun' : 'Şirkətinizi qeydiyyatdan keçirin'}</h2>
          <p className="mt-1 text-sm text-ink-2">
            {mode === 'login'
              ? 'Hesabınızın məlumatlarını daxil edin'
              : 'Siz şirkətin admini olacaqsınız — komandanı sonra dəvət edə bilərsiniz'}
          </p>

          <div className="mt-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm" role="tablist">
            {[
              ['login', 'Giriş'],
              ['register', 'Şirkət qeydiyyatı'],
            ].map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => {
                  setMode(m)
                  setError(null)
                }}
                className={`rounded-md py-1.5 font-medium transition ${mode === m ? 'bg-white shadow-sm' : 'text-ink-2'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <ErrorAlert message={error} />
            {mode === 'register' && (
              <div className="space-y-4 rounded-lg border border-line p-4">
                <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-ink-2 uppercase">
                  <Building2 size={14} /> Şirkət
                </p>
                <Input label="Şirkətin adı" value={form.company_name} onChange={set('company_name')} required minLength={2} />
                <Input label="Sahə (məs. Bank, Pərakəndə, IT)" value={form.industry} onChange={set('industry')} />
              </div>
            )}
            <Input label="İstifadəçi adı" value={form.username} onChange={set('username')} required autoComplete="username" />
            {mode === 'register' && (
              <>
                <Input label="Ad, soyad" value={form.full_name} onChange={set('full_name')} />
                <Input label="E-poçt" type="email" value={form.email} onChange={set('email')} required />
              </>
            )}
            <Input
              label="Şifrə"
              type="password"
              value={form.password}
              onChange={set('password')}
              required
              minLength={mode === 'register' ? 6 : undefined}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
            <Button type="submit" loading={loading} className="w-full">
              {mode === 'login' ? 'Daxil ol' : 'Şirkəti yarat və başla'}
            </Button>
          </form>
          {mode === 'login' && (
            <p className="mt-6 rounded-lg bg-slate-100 px-4 py-3 text-xs text-ink-2">
              Demo şirkət (IBM datası): <span className="font-mono text-ink">admin</span> /{' '}
              <span className="font-mono text-ink">admin123</span>
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
