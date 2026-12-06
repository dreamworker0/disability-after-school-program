import React from 'react';
import { Edit2 } from 'lucide-react';
import type { Beneficiary, BeneficiaryAdditionalFormData } from '../../../../types/beneficiary';

interface Props {
  selectedB: Beneficiary;
  editingAdditionalId: string | null;
  additionalFormData: BeneficiaryAdditionalFormData;
  setAdditionalFormData: React.Dispatch<React.SetStateAction<BeneficiaryAdditionalFormData>>;
  handleEditAdditional: (b: Beneficiary) => void;
  handleCancelAdditional: () => void;
  handleSaveAdditional: (e: React.FormEvent) => void;
  /** 기관 설정의 월 배정시간 기본값 (안내 문구용) */
  defaultAllottedHours: number;
}

function BeneficiaryAdditionalInfo({
  selectedB,
  editingAdditionalId,
  additionalFormData,
  setAdditionalFormData,
  handleEditAdditional,
  handleCancelAdditional,
  handleSaveAdditional,
  defaultAllottedHours,
}: Props) {
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <h5 className="font-bold text-xs text-primary-600 dark:text-primary-400 uppercase tracking-wider">현재 당사자 추가 정보</h5>
        {editingAdditionalId !== selectedB.id && (
          <button
            onClick={() => handleEditAdditional(selectedB)}
            className="text-xs font-semibold text-primary-500 hover:text-primary-600 flex items-center gap-1 bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/20 dark:hover:bg-primary-900/30 px-2.5 py-1 rounded-lg transition-colors border border-primary-200/50 dark:border-primary-800/30"
          >
            <Edit2 className="w-3 h-3" /> 추가정보 수정
          </button>
        )}
      </div>

      {editingAdditionalId === selectedB.id ? (
        <form onSubmit={handleSaveAdditional} className="space-y-4 bg-surface-50 dark:bg-surface-800/50 p-4 rounded-xl border border-surface-200 dark:border-surface-700 animate-fade-in text-left">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="additional-hours" className="text-xs font-medium text-surface-700 dark:text-surface-300">월 배정시간 *</label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="additional-hours"
                    required
                    type="number"
                    min={1}
                    max={999}
                    step={1}
                    className="input w-full py-1.5 text-sm bg-white dark:bg-surface-900"
                    value={additionalFormData.allottedHours}
                    onChange={e => setAdditionalFormData({ ...additionalFormData, allottedHours: Number(e.target.value) })}
                  />
                  <span className="text-[11px] text-surface-500 dark:text-surface-400 whitespace-nowrap">시간/월</span>
                </div>
                <p className="text-[10px] text-surface-400">기관 기본값 {defaultAllottedHours}시간</p>
              </div>
              <div className="space-y-1">
                <label htmlFor="additional-regdate" className="text-xs font-medium text-surface-700 dark:text-surface-300">등록일자 *</label>
                <input id="additional-regdate" required type="date" className="input w-full py-1.5 text-sm bg-white dark:bg-surface-900" value={additionalFormData.registrationDate} onChange={e => setAdditionalFormData({...additionalFormData, registrationDate: e.target.value})} max={new Date().toISOString().split('T')[0]} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="additional-enddate" className="text-xs font-medium text-surface-700 dark:text-surface-300">종결일자 (선택)</label>
                <input
                  id="additional-enddate"
                  type="date"
                  className="input w-full py-1.5 text-sm bg-white dark:bg-surface-900"
                  value={additionalFormData.terminationDate || ''}
                  onChange={e => setAdditionalFormData({ ...additionalFormData, terminationDate: e.target.value })}
                  min={additionalFormData.registrationDate || undefined}
                />
                <p className="text-[10px] text-surface-400">서비스 종결 시에만 입력하세요</p>
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={additionalFormData.isActive} onChange={e => setAdditionalFormData({...additionalFormData, isActive: e.target.checked})} className="w-4 h-4 text-primary-600 rounded border-surface-300" />
              <span className="text-sm font-semibold text-surface-700 dark:text-surface-300">활성 상태</span>
            </label>

            <div className="p-3.5 bg-primary-50/40 dark:bg-primary-900/10 rounded-xl border border-primary-100 dark:border-primary-900/20 space-y-3 mt-2">
              <span className="text-xs font-bold text-primary-600 dark:text-primary-400">변경 사항 이력 기록</span>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="additional-ym" className="text-xs font-medium text-surface-700 dark:text-surface-300">적용 시작 월 *</label>
                  <input id="additional-ym" required type="month" className="input w-full py-1 text-xs bg-white dark:bg-surface-900" value={additionalFormData.appliedYearMonth} onChange={e => setAdditionalFormData({ ...additionalFormData, appliedYearMonth: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <label htmlFor="additional-reason" className="text-xs font-medium text-surface-700 dark:text-surface-300">변경 사유 *</label>
                  <input id="additional-reason" required placeholder="예: 등급 조정" type="text" className="input w-full py-1 text-xs bg-white dark:bg-surface-900" value={additionalFormData.changeReason} onChange={e => setAdditionalFormData({ ...additionalFormData, changeReason: e.target.value })} />
                </div>
              </div>
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button type="button" onClick={handleCancelAdditional} className="btn btn-outline flex-1 py-1.5 text-xs">취소</button>
            <button type="submit" className="btn btn-primary flex-1 py-1.5 text-xs">추가 정보 저장</button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-2 gap-4 bg-surface-50/50 dark:bg-surface-900/30 p-3.5 rounded-xl border border-surface-200/60 dark:border-surface-800/50">
          <div>
            <p className="font-semibold text-surface-400 text-xs mb-0.5">월 배정시간</p>
            <p className="text-surface-800 dark:text-surface-100 font-medium">{selectedB.allottedHours}시간</p>
          </div>
          <div>
            <p className="font-semibold text-surface-400 text-xs mb-0.5">상태</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className={`w-2 h-2 rounded-full ${selectedB.isActive ? 'bg-green-500' : 'bg-surface-400'}`}></span>
              <p className="text-surface-800 dark:text-surface-100 font-medium">
                {selectedB.isActive ? '활성' : '비활성'}
              </p>
            </div>
          </div>
          <div>
            <p className="font-semibold text-surface-400 text-xs mb-0.5">등록일자</p>
            <p className="text-surface-800 dark:text-surface-100 font-medium">{selectedB.registrationDate || <span className="text-orange-500">미설정</span>}</p>
          </div>
          <div>
            <p className="font-semibold text-surface-400 text-xs mb-0.5">종결일자</p>
            <p className="text-surface-800 dark:text-surface-100 font-medium">{selectedB.terminationDate || <span className="text-surface-400">미종결</span>}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(BeneficiaryAdditionalInfo);
