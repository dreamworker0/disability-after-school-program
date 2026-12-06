/**
 * LandingPage — 서비스 소개 (비로그인 첫 화면)
 */
import { lazy, Suspense, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useForceLightMode from '../../hooks/useForceLightMode';
import SEOHead from '../common/SEOHead';
import PublicNav from '../common/PublicNav';
// 문의 모달은 firebase/functions 를 싣는다 — 랜딩 첫 화면에 필요 없으므로 열 때 불러온다.
const PublicFeedbackModal = lazy(() => import('../common/PublicFeedbackModal'));

interface Feature {
    icon: string;
    title: string;
    desc: string;
}

const FEATURES: Feature[] = [
    {
        icon: '📅',
        title: '활동 계획 수립',
        desc: '당사자의 일정과 특성에 맞춘 월간 활동 계획을 달력에서 손쉽게 생성하고 관리하세요.',
    },
    {
        icon: '📝',
        title: '실시간 활동 일지',
        desc: '모바일에서 바로 오늘의 활동 일지를 작성하세요. 시간, 진행 내용, 특이사항을 체계적으로 기록합니다.',
    },
    {
        icon: '👤',
        title: '당사자 맞춤 관리',
        desc: '당사자별 매칭된 담당 직원, 장애 유형, 보호자 정보 등 필수 정보를 안전하게 보관합니다.',
    },
    {
        icon: '🏢',
        title: '기관 통합 모니터링',
        desc: '직원 초대, 당사자 매칭, 권한 분리로 기관 전체의 활동 내역과 통계·정산표까지 한눈에 파악하세요.',
    },
    {
        icon: '🔒',
        title: '데이터 완벽 격리',
        desc: '각 기관의 데이터는 철저히 분리되며, 담당 직원만 자신이 관리하는 계획과 일지를 작성할 수 있습니다.',
    },
    {
        icon: '📱',
        title: '모바일 최적화',
        desc: '현장에서 이동 중인 활동지원사도 직관적으로 일지를 입력할 수 있도록 모바일 중심으로 설계되었습니다.',
    },
];

interface Step {
    num: string;
    title: string;
    desc: string;
}

const STEPS: Step[] = [
    {
        num: '1',
        title: '기관 신청',
        desc: '고유번호증을 제출하면 관리자 확인 후 승인 처리됩니다.',
    },
    {
        num: '2',
        title: '등록 및 매칭',
        desc: '직원을 초대하고 당사자를 등록한 뒤 서로 매칭합니다.',
    },
    {
        num: '3',
        title: '활동 시작',
        desc: '계획을 수립하고 매일의 활동 내역을 일지로 남기세요.',
    },
];

interface SubFeature {
    icon: string;
    label: string;
}

const SUB_FEATURES: SubFeature[] = [
    { icon: '👥', label: '당사자 매칭' },
    { icon: '📅', label: '캘린더 스케줄링' },
    { icon: '📝', label: '모바일 일지 작성' },
    { icon: '🖨️', label: '월간 기록지 인쇄' },
    { icon: '📊', label: '엑셀 내보내기' },
    { icon: '💳', label: '바우처 결제 대조' },
    { icon: '🖋️', label: '기관 직인 출력' },
    { icon: '🗓️', label: '결석 관리' },
    { icon: '📴', label: '오프라인 캐시 지원' },
    { icon: '🌙', label: '다크 모드' },
    { icon: '🔠', label: '글꼴 크기 조절' },
    { icon: '🔒', label: '권한 및 데이터 격리' },
    { icon: '💾', label: '안전한 자동 백업' },
    { icon: '💬', label: '의견 보내기' },
];

export default function LandingPage() {
    const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
    useForceLightMode();
    const navigate = useNavigate();

    return (
        <div className="min-h-screen flex flex-col bg-surface-950 text-surface-100 font-sans selection:bg-primary-500/30 selection:text-primary-200 overflow-x-hidden relative">
            <SEOHead
                title="장애청소년 방과후 교실 기록관리 시스템 - 사회복지기관·비영리단체 전용"
                description="장애청소년 방과후 교실의 활동계획 수립부터 일지 기록까지. 사회복지기관을 위한 방과후 교실 기록관리 서비스."
                path="/"
                isHome
            />
            {/* 배경 장식 - 네온 글로우 구체 */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
                <div className="absolute -top-40 -right-40 w-[500px] h-[500px] bg-primary-600/10 rounded-full blur-[128px] animate-pulse-soft" />
                <div className="absolute top-1/4 -left-20 w-[400px] h-[400px] bg-primary-500/10 rounded-full blur-[110px]" />
                <div className="absolute bottom-10 right-10 w-[600px] h-[600px] bg-primary-950/20 rounded-full blur-[140px]" />
                <div className="absolute top-1/2 left-1/3 w-[350px] h-[350px] bg-accent-600/5 rounded-full blur-[100px]" />
            </div>

            {/* ─── 상단 네비게이션 ─── */}
            <PublicNav variant="overlay" />

            {/* ─── 히어로 ─── */}
            <header className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-4 py-20 sm:py-32 max-w-4xl mx-auto">
                <div className="w-20 h-20 mx-auto mb-8 bg-white/5 backdrop-blur-xl rounded-2xl flex items-center justify-center border border-primary-500/25 shadow-[var(--app-brand-shadow)] hover:border-primary-500/40 hover:shadow-[var(--app-brand-shadow-hover)] transition-all duration-500 transform hover:scale-105 animate-scale-in" aria-hidden="true">
                    <svg className="w-10 h-10 text-primary-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                    </svg>
                </div>

                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mb-4 animate-fade-in bg-clip-text text-transparent bg-gradient-to-b from-white via-surface-100 to-primary-200">
                    장애청소년 방과후 교실
                </h1>
                <p className="text-primary-300 text-lg sm:text-xl font-medium max-w-md mb-3 animate-fade-in">
                    사회복지기관 · 비영리단체 전용 시스템
                </p>
                <p className="text-surface-400 text-sm sm:text-base max-w-lg mb-10 leading-relaxed animate-fade-in">
                    활동 계획 수립, 담당자 매칭, 실시간 일지 기록까지.<br className="hidden sm:inline" />
                    당사자 중심의 방과후 교실 기록관리를 하나로 정교하게 해결합니다.
                </p>

                <div className="flex flex-col sm:flex-row gap-4 w-full max-w-xs sm:max-w-xl justify-center items-center animate-fade-in z-20">
                    <button
                        onClick={() => navigate('/apply')}
                        className="w-full sm:w-48 h-12 flex items-center justify-center bg-gradient-to-r from-primary-600 to-primary-700 text-white font-bold rounded-xl shadow-[var(--app-brand-shadow)] hover:shadow-[var(--app-brand-shadow-hover)] hover:from-primary-500 hover:to-primary-600 transition-all duration-300 transform hover:-translate-y-0.5"
                    >
                        서비스 도입 신청
                    </button>
                    <button
                        onClick={() => navigate('/login')}
                        className="w-full sm:w-48 h-12 flex items-center justify-center bg-white/5 text-white font-bold rounded-xl border border-white/10 hover:bg-white/10 hover:border-primary-500/30 backdrop-blur-md transition-all duration-300 transform hover:-translate-y-0.5"
                    >
                        직원 로그인
                    </button>
                </div>

                <div className="mt-6 flex flex-col items-center gap-3 animate-fade-in">
                    <p className="text-surface-500 text-xs tracking-wider">✨ 당사자 1인당 5,000원 · 광고 없음 · 클라우드 백업</p>
                    <button 
                        onClick={() => setIsFeedbackModalOpen(true)}
                        className="text-primary-400/90 hover:text-primary-300 text-sm font-medium underline underline-offset-4 transition-colors"
                    >
                        이용 문의하기
                    </button>
                </div>
            </header>

            {/* ─── 3단계로 시작하세요 ─── */}
            <section className="relative z-10 bg-surface-900/40 border-y border-white/5 backdrop-blur-sm px-4 py-16 sm:py-20">
                <div className="max-w-4xl mx-auto">
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-center mb-12 tracking-tight text-white">3단계로 시작하세요</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
                        {STEPS.map((s) => (
                            <div key={s.num} className="text-center group">
                                <div className="w-12 h-12 mx-auto mb-5 bg-gradient-to-br from-primary-500 to-primary-700 text-white rounded-full flex items-center justify-center text-xl font-black shadow-[var(--app-brand-shadow)] group-hover:scale-110 transition-transform duration-300">
                                    {s.num}
                                </div>
                                <h3 className="text-lg font-bold mb-2.5 text-surface-100">{s.title}</h3>
                                <p className="text-surface-400 text-sm leading-relaxed max-w-xs mx-auto">{s.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ─── 주요 기능 ─── */}
            <section className="relative z-10 bg-surface-950 text-surface-100 px-4 py-20 sm:py-28">
                <div className="max-w-5xl mx-auto">
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-center mb-12 tracking-tight">주요 기능</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {FEATURES.map((f) => (
                            <div
                                key={f.title}
                                className="bg-surface-900/40 border border-surface-900 hover:border-primary-500/25 rounded-2xl p-7 text-center hover:shadow-[var(--app-brand-shadow)] hover:-translate-y-1 transition-all duration-300 group"
                            >
                                <div className="w-14 h-14 mx-auto mb-5 bg-primary-500/10 rounded-full flex items-center justify-center border border-primary-500/10 shadow-[var(--app-brand-shadow)] group-hover:bg-primary-500/20 group-hover:scale-105 transition-all duration-300">
                                    <span className="text-3xl" role="img" aria-label={f.title}>{f.icon}</span>
                                </div>
                                <h3 className="text-lg font-bold mb-3 text-surface-100">{f.title}</h3>
                                <p className="text-sm text-surface-400 leading-relaxed">{f.desc}</p>
                            </div>
                        ))}
                    </div>

                    {/* 부가 기능 칩 */}
                    <div className="flex flex-wrap justify-center gap-2.5 mt-14 max-w-3xl mx-auto">
                        {SUB_FEATURES.map((s) => (
                            <span
                                key={s.label}
                                className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary-950/30 text-primary-300 border border-primary-500/15 rounded-full text-xs font-semibold hover:bg-primary-900/40 hover:border-primary-500/25 transition-all duration-200 cursor-default"
                            >
                                <span role="img" aria-label={s.label}>{s.icon}</span> {s.label}
                            </span>
                        ))}
                    </div>
                </div>
            </section>

            {/* ─── CTA ─── */}
            <section className="relative z-10 bg-gradient-to-r from-primary-950/40 via-surface-900 to-primary-950/40 border-t border-white/5 text-white px-4 py-16 sm:py-20 text-center">
                <div className="max-w-2xl mx-auto">
                    <h2 className="text-2xl sm:text-3xl font-extrabold mb-3 tracking-tight">지금 바로 시작하세요</h2>
                    <p className="text-surface-400 text-sm sm:text-base mb-8">신청부터 승인까지 보통 1~2 영업일이면 완료됩니다.</p>
                    <button
                        onClick={() => navigate('/apply')}
                        className="h-12 px-8 inline-flex items-center justify-center bg-gradient-to-r from-primary-600 to-primary-700 text-white font-bold rounded-xl shadow-[var(--app-brand-shadow)] hover:shadow-[var(--app-brand-shadow-hover)] hover:from-primary-500 hover:to-primary-600 transition-all duration-300 transform hover:-translate-y-0.5"
                    >
                        기관 사용 신청하기
                    </button>
                </div>
            </section>

            {/* ─── 푸터 ─── */}
            <footer className="relative z-10 bg-surface-950 border-t border-surface-900 text-surface-500 text-center text-xs px-4 py-8 space-y-3" role="contentinfo">
                <nav className="space-x-3" aria-label="법적 고지">
                    <a href="/terms" className="hover:text-surface-300 underline underline-offset-4 transition-colors">이용약관</a>
                    <span className="text-surface-800" aria-hidden="true">|</span>
                    <a href="/privacy" className="hover:text-surface-300 underline underline-offset-4 transition-colors">개인정보 처리방침</a>
                </nav>
                <p>© 2026 장애청소년 방과후 교실 기록관리 시스템. All rights reserved.</p>
            </footer>
            {/* 피드백(문의하기) 모달 */}
            {isFeedbackModalOpen && (
                <Suspense fallback={null}>
                    <PublicFeedbackModal
                        isOpen={isFeedbackModalOpen}
                        onClose={() => setIsFeedbackModalOpen(false)}
                    />
                </Suspense>
            )}

        </div>
    );
}


