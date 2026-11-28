import React, { useMemo } from 'react';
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
  ArrowRight,
  Award,
  CheckCircle2,
  FileSpreadsheet,
  Inbox,
  MapPin,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  BestHazobEvaluation,
  ContentLanguage,
  HazobRecord,
  UiLanguage,
} from '../types/hazob';
import { t } from '../utils/i18n';
import { getDisplayFields } from '../utils/exportReports';

interface AnalyticsDashboardProps {
  records: HazobRecord[];
  bestEval: BestHazobEvaluation | null;
  uiLang: UiLanguage;
  contentLang: ContentLanguage;
  onNavigate: (tab: 'overview' | 'import' | 'recap' | 'best') => void;
  onLoadSample: () => void;
  onRunBestEval: () => void;
  isEvaluatingBest: boolean;
}

function parseDateSortKey(ddmmyyyy: string): number {
  const parts = ddmmyyyy.split('/');
  if (parts.length !== 3) return 0;
  const [d, m, y] = parts.map(Number);
  return new Date(y, m - 1, d).getTime() || 0;
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  records,
  bestEval,
  uiLang,
  contentLang,
  onNavigate,
  onLoadSample,
  onRunBestEval,
  isEvaluatingBest,
}) => {
  const copy = t(uiLang);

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

    // Company participation
    const compCount = new Map<string, number>();
    records.forEach((r) => {
      compCount.set(r.company, (compCount.get(r.company) || 0) + 1);
    });
    const companyData = Array.from(compCount.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    // Daily trend
    const dateMap = new Map<string, { date: string; sortKey: number; Safe: number; Unsafe: number; Total: number }>();
    records.forEach((r) => {
      const existing = dateMap.get(r.date) || {
        date: r.date.slice(0, 5), // dd/MM
        sortKey: parseDateSortKey(r.date),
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

    const safeUnsafeData = [
      { name: 'Unsafe', value: unsafe, color: '#C2410C' },
      { name: 'Safe', value: safe, color: '#15803D' },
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
      companyData,
      trendData,
      topLocations,
      statusData,
      safeUnsafeData,
    };
  }, [records, contentLang]);

  if (records.length === 0) {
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

  const topWinner = bestEval?.winners?.[0];
  const topWinnerRec = topWinner ? records.find((r) => r.id === topWinner.recordId) : null;

  return (
    <div className="space-y-6">
      {/* KPI Metric Strip — flat single-elevation grid with clean dividers */}
      <section className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">{copy.kpiTotal}</p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {stats.total}
            </span>
            <span className="text-xs text-slate-500">
              {stats.activeCompanies} {uiLang === 'id' ? 'perusahaan' : 'companies'}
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

      {/* AI Best HazOb Spotlight Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {topWinner && topWinnerRec ? (
          <>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-medium text-[#C2410C]">
                <Award className="w-4 h-4 shrink-0" />
                <span>{copy.winnerBadge1}</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono tabular-nums">{topWinner.totalScore}/100</span>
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
                <span>{copy.bestTitle}</span>
              </div>
              <p className="text-xs text-slate-600 max-w-2xl">{copy.bestSubtitle}</p>
            </div>
            <button
              onClick={onRunBestEval}
              disabled={isEvaluatingBest}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-center"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isEvaluatingBest ? copy.evaluating : copy.runEvaluation}</span>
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
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.trendData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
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
        </section>
      </div>

      {/* Secondary Analytics Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Participation by Company */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-sm font-bold text-slate-900">{copy.chartCompany}</h3>
            <span className="text-xs text-slate-500">Top {stats.companyData.length}</span>
          </div>
          <div className="space-y-3">
            {stats.companyData.map((item) => {
              const pct = Math.round((item.count / Math.max(stats.companyData[0]?.count || 1, 1)) * 100);
              return (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 truncate pr-3">{item.name}</span>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
                      {item.count} {uiLang === 'id' ? 'kartu' : 'cards'}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-xs overflow-hidden">
                    <div
                      className="h-full bg-slate-800 rounded-xs transition-all duration-300"
                      style={{ width: `${pct}%` }}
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
        <section className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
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
                className="py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-slate-800 font-medium truncate">{loc.location}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                  <span className="text-slate-900 font-semibold">{loc.total}</span>
                  {loc.open > 0 && (
                    <span className="text-red-700">· {loc.open} open</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="pt-4 mt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {uiLang === 'id'
                ? 'Seret file .msg/.eml Outlook kapan saja ke layar'
                : 'Drag Outlook .msg/.eml files anywhere anytime'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
