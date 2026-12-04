/** Autentifikasiya konteksti: istifadəçi, şirkət (tenant), login/logout/qeydiyyat və rol yoxlaması. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import api, { ORG_KEY, TOKEN_KEY, USER_KEY } from '../api/client'
import { clearMetaCache } from '../hooks/useApi'
import { setCurrency } from '../lib/labels'

const AuthContext = createContext(null)

function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const hasToken = Boolean(localStorage.getItem(TOKEN_KEY))
  const [user, setUser] = useState(() => (hasToken ? readStored(USER_KEY) : null))
  const [organization, setOrganization] = useState(() => (hasToken ? readStored(ORG_KEY) : null))

  setCurrency(organization?.currency)

  const applySession = useCallback((data) => {
    localStorage.setItem(TOKEN_KEY, data.access_token)
    localStorage.setItem(USER_KEY, JSON.stringify(data.user))
    localStorage.setItem(ORG_KEY, JSON.stringify(data.organization))
    clearMetaCache()
    setUser(data.user)
    setOrganization(data.organization)
    return data.user
  }, [])

  const login = useCallback(
    async (username, password) => {
      const { data } = await api.post('/auth/login', new URLSearchParams({ username, password }))
      return applySession(data)
    },
    [applySession],
  )

  /** Yeni şirkət + onun admini; uğurlu olduqda dərhal sistemə daxil olur. */
  const registerCompany = useCallback(
    async (payload) => {
      const { data } = await api.post('/auth/register-company', payload)
      return applySession(data)
    },
    [applySession],
  )

  const updateOrganization = useCallback((org) => {
    localStorage.setItem(ORG_KEY, JSON.stringify(org))
    setOrganization(org)
  }, [])

  const logout = useCallback(() => {
    ;[TOKEN_KEY, USER_KEY, ORG_KEY].forEach((k) => localStorage.removeItem(k))
    clearMetaCache()
    setUser(null)
    setOrganization(null)
  }, [])

  // Sessiya bərpa olunduqda şirkət məlumatlarını təzələ (köhnə versiyadan qalan sessiyalar üçün də)
  useEffect(() => {
    if (!user) return
    api
      .get('/auth/me')
      .then(({ data }) => {
        localStorage.setItem(USER_KEY, JSON.stringify(data.user))
        updateOrganization(data.organization)
        setUser(data.user)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const value = useMemo(
    () => ({
      user,
      organization,
      isAdmin: user?.role === 'admin',
      login,
      registerCompany,
      updateOrganization,
      logout,
    }),
    [user, organization, login, registerCompany, updateOrganization, logout],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
