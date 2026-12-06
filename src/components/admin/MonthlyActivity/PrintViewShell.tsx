import React, { useEffect, useState } from 'react';
import { ZoomIn, ZoomOut, Printer, X, FileSpreadsheet } from 'lucide-react';

interface Props {
  /** 상단 미리보기 바 제목 (예: '행정 문서 미리보기', '활동계획지 미리보기') */
  title: string;
  /** 상단 바 기본 클래스 앞에 덧붙일 클래스 (예: 'relative z-10') */
  headerClassName?: string;
  onClose: () => void;
  /** 헤더 컨트롤 영역(인쇄 시 숨김)에 덧붙일 추가 컨트롤 — 예: '직인 포함' 토글 */
  headerExtras?: React.ReactNode;
  /** 있으면 인쇄 버튼 왼쪽에 '엑셀 저장' 버튼을 노출하고 클릭 시 호출한다. */
  onExportExcel?: () => void;
  /** A4 문서 내용 (제목·표·서명란) */
  children: React.ReactNode;
}

/**
 * 월별 활동 기록지/계획지 인쇄 미리보기 공통 골격.
 * 풀스크린 오버레이 + 줌/인쇄/닫기 컨트롤 + A4(794px) 컨테이너 + 인쇄용 CSS.
 * 출력은 브라우저 네이티브 인쇄(→ 'PDF로 저장')로 처리한다. 인쇄는 벡터 출력이라
 * 표 선·글자가 선명하고 파일도 작다(과거 html2canvas 비트맵 캡처는 수십 MB로 비대해 제거됨).
 */
export default function PrintViewShell({ title, headerClassName, onClose, headerExtras, onExportExcel, children }: Props) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-surface-900/80 backdrop-blur-sm print:static print:bg-white print:block print:inset-auto">
      {/* Header */}
      <div className={`${headerClassName ? `${headerClassName} ` : ''}flex items-center justify-between px-4 py-3 bg-white dark:bg-surface-800 border-b border-surface-200 dark:border-surface-700 shadow-sm print:hidden`}>
        <div className="flex items-center gap-4">
          <h2 className="text-lg font-bold text-surface-900 dark:text-surface-100">{title}</h2>
          <div className="flex items-center gap-1 bg-surface-100 dark:bg-surface-900 rounded-lg p-1 border border-surface-200 dark:border-surface-700">
            <button onClick={() => setZoom(z => Math.max(0.5, z - 0.1))} aria-label="축소" className="p-1 hover:bg-white dark:hover:bg-surface-800 rounded shadow-sm text-surface-600 dark:text-surface-400 hover:text-surface-900 dark:hover:text-surface-100"><ZoomOut className="w-4 h-4" /></button>
            <span className="text-sm font-medium w-12 text-center select-none text-surface-700 dark:text-surface-300">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom(z => Math.min(2, z + 0.1))} aria-label="확대" className="p-1 hover:bg-white dark:hover:bg-surface-800 rounded shadow-sm text-surface-600 dark:text-surface-400 hover:text-surface-900 dark:hover:text-surface-100"><ZoomIn className="w-4 h-4" /></button>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {headerExtras}
          {onExportExcel && (
            <button
              onClick={onExportExcel}
              className="btn bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 flex items-center gap-2 transition-colors shadow-sm"
              aria-label="엑셀 파일로 저장"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span className="hidden sm:inline">엑셀 저장</span>
            </button>
          )}
          <button
            onClick={handlePrint}
            className="btn bg-primary-600 hover:bg-primary-700 text-white font-bold py-2 flex items-center gap-2 transition-colors shadow-sm"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">인쇄 / PDF 저장</span>
          </button>
          <div className="w-px h-6 bg-surface-300 dark:bg-surface-600 mx-1"></div>
          <button
            onClick={onClose}
            className="p-2 bg-surface-100 hover:bg-surface-200 dark:bg-surface-800 dark:hover:bg-surface-700 rounded-full text-surface-600 dark:text-surface-400 hover:text-surface-900 dark:hover:text-surface-100 transition-colors"
            title="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div role="presentation" className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start print:p-0 print:overflow-visible relative" onClick={onClose}>
        <div
          id="print-zoom-container"
          role="presentation"
          style={{ transform: `scale(${zoom})`, transformOrigin: 'top center', transition: 'transform 0.2s ease-out' }}
          className="bg-white shadow-2xl print:shadow-none print:transform-none origin-top print:m-0 my-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="bg-white p-10 overflow-hidden print:p-0 print:border-none print:overflow-visible">
            <style type="text/css" media="print">
              {`
                @page { size: A4 portrait; margin: 10mm; }
                /* 다크모드의 html.dark{color-scheme:dark} 가 페이지 캔버스를 어둡게 만들고,
                   아래 print-color-adjust:exact(문서 셀 배경색 보존용)가 인쇄 시 색 정규화를
                   막아서 캔버스가 검정으로 인쇄된다 — 인쇄에서는 light 로 강제한다. */
                html { color-scheme: light !important; }
                /* 문서(#print-zoom-container)만 인쇄: 오버레이 뒤 화면(다크모드 배경 포함)이
                   같이 인쇄되어 문서 주변이 검게 나오는 문제 방지. visibility:hidden 은
                   배경도 그리지 않으므로 잔상 없이 문서만 남는다. */
                html, body { background: #ffffff !important; }
                body * { visibility: hidden; }
                #print-zoom-container, #print-zoom-container * { visibility: visible; }
                #print-zoom-container { position: absolute; left: 0; top: 0; transform: none !important; margin: 0 !important; }
                * { -webkit-print-color-adjust: exact !important; color-adjust: exact !important; print-color-adjust: exact !important; }
              `}
            </style>
            {/* A4 용지 비율에 맞춘 컨테이너 (세로) */}
            <div className="min-w-[794px] max-w-[794px] mx-auto bg-white text-black text-[11px] print:w-full print:max-w-none print:min-w-0 font-sans print-doc" style={{ fontFamily: '"Malgun Gothic", "Dotum", sans-serif' }}>
              <style type="text/css">
                {`
                  .print-doc, .print-doc * {
                    background-color: #ffffff !important;
                    color: #000000 !important;
                    border-color: #666666 !important;
                  }
                  .print-doc .bg-gray-100, .print-doc .bg-gray-100 * {
                    background-color: #f3f4f6 !important;
                  }
                  .print-doc .bg-gray-200, .print-doc .bg-gray-200 * {
                    background-color: #e5e7eb !important;
                  }
                  .print-doc .bg-blue-50, .print-doc .bg-blue-50 * {
                    background-color: #eff6ff !important;
                  }
                  .print-doc .bg-orange-50, .print-doc .bg-orange-50 * {
                    background-color: #fff7ed !important;
                  }
                  .print-doc .bg-orange-100, .print-doc .bg-orange-100 * {
                    background-color: #ffedd5 !important;
                  }
                  /* 검수 이슈 행 강조 — 위의 전체 흰 배경 강제보다 뒤에 와야 살아남는다 */
                  .print-doc .bg-\\[\\#ffebee\\], .print-doc .bg-\\[\\#ffebee\\] * {
                    background-color: #ffebee !important;
                  }
                  /* 검수 강조는 화면 전용 — 제출용 인쇄 출력에는 빼고 흰색으로.
                     분홍 규칙보다 뒤·@media print 라 인쇄 시에만 이긴다(화면 영향 없음). */
                  @media print {
                    .print-doc .bg-\\[\\#ffebee\\], .print-doc .bg-\\[\\#ffebee\\] * {
                      background-color: #ffffff !important;
                    }
                  }
                  .print-doc .text-orange-600 {
                    color: #ea580c !important;
                  }
                  .print-doc .text-orange-700 {
                    color: #c2410c !important;
                  }
                  .print-doc .text-gray-500 {
                    color: #6b7280 !important;
                  }
                  .print-doc table, .print-doc th, .print-doc td { border-color: #666666 !important; }
                  /* rowSpan 대체: 시비 표의 날짜/요일/제공자/특이사항/합계를 매 행에 두고 내부
                     가로선만 숨겨 '병합'처럼 보이게 한다. dc-top: 첫 행(아래선 제거),
                     dc-mid: 중간(위·아래선 제거), dc-bot: 끝 행(위선 제거). 화면·인쇄 공통. */
                  .print-doc td.dc-top { border-bottom: none !important; }
                  .print-doc td.dc-mid { border-top: none !important; border-bottom: none !important; }
                  .print-doc td.dc-bot { border-top: none !important; }
                  /* 기관 직인 — 위의 .print-doc * 흰배경 강제를 무력화해 투명 PNG 가 흰 박스로
                     보이지 않게 한다(선택자 더 구체적 + !important 로 우선). */
                  .print-doc img.seal-stamp { background-color: transparent !important; }
                `}
              </style>

              {children}

            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
