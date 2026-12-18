import { useState } from 'react'
import { Bell } from 'lucide-react'

export default function NotificationBell({ notifications = {}, onClick }) {
  const [open, setOpen] = useState(false)

  const today = Number(notifications.today) || 0
  const tomorrow = Number(notifications.tomorrow) || 0
  const thisWeek = Number(notifications.thisWeek) || 0
  const thisMonth = Number(notifications.thisMonth) || 0
  const overdue = Number(notifications.overdue) || 0

  const total = today + tomorrow + thisWeek + overdue

  return (
    <div className="notification-bell-wrapper" onClick={(e) => e.stopPropagation()}>
      <div className="notification-bell-content">
        <button
          type="button"
          className="notification-bell"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={`Thông báo (${total})`}
        >
          <Bell size={20} />
          {total > 0 && <span className="notification-count">{total > 99 ? '99+' : total}</span>}
        </button>

        {open && (
          <div className="notification-dropdown" onClick={(e) => e.stopPropagation()}>
            <div className="notification-header">
              <h3>Thông báo lịch</h3>
              {total > 0 && (
                <button type="button" className="btn btn-text" onClick={onClick}>
                  Xem tất cả
                </button>
              )}
            </div>
            <div className="notification-list">
              <div className="notification-group">
                <div className="notification-group-title">Hôm nay ({today})</div>
              </div>
              <div className="notification-group">
                <div className="notification-group-title">Ngày mai ({tomorrow})</div>
              </div>
              <div className="notification-group">
                <div className="notification-group-title">Tuần này ({thisWeek})</div>
              </div>
              <div className="notification-group">
                <div className="notification-group-title">Tháng này ({thisMonth})</div>
              </div>
              {overdue > 0 && (
                <div className="notification-group overdue">
                  <div className="notification-group-title">Quá hạn ({overdue})</div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}