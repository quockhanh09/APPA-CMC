import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  Circle,
  Clock3,
  Edit3,
  Filter,
  GripVertical,
  History,
  LayoutGrid,
  Link2,
  List,
  MessageSquare,
  Plus,
  Search,
  Send,
  Tag,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import { createTask, createTaskComment, deleteTask, fetchTasks, updateTask } from '../api'

const COLUMNS = [
  { id: 'backlog', label: 'Lập bảng kê', color: '#718096', hint: 'Chờ xử lý' },
  { id: 'check_link', label: 'Check link', color: '#2d75d8', hint: 'Đang kiểm tra liên kết' },
  { id: 'check_link_data', label: 'Check link (Data)', color: '#0d9488', hint: 'Đối chiếu dữ liệu' },
  { id: 'contract_signing', label: 'Ký hợp đồng ủy quyền', color: '#7a5bd6', hint: 'Chờ ký hợp đồng' },
  { id: 'system_entry', label: 'Nhập lên hệ thống', color: '#a66a00', hint: 'Đang nhập liệu' },
  { id: 'completed', label: 'Hoàn thành', color: '#279567', hint: 'Đã hoàn tất' },
]

const ACTIVE_STATUSES = ['check_link', 'check_link_data', 'contract_signing', 'system_entry']

const PRIORITIES = {
  low: { label: 'Thấp', className: 'task-priority-low' },
  medium: { label: 'Trung bình', className: 'task-priority-medium' },
  high: { label: 'Cao', className: 'task-priority-high' },
  urgent: { label: 'Khẩn cấp', className: 'task-priority-urgent' },
}

const EMPTY_FORM = {
  title: '',
  description: '',
  status: 'backlog',
  priority: 'medium',
  dueDate: '',
  assigneeId: '',
  tags: [],
  checklist: [],
  comments: [],
}

function initials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || '?'
}

function isOverdue(task) {
  if (!task.dueDate || task.status === 'completed') return false
  const end = new Date(`${task.dueDate}T23:59:59`)
  return !Number.isNaN(end.getTime()) && end < new Date()
}

function formatDate(value) {
  if (!value) return ''
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

function TaskModal({ task, initialStatus, staff, currentUser, onClose, onSaved, onDeleted, canEdit }) {
  const [form, setForm] = useState(() => ({
    ...EMPTY_FORM,
    ...(task || { status: initialStatus || 'backlog' }),
    tags: task?.tags || [],
    checklist: task?.checklist || [],
    comments: task?.comments || [],
  }))
  const [tagInput, setTagInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [commenting, setCommenting] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const editing = Boolean(task)

  const setField = (field, value) => setForm((current) => ({ ...current, [field]: value }))

  const addTag = () => {
    const value = tagInput.trim()
    if (value && !form.tags.includes(value) && form.tags.length < 8) {
      setField('tags', [...form.tags, value])
    }
    setTagInput('')
  }

  const toggleChecklist = (id) => {
    setField('checklist', form.checklist.map((item) =>
      item.id === id ? { ...item, completed: !item.completed } : item))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!form.title.trim() || !canEdit) return
    setSaving(true)
    setError('')
    try {
      const payload = {
        ...form,
        title: form.title.trim(),
        description: form.description.trim(),
        tags: form.tags,
        checklist: form.checklist,
      }
      const result = editing ? await updateTask(task.id, payload) : await createTask(payload)
      onSaved(result.task)
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!window.confirm(`Xóa nhiệm vụ "${task.title}"? Thao tác này không thể hoàn tác.`)) return
    setDeleting(true)
    setError('')
    try {
      await deleteTask(task.id)
      onDeleted(task.id)
    } catch (err) {
      setError(err.message)
      setDeleting(false)
    }
  }

  const handleComment = async () => {
    const text = commentText.trim()
    if (!text || !task || commenting) return
    setCommenting(true)
    setError('')
    try {
      const result = await createTaskComment(task.id, text)
      setForm((current) => ({ ...current, comments: result.task.comments }))
      setCommentText('')
      onSaved(result.task, false)
    } catch (err) {
      setError(err.message)
    } finally {
      setCommenting(false)
    }
  }

  const copyTaskLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#${task.id}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setError('Không thể sao chép liên kết nhiệm vụ')
    }
  }

  const saveAndComplete = async () => {
    if (!task || !canEdit || saving) return
    setSaving(true)
    setError('')
    try {
      const result = await updateTask(task.id, { status: 'completed' })
      setField('status', 'completed')
      onSaved(result.task, false)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const completedChecks = form.checklist.filter((item) => item.completed).length

  return (
    <div className={`modal-overlay task-modal-overlay${editing ? ' task-drawer-overlay' : ''}`} onClick={onClose}>
      <form className={`modal-card task-modal${editing ? ' task-detail-drawer' : ''}`} onClick={(event) => event.stopPropagation()} onSubmit={handleSubmit}>
        <div className="task-detail-topbar">
          <span className="task-modal-kicker">{editing ? <><CheckSquare size={13} /> {task.id}</> : 'NHIỆM VỤ MỚI'}</span>
          <div className="task-detail-actions">
            {editing && (
              <>
                <button type="button" onClick={saveAndComplete} title="Đánh dấu hoàn thành" disabled={!canEdit || form.status === 'completed' || saving}><Check size={16} /></button>
                <button type="button" onClick={copyTaskLink} title={copied ? 'Đã sao chép' : 'Sao chép liên kết'}>{copied ? <Check size={16} /> : <Link2 size={16} />}</button>
              </>
            )}
            <button type="button" onClick={onClose} aria-label="Đóng"><X size={19} /></button>
          </div>
        </div>

        {editing && (
          <div className="task-detail-quickbar">
            <span><Circle size={13} /> {COLUMNS.find((item) => item.id === form.status)?.label}</span>
            <span><History size={13} /> Cập nhật {task.updatedAt ? new Date(task.updatedAt).toLocaleDateString('vi-VN') : 'gần đây'}</span>
          </div>
        )}

        <label className="task-form-field task-form-field-title">
          {!editing && <span>Tên nhiệm vụ <b>*</b></span>}
          <input
            autoFocus
            value={form.title}
            onChange={(event) => setField('title', event.target.value)}
            placeholder="Nhập tiêu đề nhiệm vụ"
            required
            disabled={!canEdit}
          />
        </label>

        <div className={`task-form-grid${editing ? ' task-detail-properties' : ''}`}>
          <label className="task-form-field">
            <span><Circle size={14} /> Trạng thái</span>
            <select value={form.status} onChange={(event) => setField('status', event.target.value)} disabled={!canEdit}>
              {COLUMNS.map((column) => <option key={column.id} value={column.id}>{column.label}</option>)}
            </select>
          </label>
          <label className="task-form-field">
            <span><AlertCircle size={14} /> Mức ưu tiên</span>
            <select value={form.priority} onChange={(event) => setField('priority', event.target.value)} disabled={!canEdit}>
              {Object.entries(PRIORITIES).map(([value, priority]) => (
                <option key={value} value={value}>{priority.label}</option>
              ))}
            </select>
          </label>
          <label className="task-form-field">
            <span><UserRound size={14} /> Người phụ trách</span>
            <select value={form.assigneeId || ''} onChange={(event) => setField('assigneeId', event.target.value)} disabled={!canEdit}>
              <option value="">Chưa phân công</option>
              {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          </label>
          <label className="task-form-field">
            <span><CalendarDays size={14} /> Hạn hoàn thành</span>
            <input type="date" value={form.dueDate || ''} onChange={(event) => setField('dueDate', event.target.value)} disabled={!canEdit} />
          </label>
        </div>

        <label className="task-form-field task-description-field">
          <span><MessageSquare size={14} /> Mô tả</span>
          <textarea
            rows="4"
            value={form.description}
            onChange={(event) => setField('description', event.target.value)}
            placeholder="Thêm thông tin, yêu cầu và kết quả cần đạt..."
            disabled={!canEdit}
          />
        </label>

        <div className="task-form-field">
          <span><Tag size={14} /> Nhãn</span>
          <div className="task-tags-input">
            {form.tags.map((tag) => (
              <span className="task-tag" key={tag}>
                {tag}
                {canEdit && <button type="button" onClick={() => setField('tags', form.tags.filter((item) => item !== tag))}><X size={12} /></button>}
              </span>
            ))}
            {canEdit && (
              <input
                value={tagInput}
                onChange={(event) => setTagInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ',') {
                    event.preventDefault()
                    addTag()
                  }
                }}
                onBlur={addTag}
                placeholder="+ Thêm nhãn"
              />
            )}
          </div>
        </div>

        <div className="task-form-field">
          <span><CheckSquare size={14} /> Danh sách kiểm tra {form.checklist.length > 0 && <em>{completedChecks}/{form.checklist.length}</em>}</span>
          {form.checklist.length > 0 && (
            <div className="task-checklist-progress">
              <i style={{ width: `${(completedChecks / form.checklist.length) * 100}%` }} />
            </div>
          )}
          <div className="task-checklist">
            {form.checklist.map((item) => (
              <div className="task-checklist-row" key={item.id}>
                <button type="button" className={`task-check ${item.completed ? 'checked' : ''}`} onClick={() => toggleChecklist(item.id)} disabled={!canEdit}>
                  {item.completed && <Check size={12} />}
                </button>
                <input
                  value={item.title}
                  onChange={(event) => setField('checklist', form.checklist.map((current) =>
                    current.id === item.id ? { ...current, title: event.target.value } : current))}
                  disabled={!canEdit}
                />
                {canEdit && (
                  <button type="button" className="task-subtle-button" onClick={() => setField('checklist', form.checklist.filter((current) => current.id !== item.id))}>
                    <X size={15} />
                  </button>
                )}
              </div>
            ))}
            {canEdit && (
              <button
                type="button"
                className="task-add-checklist"
                onClick={() => setField('checklist', [...form.checklist, { id: crypto.randomUUID(), title: '', completed: false }])}
              >
                <Plus size={15} /> Thêm đầu việc
              </button>
            )}
          </div>
        </div>

        {editing && (
          <section className="task-comments-section">
            <h3>Bình luận <span>{form.comments.length}</span></h3>
            <div className="task-comments-list">
              {form.comments.length === 0 && (
                <div className="task-comments-empty">Chưa có bình luận. Hãy trao đổi thông tin công việc tại đây.</div>
              )}
              {form.comments.map((comment) => (
                <article className="task-comment" key={comment.id}>
                  <span className="task-comment-avatar">{initials(comment.authorName)}</span>
                  <div>
                    <header><strong>{comment.authorName}</strong><time>{new Date(comment.createdAt).toLocaleString('vi-VN')}</time></header>
                    <p>{comment.text}</p>
                  </div>
                </article>
              ))}
            </div>
            <div className="task-comment-composer">
              <span className="task-comment-avatar">{initials(currentUser?.name)}</span>
              <textarea
                rows="2"
                value={commentText}
                onChange={(event) => setCommentText(event.target.value)}
                onKeyDown={(event) => {
                  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') handleComment()
                }}
                placeholder="Thêm bình luận..."
              />
              <button type="button" onClick={handleComment} disabled={!commentText.trim() || commenting} title="Gửi bình luận">
                <Send size={15} />
              </button>
            </div>
          </section>
        )}

        {error && <p className="login-error" role="alert">{error}</p>}
        <div className="modal-actions task-modal-actions">
          {editing && canEdit && (
            <button type="button" className="btn btn-danger task-delete-button" onClick={handleDelete} disabled={deleting}>
              <Trash2 size={15} /> {deleting ? 'Đang xóa...' : 'Xóa'}
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={onClose}>Đóng</button>
          {canEdit && (
            <button type="submit" className="btn btn-primary" disabled={saving || !form.title.trim()}>
              {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo nhiệm vụ'}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

function TaskCard({ task, member, onOpen, onDragStart, onDragEnd, canEdit }) {
  const doneCount = task.checklist.filter((item) => item.completed).length
  const overdue = isOverdue(task)
  const priority = PRIORITIES[task.priority] || PRIORITIES.medium

  return (
    <article
      className={`task-card ${overdue ? 'overdue' : ''}`}
      draggable={canEdit}
      onDragStart={(event) => onDragStart(event, task)}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(task)}
      tabIndex="0"
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onOpen(task)
      }}
    >
      <div className="task-card-topline">
        <span className={`task-priority ${priority.className}`}>
          <span /> {priority.label}
        </span>
        {canEdit && <GripVertical className="task-drag-handle" size={15} aria-hidden="true" />}
      </div>
      <h3>{task.title}</h3>
      {task.description && <p className="task-card-description">{task.description}</p>}
      {task.tags.length > 0 && (
        <div className="task-card-tags">
          {task.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}
          {task.tags.length > 3 && <span>+{task.tags.length - 3}</span>}
        </div>
      )}
      <div className="task-card-meta">
        {task.dueDate && (
          <span className={overdue ? 'task-overdue-date' : ''}>
            <CalendarDays size={14} /> {formatDate(task.dueDate)}
          </span>
        )}
        {task.checklist.length > 0 && (
          <span className={doneCount === task.checklist.length ? 'task-checklist-complete' : ''}>
            <CheckSquare size={14} /> {doneCount}/{task.checklist.length}
          </span>
        )}
      </div>
      <div className="task-card-footer">
        <span className="task-id">{task.id}</span>
        {member ? (
          <span className="task-avatar" title={member.name}>{initials(member.name)}</span>
        ) : (
          <span className="task-avatar task-avatar-empty" title="Chưa phân công"><UserRound size={13} /></span>
        )}
      </div>
    </article>
  )
}

export default function TasksView({ canEdit = false, currentUser = null }) {
  const [tasks, setTasks] = useState([])
  const [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [assigneeFilter, setAssigneeFilter] = useState('all')
  const [view, setView] = useState('board')
  const [modalTask, setModalTask] = useState(undefined)
  const [draggedId, setDraggedId] = useState(null)
  const [dropColumn, setDropColumn] = useState(null)

  const loadTasks = useCallback(async () => {
    try {
      const taskData = await fetchTasks()
      setTasks(taskData.tasks || [])
      setStaff(taskData.staff || [])
      setError('')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadTasks()
  }, [loadTasks])

  const filteredTasks = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('vi')
    return tasks.filter((task) => {
      const haystack = `${task.title} ${task.description} ${task.id} ${task.tags.join(' ')}`.toLocaleLowerCase('vi')
      return (!term || haystack.includes(term)) &&
        (priorityFilter === 'all' || task.priority === priorityFilter) &&
        (assigneeFilter === 'all' ||
          (assigneeFilter === 'unassigned' ? !task.assigneeId : task.assigneeId === assigneeFilter))
    })
  }, [tasks, search, priorityFilter, assigneeFilter])

  const staffById = useMemo(() => Object.fromEntries(staff.map((member) => [member.id, member])), [staff])
  const doneCount = tasks.filter((task) => task.status === 'completed').length
  const inProgressCount = tasks.filter((task) => ACTIVE_STATUSES.includes(task.status)).length
  const dueSoonCount = tasks.filter((task) => {
    if (!task.dueDate || task.status === 'completed') return false
    const days = (new Date(`${task.dueDate}T23:59:59`) - new Date()) / 86400000
    return days >= 0 && days <= 3
  }).length

  const handleSaved = (task, close = true) => {
    setTasks((current) => {
      const exists = current.some((item) => item.id === task.id)
      return exists ? current.map((item) => item.id === task.id ? task : item) : [task, ...current]
    })
    if (close) setModalTask(undefined)
  }

  const changeStatus = async (task, status) => {
    if (task.status === status || !canEdit) return
    const oldStatus = task.status
    setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status } : item))
    try {
      const result = await updateTask(task.id, { status })
      setTasks((current) => current.map((item) => item.id === task.id ? result.task : item))
      setError('')
    } catch (err) {
      setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status: oldStatus } : item))
      setError(`Không thể chuyển trạng thái: ${err.message}`)
    }
  }

  return (
    <div className="tasks-page">
      <div className="tasks-page-header">
        <div>
          <span className="tasks-eyebrow">KHÔNG GIAN LÀM VIỆC</span>
          <h1>NHIỆM VỤ</h1>
          <p>Tổ chức, phân công và theo dõi tiến độ công việc của đội ngũ.</p>
        </div>
        {canEdit && (
          <button type="button" className="btn btn-primary task-create-button" onClick={() => setModalTask(null)}>
            <Plus size={17} /> Tạo nhiệm vụ
          </button>
        )}
      </div>

      <div className="tasks-summary-strip">
        <div><span className="tasks-summary-icon blue"><LayoutGrid size={17} /></span><div><strong>{tasks.length}</strong><small>Tổng nhiệm vụ</small></div></div>
        <div><span className="tasks-summary-icon amber"><Clock3 size={17} /></span><div><strong>{inProgressCount}</strong><small>Đang thực hiện</small></div></div>
        <div><span className="tasks-summary-icon green"><Check size={17} /></span><div><strong>{doneCount}</strong><small>Đã hoàn thành</small></div></div>
        <div><span className="tasks-summary-icon red"><AlertCircle size={17} /></span><div><strong>{dueSoonCount}</strong><small>Sắp đến hạn</small></div></div>
      </div>

      <div className="task-toolbar">
        <div className="task-search">
          <Search size={16} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo tên, nhãn hoặc mã nhiệm vụ..." />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Xóa tìm kiếm"><X size={14} /></button>}
        </div>
        <div className="task-filter-group">
          <label className="task-select-filter">
            <Filter size={15} />
            <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}>
              <option value="all">Mọi ưu tiên</option>
              {Object.entries(PRIORITIES).map(([value, item]) => <option value={value} key={value}>{item.label}</option>)}
            </select>
            <ChevronDown size={13} />
          </label>
          <label className="task-select-filter">
            <UserRound size={15} />
            <select value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)}>
              <option value="all">Mọi nhân sự</option>
              <option value="unassigned">Chưa phân công</option>
              {staff.map((member) => <option value={member.id} key={member.id}>{member.name}</option>)}
            </select>
            <ChevronDown size={13} />
          </label>
          <div className="task-view-switcher">
            <button type="button" className={view === 'board' ? 'active' : ''} onClick={() => setView('board')} aria-label="Xem dạng bảng"><LayoutGrid size={16} /></button>
            <button type="button" className={view === 'list' ? 'active' : ''} onClick={() => setView('list')} aria-label="Xem dạng danh sách"><List size={17} /></button>
          </div>
        </div>
      </div>

      {error && <div className="task-error" role="alert"><AlertCircle size={16} /> {error}</div>}
      {loading ? (
        <div className="task-loading">Đang tải nhiệm vụ...</div>
      ) : view === 'board' ? (
        <div className="task-board">
          {COLUMNS.map((column) => {
            const columnTasks = filteredTasks.filter((task) => task.status === column.id)
            return (
              <section
                className={`task-column ${dropColumn === column.id ? 'drop-active' : ''}`}
                key={column.id}
                onDragOver={(event) => {
                  if (canEdit && draggedId) {
                    event.preventDefault()
                    setDropColumn(column.id)
                  }
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setDropColumn(null)
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  const id = event.dataTransfer.getData('text/plain') || draggedId
                  const task = tasks.find((item) => item.id === id)
                  setDropColumn(null)
                  setDraggedId(null)
                  if (task) changeStatus(task, column.id)
                }}
              >
                <header className="task-column-header">
                  <div><span className="task-column-dot" style={{ background: column.color }} /><strong>{column.label}</strong><span className="task-count">{columnTasks.length}</span></div>
                  {canEdit && (
                    <button type="button" onClick={() => setModalTask({ ...EMPTY_FORM, status: column.id })} aria-label={`Thêm nhiệm vụ vào ${column.label}`}><Plus size={15} /></button>
                  )}
                </header>
                <div className="task-column-body">
                  {columnTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      member={staffById[task.assigneeId]}
                      onOpen={setModalTask}
                      canEdit={canEdit}
                      onDragStart={(event, draggedTask) => {
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData('text/plain', draggedTask.id)
                        setDraggedId(draggedTask.id)
                      }}
                      onDragEnd={() => {
                        setDraggedId(null)
                        setDropColumn(null)
                      }}
                    />
                  ))}
                  {columnTasks.length === 0 && <div className="task-empty-column">Thả nhiệm vụ vào đây</div>}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        <div className="task-list">
          <div className="task-list-head">
            <span>Nhiệm vụ</span><span>Trạng thái</span><span>Ưu tiên</span><span>Người phụ trách</span><span>Hạn hoàn thành</span><span />
          </div>
          {filteredTasks.map((task) => {
            const member = staffById[task.assigneeId]
            const column = COLUMNS.find((item) => item.id === task.status)
            return (
              <button type="button" className="task-list-row" key={task.id} onClick={() => setModalTask(task)}>
                <span><strong>{task.title}</strong><small>{task.id}</small></span>
                <span className="task-list-status"><i style={{ background: column?.color }} />{column?.label}</span>
                <span className={`task-priority ${PRIORITIES[task.priority]?.className}`}>{PRIORITIES[task.priority]?.label}</span>
                <span className="task-list-assignee">{member ? <><i>{initials(member.name)}</i>{member.name}</> : 'Chưa phân công'}</span>
                <span className={isOverdue(task) ? 'task-overdue-date' : ''}>{task.dueDate ? formatDate(task.dueDate) : '—'}</span>
                <Edit3 size={15} />
              </button>
            )
          })}
          {filteredTasks.length === 0 && <div className="task-list-empty">Không có nhiệm vụ phù hợp.</div>}
        </div>
      )}

      {modalTask !== undefined && (
        <TaskModal
          task={modalTask?.id ? modalTask : null}
          initialStatus={modalTask?.status}
          staff={staff}
          currentUser={currentUser}
          canEdit={canEdit}
          onClose={() => setModalTask(undefined)}
          onSaved={handleSaved}
          onDeleted={(id) => {
            setTasks((current) => current.filter((task) => task.id !== id))
            setModalTask(undefined)
          }}
        />
      )}
    </div>
  )
}
