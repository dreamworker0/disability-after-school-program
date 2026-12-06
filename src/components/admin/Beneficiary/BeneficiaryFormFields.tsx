import type { Dispatch, SetStateAction } from 'react';
import type { BeneficiaryFormState } from '../../../hooks/useBeneficiaryManager';

interface Props {
  formData: BeneficiaryFormState;
  setFormData: Dispatch<SetStateAction<BeneficiaryFormState>>;
  /** 편집 중인 당사자 id (있으면 이력 변경 설정 표시) */
  editingId: string | null;
  /** 다른 당사자가 사용 중인 이모지를 제외한 선택 가능 목록 */
  emojiPool: string[];
  /** 기관 설정의 월 배정시간 기본값 (안내 문구용) */
  defaultAllottedHours: number;
  onCancel: () => void;
}

/** 신규 당사자 등록 폼의 입력 필드 묶음 (기존 BeneficiaryManager.renderFormFields 추출) */
export default function BeneficiaryFormFields({
  formData,
  setFormData,
  editingId,
  emojiPool,
  defaultAllottedHours,
  onCancel,
}: Props) {
  return (
    <div className="space-y-4">
      {/* 이모티콘 선택 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span id="emoji-group-label" className="text-xs font-medium text-surface-700 dark:text-surface-300">이모티콘</span>
          {formData.emoji && (
            <button
              type="button"
              onClick={() => setFormData({ ...formData, emoji: undefined })}
              className="text-xs text-surface-400 hover:text-primary-500 transition-colors"
            >
              자동 배정으로 초기화
            </button>
          )}
        </div>
        <div
          role="group"
          aria-labelledby="emoji-group-label"
          className="grid grid-cols-8 gap-1 p-2 bg-surface-50 dark:bg-surface-800/50 rounded-xl border border-surface-200 dark:border-surface-700 max-h-36 overflow-y-auto"
        >
          {emojiPool.map((em) => (
            <button
              key={em}
              type="button"
              aria-pressed={formData.emoji === em}
              onClick={() => setFormData({ ...formData, emoji: em })}
              className={`text-xl p-1 rounded-lg transition-all hover:bg-primary-100 dark:hover:bg-primary-900/30 ${
                formData.emoji === em
                  ? 'bg-primary-100 dark:bg-primary-900/40 ring-2 ring-primary-500 scale-110'
                  : ''
              }`}
              title={em}
            >
              {em}
            </button>
          ))}
        </div>
        <p className="text-xs text-surface-400">
          현재: {formData.emoji ?? '자동 배정 (ID 기반)'}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <label htmlFor="beneficiary-name" className="text-xs font-medium text-surface-700 dark:text-surface-300">이름 *</label>
          <input id="beneficiary-name" required type="text" className="input w-full py-1.5 text-sm" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
        </div>
        <div className="space-y-1">
          <label htmlFor="beneficiary-birthdate" className="text-xs font-medium text-surface-700 dark:text-surface-300">생년월일 *</label>
          <input id="beneficiary-birthdate" required type="date" className="input w-full py-1.5 text-sm" value={formData.birthDate} onChange={e => {
            let val = e.target.value;
            if (val) {
              const parts = val.split('-');
              if (parts[0].length > 4) {
                parts[0] = parts[0].slice(0, 4);
                val = parts.join('-');
              }
            }
            setFormData({...formData, birthDate: val});
          }} min="1900-01-01" max={new Date().toISOString().split('T')[0]} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <label htmlFor="beneficiary-gender" className="text-xs font-medium text-surface-700 dark:text-surface-300">성별 *</label>
          <select id="beneficiary-gender" className="input w-full py-1.5 text-sm" value={formData.gender} onChange={e => setFormData({...formData, gender: e.target.value as '남'|'여'})}>
            <option value="남">남성</option>
            <option value="여">여성</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="beneficiary-disability-type" className="text-xs font-medium text-surface-700 dark:text-surface-300">장애유형 *</label>
          <select id="beneficiary-disability-type" className="input w-full py-1.5 text-sm" value={formData.disabilityType} onChange={e => setFormData({...formData, disabilityType: e.target.value})}>
            <option value="지적">지적장애</option>
            <option value="자폐성">자폐성장애</option>
            <option value="지체">지체장애</option>
            <option value="뇌병변">뇌병변장애</option>
            <option value="기타">기타</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <label htmlFor="beneficiary-allotted-hours" className="text-xs font-medium text-surface-700 dark:text-surface-300">월 배정시간 *</label>
          <div className="flex items-center gap-2">
            <input
              id="beneficiary-allotted-hours"
              required
              type="number"
              min={1}
              max={999}
              step={1}
              className="input w-full py-1.5 text-sm"
              value={formData.allottedHours}
              onChange={e => setFormData({ ...formData, allottedHours: Number(e.target.value) })}
            />
            <span className="text-xs text-surface-500 dark:text-surface-400 whitespace-nowrap">시간 / 월</span>
          </div>
          <p className="text-xs text-surface-400">기관 기본값 {defaultAllottedHours}시간</p>
        </div>
        <div className="space-y-1">
          <label htmlFor="beneficiary-registration-date" className="text-xs font-medium text-surface-700 dark:text-surface-300">등록일자 *</label>
          <input
            id="beneficiary-registration-date"
            required
            type="date"
            className="input w-full py-1.5 text-sm"
            value={formData.registrationDate || ''}
            onChange={e => setFormData({...formData, registrationDate: e.target.value})}
            max={new Date().toISOString().split('T')[0]}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <label htmlFor="beneficiary-termination-date" className="text-xs font-medium text-surface-700 dark:text-surface-300">종결일자 (선택)</label>
          <input
            id="beneficiary-termination-date"
            type="date"
            className="input w-full py-1.5 text-sm"
            value={formData.terminationDate || ''}
            onChange={e => setFormData({ ...formData, terminationDate: e.target.value })}
            min={formData.registrationDate || undefined}
          />
          <p className="text-xs text-surface-400">서비스 종결 시에만 입력하세요</p>
        </div>
      </div>

      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={formData.isActive} onChange={e => setFormData({...formData, isActive: e.target.checked})} className="w-4 h-4 text-primary-600 rounded border-surface-300" />
        <span className="text-sm font-medium text-surface-700 dark:text-surface-300">활성 상태</span>
      </label>

      <div className="space-y-1">
        <label htmlFor="beneficiary-note" className="text-xs font-medium text-surface-700 dark:text-surface-300">특이사항 (선택)</label>
        <textarea id="beneficiary-note" className="input w-full min-h-[60px] resize-none py-1.5 text-sm" value={formData.note} onChange={e => setFormData({...formData, note: e.target.value})} placeholder="복용 약물, 주의사항 등" />
      </div>

      {editingId && (
        <div className="p-4 bg-primary-50/50 dark:bg-primary-900/10 rounded-xl border border-primary-100 dark:border-primary-900/30 space-y-3 mt-2">
          <span className="text-xs font-semibold text-primary-700 dark:text-primary-300">이력 변경 설정</span>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="applied-ym" className="text-xs font-medium text-surface-700 dark:text-surface-300">적용 시작 월 *</label>
              <input
                id="applied-ym"
                required
                type="month"
                className="input w-full py-1.5 text-sm"
                value={formData.appliedYearMonth}
                onChange={e => setFormData({ ...formData, appliedYearMonth: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="change-reason" className="text-xs font-medium text-surface-700 dark:text-surface-300">변경 사유 *</label>
              <input
                id="change-reason"
                required
                placeholder="예: 등급 조정"
                type="text"
                className="input w-full py-1.5 text-sm"
                value={formData.changeReason}
                onChange={e => setFormData({ ...formData, changeReason: e.target.value })}
              />
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-2 pt-2">
        <button type="button" onClick={onCancel} className="btn-secondary flex-1 py-1.5 text-sm">취소</button>
        <button type="submit" className="btn-primary flex-1 py-1.5 text-sm">저장</button>
      </div>
    </div>
  );
}
