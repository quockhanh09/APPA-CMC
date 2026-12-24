const DB_NAME = 'appa_notify_db'
const DB_VERSION = 1

export function openNotifyDb() {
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

export function getMeta(db) {
  return new Promise((resolve, reject) => {
    const r = txStore(db, 'meta', 'readonly').get('session')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

export function putMeta(db, record) {
  return new Promise((resolve, reject) => {
    const r = txStore(db, 'meta', 'readwrite').put(record)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

export function getAllNotified(db) {
  return new Promise((resolve, reject) => {
    const r = txStore(db, 'notified', 'readonly').getAll()
    r.onsuccess = () => resolve(r.result || [])
    r.onerror = () => reject(r.error)
  })
}

export function putNotified(db, record) {
  return new Promise((resolve, reject) => {
    const r = txStore(db, 'notified', 'readwrite').put(record)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

export function deleteNotified(db, key) {
  return new Promise((resolve, reject) => {
    const r = txStore(db, 'notified', 'readwrite').delete(key)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
