import type { HazobRecord } from '../types/hazob';

export type TimeRangePreset = 'all' | 'today' | 'this-week' | '7d' | '14d' | '30d' | 'custom';

export interface DateRangeFilter {
  preset: TimeRangePreset;
  startDate: string; // yyyy-MM-dd (for custom)
  endDate: string; // yyyy-MM-dd (for custom)
}

export interface WeekBucket {
  weekKey: string; // e.g. "2026-W48"
  weekNumber: number;
  year: number;
  startDate: Date; // Monday
  endDate: Date; // Sunday
  labelId: string;
  labelEn: string;
  records: HazobRecord[];
}

export function parseDdMmYyyy(dateStr: string): Date | null {
  const parts = (dateStr || '').trim().split('/');
  if (parts.length !== 3) return null;
  const d = Number(parts[0]);
  const m = Number(parts[1]);
  const y = Number(parts[2]);
  if (!d || !m || !y) return null;
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return null;
  dt.setHours(0, 0, 0, 0);
  return dt;
}

export function formatShortDate(dt: Date, lang: 'id' | 'en'): string {
  return dt.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', {
    day: '2-digit',
    month: 'short',
  });
}

export function toIsoDateInput(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getIsoWeekInfo(date: Date): {
  weekKey: string;
  weekNumber: number;
  year: number;
  monday: Date;
  sunday: Date;
} {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayNum = d.getDay() || 7; // Mon=1 .. Sun=7
  const monday = new Date(d);
  monday.setDate(d.getDate() - (dayNum - 1));
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  const thursday = new Date(monday);
  thursday.setDate(monday.getDate() + 3);
  const isoYear = thursday.getFullYear();
  const firstJan = new Date(isoYear, 0, 1);
  const weekNumber = Math.ceil(((thursday.getTime() - firstJan.getTime()) / 86400000 + 1) / 7);
  const weekKey = `${isoYear}-W${String(weekNumber).padStart(2, '0')}`;

  return { weekKey, weekNumber, year: isoYear, monday, sunday };
}

export function getReferenceAnchorDate(records: HazobRecord[]): Date {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  let latest = now;
  for (const r of records) {
    const dt = parseDdMmYyyy(r.date);
    if (dt && dt.getTime() > latest.getTime()) {
      latest = dt;
    }
  }
  return latest;
}

export function resolveDateBounds(
  filter: DateRangeFilter,
  records: HazobRecord[]
): {
  start: Date | null;
  end: Date | null;
  periodDays: number;
  labelId: string;
  labelEn: string;
} {
  const anchor = getReferenceAnchorDate(records);

  if (filter.preset === 'all') {
    const parsedDates = records
      .map((r) => parseDdMmYyyy(r.date))
      .filter((d): d is Date => d !== null)
      .sort((a, b) => a.getTime() - b.getTime());

    let spanDays = 7;
    if (parsedDates.length >= 2) {
      const first = parsedDates[0];
      const last = parsedDates[parsedDates.length - 1];
      spanDays = Math.max(1, Math.round((last.getTime() - first.getTime()) / 86400000) + 1);
    } else if (parsedDates.length === 1) {
      spanDays = 1;
    }

    return {
      start: null,
      end: null,
      periodDays: spanDays,
      labelId: `Semua Waktu (${spanDays} hari)`,
      labelEn: `All Time (${spanDays} days)`,
    };
  }

  if (filter.preset === 'today') {
    const start = new Date(anchor);
    start.setHours(0, 0, 0, 0);
    const end = new Date(anchor);
    end.setHours(23, 59, 59, 999);
    return {
      start,
      end,
      periodDays: 1,
      labelId: `Hari Ini (${formatShortDate(start, 'id')})`,
      labelEn: `Today (${formatShortDate(start, 'en')})`,
    };
  }

  if (filter.preset === 'this-week') {
    const info = getIsoWeekInfo(anchor);
    return {
      start: info.monday,
      end: info.sunday,
      periodDays: 7,
      labelId: `Minggu ${info.weekNumber} (${formatShortDate(info.monday, 'id')} – ${formatShortDate(info.sunday, 'id')})`,
      labelEn: `Week ${info.weekNumber} (${formatShortDate(info.monday, 'en')} – ${formatShortDate(info.sunday, 'en')})`,
    };
  }

  if (filter.preset === '7d' || filter.preset === '14d' || filter.preset === '30d') {
    const days = filter.preset === '7d' ? 7 : filter.preset === '14d' ? 14 : 30;
    const end = new Date(anchor);
    end.setHours(23, 59, 59, 999);
    const start = new Date(anchor);
    start.setDate(anchor.getDate() - (days - 1));
    start.setHours(0, 0, 0, 0);
    return {
      start,
      end,
      periodDays: days,
      labelId: `${days} Hari Terakhir (${formatShortDate(start, 'id')} – ${formatShortDate(end, 'id')})`,
      labelEn: `Last ${days} Days (${formatShortDate(start, 'en')} – ${formatShortDate(end, 'en')})`,
    };
  }

  // Custom date range
  const start = filter.startDate ? new Date(`${filter.startDate}T00:00:00`) : null;
  const end = filter.endDate ? new Date(`${filter.endDate}T23:59:59`) : null;

  let periodDays = 1;
  if (start && end && end.getTime() >= start.getTime()) {
    const startMid = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const endMid = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    periodDays = Math.max(1, Math.round((endMid.getTime() - startMid.getTime()) / 86400000) + 1);
  } else if (start || end) {
    periodDays = 7;
  }

  const sLabelId = start ? formatShortDate(start, 'id') : 'Awal';
  const eLabelId = end ? formatShortDate(end, 'id') : 'Sekarang';
  const sLabelEn = start ? formatShortDate(start, 'en') : 'Start';
  const eLabelEn = end ? formatShortDate(end, 'en') : 'Now';

  return {
    start,
    end,
    periodDays,
    labelId: `${sLabelId} – ${eLabelId} (${periodDays} hari)`,
    labelEn: `${sLabelEn} – ${eLabelEn} (${periodDays} days)`,
  };
}

export function filterRecordsByDateRange(
  records: HazobRecord[],
  filter: DateRangeFilter
): HazobRecord[] {
  if (filter.preset === 'all') return records;
  const { start, end } = resolveDateBounds(filter, records);
  return records.filter((r) => {
    const dt = parseDdMmYyyy(r.date);
    if (!dt) return false;
    if (start && dt.getTime() < start.getTime()) return false;
    if (end && dt.getTime() > end.getTime()) return false;
    return true;
  });
}

export function groupRecordsByWeek(records: HazobRecord[]): WeekBucket[] {
  const map = new Map<string, WeekBucket>();

  for (const rec of records) {
    const dt = parseDdMmYyyy(rec.date);
    if (!dt) continue;
    const info = getIsoWeekInfo(dt);
    let bucket = map.get(info.weekKey);
    if (!bucket) {
      bucket = {
        weekKey: info.weekKey,
        weekNumber: info.weekNumber,
        year: info.year,
        startDate: info.monday,
        endDate: info.sunday,
        labelId: `Minggu ${info.weekNumber} · ${formatShortDate(info.monday, 'id')} – ${formatShortDate(info.sunday, 'id')} ${info.year}`,
        labelEn: `Week ${info.weekNumber} · ${formatShortDate(info.monday, 'en')} – ${formatShortDate(info.sunday, 'en')} ${info.year}`,
        records: [],
      };
      map.set(info.weekKey, bucket);
    }
    bucket.records.push(rec);
  }

  return Array.from(map.values()).sort(
    (a, b) => b.startDate.getTime() - a.startDate.getTime()
  );
}
