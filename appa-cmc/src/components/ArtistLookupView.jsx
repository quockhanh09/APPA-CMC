import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { BarChart, Users, UserCheck, UserX, Loader2, RefreshCw } from 'lucide-react'
import { GOOGLE_SHEET_APIS, PROXY_BATCH_URL, PROXY_CONFIG } from '../data/googleSheetConfig'
import { fetchArtistNotes, createArtistNote, updateArtistNote, deleteArtistNote, fetchContactStaff } from '../api'
import * as XLSX from 'xlsx'

const AUTO_REFRESH_MS = 10 * 60 * 1000
const REFRESH_ON_FOCUS_MS = 5 * 60 * 1000

const normalizeHeader = (value) =>
  String(value ?? '').trim().toLowerCase().replace(/[\s()_-]/g, '')

const ARTIST_NAME_KEYS = ['artist name', 'tên nghệ sĩ', 'name', 'artistName', 'Artist Name']
const HEADER_ROW_NAME = 'tên nghệ sĩ'

function getCellValue(row, possibleKeys) {
  for (const key of possibleKeys) {
    const foundKey = Object.keys(row).find(
      (candidate) => normalizeHeader(candidate) === normalizeHeader(key)
    )
    if (foundKey && row[foundKey] !== undefined && row[foundKey] !== '') return row[foundKey]
  }
  return ''
}

function hasArtistColumn(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return false
  return Object.keys(rows[0]).some((key) =>
    ARTIST_NAME_KEYS.some((alias) => normalizeHeader(key) === normalizeHeader(alias))
  )
}

function buildArtist(row) {
  const getVal = (possibleKeys) => getCellValue(row, possibleKeys)

  let company = getVal(['entertainment', 'công ty', 'company', 'company name']) || 'Độc lập'
  let workPhone = getVal(['SĐT liên hệ công việc', 'sdt', 'phone', 'workPhone', 'điện thoại'])

  const phonePattern = /^[\d\s\+\-\(\)]{7,20}$/
  if (workPhone && !phonePattern.test(String(workPhone).trim()) && phonePattern.test(String(company).trim())) {
    const temp = company
    company = workPhone
    workPhone = temp
  }

  const rawName = String(
    getVal(['artist name', 'tên nghệ sĩ', 'name', 'artistName', 'Artist Name']) ?? ''
  ).trim()
  const rawEnglishName = String(
    getVal(['artist name (EN)', 'tên tiếng anh', 'englishName', 'artistNameEN', 'artist name(EN)']) ?? ''
  ).trim()

  return {
    cmsIndex: getVal(['CMS Index', 'cmsIndex', 'STT']),
    name: rawName || 'Chưa cập nhật',
    englishName: rawEnglishName || rawName,
    type: getVal(['type', 'loại', 'phân loại']),
    artistClass: getVal(['artist class', 'lớp nghệ sĩ']),
    country: getVal(['country', 'quốc gia']) || 'Việt Nam',
    company,
    workPhone,
    workEmail: getVal(['email liên hệ công việc', 'email', 'workEmail']),
    managerNote: getVal(['ghi chú về Công Ty Quản Lý', 'note', 'ghi chú']),
    debutYear: getVal(['debut year', 'năm ra mắt', 'debut']),
    birthday: getVal(['birthday', 'ngày tháng năm sinh', 'sinh nhật']),
    bio: getVal(['artist information', 'thông tin giới thiệu nghệ sĩ', 'bio', 'giới thiệu']) || 'Chưa có thông tin giới thiệu.',
    instagram: getVal(['instagram', 'ig']),
    facebook: getVal(['facebook', 'fb']),
    twitter: getVal(['twitter', 'x']),
    tiktok: getVal(['tiktok']),
    youtube: getVal(['youtube', 'yt']),
    threads: getVal(['threads']),
    avatar: getVal(['avatar', 'ảnh', 'image']) || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=500&q=80',
  }
}

function formatArtistRows(rawRows) {
  const seen = new Set()
  const artists = []

  for (const row of rawRows) {
    if (!row || typeof row !== 'object') continue
    if (Object.values(row).every((value) => value === '' || value === null || value === undefined)) continue

    const name = String(getCellValue(row, ARTIST_NAME_KEYS) ?? '').trim()
    if (!name || normalizeHeader(name) === normalizeHeader(HEADER_ROW_NAME)) continue

    const signature = JSON.stringify(
      Object.fromEntries(Object.keys(row).sort().map((key) => [key, row[key]]))
    )
    if (seen.has(signature)) continue
    seen.add(signature)

    artists.push({ ...buildArtist(row), _key: signature })
  }

  return artists
}

const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

function normalizePersonName(name) {
  if (!name || name === 'Chưa xác định') return 'Chưa xác định'
  let normalized = name.trim()
  normalized = normalized.replace(/^Định\s+/i, 'Đinh ')
  normalized = normalized.replace(/\sĐịnh\s+/i, ' Đinh ')
  return normalized
}

// ===== THỐNG KÊ NGHỆ SĨ - Constants =====
const TYPE_LABELS = {
  'MAN SOLO': 'Nam - Solo',
  'MAN GROUP': 'Nam - Group',
  'WOMAN SOLO': 'Nữ - Solo',
  'WOMAN GROUP': 'Nữ - Group',
  'MIXED GROUP': 'Group - Nam/Nữ',
  'ETC': 'Khác',
}

const TYPE_COLORS = {
  'MAN SOLO': 'var(--blue)',
  'MAN GROUP': 'var(--purple)',
  'WOMAN SOLO': 'var(--pink)',
  'WOMAN GROUP': 'var(--red)',
  'MIXED GROUP': 'var(--orange)',
  'ETC': 'var(--gray)',
}

const CONTACT_STATUS_COLORS = {
  contacting: 'var(--blue)',
  authorized: 'var(--green)',
  unauthorized: 'var(--orange)',
}

const CONTACT_STATUS_LABELS = {
  contacting: 'Đang liên hệ',
  authorized: 'Đã ủy quyền',
  unauthorized: 'Chưa ủy quyền',
}

const PERSON_CHART_PALETTE = [
  'var(--blue)',
  'var(--purple)',
  'var(--teal)',
  'var(--pink)',
  'var(--green)',
  'var(--orange)',
  'var(--red)',
]

// ===== Chart Components =====
function DonutChart({ data, total, size = 120, holeSize = 76 }) {
  if (total === 0) {
    return (
      <div className="donut-chart" style={{ width: size, height: size }}>
        <div className="donut-empty" style={{ width: size, height: size }}>
          <span className="donut-empty-text">Không có dữ liệu</span>
        </div>
      </div>
    )
  }

  let cursor = 0
  const stops = data
    .map((item) => {
      const start = (cursor / total) * 360
      cursor += item.value
      const end = (cursor / total) * 360
      return `${item.color} ${start}deg ${end}deg`
    })
    .join(', ')

  return (
    <div className="donut-chart" style={{ width: size, height: size }}>
      <div className="donut" style={{ background: `conic-gradient(${stops})`, width: size, height: size }}>
        <div className="donut-hole" style={{ width: holeSize, height: holeSize }}>
          <span className="donut-label">Tổng số</span>
          <span className="donut-value">{total}</span>
        </div>
      </div>
    </div>
  )
}

function Legend({ items, total, columns = 3 }) {
  return (
    <div className="chart-legend" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
      {items.map((item) => (
        <div key={item.key} className="legend-item">
          <span className="legend-color" style={{ background: item.color }} />
          <span className="legend-label">{item.label}</span>
          <span className="legend-value">
            {item.value} ({(total > 0 ? ((item.value / total) * 100).toFixed(1) : 0)}%)
          </span>
        </div>
      ))}
    </div>
  )
}

function DailyContactBarChart({
  data,
  maxValue,
  height = 360,
  color = '#2563eb',
  formatLabel,
  title,
  yAxisLabel = 'Số lượt liên hệ (Đơn)',
  xAxisLabel = 'Ngày'
}) {
  const [hoveredIndex, setHoveredIndex] = useState(-1)
  const [selectedIndex, setSelectedIndex] = useState(-1)

  // Reset lựa chọn cột khi dữ liệu biểu đồ thay đổi (vd: đổi khoảng ngày lọc)
  useEffect(() => {
    setSelectedIndex(-1)
  }, [data])

  if (!data.length || maxValue === 0) {
    return (
      <div
        className="bar-chart-empty"
        style={{
          height,
          background: '#ffffff',
          border: '1px solid #e5e7eb',
          borderRadius: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#6b7280'
        }}
      >
        <span>Không có dữ liệu liên hệ trong khoảng thời gian đã chọn</span>
      </div>
    )
  }

  const rawMax = Math.max(maxValue, 5)
  const ySteps = 5
  const stepSize = Math.max(1, Math.ceil(rawMax / ySteps))
  const yMax = stepSize * ySteps

  const formattedData = data.map((item) => ({
    ...item,
    formattedLabel: formatLabel ? formatLabel(item) : item.label,
    barHeight: yMax > 0 ? (item.value / yMax) * 100 : 0,
  }))

  const useCompactDateLabel = formattedData.length > 14

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #e5e7eb',
        borderRadius: 10,
        padding: '18px 20px 16px 20px',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        fontFamily: 'inherit',
        color: '#111827',
        boxSizing: 'border-box',
        overflow: 'visible'
      }}
    >
      {/* Header tiêu đề biểu đồ trên nền trắng */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap',
          marginBottom: '26px',
          paddingLeft: '4px'
        }}
      >
        {title && (
          <div
            style={{
              fontSize: '14px',
              fontWeight: 700,
              color: '#111827'
            }}
          >
            {title}
          </div>
        )}
        <span style={{ fontSize: '12px', color: '#4b5563' }}>
          Di chuột để xem nhanh, nhấn vào cột để xem chi tiết danh sách người liên hệ trong ngày
        </span>
      </div>

      {/* Thân biểu đồ chính */}
      <div style={{ height, display: 'flex', minHeight: 0, position: 'relative' }}>
        {/* Nhãn trục Y xoay dọc */}
        <div
          style={{
            width: '24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}
        >
          <span
            style={{
              transform: 'rotate(-90deg)',
              fontSize: '11px',
              color: '#4b5563',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              letterSpacing: '0.3px'
            }}
          >
            {yAxisLabel}
          </span>
        </div>

        {/* Cột mốc số trục Y (0 -> yMax) */}
        <div
          style={{
            width: '36px',
            position: 'relative',
            marginBottom: '52px',
            flexShrink: 0
          }}
        >
          {Array.from({ length: ySteps + 1 }, (_, i) => {
            const value = i * stepSize
            const bottomPercent = (i / ySteps) * 100
            return (
              <span
                key={i}
                style={{
                  position: 'absolute',
                  right: '8px',
                  bottom: `${bottomPercent}%`,
                  transform: 'translateY(50%)',
                  fontSize: '11px',
                  color: '#374151',
                  fontWeight: 500,
                  whiteSpace: 'nowrap'
                }}
              >
                {value}
              </span>
            )
          })}
        </div>

        {/* Vùng vẽ gridlines + cột + nhãn trục X */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            position: 'relative'
          }}
        >
          {/* Khung chứa gridlines & các cột mọc từ đáy lên */}
          <div
            style={{
              flex: 1,
              position: 'relative',
              borderLeft: '1px solid #d1d5db',
              borderBottom: '1px solid #9ca3af',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-around',
              padding: '0 8px',
              gap: formattedData.length > 20 ? '2px' : '6px'
            }}
          >
            {/* Đường kẻ ngang gridlines */}
            {Array.from({ length: ySteps }, (_, idx) => {
              const stepIdx = idx + 1
              const bottomPercent = (stepIdx / ySteps) * 100
              return (
                <div
                  key={stepIdx}
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: `${bottomPercent}%`,
                    borderTop: '1px dashed #e5e7eb',
                    pointerEvents: 'none',
                    zIndex: 1
                  }}
                />
              )
            })}

            {/* Các cột dữ liệu theo từng ngày */}
            {formattedData.map((item, index) => {
              const isHighlighted = hoveredIndex === index
              const isSelected = selectedIndex === index

              return (
                <div
                  key={item.key}
                  style={{
                    flex: 1,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    position: 'relative',
                    zIndex: isHighlighted ? 15 : 2,
                    minWidth: 0,
                    cursor: 'pointer'
                  }}
                  onMouseEnter={() => setHoveredIndex(index)}
                  onMouseLeave={() => setHoveredIndex(-1)}
                  onClick={() => setSelectedIndex((prev) => (prev === index ? -1 : index))}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  title={`Nhấn để xem chi tiết người liên hệ ngày ${item.formattedLabel}`}
                >
                  {/* Thanh cột mọc từ đáy lên */}
                  <div
                    style={{
                      width: '100%',
                      maxWidth: formattedData.length > 20 ? '22px' : '40px',
                      height: `${item.barHeight}%`,
                      minHeight: item.value > 0 ? '4px' : 0,
                      background: isSelected ? '#0f3fad' : (isHighlighted ? '#1d4ed8' : color),
                      borderRadius: '4px 4px 0 0',
                      position: 'relative',
                      boxShadow: isSelected ? '0 0 0 2px #93c5fd' : 'none',
                      transition: 'height 0.25s ease, background 0.15s ease'
                    }}
                  >
                    {/* Nhãn số lượng trên đỉnh cột */}
                    {(item.value > 0 || formattedData.length <= 14) && (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '100%',
                          left: '50%',
                          transform: 'translateX(-50%)',
                          marginBottom: '4px',
                          padding: '1px 5px',
                          background: '#f9fafb',
                          border: '1px solid #d1d5db',
                          borderRadius: '4px',
                          fontSize: '10px',
                          fontWeight: 700,
                          color: '#111827',
                          whiteSpace: 'nowrap',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                          zIndex: 10
                        }}
                      >
                        {item.value}
                      </div>
                    )}

                    {/* Tooltip chi tiết người liên hệ trong ngày khi hover */}
                    {hoveredIndex === index && (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: 'calc(100% + 28px)',
                          left: '50%',
                          transform: 'translateX(-50%)',
                          minWidth: '210px',
                          maxWidth: '280px',
                          padding: '8px 12px',
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '8px',
                          fontSize: '11px',
                          color: '#111827',
                          boxShadow: '0 8px 22px rgba(15, 23, 42, 0.16)',
                          zIndex: 40,
                          pointerEvents: 'none'
                        }}
                      >
                        <div style={{ color: '#4b5563', fontSize: '10px', fontWeight: 600, marginBottom: '2px' }}>
                          Ngày {item.formattedLabel}
                        </div>
                        <div style={{ fontWeight: 700, color: '#1d4ed8', marginBottom: '6px' }}>
                          {item.value} lượt liên hệ
                        </div>
                        {item.people && item.people.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', borderTop: '1px solid #f1f5f9', paddingTop: '5px' }}>
                            {item.people.map((p) => (
                              <div key={p.name} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', color: '#1f2937' }}>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  • {p.name}
                                </span>
                                <strong style={{ color: '#111827' }}>{p.count}</strong>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div style={{ color: '#6b7280', fontStyle: 'italic' }}>Không có người liên hệ</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Hàng nhãn từng ngày liên tục trên trục X */}
          <div
            style={{
              height: '52px',
              display: 'flex',
              justifyContent: 'space-around',
              alignItems: 'flex-start',
              padding: '8px 8px 0 8px',
              gap: formattedData.length > 20 ? '2px' : '6px'
            }}
          >
            {formattedData.map((item, index) => {
              const shortLabel = useCompactDateLabel
                ? item.formattedLabel.slice(0, 5)
                : item.formattedLabel
              const isHighlighted = hoveredIndex === index

              return (
                <div
                  key={`label-${item.key}`}
                  title={`${item.formattedLabel}: ${item.value} lượt liên hệ`}
                  style={{
                    flex: 1,
                    display: 'flex',
                    justifyContent: 'center',
                    minWidth: 0
                  }}
                >
                  <span
                    style={{
                      fontSize: formattedData.length > 22 ? '9px' : '10px',
                      color: isHighlighted ? '#1d4ed8' : '#374151',
                      fontWeight: isHighlighted ? 700 : 500,
                      whiteSpace: 'nowrap',
                      transform: 'rotate(-40deg)',
                      transformOrigin: 'top right',
                      display: 'inline-block',
                      marginTop: '2px'
                    }}
                  >
                    {shortLabel}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Bảng chi tiết người liên hệ trong ngày khi nhấn chọn 1 cột */}
      {selectedIndex !== -1 && formattedData[selectedIndex] && (
        <div
          style={{
            marginTop: '16px',
            paddingTop: '14px',
            borderTop: '1px solid #e5e7eb',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
              marginBottom: '10px',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#111827' }}>
              📅 Chi tiết ngày {formattedData[selectedIndex].formattedLabel}: {formattedData[selectedIndex].value} lượt liên hệ
              {formattedData[selectedIndex].people.length > 0
                ? ` bởi ${formattedData[selectedIndex].people.length} người liên hệ`
                : ''}
            </div>
            <button
              type="button"
              onClick={() => setSelectedIndex(-1)}
              style={{
                border: '1px solid #d1d5db',
                background: '#f9fafb',
                borderRadius: '6px',
                padding: '3px 10px',
                fontSize: '11px',
                fontWeight: 600,
                color: '#374151',
                cursor: 'pointer',
              }}
            >
              Đóng ✕
            </button>
          </div>

          {formattedData[selectedIndex].people.length === 0 ? (
            <div style={{ fontSize: '12px', color: '#6b7280', fontStyle: 'italic' }}>
              Không có người liên hệ trong ngày này.
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                gap: '10px',
              }}
            >
              {formattedData[selectedIndex].people.map((p) => (
                <div
                  key={p.name}
                  style={{
                    background: '#f9fafb',
                    border: '1px solid #e5e7eb',
                    borderRadius: '10px',
                    padding: '10px 12px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '12px',
                      fontWeight: 700,
                      color: '#111827',
                      marginBottom: '6px',
                    }}
                  >
                    <span>{p.name}</span>
                    <span style={{ color: '#1d4ed8' }}>{p.artists.length} nghệ sĩ ({p.count} lượt)</span>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '11px', color: '#374151', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    {p.artists.map((artistName) => (
                      <li key={artistName}>{artistName}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Nhãn trục X ở góc dưới phải */}
      <div
        style={{
          textAlign: 'right',
          fontSize: '11px',
          color: '#4b5563',
          fontWeight: 600,
          marginTop: '2px'
        }}
      >
        {xAxisLabel}
      </div>
    </div>
  )
}

function StatsCard({ icon: Icon, label, value, tone }) {
  return (
    <div className={`stat-card tone-${tone}`}>
      <div className="stat-card-icon">
        <Icon size={24} strokeWidth={2} />
      </div>
      <div className="stat-card-body">
        <span className="stat-card-label">{label}</span>
        <span className="stat-card-value">{value}</span>
      </div>
    </div>
  )
}

function toDateKey(dateObj) {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) return '';
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateKeyVN(dateKey) {
  if (!dateKey) return '';
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

function enumerateDateKeys(startKey, endKey) {
  if (!startKey) return [];
  const effectiveEnd = endKey && endKey >= startKey ? endKey : startKey;
  const startParts = startKey.split('-').map(Number);
  const endParts = effectiveEnd.split('-').map(Number);
  if (startParts.length !== 3 || endParts.length !== 3) return [startKey];

  const cursor = new Date(startParts[0], startParts[1] - 1, startParts[2]);
  const last = new Date(endParts[0], endParts[1] - 1, endParts[2]);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime())) return [startKey];

  const keys = [];
  let guard = 0;
  while (cursor <= last && guard < 366) {
    keys.push(toDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  return keys;
}

function parseNoteTimestamp(note) {
  if (note?.createdAt) {
    const raw = String(note.createdAt).trim();
    const direct = Date.parse(raw);
    if (!Number.isNaN(direct)) return direct;

    const match = raw.match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/
    );
    if (match) {
      const [, day, month, year, hour = '0', minute = '0', second = '0'] = match;
      const parsed = new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour),
        Number(minute),
        Number(second)
      ).getTime();
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return Number(note?.id) || 0;
}

function getNoteDateKey(note) {
  if (!note?.createdAt) return '';
  const raw = String(note.createdAt).trim();

  const vnMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (vnMatch) {
    const [, day, month, year] = vnMatch;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const direct = Date.parse(raw);
  if (!Number.isNaN(direct)) {
    return toDateKey(new Date(direct));
  }
  return '';
}

function formatNoteDateTime(value) {
  const raw = String(value || '').trim();
  if (!raw) return '—';

  let ms = Date.parse(raw);
  if (Number.isNaN(ms)) {
    const match = raw.match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/
    );
    if (match) {
      const [, day, month, year, hour = '0', minute = '0', second = '0'] = match;
      ms = new Date(
        Number(year),
        Number(month) - 1,
        Number(day),
        Number(hour),
        Number(minute),
        Number(second)
      ).getTime();
    }
  }
  if (Number.isNaN(ms)) return raw;

  const date = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isIndependentCompany(companyValue) {
  const normalized = String(companyValue || '').trim().toLowerCase();
  if (!normalized || normalized === '—' || normalized === '-') return true;
  return (
    normalized.includes('độc lập') ||
    normalized.includes('doc lap') ||
    normalized.includes('independent') ||
    normalized.includes('tự do') ||
    normalized.includes('tu do')
  );
}

// Generate calendar day cells for date picker
function generateCalendarCells(year, month, dailyDateRange, setDailyDateRange) {
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  
  const cells = []
  for (let i = 0; i < (firstDay === 0 ? 6 : firstDay - 1); i++) {
    cells.push(<div key={`empty-${i}`} />)
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const isStart = dailyDateRange.start === dateKey
    const isEnd = dailyDateRange.end === dateKey
    const isSelectedEdge = isStart || isEnd
    const isInRange = dailyDateRange.start && dailyDateRange.end && dateKey > dailyDateRange.start && dateKey < dailyDateRange.end
    const isToday = dateKey === todayKey

    cells.push(
      <button
        key={dateKey}
        type="button"
        onClick={() => {
          if (!dailyDateRange.start || (dailyDateRange.start && dailyDateRange.end)) {
            setDailyDateRange({ start: dateKey, end: '' })
          } else if (dateKey >= dailyDateRange.start) {
            setDailyDateRange(prev => ({ ...prev, end: dateKey }))
          } else {
            setDailyDateRange({ start: dateKey, end: '' })
          }
        }}
        style={{
          height: '34px',
          border: isToday && !isSelectedEdge ? '1px solid var(--purple)' : '1px solid transparent',
          borderRadius: isSelectedEdge ? '8px' : isInRange ? '4px' : '8px',
          background: isSelectedEdge
            ? 'var(--purple)'
            : isInRange
            ? 'var(--purple-bg)'
            : 'transparent',
          color: isSelectedEdge
            ? '#fff'
            : isInRange
            ? 'var(--purple)'
            : 'var(--text-h)',
          opacity: isSelectedEdge || isInRange ? 1 : 0.75,
          fontWeight: isSelectedEdge || isToday ? 700 : 500,
          fontSize: '12px',
          cursor: 'pointer'
        }}
      >
        {d}
      </button>
    )
  }
  return cells
}

// ===== HELPER TÍNH TOÁN DỮ LIỆU CHO BIỂU ĐỒ TRÒN =====
function computeContactChartStats({
  contactNotes,
  statusSelections,
  personSelections,
  personOptions,
}) {
  const selectedPersons = personOptions.filter((p) => personSelections[p] !== false)
  const hasStatusSelected =
    statusSelections.authorized !== false || statusSelections.unauthorized !== false

  // 1. Nếu bỏ hết chọn ở "Người liên hệ": chỉ hiện Đã ủy quyền và Chưa ủy quyền
  if (selectedPersons.length === 0) {
    let authorizedCount = 0
    let unauthorizedCount = 0

    contactNotes.forEach((note) => {
      if (note.isContacted) {
        if (hasStatusSelected && statusSelections.authorized === false) return
        authorizedCount += 1
      } else {
        if (hasStatusSelected && statusSelections.unauthorized === false) return
        unauthorizedCount += 1
      }
    })

    const items = []
    if (authorizedCount > 0) {
      items.push({
        key: 'status-authorized',
        label: CONTACT_STATUS_LABELS.authorized,
        value: authorizedCount,
        color: CONTACT_STATUS_COLORS.authorized,
      })
    }
    if (unauthorizedCount > 0) {
      items.push({
        key: 'status-unauthorized',
        label: CONTACT_STATUS_LABELS.unauthorized,
        value: unauthorizedCount,
        color: CONTACT_STATUS_COLORS.unauthorized,
      })
    }

    const total = items.reduce((sum, item) => sum + item.value, 0)
    return {
      mode: 'status',
      items: items.sort((a, b) => b.value - a.value),
      total,
      personBreakdown: [],
    }
  }

  // 2. Nếu bỏ hết chọn ở "Tình trạng": thống kê số liên hệ của những người liên hệ được chọn
  if (!hasStatusSelected) {
    const personCounts = {}
    selectedPersons.forEach((p) => {
      personCounts[p] = 0
    })

    const perPersonMap = {}
    selectedPersons.forEach((p) => {
      perPersonMap[p] = { person: p, totalContacted: 0, authorized: 0, unauthorized: 0 }
    })

    contactNotes.forEach((note) => {
      const person = normalizePersonName(note.contactPerson)
      if (personSelections[person] === false) return
      if (!Object.prototype.hasOwnProperty.call(personCounts, person)) return

      personCounts[person] += 1
      perPersonMap[person].totalContacted += 1
      if (note.isContacted) {
        perPersonMap[person].authorized += 1
      } else {
        perPersonMap[person].unauthorized += 1
      }
    })

    const items = selectedPersons
      .map((person, idx) => ({
        key: `person-${person}`,
        label: person,
        value: personCounts[person] || 0,
        color: PERSON_CHART_PALETTE[idx % PERSON_CHART_PALETTE.length],
      }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value)

    const total = items.reduce((sum, item) => sum + item.value, 0)
    const personBreakdown =
      selectedPersons.length >= 2
        ? selectedPersons
            .map((p) => perPersonMap[p])
            .sort((a, b) => b.totalContacted - a.totalContacted)
        : []

    return {
      mode: 'person',
      items,
      total,
      personBreakdown,
    }
  }

  // 3. Có chọn cả Tình trạng và Người liên hệ: thống kê theo Tình trạng liên hệ
  let authorizedCount = 0
  let unauthorizedCount = 0
  const perPersonMap = {}
  selectedPersons.forEach((p) => {
    perPersonMap[p] = { person: p, totalContacted: 0, authorized: 0, unauthorized: 0 }
  })

  contactNotes.forEach((note) => {
    const person = normalizePersonName(note.contactPerson)
    if (personSelections[person] === false) return

    if (perPersonMap[person]) {
      perPersonMap[person].totalContacted += 1
      if (note.isContacted) {
        perPersonMap[person].authorized += 1
      } else {
        perPersonMap[person].unauthorized += 1
      }
    }

    const statusKey = note.isContacted ? 'authorized' : 'unauthorized'
    if (statusSelections[statusKey] === false) return

    if (note.isContacted) {
      authorizedCount += 1
    } else {
      unauthorizedCount += 1
    }
  })

  const items = []
  if (statusSelections.authorized !== false && authorizedCount > 0) {
    items.push({
      key: 'status-authorized',
      label: CONTACT_STATUS_LABELS.authorized,
      value: authorizedCount,
      color: CONTACT_STATUS_COLORS.authorized,
    })
  }
  if (statusSelections.unauthorized !== false && unauthorizedCount > 0) {
    items.push({
      key: 'status-unauthorized',
      label: CONTACT_STATUS_LABELS.unauthorized,
      value: unauthorizedCount,
      color: CONTACT_STATUS_COLORS.unauthorized,
    })
  }

  const total = items.reduce((sum, item) => sum + item.value, 0)
  const personBreakdown =
    selectedPersons.length >= 2
      ? selectedPersons
          .map((p) => perPersonMap[p])
          .sort((a, b) => b.totalContacted - a.totalContacted)
      : []

  return {
    mode: 'status',
    items: items.sort((a, b) => b.value - a.value),
    total,
    personBreakdown,
  }
}

// ===== BẢNG BỘ LỌC 2 CỘT: TÌNH TRẠNG | NGƯỜI LIÊN HỆ =====
function ContactFilterTable({
  statusSelections,
  setStatusSelections,
  personSelections,
  setPersonSelections,
  personOptions,
  filteredTotal,
  rawTotal,
  mode,
}) {
  const toggleAllPersons = (checked) => {
    setPersonSelections(Object.fromEntries(personOptions.map((p) => [p, checked])))
  }

  const allPersonsChecked =
    personOptions.length > 0 && personOptions.every((p) => personSelections[p] !== false)

  const allStatusesChecked =
    statusSelections.authorized !== false && statusSelections.unauthorized !== false

  const toggleAllStatuses = (checked) => {
    setStatusSelections({
      authorized: checked,
      unauthorized: checked,
    })
  }

  return (
    <div style={{ flex: '1 1 520px', minWidth: '300px', maxWidth: '760px' }}>
      <div
        style={{
          border: '1px solid var(--border)',
          borderRadius: '10px',
          overflow: 'hidden',
          background: 'var(--bg)',
        }}
      >
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            tableLayout: 'fixed',
            fontSize: '12px',
          }}
        >
          <thead>
            <tr style={{ background: 'var(--panel)', borderBottom: '1px solid var(--border)' }}>
              <th
                style={{
                  width: '34%',
                  padding: '8px 10px',
                  textAlign: 'left',
                  fontWeight: 700,
                  color: 'var(--text-h)',
                  borderRight: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                  <span>Tình trạng</span>
                  <button
                    type="button"
                    onClick={() => toggleAllStatuses(!allStatusesChecked)}
                    style={{
                      border: '1px solid var(--border)',
                      background: 'var(--bg)',
                      color: 'var(--purple)',
                      borderRadius: '5px',
                      padding: '1px 6px',
                      fontSize: '10px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {allStatusesChecked ? 'Bỏ hết' : 'Tất cả'}
                  </button>
                </div>
              </th>
              <th
                style={{
                  width: '66%',
                  padding: '8px 10px',
                  textAlign: 'left',
                  fontWeight: 700,
                  color: 'var(--text-h)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                  <span>Người liên hệ</span>
                  {personOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => toggleAllPersons(!allPersonsChecked)}
                      style={{
                        border: '1px solid var(--border)',
                        background: 'var(--bg)',
                        color: 'var(--purple)',
                        borderRadius: '5px',
                        padding: '1px 6px',
                        fontSize: '10px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {allPersonsChecked ? 'Bỏ hết' : 'Tất cả'}
                    </button>
                  )}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td
                style={{
                  verticalAlign: 'top',
                  padding: '8px 10px',
                  borderRight: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      cursor: 'pointer',
                      color: 'var(--text-h)',
                      fontWeight: 500,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={statusSelections.authorized !== false}
                      onChange={(e) =>
                        setStatusSelections((prev) => ({ ...prev, authorized: e.target.checked }))
                      }
                      style={{ width: '14px', height: '14px', accentColor: 'var(--green)' }}
                    />
                    <span> {CONTACT_STATUS_LABELS.authorized}</span>
                  </label>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      cursor: 'pointer',
                      color: 'var(--text-h)',
                      fontWeight: 500,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={statusSelections.unauthorized !== false}
                      onChange={(e) =>
                        setStatusSelections((prev) => ({ ...prev, unauthorized: e.target.checked }))
                      }
                      style={{ width: '14px', height: '14px', accentColor: 'var(--orange)' }}
                    />
                    <span> {CONTACT_STATUS_LABELS.unauthorized}</span>
                  </label>
                </div>
              </td>

              <td
                style={{
                  verticalAlign: 'top',
                  padding: '8px 10px',
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                    gap: '5px 8px',
                    maxHeight: '115px',
                    overflowY: 'auto',
                  }}
                >
                  {personOptions.map((person) => (
                    <label
                      key={person}
                      title={person}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        cursor: 'pointer',
                        color: 'var(--text-h)',
                        overflow: 'hidden',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={personSelections[person] !== false}
                        onChange={(e) =>
                          setPersonSelections((prev) => ({ ...prev, [person]: e.target.checked }))
                        }
                        style={{ width: '14px', height: '14px', flexShrink: 0, accentColor: 'var(--blue)' }}
                      />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {person}
                      </span>
                    </label>
                  ))}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div
        style={{
          marginTop: '6px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          fontSize: '12px',
          color: 'var(--text)',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontStyle: 'italic' }}>
          {mode === 'person'
            ? '💡 Đã bỏ chọn Tình trạng → biểu đồ tròn đang thống kê số liên hệ theo Người liên hệ'
            : '💡 Biểu đồ tròn đang thống kê theo Tình trạng liên hệ (Đã ủy quyền / Chưa ủy quyền)'}
        </span>
        <span>
          📊 Hiển thị: <strong style={{ color: 'var(--text-h)' }}>{filteredTotal}</strong> / {rawTotal} liên hệ
        </span>
      </div>
    </div>
  )
}

// ===== BẢNG CHI TIẾT TỪNG NGƯỜI KHI CHỌN TỪ 2 NGƯỜI TRỞ LÊN =====
function PersonContactBreakdown({ personBreakdown }) {
  if (!personBreakdown || personBreakdown.length < 2) return null

  return (
    <div
      style={{
        marginTop: '14px',
        paddingTop: '12px',
        borderTop: '1px solid var(--border)',
      }}
    >
      <div
        style={{
          fontSize: '13px',
          fontWeight: 700,
          color: 'var(--text-h)',
          marginBottom: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <span>👥 Chi tiết theo từng người liên hệ ({personBreakdown.length} người):</span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
          gap: '10px',
        }}
      >
        {personBreakdown.map((item) => {
          const authRate =
            item.totalContacted > 0
              ? ((item.authorized / item.totalContacted) * 100).toFixed(1)
              : '0.0'
          return (
            <div
              key={item.person}
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '10px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div
                style={{
                  fontSize: '13px',
                  fontWeight: 700,
                  color: 'var(--text-h)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  👤 {item.person}
                </span>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    background: 'var(--blue-bg)',
                    color: 'var(--blue)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Đã liên hệ: {item.totalContacted}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '12px',
                  gap: '8px',
                }}
              >
                <span style={{ color: 'var(--green)', fontWeight: 600 }}>
                  ✅ Đã ủy quyền: <strong>{item.authorized}</strong> ({authRate}%)
                </span>
                <span style={{ color: 'var(--orange)', fontWeight: 500 }}>
                  ❌ Chưa: <strong>{item.unauthorized}</strong>
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ===== THỐNG KÊ NGHỆ SĨ COMPONENT =====
function ArtistStatsContent({ artists, contactNotes, staffList, _canEdit }) {
  // Filter state for chart 1
  const [typeFilters, setTypeFilters] = useState({
    male: true,
    female: true,
    solo: true,
    group: true,
    other: true,
  })

  // Filter state cho biểu đồ liên hệ (2 cột: Tình trạng | Người liên hệ)
  const [statusSelections, setStatusSelections] = useState({
    authorized: true,
    unauthorized: true,
  })
  const [personSelections, setPersonSelections] = useState({})

  const personOptions = useMemo(() => {
    const seen = new Set()
    return staffList
      .map((staff) => normalizePersonName(staff.name))
      .filter((name) => {
        if (seen.has(name)) return false
        seen.add(name)
        return true
      })
  }, [staffList])

  const validPersonNames = useMemo(() => new Set(personOptions), [personOptions])

  useEffect(() => {
    setPersonSelections((prev) => {
      const next = {}
      personOptions.forEach((p) => {
        next[p] = prev[p] !== undefined ? prev[p] : true
      })
      return next
    })
  }, [personOptions])

  const artistTypeStats = useMemo(() => {
    const counts = {}
    artists.forEach((artist) => {
      const rawType = (artist.type || 'ETC').toUpperCase().trim()
      const normalizedType = TYPE_LABELS[rawType] ? rawType : 'ETC'
      
      if (normalizedType === 'MAN SOLO' || normalizedType === 'MAN GROUP') {
        if (!typeFilters.male) return
      }
      if (normalizedType === 'WOMAN SOLO' || normalizedType === 'WOMAN GROUP') {
        if (!typeFilters.female) return
      }
      if (normalizedType === 'MAN SOLO' || normalizedType === 'WOMAN SOLO') {
        if (!typeFilters.solo) return
      }
      if (normalizedType === 'MAN GROUP' || normalizedType === 'WOMAN GROUP') {
        if (!typeFilters.group) return
      }
      if (normalizedType === 'MIXED GROUP' || normalizedType === 'ETC') {
        if (!typeFilters.other) return
      }
      
      counts[normalizedType] = (counts[normalizedType] || 0) + 1
    })

    return Object.entries(counts)
      .map(([key, value]) => ({
        key,
        label: TYPE_LABELS[key] || key,
        value,
        color: TYPE_COLORS[key] || TYPE_COLORS.ETC,
      }))
      .sort((a, b) => b.value - a.value)
  }, [artists, typeFilters])

  const artistTypeTotal = useMemo(() => artistTypeStats.reduce((sum, item) => sum + item.value, 0), [artistTypeStats])

  const rawContactStatusCounts = useMemo(() => {
    const counts = { authorized: 0, unauthorized: 0 }
    contactNotes.forEach((note) => {
      if (!validPersonNames.has(normalizePersonName(note.contactPerson))) return
      if (note.isContacted) {
        counts.authorized += 1
      } else {
        counts.unauthorized += 1
      }
    })
    return counts
  }, [contactNotes, validPersonNames])

  // Biểu đồ tròn
  const { mode: contactChartMode, items: mergedStats, total: mergedTotal, personBreakdown } = useMemo(
    () =>
      computeContactChartStats({
        contactNotes: contactNotes.filter((note) =>
          validPersonNames.has(normalizePersonName(note.contactPerson))
        ),
        statusSelections,
        personSelections,
        personOptions,
      }),
      [contactNotes, statusSelections, personSelections, personOptions, validPersonNames]
  )

  // Date range state cho biểu đồ cột theo ngày
  const [dailyDateRange, setDailyDateRange] = useState({ start: '', end: '' })
  const [showDailyDatePicker, setShowDailyDatePicker] = useState(false)
  const [dailyCalendarMonth, setDailyCalendarMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const dailyDatePickerRef = useRef(null)

  useEffect(() => {
    if (!showDailyDatePicker) return
    const handleClickOutside = (e) => {
      if (dailyDatePickerRef.current && !dailyDatePickerRef.current.contains(e.target)) {
        setShowDailyDatePicker(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showDailyDatePicker])

  // Lọc ghi chú theo Tình trạng ủy quyền + Người liên hệ cho biểu đồ cột theo ngày
  const filteredContactNotes = useMemo(() => {
    const hasStatusFilter =
      statusSelections.authorized !== false || statusSelections.unauthorized !== false

    return contactNotes.filter((note) => {
      const person = normalizePersonName(note.contactPerson)
      if (!validPersonNames.has(person)) return false

      if (hasStatusFilter) {
        if (note.isContacted && statusSelections.authorized === false) return false
        if (!note.isContacted && statusSelections.unauthorized === false) return false
      }

      if (personSelections[person] === false) return false

      return true
    })
  }, [contactNotes, statusSelections, personSelections, validPersonNames])

  // Dữ liệu biểu đồ cột theo từng ngày liên tục (kèm danh sách ai đã liên hệ trong ngày)
  const { dailyStats, dailyTotal, maxDailyValue } = useMemo(() => {
    const dayMap = {}
    let allNoteDateMin = ''
    let allNoteDateMax = ''

    contactNotes.forEach((n) => {
      const k = getNoteDateKey(n)
      if (!k) return
      if (!allNoteDateMin || k < allNoteDateMin) allNoteDateMin = k
      if (!allNoteDateMax || k > allNoteDateMax) allNoteDateMax = k
    })

    filteredContactNotes.forEach((note) => {
      const noteDate = getNoteDateKey(note)
      if (!noteDate) return

      const personName = normalizePersonName(note.contactPerson)
      const artistName = note.artistName || 'Chưa xác định'

      if (!dayMap[noteDate]) {
        dayMap[noteDate] = { count: 0, peopleMap: {} }
      }
      dayMap[noteDate].count += 1
      if (!dayMap[noteDate].peopleMap[personName]) {
        dayMap[noteDate].peopleMap[personName] = { count: 0, artistSet: new Set() }
      }
      dayMap[noteDate].peopleMap[personName].count += 1
      dayMap[noteDate].peopleMap[personName].artistSet.add(artistName)
    })

    let dateKeys = []
    if (dailyDateRange.start) {
      dateKeys = enumerateDateKeys(dailyDateRange.start, dailyDateRange.end || dailyDateRange.start)
    } else if (allNoteDateMin && allNoteDateMax) {
      const allKeys = enumerateDateKeys(allNoteDateMin, allNoteDateMax)
      dateKeys = allKeys.slice(-30)
    }

    const stats = dateKeys.map((dateKey) => {
      const entry = dayMap[dateKey] || { count: 0, peopleMap: {} }
      const people = Object.entries(entry.peopleMap)
        .map(([name, info]) => ({ name, count: info.count, artists: Array.from(info.artistSet).sort((a, b) => a.localeCompare(b, 'vi')) }))
        .sort((a, b) => b.count - a.count)

      return {
        key: dateKey,
        label: dateKey,
        value: entry.count,
        people,
      }
    })

    const total = stats.reduce((sum, item) => sum + item.value, 0)
    const maxVal = Math.max(...stats.map((s) => s.value), 1)

    return {
      dailyStats: stats,
      dailyTotal: total,
      maxDailyValue: maxVal,
    }
  }, [contactNotes, filteredContactNotes, dailyDateRange])

  if (artists.length === 0 && contactNotes.length === 0) {
    return (
      <div className="artist-stats-view">
        <div className="page-header" style={{ marginBottom: '24px' }}>
          <div>
            <h1>THỐNG KÊ NGHỆ SĨ</h1>
            <p>Biểu đồ thống kê thông tin nghệ sĩ và tình trạng liên hệ</p>
          </div>
        </div>
        <div className="stats-loading">
          <Loader2 className="spin" size={32} />
          <p>Đang tải dữ liệu...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="artist-stats-view">
      <div className="page-header" style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1>THỐNG KÊ NGHỆ SĨ</h1>
          <p>Biểu đồ thống kê thông tin nghệ sĩ và tình trạng liên hệ</p>
        </div>
        <button 
          type="button" 
          className="btn btn-outline" 
          onClick={() => window.location.reload()}
          style={{ height: 'fit-content', alignSelf: 'center' }}
        >
          <RefreshCw size={16} style={{ marginRight: '6px' }} />
          Làm mới dữ liệu
        </button>
      </div>

      <section className="stats-summary-cards">
        <StatsCard
          icon={Users}
          label="Tổng nghệ sĩ"
          value={artistTypeTotal}
          tone="purple"
        />
        <StatsCard
          icon={UserCheck}
          label="Đã ủy quyền"
          value={rawContactStatusCounts.authorized}
          tone="green"
        />
        <StatsCard
          icon={UserX}
          label="Chưa ủy quyền"
          value={rawContactStatusCounts.unauthorized}
          tone="orange"
        />
        <StatsCard
          icon={BarChart}
          label="Tổng ghi chú liên hệ"
          value={contactNotes.length}
          tone="blue"
        />
      </section>

      <section className="stats-chart-section">
        <div className="chart-card">
          <div className="chart-header">
            <h3>
              <Users size={20} style={{ marginRight: '8px', verticalAlign: 'middle' }} />
              1. Thống kê nghệ sĩ theo giới tính & loại hình
            </h3>
            <p className="chart-desc">
              Dữ liệu lấy từ trường "Loại" trong Chi Tiết Thông Tin Nghệ Sĩ
            </p>
            <div className="chart-filters" style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '8px', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px', color: 'var(--text-h)' }}>
                <input
                  type="checkbox"
                  checked={typeFilters.male}
                  onChange={(e) => setTypeFilters(prev => ({ ...prev, male: e.target.checked }))}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--blue)' }}
                />
                ♂ Nam
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px', color: 'var(--text-h)' }}>
                <input
                  type="checkbox"
                  checked={typeFilters.female}
                  onChange={(e) => setTypeFilters(prev => ({ ...prev, female: e.target.checked }))}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--pink)' }}
                />
                ♀ Nữ
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px', color: 'var(--text-h)' }}>
                <input
                  type="checkbox"
                  checked={typeFilters.solo}
                  onChange={(e) => setTypeFilters(prev => ({ ...prev, solo: e.target.checked }))}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--purple)' }}
                />
                🎤 Solo
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px', color: 'var(--text-h)' }}>
                <input
                  type="checkbox"
                  checked={typeFilters.group}
                  onChange={(e) => setTypeFilters(prev => ({ ...prev, group: e.target.checked }))}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--orange)' }}
                />
                👥 Group
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px', color: 'var(--text-h)' }}>
                <input
                  type="checkbox"
                  checked={typeFilters.other}
                  onChange={(e) => setTypeFilters(prev => ({ ...prev, other: e.target.checked }))}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--gray)' }}
                />
                Khác
              </label>
            </div>
          </div>
          <div className="chart-content">
            <div className="chart-visual">
              <DonutChart data={artistTypeStats} total={artistTypeTotal} size={200} holeSize={120} />
            </div>
            <Legend items={artistTypeStats} total={artistTypeTotal} columns={2} />
          </div>
        </div>

        {/* Khối 2: Biểu đồ tròn + Biểu đồ cột theo ngày */}
        {contactNotes.length > 0 && (
          <div className="chart-card">
            <div
              className="chart-header"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '16px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ flex: '0 1 320px', minWidth: '240px' }}>
                <h3>
                  <UserCheck size={20} style={{ marginRight: '8px', verticalAlign: 'middle', color: 'var(--blue)' }} />
                  2. Thống kê liên hệ (Ủy quyền &amp; Người liên hệ) &amp; theo Ngày
                </h3>
                <p className="chart-desc">
                  {contactChartMode === 'person' ? (
                    <>
                      Biểu đồ tròn thống kê số liên hệ theo <strong>Người liên hệ</strong>; biểu đồ cột bên dưới theo dõi lượt liên hệ và người liên hệ từng ngày.
                    </>
                  ) : (
                    <>
                      Biểu đồ tròn thống kê theo <strong>Tình trạng liên hệ</strong>; biểu đồ cột bên dưới theo dõi lượt liên hệ và người liên hệ từng ngày.
                    </>
                  )}
                </p>
              </div>

              <ContactFilterTable
                statusSelections={statusSelections}
                setStatusSelections={setStatusSelections}
                personSelections={personSelections}
                setPersonSelections={setPersonSelections}
                personOptions={personOptions}
                filteredTotal={mergedTotal}
                rawTotal={contactNotes.length}
                mode={contactChartMode}
              />
            </div>

            <div className="contact-charts-row">
              {/* Biểu đồ tròn */}
              <section className="contact-donut-panel">
                <h4 className="contact-chart-title">
                  Biểu đồ tròn thống kê theo {contactChartMode === 'person' ? 'Người liên hệ' : 'Tình trạng liên hệ'}
                </h4>
                <div className="chart-content contact-donut-content">
                  <div className="chart-visual">
                    <DonutChart data={mergedStats} total={mergedTotal} size={220} holeSize={140} />
                  </div>
                  <Legend items={mergedStats} total={mergedTotal} columns={1} />
                </div>
              </section>

              {/* Biểu đồ cột theo ngày trên nền trắng */}
              <section className="contact-daily-panel">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                    marginBottom: '12px',
                  }}
                >
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <div className="date-picker-wrapper" style={{ position: 'relative' }} ref={dailyDatePickerRef}>
                      <button
                        type="button"
                        onClick={() => setShowDailyDatePicker(!showDailyDatePicker)}
                        aria-expanded={showDailyDatePicker}
                        aria-haspopup="dialog"
                        style={{
                          minWidth: '230px',
                          height: '36px',
                          padding: '0 12px',
                          borderRadius: '8px',
                          border: dailyDateRange.start ? '1px solid #2563eb' : '1px solid #d1d5db',
                          background: dailyDateRange.start ? '#eff6ff' : '#ffffff',
                          color: '#111827',
                          fontSize: '12px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          cursor: 'pointer'
                        }}
                      >
                        <span>
                          {dailyDateRange.start
                            ? dailyDateRange.end
                              ? `${formatDateKeyVN(dailyDateRange.start)} → ${formatDateKeyVN(dailyDateRange.end)}`
                              : formatDateKeyVN(dailyDateRange.start)
                            : 'Chọn khoảng ngày...'}
                        </span>
                        <span style={{ fontSize: '13px' }}>📅</span>
                      </button>

                      {showDailyDatePicker && (
                        <div
                          className="date-picker-dropdown"
                          style={{
                            position: 'absolute',
                            top: 'calc(100% + 8px)',
                            left: 0,
                            width: '300px',
                            background: '#ffffff',
                            border: '1px solid #d1d5db',
                            borderRadius: '14px',
                            boxShadow: '0 10px 28px rgba(15, 23, 42, 0.16)',
                            padding: '14px',
                            zIndex: 60,
                            color: '#111827'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                            <button
                              type="button"
                              className="icon-btn table-icon-btn"
                              onClick={() => setDailyCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
                              title="Tháng trước"
                              style={{ color: '#111827', background: '#f9fafb' }}
                            >
                              ‹
                            </button>
                            <strong style={{ fontSize: '14px', color: '#111827' }}>
                              Tháng {dailyCalendarMonth.getMonth() + 1} / {dailyCalendarMonth.getFullYear()}
                            </strong>
                            <button
                              type="button"
                              className="icon-btn table-icon-btn"
                              onClick={() => setDailyCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
                              title="Tháng sau"
                              style={{ color: '#111827', background: '#f9fafb' }}
                            >
                              ›
                            </button>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', textAlign: 'center', marginBottom: '4px' }}>
                            {WEEKDAY_LABELS.map(dayLabel => (
                              <span key={dayLabel} style={{ fontSize: '11px', fontWeight: 700, color: '#4b5563', padding: '4px 0' }}>
                                {dayLabel}
                              </span>
                            ))}
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
                            {generateCalendarCells(
                              dailyCalendarMonth.getFullYear(),
                              dailyCalendarMonth.getMonth(),
                              dailyDateRange,
                              setDailyDateRange
                            )}
                          </div>

                          <div style={{
                            marginTop: '10px',
                            paddingTop: '10px',
                            borderTop: '1px solid #e5e7eb',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            fontSize: '11px',
                            color: '#374151'
                          }}>
                            <span>
                              {!dailyDateRange.start
                                ? 'Chọn ngày bắt đầu'
                                : !dailyDateRange.end
                                ? `Đang chọn: ${formatDateKeyVN(dailyDateRange.start)}`
                                : `${formatDateKeyVN(dailyDateRange.start)} - ${formatDateKeyVN(dailyDateRange.end)}`}
                            </span>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button type="button" className="btn btn-outline" onClick={() => setDailyDateRange({ start: '', end: '' })} style={{ padding: '4px 8px', fontSize: '11px', color: '#111827', background: '#ffffff' }}>Xóa</button>
                              <button type="button" className="btn btn-primary" onClick={() => setShowDailyDatePicker(false)} style={{ padding: '4px 10px', fontSize: '11px' }}>Xong</button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {dailyDateRange.start && (
                      <button
                        type="button"
                        onClick={() => setDailyDateRange({ start: '', end: '' })}
                        style={{
                          height: '36px',
                          padding: '0 10px',
                          borderRadius: '8px',
                          border: '1px solid #fecaca',
                          background: '#fef2f2',
                          color: '#dc2626',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        ✕ Xóa lọc ngày
                      </button>
                    )}
                  </div>

                  <span style={{ fontSize: '12px', color: 'var(--text)' }}>
                    Tổng lượt liên hệ theo ngày: <strong style={{ color: 'var(--text-h)' }}>{dailyTotal}</strong>
                  </span>
                </div>

                <DailyContactBarChart
                  data={dailyStats}
                  maxValue={maxDailyValue}
                  height={360}
                  formatLabel={(item) => formatDateKeyVN(item.key)}
                  title={`Số lượt liên hệ theo ngày${dailyDateRange.start ? ` (${formatDateKeyVN(dailyDateRange.start)}${dailyDateRange.end ? ` - ${formatDateKeyVN(dailyDateRange.end)}` : ''})` : ' (30 ngày gần nhất)'}`}
                  yAxisLabel="Số lượt liên hệ (Đơn)"
                  xAxisLabel="Ngày"
                  color="#2563eb"
                />
              </section>
            </div>

            <PersonContactBreakdown personBreakdown={personBreakdown} />
          </div>
        )}
      </section>
    </div>
  )
}

export default function ArtistLookupView({ canEdit = false, detailId = null, detailData = null }) {
  const [searchType, setSearchType] = useState('artist'); // 'artist' | 'company' | 'status' | 'stats'
  const [searchTerm, setSearchTerm] = useState('');
  const [statusTimeSort, setStatusTimeSort] = useState('newest'); // 'newest' | 'oldest'
  const [onlyIndependentArtists, setOnlyIndependentArtists] = useState(false);
  const [authStatusFilter, setAuthStatusFilter] = useState('all'); // 'all' | 'authorized' | 'unauthorized'
  const [staffFilter, setStaffFilter] = useState('all');
  const [difficultFilter, setDifficultFilter] = useState('all'); // 'all' | 'yes' | 'no'

  // State bộ lọc ngày tháng năm (chọn 1 ngày hoặc khoảng 2 ngày)
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const datePickerRef = useRef(null);

  const [selectedItem, setSelectedItem] = useState(null);
  const [artists, setArtists] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [failedSources, setFailedSources] = useState([]);
  const [skippedSources, setSkippedSources] = useState([]);
  const [lastUpdated, setLastUpdated] = useState(null);

  const sourceCacheRef = useRef(new Map());
  const inFlightRef = useRef(false);
  const lastFetchRef = useRef(0);

  // Auto-open detail view when detailId is provided
  useEffect(() => {
    if (detailId && artists.length > 0) {
      const artist = artists.find(a => a.id === detailId || a.cmsIndex === detailId)
      if (artist) {
        setSelectedItem(artist)
      }
    } else if (detailData) {
      setSelectedItem(detailData)
    }
  }, [detailId, detailData, artists.length])

  // State quản lý popup "Nhập ghi chú"
  const [showNotePopup, setShowNotePopup] = useState(false);
  const [noteContactPerson, setNoteContactPerson] = useState('');
  const [noteChannel, setNoteChannel] = useState('');
  const [noteChannelValue, setNoteChannelValue] = useState('');
  const [noteContent, setNoteContent] = useState('');

  // State lưu danh sách lịch sử ghi chú ("Tình trạng liên hệ") - từ backend
  const [contactNotes, setContactNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);

  // Danh sách nhân viên hệ thống được đồng bộ từ Quản trị hệ thống
  const [staffList, setStaffList] = useState([]);
  const [staffError, setStaffError] = useState('');
  const [staffLoading, setStaffLoading] = useState(true);

  // State modal Sửa ghi chú trong tab Tình trạng liên hệ
  const [editingNote, setEditingNote] = useState(null);

  // Đóng dropdown lịch khi click ra ngoài
  useEffect(() => {
    if (!showDatePicker) return;
    const handleClickOutside = (e) => {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target)) {
        setShowDatePicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showDatePicker]);

  // Load danh sách ghi chú từ backend khi component mount
  useEffect(() => {
    loadNotes();
    loadStaff();
  }, []);

  const loadNotes = async () => {
    setNotesLoading(true);
    try {
      const data = await fetchArtistNotes();
      setContactNotes(data.notes || []);
    } catch (err) {
      console.error('Lỗi khi tải ghi chú:', err);
      setContactNotes([]);
    } finally {
      setNotesLoading(false);
    }
  };

  const loadStaff = async () => {
    setStaffLoading(true);
    try {
      const data = await fetchContactStaff();
      setStaffList((data.staff || []).map(s => ({
        id: s.id,
        name: String(s.name || '').trim(),
        status: s.status,
      })));
      setStaffError('');
    } catch (err) {
      console.error('Lỗi khi tải danh sách nhân viên:', err);
      setStaffList([]);
      setStaffError('Không thể tải danh sách nhân sự từ Quản trị hệ thống.');
    } finally {
      setStaffLoading(false);
    }
  };

  const handleSelectCalendarDay = (dayKey) => {
    setDateRange(prev => {
      if (!prev.start || (prev.start && prev.end)) {
        return { start: dayKey, end: '' };
      }
      if (dayKey === prev.start) {
        return { start: dayKey, end: '' };
      }
      if (dayKey < prev.start) {
        return { start: dayKey, end: prev.start };
      }
      return { start: prev.start, end: dayKey };
    });
  };

  const todayKey = toDateKey(new Date()); 
  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const cells = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthDays - i);
      cells.push({ date: d, key: toDateKey(d), inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ date: d, key: toDateKey(d), inMonth: true });
    }
    const remaining = 42 - cells.length;
    for (let day = 1; day <= remaining; day++) {
      const d = new Date(year, month + 1, day);
      cells.push({ date: d, key: toDateKey(d), inMonth: false });
    }
    return cells;
  }, [calendarMonth]);

  const fetchArtistsData = useCallback(async () => {
    if (inFlightRef.current) return
    inFlightRef.current = true;
    setIsLoading(true);
    setFetchError(false);
    setFailedSources([]);
    lastFetchRef.current = Date.now();

    try {
      const res = await fetch(PROXY_BATCH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urls: GOOGLE_SHEET_APIS,
          concurrency: PROXY_CONFIG.concurrency,
          timeoutMs: PROXY_CONFIG.timeoutMs,
          maxRetries: PROXY_CONFIG.maxRetries,
        }),
      });

      if (!res.ok) throw new Error(`Proxy batch HTTP error! status: ${res.status}`);
      const resultMap = await res.json();

      const merged = [];
      const seenKeys = new Set();
      const failed = [];
      const skipped = [];

      const addRows = (rows) => {
        for (const artist of rows) {
          if (seenKeys.has(artist._key)) continue;
          seenKeys.add(artist._key);
          merged.push(artist);
        }
      };

      for (const [url, result] of Object.entries(resultMap)) {
        const cachedRows = sourceCacheRef.current.get(url);

        if (!result.ok || !result.body) {
          failed.push({ url, error: result.error || 'Không có phản hồi' });
          if (cachedRows) addRows(cachedRows);
          continue;
        }

        let parsed;
        try {
          parsed = JSON.parse(result.body);
        } catch {
          failed.push({ url, error: 'Phản hồi không phải JSON' });
          if (cachedRows) addRows(cachedRows);
          continue;
        }

        let rawRows = null;
        if (Array.isArray(parsed)) rawRows = parsed;
        else if (parsed && Array.isArray(parsed.data)) rawRows = parsed.data;
        else if (parsed && Array.isArray(parsed.rows)) rawRows = parsed.rows;

        if (!rawRows || rawRows.length === 0) continue;

        if (!hasArtistColumn(rawRows)) {
          skipped.push({ url, reason: 'Không phải danh sách nghệ sĩ' });
          console.info(`ℹ️ Bỏ qua nguồn không phải danh sách nghệ sĩ: ${url.slice(-12)}`);
          continue;
        }

        const rows = formatArtistRows(rawRows);
        if (rows.length === 0) {
          failed.push({ url, error: 'Không có nghệ sĩ hợp lệ' });
          if (cachedRows) addRows(cachedRows);
          continue;
        }

        sourceCacheRef.current.set(url, rows);
        addRows(rows);
      }

      if (merged.length === 0) {
        setFetchError(true);
        console.error('❌ Không có dữ liệu nghệ sĩ nào từ các nguồn');
      } else {
        const finalized = merged.map((artist, index) => ({ ...artist, id: index + 1 }));
        setArtists(finalized);
        setLastUpdated(new Date());
        setSelectedItem((prev) => {
          if (!prev?._key) return prev;
          return finalized.find((artist) => artist._key === prev._key) ?? prev;
        });
        if (failed.length > 0) {
          console.warn(`❌ ${failed.length}/${GOOGLE_SHEET_APIS.length} nguồn fail:`, failed);
        }
      }

      setFailedSources(failed);
      setSkippedSources(skipped);
    } catch (err) {
      console.error('Lỗi khi tải dữ liệu:', err);
      setFetchError(true);
    } finally {
      setIsLoading(false);
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    fetchArtistsData();
  }, [fetchArtistsData]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible' && !inFlightRef.current) {
        fetchArtistsData();
      }
    }, AUTO_REFRESH_MS);
    return () => clearInterval(interval);
  }, [fetchArtistsData]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (inFlightRef.current) return;
      if (Date.now() - lastFetchRef.current < REFRESH_ON_FOCUS_MS) return;
      fetchArtistsData();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [fetchArtistsData]);

  const searchResults = useMemo(() => {
    if (!searchTerm.trim() || searchType === 'status') return [];
    const keyword = searchTerm.toLowerCase().trim();

    if (searchType === 'artist') {
      return artists.filter(item => {
        const name = typeof item.name === 'string' ? item.name.toLowerCase() : '';
        const englishName = typeof item.englishName === 'string' ? item.englishName.toLowerCase() : '';
        return name.includes(keyword) || englishName.includes(keyword);
      });
    } else {
      return artists.filter(item => {
        const company = typeof item.company === 'string' ? item.company.toLowerCase() : '';
        return company.includes(keyword);
      });
    }
  }, [searchTerm, searchType, artists]);

  const groupedByCompany = useMemo(() => {
    if (searchType !== 'company' || !searchTerm.trim()) return {};
    const result = {};
    searchResults.forEach(art => {
      const compKey = art.company || 'Khác';
      if (!result[compKey]) {
        result[compKey] = [];
      }
      result[compKey].push(art);
    });
    return result;
  }, [searchType, searchResults, searchTerm]);

  const artistCompanyMap = useMemo(() => {
    const map = {};
    artists.forEach(a => {
      if (a?.name) map[a.name] = a.company || 'Độc lập';
    });
    return map;
  }, [artists]);

  const filteredNotes = useMemo(() => {
    const kw = searchTerm.toLowerCase().trim();

    const filtered = contactNotes.filter(note => {
      if (onlyIndependentArtists) {
        const companyName = artistCompanyMap[note.artistName] ?? note.company ?? 'Độc lập';
        if (!isIndependentCompany(companyName)) return false;
      }

      if (authStatusFilter === 'authorized' && !note.isContacted) return false;
      if (authStatusFilter === 'unauthorized' && note.isContacted) return false;

      if (
        staffFilter !== 'all' &&
        normalizePersonName(note.contactPerson) !== normalizePersonName(staffFilter)
      ) return false;
      if (difficultFilter === 'yes' && !note.isDifficult) return false;
      if (difficultFilter === 'no' && note.isDifficult) return false;

      if (dateRange.start) {
        const noteDay = getNoteDateKey(note);
        if (!noteDay) return false;
        if (dateRange.end) {
          if (noteDay < dateRange.start || noteDay > dateRange.end) return false;
        } else {
          if (noteDay !== dateRange.start) return false;
        }
      }

      if (kw) {
        const matchArtist = (note.artistName || '').toLowerCase().includes(kw);
        const matchPerson = (note.contactPerson || '').toLowerCase().includes(kw);
        const matchContent = (note.noteContent || '').toLowerCase().includes(kw);
        const matchChannel = (note.channelValue || '').toLowerCase().includes(kw);
        if (!matchArtist && !matchPerson && !matchContent && !matchChannel) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const timeA = parseNoteTimestamp(a);
      const timeB = parseNoteTimestamp(b);
      if (timeA !== timeB) {
        return statusTimeSort === 'newest' ? timeB - timeA : timeA - timeB;
      }
      const idA = Number(a?.id) || 0;
      const idB = Number(b?.id) || 0;
      return statusTimeSort === 'newest' ? idB - idA : idA - idB;
    });
  }, [contactNotes, searchTerm, onlyIndependentArtists, authStatusFilter, artistCompanyMap, statusTimeSort, dateRange, staffFilter, difficultFilter]);

  const selectedArtistNotes = useMemo(() => {
    if (!selectedItem) return [];
    return contactNotes.filter(n => n.artistName === selectedItem.name);
  }, [contactNotes, selectedItem]);

  const artistsWithNotes = useMemo(() => {
    const map = {};
    contactNotes.forEach(note => {
      if (!note.artistName) return;
      if (!map[note.artistName]) {
        map[note.artistName] = { hasAny: false, hasAuthorized: false };
      }
      map[note.artistName].hasAny = true;
      if (note.isContacted) map[note.artistName].hasAuthorized = true;
    });
    return map;
  }, [contactNotes]);

  const handleSaveNote = async (e) => {
    e.preventDefault();
    setStaffError('');
    const activeContactNames = new Set(
      staffList
        .filter((staff) => staff.status === 'active')
        .map((staff) => staff.name),
    );
    try {
      const newNote = {
        artistName: selectedItem?.name || 'Chưa xác định',
        contactPerson: noteContactPerson,
        channel: noteChannel,
        channelValue: noteChannelValue,
        noteContent: noteContent,
        isContacted: false,
        isDifficult: false,
      };

      const created = await createArtistNote(newNote);
      setContactNotes(prev => [created.note, ...prev]);
      setShowNotePopup(false);
      setStaffError('');
      setNoteContactPerson('');
      setNoteChannel('');
      setNoteChannelValue('');
      setNoteContent('');
    } catch (err) {
      alert('Lỗi khi lưu ghi chú: ' + err.message);
    }
  };

  const toggleNoteContactStatus = async (id) => {
    const note = contactNotes.find(n => n.id === id);
    if (!note) return;
    try {
      const updated = await updateArtistNote(id, { isContacted: !note.isContacted });
      setContactNotes(prev =>
        prev.map(n => (n.id === id ? updated.note : n))
      );
    } catch (err) {
      alert('Lỗi khi cập nhật trạng thái: ' + err.message);
    }
  };

  const toggleNoteDifficult = async (id) => {
    const note = contactNotes.find(n => n.id === id);
    if (!note) return;
    try {
      const updated = await updateArtistNote(id, { isDifficult: !note.isDifficult });
      setContactNotes(prev =>
        prev.map(n => (n.id === id ? updated.note : n))
      );
    } catch (err) {
      alert('Lỗi khi cập nhật trạng thái khó: ' + err.message);
    }
  };

  const handleDeleteNote = async (id) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa ghi chú liên hệ này không?')) {
      try {
        await deleteArtistNote(id);
        setContactNotes(prev => prev.filter(note => note.id !== id));
      } catch (err) {
        alert('Lỗi khi xóa ghi chú: ' + err.message);
      }
    }
  };

  const handleUpdateNote = async (e) => {
    e.preventDefault();
    if (!editingNote) return;
    try {
      const updated = await updateArtistNote(editingNote.id, {
        contactPerson: editingNote.contactPerson,
        channel: editingNote.channel,
        channelValue: editingNote.channelValue,
        noteContent: editingNote.noteContent,
        isContacted: editingNote.isContacted,
        isDifficult: editingNote.isDifficult,
      });
      setContactNotes(prev =>
        prev.map(note => (note.id === editingNote.id ? updated.note : note))
      );
      setEditingNote(null);
    } catch (err) {
      alert('Lỗi khi cập nhật ghi chú: ' + err.message);
    }
  };

  const exportNotesCSV = () => {
    const rows = filteredNotes.map((n, i) => [
      i + 1,
      n.artistName,
      artistCompanyMap[n.artistName] || '',
      n.contactPerson,
      formatNoteDateTime(n.createdAt) + (n.updatedAt && n.updatedAt !== n.createdAt ? ` (Cập nhật: ${formatNoteDateTime(n.updatedAt)})` : ''),
      n.channel ? `${n.channel}: ${n.channelValue}` : '',
      n.noteContent || '',
      n.isContacted ? 'Đã ủy quyền' : 'Chưa ủy quyền',
      n.isDifficult ? 'Có' : 'Không',
    ]);
    const header = ['STT','Nghệ sĩ','Công ty quản lý','Người liên hệ','Ngày giờ ghi chú','Kênh','Nội dung','Trạng thái ủy quyền','Khó'];
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Tinh trang lien he');
    XLSX.writeFile(wb, 'tinh_trang_lien_he.xlsx');
  };

  const dateFilterLabel = !dateRange.start
    ? 'Ngày tháng năm'
    : dateRange.end
    ? `${formatDateKeyVN(dateRange.start)} → ${formatDateKeyVN(dateRange.end)}`
    : formatDateKeyVN(dateRange.start);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>TRA CỨU THÔNG TIN NGHỆ SĨ</h1>
          <p>Tìm kiếm và tra cứu thông tin các nghệ sĩ từ hệ thống Google Sheets</p>
          <p style={{ fontSize: 12, color: 'var(--text)', marginTop: 4 }}>
            {lastUpdated ? `Đã cập nhật ${formatNoteDateTime(lastUpdated)} • ${artists.length} nghệ sĩ` : 'Đang tải dữ liệu...'}
            {failedSources.length > 0 && ` • ⚠️ ${failedSources.length}/${GOOGLE_SHEET_APIS.length} nguồn không tải được`}
            {skippedSources.length > 0 && ` • ℹ️ ${skippedSources.length} nguồn không phải danh sách nghệ sĩ`}
          </p>
        </div>
        <button 
          type="button" 
          className="btn btn-outline" 
          onClick={fetchArtistsData}
          disabled={isLoading}
          style={{ whiteSpace: 'nowrap', height: 'fit-content', alignSelf: 'center' }}
        >
          {isLoading ? '⏳ Đang tải...' : failedSources.length > 0 ? `🔄 Tải lại (${failedSources.length} lỗi)` : '🔄 Tải lại dữ liệu'}
        </button>
      </div>

      {fetchError && (
        <p className="login-error" style={{ marginBottom: '16px' }}>
          ⚠️ Không tải được dữ liệu mới. {artists.length > 0 ? 'Đang giữ dữ liệu từ lần tải trước;' : ''} dữ liệu có thể không mới nhất.
        </p>
      )}

      {failedSources.length > 0 && (
        <div
          style={{
            marginBottom: '16px',
            padding: '12px 14px',
            borderRadius: 10,
            background: 'var(--yellow-bg, #fffbeb)',
            border: '1px solid #f59e0b',
            color: '#92400e',
            fontSize: 13,
          }}
        >
          <strong>⚠️ {failedSources.length}/{GOOGLE_SHEET_APIS.length} nguồn Google Sheets không truy cập được.</strong>{' '}
          {artists.length > 0
            ? 'Đang giữ dữ liệu mới nhất từ các nguồn thành công và cache các nguồn lỗi. Nghệ sĩ mới ở những nguồn lỗi có thể chưa xuất hiện.'
            : 'Chưa có dữ liệu nghệ sĩ để hiển thị.'}
          <button
            type="button"
            className="btn btn-outline"
            style={{ marginLeft: 8, padding: '2px 8px', fontSize: 11 }}
            onClick={fetchArtistsData}
            disabled={isLoading}
          >
            {isLoading ? 'Đang tải...' : 'Thử lại'}
          </button>
        </div>
      )}

      <div className="filters-bar artist-filters" style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <button 
          type="button"
          className={`btn ${searchType === 'artist' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => { setSearchType('artist'); setSearchTerm(''); }}
        >
          👤 Tìm theo Tên nghệ sĩ
        </button>
        <button 
          type="button"
          className={`btn ${searchType === 'company' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => { setSearchType('company'); setSearchTerm(''); }}
        >
          🏢 Tìm theo Công ty quản lý
        </button>
        <button 
          type="button"
          className={`btn ${searchType === 'status' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => { setSearchType('status'); setSearchTerm(''); }}
        >
          📋 Tình trạng liên hệ
          {contactNotes.length > 0 && (
            <span style={{
              background: searchType === 'status' ? 'rgba(255,255,255,0.25)' : 'var(--purple-bg)',
              color: searchType === 'status' ? '#fff' : 'var(--purple)',
              padding: '2px 8px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: 700
            }}>
              {contactNotes.length}
            </span>
          )}
        </button>
        <button 
          type="button"
          className={`btn ${searchType === 'stats' ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => { setSearchType('stats'); setSearchTerm(''); }}
        >
          📊 Thống kê
        </button>
      </div>

      {searchType !== 'stats' && (
        <div
          className="filters-bar artist-filters"
          style={{
            position: 'relative',
            display: 'flex',
            gap: '12px',
            alignItems: 'center',
            flexWrap: 'wrap'
          }}
        >
          <label
            className="filter-search"
            style={
              searchType === 'status'
                ? { flex: '1 1 280px', maxWidth: '42%', minWidth: '220px' }
                : { width: '100%' }
            }
          >
            <span className="filter-search-inner">
              <span style={{ fontSize: '16px' }}>🔍</span>
              <input
                type="text"
                placeholder={
                  searchType === 'artist'
                    ? "Nhập tên nghệ sĩ cần tìm..."
                    : searchType === 'company'
                    ? "Nhập tên công ty quản lý..."
                    : "Lọc nhanh theo nghệ sĩ, người liên hệ, nội dung..."
                }
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button 
                  type="button" 
                  onClick={() => setSearchTerm('')} 
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text)', fontSize: '14px' }}
                >
                  ✕
                </button>
              )}
            </span>
          </label>

          {searchType === 'status' && (
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', flex: '1 1 auto' }}>
              <label className="filter-select" style={{ margin: 0 }}>
                <span>🕒 Thời gian:</span>
                <select
                  value={statusTimeSort}
                  onChange={(e) => setStatusTimeSort(e.target.value)}
                  aria-label="Sắp xếp theo thời gian"
                >
                  <option value="newest">Mới nhất -&gt; Cũ nhất</option>
                  <option value="oldest">Cũ nhất -&gt; Mới nhất</option>
                </select>
              </label>

              <button
                type="button"
                className={`btn ${onlyIndependentArtists ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setOnlyIndependentArtists(prev => !prev)}
                aria-pressed={onlyIndependentArtists}
              >
                🎤 Ca sĩ độc lập
              </button>

              <div ref={datePickerRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                <button
                  type="button"
                  className={`btn ${dateRange.start ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => setShowDatePicker(prev => !prev)}
                  aria-expanded={showDatePicker}
                  title="Chọn 1 ngày hoặc 2 ngày để lọc theo khoảng thời gian"
                >
                  <span>📅 {dateFilterLabel}</span>
                  {dateRange.start && (
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDateRange({ start: '', end: '' });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.stopPropagation();
                          setDateRange({ start: '', end: '' });
                        }
                      }}
                      title="Xóa lọc ngày"
                      style={{
                        marginLeft: '4px',
                        padding: '0 4px',
                        borderRadius: '4px',
                        fontSize: '12px',
                        opacity: 0.9
                      }}
                    >
                      ✕
                    </span>
                  )}
                </button>

                {showDatePicker && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 8px)',
                      right: 0,
                      width: '300px',
                      background: 'var(--panel)',
                      border: '1px solid var(--border)',
                      borderRadius: '14px',
                      boxShadow: '0 10px 28px rgba(0, 0, 0, 0.15)',
                      padding: '14px',
                      zIndex: 60
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                      <button
                        type="button"
                        className="icon-btn table-icon-btn"
                        onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
                        title="Tháng trước"
                      >
                        ‹
                      </button>
                      <strong style={{ fontSize: '14px', color: 'var(--text-h)' }}>
                        Tháng {calendarMonth.getMonth() + 1} / {calendarMonth.getFullYear()}
                      </strong>
                      <button
                        type="button"
                        className="icon-btn table-icon-btn"
                        onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
                        title="Tháng sau"
                      >
                        ›
                      </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', textAlign: 'center', marginBottom: '4px' }}>
                      {WEEKDAY_LABELS.map(dayLabel => (
                        <span key={dayLabel} style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text)', padding: '4px 0' }}>
                          {dayLabel}
                        </span>
                      ))}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
                      {calendarDays.map(cell => {
                        const isStart = dateRange.start === cell.key;
                        const isEnd = dateRange.end === cell.key;
                        const isSelectedEdge = isStart || isEnd;
                        const isInRange = Boolean(
                          dateRange.start &&
                          dateRange.end &&
                          cell.key > dateRange.start &&
                          cell.key < dateRange.end
                        );
                        const isToday = cell.key === todayKey;

                        return (
                          <button
                            key={cell.key}
                            type="button"
                            onClick={() => handleSelectCalendarDay(cell.key)}
                            style={{
                              height: '34px',
                              border: isToday && !isSelectedEdge ? '1px solid var(--purple)' : '1px solid transparent',
                              borderRadius: isSelectedEdge ? '8px' : isInRange ? '4px' : '8px',
                              background: isSelectedEdge
                                ? 'var(--purple)'
                                : isInRange
                                ? 'var(--purple-bg)'
                                : 'transparent',
                              color: isSelectedEdge
                                ? '#fff'
                                : isInRange
                                ? 'var(--purple)'
                                : cell.inMonth
                                ? 'var(--text-h)'
                                : 'var(--text)',
                              opacity: cell.inMonth || isSelectedEdge || isInRange ? 1 : 0.45,
                              fontWeight: isSelectedEdge || isToday ? 700 : 500,
                              fontSize: '12px',
                              cursor: 'pointer'
                            }}
                          >
                            {cell.date.getDate()}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{
                      marginTop: '10px',
                      paddingTop: '10px',
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      fontSize: '11px',
                      color: 'var(--text)'
                    }}>
                      <span>
                        {!dateRange.start
                          ? 'Chọn 1 ngày hoặc 2 ngày'
                          : !dateRange.end
                          ? `Đang lọc: ${formatDateKeyVN(dateRange.start)}`
                          : `${formatDateKeyVN(dateRange.start)} - ${formatDateKeyVN(dateRange.end)}`}
                      </span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => {
                            const now = new Date();
                            const key = toDateKey(now);
                            setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                            setDateRange({ start: key, end: '' });
                          }}
                          style={{
                            border: '1px solid var(--border)',
                            background: 'var(--bg)',
                            color: 'var(--text-h)',
                            borderRadius: '6px',
                            padding: '4px 8px',
                            fontSize: '11px',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          Hôm nay
                        </button>
                        {dateRange.start && (
                          <button
                            type="button"
                            onClick={() => setDateRange({ start: '', end: '' })}
                            style={{
                              border: '1px solid var(--border)',
                              background: 'var(--bg)',
                              color: 'var(--red)',
                              borderRadius: '6px',
                              padding: '4px 8px',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <label className="filter-select" style={{ margin: 0 }}>
                <span>✅ Trạng thái:</span>
                <select
                  value={authStatusFilter}
                  onChange={(e) => setAuthStatusFilter(e.target.value)}
                  aria-label="Lọc theo trạng thái ủy quyền"
                  style={{ minWidth: '125px' }}
                >
                  <option value="all">Tất cả</option>
                  <option value="authorized">Đã ủy quyền</option>
                  <option value="unauthorized">Chưa ủy quyền</option>
                </select>
              </label>

              <label className="filter-select" style={{ margin: 0 }}>
                <span>👤 :</span>
                <select
                  value={staffFilter}
                  onChange={(e) => setStaffFilter(e.target.value)}
                  aria-label="Lọc theo người liên hệ"
                  disabled={staffLoading || staffList.length === 0}
                  style={{ minWidth: '140px' }}
                >
                  <option value="all">
                    {staffLoading ? 'Đang tải...' : staffList.length === 0 ? 'Chưa có dữ liệu' : 'Tất cả'}
                  </option>
                  {staffList.map(s => (
                    <option key={s.id} value={s.name}>{s.name}</option>
                  ))}
                </select>
                {staffError && <span style={{ color: 'var(--red)' }}>{staffError}</span>}
              </label>

              <label className="filter-select" style={{ margin: 0 }}>
                <span>⚠️ Khó:</span>
                <select
                  value={difficultFilter}
                  onChange={(e) => setDifficultFilter(e.target.value)}
                  aria-label="Lọc theo trạng thái khó"
                  style={{ minWidth: '100px' }}
                >
                  <option value="all">Tất cả</option>
                  <option value="yes">Có</option>
                  <option value="no">Không</option>
                </select>
              </label>

              <button type="button" className="btn btn-outline" onClick={exportNotesCSV}>
                ⬇️ Tải Excel
              </button>
            </div>
          )}
        </div>
      )}

      {(searchType === 'status' || searchType === 'stats' || searchTerm.trim()) && (
        <div style={{ marginTop: '12px', fontSize: '13px', color: 'var(--text)' }}>
          {searchType === 'status' ? (
            <>
              📊 Hiển thị <strong style={{ color: 'var(--text-h)' }}>{filteredNotes.length}</strong> / {contactNotes.length} ghi chú liên hệ
              {dateRange.start ? ' • Đang lọc theo ngày' : ''}
              {onlyIndependentArtists ? ' • Ca sĩ độc lập' : ''}
              {authStatusFilter === 'authorized'
                ? ' • Đã ủy quyền'
                : authStatusFilter === 'unauthorized'
                ? ' • Chưa ủy quyền'
                : ''}
              {searchTerm.trim() ? ` • Từ khóa "${searchTerm.trim()}"` : ''}
            </>
          ) : searchType === 'stats' ? (
            <>
              📊 Thống kê: <strong style={{ color: 'var(--text-h)' }}>{artists.length}</strong> nghệ sĩ, <strong style={{ color: 'var(--text-h)' }}>{contactNotes.length}</strong> ghi chú liên hệ
            </>
          ) : (
            <>
              🔎 Tìm thấy <strong style={{ color: 'var(--text-h)' }}>{searchResults.length}</strong> nghệ sĩ
              {searchType === 'company' && searchResults.length > 0
                ? ` tại ${Object.keys(groupedByCompany).length} công ty`
                : ''}{' '}
              khớp với từ khóa "{searchTerm.trim()}"
            </>
          )}
        </div>
      )}

      <div style={{ marginTop: '20px' }}>
        {searchType === 'stats' ? (
          <>
            {staffError && <p className="login-error" role="alert">{staffError}</p>}
            <ArtistStatsContent 
              artists={artists} 
              contactNotes={contactNotes} 
              staffList={staffList}
              canEdit={canEdit} 
            />
          </>
        ) : searchType === 'status' ? (
          <div className="table-wrapper">
            {notesLoading ? (
              <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text)' }}>
                ⏳ Đang tải ghi chú...
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: '60px', textAlign: 'center' }}>STT</th>
                    <th>NGHỆ SĨ</th>
                    <th style={{ width: '220px', maxWidth: '220px' }}>CÔNG TY QUẢN LÝ</th>
                    <th>NGƯỜI LIÊN HỆ</th>
                    <th style={{ minWidth: '180px' }}>NGÀY GIỜ GHI CHÚ</th>
                    <th style={{ textAlign: 'center', width: '180px' }}>TRẠNG THÁI ỦY QUYỀN</th>
                    <th style={{ textAlign: 'center', width: '80px' }}>Khó</th>
                    <th style={{ textAlign: 'center', width: '140px' }}>HÀNH ĐỘNG</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredNotes.length === 0 ? (
                    <tr>
                      <td colSpan="8" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text)' }}>
                        {contactNotes.length === 0
                          ? 'Chưa có lịch sử ghi chú liên hệ nào. Hãy mở chi tiết nghệ sĩ và nhấn "Nhập ghi chú" để thêm mới.'
                          : authStatusFilter !== 'all'
                          ? `Không có ghi chú liên hệ nào ở trạng thái "${authStatusFilter === 'authorized' ? 'Đã ủy quyền' : 'Chưa ủy quyền'}" phù hợp với bộ lọc hiện tại.`
                          : dateRange.start
                          ? `Không có ghi chú liên hệ nào trong ${dateRange.end ? `khoảng từ ${formatDateKeyVN(dateRange.start)} đến ${formatDateKeyVN(dateRange.end)}` : `ngày ${formatDateKeyVN(dateRange.start)}`}.`
                          : onlyIndependentArtists && searchTerm.trim()
                          ? `Không tìm thấy ca sĩ độc lập nào khớp với từ khóa "${searchTerm}".`
                          : onlyIndependentArtists
                          ? 'Không có ghi chú liên hệ nào thuộc ca sĩ độc lập.'
                          : `Không tìm thấy ghi chú nào khớp với từ khóa "${searchTerm}".`}
                      </td>
                    </tr>
                  ) : (
                    filteredNotes.map((note, idx) => (
                      <tr key={note.id}>
                        <td style={{ textAlign: 'center', fontWeight: 600 }}>{idx + 1}</td>
                        <td className="cell-strong">{note.artistName}</td>
                        <td style={{ maxWidth: '220px', whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere', lineHeight: 1.4 }}>{artistCompanyMap[note.artistName] || '—'}</td>
                        <td>{note.contactPerson}</td>
                        <td style={{ whiteSpace: 'normal', lineHeight: 1.5 }}>
                          <div style={{ fontWeight: 600, marginBottom: '4px' }}>
                            {formatNoteDateTime(note.createdAt)}
                            {note.updatedAt && note.updatedAt !== note.createdAt && (
                              <span style={{ marginLeft: '8px', fontWeight: 400, fontSize: '12px', color: 'var(--text)' }}>
                                (Cập nhật: {formatNoteDateTime(note.updatedAt)})
                              </span>
                            )}
                          </div>
                          {note.channel && (
                            <div style={{ marginBottom: '4px' }}>
                              <span className="type-badge" style={{ '--type-bg': 'var(--purple-bg)', '--type-border': 'var(--purple)', fontSize: '11px', padding: '2px 8px' }}>
                                {note.channel}: {note.channelValue}
                              </span>
                            </div>
                          )}
                          {note.noteContent && <div style={{ fontSize: '13px', color: 'var(--text-h)' }}>{note.noteContent}</div>}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <label style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            cursor: canEdit ? 'pointer' : 'default',
                            padding: '6px 12px',
                            borderRadius: '999px',
                            background: note.isContacted ? 'var(--green-bg)' : 'var(--bg)',
                            border: `1px solid ${note.isContacted ? 'var(--green)' : 'var(--border)'}`,
                            color: note.isContacted ? 'var(--green)' : 'var(--text)',
                            fontWeight: 600,
                            fontSize: '12px',
                            userSelect: 'none'
                          }}>
                            <input
                              type="checkbox"
                              checked={note.isContacted}
                              disabled={!canEdit}
                              onChange={() => toggleNoteContactStatus(note.id)}
                              style={{ width: '16px', height: '16px', cursor: canEdit ? 'pointer' : 'default', accentColor: 'var(--green)' }}
                            />
                            {note.isContacted ? 'Đã ủy quyền' : 'Chưa ủy quyền'}
                          </label>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(note.isDifficult)}
                            disabled={!canEdit}
                            onChange={() => toggleNoteDifficult(note.id)}
                            style={{ width: '16px', height: '16px', cursor: canEdit ? 'pointer' : 'default', accentColor: 'var(--red)' }}
                          />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {canEdit && (
                            <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center' }}>
                              <button
                                type="button"
                                className="icon-btn table-icon-btn"
                                title="Sửa ghi chú"
                                onClick={() => {
                                  const activeStaff = staffList.find(staff =>
                                    staff.status === 'active' &&
                                    normalizePersonName(staff.name) === normalizePersonName(note.contactPerson)
                                  )
                                  setEditingNote({
                                    ...note,
                                    contactPerson: activeStaff?.name || note.contactPerson,
                                  })
                                }}
                                style={{ color: 'var(--blue)' }}
                              >
                                ✏️
                              </button>
                              <button
                                type="button"
                                className="icon-btn table-icon-btn unit-delete-btn"
                                title="Xóa ghi chú"
                                onClick={() => handleDeleteNote(note.id)}
                              >
                                🗑️
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        ) : isLoading ? (
          <div className="table-wrapper" style={{ padding: '40px', textAlign: 'center', color: 'var(--text)' }}>
            Đang đồng bộ dữ liệu từ Google Sheets...
          </div>
        ) : artists.length === 0 ? (
          <div className="table-wrapper" style={{ padding: '60px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '32px', marginBottom: '10px' }}>🎤</div>
            <h3 style={{ fontSize: '16px', color: 'var(--text-h)', marginBottom: '6px' }}>Chưa có dữ liệu nghệ sĩ</h3>
            <p style={{ fontSize: '13px', color: 'var(--text)' }}>
              Không tải được dữ liệu từ Google Sheets. Kiểm tra kết nối rồi thử tải lại.
            </p>
            <button type="button" className="btn btn-outline" style={{ marginTop: 12 }} onClick={fetchArtistsData} disabled={isLoading}>
              {isLoading ? '⏳ Đang tải...' : '🔄 Tải lại dữ liệu'}
            </button>
          </div>
        ) : !searchTerm.trim() ? (
          <div className="table-wrapper" style={{ padding: '60px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '32px', marginBottom: '10px' }}>✨</div>
            <h3 style={{ fontSize: '16px', color: 'var(--text-h)', marginBottom: '6px' }}>Hệ thống sẵn sàng tra cứu</h3>
            <p style={{ fontSize: '13px', color: 'var(--text)' }}>Chọn phương thức tìm kiếm phía trên và nhập từ khóa để xem thông tin chi tiết các cột dữ liệu nghệ sĩ.</p>
          </div>
        ) : searchResults.length === 0 ? (
          <div className="table-wrapper" style={{ padding: '40px', textAlign: 'center', color: 'var(--text)' }}>
            Không tìm thấy dữ liệu phù hợp với từ khóa <strong>"{searchTerm}"</strong>.
          </div>
        ) : searchType === 'artist' ? (
          <div className="artists-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
            {searchResults.map(artist => (
              <div 
                className="stat-card" 
                key={artist._key || artist.id} 
                onClick={() => setSelectedItem(artist)}
                style={{ background: artistsWithNotes[artist.name]?.hasAuthorized ? 'var(--green-bg)' : artistsWithNotes[artist.name]?.hasAny ? 'var(--yellow-bg)' : 'var(--panel)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px', cursor: 'pointer', boxShadow: 'var(--shadow)', display: 'flex', flexDirection: 'column', gap: '10px' }}
              >
                <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                  <img src={artist.avatar} alt={artist.name} style={{ width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover' }} />
                  <div>
                    <h4 style={{ fontSize: '15px', color: 'var(--text-h)', margin: 0 }}>{artist.name}</h4>
                    <span style={{ fontSize: '12px', color: 'var(--text)' }}>🏢 {artist.company}</span>
                  </div>
                </div>
                <p style={{ fontSize: '13px', color: 'var(--text)', margin: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {artist.bio}
                </p>
                <span style={{ fontSize: '12px', color: 'var(--purple)', fontWeight: 600, marginTop: 'auto' }}>Xem chi tiết các cột thông tin →</span>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {Object.keys(groupedByCompany).map(compName => (
              <div key={compName} style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: '14px', padding: '20px', boxShadow: 'var(--shadow)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid var(--border)', paddingBottom: '10px' }}>
                  <h3 style={{ fontSize: '16px', color: 'var(--text-h)', margin: 0 }}>🏢 {compName}</h3>
                  <span className="type-badge" style={{ '--type-bg': 'var(--purple-bg)', '--type-border': 'var(--purple)' }}>
                    {groupedByCompany[compName].length} Nghệ sĩ trực thuộc
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '12px' }}>
                  {groupedByCompany[compName].map(artist => (
                    <div 
                      key={artist._key || artist.id} 
                      onClick={() => setSelectedItem(artist)}
                      style={{ background: artistsWithNotes[artist.name]?.hasAuthorized ? 'var(--green-bg)' : artistsWithNotes[artist.name]?.hasAny ? 'var(--yellow-bg)' : 'var(--bg)', border: '1px solid var(--border)', borderRadius: '10px', padding: '12px', cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'center' }}
                    >
                      <img src={artist.avatar} alt={artist.name} style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover' }} />
                      <div style={{ overflow: 'hidden' }}>
                        <h4 style={{ fontSize: '14px', color: 'var(--text-h)', margin: '0 0 2px 0', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{artist.name}</h4>
                        <span style={{ fontSize: '11px', color: 'var(--text)' }}>🇻🇳 {artist.country} {artist.debutYear ? `• ${artist.debutYear}` : ''}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedItem && (
        <div className="modal-overlay" onClick={() => { setSelectedItem(null); setShowNotePopup(false); }}>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start', maxWidth: showNotePopup ? '1080px' : '600px', width: '100%', transition: 'max-width 0.3s ease' }} onClick={e => e.stopPropagation()}>
            <div className="modal-card" style={{ flex: '1', maxWidth: '600px', margin: 0 }}>
              <div className="modal-header">
                <h2>Chi Tiết Thông Tin Nghệ Sĩ</h2>
                <button type="button" className="icon-btn table-icon-btn" onClick={() => { setSelectedItem(null); setShowNotePopup(false); }}>✕</button>
              </div>

              <div style={{ display: 'flex', gap: '16px', alignItems: 'center', marginTop: '10px' }}>
                <img src={selectedItem.avatar} alt={selectedItem.name} style={{ width: '70px', height: '70px', borderRadius: '50%', objectFit: 'cover' }} />
                <div>
                  <h3 style={{ fontSize: '18px', color: 'var(--text-h)', margin: '0 0 4px 0' }}>
                    {selectedItem.name} <span style={{ fontSize: '14px', color: 'var(--text)', fontWeight: 'normal' }}>({selectedItem.englishName})</span>
                  </h3>
                  <p style={{ fontSize: '13px', color: 'var(--text)', margin: '0 0 4px 0' }}>🏢 Công ty: <strong>{selectedItem.company}</strong></p>
                  <p style={{ fontSize: '12px', color: 'var(--text)', margin: 0 }}>
                    🏷️ Loại: {selectedItem.type} • 🌍 Quốc gia: {selectedItem.country}
                    {selectedItem.debutYear ? ` • 📅 Debut: ${selectedItem.debutYear}` : ''}
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '16px', maxHeight: '50vh', overflowY: 'auto', paddingRight: '4px' }}>
                <div style={{ background: 'var(--bg)', padding: '12px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <strong style={{ fontSize: '13px', color: 'var(--text-h)', display: 'block', marginBottom: '4px' }}>📄 Thông tin giới thiệu (Bio):</strong>
                  <p style={{ fontSize: '13px', color: 'var(--text)', margin: 0, lineHeight: 1.5 }}>{selectedItem.bio}</p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div style={{ background: 'var(--bg)', padding: '12px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                    <strong style={{ fontSize: '12px', color: 'var(--text-h)', display: 'block', marginBottom: '2px' }}>📞 SĐT liên hệ công việc:</strong>
                    <p style={{ fontSize: '13px', color: 'var(--text)', margin: 0 }}>{selectedItem.workPhone || 'Chưa cập nhật'}</p>
                  </div>
                  <div style={{ background: 'var(--bg)', padding: '12px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                    <strong style={{ fontSize: '12px', color: 'var(--text-h)', display: 'block', marginBottom: '2px' }}>✉️ Email công việc:</strong>
                    <p style={{ fontSize: '13px', color: 'var(--text)', margin: 0, wordBreak: 'break-all' }}>{selectedItem.workEmail || selectedItem.managerNote || 'Chưa cập nhật'}</p>
                  </div>
                </div>

                <div style={{ background: 'var(--bg)', padding: '12px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <strong style={{ fontSize: '13px', color: 'var(--text-h)', display: 'block', marginBottom: '8px' }}>🌐 Mạng xã hội & Kênh truyền thông:</strong>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {selectedItem.facebook && <a href={selectedItem.facebook} target="_blank" rel="noreferrer" className="type-badge" style={{ textDecoration: 'none' }}>📘 Facebook</a>}
                    {selectedItem.instagram && <a href={selectedItem.instagram} target="_blank" rel="noreferrer" className="type-badge" style={{ textDecoration: 'none' }}>📷 Instagram</a>}
                    {selectedItem.twitter && <a href={selectedItem.twitter} target="_blank" rel="noreferrer" className="type-badge" style={{ textDecoration: 'none' }}>🐦 Twitter / X</a>}
                    {selectedItem.tiktok && <a href={selectedItem.tiktok} target="_blank" rel="noreferrer" className="type-badge" style={{ textDecoration: 'none' }}>🎵 TikTok</a>}
                    {selectedItem.youtube && <a href={selectedItem.youtube} target="_blank" rel="noreferrer" className="type-badge" style={{ textDecoration: 'none' }}>▶️ YouTube</a>}
                    {selectedItem.threads && <a href={selectedItem.threads} target="_blank" rel="noreferrer" className="type-badge" style={{ textDecoration: 'none' }}>🧵 Threads</a>}
                    {!selectedItem.facebook && !selectedItem.instagram && !selectedItem.twitter && !selectedItem.tiktok && !selectedItem.youtube && !selectedItem.threads && (
                      <span style={{ fontSize: '13px', color: 'var(--text)' }}>Chưa cập nhật liên kết mạng xã hội.</span>
                    )}
                  </div>
                </div>

                <div style={{ background: 'var(--bg)', padding: '12px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <strong style={{ fontSize: '13px', color: 'var(--text-h)', display: 'block', marginBottom: '8px' }}>📝 Ghi chú đã lưu ({selectedArtistNotes.length}):</strong>
                  {selectedArtistNotes.length === 0 ? (
                    <p style={{ fontSize: '13px', color: 'var(--text)', margin: 0 }}>Chưa có ghi chú cho nghệ sĩ này.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '220px', overflowY: 'auto', paddingRight: '4px' }}>
                      {selectedArtistNotes.map(note => (
                        <div key={note.id} style={{ background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: '8px', padding: '10px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap' }}>
                            <span className="type-badge" style={{ '--type-bg': 'var(--purple-bg)', '--type-border': 'var(--purple)', fontSize: '11px', padding: '2px 8px' }}>
                              {note.channel}: {note.channelValue}
                            </span>
                            <span style={{ fontSize: '11px', color: note.isContacted ? 'var(--green)' : 'var(--text)', fontWeight: 600 }}>
                              {note.isContacted ? 'Đã ủy quyền' : 'Chưa ủy quyền'}{note.createdAt ? ` • ${formatNoteDateTime(note.createdAt)}` : ''}
                            </span>
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-h)', marginBottom: '4px' }}><strong>Người liên hệ:</strong> {note.contactPerson}</div>
                          <div style={{ fontSize: '13px', color: 'var(--text)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{note.noteContent}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="modal-actions" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                {canEdit ? (
                  <button 
                    type="button" 
                    className={`btn ${showNotePopup ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setShowNotePopup(!showNotePopup)}
                  >
                    📝 {showNotePopup ? 'Đang mở Nhập ghi chú' : 'Nhập ghi chú'}
                  </button>
                ) : (
                  <span />
                )}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn-outline" onClick={() => { setSelectedItem(null); setShowNotePopup(false); }}>Đóng</button>
                </div>
              </div>
            </div>

            {showNotePopup && (
              <div className="modal-card" style={{ flex: '1', maxWidth: '460px', margin: 0, animation: 'fadeIn 0.2s ease' }}>
                <div className="modal-header">
                  <h2>Nhập Ghi Chú</h2>
                  <button type="button" className="icon-btn table-icon-btn" onClick={() => setShowNotePopup(false)}>✕</button>
                </div>

                <form onSubmit={handleSaveNote} style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '4px' }}>
                  <div className="login-field">
                    <label>1. Người liên hệ:</label>
                    <select 
                      value={noteContactPerson} 
                      onChange={(e) => {
                        setNoteContactPerson(e.target.value);
                        setStaffError('');
                      }}
                      disabled={staffLoading || staffList.every(staff => staff.status !== 'active')}
                    >
                      <option value="">
                        {staffLoading ? '-- Đang tải nhân sự --' : '-- Chọn nhân viên hệ thống --'}
                      </option>
                      {staffList.filter(staff => staff.status === 'active').map(staff => (
                        <option key={staff.id} value={staff.name}>{staff.name}</option>
                      ))}
                    </select>
                    {staffError && <span className="login-error" role="alert">{staffError}</span>}
                  </div>

                  <div className="login-field">
                    <label>2. Kênh liên hệ:</label>
                    <select 
                      value={noteChannel} 
                        onChange={(e) => {
                          setNoteChannel(e.target.value);
                          setNoteChannelValue('');
                        }}
                    >
                      <option value="">-- Chọn kênh liên hệ --</option>
                      <option value="Zalo">Zalo</option>
                      <option value="Messenger">Messenger</option>
                      <option value="Email">Email</option>
                      <option value="Số điện thoại">Số điện thoại</option>
                      <option value="Khác">Khác</option>
                    </select>
                  </div>

                  {noteChannel && (
                    <div className="login-field" style={{ animation: 'fadeIn 0.2s ease' }}>
                      <label>Nhập thông tin ({noteChannel}):</label>
                      <input 
                        type={noteChannel === 'Email' ? 'email' : noteChannel === 'Số điện thoại' ? 'tel' : 'text'}
                        placeholder={`Nhập ${noteChannel === 'Khác' ? 'thông tin' : noteChannel.toLowerCase()} liên hệ...`}
                        value={noteChannelValue}
                        onChange={(e) => setNoteChannelValue(e.target.value)}
                    />
                    </div>
                  )}

                  <div className="login-field">
                    <label>3. Ghi chú:</label>
                    <textarea 
                      rows="4"
                      placeholder="Nhập nội dung ghi chú chi tiết..."
                      value={noteContent}
                      onChange={(e) => setNoteContent(e.target.value)}
                      style={{ 
                        border: '1px solid var(--border)', 
                        borderRadius: '10px', 
                        padding: '10px 14px', 
                        fontSize: '14px', 
                        background: 'var(--bg)', 
                        color: 'var(--text-h)', 
                        outline: 'none',
                        resize: 'vertical',
                        fontFamily: 'inherit'
                      }}
                    />
                  </div>

                  <div className="modal-actions" style={{ marginTop: '8px' }}>
                    <button type="button" className="btn btn-outline" onClick={() => setShowNotePopup(false)}>Hủy</button>
                    <button type="submit" className="btn btn-primary">Lưu Ghi Chú</button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {editingNote && (
        <div className="modal-overlay" onClick={() => setEditingNote(null)}>
          <div className="modal-card" style={{ maxWidth: '460px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Sửa Ghi Chú Liên Hệ</h2>
              <button type="button" className="icon-btn table-icon-btn" onClick={() => setEditingNote(null)}>✕</button>
            </div>

            <form onSubmit={handleUpdateNote} style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '4px' }}>
              <div className="login-field">
                <label>Nghệ sĩ:</label>
                <input type="text" value={editingNote.artistName} disabled style={{ opacity: 0.7 }} />
              </div>

              <div className="login-field">
                <label>Người liên hệ:</label>
                <select
                  value={editingNote.contactPerson}
                  onChange={(e) => setEditingNote({ ...editingNote, contactPerson: e.target.value })}
                   disabled={staffLoading || staffList.length === 0}
                 >
                  <option value="">-- Chọn nhân viên hệ thống --</option>
                  {!staffList.some(staff => staff.name === editingNote.contactPerson) && (
                    <option value={editingNote.contactPerson}>
                      {editingNote.contactPerson} (dữ liệu cũ)
                    </option>
                  )}
                  {staffList
                    .filter(staff =>
                      staff.status === 'active' ||
                      normalizePersonName(staff.name) === normalizePersonName(editingNote.contactPerson)
                    )
                    .map(staff => (
                      <option key={staff.id} value={staff.name}>{staff.name}</option>
                    ))}
                </select>
              </div>

              <div className="login-field">
                <label>Kênh liên hệ:</label>
                <select
                  value={editingNote.channel}
                   onChange={(e) => setEditingNote({ ...editingNote, channel: e.target.value })}
                 >
                  <option value="Zalo">Zalo</option>
                  <option value="Messenger">Messenger</option>
                  <option value="Email">Email</option>
                  <option value="Số điện thoại">Số điện thoại</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>

              <div className="login-field">
                <label>Thông tin ({editingNote.channel}):</label>
                <input
                  type="text"
                  value={editingNote.channelValue}
                   onChange={(e) => setEditingNote({ ...editingNote, channelValue: e.target.value })}
                 />
              </div>

              <div className="login-field">
                <label>Nội dung ghi chú:</label>
                <textarea
                  rows="4"
                  value={editingNote.noteContent}
                  onChange={(e) => setEditingNote({ ...editingNote, noteContent: e.target.value })}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    fontSize: '14px',
                    background: 'var(--bg)',
                    color: 'var(--text-h)',
                    outline: 'none',
                    resize: 'vertical',
                    fontFamily: 'inherit'
                  }}
                />
              </div>

              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={editingNote.isContacted}
                  onChange={(e) => setEditingNote({ ...editingNote, isContacted: e.target.checked })}
                />
                <span>Đã ủy quyền</span>
              </label>

              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={Boolean(editingNote.isDifficult)}
                  onChange={(e) => setEditingNote({ ...editingNote, isDifficult: e.target.checked })}
                />
                <span>⚠️ Khó</span>
              </label>

              <div className="modal-actions" style={{ marginTop: '8px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setEditingNote(null)}>Hủy</button>
                <button type="submit" className="btn btn-primary">Cập nhật</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}