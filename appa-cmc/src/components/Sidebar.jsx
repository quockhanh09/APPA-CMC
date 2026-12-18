import logo from '../assets/Appacmc-logo.png'

const navItems = [
  { key: 'overview', label: 'Tổng quan', icon: 'dashboard' },
  { key: 'units', label: 'Đơn vị sử dụng', icon: 'building' },
  { key: 'performance', label: 'Tổ chức biểu diễn', icon: 'music' },
  { key: 'copy', label: 'Đăng ký sao chép', icon: 'copy' },
  { key: 'revenue', label: 'Doanh thu thu phí', icon: 'money' },
  { key: 'artists', label: 'Tra Cứu Nghệ Sĩ', icon: 'artist' },
  { key: 'tasks', label: 'Nhiệm vụ', icon: 'tasks' },
  { key: 'calendar', label: 'Lịch công việc & Hạn nộp', icon: 'calendar' },
  { key: 'work-schedule', label: 'Lịch làm việc', icon: 'calendar' },
  { key: 'requests', label: 'Duyệt yêu cầu', icon: 'requests' },
  { key: 'admin', label: 'Quản trị hệ thống', icon: 'settings' },
]

function DashboardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="8.2" r="1" fill="currentColor" />
      <path d="M12 11.5v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function BuildingIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <path d="M4 21V9l8-6 8 6v12" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 21v-7h6v7" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  )
}

function MoneyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 7v10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M8 10h8M8 14h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function ArtistIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4 21c0-4 4-6 8-6s8 2 8 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function MusicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <path d="M9 18V5l12-2v13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="6" cy="18" r="3" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="18" cy="16" r="3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <rect x="9" y="9" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.4" stroke="currentColor" strokeWidth="1.6" />
      <path d="M19.4 12a7.4 7.4 0 0 0-.1-1l2-1.5-2-3.5-2.4.9a7.4 7.4 0 0 0-1.7-1L12.6 2h-1.2l-.2 2.4a7.4 7.4 0 0 0-1.7 1l-2.4-.9-2 3.5 2 1.5a7.4 7.4 0 0 0 0 2l-2 1.5 2 3.5 2.4-.9a7.4 7.4 0 0 0 1.7 1l.2 2.4h1.2l.2-2.4a7.4 7.4 0 0 0 1.7-1l2.4.9 2-3.5-2-1.5a7.4 7.4 0 0 0 .1-1Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  )
}

function TasksIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" stroke="currentColor" strokeWidth="1.6" />
      <path d="m7.5 8.5 1.3 1.3L11 7.2M13.5 9H17M7.5 15l1.3 1.3 2.2-2.6M13.5 15.5H17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" stroke="currentColor" strokeWidth="1.6" />
      <line x1="16" y1="2" x2="16" y2="6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="8" y1="2" x2="8" y2="6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="3" y1="10" x2="21" y2="10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function RequestsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
      <path d="M6 3.5h9l3 3V20.5H6z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M14.5 3.5v4h4M9 11h6M9 15l1.5 1.5L14 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const ICON_MAP = {
  dashboard: DashboardIcon,
  building: BuildingIcon,
  music: MusicIcon,
  copy: CopyIcon,
  money: MoneyIcon,
  artist: ArtistIcon,
  settings: SettingsIcon,
  tasks: TasksIcon,
  calendar: CalendarIcon,
  requests: RequestsIcon,
}

import { useState } from 'react'

export default function Sidebar({ active, onNavigate, role }) {
  const items = navItems.filter((item) => item.key !== 'admin' || role === 'admin')
  const [hoveredKey, setHoveredKey] = useState(null)

  return (
    <aside className="sidebar collapsed">
      <div className="sidebar-logo">
        <img className="logo-mark" src={logo} alt="APPA CMC" />
      </div>
      <nav className="sidebar-nav">
        {items.map((item) => {
          const Icon = ICON_MAP[item.icon] ?? DashboardIcon
          return (
            <button
              key={item.key}
              type="button"
              className={`sidebar-nav-item${active === item.key ? ' active' : ''}${hoveredKey === item.key ? ' hovered' : ''}`}
              onClick={() => onNavigate?.(item.key)}
              onMouseEnter={() => setHoveredKey(item.key)}
              onMouseLeave={() => setHoveredKey(null)}
            >
              <Icon />
              <span className="nav-label">{item.label}</span>
              <span className="nav-flyout">
                <Icon />
                <span>{item.label}</span>
              </span>
            </button>
          )
        })}
      </nav>
    </aside>
  )
}
