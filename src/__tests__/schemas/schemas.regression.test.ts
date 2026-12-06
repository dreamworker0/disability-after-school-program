/**
 * Zod 스키마 회귀 테스트 — AI_RULES.md 의 safeParse/.catch fallback 정책이
 * 실제로 작동하는지 표 기반으로 검증한다.
 *
 * 새 스키마를 추가하면 본 파일에 4종 케이스 (정상 / 누락 / 타입불일치 / fallback) 를 같이 추가하세요.
 */
import { describe, it, expect } from 'vitest';
import {
  BeneficiarySchema,
  userSchema,
  organizationSchema,
  ProgramSchema,
  ActivityRecordSchema,
  ActivityPlanSchema,
} from '@/schemas';
import { DEFAULT_ALLOTTED_HOURS } from '@/schemas/beneficiary';
import { CityHoursSettingSchema } from '@/types/cityHoursSetting';
import { ScheduleSettingSchema } from '@/types/scheduleSetting';
import { BeneficiaryMonthlyActivitySchema } from '@/types/beneficiaryMonthlyActivity';

type Case<T> = {
  name: string;
  input: unknown;
  expectSuccess: boolean;
  /** parse 성공 시 fallback 이 정상 적용됐는지 확인 */
  assertParsed?: (parsed: T) => void;
};

const runTable = <T>(schema: { safeParse: (v: unknown) => { success: boolean; data?: T } }, cases: Case<T>[]) => {
  for (const c of cases) {
    it(c.name, () => {
      const result = schema.safeParse(c.input);
      expect(result.success).toBe(c.expectSuccess);
      if (result.success && c.assertParsed && result.data) {
        c.assertParsed(result.data);
      }
    });
  }
};

describe('BeneficiarySchema', () => {
  runTable(BeneficiarySchema, [
    {
      name: '정상 입력은 통과',
      input: {
        id: 'b1',
        orgId: 'o1',
        name: '홍길동',
        birthDate: '2000-01-01',
        gender: '남',
        allottedHours: 132,
        disabilityType: '지체',
        isActive: true,
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      },
      expectSuccess: true,
    },
    {
      name: '필수 필드 타입 불일치도 .catch fallback 으로 통과 (렌더 크래시 방지)',
      input: {
        id: 123,
        orgId: null,
        name: undefined,
        birthDate: 'bad',
        gender: 999,
        allottedHours: 'NaN',
        disabilityType: false,
        isActive: 'yes',
        createdAt: null,
        updatedAt: null,
      },
      expectSuccess: true,
      assertParsed: (b) => {
        expect(b.name).toBe('이름 없음');
        expect(b.gender).toBe('남');
        expect(b.allottedHours).toBe(DEFAULT_ALLOTTED_HOURS);
        expect(b.isActive).toBe(true);
      },
    },
    {
      name: 'null 전체 입력은 실패 (객체 자체 형태 위반)',
      input: null,
      expectSuccess: false,
    },
  ]);
});

describe('userSchema 존재 확인 (스키마 import 회귀)', () => {
  it('userSchema 는 safeParse 가능해야 함', () => {
    expect(typeof userSchema.safeParse).toBe('function');
  });
});

describe('organizationSchema 존재 확인', () => {
  it('organizationSchema 는 safeParse 가능해야 함', () => {
    expect(typeof organizationSchema.safeParse).toBe('function');
  });
});

describe('organizationSchema lat/lng 좌표 파싱', () => {
  const parse = (input: unknown) => organizationSchema.safeParse(input);
  const base = { id: 'o1', name: '기관', applicantUid: 'u1' };

  it('숫자 좌표는 그대로 통과', () => {
    const r = parse({ ...base, lat: 37.5, lng: 127.0 });
    expect(r.success && r.data.lat).toBe(37.5);
    expect(r.success && r.data.lng).toBe(127.0);
  });

  it('문자열 좌표는 숫자로 변환', () => {
    const r = parse({ ...base, lat: '37.5', lng: '127.0' });
    expect(r.success && r.data.lat).toBe(37.5);
  });

  it('빈 문자열/null 은 0 이 아니라 undefined (Null Island 방지)', () => {
    const empty = parse({ ...base, lat: '', lng: null });
    expect(empty.success && empty.data.lat).toBeUndefined();
    expect(empty.success && empty.data.lng).toBeUndefined();
  });

  it('좌표 누락 시 undefined', () => {
    const r = parse(base);
    expect(r.success && r.data.lat).toBeUndefined();
  });
});

/** Firestore Timestamp 를 흉내내는 객체 (toDate 메서드 보유) */
const fakeTimestamp = (iso: string) => ({ toDate: () => new Date(iso) });

describe('ProgramSchema', () => {
  runTable(ProgramSchema, [
    {
      name: '정상 입력은 통과',
      input: { id: 'p1', orgId: 'o1', subCategory: '미술', midCategory: '여가', mainCategory: '문화', isActive: true, createdAt: '2026-01-01' },
      expectSuccess: true,
    },
    {
      name: '타입 불일치도 fallback 으로 통과',
      input: { id: 1, orgId: null, subCategory: false, mainCategory: undefined, isActive: 'yes', createdAt: 123 },
      expectSuccess: true,
      assertParsed: (p) => {
        expect(p.mainCategory).toBe('기타');
        expect(p.isActive).toBe(true);
      },
    },
    {
      name: 'createdAt 이 Firestore Timestamp 여도 ISO 문자열로 변환',
      input: { id: 'p2', orgId: 'o1', subCategory: 'a', midCategory: 'b', mainCategory: 'c', isActive: true, createdAt: fakeTimestamp('2026-03-01T00:00:00.000Z') },
      expectSuccess: true,
      assertParsed: (p) => {
        expect(p.createdAt).toBe('2026-03-01T00:00:00.000Z');
      },
    },
    { name: 'null 전체 입력은 실패', input: null, expectSuccess: false },
  ]);
});

describe('ActivityPlanSchema', () => {
  runTable(ActivityPlanSchema, [
    {
      name: '정상 입력은 통과',
      input: { id: 'ap1', orgId: 'o1', date: '2026-01-01', createdBy: 'u1', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      expectSuccess: true,
    },
    {
      name: 'createdAt/updatedAt 이 Timestamp 여도 ISO 문자열로 변환',
      input: { id: 'ap2', orgId: 'o1', date: '2026-01-01', createdBy: 'u1', createdAt: fakeTimestamp('2026-02-02T00:00:00.000Z'), updatedAt: fakeTimestamp('2026-02-03T00:00:00.000Z') },
      expectSuccess: true,
      assertParsed: (ap) => {
        expect(ap.createdAt).toBe('2026-02-02T00:00:00.000Z');
        expect(ap.updatedAt).toBe('2026-02-03T00:00:00.000Z');
      },
    },
    { name: 'null 전체 입력은 실패', input: null, expectSuccess: false },
  ]);
});

describe('CityHoursSettingSchema', () => {
  runTable(CityHoursSettingSchema, [
    {
      name: 'cityHours 문자열도 숫자로 coerce, 타입불일치 fallback',
      input: { id: 'c1', effectiveFrom: '2026-01', cityHours: '40', createdAt: 123 },
      expectSuccess: true,
      assertParsed: (s) => { expect(s.cityHours).toBe(40); },
    },
    {
      name: 'createdAt 이 Timestamp 여도 ISO 문자열로 변환',
      input: { id: 'c2', effectiveFrom: '2026-01', cityHours: 40, createdAt: fakeTimestamp('2026-05-05T00:00:00.000Z') },
      expectSuccess: true,
      assertParsed: (s) => { expect(s.createdAt).toBe('2026-05-05T00:00:00.000Z'); },
    },
    { name: 'null 전체 입력은 실패', input: null, expectSuccess: false },
  ]);
});

describe('ScheduleSettingSchema', () => {
  runTable(ScheduleSettingSchema, [
    {
      name: 'boolean 타입불일치는 false fallback',
      input: { id: 's1', effectiveFrom: '2026-01', excludeWeekends: 'yes', excludeHolidays: 1 },
      expectSuccess: true,
      assertParsed: (s) => {
        expect(s.excludeWeekends).toBe(false);
        expect(s.excludeHolidays).toBe(false);
      },
    },
    { name: 'null 전체 입력은 실패', input: null, expectSuccess: false },
  ]);
});

describe('BeneficiaryMonthlyActivitySchema', () => {
  runTable(BeneficiaryMonthlyActivitySchema, [
    {
      name: 'cityHoursEnabled 누락 시 false, updatedAt Timestamp 변환',
      input: { id: 'm1', orgId: 'o1', beneficiaryId: 'b1', yearMonth: '2026-01', updatedAt: fakeTimestamp('2026-06-06T00:00:00.000Z') },
      expectSuccess: true,
      assertParsed: (m) => {
        expect(m.cityHoursEnabled).toBe(false);
        expect(m.updatedAt).toBe('2026-06-06T00:00:00.000Z');
      },
    },
    { name: 'null 전체 입력은 실패', input: null, expectSuccess: false },
  ]);
});

describe('ActivityRecordSchema', () => {
  runTable(ActivityRecordSchema, [
    {
      name: '정상 입력은 통과',
      input: { id: 'ar1', orgId: 'o1', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: '2026-01-01', programCategory: '미술', supportContent: '지원', createdBy: 'u1', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      expectSuccess: true,
    },
    {
      name: 'createdAt/updatedAt 이 Timestamp 여도 ISO 문자열로 변환',
      input: { id: 'ar2', orgId: 'o1', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: '2026-01-01', programCategory: '미술', supportContent: '지원', createdBy: 'u1', createdAt: fakeTimestamp('2026-04-04T00:00:00.000Z'), updatedAt: fakeTimestamp('2026-04-05T00:00:00.000Z') },
      expectSuccess: true,
      assertParsed: (ar) => {
        expect(ar.createdAt).toBe('2026-04-04T00:00:00.000Z');
        expect(ar.updatedAt).toBe('2026-04-05T00:00:00.000Z');
      },
    },
    {
      name: '타입 불일치도 fallback 으로 통과',
      input: { id: 1, orgId: null, paymentApproved: 'yes', createdAt: null, updatedAt: null },
      expectSuccess: true,
      assertParsed: (ar) => {
        expect(ar.paymentApproved).toBe(false);
      },
    },
    { name: 'null 전체 입력은 실패', input: null, expectSuccess: false },
  ]);
});
