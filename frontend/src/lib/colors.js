/**
 * Qrafik rəngləri — validasiya olunmuş default palitra.
 * Kateqorial rənglər sabit ardıcıllıqla verilir (heç vaxt dövr etmir).
 */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']

export const CHART = {
  stayed: SERIES[0], // Qalanlar — mavi
  left: SERIES[1], // Ayrılanlar — narıncı
  rate: SERIES[0],
  // Neytral rənglər temadan asılıdır (gündüz/gecə) — CSS dəyişənləri index.css-də
  grid: 'var(--chart-grid)',
  axis: 'var(--chart-axis)',
  ink: 'var(--chart-ink)',
  track: 'var(--chart-track)',
  gap: 'var(--color-surface)', // işarələr arasındakı boşluq — səth rəngi
  increase: '#dc3c3d', // SHAP: riski artırır
  decrease: '#257de0', // SHAP: riski azaldır
}

// Risk seqmentləri sıralıdır (aşağı → kritik), ona görə diverging mavi ↔ qırmızı şkala
export const SEGMENT_COLORS = ['#1b64be', '#84b9f3', '#f19a9a', '#c42f30']

/** Alqoritmlərin Azərbaycan dilində adları (backend orijinal adı qaytarır). */
export const MODEL_LABELS = {
  'Logistic Regression': 'Logistik reqressiya',
  'Random Forest': 'Təsadüfi meşə',
  XGBoost: 'Qradiyent artırma (XGBoost)',
  SVM: 'Dayaq vektor maşını (SVM)',
}
export const modelLabel = (name) => MODEL_LABELS[name] ?? name

/** SHAP izahedicisinin növü. */
const EXPLAINER_LABELS = { tree: 'ağac əsaslı', linear: 'xətti', kernel: 'ümumi (kernel)' }
export const explainerLabel = (kind) => EXPLAINER_LABELS[kind] ?? kind

export const MODEL_COLORS = {
  'Logistic Regression': SERIES[0],
  'Random Forest': SERIES[1],
  XGBoost: SERIES[2],
  SVM: SERIES[3],
}

export const axisProps = {
  stroke: CHART.axis,
  tick: { fill: CHART.axis, fontSize: 12 },
  tickLine: false,
  axisLine: { stroke: CHART.grid },
}
