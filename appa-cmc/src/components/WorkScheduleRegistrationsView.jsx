import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Calendar,
  CheckCircle2,
  Delete,
  Filter,
  Plus,
  Search,
  XCircle,
} from 'lucide-react'
import {
  createWorkScheduleRegistration,
  deleteWorkScheduleRegistration,
  fetchWorkScheduleRegistrations,
  updateWorkScheduleRegistrationStatus,
} from '../api'

const STATUS_LABELS = {
  pending: { label: 'Chờ xử lý', tone: 'pending' },
  confirmed: { label: 'Đã xác nhận', tone: 'approved' },
  cancelled: { label: 'Đã hủy', tone: 'rejected' },
}

const STATUS_ORDER = ['pending', 'confirmed', 'cancelled']

const EMPTY_FORM = {
  bookingDate: '',
  timeSlot: '',
  artistName: '',
  stageName: '',
  snsAccount: '',
  musicChannel: '',
  phone: '',
  email: '',
}

export default function WorkScheduleRegistrationsView({ canEdit = false }) {
  const [registrations, setRegistrations] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [modal, setModal] = useState(null)

  const counts = useMemo(() => ({
    all: registrations.length,
    pending: registrations.filter((item) => item.status === 'pending').length,
    confirmed: registrations.filter((item) => item.status === 'confirmed').length,
    cancelled: registrations.filter((item) => item.status === 'cancelled').length,
  }), [registrations])

  const loadRegistrations = useCallback(async () => {
    try {
      const data = await fetchWorkScheduleRegistrations()
      setRegistrations(data.registrations || [])
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadRegistrations()
  }, [loadRegistrations])

  const filteredRegistrations = useMemo(() => {
    const term = search.trim().toLowerCase()
    return registrations.filter((item) => {
      const matchesSearch =
        !term ||
        item.artistName.toLowerCase().includes(term) ||
        item.stageName.toLowerCase().includes(term) ||
        item.phone.includes(term) ||
        item.email.toLowerCase().includes(term) ||
        item.id.toLowerCase().includes(term) ||
        item.bookingDate.toLowerCase().includes(term)
      const matchesStatus = statusFilter === 'all' || item.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [registrations, search, statusFilter])

  const openCreateModal = () => {
    setModal({ creating: true, form: { ...EMPTY_FORM } })
    setError('')
  }

  const handleCreateSubmit = async (event) => {
    event.preventDefault()
    const form = modal.form
    if (!form.artistName.trim() || !form.stageName.trim() || !form.phone.trim() || !form.bookingDate || !form.timeSlot) {
      setError('Vui lòng điền đầy đủ thông tin bắt buộc')
      return
    }
    setError('')
    try {
      const created = await createWorkScheduleRegistration({ ...form })
      setRegistrations((prev) => [created, ...prev])
      setModal(null)
      setSuccess(`Đăng ký thành công. Zalo OA của trang sẽ gửi tin nhắn xác nhận về số điện thoại ${form.phone}.`)
      window.setTimeout(() => setSuccess(''), 5000)
    } catch (err) {
      setError(err.message || 'Không thể tạo đăng ký lịch')
    }
  }

  const handleToggleStatus = async (item, nextStatus) => {
    if (item.status === nextStatus) return
    try {
      await updateWorkScheduleRegistrationStatus(item.id, nextStatus)
      setRegistrations((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, status: nextStatus } : i))
      )
    } catch (err) {
      setError(err.message || 'Không thể cập nhật trạng thái')
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Xóa đăng ký lịch này? Thao tác này không thể hoàn tác.')) return
    try {
      await deleteWorkScheduleRegistration(id)
      setRegistrations((prev) => prev.filter((i) => i.id !== id))
    } catch (err) {
      setError(err.message || 'Không thể xóa đăng ký lịch')
    }
  }

  return (
    <div className="work-schedule-page requests-page">
      <div className="page-header requests-page-header">
        <div>
          <span className="request-eyebrow">LỊCH LÀM VIỆC</span>
          <h1>ĐĂNG KÝ LỊCH LÀM VIỆC</h1>
          <p>Quản lý các lịch làm việc nghệ sĩ đăng ký từ trang công khai</p>
        </div>
        {canEdit && (
          <button type="button" className="btn btn-primary request-create-button" onClick={openCreateModal}>
            <Plus size={17} /> Tạo đăng ký mới
          </button>
        )}
      </div>

      <div className="request-summary-grid">
        <button type="button" className={statusFilter === 'all' ? 'active' : ''} onClick={() => setStatusFilter('all')}>
          <Calendar /><span>Tổng đăng ký<strong>{counts.all}</strong></span>
        </button>
        <button type="button" className={statusFilter === 'pending' ? 'active' : ''} onClick={() => setStatusFilter('pending')}>
          <Calendar size={16} style={{ color: '#a66a00' }} /><span>Chờ xử lý<strong>{counts.pending}</strong></span>
        </button>
        <button type="button" className={statusFilter === 'confirmed' ? 'active' : ''} onClick={() => setStatusFilter('confirmed')}>
          <CheckCircle2 /><span>Đã xác nhận<strong>{counts.confirmed}</strong></span>
        </button>
        <button type="button" className={statusFilter === 'cancelled' ? 'active' : ''} onClick={() => setStatusFilter('cancelled')}>
          <XCircle /><span>Đã hủy<strong>{counts.cancelled}</strong></span>
        </button>
      </div>

      <div className="request-toolbar">
        <label className="request-search">
          <Search size={16} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm mã, nghệ sĩ, SĐT, email..." />
        </label>
        <label className="request-filter">
          <Filter size={15} />
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">Tất cả trạng thái</option>
            {STATUS_ORDER.map((status) => (
              <option key={status} value={status}>{STATUS_LABELS[status].label}</option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="request-error" role="alert">{error}</p>}
      <div className="request-table-card">
        {loading ? (
          <div className="request-empty">Đang tải đăng ký lịch...</div>
        ) : filteredRegistrations.length === 0 ? (
          <div className="request-empty"><Calendar size={34} /><h3>Không có đăng ký lịch</h3><p>Thử thay đổi bộ lọc hoặc tạo đăng ký mới.</p></div>
        ) : (
          <table className="request-table">
            <thead>
              <tr>
                <th>Mã đăng ký</th>
                <th>Ngày làm việc</th>
                <th>Khung giờ</th>
                <th>Nghệ sĩ</th>
                <th>Nghệ danh</th>
                <th>SĐT</th>
                <th>Email</th>
                <th>Trạng thái</th>
                <th>Tạo lúc</th>
                {canEdit && <th>Hành động</th>}
              </tr>
            </thead>
            <tbody>
              {filteredRegistrations.map((item) => {
                const status = STATUS_LABELS[item.status] || STATUS_LABELS.pending
                return (
                  <tr key={item.id}>
                    <td className="cell-strong">{item.id}</td>
                    <td>{item.bookingDate}</td>
                    <td>{item.timeSlot}</td>
                    <td>{item.artistName}</td>
                    <td>{item.stageName}</td>
                    <td>{item.phone}</td>
                    <td>{item.email || '—'}</td>
                    <td><span className={`status-pill status-${status.tone}`} style={{ color: status.tone === 'pending' ? '#a66a00' : status.tone === 'approved' ? '#279567' : '#b8b8b8' }}>{status.label}</span></td>
                    <td>{new Date(item.createdAt).toLocaleString('vi-VN')}</td>
                    {canEdit && (
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {item.status === 'pending' && (
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() => handleToggleStatus(item, 'confirmed')}
                            >
                              <CheckCircle2 size={14} /> Xác nhận
                            </button>
                          )}
                          {item.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() => handleToggleStatus(item, 'cancelled')}
                            >
                              <XCircle size={14} /> Hủy
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => handleDelete(item.id)}
                          >
                            <Delete size={14} /> Xóa
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      {modal && modal.creating && (
        <div className="modal-overlay request-modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-card request-modal" onClick={(event) => event.stopPropagation()}>
            <div className="request-modal-header">
              <div>
                <span className="request-eyebrow">TẠO MỚI</span>
                <h2>Tạo đăng ký lịch</h2>
              </div>
              <button type="button" className="request-icon-button" onClick={() => setModal(null)} aria-label="Đóng"><XCircle size={20} /></button>
            </div>
            <form onSubmit={handleCreateSubmit}>
              <div className="request-form-grid">
                <label className="request-field">
                  <span>Ngày làm việc <span style={{ color: 'var(--red)' }}>*</span></span>
                  <input
                    type="text"
                    placeholder="Ví dụ: Thứ Năm, 16/12/2026"
                    value={modal.form.bookingDate}
                    onChange={(event) => setModal({ ...modal, form: { ...modal.form, bookingDate: event.target.value } })}
                    required
                  />
                </label>
                <label className="request-field">
                  <span>Khung giờ <span style={{ color: 'var(--red)' }}>*</span></span>
                  <input
                    type="text"
                    placeholder="Ví dụ: 09:00 - 10:00"
                    value={modal.form.timeSlot}
                    onChange={(event) => setModal({ ...modal, form: { ...modal.form, timeSlot: event.target.value } })}
                    required
                  />
                </label>
                <label className="request-field request-field-wide">
                  <span>Họ tên nghệ sĩ <span style={{ color: 'var(--red)' }}>*</span></span>
                  <input
                    type="text"
                    placeholder="Nhập họ và tên nghệ sĩ"
                    value={modal.form.artistName}
                    onChange={(event) => setModal({ ...modal, form: { ...modal.form, artistName: event.target.value } })}
                    required
                  />
                </label>
                <label className="request-field request-field-wide">
                  <span>Nghệ danh <span style={{ color: 'var(--red)' }}>*</span></span>
                  <input
                    type="text"
                    placeholder="Nhập nghệ danh"
                    value={modal.form.stageName}
                    onChange={(event) => setModal({ ...modal, form: { ...modal.form, stageName: event.target.value } })}
                    required
                  />
                </label>
                <label className="request-field">
                  <span>Tài khoản SNS</span>
                  <input
                    type="text"
                    placeholder="Facebook, Instagram,..."
                    value={modal.form.snsAccount}
                    onChange={(event) => setModal({ ...modal, form: { ...modal.form, snsAccount: event.target.value } })}
                  />
                </label>
                <label className="request-field">
                  <span>Kênh phát hành</span>
                  <input
                    type="text"
                    placeholder="YouTube, Zing MP3,..."
                    value={modal.form.musicChannel}
                    onChange={(event) => setModal({ ...modal, form: { ...modal.form, musicChannel: event.target.value } })}
                  />
                </label>
                <label className="request-field">
                  <span>Số điện thoại <span style={{ color: 'var(--red)' }}>*</span></span>
                  <input
                    type="tel"
                    placeholder="09xx xxx xxx"
                    value={modal.form.phone}
                    onChange={(event) => setModal({ ...modal, form: { ...modal.form, phone: event.target.value } })}
                    required
                  />
                </label>
                <label className="request-field">
                  <span>Email</span>
                  <input
                    type="email"
                    placeholder="email@example.com"
                    value={modal.form.email}
                    onChange={(event) => setModal({ ...modal, form: { ...modal.form, email: event.target.value } })}
                  />
                </label>
              </div>
      {error && <p className="request-error" role="alert">{error}</p>}
      {success && <p className="request-success" role="status">{success}</p>}
              <div className="request-modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setModal(null)}>Hủy</button>
                <button type="submit" className="btn btn-primary">Tạo đăng ký</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}