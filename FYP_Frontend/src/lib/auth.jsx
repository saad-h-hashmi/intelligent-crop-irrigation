import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, DEMO_ONLY, getToken, isDemo, onUnauthorized, setDemo, setToken } from './api.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading') // loading | signedOut | signedIn
  const [sessionEnded, setSessionEnded] = useState(false)

  const loadMe = useCallback(async () => {
    const me = await api.get('auth/me/')
    setUser(me)
    setStatus('signedIn')
    return me
  }, [])

  useEffect(() => {
    if (!isDemo() && !getToken()) {
      setStatus('signedOut')
      return
    }
    loadMe().catch(() => {
      if (!isDemo()) setToken(null)
      setStatus('signedOut')
    })
  }, [loadMe])

  useEffect(
    () =>
      onUnauthorized(() => {
        setToken(null)
        setUser(null)
        setStatus('signedOut')
        setSessionEnded(true)
        queryClient.clear()
      }),
    [queryClient],
  )

  const login = useCallback(
    async (username, password) => {
      setDemo(false)
      const res = await api.post('auth/login/', { username, password })
      setToken(res.token)
      setUser(res.user)
      setSessionEnded(false)
      setStatus('signedIn')
      return res.user
    },
    [],
  )

  const register = useCallback(async (data) => {
    setDemo(false)
    const res = await api.post('auth/register/', data)
    setToken(res.token)
    setUser(res.user)
    setStatus('signedIn')
    return res.user
  }, [])

  const startDemo = useCallback(async () => {
    setDemo(true)
    queryClient.clear()
    return loadMe()
  }, [loadMe, queryClient])

  const logout = useCallback(async () => {
    if (!isDemo()) {
      try {
        await api.post('auth/logout/')
      } catch {
        /* the token is dropped below anyway */
      }
    }
    setToken(null)
    if (!DEMO_ONLY) setDemo(false)
    setUser(null)
    setStatus('signedOut')
    queryClient.clear()
  }, [queryClient])

  const value = useMemo(
    () => ({ user, setUser, status, login, register, logout, startDemo, sessionEnded, demo: isDemo() }),
    [user, status, login, register, logout, startDemo, sessionEnded],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
