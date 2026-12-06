/**
 * monthlyOrgData 의 마지막 페칭 결과 스냅샷 (stale-while-revalidate 용)
 *
 * `fetchMonthlyOrgData` 는 항상 서버에서 새로 가져온다(정합성 불변). 결과를 블록
 * 단위로 보관해 두어, 화면 재진입 시 `peekMonthlyOrgData` 로 마지막 결과를 즉시
 * 그리고 백그라운드 재검증으로 갱신할 수 있게 한다. 스냅샷만으로 렌더를 끝내면
 * 안 되고, peek 히트 시에도 반드시 `fetchMonthlyOrgData` 를 이어서 호출해야 한다.
 *
 * ⚠️ 이 저장소를 `monthlyOrgData.ts` 에서 분리해 둔 이유:
 * 개별 도메인 저장 함수(예: `beneficiaryMonthlyActivities.upsert...`)가 자기 쓰기
 * 직후 스냅샷을 비워야 하는데, `monthlyOrgData.ts` 는 그 도메인 모듈들을 다시
 * import 하므로 순환 참조가 된다. 여기는 **상태와 접근자만** 두고 도메인 모듈에
 * 대한 런타임 의존이 없어, 어느 저장 계층에서든 안전하게 부를 수 있다.
 * (타입은 `import type` 이라 런타임에 지워진다)
 */
import type { MonthlyOrgData, MonthlyOrgDataOptions } from './monthlyOrgData';

/** 이 나이를 넘긴 스냅샷은 peek 미스로 처리한다 */
const SNAPSHOT_MAX_AGE_MS = 30 * 60_000;
/** 보관할 조직·월 스냅샷 수 상한 (메모리 보호) */
const SNAPSHOT_MAX_ENTRIES = 6;

type SnapshotBlocks = Map<string, { data: unknown; at: number }>;
/** key: `${orgId}|${yearMonth}` */
const snapshots = new Map<string, SnapshotBlocks>();

/** options 가 요구하는 스냅샷 블록 키 목록 */
function requestedBlockKeys(options: MonthlyOrgDataOptions): string[] {
  const keys: string[] = [];
  if (options.plans) keys.push('plans');
  if (options.records) keys.push('records');
  if (options.beneficiaries) keys.push('beneficiaries');
  if (options.classMatchings) keys.push('classMatchings');
  if (options.programs) keys.push('programs');
  if (options.members) keys.push('members');
  if (options.organization) keys.push('organization');
  if (options.templates) keys.push('templates');
  if (options.monthlyActivities) keys.push('monthlyActivities');
  if (options.cityHours) keys.push('cityHoursSettings');
  if (options.scheduleSettings) keys.push('scheduleSettings');
  if (options.vouchers) keys.push('vouchers');
  // 휴일 맵은 커스텀 병합 여부에 따라 내용이 달라지므로 별도 키로 구분한다.
  if (options.customHolidays) keys.push('holidays:custom');
  else if (options.publicHolidays) keys.push('holidays:public');
  return keys;
}

export function storeSnapshot(
  orgId: string,
  yearMonth: string,
  options: MonthlyOrgDataOptions,
  result: MonthlyOrgData,
): void {
  const key = `${orgId}|${yearMonth}`;
  let blocks = snapshots.get(key);
  if (!blocks) {
    // 오래된 항목부터 비워 상한 유지 (Map 은 삽입 순서를 보존한다)
    while (snapshots.size >= SNAPSHOT_MAX_ENTRIES) {
      const oldest = snapshots.keys().next().value;
      if (oldest === undefined) break;
      snapshots.delete(oldest);
    }
    blocks = new Map();
    snapshots.set(key, blocks);
  }
  const at = Date.now();
  for (const blockKey of requestedBlockKeys(options)) {
    const data = blockKey.startsWith('holidays')
      ? result.holidays
      : result[blockKey as keyof MonthlyOrgData];
    blocks.set(blockKey, { data, at });
  }
}

/**
 * 마지막 fetchMonthlyOrgData 결과를 동기적으로 돌려준다 (서버 조회 없음).
 * 요청한 블록이 하나라도 없거나 SNAPSHOT_MAX_AGE_MS 를 넘겼으면 null.
 */
export function peekMonthlyOrgData(
  orgId: string,
  yearMonth: string,
  options: MonthlyOrgDataOptions,
): MonthlyOrgData | null {
  const blocks = snapshots.get(`${orgId}|${yearMonth}`);
  if (!blocks) return null;
  const now = Date.now();
  const result: MonthlyOrgData = {};
  for (const blockKey of requestedBlockKeys(options)) {
    const entry = blocks.get(blockKey);
    if (!entry || now - entry.at > SNAPSHOT_MAX_AGE_MS) return null;
    if (blockKey.startsWith('holidays')) {
      result.holidays = entry.data as Record<string, string>;
    } else {
      (result as Record<string, unknown>)[blockKey] = entry.data;
    }
  }
  return result;
}

/** 테스트 전용: 스냅샷 저장소 초기화 */
export function clearMonthlyOrgDataSnapshots(): void {
  snapshots.clear();
}

/**
 * 특정 월 스냅샷을 무효화한다.
 * 날짜 단위 부분 재조회로 화면 상태만 갱신한 경우, 메모리 스냅샷은 mutation 이전
 * 데이터로 남으므로 비워서 다음 진입 시 옛 데이터가 깜빡이지 않게 한다.
 */
export function invalidateMonthlyOrgDataSnapshot(orgId: string, yearMonth: string): void {
  snapshots.delete(`${orgId}|${yearMonth}`);
}
