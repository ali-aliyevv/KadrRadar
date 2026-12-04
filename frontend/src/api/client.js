/**
 * Axios klienti: bütün sorğular /api prefiksi ilə gedir (Vite proxy backend-ə ötürür).
 * Token avtomatik əlavə olunur; 401 cavabında istifadəçi login səhifəsinə yönləndirilir.
 */
import axios from 'axios'

export const TOKEN_KEY = 'hr_token'
export const USER_KEY = 'hr_user'
export const ORG_KEY = 'hr_org'

const api = axios.create({ baseURL: '/api', timeout: 120000 })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const isLogin = error.config?.url?.includes('/auth/login')
    if (error.response?.status === 401 && !isLogin) {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
      localStorage.removeItem(ORG_KEY)
      if (!window.location.pathname.startsWith('/login')) window.location.assign('/login')
    }
    return Promise.reject(error)
  },
)

/** Backend xətasından istifadəçiyə göstəriləcək mesajı çıxarır. */
export function errorMessage(err, fallback = 'Xəta baş verdi') {
  if (!err?.response) return 'Serverlə əlaqə yoxdur. Backend-in işlədiyini yoxlayın.'
  const detail = err.response.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join('; ')
  return fallback
}

/** Xətanın maşın kodu (məs. 'no_model' — şirkətin hələ modeli yoxdur). */
export const errorCode = (err) => err?.response?.data?.code ?? null

/** Blob cavabını fayl kimi endirir (token ilə qorunan endpoint-lər üçün). */
export async function downloadFile(url, filename, params) {
  const res = await api.get(url, { params, responseType: 'blob' })
  const href = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(href)
}

export default api