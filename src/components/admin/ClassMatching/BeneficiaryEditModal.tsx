import React, { useState, useEffect, useId } from 'react';
import { CalendarDays, X, Loader2, AlertCircle, Edit2 } from 'lucide-react';
import toast from '../../../lib/toast';
import {
  getBeneficiaryMonthlyActivity,
  upsertBeneficiaryMonthlyActivity,
} from '../../../lib/firestore/beneficiaryMonthlyActivities';
import { getCityHoursSettings } from '../../../lib/firestore/cityHoursSettings';
import { updateBeneficiary } from '../../../lib/firestore/beneficiaries';
import { getBeneficiaryEmoji } from '../../../lib/emojiUtils';
import type { Beneficiary } from '../../../types/beneficiary';
import type { BeneficiaryHistory } from '../../../schemas/beneficiary';
import type { DailyPlanTemplate } from '../../../types/dailyPlanTemplate';
import type { BeneficiaryMonthlyActivityFormData } from '../../../types/beneficiaryMonthlyActivity';
import { logger } from '../../../lib/logger';

/** 해당 yearMonth 기준으로 적용 중인 시비 시간 계산 */
function getCityHoursForMonth(
  settings: { effectiveFrom: string; cityHours: number }[],
  yearMonth: string
): number | null {
  const applicable = settings
    .filter(s => s.effectiveFrom <= yearMonth)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return applicable[0]?.cityHours ?? null;
}

export default function BeneficiaryEditModal({
  beneficiary,
  templates,
  yearMonth,
  orgId,
  onClose,
  onBeneficiaryUpdated,
  onMonthlyActivitySaved,
}: {
  beneficiary: Beneficiary;
  templates: DailyPlanTemplate[];
  yearMonth: string;
  orgId: string;
  onClose: () => void;
  onBeneficiaryUpdated?: (updated: Beneficiary) => void;
  /**
   * 월별 활동정보(계획틀 지정 등)를 저장한 뒤 호출된다.
   * 부모가 들고 있는 monthlyActivities 는 화면 진입 시 1회만 읽으므로, 이걸로
   * 다시 읽지 않으면 반별 일정 패널이 방금 지정한 계획틀을 계속 '미지정'으로 본다.
   */
  onMonthlyActivitySaved?: () => void;
}) {
  const fieldId = useId();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  /** 해당 월의 기관 기본 시비 시간 (null = 설정 없음) */
  const [cityHoursForMonth, setCityHoursForMonth] = useState<number | null>(null);
  /** 당사자 개인 시비 시간 입력값 */
  const [cityHoursInput, setCityHoursInput] = useState<number | null>(beneficiary.cityHours ?? null);

  const [formData, setFormData] = useState<BeneficiaryMonthlyActivityFormData>({
    dailyPlanTemplateId: '',
    note: '',
    reducedHoursReason: '',
    cityHoursEnabled: false,
  });
  const [originalData, setOriginalData] = useState<BeneficiaryMonthlyActivityFormData>({
    dailyPlanTemplateId: '',
    note: '',
    reducedHoursReason: '',
    cityHoursEnabled: false,
  });

  // beneficiary prop 변경 시 cityHoursInput 동기화 (저장 후 parent가 prop을 업데이트할 때)
  useEffect(() => {
    setCityHoursInput(beneficiary.cityHours ?? null);
  }, [beneficiary.cityHours]);

  // 해당 월의 시비 시간 설정 로드
  useEffect(() => {
    getCityHoursSettings(orgId)
      .then(settings => setCityHoursForMonth(getCityHoursForMonth(settings, yearMonth)))
      .catch(err => logger.error('[BeneficiaryEditModal] 시비 설정 로드 실패', err));
  }, [orgId, yearMonth]);

  // 해당 월 기존 데이터 로드
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getBeneficiaryMonthlyActivity(orgId, beneficiary.id, yearMonth)
      .then((existing) => {
        if (cancelled) return;
        let newData: BeneficiaryMonthlyActivityFormData;
        if (existing) {
          newData = {
            dailyPlanTemplateId: existing.dailyPlanTemplateId ?? '',
            note: existing.note ?? '',
            reducedHoursReason: existing.reducedHoursReason ?? '',
            cityHoursEnabled: existing.cityHoursEnabled ?? false,
          };
        } else {
          newData = {
            dailyPlanTemplateId: '',
            note: beneficiary.note ?? '',
            reducedHoursReason: '',
            cityHoursEnabled: false,
          };
        }
        setFormData(newData);
        setOriginalData(newData);
      })
      .catch((err) => {
        logger.error(err);
        toast.error('기존 데이터를 불러오는데 실패했습니다.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [beneficiary.id, beneficiary.note, yearMonth, orgId]);

  /** 시비 체크박스 토글: 활성화 시 개인 시비시간이 미설정이면 기관 기본값으로 자동 채움 */
  const handleCityHoursEnabledChange = (checked: boolean) => {
    if (checked && cityHoursInput === null && cityHoursForMonth !== null) {
      setCityHoursInput(cityHoursForMonth);
    }
    setFormData(prev => ({ ...prev, cityHoursEnabled: checked }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      // 1. 월별 활동 정보 저장
      await upsertBeneficiaryMonthlyActivity(orgId, beneficiary.id, yearMonth, formData);

      // 2. 시비 적용 시 당사자 개인 시비시간 업데이트 + 타임라인 추가
      if (formData.cityHoursEnabled && cityHoursInput !== null) {
        const originalCityHours = beneficiary.cityHours ?? null;
        if (cityHoursInput !== originalCityHours) {
          const newHistoryEntry: BeneficiaryHistory = {
            appliedYearMonth: yearMonth,
            allottedHours: beneficiary.allottedHours,
            cityHours: cityHoursInput,
            isActive: beneficiary.isActive,
            updatedAt: new Date().toISOString(),
            reason: `${yearMonth} 시비 적용 (반별 매칭에서 설정)`,
          };
          const existingHistory = beneficiary.history ?? [];
          const newHistory = [
            ...existingHistory.filter(h => h.appliedYearMonth !== yearMonth),
            newHistoryEntry,
          ];
          await updateBeneficiary(beneficiary.id, {
            cityHours: cityHoursInput,
            history: newHistory,
          });
          onBeneficiaryUpdated?.({ ...beneficiary, cityHours: cityHoursInput, history: newHistory });
        }
      }

      toast.success(`${beneficiary.name}의 ${yearMonth} 활동 정보가 저장되었습니다.`);
      setOriginalData(formData);
      setIsEditing(false);
      onMonthlyActivitySaved?.();
    } catch (err) {
      logger.error(err);
      toast.error('저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setFormData(originalData);
    setCityHoursInput(beneficiary.cityHours ?? null);
    setIsEditing(false);
  };

  const [year, month] = yearMonth.split('-');

  /** 표시용 시비 시간: 개인 값 우선, 없으면 기관 기본값 */
  const displayCityHours = beneficiary.cityHours ?? cityHoursForMonth;

  return (
    <div className="card overflow-hidden flex flex-col lg:sticky lg:top-4 max-h-[calc(100vh-2rem)] animate-fade-in shadow-glass-lg border-t-4 border-t-primary-500">
      {/* 헤더 */}
      <div className="p-5 border-b border-surface-100 dark:border-surface-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center text-2xl">
            {getBeneficiaryEmoji(beneficiary.id, beneficiary.gender)}
          </div>
          <div>
            <h2 className="text-lg font-bold text-surface-900 dark:text-surface-50">당사자 활동 정보</h2>
            <p className="text-xs text-surface-400 mt-0.5 flex items-center gap-1">
              <CalendarDays className="w-3 h-3" />
              {beneficiary.name} · {year}년 {month}월
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isEditing && (
            <button
              onClick={() => setIsEditing(true)}
              className="text-surface-400 hover:text-primary-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg transition-colors"
              title="정보 수정"
            >
              <Edit2 className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onClose}
            className="text-surface-400 hover:text-surface-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg transition-colors"
            title="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 안내 배너 */}
      <div className="mx-5 mt-4 flex items-start gap-2 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 rounded-lg px-3 py-2 text-xs">
        <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>이 정보는 <strong>{year}년 {month}월</strong> 한 달에만 적용됩니다.</span>
      </div>

      {/* 컨텐츠 영역 */}
      <div className="overflow-y-auto flex-1">
        <div className="p-5">
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
            </div>
          ) : isEditing ? (
            /* 폼 */
            <form id="beneficiary-activity-form" onSubmit={handleSave} className="space-y-4 bg-surface-50 dark:bg-surface-800/50 p-4 rounded-xl border border-surface-200 dark:border-surface-700">
              {/* 하루 계획틀 */}
              <div className="space-y-1">
                <label htmlFor={`${fieldId}-template`} className="text-xs font-medium text-surface-700 dark:text-surface-300">
                  하루 계획틀
                </label>
                <select
                  id={`${fieldId}-template`}
                  className="input w-full py-1.5 text-sm"
                  value={formData.dailyPlanTemplateId ?? ''}
                  onChange={e =>
                    setFormData({ ...formData, dailyPlanTemplateId: e.target.value || undefined })
                  }
                >
                  <option value="">— 미지정 —</option>
                  {templates.map(t => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </div>

              {/* 특이사항 */}
              <div className="space-y-1">
                <label htmlFor={`${fieldId}-note`} className="text-xs font-medium text-surface-700 dark:text-surface-300">
                  특이사항 <span className="text-surface-400 font-normal">(선택)</span>
                </label>
                <textarea
                  id={`${fieldId}-note`}
                  className="input w-full min-h-[80px] resize-none py-1.5 text-sm"
                  value={formData.note ?? ''}
                  onChange={e => setFormData({ ...formData, note: e.target.value })}
                  placeholder="복용 약물, 주의사항 등"
                />
              </div>

              {/* 시비 적용 — 해당 월 시비 시간 설정이 있을 때만 표시 */}
              {cityHoursForMonth !== null && (
                <div className="space-y-2" role="group" aria-labelledby={`${fieldId}-city-hours`}>
                  <span id={`${fieldId}-city-hours`} className="text-xs font-medium text-surface-700 dark:text-surface-300">
                    시비(시 추가급여) 적용
                  </span>
                  <label className="flex items-center gap-3 p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors">
                    <input
                      type="checkbox"
                      checked={formData.cityHoursEnabled ?? false}
                      onChange={e => handleCityHoursEnabledChange(e.target.checked)}
                      className="w-4 h-4 rounded border-surface-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-blue-700 dark:text-blue-300 font-medium flex-1">
                      이번 달 시비 적용
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 shrink-0">
                      기관 기본 {cityHoursForMonth}시간
                    </span>
                  </label>

                  {/* 당사자 개인 시비시간 입력 — 체크 시 표시 */}
                  {formData.cityHoursEnabled && (
                    <div className="flex items-center gap-2 px-3 py-2.5 bg-blue-50/60 dark:bg-blue-900/10 rounded-lg border border-blue-100 dark:border-blue-800/50">
                      <span className="text-xs text-surface-600 dark:text-surface-400 flex-1">
                        당사자 시비 시간 <span className="text-surface-400">(개인)</span>
                      </span>
                      <input
                        type="number"
                        min="0"
                        max="999"
                        value={cityHoursInput ?? ''}
                        onChange={e => {
                          const v = e.target.value;
                          setCityHoursInput(v === '' ? null : Math.max(0, parseInt(v) || 0));
                        }}
                        className="input w-20 py-1 text-sm text-center"
                        placeholder={String(cityHoursForMonth)}
                      />
                      <span className="text-xs text-surface-500 shrink-0">시간 / 월</span>
                    </div>
                  )}
                </div>
              )}

              {/* 계획시간 축소 사유 */}
              <div className="space-y-1">
                <label htmlFor={`${fieldId}-reduced-reason`} className="text-xs font-medium text-surface-700 dark:text-surface-300">
                  계획시간 축소 사유 <span className="text-surface-400 font-normal">(선택)</span>
                </label>
                <textarea
                  id={`${fieldId}-reduced-reason`}
                  className="input w-full min-h-[80px] resize-none py-1.5 text-sm"
                  value={formData.reducedHoursReason ?? ''}
                  onChange={e => setFormData({ ...formData, reducedHoursReason: e.target.value })}
                  placeholder="배정 시간보다 계획 시간이 적은 경우 사유를 입력하세요"
                />
              </div>
            </form>
          ) : (
            /* 읽기 전용 뷰 */
            <div className="space-y-4 border-t border-surface-200 dark:border-surface-700 pt-4 text-sm mt-2">
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <p className="font-semibold text-surface-500 dark:text-surface-400 mb-1">하루 계획틀</p>
                  <p className="text-surface-900 dark:text-surface-100 font-medium">
                    {formData.dailyPlanTemplateId
                      ? (templates.find(t => t.id === formData.dailyPlanTemplateId)?.label ?? '알 수 없음')
                      : <span className="text-surface-400">미지정</span>}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-surface-500 dark:text-surface-400 mb-1">특이사항</p>
                  {formData.note ? (
                    <p className="text-surface-900 dark:text-surface-100 font-medium bg-surface-50 dark:bg-surface-800/50 p-3 rounded-lg whitespace-pre-wrap">
                      {formData.note}
                    </p>
                  ) : (
                    <p className="text-surface-400">없음</p>
                  )}
                </div>

                {/* 시비 적용 */}
                {cityHoursForMonth !== null && (
                  <div>
                    <p className="font-semibold text-surface-500 dark:text-surface-400 mb-1">시비 적용</p>
                    {formData.cityHoursEnabled ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300">
                          <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                          시비 적용 중
                          {displayCityHours !== null && (
                            <span className="ml-1 font-semibold">· {displayCityHours}시간/월</span>
                          )}
                        </span>
                        {beneficiary.cityHours === null && (
                          <span className="text-xs text-surface-400">(개인 시비시간 미설정)</span>
                        )}
                      </div>
                    ) : (
                      <p className="text-surface-400">미적용</p>
                    )}
                  </div>
                )}

                {/* 당사자 추가 정보 - 시비 시간 */}
                {cityHoursForMonth !== null && (
                  <div>
                    <p className="font-semibold text-surface-500 dark:text-surface-400 mb-1">
                      당사자 시비 시간 <span className="font-normal text-surface-400">(개인)</span>
                    </p>
                    {beneficiary.cityHours != null ? (
                      <p className="text-surface-900 dark:text-surface-100 font-medium">
                        {beneficiary.cityHours}시간 / 월
                      </p>
                    ) : (
                      <p className="text-surface-400">미신청</p>
                    )}
                  </div>
                )}

                <div>
                  <p className="font-semibold text-surface-500 dark:text-surface-400 mb-1">계획시간 축소 사유</p>
                  {formData.reducedHoursReason ? (
                    <p className="text-surface-900 dark:text-surface-100 font-medium bg-surface-50 dark:bg-surface-800/50 p-3 rounded-lg whitespace-pre-wrap">
                      {formData.reducedHoursReason}
                    </p>
                  ) : (
                    <p className="text-surface-400">없음</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 푸터 (수정 모드일 때만 표시) */}
      {isEditing && (
        <div className="p-5 border-t border-surface-100 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30 flex gap-3">
          <button
            type="button"
            onClick={handleCancel}
            className="btn btn-outline flex-1"
            disabled={saving || loading}
          >
            취소
          </button>
          <button
            type="submit"
            form="beneficiary-activity-form"
            className="btn btn-primary flex-1"
            disabled={saving || loading}
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            저장
          </button>
        </div>
      )}
    </div>
  );
}
