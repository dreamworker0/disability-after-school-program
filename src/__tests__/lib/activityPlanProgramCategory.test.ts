import { describe, it, expect } from 'vitest';
import {
  buildProgramCategoryMap,
  enrichPlanCategory,
  buildRecoveryMapFromPlans,
  resolveNewProgramDefaults,
} from '../../lib/activityPlanProgramCategory';
import { ProgramSchema } from '../../schemas/program';
import { ActivityPlanSchema, ActivityPlanFormDataSchema } from '../../schemas/activityPlan';
import type { Program } from '../../types/program';
import type { ActivityPlan } from '../../types/activityPlan';

const prog = (over: Partial<Program>): Program => ProgramSchema.parse(over);
const plan = (over: Record<string, unknown>): ActivityPlan => ActivityPlanSchema.parse(over);

describe('activityPlanProgramCategory', () => {
  describe('buildProgramCategoryMap', () => {
    it('프로그램명 → {대분류, 중분류} 로 매핑하고 이름 없는 항목은 건너뛴다', () => {
      const map = buildProgramCategoryMap([
        prog({ subCategory: '걷기운동', mainCategory: '외부', midCategory: '건강' }),
        prog({ subCategory: '', mainCategory: '내부', midCategory: '' }),
      ]);
      expect(map.get('걷기운동')).toEqual({ main: '외부', mid: '건강' });
      expect(map.size).toBe(1);
    });
  });

  describe('enrichPlanCategory', () => {
    const map = buildProgramCategoryMap([
      prog({ subCategory: '걷기운동', mainCategory: '외부', midCategory: '건강' }),
    ]);

    it('분류표에 있는 프로그램이면 대분류/중분류를 채운다', () => {
      const p = ActivityPlanFormDataSchema.parse({ program: '걷기운동' });
      const enriched = enrichPlanCategory(p, map);
      expect(enriched.programMainCategory).toBe('외부');
      expect(enriched.programMidCategory).toBe('건강');
    });

    it('program 이 없으면 원본을 그대로 반환한다', () => {
      const p = ActivityPlanFormDataSchema.parse({ program: null });
      expect(enrichPlanCategory(p, map)).toBe(p);
    });

    it('분류표에 없는 프로그램이면 원본을 그대로 반환한다', () => {
      const p = ActivityPlanFormDataSchema.parse({ program: '없는프로그램' });
      const enriched = enrichPlanCategory(p, map);
      expect(enriched).toBe(p);
      expect(enriched.programMainCategory).toBeUndefined();
    });
  });

  describe('buildRecoveryMapFromPlans / resolveNewProgramDefaults', () => {
    const plans: ActivityPlan[] = [
      plan({ program: '걷기운동', programMainCategory: '외부', programMidCategory: '건강' }),
      plan({ program: '걷기운동', programMainCategory: '내부' }), // 중복 — 최초값 유지
      plan({ program: '요가', programMainCategory: null }), // 저장된 분류 없음 → 복원 불가
    ];

    it('저장된 대분류가 있는 프로그램만, 최초값으로 복원 맵을 만든다', () => {
      const rec = buildRecoveryMapFromPlans(plans);
      expect(rec.get('걷기운동')).toEqual({ main: '외부', mid: '건강' });
      expect(rec.has('요가')).toBe(false);
    });

    it('삭제된 프로그램은 저장된 대분류(외부)로 복원, 없으면 기타로 폴백한다', () => {
      const defaults = resolveNewProgramDefaults(['걷기운동', '요가', '신규프로그램'], plans);
      expect(defaults).toEqual([
        { subCategory: '걷기운동', mainCategory: '외부', midCategory: '건강' },
        { subCategory: '요가', mainCategory: '기타', midCategory: '' },
        { subCategory: '신규프로그램', mainCategory: '기타', midCategory: '' },
      ]);
    });
  });

  describe('ActivityPlanSchema roundtrip', () => {
    it('신규 필드를 통과시키고, 없으면 null 로 폴백한다', () => {
      const withCat = ActivityPlanSchema.safeParse({ program: 'x', programMainCategory: '외부', programMidCategory: '건강' });
      expect(withCat.success).toBe(true);
      expect(withCat.success && withCat.data.programMainCategory).toBe('외부');

      // nullish 필드는 값이 없으면 undefined (catch(null)은 파싱 오류 시에만 적용)
      const without = ActivityPlanSchema.safeParse({ program: 'x' });
      expect(without.success).toBe(true);
      expect(without.success && without.data.programMainCategory).toBeUndefined();
    });
  });
});
