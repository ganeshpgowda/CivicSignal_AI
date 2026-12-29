import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import * as XLSX from 'xlsx'
import { CATEGORY_MAP, DEPARTMENT_MAP } from '../data/sampleData'
import {
  computeCityHealthIndex,
  computeWardHealthScores,
  getSlaRemainingLabel,
} from '../services/healthService'
import type { InfrastructureReport } from '../types/domain'
import { formatDateTime } from './cn'

export interface ExportAuditRow {
  TrackingCode: string
  ChangedBy: string
  Role: string
  PreviousStatus: string
  NewStatus: string
  Note: string
  TimestampISO: string
  Timestamp: string
}

function toFlatRows(reports: InfrastructureReport[]) {
  return reports.map((r) => ({
    TrackingCode: r.trackingCode,
    Title: r.title,
    Category: CATEGORY_MAP[r.category].shortName,
    Department: r.assignedDepartment ? DEPARTMENT_MAP[r.assignedDepartment].name : 'Unassigned',
    PriorityScore: r.assessment.score,
    PriorityLevel: r.assessment.level.toUpperCase(),
    Status: r.status.replace('_', ' ').toUpperCase(),
    SLAStatus: getSlaRemainingLabel(r),
    Confirmations: r.confirmationsCount ?? 0,
    Ward: r.ward,
    Address: r.address,
    Reporter: r.reporterName,
    CreatedAtISO: r.createdAt,
    CreatedAt: formatDateTime(r.createdAt),
  }))
}

/**
 * Builds chronologically sorted audit trail rows using numeric epoch timestamps
 * (newest first) rather than lexicographic locale-formatted strings.
 */
export function buildSortedAuditTrailRows(reports: InfrastructureReport[]): ExportAuditRow[] {
  return reports
    .flatMap((r) =>
      r.statusHistory.map((h) => ({
        TrackingCode: r.trackingCode,
        ChangedBy: h.changedBy,
        Role: h.role,
        PreviousStatus: h.previousStatus ?? '—',
        NewStatus: h.newStatus,
        Note: h.note,
        TimestampISO: h.createdAt,
        Timestamp: formatDateTime(h.createdAt),
        _epoch: new Date(h.createdAt).getTime(),
      }))
    )
    .sort((a, b) => {
      const aTime = Number.isNaN(a._epoch) ? 0 : a._epoch
      const bTime = Number.isNaN(b._epoch) ? 0 : b._epoch
      return bTime - aTime
    })
    .map(({ _epoch: _unused, ...row }) => row)
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function exportReportsCsv(reports: InfrastructureReport[]) {
  const rows = toFlatRows(reports)
  if (rows.length === 0) return
  const headers = Object.keys(rows[0])
  const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`
  const csv = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => escape(row[h as keyof typeof row])).join(',')),
  ].join('\n')

  const stamp = new Date().toISOString().slice(0, 10)
  triggerDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `civicsignal-reports-${stamp}.csv`
  )
}

export function exportReportsExcel(reports: InfrastructureReport[]) {
  const wb = XLSX.utils.book_new()

  const reportSheet = XLSX.utils.json_to_sheet(toFlatRows(reports))
  XLSX.utils.book_append_sheet(wb, reportSheet, 'Reports')

  const wardScores = computeWardHealthScores(reports).map((w) => ({
    Ward: w.ward,
    HealthScore: w.score,
    Grade: w.grade,
    TotalReports: w.totalReports,
    OpenReports: w.openReports,
    CriticalOpen: w.criticalOpen,
    OverdueSLA: w.overdueCount,
    Resolved: w.resolvedCount,
  }))
  const wardSheet = XLSX.utils.json_to_sheet(wardScores)
  XLSX.utils.book_append_sheet(wb, wardSheet, 'Ward Health')

  const auditRows = buildSortedAuditTrailRows(reports)
  const auditSheet = XLSX.utils.json_to_sheet(auditRows)
  XLSX.utils.book_append_sheet(wb, auditSheet, 'Audit Trail')

  const stamp = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `civicsignal-reports-${stamp}.xlsx`)
}

export function exportMonthlyPdfReport(reports: InfrastructureReport[]) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
  const wardScores = computeWardHealthScores(reports)
  const cityHealth = computeCityHealthIndex(wardScores)
  const monthLabel = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  const openCount = reports.filter((r) => r.status !== 'resolved' && r.status !== 'dismissed').length
  const resolvedCount = reports.filter((r) => r.status === 'resolved').length
  const criticalCount = reports.filter((r) => r.assessment.level === 'critical').length

  // Title Header
  doc.setFillColor(79, 70, 229)
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(20)
  doc.text('CivicSignal AI — Monthly Infrastructure Report', 40, 32)
  doc.setFontSize(10)
  doc.text(
    `Reporting Period: ${monthLabel}  |  Generated: ${new Date().toLocaleString()}  |  City Health Index: ${cityHealth}/100`,
    40,
    52
  )

  // Summary Metrics
  doc.setTextColor(15, 23, 42)
  doc.setFontSize(11)
  doc.text(
    `Total Reports: ${reports.length}    Open/Active: ${openCount}    Critical: ${criticalCount}    Resolved: ${resolvedCount}    Wards Tracked: ${wardScores.length}`,
    40,
    92
  )

  // Reports Table
  autoTable(doc, {
    startY: 108,
    head: [['Tracking ID', 'Issue Title', 'Category', 'Department', 'Priority', 'Status', 'SLA', 'Ward']],
    body: reports.map((r) => [
      r.trackingCode,
      r.title,
      CATEGORY_MAP[r.category].shortName,
      r.assignedDepartment ? DEPARTMENT_MAP[r.assignedDepartment].shortName : 'Unassigned',
      `${r.assessment.level.toUpperCase()} (${r.assessment.score})`,
      r.status.replace('_', ' ').toUpperCase(),
      getSlaRemainingLabel(r),
      r.ward,
    ]),
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 40, right: 40 },
  })

  // Footer
  const pageCount = doc.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    doc.text(
      `CivicSignal AI · OpenVerse '26 · Page ${i} of ${pageCount} (Contains clearly marked demo/sample data where applicable)`,
      40,
      doc.internal.pageSize.getHeight() - 20
    )
  }

  const stamp = new Date().toISOString().slice(0, 7)
  doc.save(`civicsignal-monthly-report-${stamp}.pdf`)
}
