/**
 * MorePage — 더보기 페이지 (장애청소년방과후활동 도메인)
 */
import { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { logout } from '../../lib/auth';
import { useTheme } from '../../hooks/useTheme';
import { useFontSize } from '../../hooks/useFontSize';
import { leaveMyOrganization } from '../../lib/firestore';
import useNotification from '../../hooks/useNotification';
import { useToast } from '../../hooks/useToast';
import { useConfirm } from '../../hooks/useConfirm';
import FeedbackForm from '../common/FeedbackForm';
import UserManual from '../common/UserManual';
import AskAIModal from '../common/AskAIModal';
import InstallGuideModal from '../common/InstallGuideModal';
import { logger } from '../../lib/logger';
import ThemeSwitch from '../common/ThemeSwitch';

export default function MorePage() {
    const { user, userData } = useAuth();
    const [showFeedback, setShowFeedback] = useState(false);
    const [showManual, setShowManual] = useState(false);
    const [showAskAI, setShowAskAI] = useState(false);
    const [showInstallGuide, setShowInstallGuide] = useState(false);
    const { permission, requestPermission } = useNotification();
    const { isDark, toggleTheme } = useTheme();
    const { fontSize, setSize } = useFontSize();
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const notifApiAvailable = typeof window !== 'undefined' && 'Notification' in window;

    return (
        <div className="max-w-lg mx-auto animate-fade-in space-y-3">
            <h1 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-2">더보기</h1>

            {/* 로그인 계정 정보 */}
            <div className="glass-card p-4 flex items-center gap-3">
                <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/40 rounded-full flex items-center justify-center flex-shrink-0">
                    <svg className="w-5 h-5 text-primary-600 dark:text-primary-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" /></svg>
                </div>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-surface-800 dark:text-surface-200 truncate">{userData?.name || user?.displayName || '사용자'}</p>
                    <p className="text-xs text-surface-500 dark:text-surface-400 truncate">{user?.email || ''}</p>
                </div>
                <button type="button" onClick={logout} className="flex-shrink-0 flex items-center gap-1.5 text-xs text-red-500 hover:text-red-600 dark:text-red-400 dark:hover:text-red-300 px-3 min-h-12 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" /></svg>
                    로그아웃
                </button>
            </div>

            <div className="glass-card divide-y divide-surface-100 dark:divide-surface-700">
                {/* 사용 설명서 */}
                <button onClick={() => setShowManual(true)} className="w-full flex items-center gap-3 p-4 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors text-left">
                    <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25" /></svg>
                    <span className="text-sm text-blue-600 dark:text-blue-400">사용 설명서</span>
                </button>
                {/* 앱 설치 가이드 */}
                <button onClick={() => setShowInstallGuide(true)} className="w-full flex items-center gap-3 p-4 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors text-left">
                    <svg className="w-5 h-5 text-indigo-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 1.5H18a2.25 2.25 0 0 1 2.25 2.25v16.5A2.25 2.25 0 0 1 18 22.5h-7.5A2.25 2.25 0 0 1 8.25 20.25V3.75A2.25 2.25 0 0 1 10.5 1.5Z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75h3" />
                    </svg>
                    <span className="text-sm text-indigo-600 dark:text-indigo-400">홈 화면에 앱 설치하기 (PWA)</span>
                </button>
                {/* AI 도우미 */}
                <button onClick={() => setShowAskAI(true)} className="w-full flex items-center gap-3 p-4 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors text-left">
                    <svg className="w-5 h-5 text-blue-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 0 0-2.455 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" /></svg>
                    <span className="text-sm text-blue-600 dark:text-blue-400">AI에게 물어보기</span>
                </button>
                {/* 건의하기 */}
                <button onClick={() => setShowFeedback(true)} className="w-full flex items-center gap-3 p-4 hover:bg-primary-50 dark:hover:bg-primary-900/30 transition-colors text-left">
                    <svg className="w-5 h-5 text-primary-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 0 1 1.037-.443 48.282 48.282 0 0 0 5.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" /></svg>
                    <span className="text-sm text-primary-600 dark:text-primary-400">개발자에게 건의하기</span>
                </button>

                {/* 알림 설정 */}
                {notifApiAvailable && (
                    <div role="button" tabIndex={0} aria-label="푸시 알림 설정" className="flex items-center justify-between p-4 cursor-pointer hover:bg-surface-50 dark:hover:bg-surface-700 transition-colors" onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }} onClick={() => {
                        if (permission === 'default') { requestPermission(); }
                        else {
                            const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
                            const isAndroid = /Android/.test(navigator.userAgent);
                            if (isIOS) showToast('설정 → 알림에서 이 앱의 알림을 변경할 수 있습니다.', 'info');
                            else if (isAndroid) showToast('앱 아이콘을 길게 눌러 앱 정보 → 알림에서 변경할 수 있습니다.', 'info');
                            else showToast('주소창 왼쪽 🔒 아이콘을 눌러 알림을 변경할 수 있습니다.', 'info');
                        }
                    }}>
                        <div className="flex items-center gap-3">
                            <svg className={`w-5 h-5 ${permission === 'granted' ? 'text-blue-500' : 'text-surface-400'}`} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" /></svg>
                            <span className="text-sm text-surface-700 dark:text-surface-300">알림</span>
                        </div>
                        {permission === 'default' ? (<span className="text-xs font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-2.5 py-1 rounded-full">활성화</span>)
                            : permission === 'granted' ? (<span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-1 rounded-full">켜짐</span>)
                                : (<span className="text-xs font-medium text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-900/30 px-2.5 py-1 rounded-full">꺼짐</span>)}
                    </div>
                )}

                {/* 다크 모드 토글 */}
                <div className="flex items-center justify-between p-4">
                    <div className="flex items-center gap-3">
                        {isDark ? (<svg className="w-5 h-5 text-amber-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z" /></svg>)
                            : (<svg className="w-5 h-5 text-amber-500" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z" /></svg>)}
                        <span className="text-sm text-surface-700 dark:text-surface-300">다크 모드</span>
                    </div>
                    <ThemeSwitch isDark={isDark} onToggle={toggleTheme} />
                </div>

                {/* 글자 크기 */}
                <div className="flex items-center justify-between p-4">
                    <div className="flex items-center gap-3">
                        <svg className="w-5 h-5 text-surface-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5M12 17.25h8.25" /></svg>
                        <span className="text-sm text-surface-700 dark:text-surface-300">글자 크기</span>
                    </div>
                    <div className="flex rounded-lg border border-surface-200 dark:border-surface-600 overflow-hidden">
                        {[{ key: 'small', label: '작게' }, { key: 'normal', label: '보통' }, { key: 'large', label: '크게' }].map(opt => (
                            <button key={opt.key} onClick={() => setSize(opt.key as 'small' | 'normal' | 'large')} aria-pressed={fontSize === opt.key} className={`px-3 min-h-12 text-xs font-medium transition-colors ${fontSize === opt.key ? 'bg-primary-600 text-white' : 'bg-surface-50 dark:bg-surface-700 text-surface-600 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-600'}`}>{opt.label}</button>
                        ))}
                    </div>
                </div>

                {/* 기관 나가기 */}
                <button onClick={async () => {
                    // 관리자가 빠지면 관리할 사람이 없는 기관이 남을 수 있어 규칙이 막는다 — 먼저 안내한다.
                    if (userData?.role === 'admin') {
                        showToast('관리자는 기관을 나갈 수 없습니다. 다른 관리자에게 직원으로 변경을 요청한 뒤 나가 주세요.', 'warning');
                        return;
                    }
                    if (!await confirm({ message: '정말 이 기관에서 나가시겠습니까?\n나가면 다시 초대 코드를 입력해야 합니다.', confirmColor: 'warning' })) return;
                    try {
                        await leaveMyOrganization(user!.uid);
                    } catch (err) {
                        logger.error('leaveMyOrganization 실패:', err);
                        showToast('기관 나가기에 실패했습니다. 잠시 후 다시 시도해 주세요.', 'error');
                    }
                }} className="w-full flex items-center gap-3 p-4 hover:bg-orange-50 dark:hover:bg-orange-900/30 transition-colors text-left">
                    <svg className="w-5 h-5 text-orange-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" /></svg>
                    <span className="text-sm text-orange-600 dark:text-orange-400">기관 나가기</span>
                </button>
            </div>

            {/* 제작자 정보 */}
            <div className="mt-6 flex items-center justify-center gap-2 text-xs text-surface-400">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" /></svg>
                <span>제작자: 소셜프리즘</span><span>·</span>
                <a href="mailto:ehsheh@gmail.com" className="text-primary-500 hover:text-primary-700 transition-colors">ehsheh@gmail.com</a>
            </div>

            {showFeedback && <FeedbackForm onClose={() => setShowFeedback(false)} />}
            {showManual && <UserManual role="employee" onClose={() => setShowManual(false)} />}
            <AskAIModal isOpen={showAskAI} onClose={() => setShowAskAI(false)} />
            <InstallGuideModal isOpen={showInstallGuide} onClose={() => setShowInstallGuide(false)} />
        </div>
    );
}
