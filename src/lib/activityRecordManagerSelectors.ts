/**
 * activityRecordManagerSelectors — 활동기록 관리 화면(useActivityRecordManager)의 순수 파생 로직.
 *
 * React 상태·Firestore 를 만지지 않는다. 훅은 이 함수들을 useMemo 로 감싸기만 한다.
 * (훅 안 인라인 closure 를 그대로 옮긴 것이라 동작은 동일하다 — 테스트로 고정)
 */
import type { ActivityPlan } from '../types/activityPlan';
import type { ActivityRecord } from '../types/activityRecord';
import type { Beneficiary } from '../types/beneficiary';
import type { ClassMatching } from '../types/classMatching';
import type { MemberInsertPlan } from './commonProgramInsert';

/** 기관 기본 계획틀이 없을 때 쓰는 기본 슬롯 순서 */
export const REQUIRED_SLOTS = ['오전송영', '오전', '점심', '오후1', '오후2', '오후송영'];

/**
 * 필터 칩 토글. 'all' 은 단독 선택이고, 개별 칩을 모두 끄면 다시 'all' 로 돌아간다.
 */
export function nextFilterTypes(current: string[], id: string): string[] {
  if (id === 'all') return ['all'];
  let next = current.filter(f => f !== 'all');
  next = next.includes(id) ? next.filter(f => f !== id) : [...next, id];
  return next.length === 0 ? ['all'] : next;
}

/** 확인 대기 건수(탭 뱃지). 확인 완료·숨김·결석(확인 대상 아님)은 제외한다. */
export function countPendingReview(records: Pick<ActivityRecord, 'status'>[]): number {
  return records.filter(r => r.status !== 'completed' && r.status !== 'hidden' && r.status !== 'absent').length;
}

/** 계획을 시작 시각 → 시간대 이름 순으로 정렬한 새 배열 */
export function sortPlansByTime<T extends Pick<ActivityPlan, 'startTime' | 'timeSlot'>>(plans: readonly T[]): T[] {
  return [...plans].sort((a, b) => {
    if (a.startTime !== b.startTime) return (a.startTime || '').localeCompare(b.startTime || '');
    return (a.timeSlot || '').localeCompare(b.timeSlot || '');
  });
}

/** date 필드 기준 묶음 (입력 순서 유지) */
export function groupByDate<T extends { date: string }>(items: readonly T[]): Record<string, T[]> {
  const map: Record<string, T[]> = {};
  items.forEach(item => {
    if (!map[item.date]) map[item.date] = [];
    map[item.date].push(item);
  });
  return map;
}

/** 반 매칭에서 반 이름 고유 목록 (빈 이름 제외, 가나다순) */
export function listMatchingGroups(classMatchings: Pick<ClassMatching, 'group'>[]): string[] {
  return Array.from(
    new Set(classMatchings.map(m => m.group).filter((g): g is string => !!g))
  ).sort((a, b) => a.localeCompare(b));
}

/**
 * 달력에 행으로 그릴 당사자 — 반에 배정된 당사자만, focusUserId 가 있으면 그 한 명만.
 */
export function selectActiveClients<T extends Pick<Beneficiary, 'id'>>(
  beneficiaries: T[],
  classMatchings: Pick<ClassMatching, 'group' | 'beneficiaryId'>[],
  focusUserId: string | null,
): T[] {
  const matched = new Set(classMatchings.filter(m => m.group).map(m => m.beneficiaryId));
  const clients = beneficiaries.filter(b => matched.has(b.id));
  return focusUserId ? clients.filter(b => b.id === focusUserId) : clients;
}

/** 기관 기본 계획틀의 슬롯 이름 목록, 없으면 REQUIRED_SLOTS */
export function resolveDynamicSlots(template: { name: string }[] | undefined): string[] {
  return template?.length ? template.map(t => t.name) : REQUIRED_SLOTS;
}

/** 기존 기록의 프로그램명 고유 목록 (자동완성용, 처음 나온 순서) */
export function uniqueProgramNames(records: Pick<ActivityRecord, 'programCategory'>[]): string[] {
  return Array.from(new Set(records.filter(r => r.programCategory).map(r => r.programCategory)));
}

/** 공통 프로그램(일정 삽입) 미리보기 — 구성원 1명에 대한 적용 결과 */
export type CommonProgramInsertPreview = {
  beneficiaryId: string;
  name: string;
  /** 'split' = 겹치는 기록을 쪼개 삽입, 'create' = 공백에 새로 생성 */
  kind: 'split' | 'create';
  /** 사람이 읽을 변경 요약(슬롯·시간) */
  changes: string[];
};

/**
 * 공통 프로그램 미리보기 — 반 구성원별 적용 결과 요약(이름순).
 * planMember 는 구성원 1명의 삽입 계획(planCommonProgramInsert 를 그 달 데이터로 묶은 것).
 */
export function buildCommonProgramPreview(
  params: { group: string; date: string; winStart: string; winEnd: string; program: string },
  classMatchings: Pick<ClassMatching, 'group' | 'beneficiaryId'>[],
  beneficiaries: Pick<Beneficiary, 'id' | 'name'>[],
  planMember: (beneficiaryId: string, program: string) => Pick<MemberInsertPlan, 'kind' | 'overlapCount'>,
): CommonProgramInsertPreview[] {
  const { group, date, winStart, winEnd, program } = params;
  if (!group || !date || !winStart || !winEnd || winStart >= winEnd) return [];
  const prog = program.trim() || '(프로그램)';
  return classMatchings
    .filter(m => m.group === group)
    .map(m => {
      const name = beneficiaries.find(b => b.id === m.beneficiaryId)?.name ?? '';
      const plan = planMember(m.beneficiaryId, prog);
      const changes = plan.kind === 'create'
        ? [`신규 ${winStart}~${winEnd} ${prog}`]
        : [`${winStart}~${winEnd} ${prog} · ${plan.overlapCount}개 시간대 조정`];
      return { beneficiaryId: m.beneficiaryId, name, kind: plan.kind, changes };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 공통 프로그램 적용으로 생긴 쓰기 결과 — 실시간 스냅샷 도착 전 낙관적 반영용 */
export interface RecordWriteResult {
  deletedIds: readonly string[];
  updated: ReadonlyMap<string, Partial<ActivityRecord>>;
  created: readonly ActivityRecord[];
}

/**
 * 로컬 기록 목록에 쓰기 결과를 id 기준으로 병합한다.
 * 삭제 → 수정(존재하는 기록만) → 생성 순. 같은 id 가 이미 있으면(스냅샷이 먼저 도착) 덮어써 중복을 막는다.
 */
export function mergeRecordWrites(prev: readonly ActivityRecord[], writes: RecordWriteResult): ActivityRecord[] {
  const map = new Map(prev.map(r => [r.id, r]));
  writes.deletedIds.forEach(id => map.delete(id));
  writes.updated.forEach((fields, id) => {
    const existing = map.get(id);
    if (existing) map.set(id, { ...existing, ...fields });
  });
  writes.created.forEach(r => map.set(r.id, r));
  return Array.from(map.values());
}
