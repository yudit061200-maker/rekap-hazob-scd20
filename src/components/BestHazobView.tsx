import React from 'react';
import { Award, CheckCircle2, Loader2, Sparkles, Trophy } from 'lucide-react';
import type {
  BestHazobEvaluation,
  ContentLanguage,
  HazobRecord,
  UiLanguage,
} from '../types/hazob';
import { t } from '../utils/i18n';
import { getDisplayFields } from '../utils/exportReports';

interface BestHazobViewProps {
  records: HazobRecord[];
  evaluation: BestHazobEvaluation | null;
  isEvaluating: boolean;
  onRunEvaluation: () => void;
  onInspectRecord: (id: string) => void;
  uiLang: UiLanguage;
  contentLang: ContentLanguage;
}

export const BestHazobView: React.FC<BestHazobViewProps> = ({
  records,
  evaluation,
  isEvaluating,
  onRunEvaluation,
  onInspectRecord,
  uiLang,
  contentLang,
}) => {
  const copy = t(uiLang);

  const getRankLabel = (rank: number) => {
    if (rank === 1) return copy.winnerBadge1;
    if (rank === 2) return copy.winnerBadge2;
    return copy.winnerBadge3;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{copy.bestTitle}</h2>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">{copy.bestSubtitle}</p>
        </div>

        <button
          type="button"
          disabled={isEvaluating || records.length === 0}
          onClick={onRunEvaluation}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          {isEvaluating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>
            {isEvaluating
              ? copy.evaluating
              : evaluation
                ? copy.reRunEvaluation
                : copy.runEvaluation}
          </span>
        </button>
      </div>

      {/* Transparent Evaluation Rubric */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div>
          <p className="text-xs font-bold text-slate-900 mb-1">
            01. {copy.scoreImpact} <span className="font-mono text-[#C2410C]">(40%)</span>
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            {uiLang === 'id'
              ? 'Menilai tingkat potensi bahaya yang berhasil dicegah (Dropped Object, Line of Fire, Pressure, Suspended Loads) serta kejelasan deskripsi lapangan.'
              : 'Assesses severity of prevented risk (Dropped Object, Line of Fire, Pressure, Suspended Loads) and clarity of frontline observation.'}
          </p>
        </div>
        <div>
          <p className="text-xs font-bold text-slate-900 mb-1">
            02. {copy.scoreIntervention} <span className="font-mono text-[#C2410C]">(35%)</span>
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            {uiLang === 'id'
              ? 'Mengukur keberanian Stop Work Authority, pengendalian segera di lokasi, barikade, atau coaching langsung kepada kru.'
              : 'Measures proactive Stop Work Authority, immediate on-site hazard control, barricading, or direct crew coaching.'}
          </p>
        </div>
        <div>
          <p className="text-xs font-bold text-slate-900 mb-1">
            03. {copy.scoreRecommendation} <span className="font-mono text-[#C2410C]">(25%)</span>
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            {uiLang === 'id'
              ? 'Menilai ketajaman rekomendasi tindakan lanjutan jangka panjang (perbaikan teknis, pembaruan JSA/checklist, inspeksi berkala).'
              : 'Scores specificity and preventive impact of recommended further actions (engineering controls, JSA/checklist updates, audits).'}
          </p>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isEvaluating && (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#C2410C] mx-auto" />
          <p className="text-sm font-semibold text-slate-900">{copy.evaluating}</p>
          <p className="text-xs text-slate-500">
            {uiLang === 'id'
              ? `Menganalisis ${records.length} kartu observasi SCD Rig 20 berdasarkan rubrik HSE...`
              : `Analyzing ${records.length} SCD Rig 20 observation cards against HSE criteria...`}
          </p>
        </div>
      )}

      {/* Empty State */}
      {!isEvaluating && !evaluation && (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-lg bg-orange-50 text-[#C2410C] flex items-center justify-center mx-auto mb-4">
            <Trophy className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 mb-1.5">{copy.bestEmptyTitle}</h3>
          <p className="text-xs text-slate-600 mb-6 leading-relaxed">{copy.bestEmptyDesc}</p>
          <button
            type="button"
            disabled={records.length === 0}
            onClick={onRunEvaluation}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{copy.runEvaluation}</span>
          </button>
        </div>
      )}

      {/* Evaluation Results */}
      {!isEvaluating && evaluation && evaluation.winners.length > 0 && (
        <div className="space-y-6">
          {/* Executive Summary */}
          <section className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 className="text-sm font-bold text-slate-900">{copy.executiveSummaryLabel}</h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {evaluation.totalEvaluated} {copy.evaluatedCountLabel} ·{' '}
                {new Date(evaluation.evaluatedAt).toLocaleString(uiLang === 'id' ? 'id-ID' : 'en-GB')}
              </span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              {uiLang === 'id' ? evaluation.executiveSummaryId : evaluation.executiveSummaryEn}
            </p>
          </section>

          {/* Rank #1 Hero Winner Card */}
          {(() => {
            const winner = evaluation.winners[0];
            const rec = records.find((r) => r.id === winner.recordId);
            if (!rec) return null;
            const f = getDisplayFields(rec, contentLang);

            return (
              <section className="bg-white border border-orange-300 rounded-lg p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-slate-200">
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-2 text-xs font-bold text-[#C2410C]">
                      <Trophy className="w-4 h-4" />
                      <span>{getRankLabel(1)}</span>
                    </div>
                    <h3 className="text-xl font-bold text-slate-900">
                      {uiLang === 'id' ? winner.titleId : winner.titleEn}
                    </h3>
                    <p className="text-xs text-slate-600">
                      <span className="font-semibold text-slate-900">{rec.observerName}</span>
                      {' · '}
                      {rec.jobTitle}
                      {' · '}
                      {rec.company}
                      {' · '}
                      <span className="font-mono tabular-nums">{rec.date} {rec.time}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-5 shrink-0">
                    <div className="text-right">
                      <p className="text-[11px] text-slate-500">{copy.scoreTotal}</p>
                      <p className="text-3xl font-bold font-mono tabular-nums text-[#C2410C]">
                        {winner.totalScore}
                        <span className="text-sm text-slate-400 font-normal">/100</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectRecord(rec.id)}
                      className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      {copy.viewFullCard}
                    </button>
                  </div>
                </div>

                {/* Score Breakdown */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {[
                    { label: copy.scoreImpact, score: winner.hazardImpactScore },
                    { label: copy.scoreIntervention, score: winner.interventionScore },
                    { label: copy.scoreRecommendation, score: winner.recommendationScore },
                  ].map((item) => (
                    <div key={item.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 font-medium">{item.label}</span>
                        <span className="font-mono tabular-nums font-bold text-slate-900">
                          {item.score}/100
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-xs overflow-hidden">
                        <div
                          className="h-full bg-[#C2410C]"
                          style={{ width: `${Math.min(100, item.score)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Observation Content + AI Rationale */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
                  <div className="lg:col-span-7 space-y-3 text-xs">
                    <div>
                      <span className="text-slate-500 font-semibold block mb-0.5">
                        {copy.colLocation} · {copy.colCategory}
                      </span>
                      <p className="text-slate-900 font-medium">
                        {f.location} · {rec.category} ({rec.observationType})
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 font-semibold block mb-0.5">
                        {copy.colHazard}
                      </span>
                      <p className="text-slate-700 leading-relaxed">{f.hazardDescription}</p>
                    </div>
                    <div>
                      <span className="text-slate-500 font-semibold block mb-0.5">
                        {copy.colActionTaken}
                      </span>
                      <p className="text-slate-700 leading-relaxed">{f.actionsTaken}</p>
                    </div>
                    <div>
                      <span className="text-slate-500 font-semibold block mb-0.5">
                        {copy.colFurtherAction}
                      </span>
                      <p className="text-slate-700 leading-relaxed">{f.furtherActions}</p>
                    </div>
                  </div>

                  <div className="lg:col-span-5 space-y-4 lg:border-l lg:border-slate-200 lg:pl-6 text-xs">
                    <div>
                      <span className="text-slate-900 font-bold block mb-1">
                        {copy.rationaleLabel}
                      </span>
                      <p className="text-slate-700 leading-relaxed">
                        {uiLang === 'id' ? winner.rationaleId : winner.rationaleEn}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-slate-100">
                      <span className="text-emerald-800 font-bold inline-flex items-center gap-1.5 mb-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {copy.takeawayLabel}
                      </span>
                      <p className="text-slate-700 leading-relaxed">
                        {uiLang === 'id' ? winner.safetyTakeawayId : winner.safetyTakeawayEn}
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* Runner-Ups (#2 & #3) */}
          {evaluation.winners.length > 1 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {evaluation.winners.slice(1).map((w) => {
                const rec = records.find((r) => r.id === w.recordId);
                if (!rec) return null;
                const f = getDisplayFields(rec, contentLang);

                return (
                  <section
                    key={w.recordId}
                    className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5">
                            <Award className="w-3.5 h-3.5 text-[#C2410C]" />
                            {getRankLabel(w.rank)}
                          </p>
                          <h4 className="text-base font-bold text-slate-900 mt-1">
                            {uiLang === 'id' ? w.titleId : w.titleEn}
                          </h4>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {rec.observerName} · {rec.company} · {rec.category}
                          </p>
                        </div>
                        <span className="text-xl font-bold font-mono tabular-nums text-slate-900 shrink-0">
                          {w.totalScore}
                          <span className="text-xs text-slate-400 font-normal">/100</span>
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed">
                        {uiLang === 'id' ? w.rationaleId : w.rationaleEn}
                      </p>

                      <div className="text-xs text-slate-600 pt-2 border-t border-slate-100 space-y-1">
                        <p>
                          <strong className="text-slate-800">{copy.colLocation}:</strong> {f.location}
                        </p>
                        <p className="line-clamp-2">
                          <strong className="text-slate-800">{copy.colHazard}:</strong>{' '}
                          {f.hazardDescription}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                      <span className="font-mono tabular-nums text-slate-500">
                        Impact {w.hazardImpactScore} · Action {w.interventionScore} · Plan{' '}
                        {w.recommendationScore}
                      </span>
                      <button
                        type="button"
                        onClick={() => onInspectRecord(rec.id)}
                        className="font-semibold text-[#C2410C] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        {copy.viewFullCard} →
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
