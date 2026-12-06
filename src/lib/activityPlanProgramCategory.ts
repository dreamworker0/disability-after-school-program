/**
 * 활동계획에 프로그램 대분류/중분류를 denormalize 하고, 분류표에서 삭제된
 * 프로그램이 계획 재저장으로 재등록될 때 원래 분류(예: 외부)를 복원하기 위한
 * 순수 로직. (React/Firestore 비의존 — 단위 테스트 용이)
 */
import type { Program } from '../types/program';
import type { ActivityPlan, ActivityPlanFormData } from '../types/activityPlan';

export interface ProgramCategory {
  main: string;
  mid: string;
}

/** 현재 프로그램 목록(programObjects) → 프로그램명(subCategory) → {대분류, 중분류} 맵 */
export function buildProgramCategoryMap(programObjects: Program[]): Map<string, ProgramCategory> {
  const map = new Map<string, ProgramCategory>();
  for (const p of programObjects) {
    if (p.subCategory) map.set(p.subCategory, { main: p.mainCategory, mid: p.midCategory || '' });
  }
  return map;
}

/**
 * 저장 직전 계획에 프로그램 대분류/중분류를 채운다.
 * program 이 비었거나 분류표에 없으면 원본을 그대로 반환한다.
 */
export function enrichPlanCategory(
  plan: ActivityPlanFormData,
  categoryMap: Map<string, ProgramCategory>
): ActivityPlanFormData {
  if (!plan.program) return plan;
  const c = categoryMap.get(plan.program);
  if (!c) return plan;
  return { ...plan, programMainCategory: c.main, programMidCategory: c.mid || null };
}

/** 로드된 계획들에서 program명 → 저장된 {대분류, 중분류} 복원 맵 (값이 있는 것만, 최초값 우선) */
export function buildRecoveryMapFromPlans(plans: ActivityPlan[]): Map<string, ProgramCategory> {
  const map = new Map<string, ProgramCategory>();
  for (const pl of plans) {
    if (pl.program && pl.programMainCategory && !map.has(pl.program)) {
      map.set(pl.program, { main: pl.programMainCategory, mid: pl.programMidCategory || '' });
    }
  }
  return map;
}

/**
 * 재등록 대상 신규 프로그램명들의 기본 분류를 결정한다.
 * 로드된 계획에 저장된 원래 분류가 있으면 그 값으로 복원, 없으면 '기타'.
 */
export function resolveNewProgramDefaults(
  newNames: string[],
  plans: ActivityPlan[]
): { subCategory: string; mainCategory: string; midCategory: string }[] {
  const recover = buildRecoveryMapFromPlans(plans);
  return newNames.map(name => {
    const rec = recover.get(name);
    return { subCategory: name, mainCategory: rec?.main ?? '기타', midCategory: rec?.mid ?? '' };
  });
}
