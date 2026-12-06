/**
 * ScheduleSettingsManager — 기관 활동계획 기본 설정 UI
 * - 주말/공휴일 제외 설정 이력
 *
 * 각 섹션은 ScheduleSettings/ 하위 컴포넌트로 분리하고, 여기서는 훅 연결과
 * 통합 로딩 표시, 섹션들의 조합만 담당한다.
 *
 * 시비(시 추가급여) 기본시간·그룹형태 단가 섹션은 2026-07 제거됐다 — 방과후활동서비스에는
 * 시비 제도가 없다. 계산·저장 코드는 남아 있지만 설정 진입점이 없어 동작하지 않는다.
 * (배경: .agent/rules/do-not-reintroduce.md)
 */
import useScheduleSettings from '../../hooks/useScheduleSettings';
import ScheduleExclusionSection from './ScheduleSettings/ScheduleExclusionSection';

export default function ScheduleSettingsManager() {
    const {
        settings: scheduleSettings,
        loading: scheduleLoading,
        saving: scheduleSaving,
        handleAdd: handleScheduleAdd,
        handleUpdate: handleScheduleUpdate,
        handleDelete: handleScheduleDelete,
    } = useScheduleSettings();

    if (scheduleLoading) {
        return (
            <div className="glass-card p-6 mb-6">
                <div className="flex items-center gap-2 text-surface-400 text-sm">
                    <div className="w-4 h-4 spinner" />
                    <span>설정 불러오는 중...</span>
                </div>
            </div>
        );
    }

    return (
        <div className="glass-card p-6 mb-6">
            <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100 mb-1">활동계획 기본 설정</h2>
            <p className="text-xs text-surface-400 mb-6">
                활동계획 일괄 생성 시 적용될 설정 이력을 월 단위로 관리합니다.
            </p>

            <ScheduleExclusionSection
                settings={scheduleSettings}
                saving={scheduleSaving}
                onAdd={handleScheduleAdd}
                onUpdate={handleScheduleUpdate}
                onDelete={handleScheduleDelete}
            />
        </div>
    );
}
