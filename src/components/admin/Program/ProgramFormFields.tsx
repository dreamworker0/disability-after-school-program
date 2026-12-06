import { useId, type Dispatch, type SetStateAction } from 'react';
import { Loader2 } from 'lucide-react';
import { PROGRAM_MAIN_CATEGORIES, type ProgramFormData } from '../../../types/program';

interface Props {
  formData: ProgramFormData;
  setFormData: Dispatch<SetStateAction<ProgramFormData>>;
  saving: boolean;
  onCancel: () => void;
}

/** 프로그램 등록/수정 폼 필드 묶음 (ProgramManager.renderFormFields 추출, 추가·수정 폼 공용) */
export default function ProgramFormFields({ formData, setFormData, saving, onCancel }: Props) {
  const fieldId = useId();

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor={`${fieldId}-main-category`} className="text-xs font-medium text-surface-700 dark:text-surface-300">대분류 *</label>
        <select
          id={`${fieldId}-main-category`}
          className="input w-full py-1.5 text-sm"
          value={formData.mainCategory}
          onChange={e => setFormData({ ...formData, mainCategory: e.target.value })}
        >
          {PROGRAM_MAIN_CATEGORIES.map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${fieldId}-mid-category`} className="text-xs font-medium text-surface-700 dark:text-surface-300">중분류</label>
        <input
          id={`${fieldId}-mid-category`}
          type="text"
          className="input w-full py-1.5 text-sm"
          placeholder="예: 일상, 체육, 미술"
          value={formData.midCategory}
          onChange={e => setFormData({ ...formData, midCategory: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${fieldId}-sub-category`} className="text-xs font-medium text-surface-700 dark:text-surface-300">소분류 (프로그램명) *</label>
        <input
          id={`${fieldId}-sub-category`}
          required
          type="text"
          className="input w-full py-1.5 text-sm"
          placeholder="예: 요리(간식 및 쿠킹)"
          value={formData.subCategory}
          onChange={e => setFormData({ ...formData, subCategory: e.target.value })}
        />
      </div>
      <div className="flex items-center pt-2">
        <label className="flex items-center gap-2 cursor-pointer p-1.5">
          <input
            type="checkbox"
            checked={formData.isActive}
            onChange={e => setFormData({ ...formData, isActive: e.target.checked })}
            className="w-4 h-4 text-primary-600 rounded border-surface-300"
          />
          <span className="text-sm font-medium text-surface-700 dark:text-surface-300">활성 상태</span>
        </label>
      </div>
      <div className="flex gap-2 pt-6 mt-6 border-t border-surface-200 dark:border-surface-700">
        <button type="button" onClick={onCancel} className="btn btn-outline flex-1">
          취소
        </button>
        <button type="submit" disabled={saving} className="btn btn-primary flex-1">
          {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
          저장
        </button>
      </div>
    </div>
  );
}
