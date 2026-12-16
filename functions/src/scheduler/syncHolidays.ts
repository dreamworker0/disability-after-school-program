/**
 * syncHolidays — 매일 오전 10시 30분에 공공데이터 포털 공휴일 정보를 가져와 Firestore에 캐싱
 *
 * 임시공휴일(대통령 선거일 등)이 수시로 지정될 수 있으므로 자주 갱신한다.
 *
 * 왜 매일 낮인가: 예전에는 매주 월요일 06:00 에 돌았는데, 2026-11-29 부터 3주 연속
 * 그 시각에만 포털이 응답하지 않았다(같은 날 07:45 수동 실행과 로컬 호출은 0.2초 만에 정상).
 * 포털의 새벽 시간대가 불안정하다고 보고 업무 시간으로 옮겼고, 한 번 실패해도 다음 날
 * 바로 다시 시도하도록 매일 돈다(하루 API 2회 — 포털 일일 한도에 비하면 무시할 수준).
 * 클라이언트는 Firestore 캐시(`system/holidays`)만 읽고, 공공 API를 직접 호출하지 않는다.
 *
 * 알림 정책 (Sentry/Discord 노이즈 방지):
 * - 포털이 일시적으로 실패해도 해당 연도 캐시가 남아 있고 최근에 갱신됐다면 WARNING.
 *   클라이언트는 캐시로 정상 동작하고, 다음 날 실행에서 자동 복구된다.
 * - 캐시가 아예 없거나 3일 넘게 갱신되지 않았다면(=매일 실행이 연속 실패) ERROR — 운영자 조치 필요.
 * - 내년 데이터는 관보 고시 전이면 포털에 없는 것이 정상이므로 INFO.
 *
 * 시간 예산: 포털이 응답하지 않으면 연도별 재시도가 함수 timeoutSeconds 를 넘겨
 * 실행이 강제 종료되고(뒤쪽 연도 처리와 Firestore 쓰기가 아예 실행되지 않는다)
 * 스케줄러에 실패로 남는다. 그래서 조회 전체에 예산을 두고, 남은 예산에 맞춰
 * 연도별 타임아웃·재시도 횟수를 줄인다 — 첫 연도가 예산을 독식하지 못한다.
 */
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineString } from "firebase-functions/params";
import { getFirestore, FieldPath } from "firebase-admin/firestore";
import { fetchHolidaysForYear } from "../utils/holidayApi";
import { log } from "../utils/helpers";

const HOLIDAY_API_KEY = defineString("HOLIDAY_API_KEY");

/** 이 기간 넘게 갱신되지 않은 캐시는 "낡음"으로 보고 실패를 ERROR 로 올린다 (매일 실행 기준 3회 연속 실패) */
const STALE_CACHE_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * 공휴일 조회 전체에 허용하는 시간. 함수 timeoutSeconds(60s) 에서 Firestore
 * 읽기·쓰기와 콜드스타트 몫을 남긴 값이다.
 */
const FETCH_BUDGET_MS = 40_000;

/** 1회 시도 타임아웃 */
const PER_ATTEMPT_TIMEOUT_MS = 8_000;

/** fetchWithRetry 의 첫 재시도 백오프(baseDelayMs) — 예산 계산에 포함한다 */
const RETRY_BACKOFF_MS = 1_000;

export interface FetchBudget {
    /** 남은 예산이 1회 시도조차 못 되면 이 연도는 건너뛴다 */
    skip: boolean;
    timeoutMs: number;
    retries: number;
}

/**
 * 남은 예산으로 이번 연도의 조회 옵션을 정한다.
 * 재시도 1회분(시도 + 백오프)까지 여유가 있을 때만 재시도한다.
 */
export function planFetchBudget(elapsedMs: number): FetchBudget {
    const remaining = FETCH_BUDGET_MS - elapsedMs;

    if (remaining < PER_ATTEMPT_TIMEOUT_MS) {
        return { skip: true, timeoutMs: 0, retries: 0 };
    }

    const canRetry = remaining >= PER_ATTEMPT_TIMEOUT_MS * 2 + RETRY_BACKOFF_MS;
    return {
        skip: false,
        timeoutMs: Math.min(PER_ATTEMPT_TIMEOUT_MS, remaining),
        retries: canRetry ? 1 : 0,
    };
}

export interface CacheState {
    /** 캐시에 들어 있는 해당 연도 공휴일 수 */
    count: number;
    /** 마지막 동기화가 STALE_CACHE_MS 안쪽인지 */
    fresh: boolean;
    lastSyncedAt: string | null;
}

/** `system/holidays` 문서에서 해당 연도 캐시 상태를 읽는다. */
export function readCacheState(
    cached: Record<string, unknown>,
    year: number,
    now: number,
): CacheState {
    const yearKey = String(year);
    const map = cached[yearKey];
    const count = map && typeof map === "object" ? Object.keys(map as object).length : 0;

    const syncMeta = (cached.syncMeta ?? {}) as Record<string, unknown>;
    const rawSyncedAt = syncMeta[yearKey];
    const lastSyncedAt = typeof rawSyncedAt === "string" ? rawSyncedAt : null;
    const syncedMs = lastSyncedAt ? Date.parse(lastSyncedAt) : NaN;

    return {
        count,
        fresh: Number.isFinite(syncedMs) && now - syncedMs < STALE_CACHE_MS,
        lastSyncedAt,
    };
}

/**
 * 조회 실패 시 알림 수준을 결정한다.
 * 캐시가 남아 있고 최근에 갱신됐다면 서비스 영향이 없으므로 WARNING(Sentry/Discord 억제),
 * 캐시가 없거나 낡았다면(3일 넘게 갱신 안 됨) 운영자 조치가 필요하므로 ERROR.
 */
export function failureSeverity(cache: CacheState): "WARNING" | "ERROR" {
    return cache.count > 0 && cache.fresh ? "WARNING" : "ERROR";
}

export const syncHolidaysScheduled = onSchedule(
    {
        schedule: "30 10 * * *", // 매일 10:30 KST — 포털이 새벽(월 06:00)에 연속 무응답이었다 (파일 머리 주석)
        timeZone: "Asia/Seoul",
        // 핸들러가 예외를 삼키고 정상 종료하므로 이 재시도는 사실상 동작하지 않는다
        // (스케줄 함수는 로그만 남기고 throw 하지 않는다 — .agent/rules/cloud-functions.md §4).
        retryCount: 3,
        timeoutSeconds: 60,
    },
    async () => {
        try {
            const db = getFirestore();
            const apiKey = HOLIDAY_API_KEY.value();
            const currentYear = new Date().getFullYear();
            const yearsToFetch = [currentYear, currentYear + 1];
            const nowMs = Date.now();
            const nowIso = new Date(nowMs).toISOString();

            const docRef = db.collection("system").doc("holidays");

            // 실패 시 알림 수준을 판단하려면 기존 캐시 상태를 알아야 한다 (문서 read 1회).
            let cached: Record<string, unknown> = {};
            try {
                const snapshot = await docRef.get();
                cached = snapshot.exists ? (snapshot.data() ?? {}) : {};
            } catch (readErr: unknown) {
                log("WARNING", "syncHolidays", "기존 공휴일 캐시 조회 실패 — 캐시 없음으로 간주", {
                    error: (readErr as Error).message,
                });
            }

            const payload: Record<string, unknown> = {};
            const syncMetaUpdate: Record<string, string> = {};
            const mergeFields: (string | FieldPath)[] = [];

            // 예산은 포털 조회에만 적용한다 — 앞선 Firestore 읽기 지연까지 함께 재는 편이
            // 함수 강제 종료를 막는 데 안전하므로 기준점은 핸들러 시작(nowMs) 으로 둔다.
            for (const year of yearsToFetch) {
                const yearKey = String(year);
                const cache = readCacheState(cached, year, nowMs);
                const budget = planFetchBudget(Date.now() - nowMs);

                if (budget.skip) {
                    // 앞선 연도가 예산을 다 썼다 = 포털이 응답하지 않는 상황.
                    log(failureSeverity(cache), "syncHolidays", `${year}년 공휴일 조회 건너뜀 (시간 예산 초과)`, {
                        cachedCount: cache.count,
                        lastSyncedAt: cache.lastSyncedAt ?? "없음",
                    });
                    continue;
                }

                try {
                    const { holidays, noData } = await fetchHolidaysForYear(apiKey, year, {
                        timeoutMs: budget.timeoutMs,
                        retries: budget.retries,
                        baseDelayMs: RETRY_BACKOFF_MS,
                    });

                    if (noData) {
                        if (year > currentYear) {
                            // 내년 공휴일은 관보 고시 후에 등록된다 — 아직 없는 것이 정상.
                            log("INFO", "syncHolidays", `${year}년 공휴일 데이터가 아직 포털에 없음 (고시 전)`);
                        } else {
                            // 올해 데이터가 비어 오는 건 비정상 — 캐시 유효성에 따라 수준 결정.
                            log(
                                failureSeverity(cache),
                                "syncHolidays",
                                `${year}년 공휴일 응답이 비어 있음`,
                                { cachedCount: cache.count, lastSyncedAt: cache.lastSyncedAt ?? "없음" },
                            );
                        }
                        continue;
                    }

                    payload[yearKey] = holidays;
                    syncMetaUpdate[yearKey] = nowIso;
                    // 연도 맵은 통째로 교체한다 — merge 로 덮으면 지정 취소된 임시공휴일이 남는다.
                    mergeFields.push(new FieldPath(yearKey));
                    mergeFields.push(new FieldPath("syncMeta", yearKey));

                    log("INFO", "syncHolidays", `${year}년 공휴일 ${Object.keys(holidays).length}개 조회 완료`, {
                        previousCount: cache.count,
                    });
                } catch (fetchErr: unknown) {
                    const error = fetchErr as Error & { code?: string };
                    // 캐시가 살아 있으면 서비스 영향이 없다 → WARNING (Sentry/Discord 알림 억제).
                    // 캐시가 없거나 3일 넘게 낡았으면 실제 장애 → ERROR.
                    log(failureSeverity(cache), "syncHolidays", `${year}년 공휴일 API 호출 실패`, {
                        error: error.message,
                        portalCode: error.code ?? "없음",
                        cachedCount: cache.count,
                        lastSyncedAt: cache.lastSyncedAt ?? "없음",
                    });
                }
            }

            if (mergeFields.length > 0) {
                payload.syncMeta = syncMetaUpdate;
                await docRef.set(payload, { mergeFields });
                log("INFO", "syncHolidays", "Firestore 공휴일 캐시 갱신 완료", {
                    years: Object.keys(syncMetaUpdate).join(", "),
                });
            } else {
                log("WARNING", "syncHolidays", "가져온 공휴일 데이터 없음, Firestore 갱신 건너뜀");
            }
        } catch (error: unknown) {
            log("ERROR", "syncHolidays", "공휴일 동기화 실패", { error: (error as Error).message });
        }
    }
);
