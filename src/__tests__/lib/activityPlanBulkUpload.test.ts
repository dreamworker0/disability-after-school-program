import { describe, it, expect } from 'vitest';
import {
  parseActivityPlanBulkUploadRows,
  type ActivityPlanBulkUploadRow,
} from '../../lib/activityPlanBulkUpload';

// 라벨→id 매핑 (등록된 하루계획틀)
const labelMap: Record<string, string> = { 기본형: 'tmpl-1', 심화형: 'tmpl-2' };

// 완전한 유효 행을 만드는 헬퍼
const row = (o: Partial<ActivityPlanBulkUploadRow>): ActivityPlanBulkUploadRow => ({
  날짜: '2024-05-01',
  배정반: 'A',
  하루계획틀: '기본형',
  '오전/오후': '오전',
  프로그램: '미술교실',
  ...o,
});

describe('parseActivityPlanBulkUploadRows', () => {
  it('유효한 행을 ActivityPlanFormData 로 변환한다', () => {
    const { newPlans, errors } = parseActivityPlanBulkUploadRows([row({})], labelMap);
    expect(errors).toEqual([]);
    expect(newPlans).toEqual([
      {
        date: '2024-05-01',
        group: 'A',
        dailyPlanTemplateLabel: '기본형',
        timeSlot: '오전',
        program: '미술교실',
      },
    ]);
  });

  it('날짜는 앞 10자리만 사용한다(타임스탬프 잘라내기)', () => {
    const { newPlans } = parseActivityPlanBulkUploadRows(
      [row({ 날짜: '2024-05-01T00:00:00.000Z' })],
      labelMap,
    );
    expect(newPlans[0].date).toBe('2024-05-01');
  });

  it('숫자 셀 값도 문자열로 변환한다', () => {
    const { newPlans } = parseActivityPlanBulkUploadRows(
      [row({ 배정반: 1 as unknown as string, 프로그램: 2 as unknown as string })],
      labelMap,
    );
    expect(newPlans[0].group).toBe('1');
    expect(newPlans[0].program).toBe('2');
  });

  it("하루계획틀이 '(기본)' 이면 매핑 검증 없이 통과하고 라벨을 보존한다", () => {
    const { newPlans, errors } = parseActivityPlanBulkUploadRows(
      [row({ 하루계획틀: '(기본)' })],
      labelMap,
    );
    expect(errors).toEqual([]);
    expect(newPlans[0].dailyPlanTemplateLabel).toBe('(기본)');
  });

  it('하루계획틀이 비어 있으면 라벨은 null 이 된다', () => {
    const { newPlans, errors } = parseActivityPlanBulkUploadRows(
      [row({ 하루계획틀: '' })],
      labelMap,
    );
    expect(errors).toEqual([]);
    expect(newPlans[0].dailyPlanTemplateLabel).toBeNull();
  });

  it('등록되지 않은 하루계획틀은 차단성 오류를 추가하고 그 행을 건너뛴다', () => {
    const { newPlans, errors } = parseActivityPlanBulkUploadRows(
      [row({ 하루계획틀: '없는틀' })],
      labelMap,
    );
    expect(newPlans).toEqual([]);
    expect(errors).toEqual(['2행: 하루계획틀 "없는틀"을 찾을 수 없습니다.']);
  });

  it('오류 행 번호는 엑셀 기준(인덱스+2)이다', () => {
    const { errors } = parseActivityPlanBulkUploadRows(
      [row({}), row({ 하루계획틀: '없는틀' })],
      labelMap,
    );
    // 두 번째 행 → 3행
    expect(errors).toEqual(['3행: 하루계획틀 "없는틀"을 찾을 수 없습니다.']);
  });

  it.each([
    ['날짜', { 날짜: '' }],
    ['배정반', { 배정반: '' }],
    ['오전/오후', { '오전/오후': '' }],
    ['프로그램', { 프로그램: '' }],
  ])('필수 항목 %s 누락 시 해당 행을 조용히 무시한다', (_label, override) => {
    const { newPlans, errors } = parseActivityPlanBulkUploadRows(
      [row(override as Partial<ActivityPlanBulkUploadRow>)],
      labelMap,
    );
    expect(newPlans).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('빈 입력은 빈 결과를 반환한다', () => {
    const { newPlans, errors } = parseActivityPlanBulkUploadRows([], labelMap);
    expect(newPlans).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('유효 행과 오류 행이 섞이면 유효 행도 수집하고 오류도 보고한다', () => {
    const { newPlans, errors } = parseActivityPlanBulkUploadRows(
      [
        row({ 배정반: 'A' }),
        row({ 하루계획틀: '없는틀' }),
        row({ 배정반: 'B', 하루계획틀: '심화형' }),
      ],
      labelMap,
    );
    expect(newPlans).toHaveLength(2);
    expect(newPlans.map(p => p.group)).toEqual(['A', 'B']);
    expect(errors).toEqual(['3행: 하루계획틀 "없는틀"을 찾을 수 없습니다.']);
  });
});
