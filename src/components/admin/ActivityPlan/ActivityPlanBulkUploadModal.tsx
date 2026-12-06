import { useState, useMemo } from 'react';
import { useAuth } from '../../../hooks/useAuth';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { Download } from 'lucide-react';
import { uploadExcelActivityPlansBatch } from '../../../lib/firestore/activityPlans';
import type { ActivityPlan, TimeSlot } from '../../../types/activityPlan';
import { parseActivityPlanBulkUploadRows, type ActivityPlanBulkUploadRow } from '../../../lib/activityPlanBulkUpload';
import { buildFanoutPlans } from '../../../lib/activityPlanDirectInputFanout';
import type { DailyPlanTemplate } from '../../../types/dailyPlanTemplate';
import type { ClassMatching } from '../../../types/classMatching';
import type { BeneficiaryMonthlyActivity } from '../../../types/beneficiaryMonthlyActivity';
import toast from '../../../lib/toast';
import { logger } from '../../../lib/logger';
import { DEFAULT_TIME_SLOTS } from '../../../lib/constants';
import BulkUploadShell, {
  BulkUploadStep,
  BulkUploadStepDivider,
  BulkUploadDateRange,
  BulkUploadDropzone,
  BulkUploadErrorList,
} from '../common/BulkUploadShell';
import { useBulkUploadFile, readFirstSheetRows } from '../common/useBulkUploadFile';

interface ActivityPlanBulkUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  allGroups: string[];
  programs: string[];
  orgSettings: {
    excludeWeekends: boolean;
    excludeHolidays: boolean;
  };
  holidays: Record<string, string>;
  REQUIRED_SLOTS: string[];
  plans: ActivityPlan[];
  classMatchings: ClassMatching[];
  beneficiaryActivities: BeneficiaryMonthlyActivity[];
  dailyPlanTemplatesData: DailyPlanTemplate[];
}

/** 선택된 반들에 사용되는 하루 계획틀 이름 목록 + "(기본)" 필요 여부 반환 */
function getTemplateLabelsForGroups(
  selectedGroups: string[],
  classMatchings: ClassMatching[],
  beneficiaryActivities: BeneficiaryMonthlyActivity[],
  dailyPlanTemplatesData: DailyPlanTemplate[],
): { templateLabels: string[]; groupTemplateMap: Record<string, string[]> } {
  const groupTemplateMap: Record<string, string[]> = {};

  for (const group of selectedGroups) {
    const members = classMatchings.filter(m => m.group === group);
    const labelSet = new Set<string>();
    let hasUnassigned = false;

    for (const m of members) {
      const act = beneficiaryActivities.find(a => a.beneficiaryId === m.beneficiaryId);
      if (act?.dailyPlanTemplateId) {
        const tmpl = dailyPlanTemplatesData.find(t => t.id === act.dailyPlanTemplateId);
        if (tmpl) labelSet.add(tmpl.label);
      } else {
        hasUnassigned = true;
      }
    }

    const labels = Array.from(labelSet);
    if (hasUnassigned || labels.length === 0) {
      labels.push('(기본)');
    }
    groupTemplateMap[group] = labels;
  }

  const allLabels = new Set<string>();
  Object.values(groupTemplateMap).forEach(labels => labels.forEach(l => allLabels.add(l)));

  return { templateLabels: Array.from(allLabels), groupTemplateMap };
}

export default function ActivityPlanBulkUploadModal({
  isOpen,
  onClose,
  onSuccess,
  allGroups,
  programs,
  orgSettings,
  holidays,
  REQUIRED_SLOTS,
  plans,
  classMatchings,
  beneficiaryActivities,
  dailyPlanTemplatesData,
}: ActivityPlanBulkUploadModalProps) {
  const { userData } = useAuth();

  const {
    selectedFile, setSelectedFile,
    uploadErrors, setUploadErrors,
    loading, setLoading,
    fileInputRef, handleFileSelect, resetFile,
  } = useBulkUploadFile();
  const [excelStartDate, setExcelStartDate] = useState(format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [excelEndDate, setExcelEndDate] = useState(format(endOfMonth(new Date()), 'yyyy-MM-dd'));
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);

  // 선택된 반에서 사용 중인 하루 계획틀 파생
  const { templateLabels, groupTemplateMap } = useMemo(() => {
    if (selectedGroups.length === 0) return { templateLabels: [], groupTemplateMap: {} };
    return getTemplateLabelsForGroups(
      selectedGroups, classMatchings, beneficiaryActivities, dailyPlanTemplatesData
    );
  }, [selectedGroups, classMatchings, beneficiaryActivities, dailyPlanTemplatesData]);

  // 전체 선택 토글
  const allSelected = selectedGroups.length === allGroups.length && allGroups.length > 0;
  const toggleSelectAll = () => {
    setSelectedGroups(allSelected ? [] : [...allGroups]);
  };
  const toggleGroup = (group: string) => {
    setSelectedGroups(prev =>
      prev.includes(group) ? prev.filter(g => g !== group) : [...prev, group]
    );
  };

  // 하루 계획틀 label → id 매핑 테이블
  const templateLabelToIdMap = useMemo(() => {
    const map: Record<string, string> = {};
    dailyPlanTemplatesData.forEach(t => { map[t.label] = t.id; });
    return map;
  }, [dailyPlanTemplatesData]);

  const handleClose = () => {
    onClose();
    setSelectedFile(null);
    setUploadErrors([]);
  };

  const handleExcelUpload = async () => {
    if (!selectedFile || !userData?.organizationId || !userData?.id) return;
    try {
      setLoading(true);
      setUploadErrors([]);
      const rawData = await readFirstSheetRows<ActivityPlanBulkUploadRow>(selectedFile);

      // 헤더 검증: 5열 구조 확인
      const firstRow: ActivityPlanBulkUploadRow | undefined = rawData[0];
      if (firstRow && !('하루계획틀' in firstRow)) {
        setUploadErrors([
          '이전 버전의 양식입니다. "하루계획틀" 열이 없습니다.',
          '새 양식을 다운로드하여 다시 작성해주세요.',
        ]);
        return;
      }

      const { newPlans, errors } = parseActivityPlanBulkUploadRows(
        rawData,
        templateLabelToIdMap,
      );

      if (errors.length > 0) {
        setUploadErrors(errors);
        return;
      }

      if (newPlans.length === 0) {
        toast.error('유효한 데이터가 없습니다. 엑셀 양식을 확인해주세요.');
        return;
      }

      // 2. 파싱된 newPlans를 buildFanoutPlans 입력 형태로 가공하여 fan-out 적용
      const fanoutInput = newPlans.map(p => ({
        date: p.date,
        group: p.group || '',
        timeSlot: p.timeSlot as TimeSlot,
        program: p.program?.trim() || '',
        templateId: p.dailyPlanTemplateLabel ? templateLabelToIdMap[p.dailyPlanTemplateLabel] : undefined,
      }));

      const plansToUpload = buildFanoutPlans(
        fanoutInput,
        classMatchings,
        beneficiaryActivities
      );

      if (plansToUpload.length === 0) {
        toast.error('업로드할 이용자 일정이 없습니다. 반에 배정된 이용자가 있는지 확인해주세요.');
        return;
      }

      await uploadExcelActivityPlansBatch(userData.organizationId, userData.id, plansToUpload);
      toast.success(`${plansToUpload.length}건의 일정이 업로드되었습니다.`);
      onClose();
      resetFile();
      onSuccess();
    } catch (err) {
      logger.error(err);
        toast.error('엑셀 업로드에 실패했습니다. 양식을 확인해주세요.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <BulkUploadShell
      isOpen={isOpen}
      title="활동계획 엑셀 일괄 업로드"
      onClose={handleClose}
      onUpload={handleExcelUpload}
      selectedFile={selectedFile}
      loading={loading}
      uploadErrors={uploadErrors}
    >
          {/* Step 1: 반 선택 */}
          <BulkUploadStep number={1} title="반 선택">
              <p className="text-sm text-surface-500 dark:text-surface-400">양식에 포함할 반을 선택하세요. 선택한 반에서 사용 중인 하루 계획틀의 시간대로 양식이 생성됩니다.</p>

              <div className="bg-surface-50 dark:bg-surface-800/50 p-3 rounded-lg border border-surface-200 dark:border-surface-700">
                {/* 전체 선택 */}
                <label className="flex items-center gap-2 pb-2 mb-2 border-b border-surface-200 dark:border-surface-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded border-surface-300 dark:border-surface-600 text-primary-600 focus:ring-primary-500"
                  />
                  <span className="text-sm font-medium text-surface-700 dark:text-surface-300">전체 선택</span>
                </label>
                {/* 개별 반 체크박스 */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {allGroups.map(group => (
                    <label key={group} className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-surface-100 dark:hover:bg-surface-700/50 cursor-pointer transition-colors">
                      <input
                        type="checkbox"
                        checked={selectedGroups.includes(group)}
                        onChange={() => toggleGroup(group)}
                        className="w-4 h-4 rounded border-surface-300 dark:border-surface-600 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="text-sm text-surface-700 dark:text-surface-300">{group}</span>
                    </label>
                  ))}
                </div>
                {/* 선택된 계획틀 안내 */}
                {selectedGroups.length > 0 && templateLabels.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-surface-200 dark:border-surface-700">
                    <p className="text-xs text-surface-500 dark:text-surface-400">
                      사용 중인 계획틀: {templateLabels.map((label, i) => (
                        <span key={label}>
                          <code className="bg-surface-100 dark:bg-surface-800 px-1 rounded text-primary-600 dark:text-primary-400">{label}</code>
                          {i < templateLabels.length - 1 && ', '}
                        </span>
                      ))}
                    </p>
                  </div>
                )}
              </div>
          </BulkUploadStep>

          <BulkUploadStepDivider />

          {/* Step 2: 기간 선택 + 양식 다운로드 */}
          <BulkUploadStep number={2} title="엑셀 양식 다운로드 (자동 생성)" dimmed={selectedGroups.length === 0}>
              <p className="text-sm text-surface-500 dark:text-surface-400">기간을 지정하면 해당 날짜별, 반별, 계획틀별, 시간대별 행이 미리 생성된 양식을 받을 수 있습니다.</p>

              <div className="bg-surface-50 dark:bg-surface-800/50 p-3 rounded-lg border border-surface-200 dark:border-surface-700 space-y-3 mt-2">
                <div className="flex flex-col gap-3">
                  <BulkUploadDateRange
                    startDate={excelStartDate}
                    endDate={excelEndDate}
                    onStartDateChange={setExcelStartDate}
                    onEndDateChange={setExcelEndDate}
                  />
                </div>
              </div>

              <button
                onClick={async () => {
                  const { downloadActivityPlanTemplateExcel } = await import('../../../lib/excel/activityPlan');
                  downloadActivityPlanTemplateExcel('활동계획_업로드양식', {
                    groups: selectedGroups,
                    programs: programs,
                    startDate: new Date(excelStartDate),
                    endDate: new Date(excelEndDate),
                    excludeWeekends: orgSettings.excludeWeekends,
                    excludeHolidays: orgSettings.excludeHolidays,
                    holidays: holidays,
                    timeSlots: REQUIRED_SLOTS.length > 0 ? REQUIRED_SLOTS : undefined,
                    existingPlans: plans as unknown as { date: string; group: string; timeSlot: string; program?: string; [key: string]: unknown }[],
                    dailyPlanTemplates: dailyPlanTemplatesData,
                    groupTemplateMap: groupTemplateMap,
                  });
                }}
                disabled={selectedGroups.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 disabled:bg-surface-300 disabled:dark:bg-surface-700 text-white text-sm font-medium transition-colors shadow-sm mt-2"
              >
                <Download className="w-4 h-4" />
                기간 지정 양식 받기
              </button>
          </BulkUploadStep>

          <BulkUploadStepDivider />

          {/* Step 3: 안내 사항 */}
          <BulkUploadStep number={3} title="안내 사항">
              <p className="text-sm text-surface-500 dark:text-surface-400">각 열을 아래 형식에 맞게 작성하세요. <span className="font-medium text-surface-700 dark:text-surface-300">모든 항목은 필수입니다.</span></p>
              <div className="overflow-x-auto rounded-lg border border-surface-200 dark:border-surface-700">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-surface-50 dark:bg-surface-800">
                      {['날짜', '배정반', '하루계획틀', '오전/오후', '프로그램'].map(h => (
                        <th key={h} className="px-3 py-2 text-left font-semibold text-surface-600 dark:text-surface-300 border-b border-surface-200 dark:border-surface-700">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="text-surface-500 dark:text-surface-400">
                      <td className="px-3 py-2">2024-05-01</td>
                      <td className="px-3 py-2">A</td>
                      <td className="px-3 py-2">기본형</td>
                      <td className="px-3 py-2">오전</td>
                      <td className="px-3 py-2">미술교실</td>
                    </tr>
                    <tr className="text-surface-400 dark:text-surface-500 bg-surface-50/50 dark:bg-surface-800/30">
                      <td className="px-3 py-2">2024-05-01</td>
                      <td className="px-3 py-2">B</td>
                      <td className="px-3 py-2">(기본)</td>
                      <td className="px-3 py-2">점심</td>
                      <td className="px-3 py-2">점심식사</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-surface-400">오전/오후 가능 값: {(REQUIRED_SLOTS.length > 0 ? REQUIRED_SLOTS : DEFAULT_TIME_SLOTS).map((slot, i, arr) => (
                <span key={slot}>
                  <code className="bg-surface-100 dark:bg-surface-800 px-1 rounded">{slot}</code>
                  {i < arr.length - 1 && ', '}
                </span>
              ))}</p>
              <p className="text-xs text-amber-600 dark:text-amber-400">※ 필수 항목 누락 시 해당 줄은 무시됩니다.</p>
              <p className="text-xs text-amber-600 dark:text-amber-400">※ 하루계획틀 이름이 실제 등록된 이름과 다르면 업로드가 차단됩니다.</p>
          </BulkUploadStep>

          <BulkUploadStepDivider />

          {/* Step 4: 엑셀 업로드 */}
          <BulkUploadStep number={4} title="작성된 엑셀 업로드">
              <BulkUploadDropzone
                selectedFile={selectedFile}
                fileInputRef={fileInputRef}
                onFileSelect={handleFileSelect}
              />

              {/* 업로드 오류 표시 */}
              <BulkUploadErrorList errors={uploadErrors} />
          </BulkUploadStep>
    </BulkUploadShell>
  );
}
