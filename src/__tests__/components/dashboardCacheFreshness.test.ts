/**
 * 대시보드 통계 캐시 신선도 표기 테스트.
 *
 * 대시보드 숫자는 전부 배치(computeDashboardStats, 6시간 주기)가 미리 계산해 둔 값이다.
 * 배치가 실패하면 캐시 문서가 직전 값 그대로 남아 화면은 멀쩡해 보인다 — 갱신 시각을
 * 노출하지 않으면 "낡았다"는 사실 자체를 알 수 없다.
 */
import { describe, it, expect } from 'vitest';
import {
  describeCacheFreshness,
  DASHBOARD_STALE_THRESHOLD_MS,
} from '../../components/superAdmin/dashboard/dashboardUtils';

const NOW = Date.parse('2026-08-17T12:00:00.000Z');
const hoursAgo = (h: number) => new Date(NOW - h * 60 * 60 * 1000).toISOString();

describe('describeCacheFreshness', () => {
  it('갱신 시각이 없거나 판독 불가면 null 을 준다 (표기 자체를 숨긴다)', () => {
    expect(describeCacheFreshness(null, NOW)).toBeNull();
    expect(describeCacheFreshness('', NOW)).toBeNull();
    expect(describeCacheFreshness('언젠가', NOW)).toBeNull();
  });

  it('경과 시간을 상대 표기로 바꾼다', () => {
    expect(describeCacheFreshness(hoursAgo(0), NOW)?.relative).toBe('방금 전');
    expect(describeCacheFreshness(hoursAgo(3), NOW)?.relative).toBe('3시간 전');
    expect(describeCacheFreshness(hoursAgo(50), NOW)?.relative).toBe('2일 전');
  });

  it('배치 주기(6시간)의 두 배를 넘기면 낡음으로 표시한다', () => {
    expect(DASHBOARD_STALE_THRESHOLD_MS).toBe(12 * 60 * 60 * 1000);
    expect(describeCacheFreshness(hoursAgo(6), NOW)?.isStale).toBe(false);
    expect(describeCacheFreshness(hoursAgo(11), NOW)?.isStale).toBe(false);
    expect(describeCacheFreshness(hoursAgo(13), NOW)?.isStale).toBe(true);
  });

  it('서버 시계가 앞서 있어도 음수 경과로 깨지지 않는다', () => {
    const future = new Date(NOW + 60 * 60 * 1000).toISOString();
    const result = describeCacheFreshness(future, NOW);
    expect(result?.relative).toBe('방금 전');
    expect(result?.isStale).toBe(false);
  });
});
