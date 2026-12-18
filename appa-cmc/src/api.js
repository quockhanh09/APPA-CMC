const TOKEN_KEY = 'appa_cmc_token'
const USER_KEY = 'appa_cmc_user'

// doi qua .env.development / .env.production de chuyen giua localhost va BE tren Render
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function getStoredUser() {
  const raw = localStorage.getItem(USER_KEY)
  return raw ? JSON.parse(raw) : null
}

export function setSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

async function request(path, options = {}) {
  const token = getToken()
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })

  if (res.status === 401) {
    clearSession()
    window.location.reload()
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.message || 'Đã có lỗi xảy ra')
  }
  return data
}

export function login(username, password) {
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
}

export function updateProfile(payload) {
  return request('/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function changePassword(currentPassword, newPassword) {
  return request('/auth/change-password', {
    method: 'PATCH',
    body: JSON.stringify({ currentPassword, newPassword }),
  })
}

export function fetchStaff() {
  return request('/staff')
}

export function fetchContactStaff() {
  return request('/staff/contacts')
}

export function createStaff(payload) {
  return request('/staff', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateStaff(id, payload) {
  return request(`/staff/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function toggleStaffLock(id) {
  return request(`/staff/${id}/lock`, { method: 'PATCH' })
}

export function fetchApplicationState(id) {
  return request(`/applications/${encodeURIComponent(id)}`)
}

export function fetchApplications() {
  return request('/applications')
}

export function createRegistration(payload) {
  return request('/registrations', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function deleteApplication(id) {
  return request(`/applications/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function fetchPerformanceRegistrations() {
  return request('/performance-registrations')
}

export function updatePerformanceRegistrationStatus(id, status) {
  return request(`/performance-registrations/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}

export function deletePerformanceRegistration(id) {
  return request(`/performance-registrations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function fetchCopyRegistrations() {
  return request('/copy-registrations')
}

export function deleteCopyRegistration(id) {
  return request(`/copy-registrations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function fetchUnits() {
  return request('/units')
}

export function createUnit(payload) {
  return request('/units', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateUnit(id, payload) {
  return request(`/units/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteUnit(id) {
  return request(`/units/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function updateCopyRegistrationStatus(id, status) {
  return request(`/copy-registrations/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}

export function fetchArtistNotes() {
  return request('/artist-notes')
}

export function createArtistNote(payload) {
  return request('/artist-notes', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateArtistNote(id, payload) {
  return request(`/artist-notes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteArtistNote(id) {
  return request(`/artist-notes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function fetchTasks() {
  return request('/tasks')
}

export function createTask(payload) {
  return request('/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateTask(id, payload) {
  return request(`/tasks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteTask(id) {
  return request(`/tasks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function createTaskComment(id, text) {
  return request(`/tasks/${encodeURIComponent(id)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
}

export function fetchRequests() {
  return request('/requests')
}

export function fetchWorkScheduleRegistrations() {
  return request('/work-schedule-registrations')
}

export function createWorkScheduleRegistration(payload) {
  return request('/work-schedule-registrations', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateWorkScheduleRegistrationStatus(id, status) {
  return request(`/work-schedule-registrations/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}

export function deleteWorkScheduleRegistration(id) {
  return request(`/work-schedule-registrations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function fetchCalendarEvents(params = {}) {
  const query = new URLSearchParams()
  if (params.view) query.append('view', params.view)
  if (params.date) query.append('date', params.date)
  if (params.startDate) query.append('startDate', params.startDate)
  if (params.endDate) query.append('endDate', params.endDate)
  if (params.eventType) query.append('eventType', params.eventType)
  if (params.status) query.append('status', params.status)
  if (params.assigneeId) query.append('assigneeId', params.assigneeId)
  if (params.search) query.append('search', params.search)
  return request(`/calendar/events?${query.toString()}`)
}

export function fetchCalendarEvent(id) {
  return request(`/calendar/events/${encodeURIComponent(id)}`)
}

export function createCalendarEvent(payload) {
  return request('/calendar/events', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateCalendarEvent(id, payload) {
  return request(`/calendar/events/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteCalendarEvent(id) {
  return request(`/calendar/events/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function fetchCalendarStats() {
  return request('/calendar/stats')
}

export function fetchUpcomingCalendarEvents(days = 7) {
  return request(`/calendar/upcoming?days=${days}`)
}

export function createRequest(payload) {
  return request('/requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function reviewRequest(id, payload) {
  return request(`/requests/${encodeURIComponent(id)}/review`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function reviewApplication(id, action) {
  return request(`/applications/${encodeURIComponent(id)}/review`, {
    method: 'PATCH',
    body: JSON.stringify({ action }),
  })
}

export function confirmApplicationPayment(id) {
  return request(`/applications/${encodeURIComponent(id)}/confirm-payment`, {
    method: 'PATCH',
  })
}

export function uploadApplicationPaymentProof(id, fileName) {
  return request(`/applications/${encodeURIComponent(id)}/payment-proof`, {
    method: 'POST',
    body: JSON.stringify({ fileName }),
  })
}

export function acceptApplicationPayment(id) {
  return request(`/applications/${encodeURIComponent(id)}/accept-payment`, {
    method: 'PATCH',
  })
}

export function quickReviewApplication(id, outcome) {
  return request(`/applications/${encodeURIComponent(id)}/quick-review`, {
    method: 'PATCH',
    body: JSON.stringify({ outcome }),
  })
}

export function sendApplicationCertificate(id) {
  return request(`/applications/${encodeURIComponent(id)}/send-certificate`, {
    method: 'PATCH',
  })
}

export function prepareApplicationCertificate(id, details) {
  return request(`/applications/${encodeURIComponent(id)}/certificate/prepare`, {
    method: 'POST',
    body: JSON.stringify({ details }),
  })
}
