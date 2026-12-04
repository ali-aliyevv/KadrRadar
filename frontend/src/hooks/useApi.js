/** GET sorğuları üçün sadə hook: data, yüklənmə, xəta və yenidən yükləmə. */
import { useCallback, useEffect, useRef, useState } from 'react'
import api, { errorCode, errorMessage } from '../api/client'

export function useApi(url, params) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(Boolean(url))
  const [error, setError] = useState(null)
  const [code, setCode] = useState(null)
  const key = JSON.stringify(params ?? {})
  const reqId = useRef(0)

  const load = useCallback(async () => {
    if (!url) return
    const id = ++reqId.current // köhnə cavablar yenisini əvəz etməsin
    setLoading(true)
    setError(null)
    setCode(null)
    try {
      const res = await api.get(url, { params: JSON.parse(key) })
      if (id === reqId.current) setData(res.data)
    } catch (err) {
      if (id === reqId.current) {
        setError(errorMessage(err))
        setCode(errorCode(err))
      }
    } finally {
      if (id === reqId.current) setLoading(false)
    }
  }, [url, key])

  useEffect(() => {
    load()
  }, [load])

  return { data, loading, error, code, reload: load, setData }
}

// Xüsusiyyət metadata-sı (modelin sahələri, seçimlər, diapazonlar) bir dəfə yüklənir və keşlənir.
// Model dəyişdikdə (öyrətmə, rollback, login) keş təmizlənir.
let metaPromise = null
const metaListeners = new Set()
export function clearMetaCache() {
  metaPromise = null
  metaListeners.forEach((fn) => fn())
}

export function useMeta() {
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1)
    metaListeners.add(bump)
    return () => metaListeners.delete(bump)
  }, [])
  useEffect(() => {
    let alive = true
    if (!metaPromise) metaPromise = api.get('/meta/features').then((r) => r.data)
    metaPromise
      .then((m) => alive && setMeta(m))
      .catch((err) => {
        metaPromise = null
        if (alive) setError(errorMessage(err))
      })
    return () => {
      alive = false
    }
  }, [version])
  return { meta, error }
}
