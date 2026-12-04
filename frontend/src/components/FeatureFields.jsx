/**
 * İşçi xüsusiyyətləri forması — backend-dən gələn metadata (şirkətin aktiv modeli) əsasında.
 * Sabit kateqoriyalar → select; şirkətə xas kateqoriyalar (şöbə, vəzifə) → mətn + təkliflər;
 * boş buraxılan sahələri model öyrəndiyi datanın median/moda dəyəri ilə doldurur.
 */
import { VALUE_LABELS } from '../lib/labels'

const inputCls =
  'h-9 w-full rounded-lg border border-line bg-white px-2.5 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none'

function Field({ f, value, onChange, required }) {
  const labels = VALUE_LABELS[f.name]
  if (f.type === 'category' && f.free) {
    const listId = `dl-${f.name}`
    // Sahədə tərcümə göstərilir (məs. "Satış meneceri"), modelə isə orijinal dəyər ("Sales Executive") ötürülür
    const toRaw = (text) => Object.entries(labels ?? {}).find(([, l]) => l === text)?.[0] ?? text
    return (
      <>
        <input
          className={inputCls}
          list={listId}
          value={value == null ? '' : (labels?.[value] ?? value)}
          placeholder="Seçin və ya yazın"
          maxLength={80}
          onChange={(e) => onChange(e.target.value ? toRaw(e.target.value) : null)}
        />
        <datalist id={listId}>
          {f.options.map((o) => (
            <option key={o} value={labels?.[o] ?? o} />
          ))}
        </datalist>
      </>
    )
  }
  if (f.type === 'category' || labels) {
    const options =
      f.type === 'category'
        ? f.options.map((o) => ({ value: o, label: labels?.[o] ?? o }))
        : Object.entries(labels)
            .filter(([v]) => Number(v) >= (f.min ?? -Infinity) && Number(v) <= (f.max ?? Infinity))
            .map(([v, l]) => ({ value: Number(v), label: `${v} — ${l}` }))
    return (
      <select
        className={inputCls}
        value={value ?? ''}
        required={required}
        onChange={(e) => {
          const v = e.target.value
          onChange(v === '' ? null : f.type === 'category' ? v : Number(v))
        }}
      >
        <option value="">—</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    )
  }
  return (
    <input
      type="number"
      className={`${inputCls} tabular`}
      min={f.min}
      max={f.max}
      value={value ?? ''}
      required={required}
      placeholder={f.data_min !== undefined ? `${f.data_min}–${f.data_max}` : ''}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
    />
  )
}

export default function FeatureFields({ meta, values, onChange, columns = 3, required = false }) {
  const groups = meta.features.reduce((acc, f) => {
    ;(acc[f.group] ||= []).push(f)
    return acc
  }, {})
  const grid = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' }[columns]
  return (
    <div className="space-y-5">
      {Object.entries(groups).map(([group, feats]) => (
        <fieldset key={group}>
          <legend className="mb-2 text-xs font-semibold tracking-wider text-ink-2 uppercase">{group}</legend>
          <div className={`grid gap-3 ${grid}`}>
            {feats.map((f) => (
              <label key={f.name} className="block">
                <span className="mb-1 block truncate text-xs text-ink-2" title={f.label}>
                  {f.label}
                </span>
                <Field
                  f={f}
                  value={values[f.name]}
                  required={required}
                  onChange={(v) => onChange({ ...values, [f.name]: v })}
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  )
}
