import { CheckCircle2, AlertCircle, FileText, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ActivityRecord } from '../../../types/activityRecord';
import type { ActivityPlan } from '../../../types/activityPlan';
import { isAutoUnusedNote } from '../../../lib/timeIntervalMerge';
import { ActivityStaffDailyRecord } from './ActivityStaffDailyRecord';

interface ActivityRecordReadOnlyProps {
  dynamicSlots: string[];
  hiddenSlots: string[];
  records: ActivityRecord[];
  plans: ActivityPlan[];
  selectedDate: string;
  selectedClient: string;
  clientGroup: string;
  getSlotDefaultTime: (slot: string) => { start: string; end: string };
}

export function ActivityRecordReadOnly({
  dynamicSlots,
  hiddenSlots,
  records,
  plans,
  selectedDate,
  selectedClient,
  clientGroup,
  getSlotDefaultTime
}: ActivityRecordReadOnlyProps) {
  return (
    <div className="space-y-2 animate-fade-in">
      {(() => {
        const isValidTime = (t?: string | null) => !!t && t.trim().length > 2 && t.includes(':');
        const items: { start: string; node: ReactNode }[] = [];

        dynamicSlots.forEach((slot) => {
          if (hiddenSlots.includes(slot)) return;

          const record = records.find(r => r.date === selectedDate && r.timeSlot === slot && r.beneficiaryId === selectedClient);
          const plan = plans.find(p => p.date === selectedDate && p.timeSlot === slot && p.clientId === selectedClient);
          const groupPlan = plans.find(p => p.date === selectedDate && p.timeSlot === slot && p.group === clientGroup && !p.clientId);

          const isCompleted = record?.status === 'completed';

          const displayProgram = record?.programCategory || plan?.program || plan?.planTitle || groupPlan?.program || groupPlan?.planTitle;
          const defaultTime = getSlotDefaultTime(slot);
          const displayStartTime = isValidTime(record?.startTime) ? record?.startTime : (isValidTime(plan?.startTime) ? plan?.startTime : (isValidTime(groupPlan?.startTime) ? groupPlan?.startTime : defaultTime.start));
          const displayEndTime = isValidTime(record?.endTime) ? record?.endTime : (isValidTime(plan?.endTime) ? plan?.endTime : (isValidTime(groupPlan?.endTime) ? groupPlan?.endTime : defaultTime.end));

          items.push({ start: displayStartTime || '', node: (
          <div key={slot} className="flex gap-2 sm:gap-4 items-center py-3 border-b border-surface-200 dark:border-surface-700/50 last:border-0">
            <div className="w-20 sm:w-24 shrink-0">
              <div className="font-bold text-surface-900 dark:text-surface-100">{slot}</div>
              <div className="text-xs text-surface-500 dark:text-surface-400 mt-0.5">
                {displayStartTime} ~ {displayEndTime}
              </div>
            </div>
            <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
              <div className={`text-base font-semibold flex-1 min-w-0 truncate ${displayProgram ? 'text-surface-900 dark:text-surface-100' : 'text-surface-400 font-normal italic'}`}>
                {displayProgram || '진행된 프로그램이 없습니다.'}
              </div>
              {isCompleted ? (
                <span className="badge bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 whitespace-nowrap text-xs px-2 py-0.5 rounded flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> <span className="hidden sm:inline">변경완료</span><span className="sm:hidden">완료</span>
                </span>
              ) : (
                <span className="badge bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 whitespace-nowrap text-xs px-2 py-0.5 rounded flex items-center gap-1 shrink-0">
                  <AlertCircle className="w-3.5 h-3.5" /> <span className="hidden sm:inline">미변경</span><span className="sm:hidden">미변경</span>
                </span>
              )}
            </div>
          </div>
          ) });
        });

        // 추가 기록(삽입/분할 조각) — 시간순 병합 위해 같은 items 에 push
        const consumed = new Set<string>();
        dynamicSlots.forEach(slot => {
          const rec = records.find(r => r.date === selectedDate && r.timeSlot === slot && r.beneficiaryId === selectedClient);
          if (rec?.id) consumed.add(rec.id);
        });
        records
          // timeSlot 이 있는 기록만 "추가" 시간표로 렌더한다. timeSlot 없는 기록은 직원 모바일
          // '하루 활동 기록'에서 저장된 하루 단위 기록(등하원/결석)이므로 아래 '직원 기록' 영역에서 따로 표시.
          .filter(r => r.date === selectedDate && r.beneficiaryId === selectedClient && r.status !== 'hidden' && !!r.timeSlot && r.timeSlot !== '기타' && !!r.id && !consumed.has(r.id))
          .forEach(record => {
            const isCompleted = record.status === 'completed';
            items.push({ start: record.startTime || '', node: (
            <div key={`ro-extra-${record.id}`} className="flex gap-2 sm:gap-4 items-center py-3 border-b border-surface-200 dark:border-surface-700/50 last:border-0">
              <div className="w-20 sm:w-24 shrink-0">
                <div className="font-bold text-surface-900 dark:text-surface-100">{record.timeSlot || '추가'}</div>
                <div className="text-xs text-surface-500 dark:text-surface-400 mt-0.5">{record.startTime} ~ {record.endTime}</div>
              </div>
              <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                <div className={`text-base font-semibold flex-1 min-w-0 truncate ${record.programCategory ? 'text-surface-900 dark:text-surface-100' : 'text-surface-400 font-normal italic'}`}>
                  {record.programCategory || '진행된 프로그램이 없습니다.'}
                </div>
                {isCompleted ? (
                  <span className="badge bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 whitespace-nowrap text-xs px-2 py-0.5 rounded flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" /> <span className="hidden sm:inline">변경완료</span><span className="sm:hidden">완료</span>
                  </span>
                ) : (
                  <span className="badge bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 whitespace-nowrap text-xs px-2 py-0.5 rounded flex items-center gap-1 shrink-0">
                    <AlertCircle className="w-3.5 h-3.5" /> 미변경
                  </span>
                )}
              </div>
            </div>
            ) });
          });

        items.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
        // 활동 시간 합계는 ActivityRecordModal 의 통합 비교 박스에서 표시한다
        // (바우처 결제 합계와 한 영역에서 대조하기 위해 합계 계산을 computeActivityRecordMinutes 로 일원화).
        return (
          <>
            {items.map(it => it.node)}
          </>
        );
      })()}

      {/* 직원 모바일 '하루 활동 기록'(등하원/결석) — 슬롯에 잡히지 않는 하루 단위 기록 */}
      <ActivityStaffDailyRecord
        records={records}
        selectedDate={selectedDate}
        selectedClient={selectedClient}
      />

      {/* 특이사항 및 대체인력 (읽기 전용) */}
      {(() => {
        const dailyNoteRecord = records.find(r => r.date === selectedDate && r.timeSlot === '기타' && r.beneficiaryId === selectedClient);
        const dailyNotePlan = plans.find(p => p.date === selectedDate && p.timeSlot === '기타' && p.clientId === selectedClient);
        
        const savedNote = dailyNoteRecord?.activityNote || dailyNotePlan?.note || '';
        // '시간별 미이용' 자동 문구는 생성·표시하지 않는다 — 수기로 적은 특이사항만 표시.
        // (과거 버전이 저장해 버린 자동 문구·입력 예시 잔재도 걸러낸다)
        const isDefaultNote = savedNote.trim().endsWith("예) 병원방문") || isAutoUnusedNote(savedNote);

        const displayNote = isDefaultNote ? '' : savedNote;

        const displaySubstituteName =
          [dailyNoteRecord?.substituteStaffName, dailyNoteRecord?.substituteStaffNameOverride].filter(Boolean).join(', ')
          || dailyNotePlan?.substituteStaffName;
        
        const hasNote = displayNote && displayNote.trim().length > 0;
        const hasSubstitute = !!displaySubstituteName;
        
        if (hasNote || hasSubstitute) {
          return (
            <div className="mt-6 pt-4 border-t border-surface-200 dark:border-surface-700 space-y-5">
              {hasNote && (
                <div>
                  <h4 className="text-sm font-bold text-amber-800 dark:text-amber-400 mb-2 flex items-center gap-1.5">
                    <FileText className="w-4 h-4" /> 일일 종합 특이사항
                  </h4>
                  <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200/50 dark:border-amber-800/30 p-3 rounded-xl text-sm text-amber-900 dark:text-amber-200 whitespace-pre-wrap leading-relaxed">
                    {displayNote}
                  </div>
                </div>
              )}
              {hasSubstitute && (
                <div>
                  <h4 className="text-sm font-bold text-surface-900 dark:text-surface-100 mb-2 flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-surface-400" /> 일일 대체인력
                  </h4>
                  <div className="bg-surface-50 dark:bg-surface-800 p-3 rounded-xl text-sm text-surface-900 dark:text-surface-100">
                    {displaySubstituteName}
                  </div>
                </div>
              )}
            </div>
          );
        }
        return null;
      })()}
    </div>
  );
}
