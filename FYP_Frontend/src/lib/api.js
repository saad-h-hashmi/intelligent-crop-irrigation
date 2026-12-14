// Talks to the Django REST API. In demo mode the same calls are answered in the browser with sample data.
import { storage } from './storage.js'

const BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api/').replace(/\/?$/, '/')
export const DEMO_ONLY = import.meta.env.VITE_DEMO_ONLY === '1'
export const DEMO_ENABLED = DEMO_ONLY || import.meta.env.VITE_ENABLE_DEMO !== '0'

let token = storage.get('fyp.token')
let demo = DEMO_ONLY || readDemoFlag()

function readDemoFlag() {
  try {
    return window.sessionStorage.getItem('fyp.demo') === '1'
  } catch {
    return false
  }
}

export function isDemo() {
  return demo
}

export function setDemo(on) {
  demo = DEMO_ONLY || on
  try {
    if (on) window.sessionStorage.setItem('fyp.demo', '1')
    else window.sessionStorage.removeItem('fyp.demo')
  } catch {
    /* ignore */
  }
}

export function getToken() {
  return token
}

export function setToken(value) {
  token = value || null
  storage.set('fyp.token', token)
}

export class ApiError extends Error {
  constructor(status, data, code) {
    super(apiMessage(data) || code || `HTTP ${status}`)
    this.status = status // 0 = no connection
    this.data = data
    this.code = code || data?.code || null
  }
}

/** The first readable message in a DRF error body: {"detail": ...} or {"field": ["..."]}. */
export function apiMessage(data) {
  if (!data) return ''
  if (typeof data === 'string') return data
  if (data.detail) return String(data.detail)
  if (Array.isArray(data)) return apiMessage(data[0])
  for (const value of Object.values(data)) {
    if (Array.isArray(value) && value.length) return String(value[0])
    if (typeof value === 'string') return value
  }
  return ''
}

const listeners = new Set()
/** Called when the server says the token is no longer valid (401). */
export function onUnauthorized(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

async function request(method, path, { params, body } = {}) {
  if (demo) {
    const { demoRequest } = await import('../demo/server.js')
    try {
      return await demoRequest(method, path, params, body)
    } catch (err) {
      throw new ApiError(err.status || 500, err.data || null)
    }
  }
  const url = new URL(path, BASE)
  if (params) {
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v)
  }
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Token ${token}`

  let res
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, null, 'network')
  }
  if (res.status === 204) return null
  let data = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (res.status === 401 && token) listeners.forEach((fn) => fn())
  if (!res.ok) throw new ApiError(res.status, data)
  return data
}

export const api = {
  get: (path, params) => request('GET', path, { params }),
  post: (path, body = {}) => request('POST', path, { body }),
  patch: (path, body = {}) => request('PATCH', path, { body }),
  del: (path) => request('DELETE', path),
}
