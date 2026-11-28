import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Inbox,
  Loader2,
  Mail,
  Menu,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_TARGETS,
  type CompanyTargets,
  type ContentLanguage,
  type FindingStatus,
  type HazobRecord,
  type ImportQueueItem,
  type UiLanguage,
  type WeeklyBestEvaluations,
} from './types/hazob';
import { SAMPLE_RIG20_RECORDS } from './data/sampleHazobData';
import { t } from './utils/i18n';
import {
  extractDroppedData,
  inferStatus,
  normalizeCategory,
  normalizeCompany,
  normalizeDate,
  parseDroppedFile,
  tryDeterministicHazobParse,
  type ParsedRawEmail,
} from './utils/outlookParser';
import {
  filterRecordsByDateRange,
  groupRecordsByWeek,
  resolveDateBounds,
  type DateRangeFilter,
} from './utils/dateUtils';
import { exportDashboardToExcel, exportHazobToPdf } from './utils/exportReports';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { OutlookImportView } from './components/OutlookImportView';
import { HazobRecapTable } from './components/HazobRecapTable';
import { BestHazobView } from './components/BestHazobView';

type ActiveTab = 'overview' | 'import' | 'recap' | 'best';

const STORAGE_KEYS = {
  records: 'scd_rig20_hazob_records_v2',
  weeklyBest: 'scd_rig20_hazob_weekly_best_v1',
  targets: 'scd_rig20_hazob_company_targets_v2',
  uiLang: 'scd_rig20_hazob_ui_lang_v1',
};

function loadSavedRecords(): HazobRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.records);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return SAMPLE_RIG20_RECORDS;
}

function loadSavedWeeklyBest(): WeeklyBestEvaluations {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.weeklyBest);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

function loadSavedTargets(): CompanyTargets {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.targets);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_COMPANY_TARGETS };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [uiLang, setUiLang] = useState<UiLanguage>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.uiLang);
      if (saved === 'en' || saved === 'id') return saved;
    } catch {
      // ignore
    }
    return 'id';
  });
  const [contentLang, setContentLang] = useState<ContentLanguage>('original');
  const [records, setRecords] = useState<HazobRecord[]>(loadSavedRecords);
  const [weeklyBestEvals, setWeeklyBestEvals] =
    useState<WeeklyBestEvaluations>(loadSavedWeeklyBest);
  const [companyTargets, setCompanyTargets] = useState<CompanyTargets>(loadSavedTargets);
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    preset: 'all',
    startDate: '',
    endDate: '',
  });
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  const [useAiExtraction, setUseAiExtraction] = useState<boolean>(true);
  const [importQueue, setImportQueue] = useState<ImportQueueItem[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isEvaluatingBest, setIsEvaluatingBest] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalDragActive, setGlobalDragActive] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const dragCounterRef = useRef(0);
  const internalDragRef = useRef(false);

  const copy = t(uiLang);

  // Derived weekly buckets & time-range filtered dashboard records
  const weekBuckets = useMemo(() => groupRecordsByWeek(records), [records]);
  const [selectedEvalWeekKey, setSelectedEvalWeekKey] = useState<string>(
    () => groupRecordsByWeek(loadSavedRecords())[0]?.weekKey || 'ALL'
  );

  // Keep selectedEvalWeekKey valid if records change
  useEffect(() => {
    if (
      selectedEvalWeekKey !== 'ALL' &&
      !weekBuckets.some((b) => b.weekKey === selectedEvalWeekKey)
    ) {
      setSelectedEvalWeekKey(weekBuckets[0]?.weekKey || 'ALL');
    }
  }, [weekBuckets, selectedEvalWeekKey]);

  const dashboardRecords = useMemo(
    () => filterRecordsByDateRange(records, dateFilter),
    [records, dateFilter]
  );

  const activePeriodInfo = useMemo(
    () => resolveDateBounds(dateFilter, records),
    [dateFilter, records]
  );

  const activePeriodLabel = uiLang === 'id' ? activePeriodInfo.labelId : activePeriodInfo.labelEn;

  // Count companies missing accumulated daily target (dailyTarget * periodDays) for sidebar badge indicator
  const missedTargetsCount = useMemo(() => {
    const actualByComp = new Map<string, number>();
    dashboardRecords.forEach((r) => {
      actualByComp.set(r.company, (actualByComp.get(r.company) || 0) + 1);
    });
    let count = 0;
    Object.entries(companyTargets).forEach(([comp, dailyTarget]) => {
      const periodTarget = dailyTarget * activePeriodInfo.periodDays;
      if (periodTarget > 0 && (actualByComp.get(comp) || 0) < periodTarget) {
        count += 1;
      }
    });
    return count;
  }, [dashboardRecords, companyTargets, activePeriodInfo.periodDays]);

  // Persist records, weekly best evaluations, targets, and language
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(records));
    } catch {
      // ignore
    }
  }, [records]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.weeklyBest, JSON.stringify(weeklyBestEvals));
    } catch {
      // ignore
    }
  }, [weeklyBestEvals]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.targets, JSON.stringify(companyTargets));
    } catch {
      // ignore
    }
  }, [companyTargets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.uiLang, uiLang);
    } catch {
      // ignore
    }
  }, [uiLang]);

  const showBanner = useCallback((type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
  }, []);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), 6500);
    return () => clearTimeout(timer);
  }, [banner]);

  // Core extraction pipeline for dropped Outlook files or pasted emails
  const processParsedEmails = useCallback(
    async (parsedList: ParsedRawEmail[], queueIds: string[]) => {
      const immediateRecords: HazobRecord[] = [];
      const emailsForAi: Array<{
        queueId: string;
        email: ParsedRawEmail;
      }> = [];

      parsedList.forEach((parsed, idx) => {
        const qId = queueIds[idx];
        if (parsed.directRecords) {
          immediateRecords.push(...parsed.directRecords);
          setImportQueue((prev) =>
            prev.map((q) =>
              q.id === qId
                ? { ...q, status: 'done', recordsAdded: parsed.directRecords!.length }
                : q
            )
          );
          return;
        }

        if (!useAiExtraction) {
          const det = tryDeterministicHazobParse(parsed);
          if (det) {
            immediateRecords.push(det);
            setImportQueue((prev) =>
              prev.map((q) => (q.id === qId ? { ...q, status: 'done', recordsAdded: 1 } : q))
            );
            return;
          }
        }

        emailsForAi.push({ queueId: qId, email: parsed });
        setImportQueue((prev) =>
          prev.map((q) => (q.id === qId ? { ...q, status: 'ai-extracting' } : q))
        );
      });

      if (immediateRecords.length > 0) {
        setRecords((prev) => [...immediateRecords, ...prev]);
      }

      let aiAddedCount = 0;

      if (emailsForAi.length > 0) {
        try {
          const resp = await fetch('/api/hazob/extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              emails: emailsForAi.map(({ email }) => ({
                filename: email.filename,
                subject: email.subject,
                sender: email.sender,
                receivedAt: email.receivedAt,
                text: email.text,
              })),
            }),
          });

          const data = await resp.json();
          if (!resp.ok) {
            throw new Error(data.error || 'AI email extraction failed.');
          }

          const extractedRaw = Array.isArray(data.records) ? data.records : [];
          const normalized: HazobRecord[] = extractedRaw.map(
            (r: Record<string, string>, idx: number) => {
              const obsType = r.observationType === 'Safe' ? 'Safe' : 'Unsafe';
              return {
                id: `hazob-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                date: normalizeDate(r.date || ''),
                time: r.time || '08:00',
                observerName: r.observerName || 'Unknown Observer',
                jobTitle: r.jobTitle || 'Rig Crew',
                observationType: obsType,
                company: normalizeCompany(r.company || ''),
                location: r.location || 'Rig 20 Area',
                hazardDescription: r.hazardDescription || '-',
                actionsTaken: r.actionsTaken || '-',
                furtherActions: r.furtherActions || '-',
                category: normalizeCategory(r.category || ''),
                status: inferStatus(obsType, r.actionsTaken || '', r.furtherActions || '', r.status),
                sourceFile: r.sourceFile || emailsForAi[0]?.email.filename,
                importedAt: new Date().toISOString(),
              };
            }
          );

          if (normalized.length > 0) {
            setRecords((prev) => [...normalized, ...prev]);
            aiAddedCount = normalized.length;
          }

          const countByFile = new Map<string, number>();
          normalized.forEach((rec) => {
            const key = rec.sourceFile || '';
            countByFile.set(key, (countByFile.get(key) || 0) + 1);
          });

          setImportQueue((prev) =>
            prev.map((q) => {
              const match = emailsForAi.find((item) => item.queueId === q.id);
              if (!match) return q;
              const cnt =
                countByFile.get(match.email.filename) ??
                (emailsForAi.length === 1 ? normalized.length : 0);
              return {
                ...q,
                status: 'done',
                recordsAdded: cnt,
              };
            })
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to extract email with AI.';
          setImportQueue((prev) =>
            prev.map((q) =>
              emailsForAi.some((item) => item.queueId === q.id)
                ? { ...q, status: 'error', message: msg }
                : q
            )
          );
          showBanner('error', msg);
        }
      }

      const totalAdded = immediateRecords.length + aiAddedCount;
      if (totalAdded > 0) {
        showBanner(
          'success',
          uiLang === 'id'
            ? `${totalAdded} kartu HazOb berhasil diimpor ke dashboard analitik.`
            : `${totalAdded} HazOb card(s) imported into the analytics dashboard.`
        );
      } else if (emailsForAi.length > 0 || parsedList.length > 0) {
        showBanner(
          'error',
          uiLang === 'id'
            ? 'Tidak ada data HazOb yang dapat diekstrak dari file tersebut. Pastikan isi email berisi detail laporan HazOb.'
            : 'No HazOb records could be extracted from the dropped content. Please ensure the email contains HazOb details.'
        );
      }
    },
    [useAiExtraction, showBanner, uiLang]
  );

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setIsImporting(true);
      const newQueueItems: ImportQueueItem[] = files.map((file) => {
        const ext = file.name.split('.').pop()?.toLowerCase() || 'txt';
        const fileType = (
          ['msg', 'eml', 'html', 'txt', 'xlsx', 'csv'].includes(ext) ? ext : 'txt'
        ) as ImportQueueItem['fileType'];
        return {
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          filename: file.name,
          fileType,
          status: 'parsing',
          recordsAdded: 0,
        };
      });

      setImportQueue((prev) => [...newQueueItems, ...prev].slice(0, 30));

      const parsedEmails: ParsedRawEmail[] = [];
      const validQueueIds: string[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const qItem = newQueueItems[i];
        try {
          const parsed = await parseDroppedFile(file);
          parsedEmails.push(parsed);
          validQueueIds.push(qItem.id);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Could not read file.';
          setImportQueue((prev) =>
            prev.map((q) => (q.id === qItem.id ? { ...q, status: 'error', message: msg } : q))
          );
          showBanner('error', `${file.name}: ${msg}`);
        }
      }

      if (parsedEmails.length > 0) {
        await processParsedEmails(parsedEmails, validQueueIds);
      }
      setIsImporting(false);
    },
    [processParsedEmails, showBanner]
  );

  const handlePasteExtract = useCallback(
    async (rawText: string, customFilename?: string) => {
      setIsImporting(true);
      const fname = customFilename || `Outlook_Pasted_${new Date().toTimeString().slice(0, 5)}.txt`;
      const qId = `q-${Date.now()}-paste`;
      setImportQueue((prev) => [
        {
          id: qId,
          filename: fname,
          fileType: 'paste',
          status: 'parsing',
          recordsAdded: 0,
        },
        ...prev,
      ]);

      const parsed: ParsedRawEmail = {
        filename: fname,
        fileType: 'paste',
        subject: 'Outlook Email',
        sender: 'Outlook',
        receivedAt: new Date().toISOString(),
        text: rawText,
      };

      await processParsedEmails([parsed], [qId]);
      setIsImporting(false);
    },
    [processParsedEmails]
  );

  const handleDropDataTransfer = useCallback(
    async (dataTransfer: DataTransfer | null) => {
      dragCounterRef.current = 0;
      internalDragRef.current = false;
      setGlobalDragActive(false);
      const dropped = await extractDroppedData(dataTransfer);

      if (dropped.kind === 'files') {
        await handleFilesSelected(dropped.files);
        return;
      }

      if (dropped.kind === 'text') {
        await handlePasteExtract(dropped.text, dropped.filename);
        return;
      }

      if (dropped.kind === 'outlook-ole-blocked') {
        setActiveTab('import');
        showBanner(
          'error',
          uiLang === 'id'
            ? 'Outlook Classic (Windows) tidak mengirim file .msg langsung ke browser saat diseret dari daftar inbox. Tarik email ke Desktop/Folder terlebih dahulu lalu drag & drop file .msg-nya ke sini, atau buka email di Outlook → Ctrl+A → Ctrl+C lalu tekan Ctrl+V di sini.'
            : 'Classic Outlook on Windows does not pass virtual .msg files directly to browsers from the inbox list. Drag the email to your Desktop/Folder first, then drop the .msg file here — or copy the email text (Ctrl+A, Ctrl+C) and press Ctrl+V here.'
        );
      }
    },
    [handleFilesSelected, handlePasteExtract, showBanner, uiLang]
  );

  // Global window drag & drop + Ctrl+V paste listener
  useEffect(() => {
    const isExternalDrop = (e: DragEvent) => {
      if (internalDragRef.current) return false;
      const types = Array.from(e.dataTransfer?.types || []);
      return (
        types.includes('Files') ||
        types.includes('text/html') ||
        types.includes('text/plain') ||
        types.includes('application/x-moz-file')
      );
    };

    const onDragStart = () => {
      internalDragRef.current = true;
    };
    const onDragEnter = (e: DragEvent) => {
      if (isExternalDrop(e)) {
        e.preventDefault();
        dragCounterRef.current += 1;
        setGlobalDragActive(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (isExternalDrop(e)) {
        e.preventDefault();
        if (e.dataTransfer) {
          e.dataTransfer.dropEffect = 'copy';
        }
      }
    };
    const onDragLeave = (e: DragEvent) => {
      if (isExternalDrop(e)) {
        e.preventDefault();
        dragCounterRef.current -= 1;
        if (dragCounterRef.current <= 0) {
          dragCounterRef.current = 0;
          setGlobalDragActive(false);
        }
      }
    };
    const onDrop = (e: DragEvent) => {
      dragCounterRef.current = 0;
      const wasInternal = internalDragRef.current;
      internalDragRef.current = false;
      setGlobalDragActive(false);
      if (!wasInternal && isExternalDrop(e)) {
        e.preventDefault();
        void handleDropDataTransfer(e.dataTransfer);
      }
    };
    const onDragEnd = () => {
      dragCounterRef.current = 0;
      internalDragRef.current = false;
      setGlobalDragActive(false);
    };

    const onWindowPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length > 0) {
        e.preventDefault();
        void handleFilesSelected(files);
        return;
      }
      const text = e.clipboardData?.getData('text/plain')?.trim() || '';
      if (text.length > 35) {
        e.preventDefault();
        void handlePasteExtract(text);
      }
    };

    window.addEventListener('dragstart', onDragStart);
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', onDragEnd);
    window.addEventListener('paste', onWindowPaste);
    return () => {
      window.removeEventListener('dragstart', onDragStart);
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', onDragEnd);
      window.removeEventListener('paste', onWindowPaste);
    };
  }, [handleDropDataTransfer, handleFilesSelected, handlePasteExtract]);

  // AI Translation handler
  const handleTranslateRecords = useCallback(
    async (ids: string[], targetLanguage: 'en' | 'id') => {
      const targetItems = records
        .filter((r) => ids.includes(r.id) && !r.translations?.[targetLanguage])
        .map((r) => ({
          id: r.id,
          location: r.location,
          hazardDescription: r.hazardDescription,
          actionsTaken: r.actionsTaken,
          furtherActions: r.furtherActions,
        }));

      if (targetItems.length === 0) {
        showBanner(
          'success',
          uiLang === 'id'
            ? `Seluruh kartu terpilih sudah memiliki terjemahan ${targetLanguage.toUpperCase()}.`
            : `All selected cards already have ${targetLanguage.toUpperCase()} translations.`
        );
        return;
      }

      setIsTranslating(true);
      try {
        const resp = await fetch('/api/hazob/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: targetItems, targetLanguage }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || 'Translation request failed.');
        }

        const map = new Map<
          string,
          {
            location: string;
            hazardDescription: string;
            actionsTaken: string;
            furtherActions: string;
          }
        >();
        (data.translations || []).forEach(
          (item: {
            id: string;
            location: string;
            hazardDescription: string;
            actionsTaken: string;
            furtherActions: string;
          }) => {
            map.set(item.id, {
              location: item.location,
              hazardDescription: item.hazardDescription,
              actionsTaken: item.actionsTaken,
              furtherActions: item.furtherActions,
            });
          }
        );

        setRecords((prev) =>
          prev.map((rec) => {
            const tr = map.get(rec.id);
            if (!tr) return rec;
            return {
              ...rec,
              translations: {
                ...rec.translations,
                [targetLanguage]: tr,
              },
            };
          })
        );

        showBanner(
          'success',
          uiLang === 'id'
            ? `${map.size} kartu berhasil diterjemahkan ke bahasa ${targetLanguage === 'en' ? 'Inggris' : 'Indonesia'}.`
            : `${map.size} card(s) translated to ${targetLanguage === 'en' ? 'English' : 'Indonesian'}.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Translation failed.';
        showBanner('error', msg);
      } finally {
        setIsTranslating(false);
      }
    },
    [records, showBanner, uiLang]
  );

  // Evaluate AI Best HazOb for a specific ISO week (or 'ALL')
  const evaluateSingleWeek = useCallback(
    async (weekKey: string) => {
      const bucket = weekBuckets.find((b) => b.weekKey === weekKey);
      const subset = weekKey === 'ALL' ? records : bucket?.records || [];
      if (subset.length === 0) return null;

      const resp = await fetch('/api/hazob/evaluate-best', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: subset, uiLanguage: uiLang }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'AI Best HazOb evaluation failed.');
      }

      const enriched = {
        ...data,
        weekKey,
        weekLabelId: weekKey === 'ALL' ? 'Semua Periode' : bucket?.labelId || weekKey,
        weekLabelEn: weekKey === 'ALL' ? 'All Periods' : bucket?.labelEn || weekKey,
      };

      setWeeklyBestEvals((prev) => ({ ...prev, [weekKey]: enriched }));
      return enriched;
    },
    [weekBuckets, records, uiLang]
  );

  const handleRunBestEvaluation = useCallback(
    async (weekKey: string) => {
      setIsEvaluatingBest(true);
      try {
        setSelectedEvalWeekKey(weekKey);
        const result = await evaluateSingleWeek(weekKey);
        if (result) {
          setActiveTab('best');
          showBanner(
            'success',
            uiLang === 'id'
              ? `Evaluasi HazOb Terbaik selesai untuk ${result.weekLabelId}.`
              : `Best HazOb evaluation complete for ${result.weekLabelEn}.`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Evaluation failed.';
        showBanner('error', msg);
      } finally {
        setIsEvaluatingBest(false);
      }
    },
    [evaluateSingleWeek, showBanner, uiLang]
  );

  const handleRunAllWeeksEvaluation = useCallback(async () => {
    if (weekBuckets.length === 0) return;
    setIsEvaluatingBest(true);
    try {
      let evaluatedCount = 0;
      for (const bucket of weekBuckets) {
        await evaluateSingleWeek(bucket.weekKey);
        evaluatedCount += 1;
      }
      setSelectedEvalWeekKey(weekBuckets[0].weekKey);
      showBanner(
        'success',
        uiLang === 'id'
          ? `Evaluasi HazOb Terbaik mingguan selesai untuk ${evaluatedCount} minggu.`
          : `Weekly Best HazOb evaluation complete for ${evaluatedCount} week(s).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Weekly evaluation failed.';
      showBanner('error', msg);
    } finally {
      setIsEvaluatingBest(false);
    }
  }, [weekBuckets, evaluateSingleWeek, showBanner, uiLang]);

  const handleUpdateStatus = (id: string, status: FindingStatus) => {
    setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
  };

  const handleDeleteRecord = (id: string) => {
    setRecords((prev) => prev.filter((r) => r.id !== id));
  };

  const handleAddManualRecord = (newRec: Omit<HazobRecord, 'id' | 'importedAt'>) => {
    const rec: HazobRecord = {
      ...newRec,
      id: `hazob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      importedAt: new Date().toISOString(),
    };
    setRecords((prev) => [rec, ...prev]);
    showBanner(
      'success',
      uiLang === 'id' ? 'Kartu HazOb baru berhasil ditambahkan.' : 'New HazOb card added.'
    );
  };

  const handleLoadSample = () => {
    setRecords(SAMPLE_RIG20_RECORDS);
    setWeeklyBestEvals({});
    showBanner(
      'success',
      uiLang === 'id'
        ? `${SAMPLE_RIG20_RECORDS.length} data contoh SCD Rig 20 HazObs (2 minggu) berhasil dimuat.`
        : `${SAMPLE_RIG20_RECORDS.length} sample SCD Rig 20 HazObs records (2 weeks) loaded.`
    );
  };

  const handleClearAll = () => {
    setRecords([]);
    setWeeklyBestEvals({});
    setSelectedRecordId(null);
  };

  const handleSaveCompanyTargets = (nextTargets: CompanyTargets) => {
    setCompanyTargets(nextTargets);
    showBanner(
      'success',
      uiLang === 'id'
        ? 'Target HazOb per perusahaan berhasil diperbarui.'
        : 'Company HazOb targets updated.'
    );
  };

  const handleExportDashboardExcel = async () => {
    if (isExportingExcel) return;
    setIsExportingExcel(true);
    try {
      await exportDashboardToExcel({
        records: dashboardRecords,
        allRecords: records,
        periodLabel: activePeriodLabel,
        periodDays: activePeriodInfo.periodDays,
        companyTargets,
        weeklyBestEvals,
        contentLang,
        uiLang,
      });
      showBanner(
        'success',
        uiLang === 'id'
          ? 'Dashboard Excel lengkap dengan diagram & target harian/mingguan berhasil diunduh.'
          : 'Excel dashboard with embedded diagrams & daily/weekly targets downloaded.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export Excel dashboard.';
      showBanner('error', msg);
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportPdf = () => {
    const activeBest =
      weeklyBestEvals[selectedEvalWeekKey] ||
      Object.values(weeklyBestEvals)[0] ||
      null;
    exportHazobToPdf(dashboardRecords, activeBest, contentLang, uiLang, activePeriodLabel);
  };

  const handleInspectFromBest = (id: string) => {
    setSelectedRecordId(id);
    setActiveTab('recap');
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: copy.navOverview, icon: BarChart3 },
    { id: 'import', label: copy.navImport, icon: Inbox },
    { id: 'recap', label: copy.navRecap, icon: Table2 },
    { id: 'best', label: copy.navBestAi, icon: Sparkles },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || copy.navOverview;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Global Drag & Drop Overlay */}
      {globalDragActive && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white border-2 border-dashed border-[#C2410C] rounded-xl p-10 text-center max-w-lg w-full shadow-2xl">
            <div className="w-14 h-14 rounded-lg bg-orange-50 text-[#C2410C] flex items-center justify-center mx-auto mb-4">
              <Mail className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 mb-1.5">{copy.globalDropTitle}</h2>
            <p className="text-xs text-slate-600">{copy.globalDropSub}</p>
          </div>
        </div>
      )}

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation (248px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[248px] bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-md bg-[#C2410C] text-white flex items-center justify-center font-bold text-xs tracking-tight shrink-0">
                R20
              </div>
              <span className="font-bold text-sm tracking-tight text-slate-900 whitespace-nowrap truncate">
                {copy.brand}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-orange-50 text-[#C2410C]'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'recap' && (
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      {records.length}
                    </span>
                  )}
                  {item.id === 'overview' && missedTargetsCount > 0 && (
                    <span className="font-mono tabular-nums text-[11px] font-bold text-red-700">
                      {missedTargetsCount}!
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Language Controls */}
        <div className="p-4 border-t border-slate-200 space-y-4">
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-slate-500 block">{copy.uiLangLabel}</span>
            <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setUiLang('id')}
                className={`py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                  uiLang === 'id' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Indonesia
              </button>
              <button
                type="button"
                onClick={() => setUiLang('en')}
                className={`py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                  uiLang === 'en' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 leading-relaxed">
            Silver City Drilling · Rig 20
            <span className="block text-slate-400 mt-0.5">
              {uiLang === 'id'
                ? 'Seret file .msg / .eml atau Ctrl+V email Outlook'
                : 'Drop .msg / .eml files or Ctrl+V Outlook email'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on Left, 2 Primary Export Actions on Right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 font-medium whitespace-nowrap hidden sm:inline">
                {copy.breadcrumbRoot}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-bold text-slate-900 whitespace-nowrap truncate">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={records.length === 0 || isExportingExcel}
              onClick={handleExportDashboardExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isExportingExcel ? (
                <Loader2 className="w-3.5 h-3.5 text-emerald-700 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              )}
              <span>{isExportingExcel ? copy.exportingExcel : copy.exportExcel}</span>
            </button>
            <button
              type="button"
              disabled={records.length === 0}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-40 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{copy.exportPdf}</span>
            </button>
          </div>
        </header>

        {/* Live Import Progress Banner */}
        {isImporting && (
          <div className="px-4 lg:px-8 pt-4">
            <div className="px-4 py-3 rounded-lg border bg-orange-50 border-orange-200 text-orange-950 text-xs font-medium flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 text-[#C2410C] animate-spin shrink-0" />
              <span>
                {uiLang === 'id'
                  ? 'Sedang membaca dan mengekstrak data HazOb dari email Outlook...'
                  : 'Reading and extracting HazOb cards from Outlook email...'}
              </span>
            </div>
          </div>
        )}

        {/* Status Feedback Banner */}
        {banner && (
          <div className="px-4 lg:px-8 pt-4">
            <div
              className={`px-4 py-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-3 ${
                banner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {banner.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
                )}
                <span>{banner.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="p-1 hover:opacity-70 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Active View Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <AnalyticsDashboard
              records={dashboardRecords}
              allRecords={records}
              dateFilter={dateFilter}
              onDateFilterChange={setDateFilter}
              companyTargets={companyTargets}
              onSaveCompanyTargets={handleSaveCompanyTargets}
              weeklyBestEvals={weeklyBestEvals}
              weekBuckets={weekBuckets}
              uiLang={uiLang}
              contentLang={contentLang}
              onNavigate={setActiveTab}
              onLoadSample={handleLoadSample}
              onRunWeeklyBestEval={handleRunBestEvaluation}
              onDownloadDashboardExcel={handleExportDashboardExcel}
              isEvaluatingBest={isEvaluatingBest}
              isExportingExcel={isExportingExcel}
            />
          )}

          {activeTab === 'import' && (
            <OutlookImportView
              uiLang={uiLang}
              useAiExtraction={useAiExtraction}
              onToggleAiExtraction={setUseAiExtraction}
              onFilesSelected={handleFilesSelected}
              onDataTransferDrop={handleDropDataTransfer}
              onPasteExtract={handlePasteExtract}
              importQueue={importQueue}
              isImporting={isImporting}
              onLoadSample={handleLoadSample}
            />
          )}

          {activeTab === 'recap' && (
            <HazobRecapTable
              records={records}
              uiLang={uiLang}
              contentLang={contentLang}
              onContentLangChange={setContentLang}
              onUpdateStatus={handleUpdateStatus}
              onDeleteRecord={handleDeleteRecord}
              onAddManualRecord={handleAddManualRecord}
              onTranslateRecords={handleTranslateRecords}
              isTranslating={isTranslating}
              onClearAll={handleClearAll}
              selectedRecordId={selectedRecordId}
              onSelectRecord={setSelectedRecordId}
            />
          )}

          {activeTab === 'best' && (
            <BestHazobView
              records={records}
              weekBuckets={weekBuckets}
              selectedWeekKey={selectedEvalWeekKey}
              onSelectWeekKey={setSelectedEvalWeekKey}
              weeklyEvaluations={weeklyBestEvals}
              isEvaluating={isEvaluatingBest}
              onRunEvaluation={handleRunBestEvaluation}
              onRunAllWeeksEvaluation={handleRunAllWeeksEvaluation}
              onInspectRecord={handleInspectFromBest}
              uiLang={uiLang}
              contentLang={contentLang}
            />
          )}
        </main>
      </div>
    </div>
  );
}
