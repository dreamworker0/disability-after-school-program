import { useState } from 'react';
import { format, endOfMonth } from 'date-fns';
import type { Beneficiary } from '../../../types/beneficiary';
import type { User as AppUser } from '../../../types/user';
import { useToast } from '../../../hooks/useToast';
import { logger } from '../../../lib/logger';
import PrintViewShell from './PrintViewShell';
import {
  NationalSummaryTable,
  NationalTotalsRow,
  DailyHourCells,
  CitySlotHeaderCells,
  CitySlotCells,
  CityCategoryHourCells,
  CityTotalsRow,
  PrintFooter,
  SealToggle,
} from './printViewParts';
import {
  fmtHours,
  sumFundOf,
  pctOf,
  type MonthlyReportRow as ReportRow,
  type CityReportRowBase,
  type CityReportData as CityReportDataOf,
} from './printViewShared';

interface CityReportRow extends CityReportRowBase {
  noteText: string;
}
type CityReportData = CityReportDataOf<CityReportRow>;

interface Props {
  client: Beneficiary;
  assignedStaff?: AppUser;
  /** 등록 직원이 없을 때 출력 담당자명(반편성 미등록 담당자명 폴백 포함) */
  assignedStaffName?: string;
  currentMonth: Date;
  reportData: {
    rows: ReportRow[];
    totalPlannedTime: number;
    totalInternalTime: number;
    totalExternalTime: number;
    totalCoopTime: number;
    totalTransTime: number;
    totalActivityTime: number;
    programTime: number;
    reducedHoursReason?: string;
    cityReportData?: CityReportData | null;
  };
  onClose: () => void;
  userName?: string;
  organizationName?: string;
  /** 기관 직인 data URI(PNG) — 있으면 '직인 포함' 토글이 노출되고 푸터에 합성된다. */
  sealImageDataUrl?: string;
}

export default function MonthlyActivityPrintView({
  client,
  assignedStaff,
  assignedStaffName,
  currentMonth,
  reportData,
  onClose,
  organizationName,
  sealImageDataUrl
}: Props) {
  const { rows, cityReportData } = reportData;
  const isCity = !!cityReportData;
  const staffName = assignedStaffName || assignedStaff?.name || '';
  const { showToast } = useToast();
  // 기본 ON: 직인이 등록돼 있으면 출력물에 포함한다. 체크 해제 시 미표시.
  const [includeSeal, setIncludeSeal] = useState(true);
  const effectiveSeal = includeSeal ? sealImageDataUrl : undefined;

  // 화면 전체 내용을 엑셀로 저장 (시비/국비 양식 자동 분기). 직인은 인쇄 전용이라 제외.
  const handleExcelExport = async () => {
    const filename = `월별활동기록지_${client.name}_${format(currentMonth, 'yyyyMM')}`;
    try {
      const excel = await import('../../../lib/excel/activityRecord');
      if (isCity && cityReportData) {
        await excel.downloadMonthlyCityActivityRecordExcel(
          {
            monthLabel: format(currentMonth, 'M월'),
            month: format(currentMonth, 'yyyy-MM'),
            todayStr: format(endOfMonth(currentMonth), 'yyyy. MM. dd.'),
            clientName: client.name,
            providerName: staffName,
            organizationName: organizationName || '',
            allottedHours: cityReportData.allottedHours,
            cityHours: cityReportData.cityHours,
            totalActivityTime: cityReportData.totalActivityTime,
            totalPlannedTime: cityReportData.totalPlannedTime,
            programTime: cityReportData.programTime,
            transTime: cityReportData.transTime,
            reducedHoursReason: cityReportData.reducedHoursReason,
            totals: cityReportData.totals,
            rows: cityReportData.rows,
          },
          filename,
          { onError: (m) => showToast(m, 'error') },
        );
      } else {
        await excel.downloadMonthlyNationalActivityRecordExcel(
          {
            monthLabel: format(currentMonth, 'yyyy년 MM월'),
            month: format(currentMonth, 'yyyy-MM'),
            todayStr: format(endOfMonth(currentMonth), 'yyyy-MM-dd'),
            clientName: client.name,
            providerName: staffName,
            organizationName: organizationName || '',
            allottedHours: client.allottedHours ?? 0,
            totalInternalTime: reportData.totalInternalTime,
            totalExternalTime: reportData.totalExternalTime,
            totalCoopTime: reportData.totalCoopTime,
            totalTransTime: reportData.totalTransTime,
            totalPlannedTime: reportData.totalPlannedTime,
            totalActivityTime: reportData.totalActivityTime,
            programTime: reportData.programTime,
            reducedHoursReason: reportData.reducedHoursReason || '',
            rows: rows.map((r) => ({
              dayStr: r.dayStr ?? '',
              dayOfWeek: r.dayOfWeek ?? '',
              provider: r.provider ?? '',
              planText: r.planText ?? '',
              recordText: r.recordText ?? '',
              noteText: r.noteText ?? '',
              dailyInternal: r.dailyInternal,
              dailyExternal: r.dailyExternal,
              dailyCoop: r.dailyCoop,
              dailyTrans: r.dailyTrans,
            })),
          },
          filename,
          { onError: (m) => showToast(m, 'error') },
        );
      }
    } catch (e) {
      logger.error('월별 활동기록지 엑셀 저장 실패:', e);
      showToast('엑셀 저장 중 오류가 발생했습니다.', 'error');
    }
  };

  return (
    <PrintViewShell
      title="활동 기록지 미리보기"
      headerClassName="relative z-10"
      onClose={onClose}
      onExportExcel={handleExcelExport}
      headerExtras={sealImageDataUrl ? <SealToggle checked={includeSeal} onChange={setIncludeSeal} /> : undefined}
    >
      {isCity && cityReportData ? (
        <CityBody
          cityData={cityReportData}
          client={client}
          staffName={staffName}
          currentMonth={currentMonth}
          organizationName={organizationName}
          sealImageDataUrl={effectiveSeal}
        />
      ) : (<>
      <h1 className="text-center text-xl font-bold mb-4 tracking-tight">방과후활동서비스 월별 활동계획 및 기록지({format(currentMonth, 'yyyy년 MM월')})</h1>

      <NationalSummaryTable
        client={client}
        staffName={staffName}
        currentMonth={currentMonth}
        summary={reportData}
      />

      <table className="w-full border-collapse border text-center text-[10px] leading-relaxed">
        <colgroup>
          <col className="w-[3%]" />
          <col className="w-[3%]" />
          <col className="w-[7%]" />
          <col className="w-[22%]" />
          <col className="w-[22%]" />
          <col className="w-[23%]" />
          <col className="w-[5%]" />
          <col className="w-[5%]" />
          <col className="w-[5%]" />
          <col className="w-[5%]" />
        </colgroup>
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-black py-1">날짜</th>
            <th className="border border-black py-1">요일</th>
            <th className="border border-black py-1">서비스<br/>제공자</th>
            <th className="border border-black py-1">활동계획</th>
            <th className="border border-black py-1">활동기록</th>
            <th className="border border-black py-1">개별 특이사항</th>
            <th className="border border-black py-1">내부</th>
            <th className="border border-black py-1">외부</th>
            <th className="border border-black py-1">협력</th>
            <th className="border border-black py-1">송영</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r: ReportRow, i: number) => {
            return (
            <tr key={i} className={`h-[28px] ${r.hasIssue ? 'bg-[#ffebee]' : ''}`}>
              <td className="border border-black py-1 align-middle">{r.dayStr}</td>
              <td className="border border-black py-1 align-middle">{r.dayOfWeek}</td>
              <td className="border border-black py-1 align-middle">{r.provider}</td>
              <td className="border border-black text-left px-1.5 py-1 whitespace-pre-line align-middle">{r.planText}</td>
              <td className="border border-black text-left px-1.5 py-1 whitespace-pre-line align-middle">{r.recordText}</td>
              <td className="border border-black text-left px-1.5 py-1 whitespace-pre-line align-middle">{r.noteText}</td>
              <DailyHourCells row={r} />
            </tr>
            );
          })}
          <NationalTotalsRow labelColSpan={6} summary={reportData} />
        </tbody>
      </table>

      <PrintFooter
        textSizeClass="text-xs"
        confirmationText="(기관명)은 상기 기록지의 내용대로 서비스를 제공하였음을 확인합니다."
        organizationLabel={organizationName || '경기도지적발달장애인복지협회 파주시지부(파주시 발달장애청소년 방과후활동센터)'}
        clientName={client?.name}
        sealImageDataUrl={effectiveSeal}
        showPaperSpec
      />
      </>)}
    </PrintViewShell>
  );
}

interface CityBodyProps {
  cityData: CityReportData;
  client: Beneficiary;
  staffName: string;
  currentMonth: Date;
  organizationName?: string;
  sealImageDataUrl?: string;
}

function CityBody({ cityData, client, staffName, currentMonth, organizationName, sealImageDataUrl }: CityBodyProps) {
  const { rows, totals, programTime, transTime, totalActivityTime, totalPlannedTime, allottedHours, cityHours, reducedHoursReason } = cityData;
  const sumFund = sumFundOf(totals);
  const fmt = fmtHours;
  const pct = pctOf(totalActivityTime);

  return (
    <>
      <h1 className="text-center text-xl font-bold mb-3 tracking-tight">
        방과후활동서비스 월별 활동계획 및 기록지 ({format(currentMonth, 'M월')})
      </h1>

      <table className="w-full border-collapse border text-center text-[10px] mb-2">
        <colgroup>
          <col className="w-[10%]" />
          <col className="w-[10%]" />
          <col className="w-[8%]" />
          <col className="w-[11%]" />
          <col className="w-[3%]" />
          <col className="w-[5%]" />
          <col className="w-[21%]" />
          <col className="w-[10%]" />
          <col className="w-[7%]" />
          <col className="w-[7%]" />
          <col className="w-[8%]" />
        </colgroup>
        <tbody>
          <tr className="h-7">
            <th className="border border-black bg-gray-100">작성자</th>
            <td className="border border-black" colSpan={2}>{staffName}</td>
            <th className="border border-black bg-gray-100">작성일자</th>
            {/* 작성일자는 출력 시점(오늘)이 아니라 해당월의 마지막 날로 표기한다. */}
            <td className="border border-black" colSpan={2}>{format(endOfMonth(currentMonth), 'yyyy. MM. dd.')}</td>
            <td className="border border-black"></td>
            <th className="border border-black bg-gray-100">합계</th>
            <th className="border border-black bg-gray-100">국비</th>
            <th className="border border-black bg-gray-100">시비</th>
            <th className="border border-black bg-gray-100">비고</th>
          </tr>
          <tr className="h-7">
            <th className="border border-black bg-gray-100">수급자(성명)</th>
            <td className="border border-black" colSpan={2}>{client.name}</td>
            <th className="border border-black bg-gray-100">담당 제공인력</th>
            <td className="border border-black" colSpan={2}>{staffName}</td>
            <td className="border border-black text-left pl-1">전체프로그램 이용시간</td>
            <td className="border border-black font-bold">{fmt(sumFund('합계'))}</td>
            <td className="border border-black">{fmt(sumFund('국비'))}</td>
            <td className="border border-black">{fmt(sumFund('시비'))}</td>
            <td className="border border-black bg-gray-100">{pct(sumFund('시비'))}%</td>
          </tr>
          {/* 과거 html2canvas(PDF) 캡처는 rowSpan=2 셀 내용을 '첫 번째 행 높이'까지만 그리고 그 아래를 잘랐다.
              h-7(≈2줄)이면 국비 박스 3번째 줄('□ 월 176시간')이 잘렸으므로(#44 회귀), 이 첫 행을
              충분한 높이(h-16)로 키운다(네이티브 인쇄 전환 후에도 유지). align-top 과 함께 써야 내용이 위에 고정된다.
              화면 미리보기는 셀이 콘텐츠에 맞게 늘어나므로 동일하게 보인다. */}
          <tr className="h-16">
            <th className="border border-black bg-gray-100 align-top pt-1" rowSpan={2} style={{ minHeight: '52px' }}>수급시간</th>
            <td className="border border-black align-top leading-tight pt-1" rowSpan={2}>
              <div className="text-[9px]">국비</div>
              <div>{allottedHours === 132 ? '■' : '□'} 월 132시간</div>
              <div>{allottedHours === 176 ? '■' : '□'} 월 176시간</div>
            </td>
            <td className="border border-black align-top leading-tight pt-1" rowSpan={2}>
              <div className="text-[9px]">시비</div>
              <div>■ 월 {cityHours}시간</div>
            </td>
            <th className="border border-black bg-pink-100" colSpan={3} rowSpan={2}>총 활동시간<br/><span className="font-bold">{fmt(totalActivityTime)}</span></th>
            <td className="border border-black text-left pl-1">자체 내부 프로그램 이용시간</td>
            <td className="border border-black">{fmt(totals.내부.합계)}</td>
            <td className="border border-black">{fmt(totals.내부.국비)}</td>
            <td className="border border-black">{fmt(totals.내부.시비)}</td>
            <td className="border border-black bg-gray-100">{pct(totals.내부.합계)}%</td>
          </tr>
          <tr className="h-7">
            <td className="border border-black text-left pl-1">자체 외부 프로그램 이용시간</td>
            <td className="border border-black">{fmt(totals.외부.합계)}</td>
            <td className="border border-black">{fmt(totals.외부.국비)}</td>
            <td className="border border-black">{fmt(totals.외부.시비)}</td>
            <td className="border border-black bg-gray-100">{pct(totals.외부.합계)}%</td>
          </tr>
          <tr className="h-7">
            <th className="border border-black bg-gray-100">총 계획시간</th>
            <td className="border border-black" colSpan={2}>월 ( {Number.isInteger(totalPlannedTime) ? totalPlannedTime : totalPlannedTime.toFixed(1)} )시간</td>
            <th className="border border-black bg-pink-100">프로그램 시간</th>
            <th className="border border-black bg-pink-100" colSpan={2}>송영시간</th>
            <td className="border border-black text-left pl-1">협력기관 이용시간</td>
            <td className="border border-black">{fmt(totals.협력.합계)}</td>
            <td className="border border-black">{fmt(totals.협력.국비)}</td>
            <td className="border border-black">{fmt(totals.협력.시비)}</td>
            <td className="border border-black bg-gray-100">{pct(totals.협력.합계)}%</td>
          </tr>
          <tr className="h-7">
            <th className="border border-black bg-gray-100 text-[9px] leading-tight px-0.5">계획시간<br/>축소 사유</th>
            <td className="border border-black text-left px-1 whitespace-pre-wrap" colSpan={2}>{reducedHoursReason || ''}</td>
            <td className="border border-black bg-pink-50 font-bold">{fmt(programTime)}</td>
            <td className="border border-black bg-pink-50 font-bold" colSpan={2}>{fmt(transTime)}</td>
            <td className="border border-black text-left pl-1">송영서비스 이용시간</td>
            <td className="border border-black">{fmt(totals.송영.합계)}</td>
            <td className="border border-black">{fmt(totals.송영.국비)}</td>
            <td className="border border-black">{fmt(totals.송영.시비)}</td>
            <td className="border border-black bg-gray-100">{pct(totals.송영.합계)}%</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse border text-center text-[9px] leading-snug">
        <colgroup>
          <col className="w-[3%]" />
          <col className="w-[3%]" />
          <col className="w-[6%]" />
          <col className="w-[3%]" />
          <col className="w-[4%]" />
          <col className="w-[5%]" />
          <col className="w-[5%]" />
          <col className="w-[13%]" />
          <col className="w-[3%]" />
          <col className="w-[4%]" />
          <col className="w-[5%]" />
          <col className="w-[5%]" />
          <col className="w-[13%]" />
          <col className="w-[10%]" />
          <col className="w-[4%]" />
          <col className="w-[4%]" />
          <col className="w-[4%]" />
          <col className="w-[4%]" />
          <col className="w-[5%]" />
        </colgroup>
        <thead>
          <tr className="bg-blue-50 h-9">
            <th className="border border-black py-1" rowSpan={2}>날짜</th>
            <th className="border border-black py-1" rowSpan={2}>요일</th>
            <th className="border border-black py-1" rowSpan={2}>서비스<br/>제공자</th>
            <th className="border border-black py-1" colSpan={5}>활동계획</th>
            <th className="border border-black py-1" colSpan={5}>활동기록</th>
            <th className="border border-black py-1" rowSpan={2}>개별 특이사항</th>
            <th className="border border-black py-1" rowSpan={2}>내부</th>
            <th className="border border-black py-1" rowSpan={2}>외부</th>
            <th className="border border-black py-1" rowSpan={2}>협력</th>
            <th className="border border-black py-1" rowSpan={2}>송영</th>
            <th className="border border-black py-1" rowSpan={2}>합계</th>
          </tr>
          <tr className="bg-blue-50 h-8">
            <CitySlotHeaderCells />
            <CitySlotHeaderCells />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const len = Math.max(1, r.planSlots.length, r.recordSlots.length);
            const daySum = r.recordSlots.reduce((s, x) => s + x.hours, 0);
            // rowSpan 대신 매 행에 셀을 두고 내부 가로선만 숨겨 '병합'처럼 보이게 한다(dc-* + PrintViewShell CSS).
            // 과거 html2canvas 가 rowSpan 행높이를 틀리게 잡아 줄바꿈된 프로그램명을 PDF에서 잘라먹던 버그 회피(네이티브 인쇄 전환 후에도 유지).
            const mid = Math.floor((len - 1) / 2);
            const dc = (j: number) => (len === 1 ? '' : j === 0 ? 'dc-top' : j === len - 1 ? 'dc-bot' : 'dc-mid');
            return Array.from({ length: len }).map((_, j) => {
              const p = r.planSlots[j];
              const rec = r.recordSlots[j];
              return (
                <tr key={`${i}-${j}`} className={`h-[31px] ${r.hasIssue ? 'bg-[#ffebee]' : ''}`}>
                  <td className={`border border-black align-middle ${dc(j)}`}>{j === mid ? r.dayStr : ''}</td>
                  <td className={`border border-black align-middle ${dc(j)}`}>{j === mid ? r.dayOfWeek : ''}</td>
                  <td className={`border border-black align-middle ${dc(j)}`}>{j === mid ? r.provider : ''}</td>
                  <CitySlotCells slot={p} />
                  <CitySlotCells slot={rec} />
                  <td className={`border border-black align-middle text-left px-1 whitespace-pre-wrap ${dc(j)}`}>{j === 0 ? r.noteText : ''}</td>
                  <CityCategoryHourCells slot={rec} />
                  <td className={`border border-black align-middle font-bold ${dc(j)}`}>{j === mid ? (daySum > 0 ? fmt(daySum) : '') : ''}</td>
                </tr>
              );
            });
          })}
          <CityTotalsRow labelColSpan={14} totals={totals} totalActivityTime={totalActivityTime} />
        </tbody>
      </table>

      <PrintFooter
        textSizeClass="text-[10px]"
        confirmationText="(기관명)은 상기 기록지의 내용대로 서비스를 제공하였음을 확인합니다."
        organizationLabel={organizationName || ''}
        clientName={client?.name}
        sealImageDataUrl={sealImageDataUrl}
      />
    </>
  );
}
