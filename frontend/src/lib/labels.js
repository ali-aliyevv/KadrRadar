/** Dataset dəyərlərinin Azərbaycan dilinə tərcüməsi və formatlaşdırma köməkçiləri. */

export const VALUE_LABELS = {
  Department: {
    'Human Resources': 'İnsan Resursları',
    'Research & Development': 'Tədqiqat və İnkişaf',
    Sales: 'Satış',
  },
  JobRole: {
    'Healthcare Representative': 'Səhiyyə nümayəndəsi',
    'Human Resources': 'HR mütəxəssisi',
    'Laboratory Technician': 'Laboratoriya texniki',
    Manager: 'Menecer',
    'Manufacturing Director': 'İstehsalat direktoru',
    'Research Director': 'Tədqiqat direktoru',
    'Research Scientist': 'Tədqiqatçı alim',
    'Sales Executive': 'Satış meneceri',
    'Sales Representative': 'Satış nümayəndəsi',
  },
  BusinessTravel: {
    'Non-Travel': 'Ezamiyyətsiz',
    Travel_Rarely: 'Nadir hallarda',
    Travel_Frequently: 'Tez-tez',
  },
  EducationField: {
    'Human Resources': 'İnsan resursları',
    'Life Sciences': 'Həyat elmləri',
    Marketing: 'Marketinq',
    Medical: 'Tibb',
    Other: 'Digər',
    'Technical Degree': 'Texniki',
  },
  Gender: { Female: 'Qadın', Male: 'Kişi' },
  MaritalStatus: { Divorced: 'Boşanmış', Married: 'Evli', Single: 'Subay' },
  OverTime: { Yes: 'Bəli', No: 'Xeyr' },
  Attrition: { Yes: 'Ayrılıb', No: 'Fəal' },
  Education: { 1: 'Orta', 2: 'Kollec', 3: 'Bakalavr', 4: 'Magistr', 5: 'Doktorantura' },
  EnvironmentSatisfaction: { 1: 'Aşağı', 2: 'Orta', 3: 'Yüksək', 4: 'Çox yüksək' },
  JobSatisfaction: { 1: 'Aşağı', 2: 'Orta', 3: 'Yüksək', 4: 'Çox yüksək' },
  RelationshipSatisfaction: { 1: 'Aşağı', 2: 'Orta', 3: 'Yüksək', 4: 'Çox yüksək' },
  JobInvolvement: { 1: 'Aşağı', 2: 'Orta', 3: 'Yüksək', 4: 'Çox yüksək' },
  WorkLifeBalance: { 1: 'Pis', 2: 'Qənaətbəxş', 3: 'Yaxşı', 4: 'Əla' },
  PerformanceRating: { 1: 'Aşağı', 2: 'Qənaətbəxş', 3: 'Əla', 4: 'Möhtəşəm' },
  StockOptionLevel: { 0: 'Yoxdur', 1: 'Səviyyə 1', 2: 'Səviyyə 2', 3: 'Səviyyə 3' },
}

/** Xüsusiyyətin dəyərini oxunaqlı formada qaytarır. */
export function valueLabel(feature, value) {
  const map = VALUE_LABELS[feature]
  if (map && map[value] !== undefined) return map[value]
  if (feature === 'MonthlyIncome') return fmtMoney(value)
  return value
}

export const RISK = {
  low: { label: 'Aşağı', color: '#0aac23', bg: 'bg-green-50', text: 'text-green-800', ring: 'ring-green-600/20' },
  medium: { label: 'Orta', color: '#fbb315', bg: 'bg-amber-50', text: 'text-amber-800', ring: 'ring-amber-600/25' },
  high: { label: 'Yüksək', color: '#dc3c3d', bg: 'bg-red-50', text: 'text-red-800', ring: 'ring-red-600/20' },
}

export const PRIORITY = {
  high: { label: 'Yüksək prioritet', cls: 'bg-red-50 text-red-800 ring-red-600/20' },
  medium: { label: 'Orta prioritet', cls: 'bg-amber-50 text-amber-800 ring-amber-600/25' },
  low: { label: 'Aşağı prioritet', cls: 'bg-slate-100 text-slate-700 ring-slate-500/20' },
}

export const HISTORY_KIND = {
  single: 'Fərdi proqnoz',
  employee: 'İşçi proqnozu',
  batch: 'Toplu proqnoz',
  whatif: 'Ssenari analizi',
}

export const fmtPct = (v, digits = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? '—' : `${(v * 100).toFixed(digits)}%`

export const fmtNum = (v, digits = 0) =>
  v === null || v === undefined ? '—' : Number(v).toLocaleString('az-AZ', { maximumFractionDigits: digits })

// Şirkətin valyutası — AuthContext login/qeydiyyat zamanı təyin edir
const CURRENCY_SYMBOL = { AZN: '₼', USD: '$', EUR: '€', TRY: '₺', RUB: '₽', GBP: '£' }
let currency = 'AZN'
export const setCurrency = (code) => {
  if (code) currency = code
}
export const currencySymbol = (code = currency) => CURRENCY_SYMBOL[code] ?? code

/** Pul məbləği: ₼ ədəddən sonra (Azərbaycan yazılışı), digər valyutalar əvvəl. */
export const fmtMoney = (v, digits = 0) => {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  const sym = currencySymbol()
  return currency === 'AZN' ? `${fmtNum(v, digits)} ${sym}` : `${sym}${fmtNum(v, digits)}`
}

/** Böyük məbləğlər üçün qısa yazılış: 1,2 mln ₼ / 45 min ₼. */
export const fmtMoneyShort = (v) => {
  if (v === null || v === undefined) return '—'
  const abs = Math.abs(v)
  const sym = currencySymbol()
  const [n, unit] = abs >= 1e6 ? [v / 1e6, ' mln'] : abs >= 1e4 ? [v / 1e3, ' min'] : [v, '']
  const num = `${fmtNum(n, unit ? 1 : 0)}${unit}`
  return currency === 'AZN' ? `${num} ${sym}` : `${sym}${num}`
}

export const fmtDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Qrafiklər üçün qısaldılmış etiket. */
export const shortLabel = (feature, value, max = 16) => {
  const s = String(valueLabel(feature, value))
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}
