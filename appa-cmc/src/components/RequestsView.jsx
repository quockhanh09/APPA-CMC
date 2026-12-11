import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Banknote,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  FileCheck2,
  Filter,
  Gift,
  Plus,
  Search,
  ShoppingBag,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react'
import { createRequest, fetchRequests, reviewRequest } from '../api'

const TYPES = {
  leave: { label: 'Nghỉ phép', icon: CalendarDays, tone: 'purple' },
  late: { label: 'Đi muộn / về sớm', icon: Clock3, tone: 'orange' },
  provision: { label: 'Đề nghị cấp phát', icon: Gift, tone: 'blue' },
  attendance: { label: 'Điểm danh', icon: UserCheck, tone: 'green' },
  advance: { label: 'Đơn xin tiền', icon: Banknote, tone: 'pink' },
  expense: { label: 'Duyệt chi', icon: ShoppingBag, tone: 'amber' },
}

const STATUS = {
  pending: { label: 'Chờ duyệt', tone: 'pending' },
  approved: { label: 'Đã duyệt', tone: 'approved' },
  rejected: { label: 'Từ chối', tone: 'rejected' },
}

const EMPTY_FORM = {
  type: 'leave',
  title: '',
  description: '',
  startDate: '',
  endDate: '',
  amount: '',
}

function formatDate(value) {
  return value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('vi-VN') : '—'
}

function formatCurrency(value) {
  return value ? new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value) : '—'
}

function RequestModal({ request, currentUser, canEdit, onClose, onCreated, onReviewed }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const creating = !request
  const isMoneyRequest = ['advance', 'expense'].includes(form.type)

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const result = await createRequest({
        ...form,
        amount: isMoneyRequest ? Number(form.amount || 0) : 0,
      })
      onCreated(result.request)
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const review = async (status) => {
    setSaving(true)
    setError('')
    try {
      const result = await reviewRequest(request.id, { status, note })
      onReviewed(result.request)
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay request-modal-overlay" onClick={onClose}>
      <div className="modal-card request-modal" onClick={(event) => event.stopPropagation()}>
        <div className="request-modal-header">
          <div>
            <span className="request-eyebrow">{creating ? 'YÊU CẦU MỚI' : request.id}</span>
            <h2>{creating ? 'Tạo yêu cầu' : request.title}</h2>
          </div>
          <button type="button" className="request-icon-button" onClick={onClose} aria-label="Đóng"><X size={20} /></button>
        </div>

        {creating ? (
          <form onSubmit={submit}>
            <div className="request-form-grid">
              <label className="request-field">
                <span>Loại yêu cầu *</span>
                <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
                  {Object.entries(TYPES).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
                </select>
              </label>
              <label className="request-field">
                <span>Người đề nghị</span>
                <input value={currentUser?.name || ''} disabled />
              </label>
              <label className="request-field request-field-wide">
                <span>Tiêu đề *</span>
                <input
                  autoFocus
                  required
                  maxLength="200"
                  placeholder="Ví dụ: Xin nghỉ phép ngày 18/12"
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                />
              </label>
              <label className="request-field">
                <span>Từ ngày</span>
                <input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} />
              </label>
              <label className="request-field">
                <span>Đến ngày</span>
                <input type="date" min={form.startDate || undefined} value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} />
              </label>
              {isMoneyRequest && (
                <label className="request-field request-field-wide">
                  <span>Số tiền đề nghị *</span>
                  <input
                    required
                    min="0"
                    step="1000"
                    type="number"
                    value={form.amount}
                    onChange={(event) => setForm({ ...form, amount: event.target.value })}
                    placeholder="0"
                  />
                </label>
              )}
              <label className="request-field request-field-wide">
                <span>Nội dung và lý do *</span>
                <textarea
                  required
                  rows="5"
                  maxLength="4000"
                  placeholder="Mô tả rõ nội dung, thời gian, mục đích và thông tin cần người duyệt biết..."
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                />
              </label>
            </div>
            {error && <p className="request-error" role="alert">{error}</p>}
            <div className="request-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>Hủy</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Đang gửi...' : 'Gửi yêu cầu'}</button>
            </div>
          </form>
        ) : (
          <>
            <div className="request-detail-meta">
              <div><small>Người đề nghị</small><strong>{request.requesterName}</strong></div>
              <div><small>Loại yêu cầu</small><strong>{TYPES[request.type]?.label}</strong></div>
              <div><small>Thời gian</small><strong>{formatDate(request.startDate)}{request.endDate ? ` - ${formatDate(request.endDate)}` : ''}</strong></div>
              <div><small>Số tiền</small><strong>{formatCurrency(request.amount)}</strong></div>
            </div>
            <div className="request-detail-content">
              <h3>Nội dung yêu cầu</h3>
              <p>{request.description}</p>
            </div>
            <div className="request-review-block">
              <div className="request-review-heading">
                <h3>Kết quả xử lý</h3>
                <span className={`request-status request-status-${STATUS[request.status].tone}`}>{STATUS[request.status].label}</span>
              </div>
              {request.status === 'pending' && canEdit ? (
                <>
                  <label className="request-field">
                    <span>Ghi chú người duyệt</span>
                    <textarea rows="3" maxLength="2000" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Nhập lý do hoặc điều kiện duyệt..." />
                  </label>
                  {error && <p className="request-error" role="alert">{error}</p>}
                  <div className="request-modal-actions">
                    <button type="button" className="request-reject-button" disabled={saving} onClick={() => review('rejected')}><XCircle size={17} /> Từ chối</button>
                    <button type="button" className="request-approve-button" disabled={saving} onClick={() => review('approved')}><CheckCircle2 size={17} /> Duyệt yêu cầu</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="request-review-note">{request.reviewNote || (request.status === 'pending' ? 'Đang chờ người có quyền xử lý.' : 'Không có ghi chú.')}</p>
                  {request.reviewedAt && <small className="request-reviewer">{request.reviewerName} · {new Date(request.reviewedAt).toLocaleString('vi-VN')}</small>}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default function RequestsView({ canEdit = false, currentUser = null }) {
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [modal, setModal] = useState(undefined)

  const loadRequests = useCallback(async () => {
    try {
      const data = await fetchRequests()
      setRequests(data.requests || [])
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadRequests()
  }, [loadRequests])

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('vi')
    return requests.filter((request) =>
      (typeFilter === 'all' || request.type === typeFilter) &&
      (statusFilter === 'all' || request.status === statusFilter) &&
      (!term || `${request.id} ${request.title} ${request.requesterName} ${request.description}`.toLocaleLowerCase('vi').includes(term)))
  }, [requests, search, typeFilter, statusFilter])

  const counts = useMemo(() => ({
    all: requests.length,
    pending: requests.filter((item) => item.status === 'pending').length,
    approved: requests.filter((item) => item.status === 'approved').length,
    rejected: requests.filter((item) => item.status === 'rejected').length,
  }), [requests])

  const updateModalRequest = (request) => {
    setRequests((current) => current.map((item) => item.id === request.id ? request : item))
    setModal(request)
  }

  return (
    <div className="requests-page">
      <div className="page-header requests-page-header">
        <div>
          <span className="request-eyebrow">NGHIỆP VỤ NỘI BỘ</span>
          <h1>DUYỆT YÊU CẦU</h1>
          <p>Tập trung xử lý nghỉ phép, đi muộn, cấp phát, điểm danh, xin tiền và duyệt chi.</p>
        </div>
        <button type="button" className="btn btn-primary request-create-button" onClick={() => setModal(null)}>
          <Plus size={17} /> Tạo yêu cầu
        </button>
      </div>

      <div className="request-summary-grid">
        <button type="button" className={statusFilter === 'all' ? 'active' : ''} onClick={() => setStatusFilter('all')}><FileCheck2 /><span>Tổng yêu cầu<strong>{counts.all}</strong></span></button>
        <button type="button" className={statusFilter === 'pending' ? 'active' : ''} onClick={() => setStatusFilter('pending')}><Clock3 /><span>Chờ duyệt<strong>{counts.pending}</strong></span></button>
        <button type="button" className={statusFilter === 'approved' ? 'active' : ''} onClick={() => setStatusFilter('approved')}><Check /><span>Đã duyệt<strong>{counts.approved}</strong></span></button>
        <button type="button" className={statusFilter === 'rejected' ? 'active' : ''} onClick={() => setStatusFilter('rejected')}><X /><span>Từ chối<strong>{counts.rejected}</strong></span></button>
      </div>

      <div className="request-toolbar">
        <label className="request-search">
          <Search size={16} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm mã, tiêu đề hoặc người đề nghị..." />
        </label>
        <label className="request-filter">
          <Filter size={15} />
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
            <option value="all">Tất cả loại yêu cầu</option>
            {Object.entries(TYPES).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
          </select>
        </label>
        <label className="request-filter">
          <Clock3 size={15} />
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">Tất cả trạng thái</option>
            {Object.entries(STATUS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
          </select>
        </label>
      </div>

      {error && <p className="request-error" role="alert">{error}</p>}
      <div className="request-table-card">
        {loading ? <div className="request-empty">Đang tải yêu cầu...</div> : filtered.length === 0 ? (
          <div className="request-empty"><FileCheck2 size={34} /><h3>Không có yêu cầu</h3><p>Thử thay đổi bộ lọc hoặc tạo yêu cầu mới.</p></div>
        ) : (
          <table className="request-table">
            <thead><tr><th>Yêu cầu</th><th>Người đề nghị</th><th>Thời gian</th><th>Số tiền</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {filtered.map((request) => {
                const type = TYPES[request.type]
                const TypeIcon = type?.icon || FileCheck2
                return (
                  <tr key={request.id} onClick={() => setModal(request)}>
                    <td>
                      <div className="request-name-cell">
                        <span className={`request-type-icon tone-${type?.tone || 'blue'}`}><TypeIcon size={18} /></span>
                        <div><strong>{request.title}</strong><small>{request.id} · {type?.label}</small></div>
                      </div>
                    </td>
                    <td><strong className="request-person">{request.requesterName}</strong></td>
                    <td>{formatDate(request.startDate)}{request.endDate && request.endDate !== request.startDate ? ` - ${formatDate(request.endDate)}` : ''}</td>
                    <td>{formatCurrency(request.amount)}</td>
                    <td><span className={`request-status request-status-${STATUS[request.status].tone}`}>{STATUS[request.status].label}</span></td>
                    <td><button type="button" className="request-view-button" onClick={(event) => { event.stopPropagation(); setModal(request) }}>Xem</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {modal !== undefined && (
        <RequestModal
          request={modal}
          currentUser={currentUser}
          canEdit={canEdit}
          onClose={() => setModal(undefined)}
          onCreated={(request) => {
            setRequests((current) => [request, ...current])
            setModal(undefined)
          }}
          onReviewed={updateModalRequest}
        />
      )}
    </div>
  )
}
