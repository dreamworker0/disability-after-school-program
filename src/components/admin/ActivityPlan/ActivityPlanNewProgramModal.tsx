import { useState, useId } from 'react';
import { useAuth } from '../../../hooks/useAuth';
import { AlertCircle, X, Save, Loader2 } from 'lucide-react';
import { addProgram } from '../../../lib/firestore/programs';
import { PROGRAM_MAIN_CATEGORIES, type ProgramMainCategory } from '../../../types/program';
import toast from '../../../lib/toast';
import { logger } from '../../../lib/logger';
import ModalShell from '../../common/ModalShell';

interface ActivityPlanNewProgramModalProps {
  isOpen: boolean;
  onClose: () => void;
  pendingNewPrograms: { subCategory: string, mainCategory: string, midCategory: string }[];
  setPendingNewPrograms: React.Dispatch<React.SetStateAction<{ subCategory: string, mainCategory: string, midCategory: string }[]>>;
  submitCallback: (() => Promise<void>) | null;
  setSubmitCallback: React.Dispatch<React.SetStateAction<(() => Promise<void>) | null>>;
  onSuccess: () => void;
}

export default function ActivityPlanNewProgramModal({
  isOpen,
  onClose,
  pendingNewPrograms,
  setPendingNewPrograms,
  submitCallback,
  setSubmitCallback,
  onSuccess,
}: ActivityPlanNewProgramModalProps) {
  const { userData } = useAuth();
  const [loading, setLoading] = useState(false);
  const fieldId = useId();

  const handleSaveNewPrograms = async () => {
    if (!userData?.organizationId) return;
    try {
      setLoading(true);
      for (const prog of pendingNewPrograms) {
        await addProgram(userData.organizationId, {
          subCategory: prog.subCategory,
          midCategory: prog.midCategory,
          mainCategory: prog.mainCategory as ProgramMainCategory,
          isActive: true
        });
      }
      if (submitCallback) {
        await submitCallback();
      }
      onSuccess();
      onClose();
      setPendingNewPrograms([]);
      setSubmitCallback(null);
    } catch (error) {
      logger.error(error);
        toast.error('프로그램 분류 추가 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalShell isOpen={isOpen} zIndexClass="z-[80]" maxWidthClass="max-w-2xl" containerClassName="max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-surface-100 dark:border-surface-800">
          <div>
            <h3 className="text-xl font-bold text-surface-900 dark:text-white flex items-center gap-2">
              <span className="bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 p-2 rounded-lg">
                <AlertCircle className="w-5 h-5" />
              </span>
              새로운 프로그램 분류 지정
            </h3>
            <p className="text-sm text-surface-500 mt-1">
              입력하신 프로그램 중 분류표에 없는 프로그램이 있습니다. 대분류와 중분류를 지정해주세요.
            </p>
          </div>
          <button
            onClick={() => {
              onClose();
              setPendingNewPrograms([]);
              setSubmitCallback(null);
            }}
            className="p-2 text-surface-400 hover:text-surface-600 hover:bg-surface-100 dark:hover:bg-surface-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {pendingNewPrograms.map((program, index) => (
            <div key={program.subCategory} className="p-4 border border-surface-200 dark:border-surface-700 rounded-xl bg-surface-50 dark:bg-surface-800/50">
              <div className="font-semibold text-lg text-primary-600 dark:text-primary-400 mb-3">
                {program.subCategory}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor={`${fieldId}-main-${index}`} className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1">
                    대분류 *
                  </label>
                  <select
                    id={`${fieldId}-main-${index}`}
                    value={program.mainCategory || ''}
                    onChange={(e) => {
                      const newPrograms = [...pendingNewPrograms];
                      newPrograms[index].mainCategory = e.target.value as ProgramMainCategory;
                      setPendingNewPrograms(newPrograms);
                    }}
                    className="input w-full py-2 text-sm bg-white dark:bg-surface-900 shadow-sm border-surface-200 dark:border-surface-700"
                  >
                    <option value="">대분류 선택</option>
                    {PROGRAM_MAIN_CATEGORIES.map((main) => (
                      <option key={main} value={main}>{main}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${fieldId}-mid-${index}`} className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1">
                    중분류
                  </label>
                  <input
                    id={`${fieldId}-mid-${index}`}
                    type="text"
                    value={program.midCategory || ''}
                    onChange={(e) => {
                      const newPrograms = [...pendingNewPrograms];
                      newPrograms[index].midCategory = e.target.value;
                      setPendingNewPrograms(newPrograms);
                    }}
                    className="input w-full py-2 text-sm bg-white dark:bg-surface-900 shadow-sm border-surface-200 dark:border-surface-700"
                    placeholder="중분류 입력 (예: 일상)"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-surface-100 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              setPendingNewPrograms([]);
              setSubmitCallback(null);
            }}
            className="btn btn-outline"
            disabled={loading}
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleSaveNewPrograms}
            disabled={loading || pendingNewPrograms.some(p => !p.mainCategory)}
            className="btn btn-primary"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
            {loading ? '저장 중...' : '저장 및 계속'}
          </button>
        </div>
    </ModalShell>
  );
}
