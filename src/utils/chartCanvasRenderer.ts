/**
 * High-DPI Canvas chart renderers producing crisp PNG Data URLs (2x scale)
 * for direct embedding into the Microsoft Excel Dashboard Analitik sheet.
 */

function createCanvas(width: number, height: number) {
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Clean white card canvas with hairline border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  return { canvas, ctx };
}

function drawTitle(ctx: CanvasRenderingContext2D, title: string, subtitle?: string) {
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 14px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 20, 16);

  if (subtitle) {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 11px "DM Sans", Arial, sans-serif';
    ctx.fillText(subtitle, 20, 36);
  }
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 3 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

/** 1. Horizontal Bar Chart — Observation Category (myosh) */
export function renderCategoryBarChartPng(
  data: Array<{ name: string; count: number }>,
  title: string,
  subtitle: string
): string {
  const W = 640;
  const H = 360;
  const { canvas, ctx } = createCanvas(W, H);
  drawTitle(ctx, title, subtitle);

  const items = data.slice(0, 9);
  if (items.length === 0) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 12px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No data in selected period', W / 2, H / 2);
    return canvas.toDataURL('image/png');
  }

  const leftPad = 152;
  const rightPad = 48;
  const topPad = 64;
  const bottomPad = 24;
  const chartW = W - leftPad - rightPad;
  const chartH = H - topPad - bottomPad;
  const maxVal = Math.max(...items.map((d) => d.count), 1);

  // Subtle vertical gridlines
  const ticks = Math.min(5, Math.max(2, maxVal));
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1;
  ctx.font = '500 10px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#94A3B8';
  ctx.textAlign = 'center';
  for (let i = 0; i <= ticks; i++) {
    const val = Math.round((maxVal * i) / ticks);
    const x = leftPad + (chartW * i) / ticks;
    ctx.beginPath();
    ctx.moveTo(x, topPad);
    ctx.lineTo(x, topPad + chartH);
    ctx.stroke();
    ctx.fillText(String(val), x, topPad + chartH + 6);
  }

  const rowH = chartH / items.length;
  const barH = Math.min(20, rowH * 0.62);

  items.forEach((item, idx) => {
    const yCenter = topPad + idx * rowH + rowH / 2;
    const barY = yCenter - barH / 2;
    const barW = Math.max(4, (item.count / maxVal) * chartW);

    // Label
    ctx.fillStyle = '#334155';
    ctx.font = '500 11.5px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, item.name, leftPad - 24), leftPad - 12, yCenter);

    // Bar color matching app Recharts
    ctx.fillStyle =
      item.name === 'Safe Observation'
        ? '#15803D'
        : idx === 0
          ? '#C2410C'
          : idx === 1
            ? '#EA580C'
            : '#475569';
    ctx.fillRect(leftPad, barY, barW, barH);

    // Value label
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(item.count), leftPad + barW + 8, yCenter);
  });

  return canvas.toDataURL('image/png');
}

/** 2. Dual-Series Area / Line Chart — Daily Submission Trend (Unsafe vs Safe) */
export function renderDailyTrendChartPng(
  data: Array<{ date: string; unsafe: number; safe: number }>,
  title: string,
  subtitle: string
): string {
  const W = 640;
  const H = 360;
  const { canvas, ctx } = createCanvas(W, H);
  drawTitle(ctx, title, subtitle);

  // Legend top-right
  ctx.font = '600 11px "DM Sans", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#C2410C';
  ctx.fillRect(W - 142, 20, 10, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('Unsafe', W - 126, 25);

  ctx.fillStyle = '#15803D';
  ctx.fillRect(W - 72, 20, 10, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('Safe', W - 56, 25);

  if (data.length === 0) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 12px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No daily trend data', W / 2, H / 2);
    return canvas.toDataURL('image/png');
  }

  const leftPad = 48;
  const rightPad = 28;
  const topPad = 68;
  const bottomPad = 42;
  const chartW = W - leftPad - rightPad;
  const chartH = H - topPad - bottomPad;
  const maxVal = Math.max(...data.map((d) => Math.max(d.unsafe, d.safe)), 2);

  // Horizontal gridlines
  const steps = Math.min(5, maxVal);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.font = '500 10px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#64748B';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= steps; i++) {
    const val = Math.round((maxVal * i) / steps);
    const y = topPad + chartH - (chartH * i) / steps;
    ctx.beginPath();
    ctx.moveTo(leftPad, y);
    ctx.lineTo(leftPad + chartW, y);
    ctx.stroke();
    ctx.fillText(String(val), leftPad - 10, y);
  }

  const xAt = (idx: number) =>
    data.length === 1 ? leftPad + chartW / 2 : leftPad + (idx / (data.length - 1)) * chartW;
  const yAt = (val: number) => topPad + chartH - (val / maxVal) * chartH;

  const drawSeries = (key: 'unsafe' | 'safe', stroke: string, fillRgba: string) => {
    ctx.beginPath();
    data.forEach((d, idx) => {
      const x = xAt(idx);
      const y = yAt(d[key]);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    if (data.length > 1) {
      ctx.lineTo(xAt(data.length - 1), topPad + chartH);
      ctx.lineTo(xAt(0), topPad + chartH);
      ctx.closePath();
      ctx.fillStyle = fillRgba;
      ctx.fill();
    }

    ctx.beginPath();
    data.forEach((d, idx) => {
      const x = xAt(idx);
      const y = yAt(d[key]);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Points + values
    data.forEach((d, idx) => {
      const x = xAt(idx);
      const y = yAt(d[key]);
      ctx.fillStyle = stroke;
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
  };

  drawSeries('unsafe', '#C2410C', 'rgba(194, 65, 12, 0.14)');
  drawSeries('safe', '#15803D', 'rgba(21, 128, 61, 0.14)');

  // X-axis date labels
  ctx.fillStyle = '#475569';
  ctx.font = '500 10px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const stepSkip = Math.max(1, Math.ceil(data.length / 8));
  data.forEach((d, idx) => {
    if (idx % stepSkip === 0 || idx === data.length - 1) {
      ctx.fillText(d.date.slice(0, 5), xAt(idx), topPad + chartH + 10);
    }
  });

  return canvas.toDataURL('image/png');
}

/** 3. Horizontal Comparison Bar Chart — Actual vs Accumulated Target per Company */
export function renderCompanyTargetChartPng(
  data: Array<{ name: string; actual: number; periodTarget: number; dailyTarget: number }>,
  title: string,
  subtitle: string
): string {
  const W = 640;
  const H = 360;
  const { canvas, ctx } = createCanvas(W, H);
  drawTitle(ctx, title, subtitle);

  // Legend
  ctx.font = '600 10.5px "DM Sans", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#15803D';
  ctx.fillRect(W - 220, 20, 10, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('Tercapai', W - 206, 25);

  ctx.fillStyle = '#DC2626';
  ctx.fillRect(W - 148, 20, 10, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('Belum', W - 134, 25);

  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(W - 88, 20, 10, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('Target', W - 74, 25);

  const items = data.slice(0, 8);
  if (items.length === 0) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 12px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No company participation data', W / 2, H / 2);
    return canvas.toDataURL('image/png');
  }

  const leftPad = 165;
  const rightPad = 92;
  const topPad = 66;
  const bottomPad = 24;
  const chartW = W - leftPad - rightPad;
  const chartH = H - topPad - bottomPad;
  const maxVal = Math.max(...items.map((d) => Math.max(d.actual, d.periodTarget)), 1);

  const rowH = chartH / items.length;
  const barH = Math.min(18, rowH * 0.56);

  items.forEach((item, idx) => {
    const yCenter = topPad + idx * rowH + rowH / 2;
    const barY = yCenter - barH / 2;

    // Company name
    ctx.fillStyle = '#1E293B';
    ctx.font = '600 11px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, item.name, leftPad - 22), leftPad - 10, yCenter);

    // Target track bar
    if (item.periodTarget > 0) {
      const targetW = Math.max(4, (item.periodTarget / maxVal) * chartW);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(leftPad, barY, targetW, barH);
    }

    // Actual bar
    const actualW = item.actual > 0 ? Math.max(3, (item.actual / maxVal) * chartW) : 0;
    const met = item.periodTarget > 0 ? item.actual >= item.periodTarget : true;
    ctx.fillStyle = item.periodTarget === 0 ? '#475569' : met ? '#15803D' : '#DC2626';
    if (actualW > 0) {
      ctx.fillRect(leftPad, barY, actualW, barH);
    }

    // Numeric label Actual / Target
    const labelStr =
      item.periodTarget > 0 ? `${item.actual} / ${item.periodTarget}` : `${item.actual}`;
    ctx.fillStyle = item.periodTarget > 0 && !met ? '#B91C1C' : '#0F172A';
    ctx.font = '700 10.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    const labelX = leftPad + Math.max(actualW, (item.periodTarget / maxVal) * chartW) + 8;
    ctx.fillText(labelStr, Math.min(labelX, W - rightPad + 8), yCenter);
  });

  return canvas.toDataURL('image/png');
}

/** 4. Donut Chart — Finding Status (Closed / In Progress / Open) */
export function renderStatusDonutChartPng(
  counts: { closed: number; inProgress: number; open: number },
  title: string,
  subtitle: string
): string {
  const W = 640;
  const H = 360;
  const { canvas, ctx } = createCanvas(W, H);
  drawTitle(ctx, title, subtitle);

  const slices = [
    { label: 'Closed', value: counts.closed, color: '#15803D' },
    { label: 'In Progress', value: counts.inProgress, color: '#D97706' },
    { label: 'Open', value: counts.open, color: '#DC2626' },
  ];
  const total = counts.closed + counts.inProgress + counts.open;

  const cx = 195;
  const cy = 205;
  const outerR = 104;
  const innerR = 62;

  if (total === 0) {
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = outerR - innerR;
    ctx.beginPath();
    ctx.arc(cx, cy, (outerR + innerR) / 2, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    let startAngle = -Math.PI / 2;
    slices.forEach((s) => {
      if (s.value <= 0) return;
      const sliceAngle = (s.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, outerR, startAngle, startAngle + sliceAngle);
      ctx.closePath();
      ctx.fillStyle = s.color;
      ctx.fill();
      startAngle += sliceAngle;
    });

    // Cut inner circle
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  }

  // Center total text
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 28px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(total), cx, cy - 8);
  ctx.fillStyle = '#64748B';
  ctx.font = '600 11px "DM Sans", Arial, sans-serif';
  ctx.fillText('Total HazOb', cx, cy + 16);

  // Right-side breakdown table
  const legendX = 355;
  let legendY = 128;
  slices.forEach((s) => {
    const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
    ctx.fillStyle = s.color;
    ctx.fillRect(legendX, legendY, 12, 12);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 13px "DM Sans", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(s.label, legendX + 20, legendY - 1);

    ctx.fillStyle = '#334155';
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${s.value}  (${pct}%)`, W - 36, legendY - 1);

    // Subtle divider
    ctx.strokeStyle = '#F1F5F9';
    ctx.beginPath();
    ctx.moveTo(legendX, legendY + 28);
    ctx.lineTo(W - 36, legendY + 28);
    ctx.stroke();

    legendY += 46;
  });

  // Closure rate footer note
  const closurePct = total > 0 ? Math.round((counts.closed / total) * 100) : 0;
  ctx.fillStyle = '#15803D';
  ctx.font = '700 12px "DM Sans", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Closure Rate: ${closurePct}%`, legendX, legendY + 8);

  return canvas.toDataURL('image/png');
}
