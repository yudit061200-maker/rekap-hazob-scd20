import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileText,
  Loader2,
  Mail,
  Upload,
} from 'lucide-react';
import type { ImportQueueItem, UiLanguage } from '../types/hazob';
import { t } from '../utils/i18n';
import { downloadSampleOutlookEmlFiles } from '../utils/outlookParser';

interface OutlookImportViewProps {
  uiLang: UiLanguage;
  useAiExtraction: boolean;
  onToggleAiExtraction: (val: boolean) => void;
  onFilesSelected: (files: FileList | File[]) => void;
  onDataTransferDrop: (dataTransfer: DataTransfer) => void;
  onPasteExtract: (rawText: string) => Promise<void>;
  importQueue: ImportQueueItem[];
  isImporting: boolean;
  onLoadSample: () => void;
}

export const OutlookImportView: React.FC<OutlookImportViewProps> = ({
  uiLang,
  useAiExtraction,
  onToggleAiExtraction,
  onFilesSelected,
  onDataTransferDrop,
  onPasteExtract,
  importQueue,
  isImporting,
  onLoadSample,
}) => {
  const copy = t(uiLang);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [pastedText, setPastedText] = useState('');

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    onDataTransferDrop(e.dataTransfer);
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pastedText.trim()) return;
    await onPasteExtract(pastedText.trim());
    setPastedText('');
  };

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{copy.importTitle}</h2>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">{copy.importSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={downloadSampleOutlookEmlFiles}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#C2410C]" />
            <span>{copy.sampleEmlBtn}</span>
          </button>
          <button
            type="button"
            onClick={onLoadSample}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{copy.loadSampleBtn}</span>
          </button>
        </div>
      </div>

      {/* Main 2-column Split: Dropzone + Paste Outlook Email */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Outlook Drag & Drop Zone */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex-1 min-h-[260px] rounded-lg border-2 border-dashed transition-colors flex flex-col items-center justify-center text-center p-8 cursor-pointer ${
              isDraggingOver
                ? 'border-[#C2410C] bg-orange-50/70'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".msg,.eml,.html,.htm,.txt,.xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onFilesSelected(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 text-[#C2410C] flex items-center justify-center mb-4">
              {isImporting ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Mail className="w-6 h-6" />
              )}
            </div>

            <h3 className="text-base font-bold text-slate-900 mb-1.5">{copy.dropTitle}</h3>
            <p className="text-xs text-slate-600 max-w-md mb-5 leading-relaxed">
              {copy.dropSubtitle}
            </p>

            <span className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>{copy.browseFiles}</span>
            </span>

            <p className="text-[11px] text-slate-500 mt-4 font-mono">
              .msg (Outlook) · .eml · .html · .txt · .xlsx · .csv
            </p>
          </div>

          {/* Extraction Mode Toggle */}
          <div className="mt-5 pt-4 border-t border-slate-200 flex items-start justify-between gap-4">
            <div>
              <label
                htmlFor="ai-extract-toggle"
                className="text-xs font-semibold text-slate-900 cursor-pointer block"
              >
                {copy.aiExtractToggle}
              </label>
              <p className="text-xs text-slate-500 mt-0.5">{copy.aiExtractHint}</p>
            </div>
            <button
              id="ai-extract-toggle"
              type="button"
              role="switch"
              aria-checked={useAiExtraction}
              onClick={() => onToggleAiExtraction(!useAiExtraction)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                useAiExtraction ? 'bg-[#C2410C]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform mt-0.5 ${
                  useAiExtraction ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </section>

        {/* Paste Outlook Email Body */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <ClipboardPaste className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">{copy.pasteTabLabel}</h3>
          </div>
          <form onSubmit={handlePasteSubmit} className="flex-1 flex flex-col">
            <textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder={copy.pastePlaceholder}
              rows={9}
              className="flex-1 w-full rounded-lg border border-slate-300 bg-slate-50/40 px-3.5 py-3 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#C2410C] focus:outline-none resize-none leading-relaxed"
            />
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500">{copy.sampleEmlHint}</p>
              <button
                type="submit"
                disabled={!pastedText.trim() || isImporting}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copy.pasteAction}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Outlook Drag & Drop Workflow Guide */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
        <div>
          <p className="font-bold text-slate-900 mb-1">
            {uiLang === 'id'
              ? '01. Outlook Desktop (Windows Classic)'
              : '01. Classic Outlook Desktop (Windows)'}
          </p>
          <p className="text-slate-600 leading-relaxed">
            {uiLang === 'id'
              ? 'Browser memblokir seret virtual langsung dari daftar inbox Outlook Classic. Tarik 1 atau banyak email ke Desktop/Folder dulu (jadi file .msg), lalu drag & drop file .msg atau foldernya ke sini.'
              : 'Browsers block direct OLE virtual drags from Classic Outlook inbox lists. Drag emails to your Desktop or a folder first (creating .msg files), then drag those .msg files or the folder here.'}
          </p>
        </div>
        <div>
          <p className="font-bold text-slate-900 mb-1">
            {uiLang === 'id'
              ? '02. New Outlook / Outlook Web / Mac'
              : '02. New Outlook / Outlook Web / Mac'}
          </p>
          <p className="text-slate-600 leading-relaxed">
            {uiLang === 'id'
              ? 'Pilih Save / Download (.eml) atau seret file .eml / .msg / .html langsung ke kotak impor. Mendukung unggah banyak email sekaligus.'
              : 'Save/download emails as .eml or drag .eml / .msg / .html files directly onto the dropzone. Batch multi-file drops are supported.'}
          </p>
        </div>
        <div>
          <p className="font-bold text-slate-900 mb-1">
            {uiLang === 'id'
              ? '03. Pintasan Cepat Ctrl+C → Ctrl+V'
              : '03. Instant Ctrl+C → Ctrl+V Shortcut'}
          </p>
          <p className="text-slate-600 leading-relaxed">
            {uiLang === 'id'
              ? 'Buka email di Outlook, tekan Ctrl+A lalu Ctrl+C, kemudian tekan Ctrl+V langsung di halaman ini untuk ekstraksi otomatis tanpa menyimpan file.'
              : 'Open an email in Outlook, press Ctrl+A then Ctrl+C, and press Ctrl+V anywhere on this page for instant extraction without saving a file.'}
          </p>
        </div>
      </section>

      {/* Mapped Columns Reference matching SCD Rig 20 HazObs Microsoft Form */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <h3 className="text-xs font-bold text-slate-900 mb-3">
          {uiLang === 'id'
            ? 'Kolom Otomatis yang Diekstrak dari Email SCD Rig 20 HazObs'
            : 'Auto-Extracted Fields from SCD Rig 20 HazObs Outlook Emails'}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-y-2.5 gap-x-4 text-xs text-slate-600">
          <span>1. Tgl / Date</span>
          <span>2. Jam / Time</span>
          <span>3. Nama / Name</span>
          <span>4. Jabatan / Job Title</span>
          <span>5. Safe / Unsafe</span>
          <span>6. Perusahaan / Company</span>
          <span>7. Lokasi / Location</span>
          <span>8. Deskripsi Bahaya</span>
          <span>9. Tindakan Langsung</span>
          <span>10. Tindakan Lanjutan</span>
          <span>11. Kategori (myosh)</span>
          <span className="font-semibold text-[#C2410C]">12. Status Temuan</span>
        </div>
      </section>

      {/* Import Queue Table */}
      {importQueue.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">{copy.queueTitle}</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {importQueue.length} {uiLang === 'id' ? 'berkas' : 'items'}
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {importQueue.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">{item.filename}</p>
                    <p className="text-[11px] text-slate-500">
                      <span className="uppercase font-mono">{item.fileType}</span>
                      {item.message ? ` · ${item.message}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.status === 'parsing' && (
                    <span className="inline-flex items-center gap-1.5 text-slate-600">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {copy.statusParsing}
                    </span>
                  )}
                  {item.status === 'ai-extracting' && (
                    <span className="inline-flex items-center gap-1.5 text-[#C2410C] font-medium">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {copy.statusAiExtracting}
                    </span>
                  )}
                  {item.status === 'done' && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium font-mono tabular-nums">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      +{item.recordsAdded} {copy.recordsAdded}
                    </span>
                  )}
                  {item.status === 'error' && (
                    <span className="inline-flex items-center gap-1.5 text-red-700 font-medium">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {copy.statusError}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
