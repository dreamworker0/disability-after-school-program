import React from 'react';
import { Plus, Trash2, FileSpreadsheet, TableProperties } from 'lucide-react';
import ProgramBulkInputModal from './ProgramBulkInputModal';
import { useProgramFacade } from '../../hooks/programManager/useProgramFacade';
import ErrorBoundary from '../common/ErrorBoundary';

import ProgramListPanel from './Program/ProgramListPanel';
import ProgramDetailPanel from './Program/ProgramDetailPanel';
import ProgramExcelUploadModal from './Program/ProgramExcelUploadModal';

function ProgramManager() {
  const {
    programs,
    loading,
    saving,
    uploading,
    fetchData,
    handleToggleActive,
    handleExcelDownload,
    userData,
    
    searchTerm, setSearchTerm,
    statusFilter, setStatusFilter,
    selectedProgramId, setSelectedProgramId,
    editingId, setEditingId,
    showAddForm, setShowAddForm,
    formData, setFormData,
    bulkModalOpen, setBulkModalOpen,
    bulkGridModalOpen, setBulkGridModalOpen,
    selectedFile, setSelectedFile,
    fileInputRef,

    filteredPrograms,
    grouped,
    counts,

    openAdd,
    openEdit,
    handleCancelEdit,
    onSaveSubmit,
    onDeleteClick,
    onDeleteAllClick,
    handleFileSelect,
    onExcelUploadClick,
    uploadResult,
    closeBulkModal
  } = useProgramFacade();

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
            <svg className="w-6 h-6 text-primary-500" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
            </svg>
            프로그램 분류표
            <span className="text-sm font-normal text-surface-500 bg-surface-100 dark:bg-surface-800 px-2 py-0.5 rounded-full ml-2">
              전체: {filteredPrograms.length}개
            </span>
          </h1>
          <p className="text-surface-500 dark:text-surface-400 mt-1">활동 프로그램의 대분류·중분류·소분류를 관리합니다.</p>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <button onClick={onDeleteAllClick} className="btn btn-outline text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 hover:border-red-500 w-full sm:w-auto shadow-sm">
            <Trash2 className="w-4 h-4 mr-2" />
            일괄 삭제
          </button>
          <button onClick={() => { setSelectedFile(null); setBulkModalOpen(true); }} className="btn btn-outline w-full sm:w-auto shadow-sm">
            <FileSpreadsheet className="w-4 h-4 mr-2" />
            일괄 업로드
          </button>
          <button onClick={() => setBulkGridModalOpen(true)} className="btn btn-outline w-full sm:w-auto shadow-sm">
            <TableProperties className="w-4 h-4 mr-2" />
            프로그램 일괄 등록
          </button>
          <button onClick={openAdd} className="btn btn-primary w-full sm:w-auto shadow-sm">
            <Plus className="w-4 h-4 mr-2" />
            프로그램 추가
          </button>
        </div>
      </div>

      <div className="flex flex-col xl:flex-row gap-6 items-start">
        {/* 좌측 리스트 영역 */}
        <ProgramListPanel
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          counts={counts}
          loading={loading}
          filteredPrograms={filteredPrograms}
          grouped={grouped}
          selectedProgramId={selectedProgramId}
          setSelectedProgramId={setSelectedProgramId}
          setShowAddForm={setShowAddForm}
          setEditingId={setEditingId}
          handleToggleActive={handleToggleActive}
          onDeleteClick={onDeleteClick}
        />

        {/* 우측 상세 패널 */}
        <ProgramDetailPanel
          showAddForm={showAddForm}
          selectedProgramId={selectedProgramId}
          programs={programs}
          editingId={editingId}
          formData={formData}
          setFormData={setFormData}
          saving={saving}
          handleCancelEdit={handleCancelEdit}
          onSaveSubmit={onSaveSubmit}
          openEdit={openEdit}
          setSelectedProgramId={setSelectedProgramId}
          handleToggleActive={handleToggleActive}
        />
      </div>

      {/* 일괄 업로드 모달 */}
      <ProgramExcelUploadModal
        bulkModalOpen={bulkModalOpen}
        closeBulkModal={closeBulkModal}
        handleExcelDownload={handleExcelDownload}
        fileInputRef={fileInputRef}
        selectedFile={selectedFile}
        handleFileSelect={handleFileSelect}
        uploadResult={uploadResult}
        uploading={uploading}
        onExcelUploadClick={onExcelUploadClick}
      />

      {/* 프로그램 일괄 등록 모달 */}
      <ProgramBulkInputModal
        isOpen={bulkGridModalOpen}
        onClose={() => setBulkGridModalOpen(false)}
        existingPrograms={programs}
        organizationId={userData?.organizationId || ''}
        onSuccess={fetchData}
      />
    </div>
  );
}

export default function ProgramManagerWrapped() {
  return (
    <ErrorBoundary>
      <ProgramManager />
    </ErrorBoundary>
  );
}
