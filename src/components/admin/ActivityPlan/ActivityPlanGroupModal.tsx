import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { Edit2, Plus, X } from 'lucide-react';
import type { DailyPlanTemplate } from '../../../types/dailyPlanTemplate';
import { getSlotsForDate } from '../../../types/dailyPlanTemplate';
import type { ClassMatching } from '../../../types/classMatching';
import type { Beneficiary } from '../../../types/beneficiary';
import type { Program } from '../../../types/program';
import type { BeneficiaryMonthlyActivity } from '../../../types/beneficiaryMonthlyActivity';

/** 계획틀에 없는 요일/추가 시간대에 입력하는 임의 슬롯 (자체 시작·종료 시간 보유) */
export interface GroupCustomSlot {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  program: string;
}

const genCustomSlotId = () => Math.random().toString(36).substring(2, 9);

interface ActivityPlanGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedGroupModal: { date: Date, group: string } | null;
  isGroupEditing: boolean;
  setIsGroupEditing: (editing: boolean) => void;
  groupFormData: Record<string, Record<string, string>>;
  setGroupFormData: React.Dispatch<React.SetStateAction<Record<string, Record<string, string>>>>;
  groupCustomSlots: Record<string, GroupCustomSlot[]>;
  setGroupCustomSlots: React.Dispatch<React.SetStateAction<Record<string, GroupCustomSlot[]>>>;
  classMatchings: ClassMatching[];
  beneficiaries: Beneficiary[];
  dailyPlanTemplatesData: DailyPlanTemplate[];
  handleGroupSubmit: (e: React.FormEvent) => Promise<void>;
  handleGroupClear: () => Promise<void>;
  programObjects: Program[];
  beneficiaryActivities: BeneficiaryMonthlyActivity[];
}

export default function ActivityPlanGroupModal({
  isOpen,
  onClose,
  selectedGroupModal,
  isGroupEditing,
  setIsGroupEditing,
  groupFormData,
  setGroupFormData,
  groupCustomSlots,
  setGroupCustomSlots,
  classMatchings,
  beneficiaries,
  dailyPlanTemplatesData,
  handleGroupSubmit,
  handleGroupClear,
  programObjects,
  beneficiaryActivities
}: ActivityPlanGroupModalProps) {
  if (!isOpen || !selectedGroupModal) return null;

  const addCustomSlot = (tmplId: string) =>
    setGroupCustomSlots(prev => ({
      ...prev,
      [tmplId]: [...(prev[tmplId] || []), { id: genCustomSlotId(), name: '', startTime: '', endTime: '', program: '' }],
    }));
  const updateCustomSlot = (tmplId: string, id: string, field: keyof GroupCustomSlot, value: string) =>
    setGroupCustomSlots(prev => ({
      ...prev,
      [tmplId]: (prev[tmplId] || []).map(s => (s.id === id ? { ...s, [field]: value } : s)),
    }));
  const removeCustomSlot = (tmplId: string, id: string) =>
    setGroupCustomSlots(prev => ({
      ...prev,
      [tmplId]: (prev[tmplId] || []).filter(s => s.id !== id),
    }));

  const grp = selectedGroupModal.group;
  const groupMembers = classMatchings.filter(m => m.group === grp);
  const usedTemplates = dailyPlanTemplatesData.filter(t =>
    groupMembers.some(m => beneficiaryActivities.find(a => a.beneficiaryId === m.beneficiaryId)?.dailyPlanTemplateId === t.id)
  );
  const hasTmpl = usedTemplates.length > 0;

  return (
    <div className="glass-card p-6 border-t-4 border-t-primary-500 animate-fade-in shadow-glass-lg">
      <div className="flex justify-between items-start mb-6">
        <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100 flex items-center gap-2">
          <Edit2 className="w-5 h-5 text-primary-500" />
          {format(selectedGroupModal.date, 'M월 d일 (E)', { locale: ko })} - {selectedGroupModal.group}반
        </h3>
        <button onClick={onClose} className="text-surface-400 hover:text-surface-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      
      {!isGroupEditing ? (
        /* ── 보기 모드 ── */
        <div className="space-y-4">
          {!hasTmpl ? (
            <div className="text-center py-6 text-surface-500">
              <p>이용자에게 계획틀이 지정되지 않았습니다.</p>
              <p className="text-sm mt-1">이용자 관리에서 계획틀을 지정해주세요.</p>
            </div>
          ) : (
            usedTemplates.map(tmpl => {
              const members = groupMembers
                .map(m => beneficiaries.find(b => b.id === m.beneficiaryId))
                .filter(b => beneficiaryActivities.find(a => a.beneficiaryId === b?.id)?.dailyPlanTemplateId === tmpl.id);
              return (
                <div key={tmpl.id} className="rounded-xl border border-surface-200 dark:border-surface-700 overflow-hidden">
                  <div className="px-3 py-2 bg-primary-50 dark:bg-primary-900/20 flex items-center gap-2">
                    <span className="text-xs font-bold text-primary-700 dark:text-primary-300">{tmpl.label}</span>
                    <span className="text-xs text-surface-400">({members.map(b => b?.name).join(', ')})</span>
                  </div>
                  <div className="divide-y divide-surface-100 dark:divide-surface-700">
                    {getSlotsForDate(tmpl, selectedGroupModal.date).map(slot => (
                      <div key={slot.id} className="flex items-center gap-3 px-3 py-2">
                        <div className="w-20 text-xs font-semibold text-surface-600 dark:text-surface-400 shrink-0">
                          <div>{slot.name}</div>
                          <div className="text-[10px] font-normal text-surface-400">{slot.startTime}~{slot.endTime}</div>
                        </div>
                        <div className="flex-1 text-sm font-semibold text-surface-900 dark:text-surface-100">
                          {groupFormData[tmpl.id]?.[slot.name] ? (() => {
                            const progName = groupFormData[tmpl.id][slot.name];
                            const progObj = programObjects.find(p => p.subCategory === progName);
                            return (
                              <div className="flex items-center">
                                {progObj && <span className="text-surface-400 font-normal mr-1.5 text-xs">[{progObj.mainCategory}]</span>}
                                <span>{progName}</span>
                              </div>
                            );
                          })() : <span className="text-surface-400 italic font-normal text-xs">미입력</span>}
                        </div>
                      </div>
                    ))}
                    {/* 계획틀에 없는 요일/추가 슬롯에 입력된 임의 일정 */}
                    {(groupCustomSlots[tmpl.id] || []).filter(cs => cs.name && cs.program).map(cs => (
                      <div key={cs.id} className="flex items-center gap-3 px-3 py-2 bg-amber-50/40 dark:bg-amber-900/10">
                        <div className="w-20 text-xs font-semibold text-surface-600 dark:text-surface-400 shrink-0">
                          <div>{cs.name}</div>
                          <div className="text-[10px] font-normal text-surface-400">{cs.startTime}~{cs.endTime}</div>
                        </div>
                        <div className="flex-1 text-sm font-semibold text-surface-900 dark:text-surface-100 flex items-center">
                          {(() => {
                            const progObj = programObjects.find(p => p.subCategory === cs.program);
                            return progObj
                              ? <><span className="text-surface-400 font-normal mr-1.5 text-xs">[{progObj.mainCategory}]</span><span>{cs.program}</span></>
                              : <span>{cs.program}</span>;
                          })()}
                        </div>
                      </div>
                    ))}
                    {getSlotsForDate(tmpl, selectedGroupModal.date).length === 0 && !(groupCustomSlots[tmpl.id] || []).some(cs => cs.name && cs.program) && (
                      <div className="px-3 py-3 text-center text-xs text-surface-400">
                        이 요일은 계획틀에 시간표가 없습니다. <span className="font-medium text-surface-500">수정</span>에서 일정을 추가하세요.
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div className="pt-4 border-t border-surface-200 dark:border-surface-700 flex justify-between items-center gap-3">
            <button type="button" onClick={handleGroupClear} className="btn btn-outline border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-900/20">일정 초기화</button>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="btn btn-outline">닫기</button>
              <button type="button" onClick={() => setIsGroupEditing(true)} className="btn btn-primary">수정</button>
            </div>
          </div>
        </div>
      ) : (
        /* ── 수정 모드 ── */
        <>
          <form id="group-plan-form" onSubmit={handleGroupSubmit} className="space-y-4">
            <datalist id="program-suggestions">
              {programObjects.map(p => (
                <option key={p.id} value={p.subCategory} />
              ))}
            </datalist>
            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 text-blue-800 dark:text-blue-300 text-sm rounded-lg flex gap-2">
              <span className="shrink-0 mt-0.5">💡</span>
              <span>계획틀별 슬롯에 프로그램을 입력하세요. 같은 계획틀 이용자들은 동일한 프로그램이 적용됩니다.</span>
            </div>
            {!hasTmpl ? (
              <div className="text-center py-6 text-surface-500">
                <p>이용자에게 계획틀이 지정되지 않았습니다.</p>
              </div>
            ) : (
              usedTemplates.map(tmpl => {
                const members = groupMembers
                  .map(m => beneficiaries.find(b => b.id === m.beneficiaryId))
                  .filter(b => beneficiaryActivities.find(a => a.beneficiaryId === b?.id)?.dailyPlanTemplateId === tmpl.id);
                return (
                  <div key={tmpl.id} className="rounded-xl border border-surface-200 dark:border-surface-700 overflow-hidden">
                    <div className="px-3 py-2 bg-primary-50 dark:bg-primary-900/20 flex items-center gap-2">
                      <span className="text-xs font-bold text-primary-700 dark:text-primary-300">{tmpl.label}</span>
                      <span className="text-xs text-surface-400">({members.map(b => b?.name).join(', ')})</span>
                    </div>
                    <div className="divide-y divide-surface-100 dark:divide-surface-700">
                      {getSlotsForDate(tmpl, selectedGroupModal.date).map(slot => (
                        <div key={slot.id} className="flex items-center gap-2 px-3 py-2">
                          <div className="w-20 text-xs font-semibold text-surface-600 dark:text-surface-400 shrink-0">
                            <div>{slot.name}</div>
                            <div className="text-[10px] font-normal text-surface-400">{slot.startTime}~{slot.endTime}</div>
                          </div>
                          <div className="flex-1 flex items-center gap-2">
                            {(() => {
                              const progName = groupFormData[tmpl.id]?.[slot.name];
                              const progObj = progName ? programObjects.find(p => p.subCategory === progName) : null;
                              return (
                                <span className="text-surface-400 font-normal text-xs shrink-0 w-12 text-center">
                                  {progObj ? `[${progObj.mainCategory}]` : ''}
                                </span>
                              );
                            })()}
                            <div className="relative flex-1 flex items-center">
                              <input
                                type="text"
                                placeholder="프로그램명"
                                className="input w-full py-1.5 text-sm pr-8"
                                value={groupFormData[tmpl.id]?.[slot.name] || ''}
                                onChange={e => setGroupFormData(prev => ({
                                  ...prev,
                                  [tmpl.id]: { ...(prev[tmpl.id] || {}), [slot.name]: e.target.value }
                                }))}
                                list="program-suggestions"
                              />
                              <select
                                className="absolute right-0 top-0 bottom-0 w-8 opacity-0 cursor-pointer"
                                onChange={e => {
                                  if (e.target.value) {
                                    setGroupFormData(prev => ({
                                      ...prev,
                                      [tmpl.id]: { ...(prev[tmpl.id] || {}), [slot.name]: e.target.value }
                                    }));
                                    e.target.value = '';
                                  }
                                }}
                                value=""
                              >
                                <option value="" disabled></option>
                                {programObjects.map(p => (
                                  <option key={p.id} value={p.subCategory}>{p.subCategory}</option>
                                ))}
                              </select>
                              <div className="absolute right-2 pointer-events-none text-surface-400">
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                                </svg>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                      {/* 이 날 추가 일정 — 계획틀에 없는 요일/추가 시간대 직접 입력 */}
                      <div className="px-3 py-2.5 bg-surface-50 dark:bg-surface-800/40 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-surface-500 dark:text-surface-400">
                            {getSlotsForDate(tmpl, selectedGroupModal.date).length === 0 ? '이 요일 일정 (계획틀 미설정)' : '이 날 추가 시간대'}
                          </span>
                          <button
                            type="button"
                            onClick={() => addCustomSlot(tmpl.id)}
                            className="text-[11px] flex items-center gap-1 px-2 py-1 rounded-md text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-colors"
                          >
                            <Plus className="w-3 h-3" /> 시간대 추가
                          </button>
                        </div>
                        {(groupCustomSlots[tmpl.id] || []).map(cs => (
                          <div
                            key={cs.id}
                            className="rounded-lg border border-surface-200 dark:border-surface-700 bg-white dark:bg-surface-800 p-2 space-y-1.5"
                          >
                            {/* 1행: 시간대명 + 삭제 */}
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                placeholder="시간대명 (예: 등원)"
                                aria-label="시간대 이름"
                                className="input py-1 text-xs flex-1 min-w-0"
                                value={cs.name}
                                onChange={e => updateCustomSlot(tmpl.id, cs.id, 'name', e.target.value)}
                              />
                              <button
                                type="button"
                                onClick={() => removeCustomSlot(tmpl.id, cs.id)}
                                aria-label="시간대 삭제"
                                className="p-1 text-surface-400 hover:text-red-500 shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {/* 2행: 시작 ~ 종료 */}
                            <div className="flex items-center gap-1.5">
                              <input
                                type="time"
                                aria-label="시작 시간"
                                className="input py-1 text-xs flex-1 min-w-0"
                                value={cs.startTime}
                                onChange={e => updateCustomSlot(tmpl.id, cs.id, 'startTime', e.target.value)}
                              />
                              <span className="text-surface-400 text-xs shrink-0">~</span>
                              <input
                                type="time"
                                aria-label="종료 시간"
                                className="input py-1 text-xs flex-1 min-w-0"
                                value={cs.endTime}
                                onChange={e => updateCustomSlot(tmpl.id, cs.id, 'endTime', e.target.value)}
                              />
                            </div>
                            {/* 3행: 프로그램명 */}
                            <input
                              type="text"
                              placeholder="프로그램명"
                              aria-label="프로그램명"
                              className="input py-1 text-xs w-full"
                              value={cs.program}
                              list="program-suggestions"
                              onChange={e => updateCustomSlot(tmpl.id, cs.id, 'program', e.target.value)}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </form>
          <div className="pt-4 border-t border-surface-200 dark:border-surface-700 flex justify-between items-center gap-3">
            <button type="button" onClick={handleGroupClear} className="btn btn-outline border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-900/20">일정 초기화</button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setIsGroupEditing(false)} className="btn btn-outline">취소</button>
              <button type="submit" form="group-plan-form" className="btn btn-primary">전체 저장</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
