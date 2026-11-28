import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Inbox,
  Loader2,
  MapPin,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_TARGETS,
  HAZOB_COMPANIES,
  type CompanyTargets,
  type ContentLanguage,
  type HazobRecord,
  type UiLanguage,
  type WeeklyBestEvaluations,
} from '../types/hazob';
import { t } from '../utils/i18n';
import { getDisplayFields } from '../utils/exportReports';
import {
  parseDdMmYyyy,
  resolveDateBounds,
  type DateRangeFilter,
  type TimeRangePreset,
  type WeekBucket,
} from '../utils/dateUtils';

interface AnalyticsDashboardProps {
  records: HazobRecord[];
  allRecords: HazobRecord[];
  dateFilter: DateRangeFilter;
  onDateFilterChange: (next: DateRangeFilter) => void;
  companyTargets: CompanyTargets;
  onSaveCompanyTargets: (targets: CompanyTargets) => void;
  weeklyBestEvals: WeeklyBestEvaluations;
  weekBuckets: WeekBucket[];
  uiLang: UiLanguage;
  contentLang: ContentLanguage;
  onNavigate: (tab: 'overview' | 'import' | 'recap' | 'best') => void;
  onLoadSample: () => void;
  onRunWeeklyBestEval: (weekKey: string) => void;
  onDownloadDashboardExcel: () => void;
  isExportingExcel: boolean;
  isEvaluatingBest: boolean;
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  records,
  allRecords,
  dateFilter,
  onDateFilterChange,
  companyTargets,
  onSaveCompanyTargets,
  weeklyBestEvals,
  weekBuckets,
  uiLang,
  contentLang,
  onNavigate,
  onLoadSample,
  onRunWeeklyBestEval,
  onDownloadDashboardExcel,
  isExportingExcel,
  isEvaluatingBest,
}) => {
  const copy = t(uiLang);
  const [showTargetModal, setShowTargetModal] = useState(false);
  const [draftTargets, setDraftTargets] = useState<CompanyTargets>(companyTargets);
  const [alertExpanded, setAlertExpanded] = useState(true);

  const periodInfo = useMemo(
    () => resolveDateBounds(dateFilter, allRecords),
    [dateFilter, allRecords]
  );
  const activePeriodLabel = uiLang === 'id' ? periodInfo.labelId : periodInfo.labelEn;
  const periodDays = periodInfo.periodDays;

  const stats = useMemo(() => {
    const total = records.length;
    const safe = records.filter((r) => r.observationType === 'Safe').length;
    const unsafe = records.filter((r) => r.observationType === 'Unsafe').length;
    const open = records.filter((r) => r.status === 'Open').length;
    const inProgress = records.filter((r) => r.status === 'In Progress').length;
    const closed = records.filter((r) => r.status === 'Closed').length;
    const closureRate = total > 0 ? Math.round((closed / total) * 100) : 0;
    const activeCompanies = new Set(records.map((r) => r.company)).size;

    // Category distribution (myosh)
    const catCount = new Map<string, number>();
    records.forEach((r) => {
      catCount.set(r.category, (catCount.get(r.category) || 0) + 1);
    });
    const categoryData = Array.from(catCount.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    // Company participation vs Daily Target, Weekly Accumulation (x7), and Active Period Target (x periodDays)
    const compCount = new Map<string, number>();
    records.forEach((r) => {
      compCount.set(r.company, (compCount.get(r.company) || 0) + 1);
    });

    const visibleCompanies = new Set<string>([
      ...Object.keys(companyTargets).filter((c) => (companyTargets[c] || 0) > 0),
      ...Array.from(compCount.keys()),
    ]);

    const companyTargetStats = Array.from(visibleCompanies)
      .map((name) => {
        const actual = compCount.get(name) || 0;
        const dailyTarget = companyTargets[name] || 0;
        const weeklyTarget = dailyTarget * 7;
        const periodTarget = dailyTarget * periodDays;
        const missed = periodTarget > 0 && actual < periodTarget;
        const achieved = periodTarget > 0 && actual >= periodTarget;
        const shortfall = missed ? periodTarget - actual : 0;
        const pct = periodTarget > 0 ? Math.min(100, Math.round((actual / periodTarget) * 100)) : 100;
        return {
          name,
          actual,
          dailyTarget,
          weeklyTarget,
          periodTarget,
          missed,
          achieved,
          shortfall,
          pct,
        };
      })
      .sort((a, b) => {
        if (a.missed !== b.missed) return a.missed ? -1 : 1;
        if (b.dailyTarget !== a.dailyTarget) return b.dailyTarget - a.dailyTarget;
        return b.actual - a.actual;
      });

    const missedTargetCompanies = companyTargetStats.filter((c) => c.missed);
    const targetedCompaniesCount = companyTargetStats.filter((c) => c.dailyTarget > 0).length;
    const totalDailyTarget = companyTargetStats.reduce((sum, c) => sum + c.dailyTarget, 0);
    const totalWeeklyTarget = totalDailyTarget * 7;
    const totalPeriodTarget = totalDailyTarget * periodDays;

    // Daily trend
    const dateMap = new Map<
      string,
      { date: string; sortKey: number; Safe: number; Unsafe: number; Total: number }
    >();
    records.forEach((r) => {
      const dt = parseDdMmYyyy(r.date);
      const existing = dateMap.get(r.date) || {
        date: r.date.slice(0, 5),
        sortKey: dt ? dt.getTime() : 0,
        Safe: 0,
        Unsafe: 0,
        Total: 0,
      };
      if (r.observationType === 'Safe') existing.Safe += 1;
      else existing.Unsafe += 1;
      existing.Total += 1;
      dateMap.set(r.date, existing);
    });
    const trendData = Array.from(dateMap.values()).sort((a, b) => a.sortKey - b.sortKey);

    // Top locations
    const locMap = new Map<string, { location: string; total: number; unsafe: number; open: number }>();
    records.forEach((r) => {
      const displayLoc = getDisplayFields(r, contentLang).location;
      const key = displayLoc.trim();
      const entry = locMap.get(key) || { location: key, total: 0, unsafe: 0, open: 0 };
      entry.total += 1;
      if (r.observationType === 'Unsafe') entry.unsafe += 1;
      if (r.status === 'Open') entry.open += 1;
      locMap.set(key, entry);
    });
    const topLocations = Array.from(locMap.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);

    const statusData = [
      { name: 'Closed', value: closed, color: '#15803D' },
      { name: 'In Progress', value: inProgress, color: '#D97706' },
      { name: 'Open', value: open, color: '#DC2626' },
    ].filter((d) => d.value > 0);

    return {
      total,
      safe,
      unsafe,
      open,
      inProgress,
      closed,
      closureRate,
      activeCompanies,
      categoryData,
      companyTargetStats,
      missedTargetCompanies,
      targetedCompaniesCount,
      totalDailyTarget,
      totalWeeklyTarget,
      totalPeriodTarget,
      trendData,
      topLocations,
      statusData,
    };
  }, [records, companyTargets, periodDays, contentLang]);

  const allEditableCompanies = useMemo(() => {
    const set = new Set<string>([...HAZOB_COMPANIES, ...allRecords.map((r) => r.company)]);
    return Array.from(set);
  }, [allRecords]);

  const draftDailySum = useMemo(
    () => allEditableCompanies.reduce((sum, c) => sum + (draftTargets[c] || 0), 0),
    [allEditableCompanies, draftTargets]
  );

  const openTargetModal = () => {
    setDraftTargets({ ...companyTargets });
    setShowTargetModal(true);
  };

  const handleSaveTargets = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCompanyTargets(draftTargets);
    setShowTargetModal(false);
  };

  if (allRecords.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center max-w-2xl mx-auto mt-10">
        <div className="w-12 h-12 rounded-lg bg-orange-50 text-orange-700 flex items-center justify-center mx-auto mb-4">
          <Inbox className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-2">{copy.noDataYet}</h2>
        <p className="text-sm text-slate-600 mb-6 leading-relaxed">{copy.noDataDesc}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => onNavigate('import')}
            className="px-4 py-2.5 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {copy.goToImportBtn}
          </button>
          <button
            onClick={onLoadSample}
            className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {copy.loadSampleBtn}
          </button>
        </div>
      </div>
    );
  }

  const latestWeekKey = weekBuckets[0]?.weekKey || 'ALL';
  const spotlightEval =
    weeklyBestEvals[latestWeekKey] ||
    Object.values(weeklyBestEvals).sort((a, b) =>
      (b.weekKey || '').localeCompare(a.weekKey || '')
    )[0] ||
    null;
  const topWinner = spotlightEval?.winners?.[0];
  const topWinnerRec = topWinner ? allRecords.find((r) => r.id === topWinner.recordId) : null;

  const presets: Array<{ id: TimeRangePreset; label: string }> = [
    { id: 'all', label: copy.presetAll },
    { id: 'today', label: copy.presetToday },
    { id: 'this-week', label: copy.presetThisWeek },
    { id: '7d', label: copy.preset7d },
    { id: '14d', label: copy.preset14d },
    { id: '30d', label: copy.preset30d },
    { id: 'custom', label: copy.presetCustom },
  ];

  return (
    <div className="space-y-6">
      {/* Dashboard Time Range & Actions Toolbar */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Calendar className="w-3.5 h-3.5 text-[#C2410C]" />
            <span>{copy.timeRangeLabel}:</span>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onDateFilterChange({ ...dateFilter, preset: p.id })}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dateFilter.preset === p.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {dateFilter.preset === 'custom' && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                aria-label="Start date"
                value={dateFilter.startDate}
                onChange={(e) =>
                  onDateFilterChange({ ...dateFilter, startDate: e.target.value })
                }
                className="px-2.5 py-1 border border-slate-300 rounded-md text-xs font-mono bg-white focus:border-[#C2410C] focus:outline-none"
              />
              <span className="text-slate-400">–</span>
              <input
                type="date"
                aria-label="End date"
                value={dateFilter.endDate}
                onChange={(e) =>
                  onDateFilterChange({ ...dateFilter, endDate: e.target.value })
                }
                className="px-2.5 py-1 border border-slate-300 rounded-md text-xs font-mono bg-white focus:border-[#C2410C] focus:outline-none"
              />
            </div>
          )}

          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {activePeriodLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openTargetModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#C2410C]" />
            <span>{copy.configureTargets}</span>
          </button>

          <button
            type="button"
            disabled={isExportingExcel}
            onClick={onDownloadDashboardExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {isExportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>{isExportingExcel ? copy.exportingExcel : copy.downloadDashboardExcel}</span>
          </button>
        </div>
      </section>

      {/* Dedicated Automatic Target-Not-Met Notification Panel */}
      {stats.missedTargetCompanies.length > 0 && (
        <section
          role="alert"
          className="bg-red-50/70 border border-red-200 rounded-lg overflow-hidden"
        >
          <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-bold text-red-950">{copy.targetAlertTitle}</h3>
                <p className="text-xs text-red-800 mt-0.5">
                  <strong className="font-mono tabular-nums">
                    {stats.missedTargetCompanies.length}
                  </strong>{' '}
                  {copy.targetAlertDesc}{' '}
                  <strong className="font-semibold">{activePeriodLabel}</strong>{' '}
                  <span className="text-red-700 font-mono tabular-nums">
                    ({uiLang === 'id' ? 'akumulasi' : 'accumulated'} {periodDays}{' '}
                    {uiLang === 'id' ? 'hari' : 'days'})
                  </span>
                  .
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={openTargetModal}
                className="text-xs font-semibold text-red-800 hover:underline cursor-pointer whitespace-nowrap"
              >
                {copy.configureTargets}
              </button>
              <button
                type="button"
                onClick={() => setAlertExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-900 cursor-pointer whitespace-nowrap"
              >
                <span>
                  {alertExpanded
                    ? uiLang === 'id'
                      ? 'Sembunyikan'
                      : 'Collapse'
                    : uiLang === 'id'
                      ? 'Lihat Daftar'
                      : 'Show List'}
                </span>
                {alertExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {alertExpanded && (
            <div className="px-5 pb-4 pt-2 border-t border-red-200/70 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {stats.missedTargetCompanies.map((item) => (
                <div
                  key={item.name}
                  className="bg-white border border-red-200/80 rounded-md px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{item.name}</p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      {item.dailyTarget}/{uiLang === 'id' ? 'hr' : 'd'} · {item.weeklyTarget}/
                      {uiLang === 'id' ? 'mgg' : 'wk'}
                    </p>
                    <p className="text-[11px] text-red-700 font-medium mt-0.5">
                      {copy.targetShortfallPrefix}{' '}
                      <span className="font-mono tabular-nums font-bold">{item.shortfall}</span>{' '}
                      {uiLang === 'id' ? 'kartu' : 'cards'}
                    </p>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <span className="text-sm font-bold text-red-700">{item.actual}</span>
                    <span className="text-slate-400">/{item.periodTarget}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* KPI Metric Strip — flat single-elevation grid with clean dividers */}
      <section className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">{copy.kpiTotal}</p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {stats.total}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              / {stats.totalPeriodTarget} {uiLang === 'id' ? 'target' : 'goal'}
            </span>
          </div>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">{copy.kpiUnsafe}</p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#C2410C]">
              {stats.unsafe}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {stats.total > 0 ? Math.round((stats.unsafe / stats.total) * 100) : 0}%
            </span>
          </div>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">{copy.kpiSafe}</p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {stats.safe}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {stats.total > 0 ? Math.round((stats.safe / stats.total) * 100) : 0}%
            </span>
          </div>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">{copy.kpiOpen}</p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-red-700">
              {stats.open}
            </span>
            <span className="text-xs text-slate-500">
              · {stats.inProgress} {uiLang === 'id' ? 'proses' : 'in progress'}
            </span>
          </div>
        </div>

        <div className="p-5 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500 mb-1.5">{copy.kpiClosedRate}</p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {stats.closureRate}%
            </span>
            <span className="text-xs font-mono tabular-nums text-emerald-700">
              {stats.closed}/{stats.total} closed
            </span>
          </div>
        </div>
      </section>

      {/* Weekly AI Best HazOb Spotlight Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {topWinner && topWinnerRec && spotlightEval ? (
          <>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#C2410C]">
                <Award className="w-4 h-4 shrink-0" />
                <span>{copy.weeklyBestSectionTitle}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>
                  {(uiLang === 'id' ? spotlightEval.weekLabelId : spotlightEval.weekLabelEn) ||
                    spotlightEval.weekKey}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums font-bold">{topWinner.totalScore}/100</span>
              </div>
              <h3 className="text-base font-bold text-slate-900 truncate">
                {uiLang === 'id' ? topWinner.titleId : topWinner.titleEn}
              </h3>
              <p className="text-xs text-slate-600">
                <span className="font-semibold text-slate-800">{topWinnerRec.observerName}</span>
                {' · '}
                {topWinnerRec.jobTitle}
                {' · '}
                {topWinnerRec.company}
                {' · '}
                {topWinnerRec.category}
              </p>
            </div>
            <button
              onClick={() => onNavigate('best')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#C2410C] bg-orange-50 hover:bg-orange-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-center"
            >
              <span>{copy.navBestAi}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <Sparkles className="w-4 h-4 text-[#C2410C] shrink-0" />
                <span>{copy.weeklyBestSectionTitle}</span>
                {weekBuckets[0] && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="text-slate-500 font-normal">
                      {uiLang === 'id' ? weekBuckets[0].labelId : weekBuckets[0].labelEn}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-slate-600 max-w-2xl">{copy.bestSubtitle}</p>
            </div>
            <button
              onClick={() => onRunWeeklyBestEval(latestWeekKey)}
              disabled={isEvaluatingBest}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-center"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isEvaluatingBest ? copy.evaluating : copy.evaluateSelectedWeek}</span>
            </button>
          </>
        )}
      </section>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Observation Category (myosh) */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-sm font-bold text-slate-900">{copy.chartCategory}</h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {stats.categoryData.length} {uiLang === 'id' ? 'kategori aktif' : 'active categories'}
            </span>
          </div>
          {stats.categoryData.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center text-xs text-slate-500">
              {uiLang === 'id'
                ? 'Tidak ada data pada selang waktu ini.'
                : 'No observations in this time range.'}
            </div>
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.categoryData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={136}
                    tick={{ fontSize: 11.5, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#F8FAFC' }}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]} barSize={18}>
                    {stats.categoryData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={
                          entry.name === 'Safe Observation'
                            ? '#15803D'
                            : idx === 0
                              ? '#C2410C'
                              : idx === 1
                                ? '#EA580C'
                                : '#475569'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Daily Trend Area Chart */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-sm font-bold text-slate-900">{copy.chartTrend}</h3>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#C2410C]" />
                Unsafe
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-700" />
                Safe
              </span>
            </div>
          </div>
          {stats.trendData.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center text-xs text-slate-500">
              {uiLang === 'id'
                ? 'Tidak ada data pada selang waktu ini.'
                : 'No observations in this time range.'}
            </div>
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={stats.trendData}
                  margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id="unsafeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#C2410C" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#C2410C" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="safeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#15803D" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#15803D" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="Unsafe"
                    stroke="#C2410C"
                    strokeWidth={2}
                    fill="url(#unsafeGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="Safe"
                    stroke="#15803D"
                    strokeWidth={2}
                    fill="url(#safeGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Secondary Analytics Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Participation & Daily/Weekly Accumulated Target by Company */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">{copy.chartCompany}</h3>
              <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                {uiLang === 'id' ? 'Total Target Rig 20:' : 'Rig 20 Total Target:'}{' '}
                <strong className="text-slate-800">{stats.totalDailyTarget}/hr</strong> ·{' '}
                <strong className="text-slate-800">{stats.totalWeeklyTarget}/mgg</strong> ·{' '}
                {uiLang === 'id' ? 'Periode' : 'Period'} ({periodDays}h):{' '}
                <strong className="text-[#C2410C]">{stats.totalPeriodTarget}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={openTargetModal}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C] hover:underline cursor-pointer whitespace-nowrap"
            >
              <Target className="w-3.5 h-3.5" />
              <span>{copy.configureTargets}</span>
            </button>
          </div>

          <div className="space-y-3.5 max-h-[340px] overflow-y-auto pr-1 flex-1">
            {stats.companyTargetStats.map((item) => {
              const barColor =
                item.periodTarget > 0
                  ? item.achieved
                    ? 'bg-emerald-600'
                    : 'bg-red-600'
                  : 'bg-slate-700';

              return (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 truncate block">
                        {item.name}
                      </span>
                      {item.dailyTarget > 0 && (
                        <span className="text-[10.5px] text-slate-500 font-mono tabular-nums">
                          {item.dailyTarget}/{uiLang === 'id' ? 'hari' : 'day'} ·{' '}
                          {item.weeklyTarget}/{uiLang === 'id' ? 'minggu' : 'week'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.periodTarget > 0 ? (
                        <>
                          <span
                            className={`text-[11px] font-semibold ${
                              item.achieved ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {item.achieved
                              ? copy.targetAchieved
                              : `${copy.targetShortfallPrefix} ${item.shortfall}`}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 font-semibold">
                            {item.actual}/{item.periodTarget}
                          </span>
                        </>
                      ) : (
                        <span className="font-mono tabular-nums text-slate-600">
                          {item.actual} {uiLang === 'id' ? 'kartu' : 'cards'}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-xs overflow-hidden">
                    <div
                      className={`h-full rounded-xs transition-all duration-300 ${barColor}`}
                      style={{
                        width: `${
                          item.periodTarget > 0
                            ? Math.min(100, Math.round((item.actual / item.periodTarget) * 100))
                            : Math.min(
                                100,
                                Math.round(
                                  (item.actual /
                                    Math.max(
                                      ...stats.companyTargetStats.map((c) => c.actual),
                                      1
                                    )) *
                                    100
                                )
                              )
                        }%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Finding Status Donut + Summary */}
        <section className="xl:col-span-3 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <h3 className="text-sm font-bold text-slate-900 mb-2">{copy.chartStatus}</h3>
          <div className="h-[180px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.statusData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={2}
                >
                  {stats.statusData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="divide-y divide-slate-100 text-xs mt-2">
            <div className="py-2 flex items-center justify-between">
              <span className="text-emerald-700 font-medium inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Closed
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {stats.closed}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-amber-700 font-medium">In Progress</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {stats.inProgress}
              </span>
            </div>
            <div className="py-2 flex items-center justify-between">
              <span className="text-red-700 font-medium inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                Open
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {stats.open}
              </span>
            </div>
          </div>
        </section>

        {/* Top Observed Locations */}
        <section className="xl:col-span-3 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">{copy.chartTopLocations}</h3>
            <button
              onClick={() => onNavigate('recap')}
              className="text-xs font-medium text-[#C2410C] hover:underline cursor-pointer whitespace-nowrap"
            >
              {copy.navRecap} →
            </button>
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {stats.topLocations.map((loc) => (
              <div
                key={loc.location}
                className="py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-slate-800 font-medium truncate">{loc.location}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                  <span className="text-slate-900 font-semibold">{loc.total}</span>
                  {loc.open > 0 && <span className="text-red-700">· {loc.open} open</span>}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Daily Target & Weekly Accumulation Configuration Modal */}
      {showTargetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">{copy.targetModalTitle}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{copy.targetModalDesc}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowTargetModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTargets} className="flex-1 flex flex-col overflow-hidden">
              <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono tabular-nums text-slate-700">
                  {uiLang === 'id' ? 'Total Rig 20:' : 'Rig 20 Total:'}{' '}
                  <strong className="text-slate-900">{draftDailySum}</strong>/
                  {uiLang === 'id' ? 'hari' : 'day'} ·{' '}
                  <strong className="text-[#C2410C]">{draftDailySum * 7}</strong>/
                  {uiLang === 'id' ? 'minggu' : 'week'}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const uniform: CompanyTargets = {};
                      allEditableCompanies.forEach((c) => {
                        uniform[c] = c === 'Silver City Drilling' ? 24 : 2;
                      });
                      setDraftTargets(uniform);
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                  >
                    {uiLang === 'id' ? 'SCD 24 / Lainnya 2' : 'SCD 24 / Others 2'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftTargets({ ...DEFAULT_COMPANY_TARGETS })}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                  >
                    {uiLang === 'id' ? 'Reset Default' : 'Reset Defaults'}
                  </button>
                </div>
              </div>

              <div className="p-6 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="pb-2.5 pr-3">{copy.colCompany}</th>
                      <th className="pb-2.5 px-3 text-right w-32">{copy.dailyTargetCol}</th>
                      <th className="pb-2.5 pl-3 text-right w-40">{copy.weeklyAccumCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allEditableCompanies.map((company) => {
                      const daily = draftTargets[company] ?? 0;
                      const weekly = daily * 7;
                      return (
                        <tr key={company}>
                          <td className="py-2 pr-3 font-medium text-slate-800">{company}</td>
                          <td className="py-2 px-3 text-right">
                            <input
                              aria-label={`Daily target for ${company}`}
                              type="number"
                              min={0}
                              max={500}
                              value={daily}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                setDraftTargets((prev) => ({ ...prev, [company]: val }));
                              }}
                              className="w-24 px-2.5 py-1.5 text-right font-mono tabular-nums border border-slate-300 rounded-md text-slate-900 focus:border-[#C2410C] focus:outline-none"
                            />
                          </td>
                          <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold text-slate-700">
                            {weekly > 0 ? (
                              <span>
                                {weekly}{' '}
                                <span className="text-[11px] font-normal text-slate-400">
                                  /{uiLang === 'id' ? 'mgg' : 'wk'}
                                </span>
                              </span>
                            ) : (
                              <span className="text-slate-400 font-normal">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowTargetModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  {copy.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg cursor-pointer"
                >
                  {copy.saveTargets}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
