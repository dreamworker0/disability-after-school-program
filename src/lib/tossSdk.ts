/**
 * 토스페이먼츠 결제 SDK(V2) 지연 로더.
 *
 * 예전에는 index.html 이 모든 화면(비로그인 랜딩 포함)에서 SDK 스크립트를 받았다. 결제 페이지에서만
 * 쓰므로 그때 한 번만 <script> 를 붙인다. 여러 번 불러도 같은 Promise 를 돌려준다.
 * (CSP script-src 에 https://js.tosspayments.com 이 이미 허용돼 있다 — firebase.json)
 */
const TOSS_SDK_URL = 'https://js.tosspayments.com/v2/standard';
const LOAD_TIMEOUT_MS = 15000;

let loading: Promise<void> | null = null;

export function loadTossSdk(): Promise<void> {
    if (typeof window === 'undefined') return Promise.reject(new Error('브라우저 환경이 아닙니다.'));
    if (window.TossPayments) return Promise.resolve();
    if (loading) return loading;

    loading = new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = TOSS_SDK_URL;
        script.async = true;
        const timer = window.setTimeout(() => fail(new Error('결제 모듈 로드 시간이 초과되었습니다.')), LOAD_TIMEOUT_MS);
        function fail(err: Error) {
            window.clearTimeout(timer);
            script.remove();
            loading = null; // 다음 진입 때 다시 시도할 수 있게
            reject(err);
        }
        script.onload = () => {
            window.clearTimeout(timer);
            if (window.TossPayments) resolve();
            else fail(new Error('결제 모듈을 초기화하지 못했습니다.'));
        };
        script.onerror = () => fail(new Error('결제 모듈을 불러오지 못했습니다.'));
        document.head.appendChild(script);
    });
    return loading;
}
