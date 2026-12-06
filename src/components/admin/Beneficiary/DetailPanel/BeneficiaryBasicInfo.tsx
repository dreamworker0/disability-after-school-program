import React from 'react';
import { Edit2 } from 'lucide-react';
import { FEMALE_EMOJIS, MALE_EMOJIS } from '../../../../lib/emojiUtils';
import type { Beneficiary, BeneficiaryBasicFormData } from '../../../../types/beneficiary';

interface Props {
  selectedB: Beneficiary;
  editingBasicId: string | null;
  basicFormData: BeneficiaryBasicFormData;
  setBasicFormData: React.Dispatch<React.SetStateAction<BeneficiaryBasicFormData>>;
  handleEditBasic: (b: Beneficiary) => void;
  handleCancelBasic: () => void;
  handleSaveBasic: (e: React.FormEvent) => void;
  beneficiaries: Beneficiary[];
}

function BeneficiaryBasicInfo({
  selectedB,
  editingBasicId,
  basicFormData,
  setBasicFormData,
  handleEditBasic,
  handleCancelBasic,
  handleSaveBasic,
  beneficiaries,
}: Props) {
  const usedEmojisBasic = new Set(
    beneficiaries
      .filter(b => b.id !== editingBasicId && b.emoji)
      .map(b => b.emoji as string)
  );
  const emojiPoolBasic = (basicFormData.gender === '여' ? FEMALE_EMOJIS : MALE_EMOJIS)
    .filter(em => !usedEmojisBasic.has(em));

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <h5 className="font-bold text-xs text-primary-600 dark:text-primary-400 uppercase tracking-wider">당사자 기본 정보</h5>
        {editingBasicId !== selectedB.id && (
          <button
            onClick={() => handleEditBasic(selectedB)}
            className="text-xs font-semibold text-primary-500 hover:text-primary-600 flex items-center gap-1 bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/20 dark:hover:bg-primary-900/30 px-2.5 py-1 rounded-lg transition-colors border border-primary-200/50 dark:border-primary-800/30"
          >
            <Edit2 className="w-3 h-3" /> 기본정보 수정
          </button>
        )}
      </div>

      {editingBasicId === selectedB.id ? (
        <form onSubmit={handleSaveBasic} className="space-y-4 bg-surface-50 dark:bg-surface-800/50 p-4 rounded-xl border border-surface-200 dark:border-surface-700 animate-fade-in text-left">
          {/* 이모티콘 선택 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span id="emoji-group-label-basic" className="text-xs font-medium text-surface-700 dark:text-surface-300">이모티콘</span>
              {basicFormData.emoji && (
                <button
                  type="button"
                  onClick={() => setBasicFormData({ ...basicFormData, emoji: undefined })}
                  className="text-xs text-surface-400 hover:text-primary-500 transition-colors font-medium"
                >
                  초기화
                </button>
              )}
            </div>
            <div 
              role="group" 
              aria-labelledby="emoji-group-label-basic" 
              className="grid grid-cols-6 gap-1 p-2 bg-white dark:bg-surface-900 rounded-xl border border-surface-200 dark:border-surface-700 max-h-36 overflow-y-auto shadow-inner"
            >
              {emojiPoolBasic.map((em) => (
                <button
                  key={em}
                  type="button"
                  aria-pressed={basicFormData.emoji === em}
                  onClick={() => setBasicFormData({ ...basicFormData, emoji: em })}
                  className={`text-xl p-1 rounded-lg transition-all hover:bg-primary-100 dark:hover:bg-primary-900/30 ${
                    basicFormData.emoji === em
                      ? 'bg-primary-100 dark:bg-primary-900/40 ring-2 ring-primary-500 scale-110'
                      : ''
                  }`}
                  title={em}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="basic-name" className="text-xs font-medium text-surface-700 dark:text-surface-300">이름 *</label>
                <input id="basic-name" required type="text" className="input w-full py-1.5 text-sm bg-white dark:bg-surface-900" value={basicFormData.name} onChange={e => setBasicFormData({...basicFormData, name: e.target.value})} />
              </div>
              <div className="space-y-1">
                <label htmlFor="basic-birthdate" className="text-xs font-medium text-surface-700 dark:text-surface-300">생년월일 *</label>
                <input id="basic-birthdate" required type="date" className="input w-full py-1.5 text-sm bg-white dark:bg-surface-900" value={basicFormData.birthDate} onChange={e => setBasicFormData({...basicFormData, birthDate: e.target.value})} min="1900-01-01" max={new Date().toISOString().split('T')[0]} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="basic-gender" className="text-xs font-medium text-surface-700 dark:text-surface-300">성별 *</label>
                <select id="basic-gender" className="input w-full py-1.5 text-sm bg-white dark:bg-surface-900" value={basicFormData.gender} onChange={e => setBasicFormData({...basicFormData, gender: e.target.value as '남'|'여'})}>
                  <option value="남">남성</option>
                  <option value="여">여성</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="basic-disability" className="text-xs font-medium text-surface-700 dark:text-surface-300">장애유형 *</label>
                <select id="basic-disability" className="input w-full py-1.5 text-sm bg-white dark:bg-surface-900" value={basicFormData.disabilityType} onChange={e => setBasicFormData({...basicFormData, disabilityType: e.target.value})}>
                  <option value="지적">지적장애</option>
                  <option value="자폐성">자폐성장애</option>
                  <option value="지체">지체장애</option>
                  <option value="뇌병변">뇌병변장애</option>
                  <option value="기타">기타</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="basic-note" className="text-xs font-medium text-surface-700 dark:text-surface-300">특이사항</label>
              <textarea id="basic-note" className="input w-full min-h-[60px] resize-none py-1.5 text-sm bg-white dark:bg-surface-900" value={basicFormData.note} onChange={e => setBasicFormData({...basicFormData, note: e.target.value})} placeholder="복용 약물, 주의사항 등" />
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button type="button" onClick={handleCancelBasic} className="btn btn-outline flex-1 py-1.5 text-xs">취소</button>
            <button type="submit" className="btn btn-primary flex-1 py-1.5 text-xs">기본 정보 저장</button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-2 gap-4 bg-surface-50/50 dark:bg-surface-900/30 p-3.5 rounded-xl border border-surface-200/60 dark:border-surface-800/50">
          <div>
            <p className="font-semibold text-surface-400 text-xs mb-0.5">생년월일</p>
            <p className="text-surface-800 dark:text-surface-100 font-medium">{selectedB.birthDate}</p>
          </div>
          <div>
            <p className="font-semibold text-surface-400 text-xs mb-0.5">성별</p>
            <p className="text-surface-800 dark:text-surface-100 font-medium">{selectedB.gender}</p>
          </div>
          <div className="col-span-2">
            <p className="font-semibold text-surface-400 text-xs mb-0.5">장애유형</p>
            <p className="text-surface-800 dark:text-surface-100 font-medium">{selectedB.disabilityType}장애</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(BeneficiaryBasicInfo);
