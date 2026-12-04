/** Bazadan işçi seçmək üçün axtarışlı açılan siyahı. */
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import api from '../api/client'
import { VALUE_LABELS, valueLabel } from '../lib/labels'
import { RiskBadge } from './ui'

export default function EmployeePicker({ onSelect, placeholder = 'Bazadan işçi seçin (ad və ya nömrə)...' }) {
  const [q, setQ] = useState('')
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const box = useRef(null)

  useEffect(() => {
    if (!open) return
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get('/employees', { params: { search: q || undefined, page_size: 8 } })
        setItems(data.items)
      } catch {
        setItems([])
      }
    }, 250)
    return () => clearTimeout(t)
  }, [q, open])

  useEffect(() => {
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  return (
    <div className="relative" ref={box}>
      <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-2" />
      <input
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-line pr-3 pl-9 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
      />
      {open && items.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-line bg-white py-1 shadow-lg">
          {items.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-slate-50"
                onClick={() => {
                  onSelect(e)
                  setQ('')
                  setOpen(false)
                }}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{e.full_name}</span>
                  <span className="block truncate text-xs text-ink-2">
                    №{e.employee_number ?? '—'} · {(valueLabel('JobRole', e.JobRole) ?? '—')}
                  </span>
                </span>
                <RiskBadge level={e.risk_level} probability={e.risk_probability} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
