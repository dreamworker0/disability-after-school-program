/**
 * BulkPasteGridShell — 엑셀 붙여넣기형 일괄 입력 모달들의 공통 골격.
 *
 * ProgramBulkInputModal / BeneficiaryBulkInputModal 이 중복 작성하던
 * 헤더(타이틀 + 닫기) · 안내 배너 프레임 · 스크롤 그리드 프레임(table/onPaste) ·
 * 입력 칸 추가 버튼 · 푸터(건수 + 취소/일괄 저장 버튼)를 모은 순수 구조 컴포넌트.
 *
 * 도메인 로직(행 스키마·붙여넣기 매핑·검증·저장 함수)과 열 정의/셀 렌더는 각 모달에
 * 그대로 남기고, 이 파일은 마크업/스타일만 담당한다. 행 상태는 useBulkRows 훅과 함께 쓴다.
 *
 * 마크업/클래스는 두 모달의 기존 출력과 문자 단위로 동일하게 유지한다 (시각/동작 무변경).
 */
import { X, Save, Plus, Loader2, Info } from 'lucide-react';
import ModalShell from '../../common/ModalShell';

interface BulkPasteGridShellProps {
  isOpen: boolean;
  /** 헤더 타이틀 (예: '프로그램 분류표 일괄 관리 및 등록 (엑셀 붙여넣기 지원)') */
  title: string;
  /** 헤더 X 버튼·푸터 취소 버튼 클릭 시 호출 */
  onClose: () => void;
  /** 푸터 일괄 저장 버튼 클릭 시 호출 */
  onSave: () => void;
  /** 입력 칸 추가 버튼 클릭 시 호출 */
  onAddRow: () => void;
  /** 테이블 onPaste 핸들러 (모달별 붙여넣기 매핑 로직) */
  onPaste: (e: React.ClipboardEvent) => void;
  /** 저장 진행 중 여부 (버튼 disabled + 스피너) */
  loading: boolean;
  /** ModalShell max-width 클래스 (완전한 클래스명). 예: 'max-w-5xl' */
  maxWidthClass: string;
  /** 안내 배너 내부 콘텐츠 (Info 아이콘 우측 영역) */
  guideContent: React.ReactNode;
  /** 테이블 <thead> 안의 <tr> 내용 (열 헤더 <th> 들) */
  headerCells: React.ReactNode;
  /** 테이블 <tbody> 내용 (행 렌더) */
  children: React.ReactNode;
  /** 푸터 좌측 건수 안내 문구 (예: '3건 저장 가능 (소분류 필수)') */
  footerCountText: React.ReactNode;
}

export default function BulkPasteGridShell({
  isOpen,
  title,
  onClose,
  onSave,
  onAddRow,
  onPaste,
  loading,
  maxWidthClass,
  guideContent,
  headerCells,
  children,
  footerCountText,
}: BulkPasteGridShellProps) {
  if (!isOpen) return null;

  return (
    <ModalShell isOpen={isOpen} maxWidthClass={maxWidthClass} containerClassName="h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-primary-600 flex items-center justify-between shrink-0">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            {title}
          </h2>
          <button aria-label="닫기" onClick={onClose} className="text-white/80 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col p-6 overflow-hidden gap-4">
          {/* Guide */}
          <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-xl border border-blue-200 dark:border-blue-800 shrink-0 text-sm text-blue-800 dark:text-blue-300">
            <div className="flex items-start gap-2">
              <Info className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                {guideContent}
              </div>
            </div>
          </div>

          {/* Data Grid */}
          <div className="flex-1 overflow-auto rounded-xl border border-surface-200 dark:border-surface-700 bg-white dark:bg-surface-900 relative">
            <table className="w-full text-sm text-left relative" onPaste={onPaste}>
              <thead className="sticky top-0 z-10 bg-surface-50 dark:bg-surface-800 text-surface-600 dark:text-surface-300 font-semibold border-b border-surface-200 dark:border-surface-700 shadow-sm">
                <tr>
                  {headerCells}
                </tr>
              </thead>
              <tbody>
                {children}
              </tbody>
            </table>
          </div>

          <div className="flex justify-start">
            <button
              onClick={onAddRow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-surface-600 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-800 rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              입력 칸 추가
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-surface-100 dark:border-surface-800 bg-surface-50 dark:bg-surface-800/30 flex justify-end gap-3 shrink-0">
          <div className="mr-auto text-sm text-surface-500 dark:text-surface-400 font-medium flex items-center">
            {footerCountText}
          </div>
          <button onClick={onClose} className="btn btn-outline" disabled={loading}>
            취소
          </button>
          <button onClick={onSave} className="btn btn-primary" disabled={loading}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
            {loading ? '저장 중...' : '일괄 저장'}
          </button>
        </div>
    </ModalShell>
  );
}
