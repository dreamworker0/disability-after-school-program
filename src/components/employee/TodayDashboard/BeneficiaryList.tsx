import React, { memo } from 'react';
import { User, CheckCircle, XCircle, ChevronUp, ChevronDown, Plus, Lock, Pencil, Trash2, Clock, Users } from 'lucide-react';
import { format } from 'date-fns';
import { getBeneficiaryEmoji } from '../../../lib/emojiUtils';
import type { ActivityPlan } from '../../../types/activityPlan';
import type { ClassMatching } from '../../../types/classMatching';
import type { ActivityRecord } from '../../../types/activityRecord';
import { type DailyPlanTemplate, getSlotsForDate } from '../../../types/dailyPlanTemplate';
import type { Beneficiary } from '../../../types/beneficiary';
import type { BeneficiaryMonthlyActivity } from '../../../types/beneficiaryMonthlyActivity';

interface BeneficiaryListProps {
  matchingsByGroup: Record<string, ClassMatching[]>;
  beneficiaries: Record<string, Beneficiary>;
  todayRecords: ActivityRecord[];
  monthlyActivities: BeneficiaryMonthlyActivity[];
  expandedBenId: string | null;
  setExpandedBenId: React.Dispatch<React.SetStateAction<string | null>>;
  currentUserId: string | undefined;
  templates: DailyPlanTemplate[];
  filteredPlans: ActivityPlan[];
  isReadOnly: boolean;
  handleOpenMatchingModal: (match: ClassMatching) => void;
  handleOpenEditModal: (record: ActivityRecord) => void;
  setRecordToDelete: React.Dispatch<React.SetStateAction<string | null>>;
  /**
   * 삭제 버튼 표시 여부. 활동기록 삭제는 규칙상 관리자 또는 활동기록·활동 기록지 쓰기를
   * 위임받은 직원만 된다 — 작성자라는 이유만으로는 지울 수 없다.
   * 권한 없는 직원에게 버튼을 보이면 누를 때마다 실패한다.
   */
  canDeleteRecord: boolean;
  employees: Record<string, string>;
  isTodayDate: boolean;
  currentMinutes: number;
  targetDateStr: string;
}

const getTimeSlotDefault = (timeSlot?: string) => {
  switch (timeSlot) {
    case '송영1': return { start: '09:00', end: '10:00' };
    case '오전프': return { start: '10:00', end: '12:00' };
    case '점심': return { start: '12:00', end: '13:00' };
    case '오후프1': return { start: '13:00', end: '15:00' };
    case '오후프2': return { start: '15:00', end: '17:00' };
    case '송영2': return { start: '17:00', end: '18:00' };
    default: return { start: '', end: '' };
  }
};

export default memo(function BeneficiaryList({
  matchingsByGroup,
  beneficiaries,
  todayRecords,
  monthlyActivities,
  expandedBenId,
  setExpandedBenId,
  currentUserId,
  templates,
  filteredPlans,
  isReadOnly,
  handleOpenMatchingModal,
  handleOpenEditModal,
  setRecordToDelete,
  canDeleteRecord,
  employees,
  isTodayDate,
  currentMinutes,
}: BeneficiaryListProps) {
  if (Object.keys(matchingsByGroup).length === 0) {
    return (
      <section>
        <h2 className="text-lg font-bold mb-3 flex items-center gap-2 text-surface-800 dark:text-surface-100">
          <Users className="w-5 h-5 text-primary-500" />
          이용자 목록
        </h2>
        <div className="card p-6 text-center text-surface-500 text-sm">
          <p>담당으로 배정된 반이 없습니다.</p>
        </div>
      </section>
    );
  }

  return (
    <section>
      <h2 className="text-lg font-bold mb-3 flex items-center gap-2 text-surface-800 dark:text-surface-100">
        <Users className="w-5 h-5 text-primary-500" />
        이용자 목록
      </h2>
      <div className="flex flex-col gap-3">
        {Object.entries(matchingsByGroup)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([groupName, matchings]) => (
          <div key={groupName} className="border border-surface-200 dark:border-surface-700 rounded-2xl overflow-hidden bg-white dark:bg-surface-900 shadow-sm">
            {/* 반 헤더 */}
            <div className="flex items-center gap-2 px-4 py-2 bg-surface-50 dark:bg-surface-800/60 border-b border-surface-100 dark:border-surface-700/60">
              <div className="w-1.5 h-1.5 rounded-full bg-primary-500 shrink-0" />
              <span className="text-sm font-bold text-primary-600 dark:text-primary-400">{groupName}반</span>
              <span className="text-xs text-surface-400 dark:text-surface-500 ml-auto">{matchings.length}명</span>
            </div>
            
            {/* 이용자 리스트 */}
            <div className="divide-y divide-surface-100 dark:divide-surface-700/50">
              {matchings.map(m => {
                const ben = beneficiaries[m.beneficiaryId];
                const benRecords = (todayRecords ?? []).filter(r => r.beneficiaryId === m.beneficiaryId && !r.timeSlot);
                const isCompleted = benRecords.length > 0;
                const hasAbsent = benRecords.some(r => r.status === 'absent');
                const isExpanded = expandedBenId === m.beneficiaryId;

                const monthlyAct = monthlyActivities.find(act => act.beneficiaryId === m.beneficiaryId);
                const tplId = monthlyAct?.dailyPlanTemplateId;
                const tpl = tplId ? templates.find(t => t.id === tplId) : null;

                const personalPlans = filteredPlans.filter(p => p.beneficiaryId === m.beneficiaryId);
                const seenSlots = new Set<string>();
                const userPlans = personalPlans
                  .filter(p => {
                    const key = p.timeSlot ?? p.id;
                    if (seenSlots.has(key)) return false;
                    seenSlots.add(key);
                    return true;
                  })
                  // 표시할 시작/종료 시간을 미리 계산(계획 입력값 > 템플릿 슬롯 > 시간대 기본값)
                  .map(plan => {
                    let templateSlot = null;
                    if (tpl && plan.date) {
                      templateSlot = getSlotsForDate(tpl, plan.date).find(s => s.name === plan.timeSlot);
                    } else if (tpl) {
                      templateSlot = tpl.slots.find(s => s.name === plan.timeSlot);
                    }
                    const defaultTime = getTimeSlotDefault(plan.timeSlot ?? undefined);
                    const startT = plan.startTime || templateSlot?.startTime || defaultTime.start;
                    const endT = plan.endTime || templateSlot?.endTime || defaultTime.end;
                    return { plan, startT, endT };
                  })
                  // 시작 시간(HH:mm) 오름차순. 시간 미정은 뒤로.
                  .sort((a, b) => {
                    if (!a.startT) return 1;
                    if (!b.startT) return -1;
                    return a.startT.localeCompare(b.startT);
                  });

                return (
                  <div key={m.id} className={`flex flex-col transition-colors ${isExpanded ? 'bg-primary-50/20 dark:bg-primary-900/10' : ''}`}>
                    {/* 이용자 행 */}
                    <div className={`flex items-center gap-3 px-4 py-1.5 transition-colors ${isCompleted ? 'bg-surface-50/50 dark:bg-surface-800/30' : ''}`}>
                      <button
                        onClick={() => setExpandedBenId(isExpanded ? null : m.beneficiaryId)}
                        className="w-12 h-12 rounded-full bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center shrink-0 text-xl relative hover:ring-2 hover:ring-primary-300 dark:hover:ring-primary-700 transition-all"
                      >
                        {ben ? getBeneficiaryEmoji(ben.id, ben.gender || '') : <User className="w-5 h-5 text-surface-400 dark:text-surface-500" />}
                        {isCompleted && (
                          <div className="absolute -bottom-1 -right-1 bg-white dark:bg-surface-900 rounded-full border-2 border-white dark:border-surface-900">
                            {hasAbsent
                              ? <XCircle className="w-4 h-4 text-amber-500" />
                              : <CheckCircle className="w-4 h-4 text-green-500" />}
                          </div>
                        )}
                      </button>
                      
                      <button
                        onClick={() => setExpandedBenId(isExpanded ? null : m.beneficiaryId)}
                        className="flex-1 min-w-0 flex flex-col justify-center text-left hover:opacity-80 transition-opacity min-h-[48px]"
                      >
                        <div className="flex items-baseline gap-2">
                          <span className={`font-bold text-base truncate ${isCompleted ? 'text-surface-600 dark:text-surface-300' : 'text-surface-900 dark:text-surface-50'}`}>
                            {ben?.name || '알수없음'}
                          </span>
                          {ben?.disabilityType && (
                            <span className="text-xs text-surface-400 dark:text-surface-500 shrink-0">
                              {ben.disabilityType}장애
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-surface-500 mt-0.5 flex items-center gap-1">
                          {isExpanded
                            ? <><ChevronUp className="w-3 h-3" />일정 접기</>
                            : <><ChevronDown className="w-3 h-3" />{hasAbsent ? '결석' : isCompleted ? '오늘 기록 완료됨' : '일정 보기'}</>
                          }
                        </span>
                      </button>
                      
                      {!isReadOnly ? (
                        <button
                          onClick={() => handleOpenMatchingModal(m)}
                          className={`shrink-0 min-h-[48px] min-w-[48px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 ${
                            isCompleted
                              ? 'text-primary-700 bg-primary-100 hover:bg-primary-200 dark:text-primary-300 dark:bg-primary-900/40 dark:hover:bg-primary-900/60 border border-primary-200 dark:border-primary-800'
                              : 'text-white bg-primary-500 hover:bg-primary-600 shadow-sm shadow-primary-500/30'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">기록 추가</span>
                          <span className="sm:hidden">추가</span>
                        </button>
                      ) : (
                        <div className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700">
                          <Lock className="w-3 h-3" />
                          <span className="hidden sm:inline">읽기전용</span>
                        </div>
                      )}
                    </div>

                    {/* 확장된 상세 패널 */}
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-6 border-t border-surface-100 dark:border-surface-700/50 bg-white/50 dark:bg-surface-900/50 space-y-4">
                        {/* 오늘의 활동 기록 목록 */}
                        <div>
                          <h4 className="text-sm font-bold mb-2 flex items-center gap-1.5 text-surface-700 dark:text-surface-300">
                            <span>📋</span>
                            오늘의 활동 기록
                            <span className="ml-auto text-xs font-normal text-surface-400 dark:text-surface-500">
                              {benRecords.length}건
                            </span>
                          </h4>

                          {benRecords.length === 0 ? (
                            <div className="text-center py-4 text-surface-400 dark:text-surface-500 text-sm border border-dashed border-surface-200 dark:border-surface-700 rounded-xl">
                              아직 기록이 없습니다.
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2">
                              {benRecords.map(rec => {
                                const isMyRecord = rec.createdBy === currentUserId;
                                const recTime = rec.createdAt
                                  ? format(new Date(rec.createdAt), 'HH:mm')
                                  : '';
                                return (
                                  <div
                                    key={rec.id}
                                    className={`rounded-xl border p-3 flex flex-col gap-1.5 ${
                                      isMyRecord
                                        ? 'border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-900/10'
                                        : 'border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/50'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 flex-wrap">
                                      {rec.status === 'absent' && (
                                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                                          결석
                                        </span>
                                      )}
                                      {(rec.startTime || rec.endTime) && (
                                        <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-surface-100 dark:bg-surface-700 text-surface-600 dark:text-surface-300">
                                          🚌 {rec.startTime && rec.endTime
                                            ? `등원 ${rec.startTime} ~ 하원 ${rec.endTime}`
                                            : rec.startTime
                                              ? `등원 ${rec.startTime}`
                                              : `하원 ${rec.endTime}`}
                                        </span>
                                      )}
                                      <span className="text-xs text-surface-400 dark:text-surface-500 ml-auto flex items-center gap-1">
                                        {isMyRecord ? (
                                          <span className="text-primary-500 font-semibold">나</span>
                                        ) : (
                                          <span>{employees[rec.createdBy] || '타 직원'}</span>
                                        )}
                                        {recTime && <> · {recTime} 작성</>}
                                      </span>
                                      {!isReadOnly && isMyRecord && (
                                        <div className="flex items-center gap-1">
                                          <button
                                            onClick={() => handleOpenEditModal(rec)}
                                            className="shrink-0 min-h-[48px] min-w-[48px] flex items-center justify-center p-2 rounded-lg text-surface-400 hover:text-primary-500 hover:bg-primary-50 dark:hover:bg-primary-900/30 transition-colors"
                                            title="내 기록 수정"
                                          >
                                            <Pencil className="w-4 h-4" />
                                          </button>
                                          {canDeleteRecord && (
                                            <button
                                              onClick={() => setRecordToDelete(rec.id)}
                                              className="shrink-0 min-h-[48px] min-w-[48px] flex items-center justify-center p-2 rounded-lg text-surface-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                                              title="내 기록 삭제"
                                            >
                                              <Trash2 className="w-4 h-4" />
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                    {rec.supportContent && (
                                      <p className="text-sm text-surface-700 dark:text-surface-200 leading-relaxed whitespace-pre-wrap">
                                        {rec.supportContent}
                                      </p>
                                    )}
                                    {rec.status === 'absent' && (
                                      <p className="text-sm text-surface-700 dark:text-surface-200 leading-relaxed whitespace-pre-wrap">
                                        {rec.specialNote || <span className="text-surface-400 dark:text-surface-500">(사유 미입력)</span>}
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* 이용자의 배정된 일정 */}
                        <div className="pt-6 mt-2 border-t border-surface-200 dark:border-surface-700/60">
                          <h4 className="text-sm font-bold mb-4 flex items-center gap-1.5 text-surface-700 dark:text-surface-300">
                            <Clock className="w-4 h-4 text-surface-400" />
                            이용자 배정 일정
                          </h4>
                        
                          <div className="bg-surface-50/70 dark:bg-surface-800/30 rounded-xl p-4 border border-surface-100 dark:border-surface-700/50">
                            {userPlans.length === 0 ? (
                              <div className="text-center py-3 text-surface-400 dark:text-surface-500 text-sm">
                              배정된 일정이 없습니다.
                            </div>
                          ) : (
                            <div className="flex flex-col">
                              {userPlans.map(({ plan, startT, endT }, idx) => {
                                let isCurrentSlot = false;
                                if (isTodayDate && startT && endT) {
                                  const [startHour, startMin] = startT.split(':').map(Number);
                                  const [endHour, endMin] = endT.split(':').map(Number);
                                  if (!isNaN(startHour) && !isNaN(endHour)) {
                                    const startTotalMinutes = startHour * 60 + (startMin || 0);
                                    const endTotalMinutes = endHour * 60 + (endMin || 0);
                                    isCurrentSlot = currentMinutes >= startTotalMinutes && currentMinutes < endTotalMinutes;
                                  }
                                }

                                return (
                                  <div key={plan.id} className="flex items-stretch gap-3 group">
                                    <div className="flex flex-col items-center shrink-0 w-4">
                                      <div className={`w-2.5 h-2.5 rounded-full mt-2.5 shrink-0 border-2 ${
                                        isCurrentSlot
                                          ? 'bg-primary-500 border-primary-400'
                                          : 'bg-surface-200 dark:bg-surface-600 border-surface-300 dark:border-surface-500'
                                      }`} />
                                      {idx < userPlans.length - 1 && (
                                        <div className="w-px flex-1 bg-surface-200 dark:bg-surface-700 my-0.5" />
                                      )}
                                    </div>

                                    <div className={`flex-1 flex items-start justify-between gap-2 py-2 pb-3 ${
                                      isCurrentSlot ? 'opacity-100' : 'opacity-80 group-hover:opacity-100'
                                    }`}>
                                      <div className="flex flex-col min-w-0">
                                        <span className={`text-sm font-semibold truncate ${
                                          isCurrentSlot ? 'text-primary-600 dark:text-primary-400' : 'text-surface-800 dark:text-surface-100'
                                        }`}>
                                          {plan.program || plan.activityType || '프로그램 미정'}
                                        </span>
                                        {plan.timeSlot && (
                                          <span className="text-xs text-surface-400 dark:text-surface-500 mt-0.5">{plan.timeSlot}</span>
                                        )}
                                      </div>
                                      <div className={`text-xs font-mono shrink-0 px-2 py-0.5 rounded-full mt-0.5 ${
                                        isCurrentSlot
                                          ? 'text-primary-600 dark:text-primary-400 bg-primary-100 dark:bg-primary-900/40 font-semibold'
                                          : 'text-surface-400 dark:text-surface-500 bg-surface-100 dark:bg-surface-800'
                                      }`}>
                                        {startT ? `${startT}–${endT}` : '시간 미정'}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
});
