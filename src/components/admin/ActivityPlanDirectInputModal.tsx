import React, { useState, useEffect, useMemo, useId } from 'react';
import { format, eachDayOfInterval, isWeekend, startOfMonth, endOfMonth } from 'date-fns';
import { ko } from 'date-fns/locale';
import { X, Edit2, Loader2, Save, Trash2 } from 'lucide-react';
import { TimeSlot, ActivityPlan } from '../../types/activityPlan';
import { uploadExcelActivityPlansBatch } from '../../lib/firestore/activityPlans';
import { buildFanoutPlans } from '../../lib/activityPlanDirectInputFanout';
import type { DailyPlanTemplate, Weekday } from '../../types/dailyPlanTemplate';
import type { Beneficiary } from '../../types/beneficiary';
import type { ClassMatching } from '../../types/classMatching';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import toast from '../../lib/toast';
import { logger } from '../../lib/logger';
import ModalShell from '../common/ModalShell';
import { useBulkRows } from '../../hooks/useBulkRows';
import { DEFAULT_TIME_SLOTS } from '../../lib/constants';

interface InputRow {
  id: string;
  date: string;
  group: string;
  templateName?: string;
  templateId?: string;
  timeSlot: TimeSlot | '';
  program: string;
}

interface ActivityPlanDirectInputModalProps {
  isOpen: boolean;
  onClose: () => void;
  allGroups: string[];
  programs: string[];
  holidays: Record<string, string>;
  organizationId: string;
  userId: string;
  onSuccess: () => void;
  existingPlans: ActivityPlan[];
  currentMonth: Date;
  defaultExcludeWeekends?: boolean;
  defaultExcludeHolidays?: boolean;
  allTemplates: DailyPlanTemplate[];
  beneficiaries: Beneficiary[];
  classMatchings: ClassMatching[];
  beneficiaryActivities: BeneficiaryMonthlyActivity[];
}

export default function ActivityPlanDirectInputModal({
  isOpen, onClose, allGroups, programs, holidays, organizationId, userId, onSuccess, existingPlans, currentMonth, defaultExcludeWeekends, defaultExcludeHolidays, allTemplates, classMatchings, beneficiaryActivities
}: ActivityPlanDirectInputModalProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [excludeWeekends, setExcludeWeekends] = useState(true);
  const [excludeHolidays, setExcludeHolidays] = useState(true);
  // 대상 반은 기본값 없음 — 사용자가 필요한 반만 직접 선택한다.
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);

  const createNewRow = (): InputRow => ({ id: crypto.randomUUID(), date: '', group: '', timeSlot: '', program: '' });
  // rows 상태 + Ctrl+Z 실행취소 히스토리는 공통 훅으로 위임 (당사자/프로그램 일괄입력 모달과 동일 로직)
  const { rows, setRows, pushHistory } = useBulkRows<InputRow>(isOpen, createNewRow);
  const [loading, setLoading] = useState(false);
  const fieldId = useId();

  const uniqueDates = useMemo(() => Array.from(new Set(rows.map(r => r.date))), [rows]);

  // isOpen될 때 currentMonth 기준으로 날짜 및 설정 초기화
  useEffect(() => {
    if (isOpen) {
      setStartDate(format(startOfMonth(currentMonth), 'yyyy-MM-dd'));
      setEndDate(format(endOfMonth(currentMonth), 'yyyy-MM-dd'));
      setSelectedGroups([]);
      setExcludeWeekends(defaultExcludeWeekends ?? true);
      setExcludeHolidays(defaultExcludeHolidays ?? true);
    }
  }, [isOpen, currentMonth, defaultExcludeWeekends, defaultExcludeHolidays]);

  const handleGenerateRows = () => {
    if (!startDate || !endDate) {
      toast.error('시작일과 종료일을 입력해주세요.');
      return;
    }
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (start > end) {
      toast.error('종료일이 시작일보다 빠를 수 없습니다.');
      return;
    }
    if (selectedGroups.length === 0) {
      toast.error('대상 반을 선택해주세요.');
      return;
    }

    const days = eachDayOfInterval({ start, end });
    const newRows: InputRow[] = [];
    
    // 반 → 날짜 → 시간대 순으로 행 생성
    const validDays = days.filter(day => {
      const dateStr = format(day, 'yyyy-MM-dd');
      if (excludeWeekends && isWeekend(day)) return false;
      if (excludeHolidays && holidays[dateStr]) return false;
      return true;
    });

    selectedGroups.forEach(group => {
      // 해당 반에 배정된 이용자들
      const groupMembers = classMatchings.filter(m => m.group === group);
      // 이용자들이 사용 중인 계획틀 ID들 수집 (중복 제거)
      const usedTemplateIds = Array.from(new Set(
        groupMembers
          .map(m => beneficiaryActivities.find(a => a.beneficiaryId === m.beneficiaryId)?.dailyPlanTemplateId)
          .filter(Boolean)
      )) as string[];

      // 사용하는 계획틀 정보 가져오기
      const templatesToUse = usedTemplateIds.length > 0 
        ? usedTemplateIds.map(id => allTemplates.find(t => t.id === id)).filter(Boolean) as DailyPlanTemplate[]
        : [];

      if (templatesToUse.length === 0) {
        // 계획틀 지정이 없는 경우 기본 슬롯 사용
        const defaultSlots = DEFAULT_TIME_SLOTS;
        validDays.forEach(day => {
          const dateStr = format(day, 'yyyy-MM-dd');
          defaultSlots.forEach(slot => {
            const existingPlan = existingPlans.find(
              p => p.date === dateStr && p.group === group && p.timeSlot === slot
            );
            newRows.push({
              id: Math.random().toString(36).substring(2, 9),
              date: dateStr,
              group,
              templateName: '기본(미지정)',
              timeSlot: slot as TimeSlot,
              program: existingPlan?.program || ''
            });
          });
        });
      } else {
        // 배정된 모든 템플릿에 대해: 템플릿 -> 날짜 -> 슬롯 순으로 생성
        //
        // 요일별 설정(slotsByWeekday) 유무에 따라 두 가지 모드:
        //   - slotsByWeekday 없음: 기본 slots를 전 요일에 적용
        //   - slotsByWeekday 있음: 명시적으로 설정된 요일만 행 생성 (공통 slots 폴백 없음)
        //     → 예) 목요일만 설정된 통합돌봄 → 목요일 날짜만 생성
        templatesToUse.forEach(tmpl => {
          const weekdayMap = tmpl.slotsByWeekday;
          const isWeekdayTemplate = weekdayMap != null && Object.values(weekdayMap).some(arr => arr && arr.length > 0);

          validDays.forEach(day => {
            const dateStr = format(day, 'yyyy-MM-dd');
            let daySlots;

            if (isWeekdayTemplate) {
              const weekday = day.getDay() as Weekday;
              daySlots = weekdayMap?.[weekday];
              if (!daySlots || daySlots.length === 0) return; // 이 요일엔 설정 없음 → 건너뜀
            } else {
              daySlots = tmpl.slots;
              if (daySlots.length === 0) return;
            }

            daySlots.forEach(slot => {
              const existingPlan = existingPlans.find(
                p => p.date === dateStr && p.group === group && p.timeSlot === slot.name
              );
              newRows.push({
                id: Math.random().toString(36).substring(2, 9),
                date: dateStr,
                group,
                templateName: tmpl.label,
                templateId: tmpl.id,
                timeSlot: slot.name as TimeSlot,
                program: existingPlan?.program || ''
              });
            });
          });
        });
      }
    });

    if (newRows.length === 0) {
      toast.error('조건에 맞는 날짜가 없습니다.');
      return;
    }

    pushHistory(rows);
    setRows(newRows);
    toast.success(`${newRows.length}개의 입력 행이 생성되었습니다.`);
  };

  const handleRemoveRow = (id: string) => {
    pushHistory(rows);
    setRows(rows.filter(r => r.id !== id));
  };

  const handleChange = (id: string, field: keyof InputRow, value: string) => {
    setRows(rows.map(r => r.id === id ? { ...r, [field]: value } : r));
  };

  const handleProgramPaste = (e: React.ClipboardEvent, rowIndex: number) => {
    const text = e.clipboardData.getData('text');
    if (!text) return;

    const clipRows = text.split(/\r?\n/);
    if (clipRows.length > 0 && clipRows[clipRows.length - 1] === '') {
      clipRows.pop();
    }

    if (clipRows.length === 0) return;
    // 1줄 복사 등은 기본 동작에 위임
    if (clipRows.length === 1 && clipRows[0].split('\t').length === 1) return;

    e.preventDefault();
    pushHistory(rows);
    
    const newRows = [...rows];
    let addedCount = 0;

    clipRows.forEach((clipRow, i) => {
      const targetIndex = rowIndex + i;
      if (targetIndex < newRows.length) {
        const val = clipRow.split('\t')[0].trim();
        newRows[targetIndex] = { ...newRows[targetIndex], program: val };
        addedCount++;
      }
    });

    setRows(newRows);
    if (addedCount > 0) {
      toast.success(`${addedCount}개 행의 프로그램명을 붙여넣었습니다.`);
    }
  };

  const handleSave = async () => {
    // 유효성 검사 (프로그램명이 비어있지 않은 것만 필터링)
    const validRows = rows.filter(r => r.date && r.group && r.timeSlot && r.program.trim());
    
    if (validRows.length === 0) {
      toast.error('저장할 유효한 데이터가 없습니다. 빈칸을 확인해주세요.');
      return;
    }

    try {
      setLoading(true);
      // 계획틀이 지정된 행은 같은 반·같은 계획틀에 속한 이용자 각각에게 fan-out 저장한다.
      // (직원 화면·그룹 편집과 동일한 이용자 단위 형식으로 통일 — beneficiaryId 포함)
      // 계획틀 미지정 행, 또는 해당 계획틀 멤버가 없는 행은 반(group) 공통으로 저장한다.
      const plansToUpload = buildFanoutPlans(
        validRows.map(r => ({
          date: r.date,
          group: r.group,
          timeSlot: r.timeSlot as TimeSlot,
          program: r.program.trim(),
          templateId: r.templateId,
        })),
        classMatchings,
        beneficiaryActivities,
      );

      await uploadExcelActivityPlansBatch(organizationId, userId, plansToUpload);
      toast.success(`${validRows.length}건의 일정이 일괄 저장되었습니다.`);
      onSuccess();
      onClose();
    } catch (err) {
      logger.error(err);
        toast.error('일괄 저장 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const toggleGroup = (grp: string) => {
    if (selectedGroups.includes(grp)) {
      setSelectedGroups(selectedGroups.filter(g => g !== grp));
    } else {
      setSelectedGroups([...selectedGroups, grp]);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalShell isOpen={isOpen} maxWidthClass="max-w-5xl" containerClassName="h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-primary-600 flex items-center justify-between shrink-0">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Edit2 className="w-5 h-5" />
            활동계획 일괄 직접 입력
          </h2>
          <button aria-label="닫기" onClick={onClose} className="text-white/80 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        {/* Body */}
        <div className="flex-1 flex flex-col p-6 overflow-hidden gap-4">
          
          {/* Controls */}
          <div className="bg-surface-50 dark:bg-surface-800 p-4 rounded-xl border border-surface-200 dark:border-surface-700 shrink-0 space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1.5">
                <span id={`${fieldId}-period`} className="text-sm font-medium text-surface-700 dark:text-surface-300">기간 설정</span>
                <div role="group" aria-labelledby={`${fieldId}-period`} className="flex items-center gap-2">
                  <input
                    type="date"
                    aria-label="시작일"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="input text-sm py-1.5 px-3 bg-white dark:bg-surface-900"
                  />
                  <span className="text-surface-500 font-medium">~</span>
                  <input
                    type="date"
                    aria-label="종료일"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="input text-sm py-1.5 px-3 bg-white dark:bg-surface-900"
                  />
                </div>
              </div>
              


              <div className="ml-auto">
                <button onClick={handleGenerateRows} className="btn btn-primary shadow-sm py-1.5">
                  입력 행 자동 생성
                </button>
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-surface-200 dark:border-surface-700">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-medium text-surface-700 dark:text-surface-300">
                  대상 반 선택 {selectedGroups.length > 0 && <span className="text-primary-600 dark:text-primary-400">({selectedGroups.length}개 선택)</span>}
                </label>
                {allGroups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedGroups(selectedGroups.length === allGroups.length ? [] : [...allGroups])}
                    className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
                  >
                    {selectedGroups.length === allGroups.length ? '전체 해제' : '전체 선택'}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {allGroups.map(grp => (
                  <button
                    key={grp}
                    onClick={() => toggleGroup(grp)}
                    className={`px-3 py-1 rounded-full text-sm font-medium transition-colors border ${
                      selectedGroups.includes(grp) 
                        ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300 border-primary-200 dark:border-primary-800' 
                        : 'bg-white dark:bg-surface-900 text-surface-500 border-surface-200 dark:border-surface-700 hover:bg-surface-100 dark:hover:bg-surface-800'
                    }`}
                  >
                    {grp}반
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Data Grid */}
          <div className="flex-1 overflow-hidden flex flex-col rounded-xl border border-surface-200 dark:border-surface-700 bg-white dark:bg-surface-900 relative">
            <div className="flex text-sm text-left bg-surface-50 dark:bg-surface-800 text-surface-600 dark:text-surface-300 font-semibold border-b border-surface-200 dark:border-surface-700 shadow-sm shrink-0 pr-[10px]">
              <div className="px-4 py-3 w-12 shrink-0 text-center">No</div>
              <div className="px-4 py-3 w-40 shrink-0">날짜</div>
              <div className="px-4 py-3 w-20 shrink-0">반</div>
              <div className="px-4 py-3 w-32 shrink-0">계획틀</div>
              <div className="px-4 py-3 w-28 shrink-0">시간대</div>
              <div className="px-4 py-3 flex-1 min-w-[200px]">프로그램명</div>
              <div className="px-4 py-3 w-16 shrink-0 text-center">삭제</div>
            </div>
            
            <div className="flex-1 relative">
              {rows.length === 0 ? (
                <div className="absolute inset-0 flex items-center justify-center p-8 text-center text-surface-500 dark:text-surface-400 flex-col">
                  상단의 [입력 행 자동 생성] 버튼을 클릭하여 입력 칸을 만들어주세요.<br/>
                  <span className="text-xs text-surface-400 mt-2 block">(<strong>Ctrl + Z</strong>를 눌러 실행 취소가 가능합니다.)</span>
                </div>
              ) : (
                <div className="absolute inset-0 overflow-y-auto overflow-x-auto">
                  {rows.map((row, index) => {
                    const dateIndex = uniqueDates.indexOf(row.date);
                    const isEvenDate = dateIndex % 2 === 0;
                    const bgClass = isEvenDate ? 'bg-white dark:bg-surface-900' : 'bg-surface-50/80 dark:bg-surface-800/50';
                    return (
                      <div
                        key={row.id}
                        className={`flex items-center text-sm border-b border-surface-200 dark:border-surface-700 hover:bg-primary-50/50 dark:hover:bg-primary-900/20 transition-colors ${bgClass}`}
                        style={{ minHeight: 45 }}
                      >
                        <div className="px-4 w-12 shrink-0 text-center text-surface-400">{index + 1}</div>
                        <div className="px-4 w-40 shrink-0">
                          <div className="flex items-center gap-1 font-medium text-surface-900 dark:text-surface-100">
                            {row.date}
                            <span className="text-xs text-surface-500">
                              ({format(new Date(row.date), 'E', { locale: ko })})
                            </span>
                          </div>
                        </div>
                        <div className="px-4 w-20 shrink-0 font-medium text-surface-900 dark:text-surface-100">
                          {row.group}반
                        </div>
                        <div className="px-4 w-32 shrink-0 text-surface-600 dark:text-surface-300 text-xs">
                          <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                            {row.templateName || '기본형'}
                          </span>
                        </div>
                        <div className="px-4 w-28 shrink-0 font-medium text-surface-900 dark:text-surface-100">
                          {row.timeSlot}
                        </div>
                        <div className="px-4 flex-1 min-w-[200px]">
                          <input
                            type="text"
                            value={row.program}
                            onChange={e => handleChange(row.id, 'program', e.target.value)}
                            onPaste={(e) => handleProgramPaste(e, index)}
                            placeholder="프로그램명 입력"
                            className="w-full bg-transparent border-0 focus:ring-0 p-1 text-sm rounded hover:bg-surface-100 dark:hover:bg-surface-800"
                            list="program-suggestions"
                          />
                        </div>
                        <div className="px-4 w-16 shrink-0 text-center">
                          <button
                            onClick={() => handleRemoveRow(row.id)}
                            aria-label={`${index + 1}번째 행 삭제`}
                            className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <datalist id="program-suggestions">
                {programs.map(p => <option key={p} value={p} />)}
              </datalist>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-surface-100 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30 flex justify-end gap-3 shrink-0">
          <div className="mr-auto text-sm text-amber-600 dark:text-amber-400 font-medium flex items-center">
            ※ 빈 칸이 있는 행은 저장 시 무시됩니다.
          </div>
          <button onClick={onClose} className="btn btn-outline" disabled={loading}>
            닫기
          </button>
          <button onClick={handleSave} className="btn btn-primary" disabled={loading || rows.length === 0}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
            {loading ? '저장 중...' : '일괄 저장'}
          </button>
        </div>
    </ModalShell>
  );
}


