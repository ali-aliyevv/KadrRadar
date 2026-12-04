/** Fərdi proqnoz: forma → ehtimal, risk səviyyəsi, SHAP faktorları və HR tövsiyələri. */
import { RotateCcw, SlidersHorizontal, Target, UserRound } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import api, { errorMessage } from '../api/client'
import EmployeePicker from '../components/EmployeePicker'
import FeatureFields from '../components/FeatureFields'
import { Recommendations, RiskGauge, ShapChart } from '../components/PredictionViews'
import { Button, Card, CardHeader, EmptyState, ErrorAlert, Loading, NoModelState, PageHeader } from '../components/ui'
import { useMeta } from '../hooks/useApi'
import { modelLabel } from '../lib/colors'

export default function Predict() {
  const { meta, error: metaError } = useMeta()
  const [params, setParams] = useSearchParams()
  const [values, setValues] = useState(null)
  const [employee, setEmployee] = useState(null)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (meta && !values) setValues({ ...meta.default })
  }, [meta, values])

  // Bazadakı işçi üçün proqnoz (URL: /predict?employee=ID)
  const predictEmployee = useCallback(async (id) => {
    setLoading(true)
    setError(null)
    try {
      const [{ data: emp }, { data: res }] = await Promise.all([
        api.get(`/employees/${id}`),
        api.post(`/predict/employee/${id}`),
      ])
      setEmployee(emp)
      setValues(Object.fromEntries(Object.keys(meta.default).map((k) => [k, emp[k]])))
      setResult(res)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [meta])

  const empId = params.get('employee')
  useEffect(() => {
    if (meta && empId) predictEmployee(empId)
  }, [meta, empId, predictEmployee])

  async function submit(e) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const { data } = await api.post('/predict', values)
      setResult(data)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  if (metaError) return <ErrorAlert message={metaError} />
  if (meta && !meta.has_model)
    return (
      <>
        <PageHeader title="Fərdi proqnoz" subtitle="İşçinin ayrılma ehtimalı, səbəbləri və tövsiyələr" />
        <NoModelState />
      </>
    )
  if (!meta || !values) return <Loading />

  return (
    <>
      <PageHeader title="Fərdi proqnoz" subtitle="İşçinin məlumatlarını daxil edin və ya bazadan seçin — model ayrılma ehtimalını və səbəblərini göstərəcək" />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="İşçi profili" subtitle={employee ? `Seçilmiş: ${employee.full_name}` : 'Əl ilə daxil etmə'} />
          <form onSubmit={submit} className="space-y-5 px-5 pb-5">
            <EmployeePicker onSelect={(e) => setParams({ employee: e.id })} />
            <FeatureFields
              meta={meta}
              values={values}
              onChange={(v) => {
                setValues(v)
                if (employee) {
                  setEmployee(null) // forma dəyişdi — artıq bazadakı işçi deyil, sərbəst ssenari
                  setParams({})
                }
              }}
            />
            <ErrorAlert message={error} />
            <div className="flex gap-2">
              <Button type="submit" icon={Target} loading={loading}>Proqnoz et</Button>
              <Button
                type="button"
                variant="secondary"
                icon={RotateCcw}
                onClick={() => {
                  setValues({ ...meta.default })
                  setEmployee(null)
                  setResult(null)
                  setParams({})
                }}
              >
                Sıfırla
              </Button>
            </div>
          </form>
        </Card>

        <div className="space-y-6">
          {!result ? (
            <Card>
              <EmptyState icon={UserRound} title="Nəticə hələ yoxdur" text="Formanı doldurub “Proqnoz et” düyməsini basın və ya bazadan işçi seçin." />
            </Card>
          ) : (
            <div className={loading ? 'opacity-60 transition-opacity' : ''}>
              <Card className="p-5">
                <div className="grid items-center gap-6 sm:grid-cols-2">
                  <RiskGauge probability={result.probability} level={result.risk_level} thresholds={meta.risk_thresholds} />
                  <div className="space-y-3 text-sm">
                    <div>
                      <p className="text-ink-2">Proqnoz</p>
                      <p className="font-semibold">{result.prediction === 'Yes' ? 'İşdən ayrıla bilər' : 'Şirkətdə qalacaq'}</p>
                    </div>
                    <div>
                      <p className="text-ink-2">Model</p>
                      <p className="font-medium">{modelLabel(result.model)}</p>
                    </div>
                    <div>
                      <p className="text-ink-2">Risk həddləri</p>
                      <p className="tabular text-xs">
                        Aşağı &lt; {meta.risk_thresholds.low * 100}% ≤ Orta &lt; {meta.risk_thresholds.high * 100}% ≤ Yüksək
                      </p>
                    </div>
                    <Link
                      to={employee ? `/whatif?employee=${employee.id}` : '/whatif'}
                      state={employee ? undefined : { values }}
                      className="inline-flex items-center gap-1.5 font-medium text-brand-600 hover:underline"
                    >
                      <SlidersHorizontal size={15} /> Ssenari simulyatorunda aç
                    </Link>
                  </div>
                </div>
              </Card>
              <Card className="mt-6 pb-4">
                <CardHeader title="Riskə təsir edən faktorlar (SHAP)" subtitle="Ən güclü 10 faktor" />
                <div className="px-2">
                  <ShapChart explanation={result.explanation} />
                </div>
              </Card>
              <Card className="mt-6">
                <CardHeader title="HR tövsiyələri" subtitle="Riski artıran faktorlara əsasən" />
                <div className="px-5 pb-5">
                  <Recommendations items={result.recommendations} />
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
