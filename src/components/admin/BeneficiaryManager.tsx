import { lazy, Suspense, useCallback } from 'react';
import { User as UserIcon, Search, Loader2, Plus, Upload } from 'lucide-react';
import { FEMALE_EMOJIS, MALE_EMOJIS } from '../../lib/emojiUtils';

const BeneficiaryBulkInputModal = lazy(() => import('./BeneficiaryBulkInputModal'));
import ErrorBoundary from '../common/ErrorBoundary';
import BeneficiaryFormFields from './Beneficiary/BeneficiaryFormFields';
import BeneficiaryDetailPanel from './Beneficiary/BeneficiaryDetailPanel';
import BeneficiaryListItem from './Beneficiary/BeneficiaryListItem';
import { useBeneficiaryManager } from '../../hooks/useBeneficiaryManager';

function BeneficiaryManager() {
  const {
    userData,
    beneficiaries,
    loading,
    searchTerm,
    setSearchTerm,
    isBulkInputModalOpen,
    setIsBulkInputModalOpen,
    selectedBeneficiaryId,
    setSelectedBeneficiaryId,
    editingId,
    setEditingId,
    editingBasicId,
    editingAdditionalId,
    showAddForm,
    setShowAddForm,
    formData,
    setFormData,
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
    handleAddNew,
    handleCancelEdit,
    handleSave,
    handleDelete,
    handleToggleActive,
    filtered,
    fetchData,
    defaultAllottedHours,
  } = useBeneficiaryManager();

  // 현재 편집 중인 당사자를 제외한 다른 사람들이 직접 선택한 이모티콘 수집
  const usedEmojis = new Set(
    beneficiaries
      .filter(b => b.id !== editingId && b.emoji)
      .map(b => b.emoji as string)
  );
  const emojiPool = (formData.gender === '여' ? FEMALE_EMOJIS : MALE_EMOJIS)
    .filter(em => !usedEmojis.has(em));

  const handleSelect = useCallback((id: string) => {
    setSelectedBeneficiaryId(id);
    setShowAddForm(false);
    setEditingId(null);
  }, [setSelectedBeneficiaryId, setShowAddForm, setEditingId]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
            <UserIcon className="w-6 h-6 text-primary-500" />
            당사자(이용자) 관리
            <span className="text-sm font-normal text-surface-500 bg-surface-100 dark:bg-surface-800 px-2 py-0.5 rounded-full ml-2">
              전체: {filtered.length}명
            </span>
          </h1>
          <p className="text-surface-500 dark:text-surface-400 mt-1">당사자 등록 및 담당 활동지원사 매칭을 관리합니다.</p>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <button onClick={() => setIsBulkInputModalOpen(true)} className="btn btn-outline w-full sm:w-auto shadow-sm">
            <Upload className="w-4 h-4 mr-2" />
            당사자 일괄 등록
          </button>
          <button onClick={handleAddNew} className="btn btn-primary w-full sm:w-auto shadow-sm">
            <Plus className="w-4 h-4 mr-2" />
            당사자 등록
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* 좌측 리스트 영역 */}
        <div className="flex-1 w-full flex flex-col gap-4">
          <div className="relative">
            <label htmlFor="search-beneficiary" className="sr-only">당사자 검색</label>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-surface-400" aria-hidden="true" />
            <input 
              id="search-beneficiary"
              type="text" 
              placeholder="이름, 장애유형 검색..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input w-full pl-10"
            />
          </div>

          {loading ? (
            <div className="flex justify-center p-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="card p-12 text-center text-surface-500">
              검색 결과가 없습니다.
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map(b => (
                <BeneficiaryListItem
                  key={b.id}
                  b={b}
                  isSelected={selectedBeneficiaryId === b.id}
                  onSelect={handleSelect}
                  onToggleActive={handleToggleActive}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          )}
        </div>

        {/* 우측 상세 패널 */}
        <div className="w-full lg:w-[440px] flex-shrink-0 sticky top-24">
          {showAddForm ? (
            <div className="glass-card p-6 border-t-4 border-t-primary-500 animate-fade-in shadow-glass-lg max-h-[calc(100vh-8rem)] overflow-y-auto">
              <div className="flex justify-between items-start mb-6">
                <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100">새 당사자 등록</h3>
                <button 
                  onClick={handleCancelEdit} 
                  className="text-surface-400 hover:text-surface-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg"
                  title="닫기"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <form onSubmit={handleSave} className="space-y-4">
                <BeneficiaryFormFields
                  formData={formData}
                  setFormData={setFormData}
                  editingId={editingId}
                  emojiPool={emojiPool}
                  defaultAllottedHours={defaultAllottedHours}
                  onCancel={handleCancelEdit}
                />
              </form>
            </div>
          ) : selectedBeneficiaryId ? (
            <BeneficiaryDetailPanel
              selectedBeneficiaryId={selectedBeneficiaryId}
              beneficiaries={beneficiaries}
              setSelectedBeneficiaryId={setSelectedBeneficiaryId}
              editingBasicId={editingBasicId}
              editingAdditionalId={editingAdditionalId}
              basicFormData={basicFormData}
              setBasicFormData={setBasicFormData}
              additionalFormData={additionalFormData}
              setAdditionalFormData={setAdditionalFormData}
              handleEditBasic={handleEditBasic}
              handleCancelBasic={handleCancelBasic}
              handleSaveBasic={handleSaveBasic}
              handleEditAdditional={handleEditAdditional}
              handleCancelAdditional={handleCancelAdditional}
              handleSaveAdditional={handleSaveAdditional}
              defaultAllottedHours={defaultAllottedHours}
            />
          ) : (
            <div className="glass-card p-12 flex flex-col items-center justify-center text-center h-full min-h-[300px] border-dashed border-2 border-surface-200 dark:border-surface-700 bg-surface-50/50 dark:bg-surface-900/20">
              <div className="w-16 h-16 rounded-full bg-surface-100 dark:bg-surface-800 flex items-center justify-center mb-4">
                <UserIcon className="w-8 h-8 text-surface-400" />
              </div>
              <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-1">당사자 정보</h3>
              <p className="text-surface-500 dark:text-surface-400 text-sm max-w-[200px]">
                왼쪽 목록에서 이용자를 선택하면 상세 정보가 표시됩니다
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Bulk Input Modal */}
      {isBulkInputModalOpen && (
        <Suspense fallback={null}>
          <BeneficiaryBulkInputModal
            isOpen={isBulkInputModalOpen}
            onClose={() => setIsBulkInputModalOpen(false)}
            existingBeneficiaries={beneficiaries}
            organizationId={userData?.organizationId || ''}
            defaultAllottedHours={defaultAllottedHours}
            onSuccess={fetchData}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function BeneficiaryManagerWrapped() {
  return (
    <ErrorBoundary>
      <BeneficiaryManager />
    </ErrorBoundary>
  );
}
