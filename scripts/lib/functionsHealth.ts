/**
 * Cloud Functions 로그 요약 — `npm run health` 의 판정 로직(순수 함수).
 *
 * `firebase functions:log` 한 줄은 `<시각> <심각도 첫 글자> <함수명>: <내용>` 이다.
 * 본문에 'error' 가 들어 있는지로 세지 않고 심각도로만 센다 — 배포 감사 로그처럼 정상 기록의 본문에도
 * 그런 단어가 들어가기 때문이다. 스택 트레이스 등 이어지는 줄은 앞 줄에 속하므로 세지 않는다.
 */
const LOG_LINE = /^\d{4}-\d{2}-\d{2}T\S+\s+(\S)\s+([^\s:]+):/;

/** E = ERROR·EMERGENCY, C = CRITICAL, A = ALERT */
const ERROR_LEVELS = new Set(['E', 'C', 'A']);

export interface HealthSummary {
    /** 로그 항목 수(이어지는 줄 제외) */
    entries: number;
    errors: number;
    warnings: number;
    /** 함수별 에러 수 — 많은 순 */
    errorsByFunction: [name: string, count: number][];
}

export function summarizeFunctionLogs(output: string): HealthSummary {
    let entries = 0;
    let errors = 0;
    let warnings = 0;
    const byFunction = new Map<string, number>();

    for (const line of output.split(/\r?\n/)) {
        const match = LOG_LINE.exec(line);
        if (!match) continue;
        const [, level, name] = match;
        entries++;
        if (ERROR_LEVELS.has(level)) {
            errors++;
            byFunction.set(name, (byFunction.get(name) ?? 0) + 1);
        } else if (level === 'W') {
            warnings++;
        }
    }

    return {
        entries,
        errors,
        warnings,
        errorsByFunction: [...byFunction].sort((a, b) => b[1] - a[1]),
    };
}
