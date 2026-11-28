import React, { useMemo, useState } from 'react';
import {
  Eye,
  Languages,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  HAZOB_CATEGORIES,
  HAZOB_COMPANIES,
  type ContentLanguage,
  type FindingStatus,
  type HazobCategory,
  type HazobRecord,
  type ObservationType,
  type UiLanguage,
} from '../types/hazob';
import { t } from '../utils/i18n';
import { getDisplayFields } from '../utils/exportReports';

interface HazobRecapTableProps {
  records: HazobRecord[];
  uiLang: UiLanguage;
  contentLang: ContentLanguage;
  onContentLangChange: (lang: ContentLanguage) => void;
  onUpdateStatus: (id: string, status: FindingStatus) => void;
  onDeleteRecord: (id: string) => void;
  onAddManualRecord: (record: Omit<HazobRecord, 'id' | 'importedAt'>) => void;
  onTranslateRecords: (ids: string[], targetLang: 'en' | 'id') => Promise<void>;
  isTranslating: boolean;
  onClearAll: () => void;
  selectedRecordId: string | null;
  onSelectRecord: (id: string | null) => void;
}

export const HazobRecapTable: React.FC<HazobRecapTableProps> = ({
  records,
  uiLang,
  contentLang,
  onContentLangChange,
  onUpdateStatus,
  onDeleteRecord,
  onAddManualRecord,
  onTranslateRecords,
  isTranslating,
  onClearAll,
  selectedRecordId,
  onSelectRecord,
}) => {
  const copy = t(uiLang);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | ObservationType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | FindingStatus>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);

  // Manual entry form state
  const [formState, setFormState] = useState({
    date: new Date().toLocaleDateString('en-GB'),
    time: new Date().toTimeString().slice(0, 5),
    observerName: '',
    jobTitle: '',
    observationType: 'Unsafe' as ObservationType,
    company: 'Silver City Drilling',
    location: '',
    hazardDescription: '',
    actionsTaken: '',
    furtherActions: '',
    category: 'Housekeeping' as HazobCategory,
    status: 'Open' as FindingStatus,
  });

  const companiesInData = useMemo(() => {
    const set = new Set<string>(records.map((r) => r.company));
    return Array.from(set).sort();
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (typeFilter !== 'ALL' && r.observationType !== typeFilter) return false;
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (companyFilter !== 'ALL' && r.company !== companyFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (q) {
        const display = getDisplayFields(r, contentLang);
        const haystack = [
          r.observerName,
          r.jobTitle,
          r.company,
          r.category,
          r.location,
          r.hazardDescription,
          r.actionsTaken,
          r.furtherActions,
          display.location,
          display.hazardDescription,
          display.actionsTaken,
          display.furtherActions,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [records, search, typeFilter, categoryFilter, companyFilter, statusFilter, contentLang]);

  const selectedRecord = useMemo(
    () => records.find((r) => r.id === selectedRecordId) || null,
    [records, selectedRecordId]
  );

  const handleBulkTranslate = async (target: 'en' | 'id') => {
    const idsToTranslate = filteredRecords.map((r) => r.id);
    if (idsToTranslate.length === 0) return;
    await onTranslateRecords(idsToTranslate, target);
    onContentLangChange(target);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.observerName.trim() || !formState.location.trim() || !formState.hazardDescription.trim()) {
      return;
    }
    onAddManualRecord({
      ...formState,
      sourceFile: 'Manual Entry',
    });
    setShowAddModal(false);
    setFormState({
      date: new Date().toLocaleDateString('en-GB'),
      time: new Date().toTimeString().slice(0, 5),
      observerName: '',
      jobTitle: '',
      observationType: 'Unsafe',
      company: 'Silver City Drilling',
      location: '',
      hazardDescription: '',
      actionsTaken: '',
      furtherActions: '',
      category: 'Housekeeping',
      status: 'Open',
    });
  };

  return (
    <div className="space-y-5">
      {/* Header + Translation & Add Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{copy.recapTitle}</h2>
          <p className="text-sm text-slate-600 mt-1">{copy.recapSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Segmented Content Language Switcher */}
          <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-lg text-xs">
            {(['original', 'id', 'en'] as ContentLanguage[]).map((lng) => (
              <button
                key={lng}
                type="button"
                onClick={() => onContentLangChange(lng)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  contentLang === lng
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lng === 'original'
                  ? copy.langOriginal
                  : lng === 'id'
                    ? 'ID'
                    : 'EN'}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isTranslating || filteredRecords.length === 0}
            onClick={() => handleBulkTranslate('en')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {isTranslating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C2410C]" />
            ) : (
              <Languages className="w-3.5 h-3.5 text-[#C2410C]" />
            )}
            <span>{isTranslating ? copy.translating : copy.translateAllToEn}</span>
          </button>

          <button
            type="button"
            disabled={isTranslating || filteredRecords.length === 0}
            onClick={() => handleBulkTranslate('id')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Languages className="w-3.5 h-3.5 text-slate-600" />
            <span>{copy.translateAllToId}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{copy.addManualBtn}</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={copy.searchPlaceholder}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#C2410C] focus:outline-none"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'ALL' | ObservationType)}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:border-[#C2410C] focus:outline-none cursor-pointer"
        >
          <option value="ALL">{copy.filterAllTypes}</option>
          <option value="Unsafe">Unsafe</option>
          <option value="Safe">Safe</option>
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:border-[#C2410C] focus:outline-none cursor-pointer"
        >
          <option value="ALL">{copy.filterAllCategories}</option>
          {HAZOB_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={companyFilter}
          onChange={(e) => setCompanyFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:border-[#C2410C] focus:outline-none cursor-pointer max-w-[180px]"
        >
          <option value="ALL">{copy.filterAllCompanies}</option>
          {companiesInData.map((comp) => (
            <option key={comp} value={comp}>
              {comp}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | FindingStatus)}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-700 focus:border-[#C2410C] focus:outline-none cursor-pointer"
        >
          <option value="ALL">{copy.filterAllStatus}</option>
          <option value="Open">Open</option>
          <option value="In Progress">In Progress</option>
          <option value="Closed">Closed</option>
        </select>

        {records.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs text-slate-500 hover:text-red-700 px-2 py-1.5 cursor-pointer whitespace-nowrap ml-auto"
          >
            {copy.clearAllBtn}
          </button>
        )}
      </div>

      {/* Count Line */}
      <div className="flex items-center justify-between text-xs text-slate-500 px-0.5">
        <span>
          {copy.showingRecords}{' '}
          <strong className="font-mono tabular-nums text-slate-900">{filteredRecords.length}</strong>{' '}
          {copy.ofRecords}{' '}
          <strong className="font-mono tabular-nums text-slate-900">{records.length}</strong>{' '}
          {copy.recordsUnit}
        </span>
        {contentLang !== 'original' && (
          <span className="text-[#C2410C] font-medium">
            {uiLang === 'id'
              ? `Menampilkan teks terjemahan (${contentLang.toUpperCase()}) bila tersedia`
              : `Displaying translated text (${contentLang.toUpperCase()}) where available`}
          </span>
        )}
      </div>

      {/* High-Density Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1160px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-3.5 w-[104px] whitespace-nowrap">{copy.colDateTime}</th>
                <th className="py-3 px-3.5 w-[155px] whitespace-nowrap">{copy.colObserver}</th>
                <th className="py-3 px-3.5 w-[150px] whitespace-nowrap">{copy.colCompany}</th>
                <th className="py-3 px-3.5 w-[80px] whitespace-nowrap">{copy.colType}</th>
                <th className="py-3 px-3.5 w-[145px] whitespace-nowrap">{copy.colCategory}</th>
                <th className="py-3 px-3.5 w-[150px] whitespace-nowrap">{copy.colLocation}</th>
                <th className="py-3 px-3.5 min-w-[230px]">{copy.colHazard}</th>
                <th className="py-3 px-3.5 min-w-[200px]">{copy.colActionTaken}</th>
                <th className="py-3 px-3.5 w-[124px] whitespace-nowrap">{copy.colStatus}</th>
                <th className="py-3 px-3.5 w-[72px] text-right whitespace-nowrap">{copy.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-500">
                    {uiLang === 'id'
                      ? 'Tidak ada kartu HazOb yang cocok dengan filter saat ini.'
                      : 'No HazOb cards match the current filters.'}
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const f = getDisplayFields(rec, contentLang);
                  const hasTargetTrans =
                    contentLang !== 'original' && Boolean(rec.translations?.[contentLang]);
                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/80 transition-colors align-top"
                    >
                      <td className="py-3 px-3.5 font-mono tabular-nums text-[11.5px] text-slate-700 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{rec.date}</div>
                        <div className="text-slate-500">{rec.time}</div>
                      </td>

                      <td className="py-3 px-3.5">
                        <div className="font-semibold text-slate-900">{rec.observerName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{rec.jobTitle}</div>
                      </td>

                      <td className="py-3 px-3.5 text-slate-700 font-medium">{rec.company}</td>

                      <td className="py-3 px-3.5 whitespace-nowrap font-semibold">
                        <span
                          className={
                            rec.observationType === 'Unsafe'
                              ? 'text-[#C2410C]'
                              : 'text-emerald-700'
                          }
                        >
                          {rec.observationType}
                        </span>
                      </td>

                      <td className="py-3 px-3.5 text-slate-800 font-medium">{rec.category}</td>

                      <td className="py-3 px-3.5 text-slate-700">{f.location}</td>

                      <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                        <p className="line-clamp-3">{f.hazardDescription}</p>
                        {hasTargetTrans && (
                          <span className="text-[10.5px] text-slate-400 block mt-1">
                            {contentLang.toUpperCase()} translated
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3.5 text-slate-600 leading-relaxed">
                        <p className="line-clamp-3">{f.actionsTaken}</p>
                      </td>

                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <select
                          aria-label={`Status for ${rec.observerName}`}
                          value={rec.status}
                          onChange={(e) =>
                            onUpdateStatus(rec.id, e.target.value as FindingStatus)
                          }
                          className={`text-xs font-semibold bg-transparent border border-slate-200 rounded-md px-2 py-1 cursor-pointer focus:border-[#C2410C] focus:outline-none ${
                            rec.status === 'Closed'
                              ? 'text-emerald-700'
                              : rec.status === 'In Progress'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          <option value="Open" className="text-slate-900">
                            Open
                          </option>
                          <option value="In Progress" className="text-slate-900">
                            In Progress
                          </option>
                          <option value="Closed" className="text-slate-900">
                            Closed
                          </option>
                        </select>
                      </td>

                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSelectRecord(rec.id)}
                            title={copy.detailTitle}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRecord(rec.id)}
                            title={copy.deleteRecord}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Detail Slide-Over Drawer */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30">
          <div className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">{copy.detailTitle}</h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                  {selectedRecord.date} · {selectedRecord.time} · {selectedRecord.category}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectRecord(null)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm">
              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-4 pb-4 border-b border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block mb-0.5">{copy.colObserver}</span>
                  <span className="font-semibold text-slate-900">
                    {selectedRecord.observerName}
                  </span>
                  <span className="text-slate-500 block">{selectedRecord.jobTitle}</span>
                </div>
                <div>
                  <span className="text-slate-500 block mb-0.5">{copy.colCompany}</span>
                  <span className="font-semibold text-slate-900">{selectedRecord.company}</span>
                </div>
                <div>
                  <span className="text-slate-500 block mb-0.5">{copy.colType} / {copy.colCategory}</span>
                  <span
                    className={`font-semibold ${
                      selectedRecord.observationType === 'Unsafe'
                        ? 'text-[#C2410C]'
                        : 'text-emerald-700'
                    }`}
                  >
                    {selectedRecord.observationType}
                  </span>
                  {' · '}
                  <span className="text-slate-800">{selectedRecord.category}</span>
                </div>
                <div>
                  <span className="text-slate-500 block mb-0.5">{copy.colStatus}</span>
                  <select
                    value={selectedRecord.status}
                    onChange={(e) =>
                      onUpdateStatus(selectedRecord.id, e.target.value as FindingStatus)
                    }
                    className="text-xs font-semibold border border-slate-300 rounded-md px-2 py-1 bg-white cursor-pointer"
                  >
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>
              </div>

              {/* Per-Row AI Translation Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                  <Languages className="w-4 h-4 text-[#C2410C]" />
                  AI Translate
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isTranslating}
                    onClick={async () => {
                      await onTranslateRecords([selectedRecord.id], 'en');
                      onContentLangChange('en');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    {isTranslating ? copy.translating : copy.translateRowEn}
                  </button>
                  <button
                    type="button"
                    disabled={isTranslating}
                    onClick={async () => {
                      await onTranslateRecords([selectedRecord.id], 'id');
                      onContentLangChange('id');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    {copy.translateRowId}
                  </button>
                </div>
              </div>

              {/* Main Text Fields */}
              {(() => {
                const active = getDisplayFields(selectedRecord, contentLang);
                const hasEn = selectedRecord.translations?.en;
                const hasId = selectedRecord.translations?.id;
                return (
                  <div className="space-y-4">
                    <div>
                      <p className="text-xs font-semibold text-slate-500 mb-1">{copy.colLocation}</p>
                      <p className="text-sm font-medium text-slate-900">{active.location}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-500 mb-1">{copy.colHazard}</p>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {active.hazardDescription}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-500 mb-1">
                        {copy.colActionTaken}
                      </p>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {active.actionsTaken}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-500 mb-1">
                        {copy.colFurtherAction}
                      </p>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {active.furtherActions}
                      </p>
                    </div>

                    {contentLang !== 'original' && (hasEn || hasId) && (
                      <div className="pt-4 border-t border-slate-200 space-y-2">
                        <p className="text-xs font-semibold text-slate-500">
                          {uiLang === 'id' ? 'Teks Asli (Original)' : 'Original Source Text'}
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          <strong>{copy.colLocation}:</strong> {selectedRecord.location}
                        </p>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          <strong>{copy.colHazard}:</strong> {selectedRecord.hazardDescription}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {selectedRecord.sourceFile && (
                <div className="pt-4 border-t border-slate-200 text-xs text-slate-500">
                  {copy.sourceFileLabel}:{' '}
                  <span className="font-mono text-slate-700">{selectedRecord.sourceFile}</span>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  onDeleteRecord(selectedRecord.id);
                  onSelectRecord(null);
                }}
                className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
              >
                {copy.deleteRecord}
              </button>
              <button
                type="button"
                onClick={() => onSelectRecord(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                {copy.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Entry Modal matching SCD Rig 20 Microsoft Form */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {uiLang === 'id' ? 'Tambah Kartu HazOb Manual (Rig 20)' : 'Add HazOb Card Manually (Rig 20)'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleManualSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">1. Tgl / Date *</label>
                  <input
                    required
                    type="text"
                    value={formState.date}
                    onChange={(e) => setFormState({ ...formState, date: e.target.value })}
                    placeholder="dd/MM/yyyy"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">2. Jam / Time (HH:MM)</label>
                  <input
                    type="text"
                    value={formState.time}
                    onChange={(e) => setFormState({ ...formState, time: e.target.value })}
                    placeholder="08:30"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">3. Nama / Name *</label>
                  <input
                    required
                    type="text"
                    value={formState.observerName}
                    onChange={(e) => setFormState({ ...formState, observerName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">4. Jabatan / Job Title</label>
                  <input
                    type="text"
                    value={formState.jobTitle}
                    onChange={(e) => setFormState({ ...formState, jobTitle: e.target.value })}
                    placeholder="Floorman / HSE Officer / Mechanic"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">5. Jenis Observasi *</label>
                  <select
                    value={formState.observationType}
                    onChange={(e) =>
                      setFormState({ ...formState, observationType: e.target.value as ObservationType })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Unsafe">Unsafe</option>
                    <option value="Safe">Safe</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">6. Perusahaan / Company *</label>
                  <select
                    value={formState.company}
                    onChange={(e) => setFormState({ ...formState, company: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    {HAZOB_COMPANIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">7. Lokasi / Location *</label>
                  <input
                    required
                    type="text"
                    value={formState.location}
                    onChange={(e) => setFormState({ ...formState, location: e.target.value })}
                    placeholder="Rig Floor, Shaker House, Pipe Rack..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">11. Kategori Bahaya (myosh) *</label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState({ ...formState, category: e.target.value as HazobCategory })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    {HAZOB_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  8. Deskripsi bahaya atau perilaku bahaya *
                </label>
                <textarea
                  required
                  rows={3}
                  value={formState.hazardDescription}
                  onChange={(e) => setFormState({ ...formState, hazardDescription: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  9. Apa yang anda telah lakukan untuk itu
                </label>
                <textarea
                  rows={2}
                  value={formState.actionsTaken}
                  onChange={(e) => setFormState({ ...formState, actionsTaken: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    10. Hal apa lagi yang harus dilakukan
                  </label>
                  <input
                    type="text"
                    value={formState.furtherActions}
                    onChange={(e) => setFormState({ ...formState, furtherActions: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status Temuan</label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState({ ...formState, status: e.target.value as FindingStatus })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  {copy.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg cursor-pointer"
                >
                  {copy.saveRecord}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
