import { useState, useEffect, useId } from 'react';
import { X, Loader2, Save } from 'lucide-react';
import toast from '../../../lib/toast';
import { getActivityPlansByDateAndGroup, replaceGroupActivityPlansBatch } from '../../../lib/firestore/activityPlans';
import { getBeneficiaryEmoji } from '../../../lib/emojiUtils';
import { DELETED_BENEFICIARY_LABEL } from '../../../lib/beneficiaryUtils';
import type { ActivityPlan } from '../../../types/activityPlan';
import type { Beneficiary } from '../../../types/beneficiary';
import type { ClassMatching } from '../../../types/classMatching';
import type { DailyPlanTemplate, DailyPlanTemplateSlot } from '../../../types/dailyPlanTemplate';
import { getSlotsForDate } from '../../../types/dailyPlanTemplate';
import { getPrograms } from '../../../lib/firestore/programs';
import type { Program } from '../../../types/program';
import type { BeneficiaryMonthlyActivity } from '../../../types/beneficiaryMonthlyActivity';

/** 'YYYY-MM-DD' → '8월 14일(금)' — 안내 문구는 요일까지 보여야 왜 그 날짜인지 납득된다 */
function formatDateLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const weekday = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
  return `${d.getMonth() + 1}월 ${d.getDate()}일(${weekday})`;
}

export default function GroupActivityPlanPanel({
  group,
  date,
  onDateChange,
  groupMembers,
  beneficiaries,
  templates,
  monthlyActivities,
  orgId,
  uid,
  onClose,
  autoMovedFromToday = false,
  isNonOperatingDay = false,
  onGoToday,
}: {
  group: string;
  date: string;
  onDateChange: (d: string) => void;
  groupMembers: ClassMatching[];
  beneficiaries: Beneficiary[];
  templates: DailyPlanTemplate[];
  monthlyActivities: BeneficiaryMonthlyActivity[];
  orgId: string;
  uid: string;
  onClose: () => void;
  /** 오늘이 운영일이 아니라 최근 운영일로 열었다 — 이유를 밝히고 돌아갈 길을 준다 */
  autoMovedFromToday?: boolean;
  /** 지금 보고 있는 날짜가 운영일이 아니다 (직접 주말·휴일로 이동한 경우 포함) */
  isNonOperatingDay?: boolean;
  onGoToday?: () => void;
}) {
  const [programs, setPrograms] = useState<Record<string, Record<string, string>>>({});
  const [programObjects, setProgramObjects] = useState<Program[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fieldId = useId();

  useEffect(() => {
    if (!orgId) return;
    getPrograms(orgId)
      .then(setProgramObjects)
      .catch(console.error);
  }, [orgId]);

  useEffect(() => {
    if (!orgId || !date || !group) return;
    setLoading(true);
    getActivityPlansByDateAndGroup(orgId, date, group)
      .then((existing: ActivityPlan[]) => {
        const map: Record<string, Record<string, string>> = {};
        // '일괄 입력' 등은 beneficiaryId 없이 반 단위(반 공통)로 저장한다.
        // 이용자 미지정 문서는 슬롯별로 따로 모아 두었다가 폴백으로 사용한다.
        const commonBySlot: Record<string, string> = {};
        existing.forEach(plan => {
          if (!plan.timeSlot) return;
          if (plan.beneficiaryId) {
            if (!map[plan.beneficiaryId]) map[plan.beneficiaryId] = {};
            map[plan.beneficiaryId][plan.timeSlot] = plan.program || '';
          } else {
            commonBySlot[plan.timeSlot] = plan.program || '';
          }
        });
        // 이용자별 값이 없는 슬롯은 반 공통 값으로 폴백해 모든 멤버에 펼친다.
        // (렌더가 아닌 map 자체에 채워 넣어, 저장 시 이용자 단위로 정착되게 한다.)
        if (Object.keys(commonBySlot).length > 0) {
          groupMembers.forEach(m => {
            if (!map[m.beneficiaryId]) map[m.beneficiaryId] = {};
            Object.entries(commonBySlot).forEach(([slot, prog]) => {
              if (map[m.beneficiaryId][slot] === undefined) {
                map[m.beneficiaryId][slot] = prog;
              }
            });
          });
        }
        setPrograms(map);
      })
      .catch(() => toast.error('기존 일정을 불러오지 못했습니다.'))
      .finally(() => setLoading(false));
    // group+date 가 바뀌면 부모에서 key로 재마운트되므로 groupMembers 는 deps 에서 제외한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, date, group]);

  const handleChange = (beneficiaryId: string, slotName: string, value: string) => {
    setPrograms(prev => ({
      ...prev,
      [beneficiaryId]: { ...(prev[beneficiaryId] || {}), [slotName]: value },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const plans: Parameters<typeof replaceGroupActivityPlansBatch>[3] = [];
      groupMembers.forEach(m => {
        const ben = beneficiaries.find(b => b.id === m.beneficiaryId);
        if (!ben) return;
        const act = monthlyActivities.find(a => a.beneficiaryId === ben.id);
        const tmpl = templates.find(t => t.id === act?.dailyPlanTemplateId);
        if (!tmpl) return;
        getSlotsForDate(tmpl, date).forEach((slot: DailyPlanTemplateSlot) => {
          const prog = programs[ben.id]?.[slot.name] || '';
          if (prog) {
            plans.push({
              date,
              group,
              beneficiaryId: ben.id,
              timeSlot: slot.name,
              program: prog,
              status: 'planned' as const,
            });
          }
        });
      });
      await replaceGroupActivityPlansBatch(orgId, date, group, plans, uid);
      toast.success('일정이 저장되었습니다.');
    } catch {
      toast.error('저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const membersWithTemplate = groupMembers.filter(m =>
    !!monthlyActivities.find(a => a.beneficiaryId === m.beneficiaryId)?.dailyPlanTemplateId
  );
  const membersWithoutTemplate = groupMembers.filter(m =>
    !monthlyActivities.find(a => a.beneficiaryId === m.beneficiaryId)?.dailyPlanTemplateId
  );

  return (
    <div className="card overflow-hidden flex flex-col lg:sticky lg:top-4 max-h-[calc(100vh-6rem)] animate-fade-in">
      {/* 헤더 */}
      <div className="px-4 py-3 border-b border-surface-100 dark:border-surface-700 flex items-center justify-between bg-primary-50 dark:bg-primary-900/20 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-primary-500 flex items-center justify-center text-white text-xs font-bold shrink-0">
            {group.charAt(0)}
          </div>
          <div>
            <h3 className="font-bold text-surface-900 dark:text-surface-50 text-sm">{group} 일정 입력</h3>
            <p className="text-xs text-surface-400 mt-0.5">이용자별 계획틀에 프로그램을 입력하세요</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="text-surface-400 hover:text-surface-600 dark:hover:text-surface-200 p-1.5 rounded-lg hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 날짜 선택 */}
      <div className="px-4 py-3 border-b border-surface-100 dark:border-surface-700 shrink-0 space-y-2">
        <label htmlFor={`${fieldId}-date`} className="text-xs font-medium text-surface-600 dark:text-surface-400 mb-1 block">날짜 선택</label>
        <input
          id={`${fieldId}-date`}
          type="date"
          className="input w-full py-1.5 text-sm"
          value={date}
          onChange={e => onDateChange(e.target.value)}
        />

        {/* 오늘이 운영일이 아니라 자동으로 최근 운영일을 열었을 때 — 이유와 복귀 경로를 밝힌다 */}
        {autoMovedFromToday && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
          >
            <span>오늘은 운영일이 아니라 최근 운영일 <strong>{formatDateLabel(date)}</strong>을 열었어요.</span>
            {onGoToday && (
              <button
                type="button"
                onClick={onGoToday}
                aria-label="오늘 날짜로 이동"
                className="ml-auto shrink-0 rounded-md bg-white dark:bg-surface-800 border border-amber-300 dark:border-amber-700 px-2 py-0.5 font-medium hover:bg-amber-100 dark:hover:bg-surface-700 transition-colors"
              >
                오늘 보기
              </button>
            )}
          </div>
        )}

        {/* 직접 주말·휴일로 이동한 경우 — 비어 보이는 이유를 밝힌다 */}
        {!autoMovedFromToday && isNonOperatingDay && (
          <p role="status" className="text-xs text-surface-500 dark:text-surface-400">
            {formatDateLabel(date)}은 운영일이 아니에요 (주말·휴일). 계획틀에 시간대가 없으면 아래가 비어 보입니다.
          </p>
        )}
      </div>

      {/* 이용자별 슬롯 입력 */}
      <div className="overflow-y-auto flex-1 p-3 space-y-3">
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
          </div>
        ) : groupMembers.length === 0 ? (
          <p className="text-center text-sm text-surface-400 py-8">배정된 이용자가 없습니다.</p>
        ) : (
          <>
            {membersWithTemplate.map(m => {
              const ben = beneficiaries.find(b => b.id === m.beneficiaryId);
              if (!ben) return null;
              const act = monthlyActivities.find(a => a.beneficiaryId === ben.id);
              const tmpl = templates.find(t => t.id === act?.dailyPlanTemplateId);
              if (!tmpl) return null;
              const emoji = getBeneficiaryEmoji(ben.id, ben.gender);
              return (
                <div key={ben.id} className="rounded-xl border border-surface-100 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/40 overflow-hidden">
                  <div className="px-3 py-2 bg-white dark:bg-surface-800 border-b border-surface-100 dark:border-surface-700 flex items-center gap-2">
                    <span className="text-base leading-none">{emoji}</span>
                    <span className="font-semibold text-sm text-surface-800 dark:text-surface-100">{ben.name}</span>
                    <span className="text-xs text-surface-400 bg-surface-100 dark:bg-surface-700 px-1.5 py-0.5 rounded-full ml-auto">{tmpl.label}</span>
                  </div>
                  <div className="divide-y divide-surface-100 dark:divide-surface-700">
                    {getSlotsForDate(tmpl, date).map((slot: DailyPlanTemplateSlot) => (
                      <div key={slot.id} className="flex items-center gap-2 px-3 py-2">
                        <div className="min-w-[72px]">
                          <span className="text-xs font-medium text-surface-600 dark:text-surface-300">{slot.name}</span>
                          <p className="text-[10px] text-surface-400">{slot.startTime}–{slot.endTime}</p>
                        </div>
                        <input
                          type="text"
                          list="group-panel-program-list"
                          placeholder="프로그램명"
                          className="input flex-1 py-1 text-xs"
                          value={programs[ben.id]?.[slot.name] || ''}
                          onChange={e => handleChange(ben.id, slot.name, e.target.value)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {membersWithoutTemplate.length > 0 && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-900/20 p-3">
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mb-1.5">⚠️ 하루 계획틀 미지정 이용자</p>
                <div className="flex flex-wrap gap-1">
                  {membersWithoutTemplate.map(m => {
                    const ben = beneficiaries.find(b => b.id === m.beneficiaryId);
                    return (
                      <span key={m.id} className="text-xs bg-white dark:bg-surface-800 border border-amber-200 dark:border-amber-700 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full">
                        {ben?.name || DELETED_BENEFICIARY_LABEL}
                      </span>
                    );
                  })}
                </div>
                <p className="text-[10px] text-amber-500 mt-1.5">이용자 관리에서 계획틀 지정 후 입력 가능합니다.</p>
              </div>
            )}
          </>
        )}
      </div>

      <div className="px-4 py-3 border-t border-surface-100 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/30 flex gap-2 shrink-0">
        <button onClick={onClose} className="btn btn-outline flex-1 py-1.5 text-sm" disabled={saving}>
          취소
        </button>
        <button onClick={handleSave} className="btn btn-primary flex-1 py-1.5 text-sm" disabled={saving || loading}>
          {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
          저장
        </button>
      </div>

      <datalist id="group-panel-program-list">
        {programObjects.map(p => (
          <option key={p.id} value={p.subCategory}>
            {p.mainCategory ? `[${p.mainCategory}]` : ''}
          </option>
        ))}
      </datalist>
    </div>
  );
}
