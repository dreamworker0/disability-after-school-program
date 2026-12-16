import { useNavigate } from 'react-router-dom';
import SEOHead from '../common/SEOHead';
import { PRIVACY_VERSION, formatLegalVersion } from '../../lib/legalVersions';

/** 국내 처리위탁 현황 (개인정보보호법 제26조 제2항 공개 의무) */
const PROCESSORS: { name: string; task: string; items: string }[] = [
    {
        name: '주식회사 알리는사람들 (알리고)',
        task: '카카오 알림톡 발송',
        items: '수신자 이름, 휴대전화번호',
    },
    {
        name: '주식회사 카페24',
        task: '알림톡 발송 중계 서버(프록시) 운영',
        items: '수신자 이름, 휴대전화번호',
    },
    {
        name: '토스페이먼츠 주식회사',
        task: '유료 서비스 결제 처리 및 결제수단 인증',
        items: '결제자 이름, 이메일, 결제 정보',
    },
];

/** 국외 이전 현황 (개인정보보호법 제28조의8 제2항 고지 항목) */
const OVERSEAS_TRANSFERS: {
    recipient: string;
    contact: string;
    address: string;
    country: string;
    items: string[];
    purpose: string;
    method: string;
    retention: string;
    note?: string;
}[] = [
    {
        recipient: 'Google LLC',
        contact: 'googlekrsupport@google.com',
        address: '1600 Amphitheatre Parkway, Mountain View, CA 94043, USA',
        country: '미국',
        items: [
            '서비스에 저장되는 개인정보 전체(계정 이메일, 직원·대상자 정보, 활동기록 등)',
            '제3조에 기재된 AI 처리 항목(증빙서류 사본, 문의 본문·첨부 이미지·작성자 이름·기관명, AI 도우미 질문)',
            '이메일 수신자 주소, 이름, 기관명',
            '푸시 알림 기기 토큰',
        ],
        purpose: '클라우드 인프라(인증·데이터베이스·파일 저장) 운영, 생성형 AI 처리(Anthropic Claude API를 이용할 수 없을 때의 대체 처리), 안내 이메일 발송, 푸시 알림 발송',
        method: '서비스 이용 시점에 HTTPS(SSL/TLS) 암호화 통신으로 수시 전송',
        retention: '회원 탈퇴 또는 위탁계약 종료 시까지 (증빙서류 사본은 심사 완료 후 30일)',
        note: '인증·데이터베이스·파일 저장소의 데이터는 대한민국(서울) 리전에 보관되나, 운영 주체가 미국 법인이므로 국외 이전으로 안내합니다.',
    },
    {
        recipient: 'Anthropic PBC',
        contact: 'privacy@anthropic.com (개인정보보호책임자: dpo@anthropic.com)',
        address: '548 Market St, PMB 90375, San Francisco, CA 94104, USA',
        country: '미국',
        items: [
            '제3조에 기재된 AI 처리 항목(증빙서류 사본, 문의 본문·첨부 이미지·작성자 이름·기관명, AI 도우미 질문)',
        ],
        purpose: '생성형 AI 처리(증빙서류 판독, 건의하기 답변 초안 작성, AI 도우미 답변)',
        method: 'AI 기능 이용 시점에 HTTPS(SSL/TLS) 암호화 통신으로 수시 전송',
        retention: '수신·생성 후 30일 이내 자동 삭제 (Anthropic 이용정책 위반 의심으로 분류된 경우 최대 2년)',
        note: '상업용 API로 전송된 데이터는 Anthropic의 AI 모델 학습에 사용되지 않습니다. 국내대리인: 앤트로픽코리아 유한회사 (anthropic_privacy@kimchang.com)',
    },
    {
        recipient: 'Discord Inc.',
        contact: 'privacy@discord.com (개인정보보호책임자: dpo@discord.com)',
        address: '444 De Haro Street #200, San Francisco, CA 94107, USA',
        country: '미국',
        items: [
            '기관 신청자의 마스킹된 이름·휴대전화번호·이메일 (예: 김*원, 010****78, jw***@example.com)',
            '건의하기 작성자의 마스킹된 이름·이메일, 소속 기관명, 문의 본문',
            '관리자 권한 변경 대상자의 마스킹된 이름·이메일, 계정 식별자',
        ],
        purpose: '신규 기관 신청 접수·문의 등록·관리자 권한 변경에 대한 운영자 실시간 알림',
        method: '해당 이벤트 발생 시 HTTPS 웹훅으로 자동 전송',
        retention: '운영자가 해당 알림 메시지를 삭제할 때까지',
        note: '이름·전화번호·이메일은 일부만 표시되도록 마스킹하여 전송하며, 마스킹되지 않은 원본은 이전되지 않습니다. 운영자는 전체 내용을 국내에 보관된 관리자 화면에서 확인합니다.',
    },
    {
        recipient: 'Functional Software, Inc. d/b/a Sentry',
        contact: 'compliance@sentry.io',
        address: '45 Fremont Street, 8th Floor, San Francisco, CA 94105, USA',
        country: '미국',
        items: [
            '계정 식별자, 이메일, 역할, 소속 기관 식별자',
            '오류 발생 화면 경로 및 브라우저 정보',
        ],
        purpose: '서비스 오류 진단 및 품질 개선',
        method: '오류 발생 시 HTTPS로 자동 전송',
        retention: 'Sentry 보존 정책에 따라 최대 90일',
    },
];

export default function PrivacyPage() {
    const navigate = useNavigate();

    return (
        <div className="min-h-screen bg-gradient-to-br from-surface-50 to-primary-50 py-8 px-4">
            <SEOHead
                title="개인정보 처리방침"
                description="장애청소년 방과후 교실 기록관리 시스템의 개인정보 수집·이용·보호에 관한 방침입니다."
                path="/privacy"
            />
            <div className="w-full max-w-2xl mx-auto animate-fade-in">
                {/* 뒤로가기 */}
                <button
                    onClick={() => navigate(-1)}
                    className="flex items-center gap-1.5 text-sm text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:text-surface-300 mb-6 transition-colors"
                >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                    </svg>
                    돌아가기
                </button>

                <div className="bg-white dark:bg-surface-800 rounded-2xl shadow-soft p-6 md:p-8 space-y-8">
                    <div className="text-center border-b border-surface-100 dark:border-surface-700 pb-6">
                        <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 mb-1">개인정보 처리방침</h1>
                        {/* 시행일은 동의 기록에 남는 버전 식별자와 같은 출처를 쓴다 (src/lib/legalVersions.ts) */}
                        <p className="text-sm text-surface-400">시행일: {formatLegalVersion(PRIVACY_VERSION)}</p>
                        <p className="text-xs text-surface-400 mt-1">공고일: 2026년 7월 28일 · 직전 개정: 2026년 2월 1일</p>
                    </div>

                    {/* 제1조 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제1조 (수집하는 개인정보 항목)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed space-y-3">
                            <p>서비스는 다음의 개인정보를 수집합니다.</p>

                            <div className="bg-surface-50 dark:bg-surface-800 rounded-xl p-4 space-y-2">
                                <p className="font-medium text-surface-700 dark:text-surface-300">필수 수집 항목</p>
                                <ul className="list-disc list-inside space-y-1 ml-2">
                                    <li>이메일 주소 (Google 로그인을 통해 자동 수집)</li>
                                    <li>직원 및 대상자의 이름, 성별, 장애유형, 생년월일</li>
                                </ul>
                            </div>

                            <div className="bg-surface-50 dark:bg-surface-800 rounded-xl p-4 space-y-2">
                                <p className="font-medium text-surface-700 dark:text-surface-300">선택 수집 항목</p>
                                <ul className="list-disc list-inside space-y-1 ml-2">
                                    <li>연락처(전화번호) (직원 등록 및 알림 발송 시)</li>
                                    <li>대상자의 특이사항 및 복용 약물 정보</li>
                                </ul>
                            </div>

                            <div className="bg-surface-50 dark:bg-surface-800 rounded-xl p-4 space-y-2">
                                <p className="font-medium text-surface-700 dark:text-surface-300">서비스 이용 과정에서 생성·수집되는 항목</p>
                                <ul className="list-disc list-inside space-y-1 ml-2">
                                    <li>기관 신청 정보: 신청자 이름, 휴대전화번호, 기관 이메일, 증빙서류(고유번호증/사업자등록증) 사본</li>
                                    <li>결제 정보(유료 서비스 이용 시): 주문번호, 결제 금액, 결제수단 종류, 결제 상태</li>
                                    <li>푸시 알림 수신 동의 시: 기기 알림 토큰</li>
                                    <li>오류 진단 정보: 계정 식별자, 이메일, 역할, 소속 기관 식별자, 오류 발생 화면 및 브라우저 정보</li>
                                </ul>
                            </div>

                            <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 dark:bg-blue-900/20 dark:border-blue-800">
                                <p className="font-medium text-blue-800 dark:text-blue-300 mb-1">💳 결제수단 정보 미저장</p>
                                <p className="text-blue-700 dark:text-blue-400 text-xs">
                                    카드번호, 계좌번호 등 결제수단 정보는 결제대행사(토스페이먼츠)가 직접 수집·처리하며,
                                    본 서비스는 해당 정보를 저장하지 않습니다.
                                </p>
                            </div>

                            <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 dark:bg-blue-900/20 dark:border-blue-800">
                                <p className="font-medium text-blue-800 dark:text-blue-300 mb-1">🔒 비밀번호 미저장</p>
                                <p className="text-blue-700 dark:text-blue-400 text-xs">
                                    본 서비스는 Google OAuth 2.0을 통해 인증하며,
                                    비밀번호를 직접 저장하거나 관리하지 않습니다.
                                </p>
                            </div>
                        </div>
                    </section>

                    {/* 제2조 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제2조 (개인정보의 이용 목적)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed">
                            <ul className="list-disc list-inside space-y-1 ml-2">
                                <li>서비스 이용자 식별 및 인증</li>
                                <li>장애인 활동지원 서비스 계획 수립 및 관리</li>
                                <li>활동지원 기록부 작성 및 통계 처리</li>
                                <li>서비스 운영 관련 주요 공지사항 전달</li>
                            </ul>
                        </div>
                    </section>

                    {/* 제3조 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제3조 (AI 처리 및 데이터 보존)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed space-y-3">
                            <p>
                                본 서비스는 아래 세 가지 기능에 한하여 생성형 AI를 이용합니다.
                                기본적으로 Anthropic의 Claude API로 처리하며, 장애 등으로 이용할 수 없을 때에 한하여
                                같은 내용을 Google Gemini API로 처리합니다. 각 기능에서 AI로 전송되는 항목은 다음과 같습니다.
                            </p>

                            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 dark:bg-amber-900/20 dark:border-amber-800">
                                <p className="font-medium text-amber-800 dark:text-amber-300 mb-2">📄 증빙서류 처리</p>
                                <ul className="list-disc list-inside space-y-1 ml-2 text-amber-700 dark:text-amber-400 text-xs">
                                    <li>증빙서류(고유번호증/사업자등록증)는 기관 신청 심사 목적으로만 사용됩니다.</li>
                                    <li>AI로 전송되는 항목: <strong>증빙서류 사본 이미지</strong> (문서 유형 판별 및 기관 정보 추출용)</li>
                                    <li>업로드된 사본은 Firebase Storage에 암호화되어 저장되며, <strong>심사 완료 후 30일 경과 시 자동 삭제</strong>됩니다.</li>
                                </ul>
                            </div>

                            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 dark:bg-amber-900/20 dark:border-amber-800">
                                <p className="font-medium text-amber-800 dark:text-amber-300 mb-2">💬 건의하기 답변 초안 생성</p>
                                <ul className="list-disc list-inside space-y-1 ml-2 text-amber-700 dark:text-amber-400 text-xs">
                                    <li>이용자가 등록한 의견에 대해 AI가 운영자용 답변 초안을 작성합니다. 최종 답변은 운영자가 검토 후 발송합니다.</li>
                                    <li>AI로 전송되는 항목: <strong>문의 본문, 첨부 이미지, 작성자 이름, 소속 기관명</strong></li>
                                </ul>
                            </div>

                            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 dark:bg-amber-900/20 dark:border-amber-800">
                                <p className="font-medium text-amber-800 dark:text-amber-300 mb-2">🤖 AI 도우미(사용법 안내)</p>
                                <ul className="list-disc list-inside space-y-1 ml-2 text-amber-700 dark:text-amber-400 text-xs">
                                    <li>서비스 사용법에 관한 질문에 자주 하는 질문(FAQ)을 근거로 답변합니다.</li>
                                    <li>AI로 전송되는 항목: <strong>이용자가 입력한 질문 내용</strong></li>
                                </ul>
                            </div>

                            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 dark:bg-red-900/20 dark:border-red-800">
                                <p className="font-medium text-red-800 dark:text-red-300 mb-2">⚠️ AI 이용 시 유의사항</p>
                                <ul className="list-disc list-inside space-y-1 ml-2 text-red-700 dark:text-red-400 text-xs">
                                    <li>대상자의 활동기록, 장애유형, 복용 약물 등 서비스에 저장된 개인정보는 <strong>AI로 전송되지 않습니다.</strong></li>
                                    <li>다만 건의하기·AI 도우미에 이용자가 직접 입력한 내용은 그대로 전송되므로, <strong>대상자의 실명 등 개인 식별정보 입력은 피해 주시기 바랍니다.</strong></li>
                                    <li>Claude API(상업용)와 Gemini API(유료 등급)로 전송된 데이터는 <strong>Anthropic·Google의 AI 모델 학습에 사용되지 않습니다.</strong></li>
                                    <li>AI 처리를 위한 국외 이전에 관한 사항은 제6조의3에서 안내합니다.</li>
                                </ul>
                            </div>
                        </div>
                    </section>

                    {/* 제4조 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제4조 (데이터 소유권 및 보존)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed space-y-3">
                            <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3 dark:bg-green-900/20 dark:border-green-800">
                                <p className="font-medium text-green-800 dark:text-green-300 mb-2">🏢 데이터 소유</p>
                                <p className="text-green-700 dark:text-green-400 text-xs">
                                    서비스 내 모든 활동 기록 및 개인정보 데이터는 <strong>해당 기관의 소유 및 책임</strong> 하에 있습니다.
                                    기관장이 데이터의 완전한 삭제를 요청하면, 해당 기관의 데이터는 복구 불가능하게 삭제됩니다.
                                </p>
                            </div>
                        </div>
                    </section>

                    {/* 제5조 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제5조 (민감 정보 정책)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed">
                            <div className="bg-purple-50 border border-purple-200 rounded-xl px-4 py-3 dark:bg-purple-900/20 dark:border-purple-800">
                                <p className="font-medium text-purple-800 dark:text-purple-300 mb-2">👥 장애 유형 및 특이사항 보호</p>
                                <ul className="list-disc list-inside space-y-1 ml-2 text-purple-700 dark:text-purple-400 text-xs">
                                    <li>이용자의 장애 유형, 복용 약물 등 민감정보는 서비스 제공에 필수적인 최소한의 목적으로만 활용됩니다.</li>
                                    <li>소속 기관의 권한을 가진 관리자 및 매칭된 활동지원사에게만 제한적으로 노출됩니다.</li>
                                </ul>
                            </div>
                        </div>
                    </section>

                    {/* 제6조 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제6조 (개인정보의 제3자 제공)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed space-y-2">
                            <p>
                                서비스는 원칙적으로 이용자의 개인정보를 제3자에게 제공하지 않습니다.
                                다만, 관련 법령에 의거하여 권한 있는 수사기관 등의 적법한 요구가 있을 경우 예외로 합니다.
                            </p>
                            <p>
                                한편, 서비스 제공에 필요한 범위에서 개인정보 처리업무의 일부를 외부에 위탁하고 있으며,
                                그 현황은 제6조의2(처리위탁) 및 제6조의3(국외 이전)에서 안내합니다.
                                <strong className="text-surface-700 dark:text-surface-300"> 처리위탁은 제3자 제공과 구분되며, 수탁자는 위탁받은 업무 범위에서만 개인정보를 처리합니다.</strong>
                            </p>
                        </div>
                    </section>

                    {/* 제6조의2 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제6조의2 (개인정보 처리업무의 위탁)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed space-y-3">
                            <p>서비스는 원활한 업무 처리를 위하여 아래와 같이 개인정보 처리업무를 위탁하고 있습니다.</p>

                            {/*
                              가로 스크롤되는 표는 키보드만 쓰는 이용자가 스크롤할 수 있도록
                              role="region" + tabIndex={0} 으로 포커스를 받아야 한다 (WAI-ARIA 권고).
                              jsx-a11y 규칙은 이 패턴을 알지 못해 오탐하므로 해당 줄만 예외 처리한다.
                            */}
                            <div
                                role="region"
                                aria-label="국내 개인정보 처리위탁 현황 표"
                                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                                tabIndex={0}
                                className="overflow-x-auto rounded-xl border border-surface-200 dark:border-surface-700"
                            >
                                <table className="w-full min-w-[34rem] text-xs text-left border-collapse">
                                    <caption className="sr-only">수탁자별 위탁업무 내용과 위탁 항목</caption>
                                    <thead className="bg-surface-100 dark:bg-surface-700">
                                        <tr>
                                            <th scope="col" className="px-3 py-2 font-medium text-surface-700 dark:text-surface-300">수탁자</th>
                                            <th scope="col" className="px-3 py-2 font-medium text-surface-700 dark:text-surface-300">위탁업무 내용</th>
                                            <th scope="col" className="px-3 py-2 font-medium text-surface-700 dark:text-surface-300">위탁 항목</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {PROCESSORS.map(p => (
                                            <tr key={p.name} className="border-t border-surface-200 dark:border-surface-700">
                                                <th scope="row" className="px-3 py-2 font-medium text-surface-700 dark:text-surface-300 align-top whitespace-nowrap">
                                                    {p.name}
                                                </th>
                                                <td className="px-3 py-2 align-top">{p.task}</td>
                                                <td className="px-3 py-2 align-top">{p.items}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <ul className="list-disc list-inside space-y-1 ml-2">
                                <li>위탁 기간: 위탁계약 종료 시 또는 회원 탈퇴 시까지</li>
                                <li>서비스는 위탁계약 시 개인정보의 안전한 관리에 관한 사항을 계약에 반영하고, 수탁자가 이를 준수하는지 감독합니다.</li>
                                <li>위탁 내용이나 수탁자가 변경될 경우 본 처리방침을 통해 공개합니다.</li>
                            </ul>
                        </div>
                    </section>

                    {/* 제6조의3 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제6조의3 (개인정보의 국외 이전)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed space-y-3">
                            <p>서비스는 아래와 같이 개인정보를 국외로 이전(처리위탁·보관)하고 있습니다.</p>

                            {OVERSEAS_TRANSFERS.map(t => (
                                <div key={t.recipient} className="bg-surface-50 dark:bg-surface-800 rounded-xl border border-surface-200 dark:border-surface-700 p-4">
                                    <p className="font-medium text-surface-800 dark:text-surface-200 mb-2">
                                        {t.recipient} <span className="font-normal text-surface-500 dark:text-surface-400">({t.country})</span>
                                    </p>
                                    <dl className="space-y-2 text-xs">
                                        <div>
                                            <dt className="font-medium text-surface-700 dark:text-surface-300">이전받는 자의 연락처</dt>
                                            <dd className="text-surface-600 dark:text-surface-400 break-all">{t.contact}</dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-surface-700 dark:text-surface-300">이전받는 자의 주소</dt>
                                            <dd className="text-surface-600 dark:text-surface-400 break-words">{t.address}</dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-surface-700 dark:text-surface-300">이전되는 개인정보 항목</dt>
                                            <dd className="text-surface-600 dark:text-surface-400">
                                                <ul className="list-disc list-inside space-y-0.5 ml-1">
                                                    {t.items.map(item => <li key={item}>{item}</li>)}
                                                </ul>
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-surface-700 dark:text-surface-300">이전 목적(이용 목적)</dt>
                                            <dd className="text-surface-600 dark:text-surface-400">{t.purpose}</dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-surface-700 dark:text-surface-300">이전 일시 및 방법</dt>
                                            <dd className="text-surface-600 dark:text-surface-400">{t.method}</dd>
                                        </div>
                                        <div>
                                            <dt className="font-medium text-surface-700 dark:text-surface-300">보유·이용 기간</dt>
                                            <dd className="text-surface-600 dark:text-surface-400">{t.retention}</dd>
                                        </div>
                                        {t.note && (
                                            <div>
                                                <dt className="font-medium text-surface-700 dark:text-surface-300">참고</dt>
                                                <dd className="text-surface-600 dark:text-surface-400">{t.note}</dd>
                                            </div>
                                        )}
                                    </dl>
                                </div>
                            ))}

                            <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 dark:bg-blue-900/20 dark:border-blue-800">
                                <p className="font-medium text-blue-800 dark:text-blue-300 mb-1">국외 이전 거부 방법 및 절차</p>
                                <p className="text-blue-700 dark:text-blue-400 text-xs">
                                    이용자는 개인정보의 국외 이전을 거부할 수 있습니다.
                                    거부를 원하시는 경우 서비스 내 <strong>건의하기</strong> 기능 또는 소속 기관의 관리자를 통해 요청해 주시기 바랍니다.
                                    다만 위 이전은 서비스 운영에 필수적인 처리이므로, 거부 시 회원 가입 및 서비스 이용이 제한될 수 있습니다.
                                </p>
                            </div>
                        </div>
                    </section>

                    {/* 제7조 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제7조 (개인정보의 파기)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed">
                            <ul className="list-disc list-inside space-y-1 ml-2">
                                <li>기관 삭제 또는 이용자 탈퇴 시 해당 계정과 연결된 프로필 정보는 완전히 삭제됩니다.</li>
                                <li>단, 관계 법령에 따라 일정 기간 보존이 필요한 정보는 안전하게 보관 후 파기됩니다.</li>
                            </ul>
                        </div>
                    </section>

                    {/* 제8조 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제8조 (이용자의 권리)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed">
                            <ul className="list-disc list-inside space-y-1 ml-2">
                                <li>이용자는 자신의 개인정보 열람, 정정, 삭제를 요청할 수 있습니다.</li>
                                <li>기관관리자는 소속 직원 및 클라이언트 정보를 관리할 수 있습니다.</li>
                                <li>개인정보 관련 문의는 서비스 내 건의하기 기능을 통해 접수할 수 있습니다.</li>
                            </ul>
                        </div>
                    </section>

                    {/* 제9조 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">제9조 (개인정보 보호 조치)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed">
                            <ul className="list-disc list-inside space-y-1 ml-2">
                                <li>모든 데이터 전송은 HTTPS(SSL/TLS)로 암호화됩니다.</li>
                                <li>Firebase 보안 규칙을 통해 기관 간 데이터가 완전히 격리됩니다.</li>
                                <li>역할 기반 접근 제어(시스템 관리자, 기관관리자, 활동지원사)로 권한이 분리 관리됩니다.</li>
                            </ul>
                        </div>
                    </section>

                    {/* 부칙 */}
                    <section className="space-y-3">
                        <h2 className="text-lg font-semibold text-surface-800 dark:text-surface-200">부칙 (개정 이력)</h2>
                        <div className="text-sm text-surface-600 dark:text-surface-400 leading-relaxed space-y-2">
                            <div className="bg-surface-50 dark:bg-surface-800 rounded-xl p-4 space-y-2">
                                <p className="font-medium text-surface-700 dark:text-surface-300">2026년 12월 16일 시행</p>
                                <ul className="list-disc list-inside space-y-1 ml-2 text-xs">
                                    <li>제3조의 생성형 AI 처리를 Anthropic Claude API 우선, Google Gemini API 대체 방식으로 변경했습니다.</li>
                                    <li>제6조의3(개인정보의 국외 이전)에 Anthropic PBC(미국)를 추가했습니다.</li>
                                </ul>
                            </div>
                            <div className="bg-surface-50 dark:bg-surface-800 rounded-xl p-4 space-y-2">
                                <p className="font-medium text-surface-700 dark:text-surface-300">2026년 8월 5일 시행 (2026년 7월 28일 공고)</p>
                                <ul className="list-disc list-inside space-y-1 ml-2 text-xs">
                                    <li>제1조에 기관 신청·결제·푸시 알림·오류 진단 과정에서 수집되는 항목을 추가했습니다.</li>
                                    <li>제3조의 AI 처리 범위를 증빙서류 외에 건의하기 답변 초안 생성, AI 도우미까지 확대하여 기재했습니다.</li>
                                    <li>제6조의2(개인정보 처리업무의 위탁)를 신설하여 수탁자 현황을 공개했습니다.</li>
                                    <li>제6조의3(개인정보의 국외 이전)을 신설하여 이전받는 자·국가·항목·목적·기간 및 거부 방법을 안내했습니다.</li>
                                    <li>운영자 알림 채널로 전송되던 이름·전화번호·이메일을 마스킹 처리하도록 변경했습니다.</li>
                                </ul>
                            </div>
                            <p className="text-xs">2026년 2월 1일 시행 — 최초 제정</p>
                        </div>
                    </section>

                    <div className="border-t border-surface-100 dark:border-surface-700 pt-4 text-center">
                        <p className="text-xs text-surface-400">본 개인정보 처리방침은 {formatLegalVersion(PRIVACY_VERSION)}부터 시행됩니다.</p>
                    </div>
                </div>
            </div>
        </div>
    );
}
