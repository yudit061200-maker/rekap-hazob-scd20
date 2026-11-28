import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import MsgReaderImport, { type FieldsData } from '@kenjiuno/msgreader';
import { decompressRTF } from '@kenjiuno/decompressrtf';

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
