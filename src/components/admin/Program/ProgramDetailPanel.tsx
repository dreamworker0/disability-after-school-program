import React from 'react';
import { Edit2, TableProperties } from 'lucide-react';
import type { Program, ProgramFormData } from '../../../types/program';
import ProgramFormFields from './ProgramFormFields';

interface Props {
  showAddForm: boolean;
  selectedProgramId: string | null;
  programs: Program[];
  editingId: string | null;
  formData: ProgramFormData;
  setFormData: React.Dispatch<React.SetStateAction<ProgramFormData>>;
  saving: boolean;
  handleCancelEdit: () => void;
  onSaveSubmit: (e: React.FormEvent) => void;
  openEdit: (p: Program) => void;
  setSelectedProgramId: (id: string | null) => void;
  handleToggleActive: (p: Program) => void;
}

function ProgramDetailPanel({
  showAddForm,
  selectedProgramId,
  programs,
  editingId,
  formData,
  setFormData,
  saving,
  handleCancelEdit,
  onSaveSubmit,
  openEdit,
  setSelectedProgramId,
  handleToggleActive,
}: Props) {
  if (showAddForm) {
    return (
      <div className="w-full xl:w-[400px] lg:w-[380px] shrink-0 sticky top-24">
        <div className="glass-card p-6 border-t-4 border-t-primary-500 animate-fade-in shadow-glass-lg xl:h-[calc(100vh-8rem)] xl:min-h-[400px] xl:overflow-y-auto">
          <div className="flex justify-between items-start mb-6">
            <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100">새 프로그램 추가</h3>
            <button onClick={handleCancelEdit} className="text-surface-400 hover:text-surface-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <form id="program-add-form" onSubmit={onSaveSubmit}>
            <ProgramFormFields formData={formData} setFormData={setFormData} saving={saving} onCancel={handleCancelEdit} />
          </form>
        </div>
      </div>
    );
  }

  if (selectedProgramId) {
    const selectedP = programs.find(p => p.id === selectedProgramId);
    if (!selectedP) return null;

    return (
      <div className="w-full xl:w-[400px] lg:w-[380px] shrink-0 sticky top-24">
        <div className="glass-card p-6 border-t-4 border-t-primary-500 animate-fade-in shadow-glass-lg xl:h-[calc(100vh-8rem)] xl:min-h-[400px] xl:overflow-y-auto">
          <div className="flex justify-between items-start mb-6">
            <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100">프로그램 상세 정보</h3>
            <div className="flex items-center gap-2">
              {editingId !== selectedP.id && (
                <button onClick={() => openEdit(selectedP)} className="text-surface-400 hover:text-primary-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg" title="정보 수정">
                  <Edit2 className="w-4 h-4" />
                </button>
              )}
              <button onClick={() => setSelectedProgramId(null)} className="text-surface-400 hover:text-surface-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg" title="닫기">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center text-center mb-8">
            <div className="w-16 h-16 rounded-full bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 flex items-center justify-center mb-4">
              <TableProperties className="w-8 h-8" />
            </div>
            {editingId === selectedP.id ? (
              <form id="program-edit-form" onSubmit={onSaveSubmit} className="w-full mt-2 text-left bg-surface-50 dark:bg-surface-800/50 p-4 rounded-xl border border-surface-200 dark:border-surface-700">
                <ProgramFormFields formData={formData} setFormData={setFormData} saving={saving} onCancel={handleCancelEdit} />
              </form>
            ) : (
              <>
                <h4 className="text-xl font-bold text-surface-900 dark:text-surface-100">{selectedP.subCategory}</h4>
                <div className="flex gap-2 mt-3">
                  {!selectedP.isActive && <span className="badge badge-neutral">비활성</span>}
                </div>
              </>
            )}
          </div>

          {editingId !== selectedP.id && (
            <div className="space-y-4 border-t border-surface-200 dark:border-surface-700 pt-6 text-sm">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="font-semibold text-surface-500 dark:text-surface-400 mb-1">대분류</p>
                  <p className="text-surface-900 dark:text-surface-100 font-medium">{selectedP.mainCategory}</p>
                </div>
                <div>
                  <p className="font-semibold text-surface-500 dark:text-surface-400 mb-1">중분류</p>
                  <p className="text-surface-900 dark:text-surface-100 font-medium">{selectedP.midCategory || '-'}</p>
                </div>
                <div className="col-span-2">
                  <p className="font-semibold text-surface-500 dark:text-surface-400 mb-1">소분류 (프로그램명)</p>
                  <p className="text-surface-900 dark:text-surface-100 font-medium">{selectedP.subCategory}</p>
                </div>
                <div className="col-span-2 flex items-center justify-between bg-surface-50 dark:bg-surface-800/50 p-3 rounded-lg mt-2">
                  <span className="font-semibold text-surface-700 dark:text-surface-300">현재 상태</span>
                  <div className="flex items-center gap-2">
                    <span className={selectedP.isActive ? "text-primary-600 font-bold" : "text-surface-500 font-bold"}>
                      {selectedP.isActive ? "활성" : "비활성"}
                    </span>
                    <button
                      onClick={() => handleToggleActive(selectedP)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${selectedP.isActive ? 'bg-primary-500' : 'bg-surface-300 dark:bg-surface-600'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${selectedP.isActive ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full xl:w-[400px] lg:w-[380px] shrink-0 sticky top-24">
      <div className="glass-card p-12 flex flex-col items-center justify-center text-center min-h-[300px] xl:h-[calc(100vh-8rem)] border-dashed border-2 border-surface-200 dark:border-surface-700 bg-surface-50/50 dark:bg-surface-900/20">
        <div className="w-16 h-16 rounded-full bg-surface-100 dark:bg-surface-800 flex items-center justify-center mb-4">
          <TableProperties className="w-8 h-8 text-surface-400" />
        </div>
        <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-1">프로그램 상세 정보</h3>
        <p className="text-surface-500 dark:text-surface-400 text-sm max-w-[200px]">
          왼쪽 목록에서 프로그램을 선택하면 상세 정보가 표시됩니다
        </p>
      </div>
    </div>
  );
}

export default React.memo(ProgramDetailPanel);
