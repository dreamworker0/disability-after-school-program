import React from 'react';
import { format, endOfMonth } from 'date-fns';
import type { Beneficiary } from '../../../types/beneficiary';
import type { CitySplitSlot } from '../../../hooks/monthlyActivityReport/utils';
import { fmtHours, type CityTotals, type MonthlyReportRow, type MonthlySummaryTotals } from './printViewShared';

interface NationalSummaryTableProps {
  client: Beneficiary;
  /** 작성자/담당 제공인력 칸에 출력할 이름 (뷰별 폴백 규칙은 호출 측에서 계산) */
  staffName: string;
  currentMonth: Date;
  summary: MonthlySummaryTotals;
  /** 수급시간 칸 아래 덧붙일 내용 — 뷰별 차이 */
  allottedHoursExtra?: React.ReactNode;
}

/** 기록지·계획지 공통 상단 요약 표 */
export function NationalSummaryTable({ client, staffName, currentMonth, summary, allottedHoursExtra }: NationalSummaryTableProps) {
  const { totalPlannedTime, totalInternalTime, totalExternalTime, totalCoopTime, totalTransTime, totalActivityTime, programTime, reducedHoursReason } = summary;
  return (
    <table className="w-full border-collapse border text-center mb-2">
      <colgroup>
        <col className="w-[12%]" />
        <col className="w-[19%]" />
        <col className="w-[11%]" />
        <col className="w-[11%]" />
        <col className="w-[23%]" />
        <col className="w-[12%]" />
        <col className="w-[12%]" />
      </colgroup>
      <tbody>
        <tr className="h-8">
          <th className="border border-black bg-gray-100 font-semibold">작성자</th>
          <td className="border border-black">{staffName}</td>
          <th className="border border-black bg-gray-100 font-semibold">작성일자</th>
          {/* 작성일자는 출력 시점(오늘)이 아니라 해당월의 마지막 날로 표기한다. */}
          <td className="border border-black">{format(endOfMonth(currentMonth), 'yyyy-MM-dd')}</td>
          <td className="border border-black bg-gray-100" colSpan={3}>{format(currentMonth, 'yyyy-MM')}</td>
        </tr>
        <tr className="h-8">
          <th className="border border-black bg-gray-100 font-semibold">수급자(성명)</th>
          <td className="border border-black">{client.name}</td>
          <th className="border border-black bg-gray-100 font-semibold">담당 제공인력</th>
          <td className="border border-black" colSpan={4}>{staffName}</td>
        </tr>
        <tr className="h-8">
          <th className="border border-black bg-gray-100 font-semibold" rowSpan={2}>수급시간</th>
          <td className="border border-black" rowSpan={2}>
            {/* 방과후 서식의 수급시간 칸은 단일 항목(■ 월 N시간)이다.
                활동지원 서식의 132/176 이중 체크박스를 물려받았었으나, 배정시간이 66이면
                두 칸 모두 빈 체크박스로 출력되는 문제가 있어 실제 값을 찍는 방식으로 바꿨다. */}
            <div className="flex flex-col items-center text-[10px] gap-0.5">
              <div>■ 월 {client.allottedHours}시간</div>
              {allottedHoursExtra}
            </div>
          </td>
          <th className="border border-black bg-orange-100 font-bold" colSpan={2}>총 활동시간</th>
          <td className="border border-black text-left pl-2">자체 내부 프로그램 이용시간</td>
          <td className="border border-black font-bold">{totalInternalTime.toFixed(1)}</td>
          <td className="border border-black bg-gray-200 font-bold">{totalActivityTime > 0 ? Math.round((totalInternalTime / totalActivityTime) * 100) : 0}%</td>
        </tr>
        <tr className="h-8">
          <td className="border border-black bg-orange-50 font-bold" colSpan={2}>{totalActivityTime.toFixed(1)}</td>
          <td className="border border-black text-left pl-2">자체 외부 프로그램 이용시간</td>
          <td className="border border-black font-bold">{totalExternalTime.toFixed(1)}</td>
          <td className="border border-black bg-gray-200 font-bold">{totalActivityTime > 0 ? Math.round((totalExternalTime / totalActivityTime) * 100) : 0}%</td>
        </tr>
        <tr className="h-8">
          <th className="border border-black bg-gray-100 font-semibold">총 계획시간</th>
          <td className="border border-black font-bold">월 ( {Number.isInteger(totalPlannedTime) ? totalPlannedTime : totalPlannedTime.toFixed(1)} ) 시간</td>
          <th className="border border-black bg-orange-100 font-semibold">프로그램 시간</th>
          <th className="border border-black bg-orange-100 font-semibold">송영시간</th>
          <td className="border border-black text-left pl-2">협력기관 이용시간</td>
          <td className="border border-black font-bold bg-gray-50">{totalCoopTime.toFixed(1)}</td>
          <td className="border border-black bg-gray-200 font-bold">{totalActivityTime > 0 ? Math.round((totalCoopTime / totalActivityTime) * 100) : 0}%</td>
        </tr>
        <tr className="h-8">
          <th className="border border-black bg-gray-100 font-semibold text-[10px]">계획시간 축소 사유</th>
          <td className="border border-black whitespace-pre-wrap px-1 text-left">{reducedHoursReason || ''}</td>
          <td className="border border-black bg-orange-50 font-bold">{programTime.toFixed(1)}</td>
          <td className="border border-black bg-orange-50 font-bold">{totalTransTime.toFixed(1)}</td>
          <td className="border border-black text-left pl-2">송영서비스 이용시간</td>
          <td className="border border-black font-bold">{totalTransTime.toFixed(1)}</td>
          <td className="border border-black bg-gray-200 font-bold">{totalActivityTime > 0 ? Math.round((totalTransTime / totalActivityTime) * 100) : 0}%</td>
        </tr>
      </tbody>
    </table>
  );
}

/** 국비 표의 1일 행 끝 4칸: 내부/외부/협력/송영 시간 */
export function DailyHourCells({ row }: { row: MonthlyReportRow }) {
  return (
    <>
      <td className="border border-black py-1 align-middle">{row.dailyInternal > 0 ? row.dailyInternal.toFixed(1) : '0.0'}</td>
      <td className="border border-black py-1 align-middle">{row.dailyExternal > 0 ? row.dailyExternal.toFixed(1) : '0.0'}</td>
      <td className="border border-black py-1 align-middle">{row.dailyCoop > 0 ? row.dailyCoop.toFixed(1) : '0.0'}</td>
      <td className="border border-black py-1 align-middle">{row.dailyTrans > 0 ? row.dailyTrans.toFixed(1) : '0.0'}</td>
    </>
  );
}

/** 국비 표 마지막 합계 행 — labelColSpan만 뷰별로 다름 (기록지 6, 계획지 4) */
export function NationalTotalsRow({ labelColSpan, summary }: { labelColSpan: number; summary: MonthlySummaryTotals }) {
  const { totalInternalTime, totalExternalTime, totalCoopTime, totalTransTime } = summary;
  return (
    <tr className="bg-gray-100 h-6">
      <td className="border border-black font-bold text-center" colSpan={labelColSpan}>합계</td>
      <td className="border border-black font-bold">{totalInternalTime > 0 ? totalInternalTime.toFixed(1) : '0.0'}</td>
      <td className="border border-black font-bold">{totalExternalTime > 0 ? totalExternalTime.toFixed(1) : '0.0'}</td>
      <td className="border border-black font-bold">{totalCoopTime > 0 ? totalCoopTime.toFixed(1) : '0.0'}</td>
      <td className="border border-black font-bold">{totalTransTime > 0 ? totalTransTime.toFixed(1) : '0.0'}</td>
    </tr>
  );
}

/** 시비 표 머리글 둘째 줄의 슬롯 5칸: 재원/구분/시작/종료/프로그램 */
export function CitySlotHeaderCells() {
  return (
    <>
      <th className="border border-black py-1.5">재원</th>
      <th className="border border-black py-1.5">구분</th>
      <th className="border border-black py-1.5">시작</th>
      <th className="border border-black py-1.5">종료</th>
      <th className="border border-black py-1.5">프로그램</th>
    </>
  );
}

/** 시비 표 본문의 슬롯 5칸 (계획 또는 기록 슬롯) — py-1.5 로 행 높이를 약 1.3배 확보 */
export function CitySlotCells({ slot }: { slot?: CitySplitSlot }) {
  return (
    <>
      <td className="border border-black py-1.5">{slot?.fund || ''}</td>
      <td className="border border-black py-1.5">{slot?.category || ''}</td>
      <td className="border border-black py-1.5">{slot?.startTime || ''}</td>
      <td className="border border-black py-1.5">{slot?.endTime || ''}</td>
      <td className="border border-black py-1.5 text-left px-1">{slot?.program || ''}</td>
    </>
  );
}

/** 시비 표 본문 끝 4칸: 슬롯 카테고리에 해당하는 칸에만 시간 표기 */
export function CityCategoryHourCells({ slot }: { slot?: CitySplitSlot }) {
  const hr = slot?.hours || 0;
  const cat = slot?.category;
  return (
    <>
      <td className="border border-black py-1.5">{cat === '내부' ? fmtHours(hr) : '0.0'}</td>
      <td className="border border-black py-1.5">{cat === '외부' ? fmtHours(hr) : '0.0'}</td>
      <td className="border border-black py-1.5">{cat === '협력' ? fmtHours(hr) : '0.0'}</td>
      <td className="border border-black py-1.5">{cat === '송영' ? fmtHours(hr) : '0.0'}</td>
    </>
  );
}

/** 시비 표 마지막 합계 행 — labelColSpan만 뷰별로 다름 (기록지 14, 계획지 8) */
export function CityTotalsRow({ labelColSpan, totals, totalActivityTime }: { labelColSpan: number; totals: CityTotals; totalActivityTime: number }) {
  return (
    <tr className="bg-gray-100 h-6">
      <td className="border border-black font-bold" colSpan={labelColSpan}>합계</td>
      <td className="border border-black font-bold">{fmtHours(totals.내부.합계)}</td>
      <td className="border border-black font-bold">{fmtHours(totals.외부.합계)}</td>
      <td className="border border-black font-bold">{fmtHours(totals.협력.합계)}</td>
      <td className="border border-black font-bold">{fmtHours(totals.송영.합계)}</td>
      <td className="border border-black font-bold">{fmtHours(totalActivityTime)}</td>
    </tr>
  );
}

/** '직인 포함' 출력 토글 — PrintViewShell headerExtras 로 넘겨 헤더(인쇄 시 숨김)에 표시한다. */
export function SealToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-sm font-medium text-surface-700 dark:text-surface-300 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="w-4 h-4 accent-primary-600 cursor-pointer"
        aria-label="출력물에 기관 직인 포함"
      />
      직인 포함
    </label>
  );
}

interface PrintFooterProps {
  /** 본문 글자 크기 클래스 — 국비 'text-xs', 시비 'text-[10px]' */
  textSizeClass: string;
  /** 확인 문구 한 줄 (기록지: 제공하였음 / 계획지: 제공할 것) */
  confirmationText: string;
  /** 서명란 기관명 (폴백 포함, 호출 측에서 계산) */
  organizationLabel: string;
  clientName?: string;
  /** 국비 양식에만 있는 용지 규격 표기 */
  showPaperSpec?: boolean;
  /**
   * 기관 직인 data URI(PNG). 있으면 기관명 '(인)' 위에 도장처럼 겹쳐 찍는다.
   * 호출 측에서 '출력 시 직인 포함' 토글이 꺼지면 undefined 로 넘겨 미표시한다.
   */
  sealImageDataUrl?: string;
}

/** 안내 문구 + 기관/수급자 서명란 (+ 용지 규격) 공통 푸터 */
export function PrintFooter({ textSizeClass, confirmationText, organizationLabel, clientName, showPaperSpec, sealImageDataUrl }: PrintFooterProps) {
  return (
    <div className={`mt-2 ${textSizeClass}`}>
      <p>※ 협력기관 이용 프로그램은 구분이 가능하도록 (협)표시 및 협력기관명을 표기해야 합니다.</p>
      <p className="mt-1">{confirmationText}</p>

      <div className="flex justify-end items-end mt-4 pr-10">
        <div className="text-right">
          {/* 기관명 줄 — 직인은 '(인)' 오른쪽에 살짝 겹쳐 배치(날인 느낌). 과거 html2canvas 캡처는
              mix-blend-mode 미지원이라 글자 위 큰 겹침이 흰 박스로 글자를 가려 옆 배치로 뒀다(네이티브 인쇄 전환 후에도 유지).
              .print-doc 의 흰배경 강제를 이기도록 .seal-stamp 배경은 transparent 로 오버라이드(PrintViewShell). */}
          <div className="mb-10 relative">
            <span>{organizationLabel} (인)</span>
            {!!sealImageDataUrl && (
              <img
                src={sealImageDataUrl}
                alt="기관 직인"
                className="seal-stamp"
                style={{
                  position: 'absolute',
                  right: '-32px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: '66px',
                  height: '66px',
                  objectFit: 'contain',
                  mixBlendMode: 'multiply',
                  pointerEvents: 'none',
                }}
              />
            )}
          </div>
          <div>{clientName} (인)</div>
        </div>
      </div>
      {showPaperSpec && (
        <div className="text-right mt-2 text-[9px] text-gray-500">
          210mm × 297mm[백상지 80g/㎡(재활용품)]
        </div>
      )}
    </div>
  );
}
