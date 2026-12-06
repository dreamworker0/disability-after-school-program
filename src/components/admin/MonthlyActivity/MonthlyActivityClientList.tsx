import { useState } from 'react';
import { CheckCircle2, AlertCircle, ChevronRight, HelpCircle, X } from 'lucide-react';
import type { Beneficiary } from '../../../types/beneficiary';

interface DiscrepancyStats {
  match: number;
  mismatch: number;
  missingRecord: number;
  missingVoucher: number;
  missingPlan: number;
  firstMismatchDate?: string;
  firstMissingRecordDate?: string;
  firstMissingVoucherDate?: string;
  firstMissingPlanDate?: string;
  issueDates: string[];
  mismatchDates: string[];
  missingRecordDates: string[];
  missingVoucherDates: string[];
  missingPlanDates: string[];
}

interface Props {
  activeClients: Beneficiary[];
  discrepancies: Record<string, DiscrepancyStats>;
  onSelectClient: (id: string) => void;
  onEditRecord: (clientId: string, date: string) => void;
}

const INSPECTION_GUIDE = [
  {
    label: '시간다름',
    chipClass: 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/30',
    desc: '바우처 결제 시간과 활동 시간이 일치하지 않는 날입니다. 활동기록이 있으면 기록 시간, 없으면 계획 시간과 비교합니다. (결제내역을 업로드한 달에만 점검)'
  },
  {
    label: '일지누락',
    chipClass: 'bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/30',
    desc: '바우처 결제(시작시간 기준)는 있지만 그 날의 활동 계획·기록이 없는 날입니다. (결제내역을 업로드한 달에만 점검)'
  },
  {
    label: '계획미비',
    chipClass: 'bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-800/30',
    desc: '활동기록은 있지만 그날의 활동 계획이 등록되지 않은 날입니다.'
  },
  {
    label: '결제누락',
    chipClass: 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800/30',
    desc: '활동 계획 또는 기록은 있지만 해당 날짜에 바우처 결제 내역이 없는 날입니다. (결석일·미래 날짜는 제외, 결제내역을 업로드한 달에만 점검)'
  }
];

function InspectionGuidePanel({ onClose }: { onClose: () => void }) {
  return (
    <div className="px-4 sm:px-6 py-4 bg-surface-50 dark:bg-surface-800/30 border-b border-surface-200 dark:border-surface-700">
      <div className="flex items-start justify-between gap-2 mb-3">
        <p className="text-sm font-semibold text-surface-700 dark:text-surface-200">
          검수 항목 안내 — 계획·활동기록·바우처 결제 내역을 서로 대조한 결과입니다
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="검수 항목 안내 닫기"
          className="p-1 rounded text-surface-400 hover:text-surface-600 dark:hover:text-surface-200 hover:bg-surface-200/60 dark:hover:bg-surface-700 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5">
        {INSPECTION_GUIDE.map(g => (
          <div key={g.label} className="flex items-start gap-2">
            <dt className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-medium ${g.chipClass}`}>
              {g.label}
            </dt>
            <dd className="text-sm text-surface-600 dark:text-surface-300 leading-snug">{g.desc}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-surface-500 dark:text-surface-400">
        목록의 항목 배지를 클릭하면 해당 날짜의 기록을 바로 확인·수정할 수 있습니다.
      </p>
    </div>
  );
}

const EMPTY_STAT: DiscrepancyStats = {
  match: 0, mismatch: 0, missingRecord: 0, missingVoucher: 0, missingPlan: 0,
  issueDates: [], mismatchDates: [], missingRecordDates: [], missingVoucherDates: [], missingPlanDates: []
};

function StatusBadge({ stat, totalIssues }: { stat: DiscrepancyStats; totalIssues: number }) {
  const hasNoData = stat.match === 0 && totalIssues === 0;

  if (hasNoData) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-100 dark:bg-surface-800 text-surface-600 dark:text-surface-400 text-sm font-medium whitespace-nowrap">
        기록 없음
      </span>
    );
  }
  if (totalIssues === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 text-sm font-bold border border-emerald-200 dark:border-emerald-800/30 whitespace-nowrap">
        <CheckCircle2 className="w-4 h-4" />
        모두 일치 ({stat.match}건)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 text-sm font-bold border border-red-200 dark:border-red-800/30 whitespace-nowrap">
      <AlertCircle className="w-4 h-4" />
      검수 필요 ({totalIssues}건)
    </span>
  );
}

function DetailChips({
  clientId,
  stat,
  onEditRecord
}: {
  clientId: string;
  stat: DiscrepancyStats;
  onEditRecord: (clientId: string, date: string) => void;
}) {
  const chips = [
    {
      key: 'missingPlan',
      label: '계획미비',
      count: stat.missingPlan,
      date: stat.firstMissingPlanDate,
      className: 'bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-800/30 hover:ring-orange-400',
      title: '활동기록은 있지만 그날의 활동 계획이 등록되지 않았습니다. 클릭하여 우측 패널에서 수정하기'
    },
    {
      key: 'mismatch',
      label: '시간다름',
      count: stat.mismatch,
      date: stat.firstMismatchDate,
      className: 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/30 hover:ring-amber-400',
      title: '바우처 결제 시간과 활동 시간(기록이 있으면 기록, 없으면 계획)이 일치하지 않습니다. 클릭하여 우측 패널에서 수정하기'
    },
    {
      key: 'missingRecord',
      label: '일지누락',
      count: stat.missingRecord,
      date: stat.firstMissingRecordDate,
      className: 'bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/30 hover:ring-rose-400',
      title: '바우처 결제(시작시간 기준)는 있지만 그 날의 활동 계획·기록이 없습니다. 클릭하여 우측 패널에서 수정하기'
    },
    {
      key: 'missingVoucher',
      label: '결제누락',
      count: stat.missingVoucher,
      date: stat.firstMissingVoucherDate,
      className: 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800/30 hover:ring-indigo-400',
      title: '활동기록은 있으나 해당 일자(시작시간 기준)에 바우처 결제 내역이 없습니다. 클릭하여 확인하기'
    }
  ].filter(chip => chip.count > 0);

  if (chips.length === 0) {
    return <span className="text-surface-400 dark:text-surface-600 text-sm">-</span>;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map(chip => (
        <button
          key={chip.key}
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (chip.date) onEditRecord(clientId, chip.date);
          }}
          className={`inline-flex items-center px-2 py-1 rounded-md border text-xs font-medium cursor-pointer hover:ring-2 hover:ring-offset-1 transition-all ${chip.className}`}
          title={chip.title}
        >
          {chip.label} <span className="ml-1 font-bold">{chip.count}건</span>
        </button>
      ))}
    </div>
  );
}

function InactiveBadge() {
  return (
    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-surface-200 dark:bg-surface-600 text-surface-600 dark:text-surface-300 align-middle">탈퇴</span>
  );
}

export default function MonthlyActivityClientList({
  activeClients,
  discrepancies,
  onSelectClient,
  onEditRecord
}: Props) {
  const [showGuide, setShowGuide] = useState(false);

  return (
    <div className="overflow-hidden bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-800 rounded-xl transition-all flex-1 min-w-0 w-full">
      {/* 모바일: 검수 항목 도움말 토글 */}
      <div className="sm:hidden flex items-center justify-between px-4 py-2.5 bg-surface-50 dark:bg-surface-800/50 border-b border-surface-200 dark:border-surface-700">
        <span className="text-sm font-semibold text-surface-600 dark:text-surface-300">검수 결과</span>
        <button
          type="button"
          onClick={() => setShowGuide(v => !v)}
          aria-expanded={showGuide}
          className="inline-flex items-center gap-1 text-xs font-medium text-surface-500 dark:text-surface-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5" /> 항목 설명
        </button>
      </div>

      {showGuide && <InspectionGuidePanel onClose={() => setShowGuide(false)} />}

      {/* 모바일: 카드 리스트 */}
      <div className="sm:hidden divide-y divide-surface-100 dark:divide-surface-800">
        {activeClients.map(c => {
          const stat = discrepancies[c.id] || EMPTY_STAT;
          const totalIssues = stat.mismatch + stat.missingRecord + stat.missingPlan + stat.missingVoucher;

          return (
            <div
              key={c.id}
              role="button"
              tabIndex={0}
              aria-label={`${c.name} 출력 화면 열기`}
              onClick={() => onSelectClient(c.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectClient(c.id);
                }
              }}
              className="p-4 space-y-3 cursor-pointer active:bg-surface-50 dark:active:bg-surface-800/50 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-base text-surface-900 dark:text-surface-100 flex items-center gap-2 min-w-0 truncate">
                  {c.name}
                  {!c.isActive && <InactiveBadge />}
                </span>
                <StatusBadge stat={stat} totalIssues={totalIssues} />
              </div>
              {totalIssues > 0 && (
                <DetailChips clientId={c.id} stat={stat} onEditRecord={onEditRecord} />
              )}
              <button
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white dark:bg-surface-800 hover:bg-surface-50 dark:hover:bg-surface-700 text-surface-700 dark:text-surface-300 border border-surface-200 dark:border-surface-700 rounded-lg text-sm font-medium transition-all shadow-sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectClient(c.id);
                }}
              >
                출력 화면 <ChevronRight className="w-4 h-4 opacity-50" />
              </button>
            </div>
          );
        })}
      </div>

      {/* 데스크톱: 테이블 */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[800px]">
        <thead>
          <tr className="bg-surface-50 dark:bg-surface-800/50 border-b border-surface-200 dark:border-surface-700">
            <th className="py-4 px-6 font-semibold text-sm text-surface-600 dark:text-surface-300 w-[20%]">이용자명</th>
            <th className="py-4 px-6 font-semibold text-sm text-surface-600 dark:text-surface-300 w-[20%]">검수 상태</th>
            <th className="py-4 px-6 font-semibold text-sm text-surface-600 dark:text-surface-300 w-[45%]">
              <span className="inline-flex items-center gap-1.5">
                검수 상세 (시간다름/일지누락/계획미비/결제누락)
                <button
                  type="button"
                  onClick={() => setShowGuide(v => !v)}
                  aria-expanded={showGuide}
                  aria-label="검수 항목 설명 보기"
                  title="각 검수 항목이 무엇을 뜻하는지 확인하기"
                  className="p-0.5 rounded text-surface-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </span>
            </th>
            <th className="py-4 px-6 font-semibold text-sm text-surface-600 dark:text-surface-300 text-right w-[15%]">액션</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
          {activeClients.map(c => {
            const stat = discrepancies[c.id] || EMPTY_STAT;
            const totalIssues = stat.mismatch + stat.missingRecord + stat.missingPlan + stat.missingVoucher;

            return (
              <tr
                key={c.id}
                onClick={() => onSelectClient(c.id)}
                className="group hover:bg-surface-50 dark:hover:bg-surface-800/50 transition-colors cursor-pointer"
              >
                <td className="py-4 px-6">
                  <span className="font-bold text-base text-surface-900 dark:text-surface-100 group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">
                    {c.name}
                  </span>
                  {!c.isActive && <span className="ml-2"><InactiveBadge /></span>}
                </td>
                <td className="py-4 px-6">
                  <StatusBadge stat={stat} totalIssues={totalIssues} />
                </td>
                <td className="py-4 px-6">
                  <DetailChips clientId={c.id} stat={stat} onEditRecord={onEditRecord} />
                </td>
                <td className="py-4 px-6 text-right">
                  <button
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-surface-800 hover:bg-surface-50 dark:hover:bg-surface-700 text-surface-700 dark:text-surface-300 border border-surface-200 dark:border-surface-700 rounded-lg text-sm font-medium transition-all group-hover:border-primary-300 dark:group-hover:border-primary-700 group-hover:text-primary-600 dark:group-hover:text-primary-400 shadow-sm whitespace-nowrap"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectClient(c.id);
                    }}
                  >
                    출력 화면 <ChevronRight className="w-4 h-4 opacity-50" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}
