import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react';
import type { Beneficiary } from '../../../types/beneficiary';

interface Props {
  /** 기록은 있는데 반편성이 없어 기록지에 안 나오는 이용자 (가장 시급) */
  unassignedWithRecords: Beneficiary[];
  /** 활성인데 이번 달 반편성이 없는 이용자 */
  unassignedActive: Beneficiary[];
  /** 반편성은 됐으나 담당 직원이 없어 '담당 제공인력'이 빈칸으로 나오는 이용자 */
  noStaffClients: Beneficiary[];
  /** 기록은 있는데 활동계획이 없어 기록지의 '활동계획' 칸이 비는 이용자 */
  noPlanWithRecords: Beneficiary[];
}

function names(items: Beneficiary[], max = 12): string {
  const shown = items.slice(0, max).map(b => b.name).join(', ');
  const rest = items.length - Math.min(items.length, max);
  return rest > 0 ? `${shown} 외 ${rest}명` : shown;
}

function IssueRow({
  tone, title, desc, items, onGo, goLabel,
}: {
  tone: 'red' | 'amber';
  title: string;
  desc: string;
  items: Beneficiary[];
  onGo: () => void;
  goLabel: string;
}) {
  const toneCls = tone === 'red'
    ? 'border-red-200 dark:border-red-800/40 bg-red-50/70 dark:bg-red-900/15'
    : 'border-amber-200 dark:border-amber-800/40 bg-amber-50/70 dark:bg-amber-900/10';
  const titleCls = tone === 'red' ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400';
  return (
    <div className={`rounded-lg border p-3 ${toneCls}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-sm font-bold ${titleCls}`}>{title}</p>
          <p className="text-xs text-surface-500 dark:text-surface-400 mt-0.5">{desc}</p>
          <p className="text-sm text-surface-700 dark:text-surface-300 mt-1.5 break-keep">{names(items)}</p>
        </div>
        <button
          type="button"
          onClick={onGo}
          className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 text-sm font-medium text-surface-700 dark:text-surface-200 hover:bg-surface-50 dark:hover:bg-surface-700 transition-colors shadow-sm whitespace-nowrap"
        >
          {goLabel} <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

/**
 * 활동 기록지 출력 전, 기록지가 비거나 누락되는 구조적 원인을 한눈에 보여주는 점검 패널.
 * 문제가 없으면 "점검 통과" 확인만 표시한다.
 */
export default function MonthlyReportReadinessPanel({
  unassignedWithRecords,
  unassignedActive,
  noStaffClients,
  noPlanWithRecords,
}: Props) {
  const navigate = useNavigate();
  const total =
    unassignedWithRecords.length + unassignedActive.length + noStaffClients.length + noPlanWithRecords.length;

  const goMatching = () => navigate('/admin/class-matching');
  const goPlans = () => navigate('/admin/activity-plans');

  if (total === 0) {
    return (
      <div className="print:hidden rounded-xl border border-emerald-200 dark:border-emerald-800/40 bg-emerald-50/60 dark:bg-emerald-900/10 px-4 py-3 flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-4 h-4" />
        출력 점검 통과 — 누락된 반편성·담당·계획이 없습니다.
      </div>
    );
  }

  return (
    <div className="print:hidden rounded-xl border border-amber-300 dark:border-amber-700/50 bg-amber-50/60 dark:bg-amber-900/10 p-4 space-y-3">
      <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
        <AlertTriangle className="w-5 h-5" />
        출력 점검 — 확인이 필요한 항목 {total}건
      </div>

      {unassignedWithRecords.length > 0 && (
        <IssueRow
          tone="red"
          title={`반편성 안 됨 · 기록 있음 (${unassignedWithRecords.length}명)`}
          desc="기록이 있지만 반편성이 없어 기록지에 표시되지 않습니다. 반편성에서 반·담당을 지정하세요."
          items={unassignedWithRecords}
          onGo={goMatching}
          goLabel="반편성으로"
        />
      )}

      {noPlanWithRecords.length > 0 && (
        <IssueRow
          tone="amber"
          title={`활동계획 없음 · 기록 있음 (${noPlanWithRecords.length}명)`}
          desc="기록은 있지만 활동계획이 없어 기록지의 '활동계획' 칸이 빈칸으로 출력됩니다. 활동계획을 업로드하세요."
          items={noPlanWithRecords}
          onGo={goPlans}
          goLabel="활동계획으로"
        />
      )}

      {unassignedActive.length > 0 && (
        <IssueRow
          tone="amber"
          title={`반편성 안 됨 · 미배정 (${unassignedActive.length}명)`}
          desc="활성 이용자인데 이번 달 반편성이 없어 출력 대상에서 빠집니다."
          items={unassignedActive}
          onGo={goMatching}
          goLabel="반편성으로"
        />
      )}

      {noStaffClients.length > 0 && (
        <IssueRow
          tone="amber"
          title={`담당 미지정 (${noStaffClients.length}명)`}
          desc="반편성은 됐지만 담당 직원이 없어 '담당 제공인력' 칸이 빈칸으로 출력됩니다."
          items={noStaffClients}
          onGo={goMatching}
          goLabel="반편성으로"
        />
      )}
    </div>
  );
}
