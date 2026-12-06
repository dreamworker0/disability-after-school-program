import { useState, useMemo } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useAnalyticsDashboard } from '../../hooks/useAnalyticsDashboard';

// ─── 유틸리티 ─────────────────────────────────────────────────────────────────

function getYearMonth() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// ─── 요약 카드 ────────────────────────────────────────────────────────────────

interface StatCardProps {
    label: string;
    value: string;
    sub?: string;
    accentClass: string;
    borderClass: string;
    icon: React.ReactNode;
}

function StatCard({ label, value, sub, accentClass, borderClass, icon }: StatCardProps) {
    return (
        <div className={`glass-card p-5 border-t-4 ${borderClass} flex flex-col gap-3`}>
            <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-surface-500 uppercase tracking-wide">{label}</p>
                <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${accentClass} opacity-80`}>
                    {icon}
                </span>
            </div>
            <div>
                <p className={`text-3xl font-bold ${accentClass}`}>{value}</p>
                {sub && <p className="text-xs text-surface-400 mt-1">{sub}</p>}
            </div>
        </div>
    );
}


// ─── 섹션 헤더 ────────────────────────────────────────────────────────────────

function SectionTitle({ children, sub }: { children: React.ReactNode; sub?: string }) {
    return (
        <div className="flex flex-col gap-0.5 mb-4">
            <h2 className="text-sm font-bold text-surface-700 dark:text-surface-200 uppercase tracking-wide">{children}</h2>
            {sub && <p className="text-xs text-surface-400">{sub}</p>}
        </div>
    );
}

// ─── 메인 컴포넌트 ────────────────────────────────────────────────────────────

export default function AnalyticsDashboard() {
    const { userData } = useAuth();
    const orgId = userData?.organizationId ?? '';
    const [yearMonth, setYearMonth] = useState(getYearMonth());

    const { loading, error, monthStats, beneficiarySettlement, paymentTiers, paymentTiersDefaulted, refetch } =
        useAnalyticsDashboard(orgId, yearMonth);

    // 당사자별 누적 결제의 월 합계 (요약 카드용)
    const settlementTotals = useMemo(() => {
        const hours = beneficiarySettlement.reduce((s, b) => s + b.convertedHours, 0);
        const amount = beneficiarySettlement.reduce((s, b) => s + b.totalAmount, 0);
        return { hours: Math.round(hours * 10) / 10, amount };
    }, [beneficiarySettlement]);

    const monthLabel = yearMonth.split('-')[1];

    return (
        <div className="w-full mx-auto animate-fade-in pb-16 space-y-8">

            {/* ── 헤더 ───────────────────────────────────────────────────── */}
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-xl font-bold text-surface-900 dark:text-surface-100">활동 분석 통계</h1>
                    <p className="text-xs text-surface-400 mt-0.5">월별 활동기록 현황을 분석합니다</p>
                </div>
                <input
                    type="month"
                    value={yearMonth}
                    onChange={(e) => setYearMonth(e.target.value)}
                    className="input w-auto dark:[color-scheme:dark]"
                    aria-label="분석 기준 월 선택"
                />
            </div>

            {loading ? (
                <div className="flex justify-center py-32">
                    <div className="w-8 h-8 spinner" />
                </div>
            ) : error ? (
                // 로드 실패 — '데이터 없음'으로 오표시하지 않고 재시도를 유도한다.
                <div
                    role="alert"
                    className="glass-card p-8 flex flex-col items-center gap-4 text-center"
                >
                    <p className="text-sm text-red-600 dark:text-red-300">
                        통계 데이터를 불러오지 못했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.
                    </p>
                    <button
                        type="button"
                        onClick={() => refetch()}
                        aria-label="통계 데이터 다시 불러오기"
                        className="btn-secondary"
                    >
                        다시 시도
                    </button>
                </div>
            ) : (
                <>
                    {/* ── 요약 카드 ────────────────────────────────────── */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <StatCard
                            label="총 기록된 활동 시간"
                            value={`${monthStats.activityHours.toLocaleString()}h`}
                            sub="일지 기록 기준"
                            borderClass="border-emerald-500"
                            accentClass="text-emerald-500 dark:text-emerald-400 bg-emerald-500/10"
                            icon={
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25zM6.75 12h.008v.008H6.75V12zm0 3h.008v.008H6.75V15zm0 3h.008v.008H6.75V18z" />
                                </svg>
                            }
                        />
                        <StatCard
                            label="총 결제 환산시간"
                            value={`${settlementTotals.hours.toLocaleString()}h`}
                            sub="바우처 결제 기준"
                            borderClass="border-sky-500"
                            accentClass="text-sky-500 dark:text-sky-400 bg-sky-500/10"
                            icon={
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                            }
                        />
                        <StatCard
                            label="총 결제 금액"
                            value={`₩${settlementTotals.amount.toLocaleString()}`}
                            sub="바우처 결제 기준"
                            borderClass="border-violet-500"
                            accentClass="text-violet-500 dark:text-violet-400 bg-violet-500/10"
                            icon={
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" />
                                </svg>
                            }
                        />
                    </div>

                    {/* ── 당사자별 누적 현황 (바우처 결제 기준) ─────────────── */}
                    <div className="glass-card p-6">
                        <SectionTitle sub={`${monthLabel}월 바우처 결제 기준 · 당사자별 누적`}>
                            👤 당사자별 누적 현황
                        </SectionTitle>
                        {beneficiarySettlement.length === 0 ? (
                            <p className="text-sm text-surface-400 py-8 text-center">
                                해당 월의 바우처 결제 데이터가 없습니다. (바우처 결제 → 업로드 후 표시됩니다)
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                {paymentTiers.length > 0 && (
                                    <p className="text-xs text-surface-400 mb-2">
                                        기준시간(총 수급시간) 대비 결제율 단계 달성 여부입니다.
                                        {paymentTiersDefaulted && (
                                            <span className="ml-1 text-surface-400">(설정된 기준이 없어 기본 80% 적용)</span>
                                        )}
                                        <span className="inline-flex items-center gap-1 ml-2"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block" />달성</span>
                                        <span className="inline-flex items-center gap-1 ml-2"><span className="w-2.5 h-2.5 rounded-sm bg-red-400 inline-block" />미달</span>
                                    </p>
                                )}
                                <table className="w-full text-sm" aria-label="당사자별 누적 환산시간 및 인정결제 기준 달성">
                                    <thead>
                                        <tr className="border-b border-surface-200 dark:border-surface-700 text-surface-500">
                                            <th scope="col" className="text-left font-semibold py-2 px-3">당사자명</th>
                                            {paymentTiers.length > 0 && (
                                                <th scope="col" className="text-right font-semibold py-2 px-3">기준시간</th>
                                            )}
                                            <th scope="col" className="text-right font-semibold py-2 px-3">결제 환산시간</th>
                                            {paymentTiers.length > 0 && (
                                                <th scope="col" className="text-right font-semibold py-2 px-3 whitespace-nowrap">인정결제 추가 필요시간</th>
                                            )}
                                            {paymentTiers.map((t, i) => (
                                                <th key={i} scope="col" className="text-center font-semibold py-2 px-3 whitespace-nowrap">
                                                    {t.label ? `${t.label} ` : ''}{t.ratio}%
                                                </th>
                                            ))}
                                            <th scope="col" className="text-right font-semibold py-2 px-3">누적 총금액</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {beneficiarySettlement.map(b => (
                                            <tr
                                                key={b.beneficiaryName}
                                                className="border-b border-surface-100 dark:border-surface-800 hover:bg-surface-50 dark:hover:bg-surface-800/50"
                                            >
                                                <td className="py-2 px-3 text-surface-800 dark:text-surface-100">{b.beneficiaryName}</td>
                                                {paymentTiers.length > 0 && (
                                                    <td className="py-2 px-3 text-right tabular-nums text-surface-500 dark:text-surface-400">
                                                        {b.allottedHours != null ? `${b.allottedHours.toLocaleString()}h` : '—'}
                                                    </td>
                                                )}
                                                <td className="py-2 px-3 text-right tabular-nums text-surface-700 dark:text-surface-200">
                                                    {b.convertedHours.toLocaleString()}h
                                                </td>
                                                {paymentTiers.length > 0 && (() => {
                                                    if (b.allottedHours == null) {
                                                        return <td className="py-2 px-3 text-right text-surface-300 dark:text-surface-600">—</td>;
                                                    }
                                                    // 인정결제를 여는 기준(가장 낮은 비율, 보통 80%).
                                                    const baseTarget = b.allottedHours * paymentTiers[0].ratio / 100;
                                                    // 단계 ✓/✗ 와 동일한 허용오차(1/120h)로 달성 판정.
                                                    const met = b.convertedHours + 1 / 120 >= baseTarget;
                                                    return (
                                                        <td className="py-2 px-3 text-right tabular-nums font-medium">
                                                            {met
                                                                ? <span className="text-surface-400">-</span>
                                                                : <span className="text-red-600 dark:text-red-300">{(baseTarget - b.convertedHours).toFixed(1)}h</span>}
                                                        </td>
                                                    );
                                                })()}
                                                {paymentTiers.map((t, i) => {
                                                    if (b.allottedHours == null) {
                                                        return <td key={i} className="py-2 px-3 text-center text-surface-300 dark:text-surface-600">—</td>;
                                                    }
                                                    const target = b.allottedHours * t.ratio / 100;
                                                    // 30초(1/120h) 허용오차 — 비십진 분수 누적 오차로 인한 거짓 미달 방지.
                                                    const met = b.convertedHours + 1 / 120 >= target;
                                                    return (
                                                        <td
                                                            key={i}
                                                            className={`py-2 px-3 text-center tabular-nums font-medium ${
                                                                met
                                                                    ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20'
                                                                    : 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/20'
                                                            }`}
                                                            title={`기준 ${target.toFixed(1)}h · 결제 ${b.convertedHours.toLocaleString()}h`}
                                                        >
                                                            {met ? '✓' : '✗'} {target.toFixed(1)}h
                                                        </td>
                                                    );
                                                })}
                                                <td className="py-2 px-3 text-right tabular-nums font-medium text-surface-800 dark:text-surface-100">
                                                    ₩{b.totalAmount.toLocaleString()}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr className="border-t-2 border-surface-300 dark:border-surface-600 font-bold text-surface-900 dark:text-surface-50">
                                            <td className="py-2 px-3">합계</td>
                                            {paymentTiers.length > 0 && <td className="py-2 px-3" />}
                                            <td className="py-2 px-3 text-right tabular-nums">{settlementTotals.hours.toLocaleString()}h</td>
                                            {paymentTiers.length > 0 && <td className="py-2 px-3" />}
                                            {paymentTiers.map((_, i) => <td key={i} className="py-2 px-3" />)}
                                            <td className="py-2 px-3 text-right tabular-nums">₩{settlementTotals.amount.toLocaleString()}</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        )}
                    </div>

                </>
            )}
        </div>
    );
}
