import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import MsgReaderImport, { type FieldsData } from '@kenjiuno/msgreader';
import { decompressRTF } from '@kenjiuno/decompressrtf';
import ExcelJSImport from 'exceljs';

const ExcelJS =
  (ExcelJSImport as unknown as { default?: typeof ExcelJSImport }).default || ExcelJSImport;

function resolveMsgReader(mod: unknown): typeof MsgReaderImport {
  let cur: unknown = mod;
  while (cur && typeof cur !== 'function' && typeof cur === 'object' && 'default' in cur) {
    cur = (cur as { default: unknown }).default;
  }
  return cur as typeof MsgReaderImport;
}

const MsgReader = resolveMsgReader(MsgReaderImport);

function rtfToReadableText(rtfBytes: Uint8Array): string {
  try {
    const decompressed = decompressRTF(Array.from(rtfBytes));
    const rtfStr = Buffer.from(decompressed).toString('latin1');

    // If Outlook encapsulated HTML inside RTF (\fromhtml1), extract htmltag segments + literal text
    if (rtfStr.includes('\\fromhtml')) {
      const cleaned = rtfStr
        .replace(/\{\\\*\\htmltag\d+\s*([^}]*)\}/g, '$1')
        .replace(/\\par\b/g, '\n')
        .replace(/\\line\b/g, '\n')
        .replace(/\\tab\b/g, '\t')
        .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
        .replace(/\{\\[^{}]*\}/g, '')
        .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
        .replace(/[{}]/g, '');
      return cleaned.trim();
    }

    // Standard plain RTF strip
    return rtfStr
      .replace(/\\par[d]?/g, '\n')
      .replace(/\\tab/g, '\t')
      .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\{\\[^{}]*\}/g, '')
      .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
      .replace(/[{}]/g, '')
      .trim();
  } catch {
    return '';
  }
}

function extractMsgFields(data: FieldsData, fallbackFilename: string) {
  let bodyHtml = data.bodyHtml || '';
  if (!bodyHtml && data.html && data.html.length > 0) {
    bodyHtml = Buffer.from(data.html).toString('utf8');
  }
  let body = data.body || '';
  if (!body.trim() && !bodyHtml.trim() && data.compressedRtf && data.compressedRtf.length > 0) {
    const rtfText = rtfToReadableText(data.compressedRtf);
    if (/<html|<body|<table|<div|<p/i.test(rtfText)) {
      bodyHtml = rtfText;
    } else {
      body = rtfText;
    }
  }

  return {
    filename: fallbackFilename,
    subject: data.subject || fallbackFilename,
    sender: data.senderName || data.senderSmtpAddress || data.senderEmail || '',
    receivedAt:
      data.creationTime ||
      data.messageDeliveryTime ||
      data.clientSubmitTime ||
      new Date().toISOString(),
    body,
    bodyHtml,
  };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';

const HAZOB_CATEGORIES = [
  'Dropped Object',
  'Personal Intervention',
  'Equipment Failure',
  'Housekeeping',
  'Suspended Loads',
  'Trips/ Slips',
  'Safe Observation',
  'Pressure',
  'Equipment Damage',
  'Line of Fire',
  'Environmental',
];

const HAZOB_COMPANIES = [
  'Silver City Drilling',
  'Balam Energy',
  'Duta Wakate',
  'HRP Citic',
  'ATHOTAMA',
  'Shadiq Gemilang',
  'Abdi Sarana Nusa',
  'Dwi Cipta Usaha',
  'Salawati Motorindo',
  'Baker Cementing',
  'Medika Plaza',
  'Gada Nusantara Security',
  'NOV Oil Field Services',
  'GEOLOG Indonesia',
  'Solusi Bangun Indonesia (SBI)',
  'Baker Hughes DD',
  'Revolutek Dananjaya Mandiri',
];

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('DEADLINE_EXCEEDED') ||
        msg.includes('fetch failed');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function formatApiError(err: unknown): { status: number; error: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('GEMINI_API_KEY')) {
    return {
      status: 403,
      error: 'Gemini API key error. Please check your API key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      error: 'Gemini API quota exceeded. Please try again shortly or check your API quota in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    error: raw || 'Failed to process AI request.',
  };
}

const app = express();
app.use(express.json({ limit: '50mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// 0. Parse native Microsoft Outlook .msg binary files on the server (Node.js Buffer support)
app.post('/api/hazob/parse-msg', (req, res) => {
  try {
    const base64 = req.body?.base64 as string | undefined;
    const filename = (req.body?.filename as string | undefined) || 'outlook.msg';
    if (!base64) {
      res.status(400).json({ error: 'No .msg file data provided.' });
      return;
    }

    const buffer = Buffer.from(base64, 'base64');
    const arrayBuffer = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength
    );
    const reader = new MsgReader(arrayBuffer);
    const data = reader.getFileData();

    if (data.error) {
      res.status(422).json({ error: `Invalid Outlook .msg file: ${data.error}` });
      return;
    }

    const primary = extractMsgFields(data, filename);

    // Also extract any embedded/attached .msg emails (e.g. forwarded batch of HazOb emails)
    const embeddedMessages: Array<ReturnType<typeof extractMsgFields>> = [];
    if (Array.isArray(data.attachments)) {
      for (const att of data.attachments) {
        if (att.innerMsgContent && att.innerMsgContentFields) {
          embeddedMessages.push(
            extractMsgFields(
              att.innerMsgContentFields,
              att.fileName || att.name || `${filename} (embedded)`
            )
          );
        }
      }
    }

    res.json({
      ...primary,
      embeddedMessages,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to parse Outlook .msg file.';
    res.status(422).json({ error: msg });
  }
});

// 1. Extract structured HazOb records from Outlook email text (.msg / .eml / .html / .txt / pasted)
app.post('/api/hazob/extract', async (req, res) => {
  try {
    const emails = req.body?.emails as Array<{
      filename: string;
      subject?: string;
      sender?: string;
      receivedAt?: string;
      text: string;
    }>;

    if (!Array.isArray(emails) || emails.length === 0) {
      res.status(400).json({ error: 'No email content provided for extraction.' });
      return;
    }

    const ai = getAiClient();
    const allExtracted: Array<Record<string, unknown>> = [];

    // Process in batches of 8 emails to keep JSON responses crisp and fast
    const batchSize = 8;
    for (let i = 0; i < emails.length; i += batchSize) {
      const batch = emails.slice(i, i + batchSize);
      const emailPayload = batch
        .map(
          (e, idx) =>
            `--- EMAIL ${idx + 1} ---\nFilename: ${e.filename}\nSubject: ${e.subject || ''}\nSender: ${e.sender || ''}\nEmail Date: ${e.receivedAt || ''}\nBody:\n${(e.text || '').slice(0, 6000)}`
        )
        .join('\n\n');

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Extract all Hazard Observation (HazOb) card records from the following Microsoft Outlook emails from "SCD Rig 20 HazObs" (Silver City Drilling).\n\n${emailPayload}`,
          config: {
            systemInstruction: `You are an Oil & Gas HSE Data Extraction Specialist for Silver City Drilling (SCD Rig 20 HazObs).
Extract every Hazard Observation card from the provided Outlook emails into structured JSON.
A single email may contain 1 HazOb submission (from Microsoft Forms / Power Automate notification) or multiple forwarded submissions.

Field mapping rules matching SCD Rig 20 HazObs Form:
1. date: dd/MM/yyyy format (fallback to Email Date if missing).
2. time: HH:MM 24-hour format (e.g. "14:30").
3. observerName: Full name of the observer (field "Nama / Name").
4. jobTitle: Job title/position (field "Jabatan / Job Title", e.g., Floorman, Derrickman, HSE Officer, Roughneck, Mechanic, Electrician, Driller, Toolpusher).
5. observationType: Strictly "Safe" or "Unsafe".
6. company: Match closest official company from: ${HAZOB_COMPANIES.join(', ')}. If another company is explicitly written, keep its exact name.
7. location: Rig area / location (field "Lokasi / Location").
8. hazardDescription: Exact description of the hazard or safe behavior observed (preserve original language, do not translate during extraction).
9. actionsTaken: Immediate actions taken by the observer (preserve original language).
10. furtherActions: Recommended further actions (preserve original language; use "-" if none stated).
11. category: MUST be strictly one of: ${HAZOB_CATEGORIES.join(', ')}. Infer the best myosh category if missing.
12. status: Infer "Closed" if it is a Safe Observation or if immediate action completely resolved the hazard with no further follow-up needed. Infer "In Progress" if temporary control was applied and maintenance/supervisor follow-up is underway. Infer "Open" if the hazard still requires further corrective action or repair.
13. sourceFile: Exact Filename from the email header.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                records: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      date: { type: Type.STRING },
                      time: { type: Type.STRING },
                      observerName: { type: Type.STRING },
                      jobTitle: { type: Type.STRING },
                      observationType: { type: Type.STRING, enum: ['Safe', 'Unsafe'] },
                      company: { type: Type.STRING },
                      location: { type: Type.STRING },
                      hazardDescription: { type: Type.STRING },
                      actionsTaken: { type: Type.STRING },
                      furtherActions: { type: Type.STRING },
                      category: { type: Type.STRING, enum: HAZOB_CATEGORIES },
                      status: { type: Type.STRING, enum: ['Open', 'In Progress', 'Closed'] },
                      sourceFile: { type: Type.STRING },
                    },
                    required: [
                      'date',
                      'time',
                      'observerName',
                      'jobTitle',
                      'observationType',
                      'company',
                      'location',
                      'hazardDescription',
                      'actionsTaken',
                      'furtherActions',
                      'category',
                      'status',
                      'sourceFile',
                    ],
                  },
                },
              },
              required: ['records'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{"records":[]}').trim());
      if (Array.isArray(parsed.records)) {
        allExtracted.push(...parsed.records);
      }
    }

    res.json({ records: allExtracted });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.error });
  }
});

// 2. AI Best HazOb Selection (Top 3 ranked with HSE scoring criteria & bilingual rationale)
app.post('/api/hazob/evaluate-best', async (req, res) => {
  try {
    const records = req.body?.records as Array<{
      id: string;
      date: string;
      time: string;
      observerName: string;
      jobTitle: string;
      observationType: string;
      company: string;
      location: string;
      hazardDescription: string;
      actionsTaken: string;
      furtherActions: string;
      category: string;
      status: string;
    }>;

    if (!Array.isArray(records) || records.length === 0) {
      res.status(400).json({ error: 'At least one HazOb record is required for AI evaluation.' });
      return;
    }

    const ai = getAiClient();
    const compactRecords = records.slice(0, 80).map((r) => ({
      id: r.id,
      date: r.date,
      observerName: r.observerName,
      jobTitle: r.jobTitle,
      company: r.company,
      observationType: r.observationType,
      category: r.category,
      location: r.location,
      hazardDescription: r.hazardDescription,
      actionsTaken: r.actionsTaken,
      furtherActions: r.furtherActions,
      status: r.status,
    }));

    const topCount = Math.min(3, compactRecords.length);

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Evaluate the following ${compactRecords.length} Hazard Observation (HazOb) cards from Silver City Drilling Rig 20 and select the Top ${topCount} Best HazOb Card(s) for the Best HazOb Recognition Award.\n\nRecords JSON:\n${JSON.stringify(compactRecords)}`,
        config: {
          systemInstruction: `You are a Senior Drilling Rig HSE Superintendent evaluating frontline Hazard Observation (HazOb) cards for Silver City Drilling Rig 20.
Evaluate all provided cards objectively using three transparent oil & gas HSE criteria (each scored 0-100):
1. hazardImpactScore: Potential severity prevented & clarity of hazard description (high weight for catching HiPo risks like Dropped Object, Line of Fire, Pressure, Suspended Loads, Equipment Failure, or exemplary Personal Intervention).
2. interventionScore: Proactiveness and effectiveness of immediate action taken on site (e.g., Stop Work Authority, barricading, immediate correction, coaching crew).
3. recommendationScore: Quality, specificity, and preventive value of further actions proposed (engineering/administrative controls, JSA/SOP updates, preventive maintenance).

Calculate totalScore as weighted average (40% hazardImpact + 35% intervention + 25% recommendation), rounded to integer.
Return the exact top ${topCount} distinct recordIds ranked 1 to ${topCount} (highest totalScore first).
Provide clear, concise, authoritative bilingual explanations in BOTH Indonesian (Id fields) and English (En fields). Every recordId MUST match an exact id from the provided JSON.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummaryId: {
                type: Type.STRING,
                description: '2-3 sentence executive summary in Indonesian explaining overall quality of observations and why the #1 winner stands out.',
              },
              executiveSummaryEn: {
                type: Type.STRING,
                description: '2-3 sentence executive summary in English explaining overall quality of observations and why the #1 winner stands out.',
              },
              winners: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    rank: { type: Type.INTEGER },
                    recordId: { type: Type.STRING },
                    totalScore: { type: Type.INTEGER },
                    hazardImpactScore: { type: Type.INTEGER },
                    interventionScore: { type: Type.INTEGER },
                    recommendationScore: { type: Type.INTEGER },
                    titleId: { type: Type.STRING, description: 'Short award highlight headline in Indonesian (max 10 words).' },
                    titleEn: { type: Type.STRING, description: 'Short award highlight headline in English (max 10 words).' },
                    rationaleId: { type: Type.STRING, description: '2-3 sentences in Indonesian explaining why this HazOb won.' },
                    rationaleEn: { type: Type.STRING, description: '2-3 sentences in English explaining why this HazOb won.' },
                    safetyTakeawayId: { type: Type.STRING, description: '1 concise lesson learned in Indonesian for toolbox talk.' },
                    safetyTakeawayEn: { type: Type.STRING, description: '1 concise lesson learned in English for toolbox talk.' },
                  },
                  required: [
                    'rank',
                    'recordId',
                    'totalScore',
                    'hazardImpactScore',
                    'interventionScore',
                    'recommendationScore',
                    'titleId',
                    'titleEn',
                    'rationaleId',
                    'rationaleEn',
                    'safetyTakeawayId',
                    'safetyTakeawayEn',
                  ],
                },
              },
            },
            required: ['executiveSummaryId', 'executiveSummaryEn', 'winners'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const validIds = new Set(compactRecords.map((r) => r.id));
    const filteredWinners = Array.isArray(parsed.winners)
      ? parsed.winners
          .filter((w: { recordId: string }) => validIds.has(w.recordId))
          .slice(0, 3)
          .map((w: Record<string, unknown>, idx: number) => ({
            ...w,
            rank: (idx + 1) as 1 | 2 | 3,
          }))
      : [];

    res.json({
      evaluatedAt: new Date().toISOString(),
      totalEvaluated: compactRecords.length,
      executiveSummaryId: parsed.executiveSummaryId || '',
      executiveSummaryEn: parsed.executiveSummaryEn || '',
      winners: filteredWinners,
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.error });
  }
});

// 3. AI Bilingual HSE Translator (Indonesian <-> English)
app.post('/api/hazob/translate', async (req, res) => {
  try {
    const items = req.body?.items as Array<{
      id: string;
      location: string;
      hazardDescription: string;
      actionsTaken: string;
      furtherActions: string;
    }>;
    const targetLanguage = req.body?.targetLanguage === 'id' ? 'id' : 'en';

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'No records provided for translation.' });
      return;
    }

    const ai = getAiClient();
    const targetLabel = targetLanguage === 'en' ? 'English' : 'Indonesian (Bahasa Indonesia)';
    const allTranslations: Array<{
      id: string;
      location: string;
      hazardDescription: string;
      actionsTaken: string;
      furtherActions: string;
    }> = [];

    const batchSize = 15;
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Translate the following Oil & Gas drilling rig HazOb fields into accurate, professional HSE ${targetLabel}.\n\nItems:\n${JSON.stringify(batch)}`,
          config: {
            systemInstruction: `You are an Oil & Gas Drilling Rig HSE Translator for Silver City Drilling Rig 20.
Translate each item's location, hazardDescription, actionsTaken, and furtherActions into natural, professional HSE ${targetLabel}.
Keep standard oilfield acronyms and proper equipment names accurate (e.g., BOP, Rig Floor, Mud Pit, Shaker House, Catwalk, Pipe Rack, JSA, LOTO, PTW, PPE/APD, Sling, Shackle, Forklift, Derrick).
If a field is "-" or empty, keep it as "-".
Return exact matching "id" values for every item.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                translations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      location: { type: Type.STRING },
                      hazardDescription: { type: Type.STRING },
                      actionsTaken: { type: Type.STRING },
                      furtherActions: { type: Type.STRING },
                    },
                    required: ['id', 'location', 'hazardDescription', 'actionsTaken', 'furtherActions'],
                  },
                },
              },
              required: ['translations'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{"translations":[]}').trim());
      if (Array.isArray(parsed.translations)) {
        allTranslations.push(...parsed.translations);
      }
    }

    res.json({ targetLanguage, translations: allTranslations });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.error });
  }
});

// 4. Generate Executive Excel Dashboard Workbook with Embedded Charts & Live Daily/Weekly Target Formulas
app.post('/api/hazob/export-dashboard-excel', async (req, res) => {
  try {
    const body = req.body || {};
    const uiLang: 'id' | 'en' = body.uiLang === 'en' ? 'en' : 'id';
    const isId = uiLang === 'id';
    const periodLabel = String(body.periodLabel || (isId ? 'Semua Periode' : 'All Periods'));
    const periodDays = Math.max(1, Math.round(Number(body.periodDays) || 1));

    const summary = body.summary || {};
    const companyRows: Array<{
      company: string;
      dailyTarget: number;
      weeklyTarget: number;
      periodTarget: number;
      actual: number;
      missed: boolean;
    }> = Array.isArray(body.companyRows) ? body.companyRows : [];
    const categoryRows: Array<{
      category: string;
      total: number;
      unsafe: number;
      safe: number;
      open: number;
    }> = Array.isArray(body.categoryRows) ? body.categoryRows : [];
    const trendRows: Array<{ date: string; unsafe: number; safe: number }> = Array.isArray(
      body.trendRows
    )
      ? body.trendRows
      : [];
    const topLocations: Array<{ location: string; total: number; open: number }> = Array.isArray(
      body.topLocations
    )
      ? body.topLocations
      : [];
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
    }> = Array.isArray(body.weeklyBestRows) ? body.weeklyBestRows : [];
    const recapRows: Array<{
      date: string;
      time: string;
      observerName: string;
      jobTitle: string;
      observationType: string;
      company: string;
      location: string;
      category: string;
      hazardDescription: string;
      actionsTaken: string;
      furtherActions: string;
      status: string;
      sourceFile: string;
    }> = Array.isArray(body.recapRows) ? body.recapRows : [];
    const charts = (body.charts || {}) as {
      categoryPng?: string;
      trendPng?: string;
      companyPng?: string;
      statusPng?: string;
    };

    const wb = new ExcelJS.Workbook();
    wb.creator = 'SCD Rig 20 HazObs Analytics';
    wb.created = new Date();

    const thinBorder = {
      top: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
      bottom: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
      left: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    };

    const headerFill = {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: 'FF0F172A' },
    };
    const brandFill = {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: 'FFC2410C' },
    };
    const softSlateFill = {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: 'FFF8FAFC' },
    };

    const stripPngPrefix = (dataUrl?: string): string | null => {
      if (!dataUrl || typeof dataUrl !== 'string') return null;
      const idx = dataUrl.indexOf('base64,');
      const raw = idx >= 0 ? dataUrl.slice(idx + 7) : dataUrl;
      return raw.length > 100 ? raw : null;
    };

    // =========================================================================
    // SHEET 1: Dashboard Analitik (KPIs + 4 Embedded Charts + Highlights)
    // =========================================================================
    const wsDash = wb.addWorksheet(isId ? 'Dashboard Analitik' : 'Analytics Dashboard', {
      views: [{ showGridLines: false }],
    });

    wsDash.columns = [
      { width: 14 }, // A
      { width: 14 }, // B
      { width: 14 }, // C
      { width: 14 }, // D
      { width: 14 }, // E
      { width: 14 }, // F
      { width: 3 },  // G spacer
      { width: 14 }, // H
      { width: 14 }, // I
      { width: 14 }, // J
      { width: 14 }, // K
      { width: 14 }, // L
      { width: 14 }, // M
    ];

    // Title Banner
    wsDash.mergeCells('A1:M1');
    wsDash.getRow(1).height = 28;
    const titleCell = wsDash.getCell('A1');
    titleCell.value = 'SILVER CITY DRILLING · RIG 20 HAZOBS ANALYTICS DASHBOARD';
    titleCell.fill = brandFill;
    titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    wsDash.mergeCells('A2:M2');
    wsDash.getRow(2).height = 20;
    const subCell = wsDash.getCell('A2');
    subCell.value = isId
      ? `Periode Aktif: ${periodLabel} (${periodDays} hari) · Dicetak: ${new Date().toLocaleDateString('id-ID')}`
      : `Active Period: ${periodLabel} (${periodDays} days) · Generated: ${new Date().toLocaleDateString('en-GB')}`;
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF9A3412' } };
    subCell.font = { name: 'Calibri', size: 10, color: { argb: 'FFFFEDD5' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    wsDash.getRow(3).height = 10;

    // 6 Executive KPI Cards across rows 4-5
    const kpiCards = [
      {
        rangeLabel: 'A4:B4',
        rangeVal: 'A5:B5',
        label: isId ? 'TOTAL OBSERVASI' : 'TOTAL OBSERVATIONS',
        value: Number(summary.total) || 0,
        numFmt: '#,##0',
        valColor: 'FF0F172A',
        bg: 'FFFFFFFF',
      },
      {
        rangeLabel: 'C4:D4',
        rangeVal: 'C5:D5',
        label: isId ? 'UNSAFE ACT / COND.' : 'UNSAFE ACT / COND.',
        value: Number(summary.unsafeCount) || 0,
        numFmt: '#,##0',
        valColor: 'FFC2410C',
        bg: 'FFFFF7ED',
      },
      {
        rangeLabel: 'E4:F4',
        rangeVal: 'E5:F5',
        label: isId ? 'SAFE OBSERVATION' : 'SAFE OBSERVATIONS',
        value: Number(summary.safeCount) || 0,
        numFmt: '#,##0',
        valColor: 'FF15803D',
        bg: 'FFF0FDF4',
      },
      {
        rangeLabel: 'H4:I4',
        rangeVal: 'H5:I5',
        label: isId ? 'TEMUAN OPEN' : 'OPEN FINDINGS',
        value: Number(summary.openCount) || 0,
        numFmt: '#,##0',
        valColor: 'FFDC2626',
        bg: 'FFFEF2F2',
      },
      {
        rangeLabel: 'J4:K4',
        rangeVal: 'J5:K5',
        label: isId ? 'RASIO CLOSED' : 'CLOSURE RATE',
        value: (Number(summary.closureRate) || 0) / 100,
        numFmt: '0%',
        valColor: 'FF0F172A',
        bg: 'FFFFFFFF',
      },
      {
        rangeLabel: 'L4:M4',
        rangeVal: 'L5:M5',
        label: isId ? 'BELUM CAPAI TARGET' : 'BELOW TARGET',
        value: Number(summary.missedTargetsCount) || 0,
        numFmt: '#,##0',
        valColor: (Number(summary.missedTargetsCount) || 0) > 0 ? 'FFDC2626' : 'FF15803D',
        bg: (Number(summary.missedTargetsCount) || 0) > 0 ? 'FFFEF2F2' : 'FFF0FDF4',
      },
    ];

    wsDash.getRow(4).height = 18;
    wsDash.getRow(5).height = 28;
    for (const card of kpiCards) {
      wsDash.mergeCells(card.rangeLabel);
      wsDash.mergeCells(card.rangeVal);
      const lblCell = wsDash.getCell(card.rangeLabel.split(':')[0]);
      lblCell.value = card.label;
      lblCell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF64748B' } };
      lblCell.alignment = { vertical: 'bottom', horizontal: 'center' };
      lblCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: card.bg } };
      lblCell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };

      const valCell = wsDash.getCell(card.rangeVal.split(':')[0]);
      valCell.value = card.value;
      valCell.numFmt = card.numFmt;
      valCell.font = { name: 'Calibri', size: 18, bold: true, color: { argb: card.valColor } };
      valCell.alignment = { vertical: 'middle', horizontal: 'center' };
      valCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: card.bg } };
      valCell.border = {
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    }

    // Reserve uniform row heights for the 2x2 diagram grid (rows 7 to 39)
    for (let r = 6; r <= 40; r++) {
      wsDash.getRow(r).height = 18;
    }

    const embedChart = (
      base64Raw: string | null,
      col: number,
      row: number,
      width: number,
      height: number
    ) => {
      if (!base64Raw) return;
      const imageId = wb.addImage({
        base64: base64Raw,
        extension: 'png',
      });
      wsDash.addImage(imageId, {
        tl: { col, row },
        ext: { width, height },
      });
    };

    embedChart(stripPngPrefix(charts.categoryPng), 0, 6.2, 540, 304);
    embedChart(stripPngPrefix(charts.trendPng), 7, 6.2, 540, 304);
    embedChart(stripPngPrefix(charts.companyPng), 0, 22.8, 540, 315);
    embedChart(stripPngPrefix(charts.statusPng), 7, 22.8, 540, 315);

    // Below diagrams (row 41+): Missed Targets Alert Table (A..F) + Top Locations Table (H..M)
    const tableStartRow = 41;
    wsDash.mergeCells(`A${tableStartRow}:F${tableStartRow}`);
    wsDash.getRow(tableStartRow).height = 22;
    const missedTitle = wsDash.getCell(`A${tableStartRow}`);
    missedTitle.value = isId
      ? 'PERUSAHAAN BELUM MENCAPAI TARGET AKUMULASI'
      : 'COMPANIES BELOW ACCUMULATED TARGET';
    missedTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF991B1B' } };
    missedTitle.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    missedTitle.alignment = { vertical: 'middle', indent: 1 };

    wsDash.mergeCells(`H${tableStartRow}:M${tableStartRow}`);
    const locTitle = wsDash.getCell(`H${tableStartRow}`);
    locTitle.value = isId ? 'LOKASI PALING SERING DILAPORKAN' : 'TOP OBSERVED LOCATIONS';
    locTitle.fill = headerFill;
    locTitle.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    locTitle.alignment = { vertical: 'middle', indent: 1 };

    const hdrRow = tableStartRow + 1;
    wsDash.getRow(hdrRow).height = 20;
    const missedHeaders = isId
      ? ['Perusahaan', 'Target/Hari', 'Target/Mgg', 'Target Periode', 'Aktual', 'Kurang']
      : ['Company', 'Daily Tgt', 'Weekly Tgt', 'Period Tgt', 'Actual', 'Shortfall'];
    missedHeaders.forEach((h, idx) => {
      const c = wsDash.getCell(hdrRow, idx + 1);
      c.value = h;
      c.fill = softSlateFill;
      c.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF334155' } };
      c.alignment = { vertical: 'middle', horizontal: idx === 0 ? 'left' : 'center' };
      c.border = thinBorder;
    });

    wsDash.mergeCells(`H${hdrRow}:K${hdrRow}`);
    const locHdr1 = wsDash.getCell(`H${hdrRow}`);
    locHdr1.value = isId ? 'Lokasi Rig' : 'Rig Location';
    locHdr1.fill = softSlateFill;
    locHdr1.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF334155' } };
    locHdr1.alignment = { vertical: 'middle', horizontal: 'left' };
    locHdr1.border = thinBorder;

    const locHdr2 = wsDash.getCell(`L${hdrRow}`);
    locHdr2.value = 'Total';
    locHdr2.fill = softSlateFill;
    locHdr2.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF334155' } };
    locHdr2.alignment = { vertical: 'middle', horizontal: 'center' };
    locHdr2.border = thinBorder;

    const locHdr3 = wsDash.getCell(`M${hdrRow}`);
    locHdr3.value = 'Open';
    locHdr3.fill = softSlateFill;
    locHdr3.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF334155' } };
    locHdr3.alignment = { vertical: 'middle', horizontal: 'center' };
    locHdr3.border = thinBorder;

    const missedList = companyRows.filter((c) => c.missed);
    if (missedList.length === 0) {
      const rIdx = hdrRow + 1;
      wsDash.mergeCells(`A${rIdx}:F${rIdx}`);
      const okCell = wsDash.getCell(`A${rIdx}`);
      okCell.value = isId
        ? 'Seluruh perusahaan telah mencapai target pada periode ini.'
        : 'All companies achieved their target for this period.';
      okCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF15803D' } };
      okCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
      okCell.border = thinBorder;
    } else {
      missedList.slice(0, 12).forEach((m, i) => {
        const rIdx = hdrRow + 1 + i;
        wsDash.getRow(rIdx).height = 19;
        const vals = [
          m.company,
          m.dailyTarget,
          m.weeklyTarget,
          m.periodTarget,
          m.actual,
          Math.max(0, m.periodTarget - m.actual),
        ];
        vals.forEach((v, colIdx) => {
          const cell = wsDash.getCell(rIdx, colIdx + 1);
          cell.value = v;
          cell.font = {
            name: 'Calibri',
            size: 9.5,
            bold: colIdx === 5,
            color: { argb: colIdx === 5 ? 'FFDC2626' : 'FF0F172A' },
          };
          cell.alignment = { vertical: 'middle', horizontal: colIdx === 0 ? 'left' : 'center' };
          cell.border = thinBorder;
        });
      });
    }

    topLocations.slice(0, 10).forEach((loc, i) => {
      const rIdx = hdrRow + 1 + i;
      wsDash.mergeCells(`H${rIdx}:K${rIdx}`);
      const cName = wsDash.getCell(`H${rIdx}`);
      cName.value = loc.location;
      cName.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
      cName.alignment = { vertical: 'middle', horizontal: 'left' };
      cName.border = thinBorder;

      const cTot = wsDash.getCell(`L${rIdx}`);
      cTot.value = loc.total;
      cTot.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
      cTot.alignment = { vertical: 'middle', horizontal: 'center' };
      cTot.border = thinBorder;

      const cOpen = wsDash.getCell(`M${rIdx}`);
      cOpen.value = loc.open;
      cOpen.font = {
        name: 'Calibri',
        size: 9.5,
        bold: loc.open > 0,
        color: { argb: loc.open > 0 ? 'FFDC2626' : 'FF64748B' },
      };
      cOpen.alignment = { vertical: 'middle', horizontal: 'center' };
      cOpen.border = thinBorder;
    });

    // =========================================================================
    // SHEET 2: Partisipasi & Target (Live Excel Formulas for Daily -> Weekly -> Period)
    // =========================================================================
    const wsTarget = wb.addWorksheet(isId ? 'Partisipasi & Target' : 'Participation & Targets');
    wsTarget.columns = [
      { width: 6 },  // A No
      { width: 32 }, // B Company
      { width: 15 }, // C Daily Target
      { width: 19 }, // D Weekly Target (x7)
      { width: 17 }, // E Period Target
      { width: 13 }, // F Actual
      { width: 16 }, // G Avg / Day
      { width: 15 }, // H Achievement %
      { width: 13 }, // I Variance
      { width: 18 }, // J Status
    ];

    wsTarget.mergeCells('A1:J1');
    wsTarget.getRow(1).height = 26;
    const tBanner = wsTarget.getCell('A1');
    tBanner.value = isId
      ? 'REKAP PARTISIPASI & TARGET HARIAN / MINGGUAN PERUSAHAAN — SCD RIG 20'
      : 'COMPANY DAILY / WEEKLY PARTICIPATION & TARGET TRACKER — SCD RIG 20';
    tBanner.fill = brandFill;
    tBanner.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    tBanner.alignment = { vertical: 'middle', indent: 1 };

    wsTarget.mergeCells('A2:B2');
    wsTarget.getCell('A2').value = isId ? 'Periode Aktif:' : 'Active Period:';
    wsTarget.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } };
    wsTarget.mergeCells('C2:J2');
    wsTarget.getCell('C2').value = periodLabel;
    wsTarget.getCell('C2').font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };

    wsTarget.mergeCells('A3:B3');
    wsTarget.getCell('A3').value = isId ? 'Jumlah Hari Periode:' : 'Period Days:';
    wsTarget.getCell('A3').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } };
    const daysCell = wsTarget.getCell('C3');
    daysCell.value = periodDays;
    daysCell.numFmt = '#,##0';
    daysCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFC2410C' } };
    daysCell.alignment = { horizontal: 'center' };
    daysCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } };
    daysCell.border = thinBorder;

    wsTarget.mergeCells('D3:J3');
    wsTarget.getCell('D3').value = isId
      ? 'Ubah angka Target / Hari di kolom C untuk otomatis menghitung ulang Target Mingguan (×7) & Target Periode.'
      : 'Edit Daily Target in Column C to automatically recalculate Weekly (×7) & Period Targets.';
    wsTarget.getCell('D3').font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF64748B' } };

    const targetHeaders = isId
      ? [
          'No',
          'Perusahaan',
          'Target / Hari',
          'Target / Minggu (×7)',
          'Target Periode',
          'Aktual',
          'Rata-rata / Hari',
          'Pencapaian',
          'Selisih',
          'Status Target',
        ]
      : [
          'No',
          'Company',
          'Daily Target',
          'Weekly Target (×7)',
          'Period Target',
          'Actual',
          'Avg / Day',
          'Achievement',
          'Variance',
          'Target Status',
        ];

    wsTarget.getRow(5).height = 24;
    targetHeaders.forEach((h, i) => {
      const c = wsTarget.getCell(5, i + 1);
      c.value = h;
      c.fill = headerFill;
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      c.alignment = { vertical: 'middle', horizontal: i === 1 ? 'left' : 'center', wrapText: true };
      c.border = thinBorder;
    });

    const startRow = 6;
    const statusOk = isId ? 'Tercapai' : 'Achieved';
    const statusMiss = isId ? 'Belum Tercapai' : 'Below Target';
    const statusNone = isId ? 'Tanpa Target' : 'No Target';

    companyRows.forEach((row, idx) => {
      const r = startRow + idx;
      wsTarget.getRow(r).height = 20;

      wsTarget.getCell(r, 1).value = idx + 1;
      wsTarget.getCell(r, 2).value = row.company;
      wsTarget.getCell(r, 3).value = row.dailyTarget;
      wsTarget.getCell(r, 4).value = { formula: `C${r}*7`, result: row.weeklyTarget };
      wsTarget.getCell(r, 5).value = { formula: `C${r}*$C$3`, result: row.periodTarget };
      wsTarget.getCell(r, 6).value = row.actual;
      wsTarget.getCell(r, 7).value = {
        formula: `IF($C$3>0,F${r}/$C$3,0)`,
        result: periodDays > 0 ? Number((row.actual / periodDays).toFixed(2)) : 0,
      };
      wsTarget.getCell(r, 8).value = {
        formula: `IF(E${r}>0,F${r}/E${r},0)`,
        result: row.periodTarget > 0 ? row.actual / row.periodTarget : 0,
      };
      wsTarget.getCell(r, 9).value = {
        formula: `IF(E${r}>0,F${r}-E${r},0)`,
        result: row.periodTarget > 0 ? row.actual - row.periodTarget : 0,
      };
      const statusResult =
        row.dailyTarget <= 0 ? statusNone : row.actual >= row.periodTarget ? statusOk : statusMiss;
      wsTarget.getCell(r, 10).value = {
        formula: `IF(C${r}<=0,"${statusNone}",IF(F${r}>=E${r},"${statusOk}","${statusMiss}"))`,
        result: statusResult,
      };

      for (let col = 1; col <= 10; col++) {
        const cell = wsTarget.getCell(r, col);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
        cell.alignment = { vertical: 'middle', horizontal: col === 2 ? 'left' : 'center' };
        cell.border = thinBorder;
        if (idx % 2 === 1) {
          cell.fill = softSlateFill;
        }
      }

      wsTarget.getCell(r, 3).numFmt = '#,##0';
      wsTarget.getCell(r, 4).numFmt = '#,##0';
      wsTarget.getCell(r, 5).numFmt = '#,##0';
      wsTarget.getCell(r, 6).numFmt = '#,##0';
      wsTarget.getCell(r, 7).numFmt = '0.0';
      wsTarget.getCell(r, 8).numFmt = '0%';
      wsTarget.getCell(r, 9).numFmt = '+#,##0;-#,##0;0';

      const statusCell = wsTarget.getCell(r, 10);
      if (statusResult === statusMiss) {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        statusCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
      } else if (statusResult === statusOk) {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        statusCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF15803D' } };
      } else {
        statusCell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF64748B' } };
      }
    });

    // Total Row
    const lastDataRow = startRow + Math.max(0, companyRows.length - 1);
    const totalRowIdx = companyRows.length > 0 ? lastDataRow + 1 : startRow;
    wsTarget.getRow(totalRowIdx).height = 23;
    const sumDaily = companyRows.reduce((s, c) => s + c.dailyTarget, 0);
    const sumWeekly = sumDaily * 7;
    const sumPeriod = sumDaily * periodDays;
    const sumActual = companyRows.reduce((s, c) => s + c.actual, 0);

    wsTarget.getCell(totalRowIdx, 1).value = '';
    wsTarget.getCell(totalRowIdx, 2).value = 'TOTAL RIG 20';
    if (companyRows.length > 0) {
      wsTarget.getCell(totalRowIdx, 3).value = {
        formula: `SUM(C${startRow}:C${lastDataRow})`,
        result: sumDaily,
      };
      wsTarget.getCell(totalRowIdx, 4).value = {
        formula: `SUM(D${startRow}:D${lastDataRow})`,
        result: sumWeekly,
      };
      wsTarget.getCell(totalRowIdx, 5).value = {
        formula: `SUM(E${startRow}:E${lastDataRow})`,
        result: sumPeriod,
      };
      wsTarget.getCell(totalRowIdx, 6).value = {
        formula: `SUM(F${startRow}:F${lastDataRow})`,
        result: sumActual,
      };
      wsTarget.getCell(totalRowIdx, 7).value = {
        formula: `IF($C$3>0,F${totalRowIdx}/$C$3,0)`,
        result: periodDays > 0 ? Number((sumActual / periodDays).toFixed(2)) : 0,
      };
      wsTarget.getCell(totalRowIdx, 8).value = {
        formula: `IF(E${totalRowIdx}>0,F${totalRowIdx}/E${totalRowIdx},0)`,
        result: sumPeriod > 0 ? sumActual / sumPeriod : 0,
      };
      wsTarget.getCell(totalRowIdx, 9).value = {
        formula: `F${totalRowIdx}-E${totalRowIdx}`,
        result: sumActual - sumPeriod,
      };
      wsTarget.getCell(totalRowIdx, 10).value = {
        formula: `IF(E${totalRowIdx}<=0,"${statusNone}",IF(F${totalRowIdx}>=E${totalRowIdx},"${statusOk}","${statusMiss}"))`,
        result: sumPeriod <= 0 ? statusNone : sumActual >= sumPeriod ? statusOk : statusMiss,
      };
    }

    for (let col = 1; col <= 10; col++) {
      const cell = wsTarget.getCell(totalRowIdx, col);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle', horizontal: col === 2 ? 'left' : 'center' };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF0F172A' } },
        bottom: { style: 'double', color: { argb: 'FF0F172A' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    }
    wsTarget.getCell(totalRowIdx, 3).numFmt = '#,##0';
    wsTarget.getCell(totalRowIdx, 4).numFmt = '#,##0';
    wsTarget.getCell(totalRowIdx, 5).numFmt = '#,##0';
    wsTarget.getCell(totalRowIdx, 6).numFmt = '#,##0';
    wsTarget.getCell(totalRowIdx, 7).numFmt = '0.0';
    wsTarget.getCell(totalRowIdx, 8).numFmt = '0%';
    wsTarget.getCell(totalRowIdx, 9).numFmt = '+#,##0;-#,##0;0';
    wsTarget.views = [{ state: 'frozen', ySplit: 5 }];

    // =========================================================================
    // SHEET 3: Kategori Bahaya (myosh)
    // =========================================================================
    const wsCat = wb.addWorksheet(isId ? 'Kategori Bahaya' : 'Hazard Categories');
    wsCat.columns = [
      { width: 28 },
      { width: 12 },
      { width: 12 },
      { width: 12 },
      { width: 14 },
      { width: 14 },
    ];
    const catHeaders = isId
      ? ['Kategori Bahaya (myosh)', 'Total', 'Unsafe', 'Safe', 'Status Open', 'Persentase']
      : ['Category (myosh)', 'Total', 'Unsafe', 'Safe', 'Open Status', 'Share'];
    wsCat.getRow(1).height = 24;
    catHeaders.forEach((h, i) => {
      const c = wsCat.getCell(1, i + 1);
      c.value = h;
      c.fill = headerFill;
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      c.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center' };
      c.border = thinBorder;
    });

    const catTotalSum = categoryRows.reduce((s, c) => s + c.total, 0);
    const catLastRow = categoryRows.length + 1;
    categoryRows.forEach((c, idx) => {
      const r = idx + 2;
      wsCat.getRow(r).height = 20;
      wsCat.getCell(r, 1).value = c.category;
      wsCat.getCell(r, 2).value = c.total;
      wsCat.getCell(r, 3).value = c.unsafe;
      wsCat.getCell(r, 4).value = c.safe;
      wsCat.getCell(r, 5).value = c.open;
      wsCat.getCell(r, 6).value = {
        formula: `IF(SUM($B$2:$B$${catLastRow})>0,B${r}/SUM($B$2:$B$${catLastRow}),0)`,
        result: catTotalSum > 0 ? c.total / catTotalSum : 0,
      };
      for (let col = 1; col <= 6; col++) {
        const cell = wsCat.getCell(r, col);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
        cell.alignment = { vertical: 'middle', horizontal: col === 1 ? 'left' : 'center' };
        cell.border = thinBorder;
        if (idx % 2 === 1) cell.fill = softSlateFill;
      }
      wsCat.getCell(r, 6).numFmt = '0.0%';
    });
    wsCat.views = [{ state: 'frozen', ySplit: 1 }];

    // =========================================================================
    // SHEET 4: Tren Harian
    // =========================================================================
    const wsTrend = wb.addWorksheet(isId ? 'Tren Harian' : 'Daily Trend');
    wsTrend.columns = [{ width: 16 }, { width: 13 }, { width: 13 }, { width: 13 }];
    const trendHeaders = isId
      ? ['Tanggal', 'Unsafe', 'Safe', 'Total']
      : ['Date', 'Unsafe', 'Safe', 'Total'];
    wsTrend.getRow(1).height = 24;
    trendHeaders.forEach((h, i) => {
      const c = wsTrend.getCell(1, i + 1);
      c.value = h;
      c.fill = headerFill;
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      c.alignment = { vertical: 'middle', horizontal: 'center' };
      c.border = thinBorder;
    });
    trendRows.forEach((tr, idx) => {
      const r = idx + 2;
      wsTrend.getRow(r).height = 20;
      wsTrend.getCell(r, 1).value = tr.date;
      wsTrend.getCell(r, 2).value = tr.unsafe;
      wsTrend.getCell(r, 3).value = tr.safe;
      wsTrend.getCell(r, 4).value = { formula: `B${r}+C${r}`, result: tr.unsafe + tr.safe };
      for (let col = 1; col <= 4; col++) {
        const cell = wsTrend.getCell(r, col);
        cell.font = { name: 'Calibri', size: 10, bold: col === 4, color: { argb: 'FF0F172A' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = thinBorder;
        if (idx % 2 === 1) cell.fill = softSlateFill;
      }
    });
    wsTrend.views = [{ state: 'frozen', ySplit: 1 }];

    // =========================================================================
    // SHEET 5: HazOb Terbaik Mingguan (if any evaluated)
    // =========================================================================
    if (weeklyBestRows.length > 0) {
      const wsBest = wb.addWorksheet(isId ? 'HazOb Terbaik Mingguan' : 'Weekly Best HazOb');
      wsBest.columns = [
        { width: 22 },
        { width: 8 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 10 },
        { width: 20 },
        { width: 22 },
        { width: 20 },
        { width: 20 },
        { width: 28 },
        { width: 42 },
        { width: 34 },
      ];
      const bestHeaders = isId
        ? [
            'Periode / Minggu',
            'Rank',
            'Skor Total',
            'Impact',
            'Intervensi',
            'Rekomendasi',
            'Pelapor',
            'Perusahaan',
            'Lokasi',
            'Kategori',
            'Highlight',
            'Alasan AI',
            'Safety Takeaway',
          ]
        : [
            'Period / Week',
            'Rank',
            'Total Score',
            'Impact',
            'Intervention',
            'Recommend.',
            'Observer',
            'Company',
            'Location',
            'Category',
            'Highlight',
            'AI Rationale',
            'Safety Takeaway',
          ];
      wsBest.getRow(1).height = 24;
      bestHeaders.forEach((h, i) => {
        const c = wsBest.getCell(1, i + 1);
        c.value = h;
        c.fill = headerFill;
        c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        c.alignment = { vertical: 'middle', horizontal: i <= 5 ? 'center' : 'left' };
        c.border = thinBorder;
      });

      weeklyBestRows.forEach((b, idx) => {
        const r = idx + 2;
        const vals = [
          b.period,
          b.rank,
          b.totalScore,
          b.impactScore,
          b.interventionScore,
          b.recommendationScore,
          b.observer,
          b.company,
          b.location,
          b.category,
          b.highlight,
          b.rationale,
          b.takeaway,
        ];
        vals.forEach((v, i) => {
          const cell = wsBest.getCell(r, i + 1);
          cell.value = v;
          cell.font = {
            name: 'Calibri',
            size: 9.5,
            bold: i === 1 || i === 2,
            color: { argb: i === 2 ? 'FFC2410C' : 'FF0F172A' },
          };
          cell.alignment = {
            vertical: 'top',
            horizontal: i >= 1 && i <= 5 ? 'center' : 'left',
            wrapText: true,
          };
          cell.border = thinBorder;
          if (idx % 2 === 1) cell.fill = softSlateFill;
        });
      });
      wsBest.views = [{ state: 'frozen', ySplit: 1 }];
    }

    // =========================================================================
    // SHEET 6: Rekap HazOb (Full Detail Table with Auto-Filter)
    // =========================================================================
    const wsRecap = wb.addWorksheet(isId ? 'Rekap HazOb' : 'HazOb Recap');
    wsRecap.columns = [
      { width: 6 },  // No
      { width: 13 }, // Date
      { width: 9 },  // Time
      { width: 20 }, // Observer
      { width: 17 }, // Job Title
      { width: 12 }, // Type
      { width: 22 }, // Company
      { width: 22 }, // Location
      { width: 20 }, // Category
      { width: 40 }, // Hazard Description
      { width: 38 }, // Actions Taken
      { width: 34 }, // Further Actions
      { width: 14 }, // Status
      { width: 24 }, // Source File
    ];
    const recapHeaders = isId
      ? [
          'No',
          'Tanggal',
          'Jam',
          'Nama Pelapor',
          'Jabatan',
          'Tipe',
          'Perusahaan',
          'Lokasi',
          'Kategori Bahaya (myosh)',
          'Deskripsi Bahaya',
          'Tindakan Langsung',
          'Tindakan Lanjutan',
          'Status Temuan',
          'Sumber Email',
        ]
      : [
          'No',
          'Date',
          'Time',
          'Observer Name',
          'Job Title',
          'Type',
          'Company',
          'Location',
          'Category (myosh)',
          'Hazard Description',
          'Immediate Actions',
          'Further Actions',
          'Finding Status',
          'Source File',
        ];
    wsRecap.getRow(1).height = 24;
    recapHeaders.forEach((h, i) => {
      const c = wsRecap.getCell(1, i + 1);
      c.value = h;
      c.fill = headerFill;
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      c.alignment = { vertical: 'middle', horizontal: i === 0 || i === 5 || i === 12 ? 'center' : 'left' };
      c.border = thinBorder;
    });

    recapRows.forEach((rec, idx) => {
      const r = idx + 2;
      const vals = [
        idx + 1,
        rec.date,
        rec.time,
        rec.observerName,
        rec.jobTitle,
        rec.observationType,
        rec.company,
        rec.location,
        rec.category,
        rec.hazardDescription,
        rec.actionsTaken,
        rec.furtherActions,
        rec.status,
        rec.sourceFile,
      ];
      vals.forEach((v, i) => {
        const cell = wsRecap.getCell(r, i + 1);
        cell.value = v;
        cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
        cell.alignment = {
          vertical: 'top',
          horizontal: i === 0 || i === 1 || i === 2 || i === 5 || i === 12 ? 'center' : 'left',
          wrapText: true,
        };
        cell.border = thinBorder;
        if (idx % 2 === 1) cell.fill = softSlateFill;
      });

      const statusCell = wsRecap.getCell(r, 13);
      if (rec.status === 'Open') {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        statusCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB91C1C' } };
      } else if (rec.status === 'In Progress') {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        statusCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB45309' } };
      } else if (rec.status === 'Closed') {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        statusCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF15803D' } };
      }
    });

    wsRecap.autoFilter = 'A1:N1';
    wsRecap.views = [{ state: 'frozen', ySplit: 1 }];

    const buffer = await wb.xlsx.writeBuffer();
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="SCD_Rig20_HazObs_Dashboard_${stamp}.xlsx"`
    );
    res.send(Buffer.from(buffer));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to generate Excel workbook.';
    res.status(500).json({ error: msg });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SCD Rig 20 HazObs server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
