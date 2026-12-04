/** Təkrar istifadə olunan UI komponentləri. */
import {
  AlertCircle, AlertTriangle, Check, CheckCircle2, ChevronLeft, ChevronRight, DatabaseZap, Loader2, Upload, X, XOctagon,
} from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { RISK } from '../lib/labels'

export function Card({ className = '', children, ...rest }) {
  return (
    <div className={`rounded-xl border border-line bg-white shadow-sm ${className}`} {...rest}>
      {children}
    </div>
  )
}

export function CardHeader({ title, subtitle, action }) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-2">
      <div>
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-ink-2">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function KpiCard({ label, value, hint, icon: Icon, tone = 'default' }) {
  const toneCls = {
    default: 'bg-brand-50 text-brand-600',
    danger: 'bg-red-50 text-red-700',
    warn: 'bg-amber-50 text-amber-700',
    good: 'bg-green-50 text-green-700',
  }[tone]
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <p className="text-sm text-ink-2">{label}</p>
        {Icon && (
          <span className={`rounded-lg p-2 ${toneCls}`}>
            <Icon size={18} aria-hidden />
          </span>
        )}
      </div>
      <p className="tabular mt-2 text-[28px] leading-none font-semibold text-ink">{value}</p>
      {hint && <p className="mt-2 text-xs text-ink-2">{hint}</p>}
    </Card>
  )
}

const RISK_ICON = { low: CheckCircle2, medium: AlertTriangle, high: XOctagon }

/** Risk səviyyəsi — rəng heç vaxt tək deyil: ikon + mətn. */
export function RiskBadge({ level, probability, size = 'sm' }) {
  if (!level) return <span className="text-ink-2">—</span>
  const r = RISK[level]
  const Icon = RISK_ICON[level]
  const pad = size === 'lg' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-medium ring-1 ring-inset ${r.bg} ${r.text} ${r.ring} ${pad}`}>
      <Icon size={size === 'lg' ? 15 : 12} aria-hidden style={{ color: r.color }} />
      {r.label}
      {probability !== undefined && <span className="tabular opacity-80">· {(probability * 100).toFixed(0)}%</span>}
    </span>
  )
}

export function Button({ variant = 'primary', size = 'md', loading, icon: Icon, children, className = '', ...rest }) {
  const variants = {
    primary: 'bg-brand-500 text-white hover:bg-brand-600 disabled:bg-brand-500/50',
    secondary: 'bg-white text-ink border border-line hover:bg-slate-50 disabled:opacity-50',
    danger: 'bg-critical text-white hover:bg-red-700 disabled:opacity-50',
    ghost: 'text-ink-2 hover:bg-slate-100 hover:text-ink disabled:opacity-50',
  }
  const sizes = { sm: 'h-8 px-3 text-xs', md: 'h-10 px-4 text-sm' }
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : Icon && <Icon size={16} aria-hidden />}
      {children}
    </button>
  )
}

export function Loading({ text = 'Yüklənir...' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-2">
      <Loader2 size={18} className="animate-spin" /> {text}
    </div>
  )
}

export function ErrorAlert({ message, onRetry }) {
  if (!message) return null
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <AlertCircle size={18} className="mt-0.5 shrink-0" />
      <div className="flex-1">{message}</div>
      {onRetry && (
        <button onClick={onRetry} className="font-medium underline underline-offset-2">
          Yenidən cəhd et
        </button>
      )}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {Icon && (
        <span className="mb-3 rounded-full bg-slate-100 p-3 text-ink-2">
          <Icon size={22} />
        </span>
      )}
      <p className="font-medium text-ink">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-ink-2">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Modal({ open, title, onClose, children, wide }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-8" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${wide ? 'max-w-5xl' : 'max-w-lg'} rounded-xl bg-white shadow-xl`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-md p-1 text-ink-2 hover:bg-slate-100" aria-label="Bağla">
            <X size={18} />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  )
}

export function Select({ label, value, onChange, options, placeholder, className = '' }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1 block text-xs font-medium text-ink-2">{label}</span>}
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full rounded-lg border border-line bg-white px-3 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Input({ label, className = '', ...rest }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1 block text-xs font-medium text-ink-2">{label}</span>}
      <input
        className="h-10 w-full rounded-lg border border-line bg-white px-3 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
        {...rest}
      />
    </label>
  )
}

export function Pagination({ page, pages, total, onChange }) {
  return (
    <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-ink-2">
      <span className="tabular">Cəmi: {total.toLocaleString('az-AZ')}</span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Əvvəlki
        </Button>
        <span className="tabular px-2">
          {page} / {pages}
        </span>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Növbəti <ChevronRight size={16} />
        </Button>
      </div>
    </div>
  )
}

/** Recharts üçün vahid tooltip: dəyər qabaqda (qalın), seriya adı arxada. */
export function ChartTooltip({ active, payload, label, formatter, labelFormatter }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-lg">
      {label !== undefined && <p className="mb-1 font-medium text-ink">{labelFormatter ? labelFormatter(label) : label}</p>}
      {payload.map((p) => (
        <div key={p.dataKey ?? p.name} className="flex items-center gap-2 py-0.5">
          <span className="h-0.5 w-3 rounded" style={{ background: p.color || p.payload?.fill }} />
          <span className="tabular font-semibold text-ink">{formatter ? formatter(p.value, p.name, p) : p.value}</span>
          <span className="text-ink-2">{p.name}</span>
        </div>
      ))}
    </div>
  )
}

/** Qrafik altında legend (≥2 seriya üçün). */
export function Legend({ items }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 pb-1 text-xs text-ink-2">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          <span className={it.line ? 'h-0.5 w-4 rounded' : 'h-2.5 w-2.5 rounded-sm'} style={{ background: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  )
}

/** Şirkətin hələ modeli olmadıqda göstərilən vəziyyət — istifadəçini Data mərkəzinə yönləndirir. */
export function NoModelState({ text }) {
  return (
    <Card>
      <EmptyState
        icon={DatabaseZap}
        title="Şirkətiniz üçün hələ model öyrədilməyib"
        text={
          text ??
          'Proqnoz üçün əvvəlcə işçi datanızı (Excel/CSV) yükləyin. Sistem sütunları avtomatik tanıyacaq və şirkətinizə xüsusi model öyrədəcək.'
        }
        action={
          <Link
            to="/data"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600"
          >
            <Upload size={16} /> Data mərkəzinə keç
          </Link>
        }
      />
    </Card>
  )
}

/** API xətası: 'no_model' kodunda NoModelState, qalan hallarda adi xəta. */
export function ApiError({ error, code, onRetry }) {
  if (code === 'no_model') return <NoModelState />
  return <ErrorAlert message={error} onRetry={onRetry} />
}

/** Addım indikatoru (sehrbazlar üçün). */
export function Steps({ steps, current }) {
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm">
      {steps.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo'
        return (
          <li key={s} className="flex items-center gap-2">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                state === 'done'
                  ? 'bg-brand-500 text-white'
                  : state === 'current'
                    ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-500'
                    : 'bg-slate-100 text-ink-2'
              }`}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              {state === 'done' ? <Check size={14} /> : i + 1}
            </span>
            <span className={state === 'todo' ? 'text-ink-2' : 'font-medium text-ink'}>{s}</span>
            {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-line sm:w-10" />}
          </li>
        )
      })}
    </ol>
  )
}

/** İrəliləyiş zolağı. */
export function ProgressBar({ value, className = '' }) {
  return (
    <div className={`h-2 w-full overflow-hidden rounded-full bg-slate-100 ${className}`} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand-500 transition-all duration-500" style={{ width: `${value}%` }} />
    </div>
  )
}
