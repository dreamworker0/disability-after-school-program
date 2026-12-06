/**
 * PaymentThresholdManager — 기관 인정결제 기준(결제율 임계) 설정 UI
 * effectiveFrom 기반 이력으로 단계별 기준 비율을 월 단위 관리한다.
 * 훅 연결과 로딩 표시만 담당하고, 표현은 PaymentThresholdSection 에 위임한다.
 */
import usePaymentThresholdSettings from '../../hooks/usePaymentThresholdSettings';
import PaymentThresholdSection from './ScheduleSettings/PaymentThresholdSection';

export default function PaymentThresholdManager() {
    const {
        settings,
        loading,
        saving,
        handleAdd,
        handleUpdate,
        handleDelete,
    } = usePaymentThresholdSettings();

    if (loading) {
        return (
            <div className="glass-card p-6 mb-6">
                <div className="flex items-center gap-2 text-surface-400 text-sm">
                    <div className="w-4 h-4 spinner" />
                    <span>인정결제 기준 불러오는 중...</span>
                </div>
            </div>
        );
    }

    return (
        <div className="glass-card p-6 mb-6">
            <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100 mb-1">인정결제 기준 설정</h2>
            <p className="text-xs text-surface-400 mb-6">
                바우처 결제율 기준(인정결제 가능 조건)을 월 단위 이력으로 관리합니다.
            </p>

            <PaymentThresholdSection
                settings={settings}
                saving={saving}
                onAdd={handleAdd}
                onUpdate={handleUpdate}
                onDelete={handleDelete}
            />
        </div>
    );
}
