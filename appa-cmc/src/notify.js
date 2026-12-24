import { openNotifyDb, getMeta, putMeta } from './idb'

const SW_URL = '/sw.js'

export function apiBaseUrl() {
  return (import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api').replace(/\/$/, '')
}

export async function saveNotifySession({ token, user, remindersEnabled }) {
  const db = await openNotifyDb()
  await putMeta(db, {
    id: 'session',
    token,
    user,
    apiBaseUrl: apiBaseUrl(),
    remindersEnabled: Boolean(remindersEnabled),
    updatedAt: Date.now(),
  })
}

export async function getNotifySession() {
  const db = await openNotifyDb()
  return getMeta(db)
}

export async function setRemindersEnabled(enabled) {
  const db = await openNotifyDb()
  const session = await getMeta(db)
  if (session) {
    await putMeta(db, { ...session, remindersEnabled: Boolean(enabled) })
  }
  return notifyServiceWorker({ type: 'SET_REMINDERS', enabled: Boolean(enabled) })
}

export function startNotifyTimer() {
  return notifyServiceWorker({ type: 'SET_TIMER', intervalMs: 60 * 1000 })
}

export async function registerCalendarSW() {
  if (!('serviceWorker' in navigator)) return
  try {
    const registration = await navigator.serviceWorker.register(SW_URL, { scope: '/' })
    await navigator.serviceWorker.ready
    return registration
  } catch (err) {
    console.warn('Đăng ký service worker thông báo thất bại:', err)
  }
}

export function notifyServiceWorker(message) {
  if (!navigator.serviceWorker.controller) return Promise.resolve()
  return navigator.serviceWorker.controller.postMessage(message)
}

export async function requestNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported'
  const perm = Notification.permission
  if (perm === 'granted') return 'granted'
  if (perm === 'denied') return 'denied'
  const result = await Notification.requestPermission()
  return result
}
