/**
 * Dashboard: KPI-lar (o cümlədən riskin maliyyə qiyməti), avtomatik nəticələr, şöbə/vəzifə üzrə attrition,
 * risk paylanması və ən riskli işçilər. Datası olmayan yeni şirkət üçün başlanğıc bələdçisi.
 */
import {
  AlertTriangle, ArrowRight, BrainCircuit, Clock, Database, Lightbulb, Target, TrendingDown, Upload, Users, Wallet,
} from 'lucide-react'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { RateBarChart, StackedCountChart } from '../components/charts'
import { Card, CardHeader, ErrorAlert, KpiCard, Loading, PageHeader, RiskBadge } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useTraining } from '../context/TrainingContext'
import { useApi } from '../hooks/useApi'
import { modelLabel } from '../lib/colors'
import { RISK, fmtDate, fmtMoney, fmtMoneyShort, fmtNum, fmtPct, valueLabel } from '../lib/labels'

/** Yeni şirkət üçün başlanğıc: 3 addım. */
function Onboarding() {
  const { isAdmin, organization } = useAuth()
  const steps = [
    [Upload, 'Datanı yükləyin', 'Excel və ya CSV — mövcud və keçmiş işçilər. Sütun adları istənilən formada ola bilər.'],
    [BrainCircuit, 'Model öyrədilir', '4 alqoritm sizin datanızla müqayisə olunur, ən yaxşısı avtomatik seçilir (1–2 dəqiqə).'],
    [Target, 'Qərar verin', 'Kim, niyə gedə bilər, şirkətə nəyə başa gələr və hansı tədbir sərfəlidir.'],
  ]
  return (
    <Card className="overflow-hidden">
      <div className="bg-gradient-to-br from-brand-700 to-brand-500 px-8 py-10 text-white">
        <p className="text-sm text-white/80">Xoş gəlmisiniz, {organization?.name}</p>
        <h2 className="mt-1 text-2xl font-semibold">Şirkətinizə xüsusi kadr axını modelini 3 addımda qurun</h2>
        <p className="mt-2 max-w-2xl text-sm text-white/85">
          Sistem sizin işçi datanız əsasında öyrənir — ümumi şablon yox, məhz sizin şirkətinizin qanunauyğunluqları.
        </p>
      </div>
      <div className="grid gap-6 p-8 md:grid-cols-3">
        {steps.map(([Icon, title, text], i) => (
          <div key={title} className="flex gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <Icon size={20} aria-hidden />
            </span>
            <div>
              <p className="text-xs font-semibold text-ink-2">ADDIM {i + 1}</p>
              <p className="font-medium">{title}</p>
              <p className="mt-1 text-sm text-ink-2">{text}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-8 py-5">
        <p className="text-sm text-ink-2">
          {isAdmin ? 'Faylınız hazır deyilsə, nümunə faylla bütün prosesi 1 dəqiqəyə sınaya bilərsiniz.' : 'Data yükləmək üçün şirkət admininə müraciət edin.'}
        </p>
        {isAdmin && (
          <Link to="/data" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-5 text-sm font-medium text-white hover:bg-brand-600">
            <Database size={16} /> Data mərkəzinə keç <ArrowRight size={16} />
          </Link>
        )}
      </div>
    </Card>
  )
}

/** Avtomatik nəticə mətnləri — backend struktur verir, mətn burada qurulur. */
function insightText(it) {
  if (it.type === 'group')
    return {
      icon: TrendingDown,
      title: `${it.dimension_label}: ${valueLabel(it.dimension, it.value)}`,
      text: `Ayrılma faizi ${fmtPct(it.rate)} — şirkət ortalamasından ${String(it.ratio).replace('.', ',')} dəfə yüksək (${fmtNum(it.count)} işçi).`,
    }
  if (it.type === 'overtime_high_risk')
    return {
      icon: Clock,
      title: 'Əlavə iş saatı risk mənbəyidir',
      text: `Yüksək riskli ${fmtNum(it.count)} fəal işçinin ${fmtPct(it.share, 0)}-i əlavə iş saatı ilə çalışır.`,
    }
  return { icon: BrainCircuit, title: 'Riskin əsas faktoru', text: `Modelə görə ayrılma ehtimalına ən çox təsir edən: «${it.label}».` }
}

function Insights({ items }) {
  if (!items?.length) return null
  return (
    <Card className="mt-6">
      <CardHeader title="Avtomatik nəticələr" subtitle="Sistemin datanızda tapdığı diqqətə layiq qanunauyğunluqlar" action={<Lightbulb size={18} className="text-warn" aria-hidden />} />
      <div className="grid gap-3 px-5 pb-5 md:grid-cols-2 xl:grid-cols-3">
        {items.map((it, i) => {
          const t = insightText(it)
          return (
            <div key={i} className="flex gap-3 rounded-lg border border-line p-4">
              <span className="h-fit rounded-lg bg-slate-100 p-2 text-ink">
                <t.icon size={16} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{t.title}</p>
                <p className="mt-0.5 text-sm text-ink-2">{t.text}</p>
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function RiskDistribution({ dist }) {
  const total = (dist.low || 0) + (dist.medium || 0) + (dist.high || 0) || 1
  return (
    <div className="px-5 pb-5">
      {/* Seqmentli bar: hər hissə arasında 2px boşluq */}
      <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded">
        {['low', 'medium', 'high'].map((lvl) => (
          <div
            key={lvl}
            title={`${RISK[lvl].label}: ${dist[lvl] || 0}`}
            style={{ width: `${((dist[lvl] || 0) / total) * 100}%`, background: RISK[lvl].color }}
          />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3">
        {['low', 'medium', 'high'].map((lvl) => (
          <div key={lvl}>
            <RiskBadge level={lvl} />
            <p className="tabular mt-1.5 text-xl font-semibold">{fmtNum(dist[lvl] || 0)}</p>
            <p className="tabular text-xs text-ink-2">{fmtPct((dist[lvl] || 0) / total)}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { organization } = useAuth()
  const { modelRevision } = useTraining()
  const { data, loading, error, reload } = useApi('/dashboard')
  useEffect(() => {
    if (modelRevision) reload()
  }, [modelRevision, reload])

  if (loading && !data) return <Loading />
  if (error) return <ErrorAlert message={error} onRetry={reload} />
  const { kpis } = data
  const header = (
    <PageHeader title="İdarə paneli" subtitle={`${organization?.name ?? ''} — işçi axınının vəziyyəti, proqnozlaşdırılan risklər və onların maliyyə qiyməti`} />
  )
  if (!data.has_data)
    return (
      <>
        {header}
        <Onboarding />
      </>
    )

  return (
    <>
      {header}
      {!data.model && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="flex items-center gap-2">
            <AlertTriangle size={16} aria-hidden /> Data yüklənib, lakin model hələ öyrədilməyib — risk proqnozları göstərilmir.
          </span>
          <Link to="/data" className="font-medium underline underline-offset-2">
            Data mərkəzi
          </Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Ümumi işçi sayı"
          value={fmtNum(kpis.total_employees)}
          hint={`${fmtNum(kpis.active_employees)} fəal · ${fmtNum(kpis.left_employees)} ayrılıb`}
          icon={Users}
        />
        <KpiCard
          label="Faktiki ayrılma faizi"
          value={fmtPct(kpis.attrition_rate)}
          hint="Tarixi data üzrə ayrılanların payı"
          icon={TrendingDown}
          tone="warn"
        />
        <KpiCard
          label="Yüksək riskli fəal işçilər"
          value={fmtNum(kpis.high_risk_active)}
          hint={
            kpis.high_risk_replacement_cost
              ? `Onları əvəzləmək: ${fmtMoneyShort(kpis.high_risk_replacement_cost)} · ${fmtNum(kpis.medium_risk_active)} orta riskli`
              : `Orta risk: ${fmtPct(kpis.avg_risk_active)} · ${fmtNum(kpis.medium_risk_active)} orta riskli`
          }
          icon={AlertTriangle}
          tone="danger"
        />
        <KpiCard
          label="Gözlənilən itki (fəal işçilər)"
          value={fmtMoneyShort(kpis.expected_loss)}
          hint={`Ehtimal × maaş × ${String(kpis.replacement_cost_months).replace('.', ',')} ay əvəzləmə xərci`}
          icon={Wallet}
          tone="warn"
        />
      </div>

      <Insights items={data.insights} />

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Şöbələr üzrə ayrılma faizi" subtitle="Tarixi datada ayrılan işçilərin payı" />
          <div className="px-2 pb-4">
            <RateBarChart data={data.by_department} nameFormatter={(n) => valueLabel('Department', n)} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Fəal işçilərin risk paylanması" subtitle={`Model: ${data.model?.name ? modelLabel(data.model.name) : '—'}`} />
          <RiskDistribution dist={data.risk_distribution} />
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Vəzifələr üzrə ayrılma faizi" subtitle="Ən yüksəkdən aşağıya" />
          <div className="px-2 pb-4">
            <RateBarChart data={data.by_job_role} nameFormatter={(n) => valueLabel('JobRole', n)} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Yaş qrupları üzrə işçilər" subtitle="Qalan və ayrılan işçilərin sayı" />
          <div className="px-2 pb-4">
            <StackedCountChart data={data.by_age_group} height={290} />
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Ən yüksək riskli fəal işçilər"
            subtitle="Dərhal diqqət tələb edənlər"
            action={
              <Link to="/employees" className="text-sm font-medium text-brand-600 hover:underline">
                Hamısına bax
              </Link>
            }
          />
          <ul className="divide-y divide-line px-5 pb-2">
            {data.top_risk.length === 0 && <li className="py-6 text-center text-sm text-ink-2">Risk hesablanmış fəal işçi yoxdur</li>}
            {data.top_risk.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{e.full_name}</p>
                  <p className="truncate text-xs text-ink-2">
                    {[valueLabel('JobRole', e.job_role), valueLabel('Department', e.department)].filter(Boolean).join(' · ') || '—'}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {e.monthly_income != null && (
                    <span className="tabular hidden text-xs text-ink-2 sm:inline" title="Əvəzləmə xərci">
                      {fmtMoney(e.monthly_income * kpis.replacement_cost_months)}
                    </span>
                  )}
                  <RiskBadge level={e.probability >= 0.65 ? 'high' : e.probability >= 0.35 ? 'medium' : 'low'} probability={e.probability} />
                  <Link to={`/whatif?employee=${e.id}`} className="text-xs font-medium text-brand-600 hover:underline">
                    Simulyasiya
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-brand-50 p-2 text-brand-600">
              <BrainCircuit size={20} />
            </span>
            <div>
              <p className="text-sm text-ink-2">Aktiv model</p>
              <p className="font-semibold">{data.model?.name ? modelLabel(data.model.name) : 'Öyrədilməyib'}</p>
            </div>
          </div>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-ink-2">Test ROC-AUC</dt>
              <dd className="tabular font-medium">{data.model?.roc_auc?.toFixed(3) ?? '—'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-2">Xüsusiyyət sayı</dt>
              <dd className="tabular font-medium">{data.model?.n_features ?? '—'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-2">Son öyrətmə</dt>
              <dd className="font-medium">{fmtDate(data.model?.trained_at)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-2">Orta aylıq maaş</dt>
              <dd className="tabular font-medium">{fmtMoney(kpis.avg_monthly_income)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-2">Əlavə iş saatı ilə çalışanlar</dt>
              <dd className="tabular font-medium">{fmtPct(kpis.overtime_rate)}</dd>
            </div>
          </dl>
          {data.by_overtime.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="mb-2 text-xs font-medium text-ink-2">Əlavə iş saatına görə ayrılma</p>
            {data.by_overtime.map((g) => (
              <div key={g.name} className="mb-2">
                <div className="mb-1 flex justify-between text-xs">
                  <span>{g.name === 'Yes' ? 'Əlavə işləyənlər' : 'Əlavə işləməyənlər'}</span>
                  <span className="tabular font-medium">{fmtPct(g.attrition_rate)}</span>
                </div>
                <div className="h-2 rounded bg-slate-100">
                  <div className="h-2 rounded bg-brand-500" style={{ width: `${g.attrition_rate * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          )}
          <Link to="/models" className="mt-3 inline-block text-sm font-medium text-brand-600 hover:underline">
            Model müqayisəsinə keç →
          </Link>
        </Card>
      </div>
    </>
  )
}
