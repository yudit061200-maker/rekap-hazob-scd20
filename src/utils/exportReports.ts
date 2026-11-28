import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  HAZOB_COMPANIES,
  type BestHazobEvaluation,
  type CompanyTargets,
  type ContentLanguage,
  type HazobRecord,
  type UiLanguage,
  type WeeklyBestEvaluations,
} from '../types/hazob';
import { parseDdMmYyyy } from './dateUtils';
import {
  renderCategoryBarChartPng,
  renderCompanyTargetChartPng,
  renderDailyTrendChartPng,
  renderStatusDonutChartPng,
} from './chartCanvasRenderer';

export function getDisplayFields(record: HazobRecord, lang: ContentLanguage) {
  if (lang === 'en' && record.translations?.en) {
    return record.translations.en;
  }
  if (lang === 'id' && record.translations?.id) {
    return record.translations.id;
  }
  return {
    location: record.location,
    hazardDescription: record.hazardDescription,
    actionsTaken: record.actionsTaken,
    furtherActions: record.furtherActions,
  };
}

export interface DashboardExportOptions {
  records: HazobRecord[];
  allRecords: HazobRecord[];
  periodLabel: string;
  periodDays: number;
  companyTargets: CompanyTargets;
  weeklyBestEvals: WeeklyBestEvaluations;
  contentLang: ContentLanguage;
  uiLang: UiLanguage;
}

export async function exportDashboardToExcel({
  records,
  allRecords,
  periodLabel,
  periodDays,
  companyTargets,
  weeklyBestEvals,
  contentLang,
  uiLang,
}: DashboardExportOptions): Promise<void> {
  const total = records.length;
  const safeCount = records.filter((r) => r.observationType === 'Safe').length;
  const unsafeCount = records.filter((r) => r.observationType === 'Unsafe').length;
  const openCount = records.filter((r) => r.status === 'Open').length;
  const inProgCount = records.filter((r) => r.status === 'In Progress').length;
  const closedCount = records.filter((r) => r.status === 'Closed').length;
  const closureRate = total > 0 ? Math.round((closedCount / total) * 100) : 0;

  // 1. Company participation vs daily/weekly/period targets
  const compActualMap = new Map<string, number>();
  records.forEach((r) => {
    compActualMap.set(r.company, (compActualMap.get(r.company) || 0) + 1);
  });

  const companySet = new Set<string>([
    ...Object.keys(companyTargets).filter((c) => (companyTargets[c] || 0) > 0),
    ...Array.from(compActualMap.keys()),
    ...HAZOB_COMPANIES,
  ]);

  const companyRows = Array.from(companySet)
    .map((company) => {
      const actual = compActualMap.get(company) || 0;
      const dailyTarget = companyTargets[company] || 0;
      const weeklyTarget = dailyTarget * 7;
      const periodTarget = dailyTarget * periodDays;
      const missed = periodTarget > 0 && actual < periodTarget;
      return {
        company,
        dailyTarget,
        weeklyTarget,
        periodTarget,
        actual,
        missed,
      };
    })
    .sort((a, b) => {
      if (a.missed !== b.missed) return a.missed ? -1 : 1;
      if (b.dailyTarget !== a.dailyTarget) return b.dailyTarget - a.dailyTarget;
      return b.actual - a.actual;
    });

  const missedCount = companyRows.filter((c) => c.missed).length;

  // 2. Category breakdown (myosh)
  const catMap = new Map<string, { total: number; unsafe: number; safe: number; open: number }>();
  records.forEach((r) => {
    const cur = catMap.get(r.category) || { total: 0, unsafe: 0, safe: 0, open: 0 };
    cur.total += 1;
    if (r.observationType === 'Unsafe') cur.unsafe += 1;
    else cur.safe += 1;
    if (r.status === 'Open') cur.open += 1;
    catMap.set(r.category, cur);
  });
  const categoryRows = Array.from(catMap.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .map(([category, info]) => ({
      category,
      total: info.total,
      unsafe: info.unsafe,
      safe: info.safe,
      open: info.open,
    }));

  // 3. Daily trend
  const trendMap = new Map<string, { date: string; sortKey: number; safe: number; unsafe: number }>();
  records.forEach((r) => {
    const dt = parseDdMmYyyy(r.date);
    const entry = trendMap.get(r.date) || {
      date: r.date,
      sortKey: dt ? dt.getTime() : 0,
      safe: 0,
      unsafe: 0,
    };
    if (r.observationType === 'Safe') entry.safe += 1;
    else entry.unsafe += 1;
    trendMap.set(r.date, entry);
  });
  const trendRows = Array.from(trendMap.values())
    .sort((a, b) => a.sortKey - b.sortKey)
    .map(({ date, unsafe, safe }) => ({ date, unsafe, safe }));

  // 4. Top locations
  const locMap = new Map<string, { total: number; open: number }>();
  records.forEach((r) => {
    const loc = getDisplayFields(r, contentLang).location.trim();
    const cur = locMap.get(loc) || { total: 0, open: 0 };
    cur.total += 1;
    if (r.status === 'Open') cur.open += 1;
    locMap.set(loc, cur);
  });
  const topLocations = Array.from(locMap.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 8)
    .map(([location, info]) => ({ location, total: info.total, open: info.open }));

  // 5. Weekly Best HazOb archive
  const weeklyBestRows: Array<{
    period: string;
    rank: string;
    totalScore: number;
    impactScore: number;
    interventionScore: number;
    recommendationScore: number;
    observer: string;
    company: string;
    location: string;
    category: string;
    highlight: string;
    rationale: string;
    takeaway: string;
  }> = [];

  Object.entries(weeklyBestEvals)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .forEach(([key, evaluation]) => {
      evaluation.winners.forEach((w) => {
        const rec = allRecords.find((r) => r.id === w.recordId);
        const f = rec ? getDisplayFields(rec, contentLang) : null;
        weeklyBestRows.push({
          period:
            (uiLang === 'id' ? evaluation.weekLabelId : evaluation.weekLabelEn) ||
            (key === 'ALL' ? 'Semua Periode' : key),
          rank: `#${w.rank}`,
          totalScore: w.totalScore,
          impactScore: w.hazardImpactScore,
          interventionScore: w.interventionScore,
          recommendationScore: w.recommendationScore,
          observer: rec?.observerName || '-',
          company: rec?.company || '-',
          location: f?.location || '-',
          category: rec?.category || '-',
          highlight: uiLang === 'id' ? w.titleId : w.titleEn,
          rationale: uiLang === 'id' ? w.rationaleId : w.rationaleEn,
          takeaway: uiLang === 'id' ? w.safetyTakeawayId : w.safetyTakeawayEn,
        });
      });
    });

  // 6. Full Recap rows
  const recapRows = records.map((r) => {
    const f = getDisplayFields(r, contentLang);
    return {
      date: r.date,
      time: r.time,
      observerName: r.observerName,
      jobTitle: r.jobTitle,
      observationType: r.observationType,
      company: r.company,
      location: f.location,
      category: r.category,
      hazardDescription: f.hazardDescription,
      actionsTaken: f.actionsTaken,
      furtherActions: f.furtherActions,
      status: r.status,
      sourceFile: r.sourceFile || '-',
    };
  });

  // Render 4 crisp HiDPI dashboard diagram PNGs matching the app charts
  const charts = {
    categoryPng: renderCategoryBarChartPng(
      categoryRows.map((c) => ({ name: c.category, count: c.total })),
      uiLang === 'id' ? 'Distribusi Kategori Bahaya (myosh)' : 'Observation Category (myosh)',
      periodLabel
    ),
    trendPng: renderDailyTrendChartPng(
      trendRows,
      uiLang === 'id' ? 'Tren Laporan Harian (Unsafe vs Safe)' : 'Daily Submission Trend (Unsafe vs Safe)',
      periodLabel
    ),
    companyPng: renderCompanyTargetChartPng(
      companyRows
        .filter((c) => c.dailyTarget > 0 || c.actual > 0)
        .map((c) => ({
          name: c.company,
          actual: c.actual,
          periodTarget: c.periodTarget,
          dailyTarget: c.dailyTarget,
        })),
      uiLang === 'id'
        ? 'Partisipasi Aktual vs Target Akumulasi Perusahaan'
        : 'Actual Participation vs Accumulated Company Target',
      `${periodLabel} · ${periodDays} ${uiLang === 'id' ? 'hari' : 'days'}`
    ),
    statusPng: renderStatusDonutChartPng(
      { closed: closedCount, inProgress: inProgCount, open: openCount },
      uiLang === 'id' ? 'Distribusi Status Temuan HazOb' : 'Finding Status Distribution',
      periodLabel
    ),
  };

  const resp = await fetch('/api/hazob/export-dashboard-excel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uiLang,
      periodLabel,
      periodDays,
      summary: {
        total,
        unsafeCount,
        safeCount,
        openCount,
        inProgCount,
        closedCount,
        closureRate,
        activeCompanies: compActualMap.size,
        missedTargetsCount: missedCount,
      },
      companyRows,
      categoryRows,
      trendRows,
      topLocations,
      weeklyBestRows,
      recapRows,
      charts,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(errText || `Failed to generate Excel workbook (HTTP ${resp.status}).`);
  }

  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `SCD_Rig20_HazObs_Dashboard_${stamp}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportHazobToPdf(
  records: HazobRecord[],
  bestEval: BestHazobEvaluation | null,
  contentLang: ContentLanguage,
  uiLang: UiLanguage,
  periodLabel?: string
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band (Silver City Drilling Rig 20 burnt orange accent)
  doc.setFillColor(194, 65, 12); // #C2410C
  doc.rect(0, 0, pageWidth, 20, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('SILVER CITY DRILLING · RIG 20 HAZOBS EXECUTIVE REPORT', 12, 9.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const periodSuffix = periodLabel ? ` · ${periodLabel}` : '';
  const subtitle =
    uiLang === 'id'
      ? `Rekapitulasi Hazard Observation Card & Analitik HSE${periodSuffix} · Dicetak ${new Date().toLocaleDateString('id-ID')}`
      : `Hazard Observation Card Recap & HSE Analytics${periodSuffix} · Generated ${new Date().toLocaleDateString('en-GB')}`;
  doc.text(subtitle, 12, 15.5);

  // KPI strip
  const safeCount = records.filter((r) => r.observationType === 'Safe').length;
  const unsafeCount = records.filter((r) => r.observationType === 'Unsafe').length;
  const openCount = records.filter((r) => r.status === 'Open').length;
  const closedCount = records.filter((r) => r.status === 'Closed').length;
  const closedPct = records.length > 0 ? Math.round((closedCount / records.length) * 100) : 0;

  let cursorY = 26;
  const kpis = [
    { label: uiLang === 'id' ? 'Total HazOb' : 'Total HazObs', value: String(records.length) },
    { label: 'Unsafe', value: String(unsafeCount) },
    { label: 'Safe', value: String(safeCount) },
    { label: uiLang === 'id' ? 'Temuan Open' : 'Open Findings', value: String(openCount) },
    { label: uiLang === 'id' ? 'Rasio Closed' : 'Closure Rate', value: `${closedPct}%` },
  ];

  const boxW = (pageWidth - 24 - 16) / 5;
  kpis.forEach((k, idx) => {
    const x = 12 + idx * (boxW + 4);
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, cursorY, boxW, 15, 1.5, 1.5, 'FD');

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(k.label, x + 3, cursorY + 5.5);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(k.value, x + 3, cursorY + 12.2);
  });

  cursorY += 21;

  // AI Best HazOb Winner Callout (if evaluated)
  if (bestEval && bestEval.winners.length > 0) {
    const top = bestEval.winners[0];
    const topRec = records.find((r) => r.id === top.recordId);
    if (topRec) {
      doc.setFillColor(255, 247, 237);
      doc.setDrawColor(253, 186, 116);
      doc.roundedRect(12, cursorY, pageWidth - 24, 21, 1.5, 1.5, 'FD');

      doc.setTextColor(154, 52, 18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      const weekTag = (uiLang === 'id' ? bestEval.weekLabelId : bestEval.weekLabelEn) || '';
      const heading =
        uiLang === 'id'
          ? `AI HAZOB TERBAIK ${weekTag ? `(${weekTag})` : ''} · Skor ${top.totalScore}/100: ${topRec.observerName} (${topRec.company}) — ${top.titleId}`
          : `AI BEST HAZOB ${weekTag ? `(${weekTag})` : ''} · Score ${top.totalScore}/100: ${topRec.observerName} (${topRec.company}) — ${top.titleEn}`;
      doc.text(heading.slice(0, 145), 15, cursorY + 6.5);

      doc.setTextColor(51, 65, 85);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const rationale = uiLang === 'id' ? top.rationaleId : top.rationaleEn;
      const splitLines = doc.splitTextToSize(rationale, pageWidth - 32).slice(0, 2);
      doc.text(splitLines, 15, cursorY + 12);

      cursorY += 26;
    }
  }

  const head = [
    uiLang === 'id'
      ? [
          'No',
          'Tgl / Jam',
          'Pelapor',
          'Perusahaan',
          'Tipe',
          'Kategori (myosh)',
          'Lokasi',
          'Deskripsi Bahaya',
          'Tindakan Langsung',
          'Tindakan Lanjutan',
          'Status',
        ]
      : [
          'No',
          'Date / Time',
          'Observer',
          'Company',
          'Type',
          'Category (myosh)',
          'Location',
          'Hazard Description',
          'Immediate Action',
          'Further Action',
          'Status',
        ],
  ];

  const body = records.map((r, i) => {
    const f = getDisplayFields(r, contentLang);
    return [
      String(i + 1),
      `${r.date}\n${r.time}`,
      `${r.observerName}\n(${r.jobTitle})`,
      r.company,
      r.observationType,
      r.category,
      f.location,
      f.hazardDescription,
      f.actionsTaken,
      f.furtherActions,
      r.status,
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    head,
    body,
    margin: { left: 12, right: 12, bottom: 14 },
    styles: {
      fontSize: 7.2,
      cellPadding: 2.2,
      overflow: 'linebreak',
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 18 },
      2: { cellWidth: 24 },
      3: { cellWidth: 23 },
      4: { cellWidth: 13 },
      5: { cellWidth: 22 },
      6: { cellWidth: 22 },
      7: { cellWidth: 46 },
      8: { cellWidth: 42 },
      9: { cellWidth: 38 },
      10: { cellWidth: 16, halign: 'center' },
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `SCD Rig 20 HazObs · Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - 12,
        doc.internal.pageSize.getHeight() - 6,
        { align: 'right' }
      );
    },
  });

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`SCD_Rig20_HazObs_Report_${stamp}.pdf`);
}
