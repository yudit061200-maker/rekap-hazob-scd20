import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  BestHazobEvaluation,
  ContentLanguage,
  HazobRecord,
  UiLanguage,
} from '../types/hazob';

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

export function exportHazobToExcel(
  records: HazobRecord[],
  bestEval: BestHazobEvaluation | null,
  contentLang: ContentLanguage,
  uiLang: UiLanguage
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Full HazOb Recap
  const recapRows = records.map((r, idx) => {
    const f = getDisplayFields(r, contentLang);
    return {
      No: idx + 1,
      'Tgl / Date': r.date,
      'Jam / Time': r.time,
      'Nama / Name': r.observerName,
      'Jabatan / Job Title': r.jobTitle,
      'Jenis Observasi / Type': r.observationType,
      'Perusahaan / Company': r.company,
      'Lokasi / Location': f.location,
      'Kategori Bahaya (myosh)': r.category,
      'Deskripsi Bahaya / Hazard Description': f.hazardDescription,
      'Tindakan Langsung / Actions Taken': f.actionsTaken,
      'Tindakan Lanjutan / Further Actions': f.furtherActions,
      'Status Temuan / Status': r.status,
      'Sumber Email / Source': r.sourceFile || '-',
    };
  });

  const wsRecap = XLSX.utils.json_to_sheet(recapRows);
  wsRecap['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 9 },
    { wch: 22 },
    { wch: 18 },
    { wch: 12 },
    { wch: 24 },
    { wch: 24 },
    { wch: 22 },
    { wch: 44 },
    { wch: 40 },
    { wch: 38 },
    { wch: 14 },
    { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRecap, 'HazOb Recap');

  // Sheet 2: HSE Analytics Summary
  const safeCount = records.filter((r) => r.observationType === 'Safe').length;
  const unsafeCount = records.filter((r) => r.observationType === 'Unsafe').length;
  const openCount = records.filter((r) => r.status === 'Open').length;
  const inProgCount = records.filter((r) => r.status === 'In Progress').length;
  const closedCount = records.filter((r) => r.status === 'Closed').length;

  const catMap = new Map<string, number>();
  const compMap = new Map<string, number>();
  records.forEach((r) => {
    catMap.set(r.category, (catMap.get(r.category) || 0) + 1);
    compMap.set(r.company, (compMap.get(r.company) || 0) + 1);
  });

  const summaryRows: Array<Record<string, string | number>> = [
    { Metric: 'Report Title', Value: 'SCD Rig 20 HazObs Analytics Summary' },
    { Metric: 'Generated At', Value: new Date().toLocaleString() },
    { Metric: 'Total Observations', Value: records.length },
    { Metric: 'Safe Observations', Value: safeCount },
    { Metric: 'Unsafe Act / Condition', Value: unsafeCount },
    { Metric: 'Status: Open', Value: openCount },
    { Metric: 'Status: In Progress', Value: inProgCount },
    { Metric: 'Status: Closed', Value: closedCount },
    { Metric: '', Value: '' },
    { Metric: '--- Category Breakdown (myosh) ---', Value: 'Count' },
    ...Array.from(catMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => ({ Metric: k, Value: v })),
    { Metric: '', Value: '' },
    { Metric: '--- Participation by Company ---', Value: 'Count' },
    ...Array.from(compMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => ({ Metric: k, Value: v })),
  ];

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 38 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'HSE Analytics');

  // Sheet 3: AI Best HazOb Selection (if available)
  if (bestEval && bestEval.winners.length > 0) {
    const bestRows = bestEval.winners.map((w) => {
      const rec = records.find((r) => r.id === w.recordId);
      const f = rec ? getDisplayFields(rec, contentLang) : null;
      return {
        Rank: `#${w.rank}`,
        'Total Score': w.totalScore,
        'Impact Score': w.hazardImpactScore,
        'Intervention Score': w.interventionScore,
        'Recommendation Score': w.recommendationScore,
        Observer: rec?.observerName || '-',
        Company: rec?.company || '-',
        Location: f?.location || '-',
        Category: rec?.category || '-',
        Highlight: uiLang === 'id' ? w.titleId : w.titleEn,
        'AI Rationale': uiLang === 'id' ? w.rationaleId : w.rationaleEn,
        'Safety Takeaway': uiLang === 'id' ? w.safetyTakeawayId : w.safetyTakeawayEn,
      };
    });
    const wsBest = XLSX.utils.json_to_sheet(bestRows);
    wsBest['!cols'] = [
      { wch: 8 },
      { wch: 12 },
      { wch: 12 },
      { wch: 16 },
      { wch: 18 },
      { wch: 20 },
      { wch: 22 },
      { wch: 22 },
      { wch: 20 },
      { wch: 30 },
      { wch: 48 },
      { wch: 42 },
    ];
    XLSX.utils.book_append_sheet(wb, wsBest, 'AI Best HazOb');
  }

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `SCD_Rig20_HazObs_Recap_${stamp}.xlsx`);
}

export function exportHazobToPdf(
  records: HazobRecord[],
  bestEval: BestHazobEvaluation | null,
  contentLang: ContentLanguage,
  uiLang: UiLanguage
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
  const subtitle =
    uiLang === 'id'
      ? `Rekapitulasi Hazard Observation Card & Analitik HSE · Dicetak ${new Date().toLocaleDateString('id-ID')}`
      : `Hazard Observation Card Recap & HSE Analytics · Generated ${new Date().toLocaleDateString('en-GB')}`;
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
      const heading =
        uiLang === 'id'
          ? `AI HAZOB TERBAIK (#1 · Skor ${top.totalScore}/100): ${topRec.observerName} (${topRec.company}) — ${top.titleId}`
          : `AI BEST HAZOB WINNER (#1 · Score ${top.totalScore}/100): ${topRec.observerName} (${topRec.company}) — ${top.titleEn}`;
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

  // Main Recap Table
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
