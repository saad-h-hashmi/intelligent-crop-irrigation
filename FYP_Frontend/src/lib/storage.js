// Browser storage can be missing or blocked (private mode, some embedded views), so every access is guarded.
export const storage = {
  get(key, fallback = null) {
    try {
      const v = window.localStorage.getItem(key)
      return v === null ? fallback : v
    } catch {
      return fallback
    }
  },
  set(key, value) {
    try {
      if (value === null || value === undefined) window.localStorage.removeItem(key)
      else window.localStorage.setItem(key, value)
    } catch {
      /* storage unavailable: the value just isn't remembered */
    }
  },
}
