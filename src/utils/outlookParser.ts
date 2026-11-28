import * as XLSX from 'xlsx';
import {
  HAZOB_CATEGORIES,
  HAZOB_COMPANIES,
  type FindingStatus,
  type HazobCategory,
  type HazobRecord,
  type ObservationType,
} from '../types/hazob';

export interface ParsedRawEmail {
  filename: string;
  fileType: 'msg' | 'eml' | 'html' | 'txt' | 'xlsx' | 'csv' | 'paste';
  subject: string;
  sender: string;
  receivedAt: string;
  text: string;
  directRecords?: HazobRecord[];
}

function generateId(): string {
  return `hazob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function decodeQuotedPrintable(input: string): string {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (unfolded[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = unfolded.charCodeAt(i);
      if (code < 128) {
        bytes.push(code);
      } else {
        const encoded = new TextEncoder().encode(unfolded[i]);
        encoded.forEach((b) => bytes.push(b));
      }
    }
  }
  try {
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  } catch {
    return unfolded;
  }
}

function decodeBase64Utf8(b64: string): string {
  try {
    const clean = b64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return b64;
  }
}

export function stripHtmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // Preserve line breaks for block elements and table rows
  doc.querySelectorAll('br').forEach((el) => el.replaceWith('\n'));
  doc.querySelectorAll('tr, p, div, li, h1, h2, h3, h4').forEach((el) => {
    el.append('\n');
  });
  doc.querySelectorAll('td, th').forEach((el) => {
    el.append(' : ');
  });
  return (doc.body?.textContent || '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

export type DroppedDataResult =
  | { kind: 'files'; files: File[] }
  | { kind: 'text'; text: string; filename: string }
  | { kind: 'outlook-ole-blocked'; preview: string }
  | { kind: 'empty' };

async function readFileSystemEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    return new Promise((resolve) => {
      (entry as FileSystemFileEntry).file(
        (file) => resolve([file]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const collected: File[] = [];
    const readAllEntries = async (): Promise<FileSystemEntry[]> => {
      const all: FileSystemEntry[] = [];
      let batch: FileSystemEntry[] = [];
      do {
        batch = await new Promise<FileSystemEntry[]>((resolve) =>
          reader.readEntries(
            (entries) => resolve(entries),
            () => resolve([])
          )
        );
        all.push(...batch);
      } while (batch.length > 0);
      return all;
    };
    const entries = await readAllEntries();
    for (const child of entries) {
      const nested = await readFileSystemEntry(child);
      collected.push(...nested);
    }
    return collected;
  }
  return [];
}

/**
 * Inspects a browser DataTransfer from any Outlook drag-and-drop source:
 * 1. Real files (.msg, .eml, .html, .txt, .xlsx, .csv) or dropped folders
 * 2. Direct dragged HTML / plain text from Outlook Web or New Outlook
 * 3. Detects Classic Outlook Desktop Windows OLE virtual drag (which Chrome/Edge blocks as empty files or 1-line tab-separated header)
 */
export async function extractDroppedData(
  dataTransfer: DataTransfer | null
): Promise<DroppedDataResult> {
  if (!dataTransfer) return { kind: 'empty' };

  // Capture text/html synchronously BEFORE any await (DataTransfer clears after event turn!)
  const htmlData = dataTransfer.getData('text/html') || '';
  const plainData = dataTransfer.getData('text/plain') || '';
  const directFiles = Array.from(dataTransfer.files || []);
  const items = Array.from(dataTransfer.items || []);

  // Collect webkit entries synchronously before awaiting
  const entries: FileSystemEntry[] = [];
  const itemFiles: File[] = [];
  for (const item of items) {
    if (item.kind === 'file') {
      const webkitEntry =
        typeof (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null })
          .webkitGetAsEntry === 'function'
          ? (
              item as DataTransferItem & { webkitGetAsEntry: () => FileSystemEntry | null }
            ).webkitGetAsEntry()
          : null;
      if (webkitEntry && webkitEntry.isDirectory) {
        entries.push(webkitEntry);
      } else {
        const f = item.getAsFile();
        if (f) itemFiles.push(f);
      }
    }
  }

  // Expand any dropped folders
  const folderFiles: File[] = [];
  for (const entry of entries) {
    const nested = await readFileSystemEntry(entry);
    folderFiles.push(...nested);
  }

  const allFiles =
    folderFiles.length > 0
      ? [...itemFiles, ...folderFiles]
      : directFiles.length > 0
        ? directFiles
        : itemFiles;

  if (allFiles.length > 0) {
    return { kind: 'files', files: allFiles };
  }

  // No File objects — check if Outlook provided email HTML or body text
  const cleanedHtml = htmlData ? stripHtmlToText(htmlData) : '';
  const candidateText = (cleanedHtml.length > plainData.length ? cleanedHtml : plainData).trim();

  if (candidateText.length > 0) {
    // Classic Outlook on Windows drags a tab-separated summary line (e.g. "From\tSubject\tDate\tSize")
    // without the email body when dragged directly from the Outlook inbox list.
    const lines = candidateText.split('\n').filter((l) => l.trim().length > 0);
    const looksLikeOutlookListRow =
      lines.length <= 2 &&
      (plainData.includes('\t') ||
        (candidateText.length < 140 &&
          !/lokasi|location|bahaya|hazard|tindakan|action|perusahaan|company/i.test(candidateText)));

    if (looksLikeOutlookListRow) {
      return { kind: 'outlook-ole-blocked', preview: candidateText };
    }

    return {
      kind: 'text',
      text: candidateText,
      filename: `Outlook_Dropped_${new Date().toTimeString().slice(0, 5)}.txt`,
    };
  }

  // Empty drop from Classic Outlook Desktop COM/OLE virtual file
  return { kind: 'outlook-ole-blocked', preview: '' };
}

function parseEmlString(raw: string, filename: string): ParsedRawEmail {
  const normalized = raw.replace(/\r\n/g, '\n');
  const splitIdx = normalized.indexOf('\n\n');
  const headerPart = splitIdx !== -1 ? normalized.slice(0, splitIdx) : '';
  const bodyPart = splitIdx !== -1 ? normalized.slice(splitIdx + 2) : normalized;

  // Unfold RFC822 headers
  const unfoldedHeaders = headerPart.replace(/\n[ \t]+/g, ' ');
  const getHeader = (name: string): string => {
    const re = new RegExp(`^${name}:\\s*(.*)$`, 'im');
    const match = unfoldedHeaders.match(re);
    return match ? match[1].trim() : '';
  };

  const subject = getHeader('Subject');
  const sender = getHeader('From');
  const receivedAt = getHeader('Date');
  const contentType = getHeader('Content-Type');
  const transferEncoding = getHeader('Content-Transfer-Encoding').toLowerCase();

  let extractedText = bodyPart;

  // Check multipart boundary
  const boundaryMatch = contentType.match(/boundary="?([^";\s]+)"?/i);
  if (boundaryMatch) {
    const boundary = boundaryMatch[1];
    const parts = bodyPart.split(`--${boundary}`);
    let plainText = '';
    let htmlText = '';

    for (const part of parts) {
      if (!part.trim() || part.trim() === '--') continue;
      const pSplit = part.indexOf('\n\n');
      if (pSplit === -1) continue;
      const pHeaders = part.slice(0, pSplit);
      let pBody = part.slice(pSplit + 2).trim();
      const pCt = (pHeaders.match(/^Content-Type:\s*(.*)$/im)?.[1] || '').toLowerCase();
      const pEnc = (pHeaders.match(/^Content-Transfer-Encoding:\s*(.*)$/im)?.[1] || '').toLowerCase();

      if (pEnc.includes('quoted-printable')) {
        pBody = decodeQuotedPrintable(pBody);
      } else if (pEnc.includes('base64')) {
        pBody = decodeBase64Utf8(pBody);
      }

      if (pCt.includes('text/plain') && !plainText) {
        plainText = pBody;
      } else if (pCt.includes('text/html') && !htmlText) {
        htmlText = stripHtmlToText(pBody);
      }
    }
    extractedText = plainText || htmlText || bodyPart;
  } else {
    if (transferEncoding.includes('quoted-printable')) {
      extractedText = decodeQuotedPrintable(bodyPart);
    } else if (transferEncoding.includes('base64')) {
      extractedText = decodeBase64Utf8(bodyPart);
    }
    if (contentType.toLowerCase().includes('text/html') || /<html|<table|<body/i.test(extractedText)) {
      extractedText = stripHtmlToText(extractedText);
    }
  }

  return {
    filename,
    fileType: 'eml',
    subject,
    sender,
    receivedAt,
    text: extractedText.trim(),
  };
}

export function normalizeCategory(raw: string): HazobCategory {
  const lower = (raw || '').toLowerCase().trim();
  const exact = HAZOB_CATEGORIES.find((c) => c.toLowerCase() === lower);
  if (exact) return exact;
  if (lower.includes('drop')) return 'Dropped Object';
  if (lower.includes('interven')) return 'Personal Intervention';
  if (lower.includes('fail')) return 'Equipment Failure';
  if (lower.includes('house')) return 'Housekeeping';
  if (lower.includes('suspend') || lower.includes('lift') || lower.includes('load')) return 'Suspended Loads';
  if (lower.includes('trip') || lower.includes('slip')) return 'Trips/ Slips';
  if (lower.includes('safe')) return 'Safe Observation';
  if (lower.includes('press')) return 'Pressure';
  if (lower.includes('damag')) return 'Equipment Damage';
  if (lower.includes('line of fire') || lower.includes('lof')) return 'Line of Fire';
  if (lower.includes('envir') || lower.includes('spill') || lower.includes('waste')) return 'Environmental';
  return 'Housekeeping';
}

export function normalizeCompany(raw: string): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return 'Silver City Drilling';
  const match = HAZOB_COMPANIES.find(
    (c) => c.toLowerCase() === cleaned.toLowerCase() || cleaned.toLowerCase().includes(c.toLowerCase())
  );
  return match || cleaned;
}

export function normalizeDate(raw: string): string {
  const s = (raw || '').trim();
  // Already dd/MM/yyyy
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const [d, m, y] = s.split('/');
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }
  // yyyy-MM-dd
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`;
  }
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    const d = String(dt.getDate()).padStart(2, '0');
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const y = dt.getFullYear();
    return `${d}/${m}/${y}`;
  }
  const now = new Date();
  return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
}

export function inferStatus(
  observationType: ObservationType,
  actionsTaken: string,
  furtherActions: string,
  explicitStatus?: string
): FindingStatus {
  if (explicitStatus) {
    const low = explicitStatus.toLowerCase();
    if (low.includes('clos') || low.includes('selesai')) return 'Closed';
    if (low.includes('prog') || low.includes('proses')) return 'In Progress';
    if (low.includes('open') || low.includes('buka')) return 'Open';
  }
  if (observationType === 'Safe') return 'Closed';
  const further = (furtherActions || '').toLowerCase().trim();
  const noneFurther =
    !further ||
    further === '-' ||
    further === 'none' ||
    further === 'n/a' ||
    further === 'tidak ada' ||
    further.includes('sudah selesai') ||
    further.includes('no further');
  if (noneFurther && (actionsTaken || '').trim().length > 8) return 'Closed';
  if ((actionsTaken || '').trim().length > 15 && further.length > 5) return 'In Progress';
  return 'Open';
}

/**
 * Deterministic parser for structured SCD Rig 20 HazObs Microsoft Forms emails.
 * Returns null if the email does not contain enough structured form fields (so AI handles it).
 */
export function tryDeterministicHazobParse(rawEmail: ParsedRawEmail): HazobRecord | null {
  const text = rawEmail.text;
  const extractField = (patterns: RegExp[]): string => {
    for (const pat of patterns) {
      const m = text.match(pat);
      if (m && m[1]?.trim()) {
        return m[1].trim().replace(/^[:\-\s]+/, '').trim();
      }
    }
    return '';
  };

  const dateVal = extractField([
    /(?:1\.\s*)?(?:Tgl\s*\/\s*Date|Tanggal|Date)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const timeVal = extractField([
    /(?:2\.\s*)?(?:Jam\s*\/\s*Time(?:\s*\(HH:MM\))?|Jam|Time)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const nameVal = extractField([
    /(?:3\.\s*)?(?:Nama\s*\/\s*Name|Nama|Observer(?:\s*Name)?)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const jobVal = extractField([
    /(?:4\.\s*)?(?:Jabatan\s*\/\s*Job\s*Title|Jabatan|Job\s*Title)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const typeVal = extractField([
    /(?:5\.\s*)?(?:Jenis\s*Observasi\s*\/\s*Observation\s*Type|Jenis\s*Observasi|Observation\s*Type)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const companyVal = extractField([
    /(?:6\.\s*)?(?:Perusahaan\s*\/\s*Company|Perusahaan|Company)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const locationVal = extractField([
    /(?:7\.\s*)?(?:Lokasi\s*\/\s*Location|Lokasi|Location)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const hazardVal = extractField([
    /(?:8\.\s*)?(?:Deskripsi\s*bahaya[^:\n]*|Description\s*of\s*the\s*hazard[^:\n]*|Hazard\s*Description)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const actionsVal = extractField([
    /(?:9\.\s*)?(?:Apa\s*yang\s*anda\s*telah\s*lakukan[^:\n]*|What\s*actions\s*have\s*you\s*taken[^:\n]*|Immediate\s*Action[^:\n]*)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const furtherVal = extractField([
    /(?:10\.\s*)?(?:Hal\s*apa\s*lagi\s*yang\s*harus\s*dilakukan[^:\n]*|What\s*further\s*actions[^:\n]*|Further\s*Action[^:\n]*)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const categoryVal = extractField([
    /(?:11\.\s*)?(?:Jenis\s*Bahaya\s*\/\s*Observation\s*Category(?:\s*\(myosh\))?|Jenis\s*Bahaya|Observation\s*Category(?:\s*\(myosh\))?|Category)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);
  const statusVal = extractField([
    /(?:12\.\s*)?(?:Status\s*Temuan|Finding\s*Status|Status)\s*\*?\s*[:\-]\s*([^\n]+)/i,
  ]);

  // Require at least observer name, location, and hazard description for deterministic pass
  if (!nameVal || !locationVal || !hazardVal) {
    return null;
  }

  const observationType: ObservationType = typeVal.toLowerCase().includes('safe') && !typeVal.toLowerCase().includes('unsafe')
    ? 'Safe'
    : 'Unsafe';

  const normalizedCategory = categoryVal
    ? normalizeCategory(categoryVal)
    : observationType === 'Safe'
      ? 'Safe Observation'
      : 'Housekeeping';

  return {
    id: generateId(),
    date: normalizeDate(dateVal || rawEmail.receivedAt),
    time: timeVal.match(/\d{1,2}[:.]\d{2}/)?.[0].replace('.', ':') || '08:00',
    observerName: nameVal,
    jobTitle: jobVal || 'Rig Crew',
    observationType,
    company: normalizeCompany(companyVal),
    location: locationVal,
    hazardDescription: hazardVal,
    actionsTaken: actionsVal || '-',
    furtherActions: furtherVal || '-',
    category: normalizedCategory,
    status: inferStatus(observationType, actionsVal, furtherVal, statusVal),
    sourceFile: rawEmail.filename,
    importedAt: new Date().toISOString(),
  };
}

function parseSpreadsheetBuffer(buffer: ArrayBuffer, filename: string): HazobRecord[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName], { defval: '' });

  const findCol = (row: Record<string, unknown>, keywords: string[]): string => {
    const keys = Object.keys(row);
    for (const kw of keywords) {
      const found = keys.find((k) => k.toLowerCase().includes(kw.toLowerCase()));
      if (found && String(row[found]).trim()) {
        return String(row[found]).trim();
      }
    }
    return '';
  };

  return rows
    .map((row): HazobRecord | null => {
      const hazard = findCol(row, ['deskripsi', 'hazard', 'description', 'temuan']);
      const observer = findCol(row, ['nama', 'name', 'observer', 'pelapor']);
      if (!hazard && !observer) return null;

      const rawType = findCol(row, ['jenis observasi', 'observation type', 'tipe', 'type']);
      const obsType: ObservationType =
        rawType.toLowerCase().includes('safe') && !rawType.toLowerCase().includes('unsafe') ? 'Safe' : 'Unsafe';
      const actions = findCol(row, ['telah lakukan', 'actions have you taken', 'tindakan langsung', 'immediate']);
      const further = findCol(row, ['harus dilakukan', 'further action', 'tindakan lanjutan']);
      const explicitStatus = findCol(row, ['status']);

      return {
        id: generateId(),
        date: normalizeDate(findCol(row, ['tgl', 'date', 'tanggal'])),
        time: findCol(row, ['jam', 'time']) || '08:00',
        observerName: observer || 'Unknown Observer',
        jobTitle: findCol(row, ['jabatan', 'job title', 'posisi']) || 'Rig Crew',
        observationType: obsType,
        company: normalizeCompany(findCol(row, ['perusahaan', 'company'])),
        location: findCol(row, ['lokasi', 'location']) || 'Rig 20 Area',
        hazardDescription: hazard || '-',
        actionsTaken: actions || '-',
        furtherActions: further || '-',
        category: normalizeCategory(findCol(row, ['jenis bahaya', 'category', 'myosh', 'kategori'])),
        status: inferStatus(obsType, actions, further, explicitStatus),
        sourceFile: filename,
        importedAt: new Date().toISOString(),
      };
    })
    .filter((r): r is HazobRecord => r !== null);
}

/**
 * Reads any dropped Microsoft Outlook file (.msg, .eml, .html, .txt, .xlsx, .csv)
 */
export async function parseDroppedFile(file: File): Promise<ParsedRawEmail> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.msg')) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);

    const resp = await fetch('/api/hazob/parse-msg', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: file.name, base64 }),
    });
    const rawResp = await resp.text();
    let data: {
      error?: string;
      subject?: string;
      sender?: string;
      receivedAt?: string;
      body?: string;
      bodyHtml?: string;
      embeddedMessages?: Array<{
        filename?: string;
        subject?: string;
        sender?: string;
        receivedAt?: string;
        body?: string;
        bodyHtml?: string;
      }>;
    } = {};
    try {
      data = JSON.parse(rawResp);
    } catch {
      throw new Error(`Server returned unexpected response (HTTP ${resp.status}).`);
    }
    if (!resp.ok) {
      throw new Error(data.error || `Failed to parse Outlook .msg file (HTTP ${resp.status}).`);
    }

    const extractCleanText = (body?: string, bodyHtml?: string): string => {
      const htmlText = bodyHtml ? stripHtmlToText(bodyHtml) : '';
      const plainText = (body || '').trim();
      if (htmlText.length > plainText.length + 25) return htmlText;
      return plainText || htmlText;
    };

    const parts: string[] = [];
    const primaryText = extractCleanText(data.body, data.bodyHtml);
    if (primaryText) parts.push(primaryText);

    if (Array.isArray(data.embeddedMessages) && data.embeddedMessages.length > 0) {
      data.embeddedMessages.forEach((emb, idx) => {
        const embText = extractCleanText(emb.body, emb.bodyHtml);
        if (embText) {
          parts.push(
            `--- EMBEDDED OUTLOOK EMAIL ${idx + 1} (${emb.subject || emb.filename || ''}) ---\n${embText}`
          );
        }
      });
    }

    const text = parts.join('\n\n').trim();
    if (!text) {
      throw new Error('Outlook .msg file did not contain readable text content.');
    }

    return {
      filename: file.name,
      fileType: 'msg',
      subject: data.subject || file.name,
      sender: data.sender || '',
      receivedAt: data.receivedAt || new Date().toISOString(),
      text,
    };
  }

  if (lower.endsWith('.eml')) {
    const raw = await file.text();
    return parseEmlString(raw, file.name);
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    const buffer = await file.arrayBuffer();
    const directRecords = parseSpreadsheetBuffer(buffer, file.name);
    return {
      filename: file.name,
      fileType: lower.endsWith('.csv') ? 'csv' : 'xlsx',
      subject: file.name,
      sender: 'Spreadsheet Import',
      receivedAt: new Date().toISOString(),
      text: '',
      directRecords,
    };
  }

  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    const html = await file.text();
    return {
      filename: file.name,
      fileType: 'html',
      subject: file.name,
      sender: '',
      receivedAt: new Date().toISOString(),
      text: stripHtmlToText(html),
    };
  }

  // Fallback .txt or unknown text
  const text = await file.text();
  return {
    filename: file.name,
    fileType: 'txt',
    subject: file.name,
    sender: '',
    receivedAt: new Date().toISOString(),
    text: text.trim(),
  };
}

/**
 * Generates 3 genuine Microsoft Outlook .EML files so users can immediately drag & drop them to test
 */
export function downloadSampleOutlookEmlFiles(): void {
  const samples = [
    {
      filename: 'SCD_Rig20_HazOb_20261128_DroppedObject.eml',
      subject: 'New Response: SCD Rig 20 HazObs - Dropped Object at Monkey Board',
      date: 'Sat, 28 Nov 2026 09:15:00 +0700',
      body: `SCD Rig 20 HazObs - Microsoft Forms Notification
--------------------------------------------------
1. Tgl / Date: 28/11/2026
2. Jam / Time (HH:MM): 09:10
3. Nama / Name: Hendra Wijaya
4. Jabatan / Job Title: Derrickman
5. Jenis Observasi / Observation Type: Unsafe
6. Perusahaan / Company: Silver City Drilling
7. Lokasi / Location: Monkey Board / Derrick Mast
8. Deskripsi bahaya atau perilaku bahaya: Ditemukan pin pengaman (safety pin) pada secondary retention shackle di area Monkey Board kendur dan berpotensi jatuh ke Rig Floor saat tripping pipe.
9. Apa yang anda telah lakukan untuk itu: Segera menghentikan pekerjaan di bawah area derrick (Stop Work), memasang barikade zona bahaya, dan mengencangkan serta mengganti safety pin dengan yang baru bersama Toolpusher.
10. Hal apa lagi yang harus dilakukan menurut anda: Lakukan inspeksi DROPS menyeluruh pada seluruh shackle dan tali pengaman di mast sebelum operasi tripping berikutnya.
11. Jenis Bahaya / Observation Category (myosh): Dropped Object`,
    },
    {
      filename: 'SCD_Rig20_HazOb_20261128_PressureLine.eml',
      subject: 'New Response: SCD Rig 20 HazObs - Mud Pump High Pressure',
      date: 'Sat, 28 Nov 2026 11:42:00 +0700',
      body: `SCD Rig 20 HazObs - Microsoft Forms Notification
--------------------------------------------------
1. Tgl / Date: 28/11/2026
2. Jam / Time (HH:MM): 11:35
3. Nama / Name: Ahmad Fauzi
4. Jabatan / Job Title: Senior Mechanic
5. Jenis Observasi / Observation Type: Unsafe
6. Perusahaan / Company: NOV Oil Field Services
7. Lokasi / Location: Mud Pump #2 Discharge Line
8. Deskripsi bahaya atau perilaku bahaya: Terlihat rembesan ringan pada hammer union 2 inch jalur discharge Mud Pump #2 dan whipcheck belum terpasang sempurna pada hose bypass.
9. Apa yang anda telah lakukan untuk itu: Berkoordinasi dengan Driller untuk depressurize jalur pump #2, memasang tanda bahaya High Pressure, dan mengencangkan whipcheck safety cable.
10. Hal apa lagi yang harus dilakukan menurut anda: Ganti seal ring hammer union saat jadwal maintenance shift malam dan verifikasi pressure test sebelum digunakan kembali.
11. Jenis Bahaya / Observation Category (myosh): Pressure`,
    },
    {
      filename: 'SCD_Rig20_HazOb_20261128_SafeIntervention.eml',
      subject: 'New Response: SCD Rig 20 HazObs - Safe Lifting Crew',
      date: 'Sat, 28 Nov 2026 14:20:00 +0700',
      body: `SCD Rig 20 HazObs - Microsoft Forms Notification
--------------------------------------------------
1. Tgl / Date: 28/11/2026
2. Jam / Time (HH:MM): 14:15
3. Nama / Name: Budi Santoso
4. Jabatan / Job Title: Rig Safety Advisor
5. Jenis Observasi / Observation Type: Safe
6. Perusahaan / Company: Balam Energy
7. Lokasi / Location: Pipe Rack & Catwalk Area
8. Deskripsi bahaya atau perilaku bahaya: Kru crane dan rigger secara konsisten menggunakan tag line ganda saat memindahkan casing 9-5/8 inch, seluruh personel berada di luar zona Line of Fire dan mengenakan APD lengkap.
9. Apa yang anda telah lakukan untuk itu: Memberikan apresiasi langsung kepada Rigger dan Crane Operator serta mendokumentasikan praktik aman sebagai contoh pada Pre-Tour Safety Meeting.
10. Hal apa lagi yang harus dilakukan menurut anda: Pertahankan standar penggunaan tag line ganda dan briefing lift plan sebelum setiap pengangkatan berat.
11. Jenis Bahaya / Observation Category (myosh): Safe Observation`,
    },
  ];

  samples.forEach((sample, idx) => {
    setTimeout(() => {
      const eml = [
        `From: "SCD Rig 20 HazObs" <forms-noreply@silvercitydrilling.com>`,
        `To: "HSE Rig 20" <hse.rig20@silvercitydrilling.com>`,
        `Date: ${sample.date}`,
        `Subject: ${sample.subject}`,
        `MIME-Version: 1.0`,
        `Content-Type: text/plain; charset="UTF-8"`,
        `Content-Transfer-Encoding: 8bit`,
        '',
        sample.body,
      ].join('\r\n');

      const blob = new Blob([eml], { type: 'message/rfc822;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = sample.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, idx * 280);
  });
}
