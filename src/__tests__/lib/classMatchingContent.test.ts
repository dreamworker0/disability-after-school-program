/**
 * hasClassMatchingContent — 저장할 가치가 있는 매칭인가
 *
 * 반별 매칭 화면은 그 달의 모든 활성 이용자에 대해 빈 행을 만들어 둔다(미배정 칸용).
 * 그 빈 행까지 저장하면 배정 정보가 하나도 없는 문서가 이용자 수만큼 매달 쌓이고,
 * 다음 달에도 전월 이월로 복제된다.
 *
 * 이 판정은 앱(useClassMatchingManager)과 정리 스크립트
 * (scripts/cleanup-empty-class-matchings.ts)가 **함께** 쓴다. 갈라지면
 * "앱은 안 만드는데 스크립트는 못 찾는" 상태가 된다.
 */
import { describe, it, expect } from 'vitest';
import { hasClassMatchingContent } from '../../types/classMatching';

describe('hasClassMatchingContent', () => {
  it('아무 배정 정보도 없으면 빈 것으로 본다', () => {
    expect(hasClassMatchingContent({
      group: '', staffId: '', staffIds: [], staffNameOverride: '', reasonForReducedHours: '',
    })).toBe(false);
  });

  it('필드가 아예 없어도 빈 것으로 본다', () => {
    expect(hasClassMatchingContent({ group: '', staffId: '' })).toBe(false);
  });

  it('공백만 있는 값은 내용으로 치지 않는다', () => {
    expect(hasClassMatchingContent({
      group: '   ', staffId: '', staffIds: ['  '], staffNameOverride: ' ',
    })).toBe(false);
  });

  it.each([
    ['반 배정', { group: 'A반', staffId: '' }],
    ['담당자(단일)', { group: '', staffId: 's1' }],
    ['담당자(복수)', { group: '', staffId: '', staffIds: ['s1'] }],
    ['미등록 담당자명', { group: '', staffId: '', staffNameOverride: '퇴사한 김선생' }],
    ['축소 사유', { group: '', staffId: '', reasonForReducedHours: '병원 일정' }],
  ])('%s 가 있으면 내용이 있는 것으로 본다', (_label, m) => {
    expect(hasClassMatchingContent(m)).toBe(true);
  });

  it('행을 만들면 자동으로 붙는 값(작성자·이용자ID 등)은 내용으로 치지 않는다', () => {
    // beneficiaryId/yearMonth/authorName/createdAt 은 판정 대상이 아니다.
    expect(hasClassMatchingContent({ group: '', staffId: '' })).toBe(false);
  });
});
