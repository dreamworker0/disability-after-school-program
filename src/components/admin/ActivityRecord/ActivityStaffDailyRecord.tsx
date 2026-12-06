import { UserCircle2, AlertCircle, Clock, FileText } from 'lucide-react';
import type { ActivityRecord } from '../../../types/activityRecord';

interface Props {
  records: ActivityRecord[];
  selectedDate: string;
  selectedClient: string;
}

const isValidTime = (t?: string | null) => !!t && t.trim().length > 2 && t.includes(':');

/**
 * 직원이 모바일 '하루 활동 기록' 화면에서 저장한 하루 단위 기록을 표시한다.
 *
 * 이 기록은 `timeSlot` 이 없어 관리자 패널의 템플릿 슬롯(등원/오전/점심…)에 매칭되지 않는다.
 * 과거에는 슬롯에 안 잡힌 기록을 전부 "추가" 시간표로 렌더해 유령 행이 떴고(등하원 시간이
 * 그대로 추가 슬롯으로 표시·합계 이중계산), 결석 사유(`specialNote`)는 어디에도 표시되지 않았다.
 * 이제 그런 기록은 시간표/합계에서 제외하고 이 영역에서 별도로 보여준다.
 */
export function ActivityStaffDailyRecord({ records, selectedDate, selectedClient }: Props) {
  const staffRecords = records.filter(
    r => r.date === selectedDate
      && r.beneficiaryId === selectedClient
      && r.status !== 'hidden'
      && !r.timeSlot
      && !!r.id
  );

  if (staffRecords.length === 0) return null;

  return (
    <div className="mt-6 pt-4 border-t border-surface-200 dark:border-surface-700 space-y-3">
      <h4 className="text-sm font-bold text-surface-900 dark:text-surface-100 flex items-center gap-1.5">
        <UserCircle2 className="w-4 h-4 text-primary-500" /> 직원 기록 (모바일 하루 활동 기록)
      </h4>
      {staffRecords.map(record => {
        const isAbsent = record.status === 'absent';
        const note = record.specialNote?.trim();
        const support = record.supportContent?.trim();
        const hasTime = isValidTime(record.startTime) || isValidTime(record.endTime);

        return (
          <div
            key={`staff-daily-${record.id}`}
            className={`p-3 rounded-xl text-sm space-y-2 border ${
              isAbsent
                ? 'bg-amber-50 dark:bg-amber-900/10 border-amber-200/60 dark:border-amber-800/30'
                : 'bg-surface-50 dark:bg-surface-800/50 border-surface-200 dark:border-surface-700'
            }`}
          >
            {isAbsent ? (
              <div className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-400">
                <AlertCircle className="w-4 h-4" /> 결석
              </div>
            ) : (
              hasTime && (
                <div className="flex items-center gap-1.5 font-semibold text-surface-800 dark:text-surface-200">
                  <Clock className="w-4 h-4 text-surface-400" />
                  등·하원 {record.startTime || '--:--'} ~ {record.endTime || '--:--'}
                </div>
              )
            )}

            {note && (
              <div className={isAbsent ? 'text-amber-900 dark:text-amber-200 whitespace-pre-wrap leading-relaxed' : 'text-surface-700 dark:text-surface-300 whitespace-pre-wrap leading-relaxed'}>
                <span className="font-semibold">{isAbsent ? '결석 사유' : '특이사항'}</span> · {note}
              </div>
            )}

            {!isAbsent && support && (
              <div className="text-surface-700 dark:text-surface-300 whitespace-pre-wrap leading-relaxed flex items-start gap-1.5">
                <FileText className="w-4 h-4 text-surface-400 shrink-0 mt-0.5" />
                <span><span className="font-semibold">활동 내용</span> · {support}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default ActivityStaffDailyRecord;
