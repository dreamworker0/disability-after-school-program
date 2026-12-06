/**
 * BulkUploadShell — 엑셀 일괄 업로드 모달들의 공통 골격.
 *
 * ActivityPlanBulkUploadModal / ActivityRecordBulkUploadModal 이 중복 작성하던
 * 헤더(타이틀 + 닫기) · 본문 스크롤 컨테이너 · 푸터(취소/업로드 버튼)와
 * 반복 UI 조각(단계 블록, 기간 입력, 파일 드롭존, 오류 목록)을 모은 순수 구조 컴포넌트.
 *
 * 도메인 로직(엑셀 파싱, 이름 매칭, 업로드 함수)은 각 모달에 그대로 남기고,
 * 이 파일은 마크업/스타일만 담당한다. 파일 상태는 useBulkUploadFile 훅과 함께 쓴다.
 */
import { X, FileSpreadsheet, Upload, Loader2, AlertTriangle } from 'lucide-react';
import ModalShell from '../../common/ModalShell';

interface BulkUploadShellProps {
  isOpen: boolean;
  /** 헤더 타이틀 (예: '활동계획 엑셀 일괄 업로드') */
  title: string;
  /** 헤더 X 버튼·푸터 취소 버튼 클릭 시 호출 (상태 초기화는 호출자 책임) */
  onClose: () => void;
  /** 푸터 업로드 버튼 클릭 시 호출 */
  onUpload: () => void;
  selectedFile: File | null;
  loading: boolean;
  uploadErrors: string[];
  children: React.ReactNode;
}

export default function BulkUploadShell({
  isOpen,
  title,
  onClose,
  onUpload,
  selectedFile,
  loading,
  uploadErrors,
  children,
}: BulkUploadShellProps) {
  if (!isOpen) return null;

  return (
    <ModalShell isOpen={isOpen} maxWidthClass="max-w-lg">
      {/* 헤더 */}
      <div className="px-6 py-4 bg-primary-600 flex items-center justify-between">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5" />
          {title}
        </h2>
        <button onClick={onClose} className="text-white/80 hover:text-white transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-6 space-y-6 overflow-y-auto max-h-[70vh]">
        {children}
      </div>

      {/* 푸터 */}
      <div className="px-6 py-4 border-t border-surface-100 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30 flex justify-end gap-3">
        <button type="button" onClick={onClose} className="btn btn-outline" disabled={loading}>
          취소
        </button>
        <button
          type="button"
          onClick={onUpload}
          disabled={!selectedFile || loading || uploadErrors.length > 0}
          className="btn btn-primary"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Upload className="w-4 h-4 mr-2" />}
          {loading ? '업로드 중...' : '업로드'}
        </button>
      </div>
    </ModalShell>
  );
}

interface BulkUploadStepProps {
  /** 단계 번호 (좌측 원형 배지) */
  number: number;
  /** 단계 제목 */
  title: string;
  /** true 면 배지를 회색 처리하고 내용을 흐리게 + 클릭 차단 (예: 선행 단계 미완료) */
  dimmed?: boolean;
  children?: React.ReactNode;
}

/** 번호 배지 + 제목 + 내용으로 구성된 단계 블록 */
export function BulkUploadStep({ number, title, dimmed = false, children }: BulkUploadStepProps) {
  return (
    <div className="flex gap-4">
      <div
        className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold ${
          dimmed
            ? 'bg-surface-100 dark:bg-surface-800 text-surface-400 dark:text-surface-500'
            : 'bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400'
        }`}
      >
        {number}
      </div>
      <div className={`flex-1 space-y-3 ${dimmed ? 'opacity-50 pointer-events-none' : ''}`}>
        <p className="font-semibold text-surface-900 dark:text-surface-50">{title}</p>
        {children}
      </div>
    </div>
  );
}

/** 단계 블록 사이 구분선 */
export function BulkUploadStepDivider() {
  return <div className="border-t border-surface-100 dark:border-surface-800" />;
}

interface BulkUploadDateRangeProps {
  /** 'yyyy-MM-dd' */
  startDate: string;
  /** 'yyyy-MM-dd' */
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
}

/** 양식 생성 기간 입력 (시작일 ~ 종료일) */
export function BulkUploadDateRange({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
}: BulkUploadDateRangeProps) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="date"
        value={startDate}
        onChange={(e) => onStartDateChange(e.target.value)}
        className="input flex-1 text-sm py-1.5 px-2 bg-white dark:bg-surface-900"
      />
      <span className="text-surface-500 font-medium">~</span>
      <input
        type="date"
        value={endDate}
        onChange={(e) => onEndDateChange(e.target.value)}
        className="input flex-1 text-sm py-1.5 px-2 bg-white dark:bg-surface-900"
      />
    </div>
  );
}

interface BulkUploadDropzoneProps {
  selectedFile: File | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

/** .xlsx/.xls 파일 선택 드롭존 + 숨김 file input */
export function BulkUploadDropzone({ selectedFile, fileInputRef, onFileSelect }: BulkUploadDropzoneProps) {
  return (
    <>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className={`w-full rounded-xl border-2 border-dashed p-6 flex flex-col items-center gap-3 cursor-pointer transition-all ${
          selectedFile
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
      <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={onFileSelect} className="hidden" />
    </>
  );
}

/** 업로드 차단 오류 목록 (없으면 렌더하지 않음) */
export function BulkUploadErrorList({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-3 space-y-1">
      <p className="text-sm font-semibold text-red-700 dark:text-red-400 flex items-center gap-1.5">
        <AlertTriangle className="w-4 h-4" />
        업로드 오류 ({errors.length}건)
      </p>
      <ul className="text-xs text-red-600 dark:text-red-400 space-y-0.5 max-h-32 overflow-y-auto">
        {errors.map((err, i) => (
          <li key={i}>• {err}</li>
        ))}
      </ul>
    </div>
  );
}
