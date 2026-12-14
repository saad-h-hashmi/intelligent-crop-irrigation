// Data hooks (React Query). Each page asks for what it shows; live pages refresh on a timer.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api.js'

const LIVE_MS = 15_000

export const useDashboard = () =>
  useQuery({ queryKey: ['dashboard'], queryFn: () => api.get('dashboard/'), refetchInterval: LIVE_MS })

export const useFields = () => useQuery({ queryKey: ['fields'], queryFn: () => api.get('fields/') })

export const useFieldStatus = (id) =>
  useQuery({ queryKey: ['field', id], queryFn: () => api.get(`fields/${id}/status/`), refetchInterval: 10_000, enabled: !!id })

export const useFieldReadings = (id, hours = 24) =>
  useQuery({
    queryKey: ['fieldReadings', id, hours],
    queryFn: () => api.get(`fields/${id}/readings/`, { hours }),
    refetchInterval: 60_000,
    enabled: !!id,
  })

export const useFertilizerPlan = (id) =>
  useQuery({ queryKey: ['fertPlan', id], queryFn: () => api.get(`fields/${id}/fertilizer-plan/`), enabled: !!id })

export const useDecisions = (params = {}) =>
  useQuery({ queryKey: ['decisions', params], queryFn: () => api.get('decisions/', params), refetchInterval: 30_000 })

export const useEvents = (params = {}) =>
  useQuery({ queryKey: ['events', params], queryFn: () => api.get('irrigation-events/', params), refetchInterval: 30_000 })

export const useCommands = (params = {}) =>
  useQuery({ queryKey: ['commands', params], queryFn: () => api.get('commands/', params), refetchInterval: 10_000 })

export const useWaterUsage = (days = 7, field) =>
  useQuery({ queryKey: ['water', days, field], queryFn: () => api.get('water-usage/', { days, field }) })

export const useFertilizerApps = (params = {}) =>
  useQuery({ queryKey: ['fertApps', params], queryFn: () => api.get('fertilizer-applications/', params) })

export const useNotifications = (params = {}) =>
  useQuery({ queryKey: ['notifications', params], queryFn: () => api.get('notifications/', params), refetchInterval: 30_000 })

export const useUnreadCount = () =>
  useQuery({ queryKey: ['unread'], queryFn: () => api.get('notifications/unread-count/'), refetchInterval: 30_000 })

export const useWeather = (hours = 24) =>
  useQuery({ queryKey: ['weather', hours], queryFn: () => api.get('weather/', { hours }), refetchInterval: 10 * 60_000 })

export const useDevices = () => useQuery({ queryKey: ['devices'], queryFn: () => api.get('devices/') })

export const useDeviceReadings = (id, hours = 24) =>
  useQuery({
    queryKey: ['deviceReadings', id, hours],
    queryFn: () => api.get(`devices/${id}/readings/`, { hours }),
    refetchInterval: 60_000,
    enabled: !!id,
  })

export const useCrops = () =>
  useQuery({ queryKey: ['crops'], queryFn: () => api.get('crops/', { detail: 1 }), staleTime: 60 * 60_000 })

export const useSystemSettings = () =>
  useQuery({ queryKey: ['settings'], queryFn: () => api.get('settings/'), staleTime: 10 * 60_000 })

/** System settings as numbers by name, e.g. s.significant_rain_mm. */
export function settingsMap(list = []) {
  return Object.fromEntries(list.map((x) => [x.name, Number(x.value)]))
}

export const useAssistantStatus = () =>
  useQuery({ queryKey: ['assistantStatus'], queryFn: () => api.get('assistant/status/'), staleTime: 5 * 60_000 })

/** After any action, refresh everything that could have changed. */
function useRefreshAll() {
  const qc = useQueryClient()
  return () => {
    ;['dashboard', 'field', 'fields', 'decisions', 'events', 'commands', 'water', 'fertApps', 'fertPlan', 'notifications', 'unread', 'devices', 'deviceStatus'].forEach(
      (key) => qc.invalidateQueries({ queryKey: [key] }),
    )
  }
}

export function useFieldActions() {
  const refresh = useRefreshAll()
  const irrigate = useMutation({
    mutationFn: ({ id, body = {} }) => api.post(`fields/${id}/irrigate/`, body),
    onSettled: refresh,
  })
  const stop = useMutation({ mutationFn: ({ id }) => api.post(`fields/${id}/stop/`), onSettled: refresh })
  const evaluate = useMutation({ mutationFn: ({ id }) => api.post(`fields/${id}/evaluate/`), onSettled: refresh })
  return { irrigate, stop, evaluate }
}

export function useFieldCrud() {
  const refresh = useRefreshAll()
  const create = useMutation({ mutationFn: (body) => api.post('fields/', body), onSuccess: refresh })
  const update = useMutation({ mutationFn: ({ id, body }) => api.patch(`fields/${id}/`, body), onSuccess: refresh })
  const remove = useMutation({ mutationFn: (id) => api.del(`fields/${id}/`), onSuccess: refresh })
  return { create, update, remove }
}

export function useFertilizerActions() {
  const refresh = useRefreshAll()
  const apply = useMutation({ mutationFn: ({ id, body = {} }) => api.post(`fertilizer-applications/${id}/apply/`, body), onSettled: refresh })
  const skip = useMutation({ mutationFn: ({ id, body = {} }) => api.post(`fertilizer-applications/${id}/skip/`, body), onSettled: refresh })
  const extra = useMutation({ mutationFn: (body) => api.post('fertilizer-applications/extra/', body), onSettled: refresh })
  return { apply, skip, extra }
}

export function useNotificationActions() {
  const refresh = useRefreshAll()
  const read = useMutation({ mutationFn: (id) => api.post(`notifications/${id}/read/`), onSettled: refresh })
  const readAll = useMutation({ mutationFn: () => api.post('notifications/read-all/'), onSettled: refresh })
  return { read, readAll }
}

export function useDeviceActions() {
  const refresh = useRefreshAll()
  const create = useMutation({ mutationFn: (body) => api.post('devices/', body), onSuccess: refresh })
  const update = useMutation({ mutationFn: ({ id, body }) => api.patch(`devices/${id}/`, body), onSuccess: refresh })
  const regenerate = useMutation({ mutationFn: (id) => api.post(`devices/${id}/regenerate-key/`), onSuccess: refresh })
  const resetCounts = useMutation({ mutationFn: (id) => api.post(`devices/${id}/reset-counts/`), onSuccess: refresh })
  return { create, update, regenerate, resetCounts }
}

export function useRefreshWeather() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.post('weather/'),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['weather'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useAssistantChat() {
  return useMutation({ mutationFn: (body) => api.post('assistant/chat/', body) })
}

export const useDeviceStatus = (id) =>
  useQuery({ queryKey: ['deviceStatus', id], queryFn: () => api.get(`devices/${id}/status/`), refetchInterval: 30_000, enabled: !!id })

export function useAccountUpdate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => api.patch('auth/me/', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['weather'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}
