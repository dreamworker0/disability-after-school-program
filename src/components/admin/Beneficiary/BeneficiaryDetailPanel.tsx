import { useMemo } from 'react';
import type { Dispatch, SetStateAction, FormEvent } from 'react';
import type { Beneficiary, BeneficiaryBasicFormData, BeneficiaryAdditionalFormData } from '../../../types/beneficiary';

import BeneficiaryHeader from './DetailPanel/BeneficiaryHeader';
import BeneficiaryBasicInfo from './DetailPanel/BeneficiaryBasicInfo';
import BeneficiaryAdditionalInfo from './DetailPanel/BeneficiaryAdditionalInfo';
import BeneficiaryTimeline from './DetailPanel/BeneficiaryTimeline';

interface Props {
  selectedBeneficiaryId: string;
  beneficiaries: Beneficiary[];
  setSelectedBeneficiaryId: (id: string | null) => void;
  editingBasicId: string | null;
  editingAdditionalId: string | null;
  basicFormData: BeneficiaryBasicFormData;
  setBasicFormData: Dispatch<SetStateAction<BeneficiaryBasicFormData>>;
  additionalFormData: BeneficiaryAdditionalFormData;
  setAdditionalFormData: Dispatch<SetStateAction<BeneficiaryAdditionalFormData>>;
  handleEditBasic: (b: Beneficiary) => void;
  handleCancelBasic: () => void;
  handleSaveBasic: (e: FormEvent) => void;
  handleEditAdditional: (b: Beneficiary) => void;
  handleCancelAdditional: () => void;
  handleSaveAdditional: (e: FormEvent) => void;
  /** 기관 설정의 월 배정시간 기본값 (안내 문구용) */
  defaultAllottedHours: number;
}

export default function BeneficiaryDetailPanel({
  selectedBeneficiaryId,
  beneficiaries,
  setSelectedBeneficiaryId,
  editingBasicId,
  editingAdditionalId,
  basicFormData,
  setBasicFormData,
  additionalFormData,
  setAdditionalFormData,
  handleEditBasic,
  handleCancelBasic,
  handleSaveBasic,
  handleEditAdditional,
  handleCancelAdditional,
  handleSaveAdditional,
  defaultAllottedHours,
}: Props) {
  const selectedB = useMemo(() => beneficiaries.find(b => b.id === selectedBeneficiaryId), [beneficiaries, selectedBeneficiaryId]);

  if (!selectedB) return null;

  return (
    <div className="glass-card p-6 border-t-4 border-t-primary-500 animate-fade-in shadow-glass-lg max-h-[calc(100vh-8rem)] overflow-y-auto">
      <div className="flex justify-between items-start mb-6">
        <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100">당사자 정보</h3>
        <div className="flex items-center gap-2">
          <button onClick={() => setSelectedBeneficiaryId(null)} className="text-surface-400 hover:text-surface-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg" title="닫기">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <BeneficiaryHeader selectedB={selectedB} />
      
      {/* 상세 정보 구획 */}
      <div className="space-y-6 border-t border-surface-200 dark:border-surface-700 pt-6 text-sm">
        {/* 섹션 1: 당사자 기본 정보 */}
        <BeneficiaryBasicInfo 
          selectedB={selectedB}
          editingBasicId={editingBasicId}
          basicFormData={basicFormData}
          setBasicFormData={setBasicFormData}
          handleEditBasic={handleEditBasic}
          handleCancelBasic={handleCancelBasic}
          handleSaveBasic={handleSaveBasic}
          beneficiaries={beneficiaries}
        />

        {/* 섹션 2: 현재 당사자 추가 정보 */}
        <BeneficiaryAdditionalInfo 
          selectedB={selectedB}
          editingAdditionalId={editingAdditionalId}
          additionalFormData={additionalFormData}
          setAdditionalFormData={setAdditionalFormData}
          handleEditAdditional={handleEditAdditional}
          handleCancelAdditional={handleCancelAdditional}
          handleSaveAdditional={handleSaveAdditional}
          defaultAllottedHours={defaultAllottedHours}
        />

        {/* 특이사항 */}
        {editingBasicId !== selectedB.id && selectedB.note && (
          <div className="space-y-1.5">
            <p className="font-semibold text-surface-400 text-xs">특이사항</p>
            <p className="text-surface-800 dark:text-surface-100 font-medium bg-surface-50/50 dark:bg-surface-900/30 p-3 rounded-xl whitespace-pre-wrap border border-surface-200/60 dark:border-surface-800/50">{selectedB.note}</p>
          </div>
        )}

        {/* 섹션 3: 변경 이력 */}
        {editingAdditionalId !== selectedB.id && (
          <BeneficiaryTimeline selectedB={selectedB} />
        )}
      </div>

    </div>
  );
}
