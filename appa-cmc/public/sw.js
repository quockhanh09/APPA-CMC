const DB_NAME = 'appa_notify_db'
const DB_VERSION = 1
const CHECK_INTERVAL_MS = 60 * 1000

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = (e) => {
      const db = e.target.result
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('notified')) db.createObjectStore('notified', { keyPath: 'key' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function txStore(db, storeName, mode) {
  return db.transaction(storeName, mode).objectStore(storeName)
}

function getMeta(db) {
  return new Promise((resolve, reject) => {
    const r = txStore(db, 'meta', 'readonly').get('session')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

function getAllNotified(db) {
  return new Promise((resolve, reject) => {
    const r = txStore(db, 'notified', 'readonly').getAll()
    r.onsuccess = () => resolve(r.result || [])
    r.onerror = () => reject(r.error)
  })
}

function putNotified(db, record) {
  return new Promise((resolve, reject) => {
    const r = txStore(db, 'notified', 'readwrite').put(record)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

function parseDueDateTime(startDate, startTime, allDay) {
  const [y, m, d] = String(startDate || '').split('-').map(Number)
  if (!y || !m || !d) return null
  let hh = 0, mm = 0
  if (!allDay && startTime) {
    const parts = String(startTime).split(':').map(Number)
    hh = Number.isFinite(parts[0]) ? parts[0] : 0
    mm = Number.isFinite(parts[1]) ? parts[1] : 0
  }
  return new Date(Date.UTC(y, m - 1, d, hh, mm))
}

function formatDateVN(iso) {
  const d = new Date(String(iso) + 'T00:00:00Z')
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function isWithinWindow(due, now, windowMs) {
  return due >= now && due <= now + windowMs
}

async function checkAndNotify() {
  let db
  try {
    db = await openDb()
  } catch (err) {
    console.warn('notify: openDb failed', err)
    return
  }
  try {
    const session = await getMeta(db)
    if (!session || !session.token || !session.apiBaseUrl || session.remindersEnabled !== true) return

    const now = Date.now()
    const WINDOW = CHECK_INTERVAL_MS
    const url = `${session.apiBaseUrl}/calendar/upcoming?days=0`

    let events = []
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${session.token}` },
        cache: 'no-store',
      })
      if (!res.ok) return
      const data = await res.json()
      events = Array.isArray(data.events) ? data.events : []
    } catch (err) {
      console.warn('notify: fetch events failed', err)
      return
    }

    const notifiedList = await getAllNotified(db)
    const notifiedMap = {}
    for (const n of notifiedList) notifiedMap[n.key] = n

    const dueNow = []
    for (const e of events) {
      if (e.status === 'completed' || e.status === 'cancelled') continue
      const baseDue = parseDueDateTime(e.start_date, e.start_time, e.all_day)
      if (!baseDue) continue
      const offsets = Array.isArray(e.reminder_days) && e.reminder_days.length > 0 ? e.reminder_days : [0]
      for (const off of offsets) {
        const due = new Date(baseDue.getTime() - off * 24 * 60 * 60 * 1000)
        const key = `${e.id}|${off}`
        const existing = notifiedMap[key]
        if (existing && existing.updatedAt === e.updated_at) continue
        if (isWithinWindow(due, now, WINDOW)) {
          dueNow.push({ ...e, offset: off, due, key })
        }
      }
    }

    for (const n of dueNow) {
      const title = n.title
      let body = n.all_day
        ? `Hôm nay, ${formatDateVN(n.start_date)}`
        : `${formatDateVN(n.start_date)} ${n.start_time}`
      if (n.location) body += ` \u2022 ${n.location}`
      if (n.offset > 0) body = `Nhắc ${n.offset} ng\u00e0y tr\u01b0\u1edbc: ${body}`
      try {
        await self.registration.showNotification(title, {
          body,
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          tag: n.key,
          renotify: false,
          data: { url: '/' },
        })
      } catch (err) {
        console.warn('notify: showNotification failed', err)
      }
      await putNotified(db, {
        key: n.key,
        eventId: n.id,
        offset: n.offset,
        title: n.title,
        notifiedAt: Date.now(),
        dueAt: n.due.getTime(),
        updatedAt: n.updated_at,
      })
    }
  } catch (err) {
    console.warn('notify: checkAndNotify failed', err)
  }
}

let timer = null

self.addEventListener('install', (e) => e.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || '/'
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const target = self.location.origin + url
      for (const client of clientList) {
        if (client.url === target && 'focus' in client) return client.focus()
      }
      if (clients.openWindow) return clients.openWindow(url)
    })
  )
})

self.addEventListener('message', (e) => {
  if (!e || !e.data) return
  if (e.data.type === 'SET_TIMER') {
    if (timer) clearInterval(timer)
    const ms = Number(e.data.intervalMs) || CHECK_INTERVAL_MS
    timer = setInterval(checkAndNotify, ms)
    checkAndNotify()
  } else if (e.data.type === 'STOP_TIMER') {
    if (timer) clearInterval(timer)
    timer = null
  } else if (e.data.type === 'CHECK_NOW') {
    checkAndNotify()
  }
})
