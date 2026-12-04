/**
 * Model öyrətməsinin vəziyyəti — bütün tətbiq üçün bir mənbə.
 * Öyrətmə gedərkən hər 2 saniyədən bir yoxlanılır; bitəndə metadata keşi təmizlənir və
 * `modelRevision` artır — səhifələr bundan asılı olaraq datanı yenidən yükləyir.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import api from '../api/client'
import { clearMetaCache } from '../hooks/useApi'
import { useAuth } from './AuthContext'

const TrainingContext = createContext(null)
const RUNNING = ['running', 'queued']

export function TrainingProvider({ children }) {
  const { user } = useAuth()
  const [status, setStatus] = useState(null)
  const [modelRevision, setModelRevision] = useState(0)
  const prevState = useRef(null)

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get('/models/retrain/status')
      setStatus(data)
      const was = prevState.current
      prevState.current = data.state
      if (RUNNING.includes(was) && !RUNNING.includes(data.state)) {
        clearMetaCache()
        setModelRevision((r) => r + 1)
      }
      return data
    } catch {
      return null
    }
  }, [])

  /** Öyrətmə başladıldıqdan sonra çağırılır — dərhal izləməyə başlayır. */
  const track = useCallback(
    (initial) => {
      if (initial) {
        prevState.current = initial.state
        setStatus(initial)
      }
      refresh()
    },
    [refresh],
  )

  /** Rollback kimi model dəyişikliklərindən sonra. */
  const notifyModelChanged = useCallback(() => {
    clearMetaCache()
    setModelRevision((r) => r + 1)
  }, [])

  const running = RUNNING.includes(status?.state)

  useEffect(() => {
    if (!user) return
    refresh()
  }, [user, refresh])

  useEffect(() => {
    if (!running) return
    const id = setInterval(refresh, 2000)
    return () => clearInterval(id)
  }, [running, refresh])

  const value = useMemo(
    () => ({ status, running, modelRevision, refresh, track, notifyModelChanged }),
    [status, running, modelRevision, refresh, track, notifyModelChanged],
  )
  return <TrainingContext.Provider value={value}>{children}</TrainingContext.Provider>
}

export const useTraining = () => useContext(TrainingContext)
