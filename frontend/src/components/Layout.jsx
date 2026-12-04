/** Əsas tərtibat: sol naviqasiya paneli + üst panel + məzmun. */
import {
  BarChart3, BrainCircuit, Building2, Database, FileSpreadsheet, History, LayoutDashboard, Loader2, LogOut, Menu,
  PieChart, SlidersHorizontal, Target, Users, X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import ThemeToggle from './ThemeToggle'
import { useAuth } from '../context/AuthContext'
import { useTraining } from '../context/TrainingContext'

const NAV = [
  { section: 'İcmal' },
  { to: '/', label: 'İdarə paneli', icon: LayoutDashboard, end: true },
  { to: '/analytics', label: 'Data analizi', icon: BarChart3 },
  { to: '/employees', label: 'İşçilər', icon: Users },
  { section: 'Proqnoz' },
  { to: '/predict', label: 'Fərdi proqnoz', icon: Target },
  { to: '/whatif', label: 'Ssenari simulyatoru', icon: SlidersHorizontal },
  { to: '/batch', label: 'Toplu proqnoz', icon: FileSpreadsheet },
  { section: 'Analitika' },
  { to: '/models', label: 'Model müqayisəsi', icon: BrainCircuit },
  { to: '/segments', label: 'Risk seqmentləri', icon: PieChart },
  { to: '/history', label: 'Proqnoz tarixçəsi', icon: History },
  { section: 'Şirkət' },
  { to: '/data', label: 'Data mərkəzi', icon: Database },
  { to: '/company', label: 'Şirkət və komanda', icon: Building2 },
]

function Sidebar({ onNavigate }) {
  const { organization } = useAuth()
  return (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        <img src="/favicon.svg" alt="" className="h-9 w-9" />
        <div className="leading-tight">
          <p className="text-[15px] font-semibold">KadrRadar</p>
          <p className="text-xs text-ink-2">Qərar dəstək sistemi</p>
        </div>
      </div>
      {organization && (
        <Link
          to="/company"
          onClick={onNavigate}
          className="mx-3 mb-1 flex items-center gap-2.5 rounded-lg border border-line px-3 py-2 hover:bg-slate-50"
          title="Şirkət parametrləri"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-semibold text-ink">
            {organization.name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-medium text-ink">{organization.name}</span>
            <span className="block truncate text-[11px] text-ink-2">
              {organization.is_demo ? 'Demo şirkət' : organization.industry || 'Şirkət'} · {organization.currency}
            </span>
          </span>
        </Link>
      )}
      <div className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {NAV.map((item) =>
          item.section ? (
            <p key={item.section} className="px-3 pt-4 pb-1 text-[11px] font-semibold tracking-wider text-ink-2/80 uppercase">
              {item.section}
            </p>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                  isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-ink-2 hover:bg-slate-100 hover:text-ink'
                }`
              }
            >
              <item.icon size={18} aria-hidden />
              {item.label}
            </NavLink>
          ),
        )}
      </div>
    </nav>
  )
}

export default function Layout() {
  const { user, isAdmin, logout } = useAuth()
  const { status, running } = useTraining()
  const [open, setOpen] = useState(false)

  return (
    <div className="flex h-full">
      {/* Masaüstü panel */}
      <aside className="hidden w-64 shrink-0 border-r border-line bg-white lg:block">
        <Sidebar />
      </aside>
      {/* Mobil panel */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white shadow-xl">
            <button className="absolute top-5 right-3 p-1 text-ink-2" onClick={() => setOpen(false)} aria-label="Bağla">
              <X size={18} />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-line bg-white px-4 sm:px-6">
          <button className="rounded-md p-2 text-ink-2 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Menyu">
            <Menu size={20} />
          </button>
          <div className="hidden text-sm text-ink-2 lg:block">İşçi axınının proqnozlaşdırılması</div>
          {running && (
            <Link
              to="/data"
              className="ml-auto mr-4 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700 ring-1 ring-brand-500/20"
              title="Model öyrədilir"
            >
              <Loader2 size={14} className="animate-spin" />
              Model öyrədilir · {status?.stage} · <span className="tabular">{status?.progress ?? 0}%</span>
            </Link>
          )}
          <div className="flex items-center gap-3">
            <div className="text-right leading-tight">
              <p className="text-sm font-medium">{user?.full_name || user?.username}</p>
              <p className="text-xs text-ink-2">{isAdmin ? 'Administrator' : 'HR menecer'}</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-500 text-sm font-semibold text-white">
              {(user?.full_name || user?.username || '?').charAt(0).toUpperCase()}
            </span>
            <ThemeToggle />
            <button onClick={logout} className="rounded-md p-2 text-ink-2 hover:bg-slate-100 hover:text-ink" title="Çıxış" aria-label="Çıxış">
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
