import { useState, useEffect } from 'react';

interface InstallGuideModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export default function InstallGuideModal({ isOpen, onClose }: InstallGuideModalProps) {
    const [activeTab, setActiveTab] = useState<'android' | 'ios' | 'pc'>('android');
    const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);

    // 마운트되거나 모달이 열릴 때 전역 PWA 설치 프로프트를 동기화
    useEffect(() => {
        if (isOpen) {
            setPrompt(window.deferredPrompt || null);
        }
    }, [isOpen]);

    // 사용자 기기 자동 감지하여 기본 탭 결정
    useEffect(() => {
        if (!isOpen) return;
        const ua = navigator.userAgent.toLowerCase();
        if (/iphone|ipad|ipod/.test(ua)) {
            setActiveTab('ios');
        } else if (/android/.test(ua)) {
            setActiveTab('android');
        } else {
            setActiveTab('pc');
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const handleInstallClick = async () => {
        const deferredPrompt = prompt || window.deferredPrompt;
        if (!deferredPrompt) return;

        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
            window.deferredPrompt = null;
            setPrompt(null);
            onClose();
        }
    };

    return (
        <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4"
        >
            <button type="button" aria-label="닫기" className="absolute inset-0 cursor-default" onClick={onClose} />
            <div
                className="bg-slate-900/95 border border-slate-800 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl relative animate-scale-in"
            >
                {/* 닫기 버튼 */}
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-full hover:bg-white/5 transition-colors"
                    aria-label="닫기"
                >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                    </svg>
                </button>

                <div className="p-6">
                    <div className="text-center mb-6">
                        <div className="w-12 h-12 bg-indigo-500/10 rounded-2xl flex items-center justify-center border border-indigo-500/20 shadow-[0_0_15px_rgba(99,102,241,0.1)] mx-auto mb-3">
                            <span className="text-2xl">📲</span>
                        </div>
                        <h3 className="text-lg font-bold text-white">홈 화면에 앱 설치하기</h3>
                        <p className="text-slate-400 text-xs mt-1 leading-relaxed">
                            웹 브라우저를 켜지 않고 앱 아이콘으로 빠르게 실행하고,<br />
                            중요한 알림을 실시간 푸시로 받으실 수 있습니다.
                        </p>
                    </div>

                    {/* 기기별 탭 */}
                    <div className="flex bg-slate-950 p-1.5 rounded-xl mb-6 border border-slate-800/50">
                        <button
                            onClick={() => setActiveTab('android')}
                            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
                                activeTab === 'android'
                                    ? 'bg-indigo-600 text-white shadow-md'
                                    : 'text-slate-400 hover:text-slate-200'
                            }`}
                        >
                            안드로이드
                        </button>
                        <button
                            onClick={() => setActiveTab('ios')}
                            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
                                activeTab === 'ios'
                                    ? 'bg-indigo-600 text-white shadow-md'
                                    : 'text-slate-400 hover:text-slate-200'
                            }`}
                        >
                            아이폰 (iOS)
                        </button>
                        <button
                            onClick={() => setActiveTab('pc')}
                            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
                                activeTab === 'pc'
                                    ? 'bg-indigo-600 text-white shadow-md'
                                    : 'text-slate-400 hover:text-slate-200'
                            }`}
                        >
                            컴퓨터 (PC)
                        </button>
                    </div>

                    {/* 탭 내용 */}
                    <div className="space-y-4">
                        {activeTab === 'android' && (
                            <div className="space-y-3.5 text-sm text-slate-300 leading-relaxed">
                                {prompt ? (
                                    <div className="bg-indigo-950/40 border border-indigo-500/20 rounded-2xl p-4 text-center animate-fade-in">
                                        <p className="text-xs text-indigo-300 font-medium mb-3">설치할 준비가 되었습니다!</p>
                                        <button
                                            onClick={handleInstallClick}
                                            className="w-full h-10 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl shadow-lg transition-colors flex items-center justify-center gap-1.5"
                                        >
                                            📲 지금 즉시 설치하기
                                        </button>
                                    </div>
                                ) : null}
                                <div className="flex gap-3 items-start">
                                    <span className="w-5 h-5 bg-slate-950 rounded-full flex items-center justify-center text-xs font-bold text-indigo-400 border border-indigo-500/10 mt-0.5 flex-shrink-0">1</span>
                                    <p>크롬(Chrome) 또는 삼성인터넷 브라우저의 우측 상단 메뉴(또는 주소창 오른쪽)에서 <strong className="text-white">설치</strong> 또는 <strong className="text-white">앱 추가</strong> 아이콘을 탭합니다.</p>
                                </div>
                                <div className="flex gap-3 items-start">
                                    <span className="w-5 h-5 bg-slate-950 rounded-full flex items-center justify-center text-xs font-bold text-indigo-400 border border-indigo-500/10 mt-0.5 flex-shrink-0">2</span>
                                    <p>화면에 뜨는 팝업에서 <strong className="text-white">&lsquo;설치&rsquo;</strong> 버튼을 누르면 즉시 홈 화면에 아이콘이 추가됩니다.</p>
                                </div>
                            </div>
                        )}

                        {activeTab === 'ios' && (
                            <div className="space-y-3.5 text-sm text-slate-300 leading-relaxed">
                                <div className="bg-blue-950/20 border border-blue-500/10 rounded-2xl p-4 text-center text-xs text-blue-300 leading-relaxed">
                                    ⚠️ 아이폰은 반드시 <strong className="text-white">Safari 브라우저</strong>로 접속하셔야 설치 기능(홈 화면에 추가)을 이용할 수 있습니다.
                                </div>
                                <div className="flex gap-3 items-start">
                                    <span className="w-5 h-5 bg-slate-950 rounded-full flex items-center justify-center text-xs font-bold text-indigo-400 border border-indigo-500/10 mt-0.5 flex-shrink-0">1</span>
                                    <p>Safari 브라우저 하단에 위치한 <strong className="text-white">공유 버튼 📤</strong>을 터치합니다.</p>
                                </div>
                                <div className="flex gap-3 items-start">
                                    <span className="w-5 h-5 bg-slate-950 rounded-full flex items-center justify-center text-xs font-bold text-indigo-400 border border-indigo-500/10 mt-0.5 flex-shrink-0">2</span>
                                    <p>나타나는 공유 메뉴 목록을 아래로 스크롤하여 <strong className="text-white">&lsquo;홈 화면에 추가&rsquo;</strong> 메뉴를 선택합니다.</p>
                                </div>
                                <div className="flex gap-3 items-start">
                                    <span className="w-5 h-5 bg-slate-950 rounded-full flex items-center justify-center text-xs font-bold text-indigo-400 border border-indigo-500/10 mt-0.5 flex-shrink-0">3</span>
                                    <p>우측 상단의 <strong className="text-white">추가</strong>를 누르면 설치가 완료됩니다.</p>
                                </div>
                            </div>
                        )}

                        {activeTab === 'pc' && (
                            <div className="space-y-3.5 text-sm text-slate-300 leading-relaxed">
                                {prompt ? (
                                    <div className="bg-indigo-950/40 border border-indigo-500/20 rounded-2xl p-4 text-center animate-fade-in">
                                        <p className="text-xs text-indigo-300 font-medium mb-3">설치할 준비가 되었습니다!</p>
                                        <button
                                            onClick={handleInstallClick}
                                            className="w-full h-10 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl shadow-lg transition-colors flex items-center justify-center gap-1.5"
                                        >
                                            🖥️ 데스크톱에 설치하기
                                        </button>
                                    </div>
                                ) : null}
                                <div className="flex gap-3 items-start">
                                    <span className="w-5 h-5 bg-slate-950 rounded-full flex items-center justify-center text-xs font-bold text-indigo-400 border border-indigo-500/10 mt-0.5 flex-shrink-0">1</span>
                                    <p>Chrome, Edge 브라우저의 <strong className="text-white">주소 표시줄 오른쪽 끝</strong>에 있는 설치 아이콘(🖥️ 또는 📥 모양)을 클릭합니다.</p>
                                </div>
                                <div className="flex gap-3 items-start">
                                    <span className="w-5 h-5 bg-slate-950 rounded-full flex items-center justify-center text-xs font-bold text-indigo-400 border border-indigo-500/10 mt-0.5 flex-shrink-0">2</span>
                                    <p>나타나는 안내 창에서 <strong className="text-white">&lsquo;설치&rsquo;</strong> 버튼을 누르면 PC용 독립 앱처럼 열리게 됩니다.</p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* 하단 닫기 */}
                <div className="p-4 bg-slate-950 border-t border-slate-800/50 flex justify-end">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 bg-slate-800 text-slate-200 text-xs font-semibold rounded-xl hover:bg-slate-700 transition-colors"
                    >
                        닫기
                    </button>
                </div>
            </div>
        </div>
    );
}
