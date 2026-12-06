/**
 * AttendanceMonitor — 출결 모니터링 영역 (미등원/결석 알림 + 특이사항)
 * AdminDashboard에서 분리된 서브컴포넌트
 */
import type { ActivityRecord } from '../../../types/activityRecord';
import type { Beneficiary } from '../../../types/beneficiary';

interface AttendanceMonitorProps {
    confirmedAbsentRecords: ActivityRecord[];
    absentBeneficiaries: Beneficiary[];
    isPast10AM: boolean;
    specialRecords: ActivityRecord[];
}

export default function AttendanceMonitor({
    confirmedAbsentRecords,
    absentBeneficiaries,
    isPast10AM,
    specialRecords,
}: AttendanceMonitorProps) {
    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 미등원/결석 의심 */}
            <div>
                <h2 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-4 flex items-center gap-2">
                    <span>미등원/결석 알림</span>
                    <span className="text-xs font-normal text-surface-500">(오늘 기준)</span>
                </h2>
                <div className="glass-card overflow-hidden">
                    {(confirmedAbsentRecords.length > 0 || (isPast10AM && absentBeneficiaries.length > 0)) ? (
                        <div className="max-h-[250px] overflow-y-auto">
                            {/* 확정 결석 (직원이 결석 등록 — 사유 포함) */}
                            {confirmedAbsentRecords.length > 0 && (
                                <div className="divide-y divide-surface-100 dark:divide-surface-800">
                                    {confirmedAbsentRecords.map(rec => (
                                        <div key={rec.id} className="p-3 flex items-center justify-between gap-3">
                                            <div className="min-w-0">
                                                <span className="font-medium text-surface-900 dark:text-surface-100">{rec.beneficiaryName}</span>
                                                {rec.specialNote && (
                                                    <p className="text-xs text-surface-500 dark:text-surface-400 line-clamp-1 mt-0.5">{rec.specialNote}</p>
                                                )}
                                            </div>
                                            <span className="shrink-0 text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                                                결석
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {/* 미등원 의심 (등원·결석 기록 모두 없음) */}
                            {isPast10AM && absentBeneficiaries.length > 0 && (
                                <div className="divide-y divide-surface-100 dark:divide-surface-800 border-t border-surface-100 dark:border-surface-800">
                                    {absentBeneficiaries.map(b => (
                                        <div key={b.id} className="p-3 flex items-center justify-between">
                                            <span className="font-medium text-surface-900 dark:text-surface-100">{b.name}</span>
                                            <span className="text-xs text-rose-500 font-medium flex items-center gap-1">
                                                <div className="w-1.5 h-1.5 rounded-full bg-rose-500"></div> 등원 지연
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="p-6 text-center">
                            <p className="text-surface-500 dark:text-surface-400 text-sm">
                                {!isPast10AM ? "오전 10시 이후부터 미등원 알림이 표시됩니다." : "모든 이용자가 등원했습니다."}
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {/* 특이사항 */}
            <div>
                <h2 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-4 flex items-center gap-2">
                    <span>오늘의 특이사항</span>
                    {specialRecords.length > 0 && <span className="bg-rose-100 text-rose-700 text-xs px-2 py-0.5 rounded-full">{specialRecords.length}건</span>}
                </h2>
                <div className="glass-card overflow-hidden">
                    {specialRecords.length > 0 ? (
                        <div className="divide-y divide-surface-100 dark:divide-surface-800 max-h-[250px] overflow-y-auto">
                            {specialRecords.map(record => (
                                <div key={record.id} className="p-3">
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="font-bold text-surface-900 dark:text-surface-100">{record.beneficiaryName}</span>
                                        {record.bodyTemp && parseFloat(record.bodyTemp) >= 37.5 && (
                                            <span className="text-xs bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded font-medium">발열({record.bodyTemp}도)</span>
                                        )}
                                    </div>
                                    <p className="text-sm text-surface-600 dark:text-surface-300">{record.specialNote || record.supportContent}</p>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="p-6 text-center">
                            <p className="text-surface-500 dark:text-surface-400 text-sm">보고된 특이사항이 없습니다.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
