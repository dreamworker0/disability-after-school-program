/**
 * syncHolidays — 공휴일 캐시 상태 판정 및 알림 수준 정책 단위 테스트.
 *
 * 포털 일시 장애로 Sentry/Discord 가 울리는 것을 막되(캐시 유효 시 WARNING),
 * 연속 실패로 캐시가 낡으면 반드시 ERROR 로 올라가는지 보장한다.
 */
import { readCacheState, failureSeverity, planFetchBudget } from '../scheduler/syncHolidays';

const NOW = Date.parse('2026-08-24T06:00:00+09:00');
const DAY = 24 * 60 * 60 * 1000;

describe('readCacheState', () => {
    it('연도 맵 개수와 마지막 동기화 시각을 읽는다', () => {
        const state = readCacheState(
            {
                '2026': { '2026-01-01': '1월1일', '2026-02-17': '설날' },
                syncMeta: { '2026': new Date(NOW - 3 * DAY).toISOString() },
            },
            2026,
            NOW,
        );

        expect(state.count).toBe(2);
        expect(state.fresh).toBe(true);
        expect(state.lastSyncedAt).not.toBeNull();
    });

    it('14일 넘게 갱신되지 않았으면 fresh=false', () => {
        const state = readCacheState(
            {
                '2026': { '2026-01-01': '1월1일' },
                syncMeta: { '2026': new Date(NOW - 15 * DAY).toISOString() },
            },
            2026,
            NOW,
        );

        expect(state.count).toBe(1);
        expect(state.fresh).toBe(false);
    });

    it('syncMeta 가 없는 기존 문서(마이그레이션 전)는 fresh=false', () => {
        const state = readCacheState({ '2026': { '2026-01-01': '1월1일' } }, 2026, NOW);

        expect(state.count).toBe(1);
        expect(state.fresh).toBe(false);
        expect(state.lastSyncedAt).toBeNull();
    });

    it('해당 연도 데이터가 아예 없으면 count=0', () => {
        const state = readCacheState({ '2026': { '2026-01-01': '1월1일' } }, 2027, NOW);
        expect(state.count).toBe(0);
    });

    it('빈 문서/깨진 값에도 예외 없이 count=0 을 돌려준다', () => {
        expect(readCacheState({}, 2026, NOW).count).toBe(0);
        expect(readCacheState({ '2026': 'broken' }, 2026, NOW).count).toBe(0);
        expect(readCacheState({ syncMeta: { '2026': 12345 } }, 2026, NOW).fresh).toBe(false);
    });
});

describe('failureSeverity', () => {
    it('캐시가 있고 최근 갱신됐으면 WARNING (일시 장애 — 서비스 영향 없음)', () => {
        expect(failureSeverity({ count: 20, fresh: true, lastSyncedAt: 'x' })).toBe('WARNING');
    });

    it('캐시가 없으면 ERROR', () => {
        expect(failureSeverity({ count: 0, fresh: true, lastSyncedAt: 'x' })).toBe('ERROR');
    });

    it('캐시가 낡았으면(연속 실패) ERROR', () => {
        expect(failureSeverity({ count: 20, fresh: false, lastSyncedAt: 'x' })).toBe('ERROR');
    });
});

describe('planFetchBudget', () => {
    it('예산이 넉넉하면 재시도 1회를 허용한다', () => {
        expect(planFetchBudget(0)).toEqual({ skip: false, timeoutMs: 8_000, retries: 1 });
    });

    it('첫 연도가 최악(8s+1s+8s)으로 걸려도 두 번째 연도가 재시도까지 받는다', () => {
        expect(planFetchBudget(17_000)).toEqual({ skip: false, timeoutMs: 8_000, retries: 1 });
    });

    it('재시도분 여유가 없으면 단발 시도로 줄인다', () => {
        expect(planFetchBudget(25_000)).toEqual({ skip: false, timeoutMs: 8_000, retries: 0 });
    });

    it('남은 예산이 1회 시도보다 적으면 타임아웃을 남은 만큼으로 줄이지 않고 건너뛴다', () => {
        expect(planFetchBudget(33_000)).toEqual({ skip: true, timeoutMs: 0, retries: 0 });
        expect(planFetchBudget(40_000)).toEqual({ skip: true, timeoutMs: 0, retries: 0 });
    });

    it('예산 경계(정확히 1회 시도분 남음)에서는 시도한다', () => {
        expect(planFetchBudget(32_000)).toEqual({ skip: false, timeoutMs: 8_000, retries: 0 });
    });

    it('두 연도 최악 시나리오가 함수 제한(60s)을 넘지 않는다', () => {
        // 연도별 소요 = timeoutMs*(retries+1) + 백오프*retries
        const cost = (b: { timeoutMs: number; retries: number }) =>
            b.timeoutMs * (b.retries + 1) + 1_000 * b.retries;

        const first = planFetchBudget(0);
        const second = planFetchBudget(cost(first));
        const total = cost(first) + (second.skip ? 0 : cost(second));

        expect(total).toBeLessThan(40_000);
    });
});
