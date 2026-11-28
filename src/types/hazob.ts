export const HAZOB_COMPANIES = [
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
] as const;

export const HAZOB_CATEGORIES = [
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
] as const;

export type ObservationType = 'Safe' | 'Unsafe';
export type FindingStatus = 'Open' | 'In Progress' | 'Closed';
export type HazobCategory = (typeof HAZOB_CATEGORIES)[number];
export type UiLanguage = 'id' | 'en';
export type ContentLanguage = 'original' | 'id' | 'en';

export interface HazobTranslation {
  location: string;
  hazardDescription: string;
  actionsTaken: string;
  furtherActions: string;
}

export interface HazobRecord {
  id: string;
  date: string; // dd/MM/yyyy
  time: string; // HH:MM
  observerName: string;
  jobTitle: string;
  observationType: ObservationType;
  company: string;
  location: string;
  hazardDescription: string;
  actionsTaken: string;
  furtherActions: string;
  category: HazobCategory;
  status: FindingStatus;
  sourceFile?: string;
  importedAt: string;
  translations?: {
    id?: HazobTranslation;
    en?: HazobTranslation;
  };
}

export interface BestHazobWinner {
  rank: 1 | 2 | 3;
  recordId: string;
  totalScore: number;
  hazardImpactScore: number;
  interventionScore: number;
  recommendationScore: number;
  titleId: string;
  titleEn: string;
  rationaleId: string;
  rationaleEn: string;
  safetyTakeawayId: string;
  safetyTakeawayEn: string;
}

export interface BestHazobEvaluation {
  evaluatedAt: string;
  totalEvaluated: number;
  weekKey?: string;
  weekLabelId?: string;
  weekLabelEn?: string;
  executiveSummaryId: string;
  executiveSummaryEn: string;
  winners: BestHazobWinner[];
}

export type WeeklyBestEvaluations = Record<string, BestHazobEvaluation>;
/** Daily HazOb target per company (cards per day). Weekly accumulation = daily * 7. */
export type CompanyTargets = Record<string, number>;

export const DEFAULT_COMPANY_TARGETS: CompanyTargets = {
  'Silver City Drilling': 24,
  'Balam Energy': 4,
  'NOV Oil Field Services': 3,
  'Baker Cementing': 3,
  'Duta Wakate': 2,
  'GEOLOG Indonesia': 2,
  'HRP Citic': 2,
  'Baker Hughes DD': 2,
  'Medika Plaza': 1,
  'Gada Nusantara Security': 2,
};

export interface ImportQueueItem {
  id: string;
  filename: string;
  fileType: 'msg' | 'eml' | 'html' | 'txt' | 'xlsx' | 'csv' | 'paste';
  status: 'parsing' | 'ai-extracting' | 'done' | 'error';
  recordsAdded: number;
  message?: string;
}
