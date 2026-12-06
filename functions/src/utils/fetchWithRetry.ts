/**
 * fetchWithRetry — 지수 백오프 및 타임아웃을 지원하는 fetch 래퍼
 * 
 * 외부 API 연동 시 네트워크 지연이나 일시적 장애를 극복하고
 * Cloud Functions의 무한 대기를 방지합니다.
 */
export interface FetchWithRetryOptions extends RequestInit {
    retries?: number;
    baseDelayMs?: number;
    timeoutMs?: number;
}

export async function fetchWithRetry(url: string, options: FetchWithRetryOptions = {}): Promise<Response> {
    const {
        retries = 3,
        baseDelayMs = 1000,
        timeoutMs = 5000,
        ...fetchOptions
    } = options;

    let attempt = 0;

    while (attempt <= retries) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

        try {
            const response = await fetch(url, {
                ...fetchOptions,
                signal: controller.signal,
            });

            clearTimeout(timeoutId);

            // 5xx 서버 에러이거나 429 Too Many Requests일 경우 재시도 유도
            if (!response.ok && (response.status >= 500 || response.status === 429)) {
                throw new Error(`HTTP Error: ${response.status} ${response.statusText}`);
            }

            return response;
        } catch (error: unknown) {
            clearTimeout(timeoutId);
            const isAbortError = error instanceof Error && error.name === 'AbortError';
            
            if (attempt >= retries) {
                if (isAbortError) {
                    throw new Error(`Fetch timeout after ${timeoutMs}ms (${retries} retries failed)`);
                }
                throw error;
            }

            const delay = baseDelayMs * Math.pow(2, attempt);
            console.warn(`[fetchWithRetry] Attempt ${attempt + 1} failed, retrying in ${delay}ms... URL: ${url}`);
            await new Promise(resolve => setTimeout(resolve, delay));
            attempt++;
        }
    }
    
    throw new Error("Unreachable fetchWithRetry block");
}
