import React from 'react';
import { FileSpreadsheet, X, Download, Upload, Loader2 } from 'lucide-react';

interface Props {
  bulkModalOpen: boolean;
  closeBulkModal: () => void;
  handleExcelDownload: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  selectedFile: File | null;
  handleFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  uploadResult: {
    addedCount: number;
    skippedCount: number;
    errors: { row: number; reason: string }[];
  } | null;
  uploading: boolean;
  onExcelUploadClick: () => void;
}

function ProgramExcelUploadModal({
  bulkModalOpen,
  closeBulkModal,
  handleExcelDownload,
  fileInputRef,
  selectedFile,
  handleFileSelect,
  uploadResult,
  uploading,
  onExcelUploadClick,
}: Props) {
  if (!bulkModalOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-surface-900 rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-hidden flex flex-col">
        <div className="px-6 py-4 bg-primary-600 flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5" />
            프로그램 일괄 업로드
          </h2>
          <button
            onClick={closeBulkModal}
            className="text-white/80 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto">
          <div className="flex gap-4">
            <div className="flex-shrink-0 w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400 flex items-center justify-center text-sm font-bold">1</div>
            <div className="flex-1 space-y-3">
              <p className="font-semibold text-surface-900 dark:text-surface-50">엑셀 파일 다운로드</p>
              <p className="text-sm text-surface-500 dark:text-surface-400">이미 등록된 프로그램이 포함된 파일을 다운받아 새 행을 추가하세요.</p>
              <button
                onClick={handleExcelDownload}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium transition-colors shadow-sm"
              >
                <Download className="w-4 h-4" />
                현재 데이터 엑셀로 내보내기
              </button>
            </div>
          </div>

          <div className="border-t border-surface-100 dark:border-surface-800" />

          <div className="flex gap-4">
            <div className="flex-shrink-0 w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400 flex items-center justify-center text-sm font-bold">2</div>
            <div className="flex-1 space-y-3">
              <p className="font-semibold text-surface-900 dark:text-surface-50">엑셀에 프로그램 정보 추가</p>
              <p className="text-sm text-surface-500 dark:text-surface-400">각 열을 아래 형식에 맞게 작성하세요. <span className="font-medium text-surface-700 dark:text-surface-300">대분류와 소분류는 필수입니다.</span></p>
              <div className="overflow-x-auto rounded-lg border border-surface-200 dark:border-surface-700">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-surface-50 dark:bg-surface-800">
                      {['대분류', '중분류', '소분류', '활성여부(Y/N)'].map(h => (
                        <th key={h} className="px-3 py-2 text-left font-semibold text-surface-600 dark:text-surface-300 border-b border-surface-200 dark:border-surface-700">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="text-surface-500 dark:text-surface-400">
                      <td className="px-3 py-2">내부</td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2">요리활동(샘플)</td>
                      <td className="px-3 py-2">Y</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-surface-400">대분류 가능 값: <code className="bg-surface-100 dark:bg-surface-800 px-1 rounded">내부</code> / <code className="bg-surface-100 dark:bg-surface-800 px-1 rounded">외부</code> / <code className="bg-surface-100 dark:bg-surface-800 px-1 rounded">협력</code> / <code className="bg-surface-100 dark:bg-surface-800 px-1 rounded">송영</code> / <code className="bg-surface-100 dark:bg-surface-800 px-1 rounded">기타</code></p>
            </div>
          </div>

          <div className="border-t border-surface-100 dark:border-surface-800" />

          <div className="flex gap-4">
            <div className="flex-shrink-0 w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400 flex items-center justify-center text-sm font-bold">3</div>
            <div className="flex-1 space-y-3">
              <p className="font-semibold text-surface-900 dark:text-surface-50">엑셀 파일 업로드</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`w-full rounded-xl border-2 border-dashed p-6 flex flex-col items-center gap-3 cursor-pointer transition-all ${selectedFile
                    ? 'border-primary-400 bg-primary-50 dark:bg-primary-900/20'
                    : 'border-surface-300 dark:border-surface-600 bg-surface-50 dark:bg-surface-800/50 hover:border-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20'
                  }`}
              >
                {selectedFile ? (
                  <>
                    <FileSpreadsheet className="w-8 h-8 text-primary-500" />
                    <div className="text-center">
                      <p className="text-sm font-semibold text-primary-600 dark:text-primary-400">{selectedFile.name}</p>
                      <p className="text-xs text-primary-500 dark:text-primary-500 mt-0.5">클릭하여 다른 파일로 변경</p>
                    </div>
                  </>
                ) : (
                  <>
                    <Upload className="w-8 h-8 text-surface-400" />
                    <div className="text-center">
                      <p className="text-sm font-semibold text-surface-700 dark:text-surface-300">파일 첨부하기</p>
                      <p className="text-xs text-surface-400 mt-0.5">.xlsx 또는 .xls 파일을 클릭하여 선택하세요</p>
                    </div>
                  </>
                )}
              </button>
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleFileSelect} className="hidden" />
            </div>
          </div>

          {uploadResult && (
            <>
              <div className="border-t border-surface-100 dark:border-surface-800" />
              <div className="flex gap-4">
                <div className="flex-shrink-0 w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400 flex items-center justify-center text-sm font-bold">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                  </svg>
                </div>
                <div className="flex-1 space-y-3">
                  <p className="font-semibold text-surface-900 dark:text-surface-50">업로드 처리 결과</p>
                  <p className="text-sm text-surface-500 dark:text-surface-400">
                    총 {uploadResult.addedCount + uploadResult.skippedCount + uploadResult.errors.length}개 행 중 <span className="text-green-600 font-bold">{uploadResult.addedCount + uploadResult.skippedCount}개</span> 성공
                    {uploadResult.errors.length > 0 && (
                      <span className="text-red-500 font-bold ml-1">오류 {uploadResult.errors.length}건 발생</span>
                    )}
                  </p>
                  {uploadResult.errors.length > 0 && (
                    <div className="mt-2 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg max-h-40 overflow-y-auto">
                      <ul className="text-sm text-red-600 dark:text-red-400 space-y-1 list-disc pl-4">
                        {uploadResult.errors.map((err, i) => (
                          <li key={i}>
                            <strong>{err.row}행</strong>: {err.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-surface-100 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30 flex justify-end gap-3">
          <button type="button" onClick={closeBulkModal} className="btn btn-outline" disabled={uploading}>닫기</button>
          <button type="button" onClick={onExcelUploadClick} disabled={!selectedFile || uploading} className="btn btn-primary">
            {uploading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Upload className="w-4 h-4 mr-2" />}
            {uploading ? '업로드 중...' : '업로드'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default React.memo(ProgramExcelUploadModal);
