import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Filter,
  List,
  Loader2,
  MapPin,
  MoreHorizontal,
  Plus,
  Save,
  Search,
  Send,
  Settings,
  Trash2,
  User,
  XCircle,
} from 'lucide-react'
import {
  createCalendarEvent,
  deleteCalendarEvent,
  fetchCalendarEvents,
  fetchCalendarStats,
  fetchContactStaff,
  updateCalendarEvent,
} from '../api'
import NotificationBell from './NotificationBell'
import { openNotifyDb, putNotified } from '../idb'
import { requestNotificationPermission, setRemindersEnabled, getNotifySession } from '../notify'

const REMINDER_CONFIG_KEY = 'appa_calendar_reminder_config_v1'

const EVENT_TYPES = [
  { value: 'work_schedule', label: 'Lịch làm việc', color: '#3b82f6' },
  { value: 'task_deadline', label: 'Hạn chót nhiệm vụ', color: '#f97316' },
  { value: 'application_expiry', label: 'Hết hạn hồ sơ', color: '#ef4444' },
  { value: 'payment_due', label: 'Hạn nộp phí', color: '#eab308' },
  { value: 'meeting', label: 'Cuộc họp', color: '#8b5cf6' },
  { value: 'custom', label: 'Sự kiện khác', color: '#22c55e' },
]

const EVENT_STATUSES = [
  { value: 'pending', label: 'Chờ xử lý / Sắp đến hạn', tone: 'amber' },
  { value: 'confirmed', label: 'Đã xác nhận', tone: 'blue' },
  { value: 'in_progress', label: 'Đang thực hiện', tone: 'blue' },
  { value: 'completed', label: 'Đã hoàn tất', tone: 'green' },
  { value: 'cancelled', label: 'Đã hủy', tone: 'gray' },
  { value: 'overdue', label: 'Quá hạn', tone: 'red' },
]

const EMPTY_FORM = {
  title: '',
  description: '',
  eventType: 'custom',
  status: 'pending',
  startDate: '',
  endDate: '',
  startTime: '',
  endTime: '',
  allDay: true,
  location: '',
  relatedId: '',
  relatedType: '',
  assigneeId: '',
  color: '',
  reminderDays: [30, 14, 7],
}

function safeInt(v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function parseDateParts(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''))
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null
  }
  return { year, month, day, utcDate: d }
}

function toIsoDate(year, month1Based, day) {
  const d = new Date(Date.UTC(year, month1Based - 1, day))
  return d.toISOString().slice(0, 10)
}

function getTodayIso() {
  return new Date().toISOString().slice(0, 10)
}

function formatDateVN(dateStr) {
  const p = parseDateParts(dateStr)
  if (!p) return ''
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`
}

function getDaysDiffFromToday(dateStr, todayStr) {
  const a = parseDateParts(dateStr)
  const b = parseDateParts(todayStr)
  if (!a || !b) return 0
  return Math.round((a.utcDate.getTime() - b.utcDate.getTime()) / 86400000)
}

function getEventStatusMeta(event, todayStr) {
  const diff = getDaysDiffFromToday(event.start_date, todayStr)
  if (event.status === 'completed') {
    return { key: 'completed', label: 'Đã hoàn tất', tone: 'green' }
  }
  if (event.status === 'cancelled') {
    return { key: 'cancelled', label: 'Đã hủy', tone: 'gray' }
  }
  if (event.status === 'overdue' || diff < 0) {
    return { key: 'overdue', label: `Quá hạn ${Math.abs(diff)} ngày`, tone: 'red' }
  }
  if (diff <= 30) {
    return { key: 'upcoming', label: diff === 0 ? 'Hạn hôm nay' : `Sắp đến hạn (${diff} ngày)`, tone: 'amber' }
  }
  return null
}

function loadReminderConfig() {
  try {
    const raw = localStorage.getItem(REMINDER_CONFIG_KEY)
    if (!raw) {
      return { days: [90, 30, 14, 7], notifyAdminOnOverdue: true }
    }
    const parsed = JSON.parse(raw)
    return {
      days: Array.isArray(parsed.days) ? parsed.days.map(Number) : [90, 30, 14, 7],
      notifyAdminOnOverdue: Boolean(parsed.notifyAdminOnOverdue),
    }
  } catch {
    return { days: [90, 30, 14, 7], notifyAdminOnOverdue: true }
  }
}

function EventModal({ event, defaultDate, staff, onClose, onSaved, onDeleted, canEdit }) {
  const editing = Boolean(event?.id)
  const baseDate = parseDateParts(event?.start_date || defaultDate) ? (event?.start_date || defaultDate) : getTodayIso()

  const [form, setForm] = useState(() => ({
    ...EMPTY_FORM,
    title: event?.title || '',
    description: event?.description || '',
    eventType: event?.event_type || event?.eventType || 'custom',
    status: event?.status || 'pending',
    startDate: baseDate,
    endDate: event?.end_date || event?.endDate || baseDate,
    startTime: event?.start_time || event?.startTime || '',
    endTime: event?.end_time || event?.endTime || '',
    allDay: event?.all_day !== undefined ? Boolean(event.all_day) : true,
    location: event?.location || '',
    relatedId: event?.related_id || event?.relatedId || '',
    relatedType: event?.related_type || event?.relatedType || '',
    assigneeId: event?.assignee_id || event?.assigneeId || '',
    color: event?.color || '',
    reminderDays: Array.isArray(event?.reminder_days) ? event.reminder_days : [30, 14, 7],
  }))
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')

  const setField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }))
  const typeConfig = EVENT_TYPES.find((t) => t.value === form.eventType) || EVENT_TYPES[EVENT_TYPES.length - 1]

  const toggleReminderDay = (day) => {
    setField(
      'reminderDays',
      form.reminderDays.includes(day)
        ? form.reminderDays.filter((d) => d !== day)
        : [...form.reminderDays, day].sort((a, b) => b - a)
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.title.trim() || !canEdit) return
    setSaving(true)
    setError('')
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        eventType: form.eventType,
        status: form.status,
        startDate: form.startDate || getTodayIso(),
        endDate: form.endDate || form.startDate || getTodayIso(),
        startTime: form.allDay ? '' : form.startTime,
        endTime: form.allDay ? '' : form.endTime,
        allDay: form.allDay,
        location: form.location.trim(),
        relatedId: form.relatedId.trim() || null,
        relatedType: form.relatedType.trim() || null,
        assigneeId: form.assigneeId || null,
        color: form.color || typeConfig.color,
        reminderDays: form.reminderDays,
      }
      const res = editing
        ? await updateCalendarEvent(event.id, payload)
        : await createCalendarEvent(payload)
      onSaved(res.event, !editing)
    } catch (err) {
      setError(err.message || 'Không thể lưu lịch')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!editing || !window.confirm(`Xóa "${event.title}"?`)) return
    setDeleting(true)
    setError('')
    try {
      await deleteCalendarEvent(event.id)
      onDeleted(event.id)
    } catch (err) {
      setError(err.message || 'Không thể xóa')
      setDeleting(false)
    }
  }

  return (
    <div className="modal-overlay cal-modal-overlay" onClick={onClose}>
      <form className="modal-card cal-modal" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div className="cal-modal-header">
          <div>
            <span className="cal-eyebrow">{editing ? 'CẬP NHẬT LỊCH' : 'TẠO LỊCH MỚI'}</span>
            <h2>{editing ? 'Chi tiết lịch công việc' : 'Tạo lịch công việc / hạn nộp'}</h2>
          </div>
          <button type="button" className="cal-icon-btn" onClick={onClose} aria-label="Đóng">
            <XCircle size={20} />
          </button>
        </div>

        <div className="cal-form-grid">
          <label className="cal-field cal-field-wide">
            <span>Hồ sơ / Công việc *</span>
            <input
              autoFocus
              required
              disabled={!canEdit}
              value={form.title}
              onChange={(e) => setField('title', e.target.value)}
              placeholder="VD: Nộp báo cáo tài chính năm 2026"
            />
          </label>

          <label className="cal-field">
            <span>Loại lịch</span>
            <select disabled={!canEdit} value={form.eventType} onChange={(e) => setField('eventType', e.target.value)}>
              {EVENT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="cal-field">
            <span>Trạng thái</span>
            <select disabled={!canEdit} value={form.status} onChange={(e) => setField('status', e.target.value)}>
              {EVENT_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <label className="cal-field">
            <span>Ngày bắt đầu / Hạn nộp *</span>
            <input
              type="date"
              required
              disabled={!canEdit}
              value={form.startDate}
              onChange={(e) => setField('startDate', e.target.value)}
            />
          </label>

          <label className="cal-field">
            <span>Ngày kết thúc</span>
            <input
              type="date"
              disabled={!canEdit}
              value={form.endDate}
              onChange={(e) => setField('endDate', e.target.value)}
            />
          </label>

          <label className="cal-field">
            <span>Doanh nghiệp / Đơn vị</span>
            <input
              disabled={!canEdit}
              value={form.location}
              onChange={(e) => setField('location', e.target.value)}
              placeholder="VD: Công ty A / Phòng họp"
            />
          </label>

          <label className="cal-field">
            <span>Người phụ trách</span>
            <select disabled={!canEdit} value={form.assigneeId} onChange={(e) => setField('assigneeId', e.target.value)}>
              <option value="">Chưa phân công</option>
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>

          <label className="cal-field cal-field-wide">
            <span>Mốc nhắc trước hạn (ngày)</span>
            <div className="cal-reminder-pills">
              {[30, 14, 7, 3, 1].map((day) => (
                <button
                  type="button"
                  key={day}
                  disabled={!canEdit}
                  className={form.reminderDays.includes(day) ? 'active' : ''}
                  onClick={() => toggleReminderDay(day)}
                >
                  {day} ngày
                </button>
              ))}
            </div>
          </label>

          <label className="cal-field cal-field-wide">
            <span>Ghi chú</span>
            <textarea
              rows={3}
              disabled={!canEdit}
              value={form.description}
              onChange={(e) => setField('description', e.target.value)}
              placeholder="Chi tiết hồ sơ, yêu cầu bổ sung..."
            />
          </label>
        </div>

        {error && <p className="cal-error-text">{error}</p>}

        <div className="cal-modal-footer">
          {editing && canEdit && (
            <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
              <Trash2 size={15} /> {deleting ? 'Đang xóa...' : 'Xóa'}
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Đóng
          </button>
          {canEdit && (
            <button type="submit" className="btn btn-primary" disabled={saving || !form.title.trim()}>
              {saving ? <Loader2 size={15} className="spin" /> : editing ? 'Lưu thay đổi' : 'Tạo lịch'}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

export default function CalendarView({ canEdit = false }) {
  const todayStr = getTodayIso()

  const [events, setEvents] = useState([])
  const [staffList, setStaffList] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')

  const [currentDate, setCurrentDate] = useState(todayStr)
  const [viewMode, setViewMode] = useState('month') // 'month' | 'week' | 'list'
  const [kpiFilter, setKpiFilter] = useState('all') // 'all' | 'upcoming' | 'overdue' | 'unsubmitted' | 'completed'

  // Filters
  const [companyFilter, setCompanyFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [rangeStart, setRangeStart] = useState('')
  const [rangeEnd, setRangeEnd] = useState('')
  const [search, setSearch] = useState('')

  // Selection & pagination
  const [selectedIds, setSelectedIds] = useState([])
  const [page, setPage] = useState(1)
  const pageSize = 5

  // Modal & stats
  const [modalEvent, setModalEvent] = useState(null)
  const [stats, setStats] = useState({
    today: 0,
    tomorrow: 0,
    thisWeek: 0,
    thisMonth: 0,
    overdue: 0,
  })

  // Reminder config
  const [reminderConfig, setReminderConfig] = useState(loadReminderConfig)
  const [notifPermission, setNotifPermission] = useState('default')
  const [remindersEnabled, setRemindersEnabledState] = useState(false)

  const parsedCurrent = parseDateParts(currentDate) || parseDateParts(todayStr)
  const activeYear = parsedCurrent.year
  const activeMonth = parsedCurrent.month // 1..12

  const showToast = (msg) => {
    setToast(msg)
    window.clearTimeout(window.__calToastTimer)
    window.__calToastTimer = window.setTimeout(() => setToast(''), 3000)
  }

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [eventsRes, statsRes] = await Promise.all([
        fetchCalendarEvents({
          view: 'month',
          date: currentDate,
          eventType: typeFilter !== 'all' ? typeFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          search: search.trim() || undefined,
        }),
        fetchCalendarStats().catch(() => ({ stats: {} })),
      ])
      const rows = Array.isArray(eventsRes?.events) ? eventsRes.events : []
      setEvents(rows)
      const st = statsRes?.stats || {}
      setStats({
        today: safeInt(st.today),
        tomorrow: safeInt(st.tomorrow),
        thisWeek: safeInt(st.thisWeek),
        thisMonth: safeInt(st.thisMonth),
        overdue: safeInt(st.overdue),
      })
      setError('')
    } catch (err) {
      setError(err.message || 'Không tải được dữ liệu lịch')
    } finally {
      setLoading(false)
    }
  }, [currentDate, typeFilter, statusFilter, search])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    fetchContactStaff()
      .then((res) => setStaffList(Array.isArray(res?.staff) ? res.staff : []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const perm = await requestNotificationPermission()
        if (!cancelled) setNotifPermission(perm)
        const session = await getNotifySession()
        if (!cancelled) setRemindersEnabledState(Boolean(session?.remindersEnabled))
      } catch (err) {
        console.warn('Khởi tạo thông báo nền thất bại:', err)
      }
    })()
    return () => { cancelled = true }
  }, [])

  const companies = useMemo(() => {
    const set = new Set()
    for (const e of events) {
      if (e.location) set.add(e.location)
    }
    return [...set]
  }, [events])

  const enrichedEvents = useMemo(() => {
    return events.map((e) => ({
      ...e,
      _meta: getEventStatusMeta(e, todayStr),
      _color: e.color || EVENT_TYPES.find((t) => t.value === e.event_type)?.color || '#3b82f6',
    }))
  }, [events, todayStr])

  const kpiCounts = useMemo(() => {
    let upcoming = 0
    let overdue = 0
    let completed = 0
    for (const e of enrichedEvents) {
      if (e._meta?.key === 'completed') completed += 1
      else if (e._meta?.key === 'overdue') overdue += 1
      else if (e._meta?.key === 'upcoming') upcoming += 1
    }
    return { upcoming, overdue, completed }
  }, [enrichedEvents])

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase()
    return enrichedEvents.filter((e) => {
      if (kpiFilter !== 'all' && e._meta?.key !== kpiFilter) return false
      if (companyFilter !== 'all' && e.location !== companyFilter) return false
      if (rangeStart && e.start_date < rangeStart) return false
      if (rangeEnd && e.start_date > rangeEnd) return false
      if (q) {
        const hay = `${e.title || ''} ${e.location || ''} ${e.assignee?.name || ''} ${e.description || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [enrichedEvents, kpiFilter, companyFilter, rangeStart, rangeEnd, search])

  const attentionEvents = useMemo(() => {
    return filteredEvents.filter((e) => e._meta.key !== 'completed')
  }, [filteredEvents])

  const totalPages = Math.max(1, Math.ceil(attentionEvents.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const pagedAttention = attentionEvents.slice((safePage - 1) * pageSize, safePage * pageSize)

  const navigateMonth = (delta) => {
    const d = new Date(Date.UTC(activeYear, activeMonth - 1 + delta, 1))
    setCurrentDate(d.toISOString().slice(0, 10))
    setPage(1)
  }

  const navigateWeek = (delta) => {
    const d = new Date(Date.UTC(activeYear, activeMonth - 1, parsedCurrent.day + delta * 7))
    setCurrentDate(d.toISOString().slice(0, 10))
    setPage(1)
  }

  // Build calendar cells (Monday-first like screenshot)
  const calendarCells = useMemo(() => {
    const firstDow = new Date(Date.UTC(activeYear, activeMonth - 1, 1)).getUTCDay() // 0=Sun
    const offset = (firstDow + 6) % 7 // 0=Mon..6=Sun
    const daysInMonth = new Date(Date.UTC(activeYear, activeMonth, 0)).getUTCDate()
    const daysInPrev = new Date(Date.UTC(activeYear, activeMonth - 1, 0)).getUTCDate()

    const cells = []
    for (let i = offset - 1; i >= 0; i--) {
      const day = daysInPrev - i
      const prevDate = new Date(Date.UTC(activeYear, activeMonth - 2, day))
      cells.push({ iso: prevDate.toISOString().slice(0, 10), day, outside: true })
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ iso: toIsoDate(activeYear, activeMonth, day), day, outside: false })
    }
    let nextDay = 1
    while (cells.length % 7 !== 0) {
      const nextDate = new Date(Date.UTC(activeYear, activeMonth, nextDay++))
      cells.push({ iso: nextDate.toISOString().slice(0, 10), day: nextDate.getUTCDate(), outside: true })
    }
    return cells
  }, [activeYear, activeMonth])

  const weekCells = useMemo(() => {
    const d = new Date(Date.UTC(activeYear, activeMonth - 1, parsedCurrent.day))
    const offset = (d.getUTCDay() + 6) % 7
    const monday = new Date(Date.UTC(activeYear, activeMonth - 1, parsedCurrent.day - offset))
    return Array.from({ length: 7 }, (_, i) => {
      const cur = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + i))
      return {
        iso: cur.toISOString().slice(0, 10),
        day: cur.getUTCDate(),
        outside: cur.getUTCMonth() + 1 !== activeMonth,
      }
    })
  }, [activeYear, activeMonth, parsedCurrent.day])

  const toggleSelectAll = () => {
    const pageIds = pagedAttention.map((e) => e.id)
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)))
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...pageIds])])
    }
  }

  const toggleSelectRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const handleBulkNotify = async () => {
    const ids = selectedIds.length ? selectedIds : attentionEvents.map((e) => e.id)
    if (ids.length === 0) return
    if (typeof Notification === 'undefined') {
      showToast('Trình duyệt này không hỗ trợ thông báo.')
      return
    }
    let perm = Notification.permission
    if (perm === 'default') perm = await requestNotificationPermission()
    if (perm !== 'granted') {
      showToast('Cần cấp quyền thông báo trình duyệt để gửi.')
      return
    }
    const db = await openNotifyDb().catch(() => null)
    const now = Date.now()
    let sent = 0
    for (const id of ids) {
      const ev = enrichedEvents.find((e) => e.id === id)
      if (!ev) continue
      const base = `${formatDateVN(ev.start_date)}`
      const body = ev.start_time ? `${base} ${ev.start_time}` : base
      const fullBody = ev.location ? `${body} \u2022 ${ev.location}` : body
      try {
        new Notification(ev.title, {
          body: fullBody,
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          tag: `bulk-${ev.id}`,
          renotify: false,
        })
        if (db) {
          await putNotified(db, {
            key: `bulk-${ev.id}`,
            eventId: ev.id,
            offset: 0,
            title: ev.title,
            notifiedAt: now,
            dueAt: now,
            updatedAt: ev.updated_at,
          })
        }
        sent += 1
      } catch {
        // silently skip individual failures
      }
    }
    showToast(`Đã gửi thông báo cho ${sent}/${ids.length} sự kiện.`)
  }

  const handleNotifyOne = async (id) => {
    if (typeof Notification === 'undefined') {
      showToast('Trình duyệt này không hỗ trợ thông báo.')
      return
    }
    let perm = Notification.permission
    if (perm === 'default') perm = await requestNotificationPermission()
    if (perm !== 'granted') {
      showToast('Cần cấp quyền thông báo trình duyệt để gửi.')
      return
    }
    const ev = enrichedEvents.find((e) => e.id === id)
    if (!ev) return
    const db = await openNotifyDb().catch(() => null)
    const now = Date.now()
    const base = `${formatDateVN(ev.start_date)}`
    const body = ev.start_time ? `${base} ${ev.start_time}` : base
    const fullBody = ev.location ? `${body} \u2022 ${ev.location}` : body
    try {
      new Notification(ev.title, {
        body: fullBody,
        icon: '/favicon.svg',
        badge: '/favicon.svg',
        tag: `one-${ev.id}`,
        renotify: false,
      })
      if (db) {
        await putNotified(db, {
          key: `one-${ev.id}`,
          eventId: ev.id,
          offset: 0,
          title: ev.title,
          notifiedAt: now,
          dueAt: now,
          updatedAt: ev.updated_at,
        })
      }
      showToast(`Đã gửi thông báo: ${ev.title}.`)
    } catch {
      showToast('Không thể gửi thông báo.')
    }
  }

  const toggleConfigDay = (day) => {
    setReminderConfig((prev) => ({
      ...prev,
      days: prev.days.includes(day) ? prev.days.filter((d) => d !== day) : [...prev.days, day],
    }))
  }

  const handleSaveConfig = () => {
    localStorage.setItem(REMINDER_CONFIG_KEY, JSON.stringify(reminderConfig))
    showToast('Đã lưu cấu hình nhắc hạn & thông báo.')
  }

  const handleToggleReminders = async (checked) => {
    setRemindersEnabledState(checked)
    try {
      await setRemindersEnabled(checked)
      showToast(checked ? 'Đã bật nhắc nhở nền.' : 'Đã tắt nhắc nhở nền.')
    } catch (err) {
      setRemindersEnabledState(!checked)
      showToast('Không thể cập nhật nhắc nhở nền.')
    }
  }

  const handleEnableNotif = async () => {
    try {
      const perm = await requestNotificationPermission()
      setNotifPermission(perm)
      if (perm === 'granted') {
        await setRemindersEnabled(true)
        setRemindersEnabledState(true)
        showToast('Đã cấp quyền và bật nhắc nhở nền.')
      }
    } catch (err) {
      showToast('Không thể cấp quyền thông báo.')
    }
  }

  const handleSaved = () => {
    setModalEvent(null)
    loadData()
    showToast('Đã cập nhật lịch công việc.')
  }

  const handleDeleted = () => {
    setModalEvent(null)
    loadData()
    showToast('Đã xóa sự kiện.')
  }

  const cellsToRender = viewMode === 'week' ? weekCells : calendarCells

  return (
    <div className="cal-page">
      {/* Header */}
      <div className="cal-header">
        <div>
          <h1 className="cal-title">
            <CalendarDays size={22} /> Lịch công việc &amp; hạn nộp
          </h1>
          <p className="cal-subtitle">
            Quản lý lịch nộp hồ sơ, theo dõi tiến độ và cấu hình thông báo nhắc hạn.
          </p>
        </div>
        <div className="cal-header-actions">
          <NotificationBell notifications={stats} onClick={() => setViewMode('list')} />
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setModalEvent({ mode: 'create', date: currentDate })}
            >
              <Plus size={16} /> Tạo lịch mới
            </button>
          )}
        </div>
      </div>

      {toast && (
        <div className="cal-toast">
          <CheckCircle2 size={16} /> {toast}
        </div>
      )}

      {error && (
        <div className="cal-error-banner">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="cal-kpi-grid">
        <button
          type="button"
          className={`cal-kpi-card tone-amber ${kpiFilter === 'upcoming' ? 'active' : ''}`}
          onClick={() => {
            setKpiFilter((prev) => (prev === 'upcoming' ? 'all' : 'upcoming'))
            setPage(1)
          }}
        >
          <span className="cal-kpi-icon"><Clock size={20} /></span>
          <div className="cal-kpi-body">
            <small>Sắp đến hạn</small>
            <strong>{safeInt(kpiCounts.upcoming)} hồ sơ</strong>
          </div>
          <ChevronRight size={18} />
        </button>

        <button
          type="button"
          className={`cal-kpi-card tone-red ${kpiFilter === 'overdue' ? 'active' : ''}`}
          onClick={() => {
            setKpiFilter((prev) => (prev === 'overdue' ? 'all' : 'overdue'))
            setPage(1)
          }}
        >
          <span className="cal-kpi-icon"><AlertTriangle size={20} /></span>
          <div className="cal-kpi-body">
            <small>Quá hạn</small>
            <strong>{safeInt(kpiCounts.overdue)} hồ sơ</strong>
          </div>
          <ChevronRight size={18} />
        </button>

        <button
          type="button"
          className={`cal-kpi-card tone-green ${kpiFilter === 'completed' ? 'active' : ''}`}
          onClick={() => {
            setKpiFilter((prev) => (prev === 'completed' ? 'all' : 'completed'))
            setPage(1)
          }}
        >
          <span className="cal-kpi-icon"><CheckCircle2 size={20} /></span>
          <div className="cal-kpi-body">
            <small>Đã hoàn tất</small>
            <strong>{safeInt(kpiCounts.completed)} hồ sơ</strong>
          </div>
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Filter Bar */}
      <div className="cal-filter-bar">
        <label className="cal-filter-item">
          <span>Doanh nghiệp</span>
          <select value={companyFilter} onChange={(e) => { setCompanyFilter(e.target.value); setPage(1) }}>
            <option value="all">Tất cả doanh nghiệp</option>
            {companies.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>

        <label className="cal-filter-item">
          <span>Loại hồ sơ</span>
          <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1) }}>
            <option value="all">Tất cả loại hồ sơ</option>
            {EVENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </label>

        <label className="cal-filter-item">
          <span>Trạng thái</span>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }}>
            <option value="all">Tất cả trạng thái</option>
            {EVENT_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </label>

        <div className="cal-filter-item cal-date-range">
          <span>Khoảng thời gian</span>
          <div className="cal-date-inputs">
            <input type="date" value={rangeStart} onChange={(e) => { setRangeStart(e.target.value); setPage(1) }} />
            <span>-</span>
            <input type="date" value={rangeEnd} onChange={(e) => { setRangeEnd(e.target.value); setPage(1) }} />
          </div>
        </div>

        <label className="cal-filter-search">
          <Search size={15} />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            placeholder="Tìm kiếm hồ sơ, công việc..."
          />
        </label>
      </div>

      {/* Main Split Section */}
      <div className="cal-split-grid">
        {/* Left: Calendar */}
        <div className="cal-card cal-calendar-panel">
          <div className="cal-panel-toolbar">
            <div className="cal-month-nav">
              <button
                type="button"
                className="cal-icon-btn"
                onClick={() => (viewMode === 'week' ? navigateWeek(-1) : navigateMonth(-1))}
                aria-label="Lùi"
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                className="cal-month-label"
                onClick={() => setCurrentDate(todayStr)}
                title="Về hôm nay"
              >
                <Calendar size={15} />
                Tháng {String(activeMonth).padStart(2, '0')}/{activeYear}
              </button>
              <button
                type="button"
                className="cal-icon-btn"
                onClick={() => (viewMode === 'week' ? navigateWeek(1) : navigateMonth(1))}
                aria-label="Tiến"
              >
                <ChevronRight size={17} />
              </button>
            </div>

            <div className="cal-segmented">
              <button type="button" className={viewMode === 'month' ? 'active' : ''} onClick={() => setViewMode('month')}>
                Tháng
              </button>
              <button type="button" className={viewMode === 'week' ? 'active' : ''} onClick={() => setViewMode('week')}>
                Tuần
              </button>
              <button type="button" className={viewMode === 'list' ? 'active' : ''} onClick={() => setViewMode('list')}>
                <List size={14} /> Danh sách
              </button>
            </div>
          </div>

          {loading ? (
            <div className="cal-loading">
              <Loader2 size={26} className="spin" /> Đang tải lịch...
            </div>
          ) : viewMode === 'list' ? (
            <div className="cal-mini-list">
              {filteredEvents.length === 0 ? (
                <p className="cal-empty-text">Không có sự kiện phù hợp.</p>
              ) : (
                filteredEvents.map((ev) => (
                  <button
                    type="button"
                    key={ev.id}
                    className="cal-mini-list-row"
                    onClick={() => setModalEvent(ev)}
                  >
                    <span className="cal-dot" style={{ background: ev._color }} />
                    <div className="cal-mini-list-main">
                      <strong>{ev.title}</strong>
                      <small>{formatDateVN(ev.start_date)} • {ev.location || 'Chưa rõ đơn vị'}</small>
                    </div>
                    <span className={`cal-badge tone-${ev._meta?.tone || 'gray'}`}>{ev._meta?.label || ''}</span>
                  </button>
                ))
              )}
            </div>
          ) : (
            <>
              <div className="cal-weekdays">
                {['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="cal-days-grid">
                {cellsToRender.map((cell) => {
                  const dayEvents = filteredEvents.filter((e) => e.start_date === cell.iso)
                  const isToday = cell.iso === todayStr
                  const isSelected = cell.iso === currentDate
                  return (
                    <div
                      key={cell.iso}
                      className={`cal-day-cell ${cell.outside ? 'outside' : ''} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`}
                      onClick={() => setCurrentDate(cell.iso)}
                    >
                      <span className="cal-day-num">{cell.day}</span>
                      <div className="cal-day-chips">
                        {dayEvents.slice(0, 2).map((ev) => (
                          <button
                            type="button"
                            key={ev.id}
                            className="cal-day-chip"
                            style={{ borderLeftColor: ev._color }}
                            onClick={(e) => {
                              e.stopPropagation()
                              setModalEvent(ev)
                            }}
                            title={ev.title}
                          >
                            {ev.title}
                          </button>
                        ))}
                        {dayEvents.length > 2 && (
                          <span className="cal-more-chip">+{dayEvents.length - 2}</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          <div className="cal-legend">
            <span><i style={{ background: '#22c55e' }} /> Đã nộp</span>
            <span><i style={{ background: '#eab308' }} /> Sắp đến hạn (≤ 30 ngày)</span>
            <span><i style={{ background: '#ef4444' }} /> Quá hạn</span>
            <span><i style={{ background: '#8b5cf6' }} /> Khác (họp, nội bộ...)</span>
          </div>
        </div>

        {/* Right: Attention Table */}
        <div className="cal-card cal-attention-panel">
          <div className="cal-panel-toolbar">
            <h2 className="cal-panel-title">
              <Filter size={17} /> Hồ sơ cần chú ý ({safeInt(attentionEvents.length)} hồ sơ)
            </h2>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleBulkNotify}>
              <Send size={14} /> Gửi thông báo hàng loạt
            </button>
          </div>

          <div className="cal-table-wrap">
            <table className="cal-table">
              <thead>
                <tr>
                  <th style={{ width: 36 }}>
                    <input
                      type="checkbox"
                      checked={pagedAttention.length > 0 && pagedAttention.every((e) => selectedIds.includes(e.id))}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th>Doanh nghiệp</th>
                  <th>Hồ sơ / Công việc</th>
                  <th>Hạn nộp</th>
                  <th>Trạng thái</th>
                  <th>Người phụ trách</th>
                  <th style={{ width: 80 }}>Hành động</th>
                </tr>
              </thead>
              <tbody>
                {pagedAttention.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="cal-empty-cell">
                      Không có hồ sơ cần chú ý trong khoảng lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  pagedAttention.map((ev) => (
                    <tr key={ev.id} onClick={() => setModalEvent(ev)}>
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(ev.id)}
                          onChange={() => toggleSelectRow(ev.id)}
                        />
                      </td>
                      <td className="cell-strong">{ev.location || '—'}</td>
                      <td className="cell-title">{ev.title}</td>
                      <td>{formatDateVN(ev.start_date)}</td>
                      <td>
                        <span className={`cal-badge tone-${ev._meta?.tone || 'gray'}`}>
                          {ev._meta?.label || ''}
                        </span>
                      </td>
                      <td>{ev.assignee?.name || 'Chưa phân công'}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="cal-row-actions">
                          <button type="button" className="cal-icon-btn sm" onClick={() => setModalEvent(ev)} title="Xem">
                            <Eye size={14} />
                          </button>
                          <button type="button" className="cal-icon-btn sm" onClick={(e) => { e.stopPropagation(); handleNotifyOne(ev.id) }} title="Nhắc">
                            <Bell size={14} />
                          </button>
                          <button type="button" className="cal-icon-btn sm" onClick={() => setModalEvent(ev)} title="Sửa">
                            <MoreHorizontal size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="cal-table-footer">
            <span className="cal-muted">
              Hiển thị {safeInt(pagedAttention.length)} / {safeInt(attentionEvents.length)} hồ sơ
            </span>
            <div className="cal-pager">
              <button
                type="button"
                className="page-btn"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={15} />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <button
                  type="button"
                  key={p}
                  className={`page-btn ${p === safePage ? 'active' : ''}`}
                  onClick={() => setPage(p)}
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                className="page-btn"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Reminder Config */}
      <div className="cal-card cal-config-card">
        <div className="cal-config-head">
          <div>
            <h2><Settings size={17} /> Cấu hình nhắc hạn &amp; thông báo</h2>
            <p>Thiết lập các mốc thời gian hệ thống tự động gửi thông báo nhắc nộp hồ sơ cho người phụ trách.</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={handleSaveConfig}>
            <Save size={15} /> Lưu cấu hình
          </button>
        </div>

        <div className="cal-config-body">
          <div className="cal-config-days">
            {[
              { day: 90, label: 'Trước 3 tháng', sub: '(90 ngày)' },
              { day: 30, label: 'Trước 1 tháng', sub: '(30 ngày)' },
              { day: 14, label: 'Trước 2 tuần', sub: '(14 ngày)' },
              { day: 7, label: 'Trước 1 tuần', sub: '(7 ngày)' },
            ].map((item) => {
              const active = reminderConfig.days.includes(item.day)
              return (
                <label key={item.day} className={`cal-config-box ${active ? 'active' : ''}`}>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => toggleConfigDay(item.day)}
                  />
                  <div>
                    <strong>{item.label}</strong>
                    <small>{item.sub}</small>
                  </div>
                </label>
              )
            })}
          </div>

          <label className="cal-config-overdue">
            <input
              type="checkbox"
              checked={reminderConfig.notifyAdminOnOverdue}
              onChange={(e) =>
                setReminderConfig((prev) => ({ ...prev, notifyAdminOnOverdue: e.target.checked }))
              }
            />
            <div>
              <strong>Khi đã quá hạn mà user chưa nộp</strong>
              <small>Gửi notice (thông báo trên hệ thống) và thông báo cho admin</small>
            </div>
          </label>

          <div className="cal-config-notif">
            <label className="cal-config-notif-toggle">
              <input
                type="checkbox"
                checked={remindersEnabled}
                onChange={(e) => handleToggleReminders(e.target.checked)}
              />
              <div>
                <strong>Nhắc nhở nền khi đến hẹn</strong>
                <small>
                  Hiển thị thông báo trên máy tính/điện thoại ngay cả khi không mở CMS. Cần cấp quyền
                  thông báo trình duyệt.
                </small>
              </div>
            </label>
            {notifPermission === 'default' && (
              <button type="button" className="btn btn-outline btn-sm" onClick={handleEnableNotif}>
                Cấp quyền thông báo
              </button>
            )}
            {notifPermission === 'granted' && (
              <span className="cal-muted" style={{ fontSize: 11, marginLeft: 8 }}>
                Đã cấp quyền thông báo
              </span>
            )}
            {notifPermission === 'denied' && (
              <span className="cal-muted" style={{ fontSize: 11, color: '#c73e54', marginLeft: 8 }}>
                Bị chặn thông báo (cho phép trong cài đặt trình duyệt để bật lại)
              </span>
            )}
          </div>
        </div>
      </div>

      {modalEvent && (
        <EventModal
          event={modalEvent.id ? modalEvent : null}
          defaultDate={modalEvent.date || currentDate}
          staff={staffList}
          onClose={() => setModalEvent(null)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
          canEdit={canEdit}
        />
      )}

      <style>{`
        .cal-page { display: flex; flex-direction: column; gap: 18px; }
        .cal-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
        .cal-title { display: flex; align-items: center; gap: 10px; margin: 0 0 4px; font-size: 22px; color: var(--text-h); }
        .cal-subtitle { margin: 0; font-size: 13px; color: var(--text); }
        .cal-header-actions { display: flex; align-items: center; gap: 10px; }

        .cal-toast { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 10px; background: var(--green-bg, #eaf8f1); color: var(--green, #279567); font-size: 13px; font-weight: 600; }
        .cal-error-banner { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 10px; background: var(--red-bg, #fff0f2); color: var(--red, #c73e54); font-size: 13px; font-weight: 600; }

        .cal-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(180px, 1fr)); gap: 14px; }
        .cal-kpi-card { display: flex; align-items: center; gap: 12px; padding: 16px 18px; border-radius: 14px; border: 1px solid var(--border); background: var(--panel); text-align: left; cursor: pointer; transition: transform 0.15s, box-shadow 0.15s, border-color 0.15s; }
        .cal-kpi-card:hover { transform: translateY(-1px); box-shadow: var(--shadow); }
        .cal-kpi-card.active { border-color: var(--primary-btn, #7a5bd6); box-shadow: 0 0 0 2px rgba(122, 91, 214, 0.16); }
        .cal-kpi-icon { width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .cal-kpi-card.tone-amber .cal-kpi-icon { background: #fff6df; color: #a66a00; }
        .cal-kpi-card.tone-red .cal-kpi-icon { background: #fff0f2; color: #dc2626; }
        .cal-kpi-card.tone-blue .cal-kpi-icon { background: #edf5ff; color: #2d75d8; }
        .cal-kpi-card.tone-green .cal-kpi-icon { background: #eaf8f1; color: #279567; }
        .cal-kpi-body { display: flex; flex-direction: column; flex: 1; min-width: 0; }
        .cal-kpi-body small { font-size: 12px; color: var(--text); }
        .cal-kpi-body strong { font-size: 18px; color: var(--text-h); }

        .cal-filter-bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; padding: 14px; border-radius: 14px; background: var(--panel); border: 1px solid var(--border); box-shadow: var(--shadow); }
        .cal-filter-item { display: flex; flex-direction: column; gap: 4px; min-width: 155px; font-size: 11px; font-weight: 700; color: var(--text); }
        .cal-filter-item select, .cal-filter-item input { height: 36px; padding: 0 10px; border-radius: 9px; border: 1px solid var(--border); background: var(--bg); color: var(--text-h); font-size: 13px; }
        .cal-date-inputs { display: flex; align-items: center; gap: 6px; }
        .cal-filter-search { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 210px; height: 36px; padding: 0 12px; border-radius: 9px; border: 1px solid var(--border); background: var(--bg); color: var(--text); }
        .cal-filter-search input { border: 0; background: transparent; outline: 0; width: 100%; color: var(--text-h); font-size: 13px; }

        .cal-split-grid { display: grid; grid-template-columns: minmax(360px, 1.05fr) minmax(460px, 1.35fr); gap: 16px; align-items: start; }
        .cal-card { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 16px; box-shadow: var(--shadow); }
        .cal-panel-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
        .cal-panel-title { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 15px; color: var(--text-h); }

        .cal-month-nav { display: flex; align-items: center; gap: 6px; }
        .cal-month-label { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); color: var(--text-h); font-weight: 700; font-size: 13px; cursor: pointer; }
        .cal-segmented { display: inline-flex; padding: 3px; border-radius: 9px; background: var(--bg); border: 1px solid var(--border); }
        .cal-segmented button { display: inline-flex; align-items: center; gap: 5px; border: 0; background: transparent; color: var(--text); padding: 6px 11px; border-radius: 7px; font-size: 12px; font-weight: 600; cursor: pointer; }
        .cal-segmented button.active { background: var(--panel); color: var(--text-h); box-shadow: 0 1px 3px rgba(0,0,0,0.08); }

        .cal-weekdays { display: grid; grid-template-columns: repeat(7, 1fr); text-align: center; font-size: 11px; font-weight: 700; color: var(--text); padding: 6px 0; border-bottom: 1px solid var(--border); }
        .cal-days-grid { display: grid; grid-template-columns: repeat(7, 1fr); border-left: 1px solid var(--border); }
        .cal-day-cell { min-height: 76px; padding: 6px; border-right: 1px solid var(--border); border-bottom: 1px solid var(--border); display: flex; flex-direction: column; gap: 4px; cursor: pointer; }
        .cal-day-cell.outside { opacity: 0.45; background: var(--bg); }
        .cal-day-cell.selected { outline: 2px solid var(--primary-btn, #7a5bd6); outline-offset: -2px; }
        .cal-day-num { font-size: 12px; font-weight: 700; color: var(--text-h); }
        .cal-day-cell.today .cal-day-num { display: inline-flex; width: 22px; height: 22px; align-items: center; justify-content: center; border-radius: 50%; background: var(--primary-btn, #7a5bd6); color: #fff; }
        .cal-day-chips { display: flex; flex-direction: column; gap: 2px; }
        .cal-day-chip { border: 0; border-left: 3px solid #3b82f6; border-radius: 4px; background: var(--bg); color: var(--text-h); font-size: 10px; font-weight: 600; text-align: left; padding: 2px 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
        .cal-more-chip { font-size: 10px; color: var(--text); font-weight: 700; }

        .cal-legend { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 12px; font-size: 11px; color: var(--text); }
        .cal-legend span { display: inline-flex; align-items: center; gap: 6px; }
        .cal-legend i { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }

        .cal-mini-list { display: flex; flex-direction: column; gap: 8px; }
        .cal-mini-list-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--bg); text-align: left; cursor: pointer; }
        .cal-mini-list-main { display: flex; flex-direction: column; flex: 1; min-width: 0; }
        .cal-mini-list-main strong { font-size: 13px; color: var(--text-h); }
        .cal-mini-list-main small { font-size: 11px; color: var(--text); }
        .cal-dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }

        .cal-table-wrap { overflow-x: auto; }
        .cal-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
        .cal-table th { text-align: left; padding: 10px 10px; font-size: 11px; color: var(--text); background: var(--bg); border-bottom: 1px solid var(--border); white-space: nowrap; }
        .cal-table td { padding: 11px 10px; border-bottom: 1px solid var(--border); color: var(--text-h); vertical-align: middle; }
        .cal-table tbody tr { cursor: pointer; }
        .cal-table tbody tr:hover { background: var(--bg); }
        .cell-title { max-width: 210px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .cal-row-actions { display: inline-flex; gap: 4px; }

        .cal-badge { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; }
        .cal-badge.tone-red { background: #fff0f2; color: #c73e54; }
        .cal-badge.tone-amber { background: #fff6df; color: #a66a00; }
        .cal-badge.tone-blue { background: #edf5ff; color: #2d75d8; }
        .cal-badge.tone-green { background: #eaf8f1; color: #279567; }
        .cal-badge.tone-gray { background: #f1f2f5; color: #6b7280; }

        .cal-table-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
        .cal-pager { display: flex; align-items: center; gap: 4px; }
        .cal-muted { font-size: 12px; color: var(--text); }
        .cal-empty-cell, .cal-empty-text, .cal-loading { text-align: center; padding: 28px 12px; color: var(--text); }

        .cal-config-card { display: flex; flex-direction: column; gap: 14px; }
        .cal-config-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
        .cal-config-head h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: 16px; color: var(--text-h); }
        .cal-config-head p { margin: 0; font-size: 12.5px; color: var(--text); }
        .cal-config-body { display: flex; flex-wrap: wrap; gap: 12px; align-items: stretch; }
        .cal-config-days { display: grid; grid-template-columns: repeat(4, minmax(140px, 1fr)); gap: 10px; flex: 2; }
        .cal-config-box { display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--bg); cursor: pointer; }
        .cal-config-box.active { border-color: var(--primary-btn, #7a5bd6); }
        .cal-config-box div { display: flex; flex-direction: column; }
        .cal-config-box strong { font-size: 13px; color: var(--text-h); }
        .cal-config-box small { font-size: 11px; color: var(--text); }
        .cal-config-overdue { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--border); background: var(--bg); flex: 1; min-width: 240px; cursor: pointer; }
        .cal-config-overdue div { display: flex; flex-direction: column; }
        .cal-config-overdue strong { font-size: 13px; color: var(--text-h); }
        .cal-config-overdue small { font-size: 11px; color: var(--text); }

        .cal-config-notif { display: flex; align-items: start; gap: 10px; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--border); background: var(--bg); flex: 1; min-width: 240px; flex-wrap: wrap; }
        .cal-config-notif-toggle { display: flex; align-items: center; gap: 10px; cursor: pointer; }
        .cal-config-notif-toggle input { width: 18px; height: 18px; accent-color: var(--primary-btn, #7a5bd6); cursor: pointer; }
        .cal-config-notif-toggle div { display: flex; flex-direction: column; }
        .cal-config-notif-toggle strong { font-size: 13px; color: var(--text-h); }
        .cal-config-notif-toggle small { font-size: 11px; color: var(--text); }

        .cal-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--border); background: var(--panel); color: var(--text-h); cursor: pointer; }
        .cal-icon-btn.sm { width: 26px; height: 26px; }
        .btn-sm { padding: 7px 12px; font-size: 12px; }

        .cal-modal-overlay { z-index: 120; }
        .cal-modal { max-width: 680px; }
        .cal-modal-header { display: flex; justify-content: space-between; align-items: flex-start; }
        .cal-eyebrow { font-size: 11px; font-weight: 800; color: var(--primary-btn, #7a5bd6); letter-spacing: 0.6px; }
        .cal-form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .cal-field { display: flex; flex-direction: column; gap: 5px; font-size: 12px; font-weight: 600; color: var(--text-h); }
        .cal-field-wide { grid-column: 1 / -1; }
        .cal-field input, .cal-field select, .cal-field textarea { padding: 9px 11px; border-radius: 9px; border: 1px solid var(--border); background: var(--bg); color: var(--text-h); font-size: 13px; }
        .cal-reminder-pills { display: flex; flex-wrap: wrap; gap: 6px; }
        .cal-reminder-pills button { padding: 5px 11px; border-radius: 999px; border: 1px solid var(--border); background: var(--bg); color: var(--text); font-size: 12px; cursor: pointer; }
        .cal-reminder-pills button.active { background: var(--primary-btn, #7a5bd6); color: #fff; border-color: transparent; }
        .cal-modal-footer { display: flex; justify-content: flex-end; gap: 8px; padding-top: 8px; border-top: 1px solid var(--border); }
        .cal-error-text { margin: 0; color: var(--red, #c73e54); font-size: 12.5px; font-weight: 600; }

        @media (max-width: 1120px) {
          .cal-split-grid { grid-template-columns: 1fr; }
          .cal-kpi-grid { grid-template-columns: repeat(2, 1fr); }
          .cal-config-days { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 640px) {
          .cal-kpi-grid, .cal-form-grid, .cal-config-days { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  )
}