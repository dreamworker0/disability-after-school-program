import { z } from 'zod';

// 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다.
// 활동계획·반편성의 기초 데이터이므로 누락/오염 시에도 빈 값으로 폴백한다.
export const ClassMatchingSchema = z.object({
  id: z.string().catch(''),
  organizationId: z.string().catch(''),
  yearMonth: z.string().catch(''),     // 'YYYY-MM'
  group: z.string().catch(''),
  beneficiaryId: z.string().catch(''),
  staffId: z.string().catch(''),       // 하위 호환용 (첫 번째 담당인력)
  staffIds: z.array(z.string()).optional().catch(undefined),   // 복수 담당인력 목록
  staffNameOverride: z.string().optional().catch(undefined),   // 미등록(퇴사 등) 담당자 이름 — 등록 직원이 없을 때 출력 담당자명으로 사용
  reasonForReducedHours: z.string().optional().catch(undefined),
  authorName: z.string().optional().catch(undefined),
  createdAt: z.string().optional().catch(undefined),
});

/** 월별 반 배정 */
export type ClassMatching = z.infer<typeof ClassMatchingSchema>;

/**
 * 이 매칭이 실제로 무언가를 담고 있는가 (= 저장할 가치가 있는가).
 *
 * 반별 매칭 화면은 그 달의 모든 활성 이용자에 대해 빈 행을 만들어 둔다(미배정 칸에
 * 보여 주려고). 그 빈 행까지 저장하면 배정 정보가 하나도 없는 문서가 이용자 수만큼,
 * 매달 쌓인다 — 화면 조회는 전건 스캔이고, 고아 정리·진단 스크립트가 훑어야 할
 * 문서도 그만큼 늘어난다.
 *
 * 저장 경로(`useClassMatchingManager`)와 정리 스크립트
 * (`scripts/cleanup-empty-class-matchings.ts`)가 **같은 기준**을 쓰도록 여기 둔다.
 * 각자 판정하면 "앱은 안 만드는데 스크립트는 못 찾는" 상태로 갈라진다.
 *
 * 판정 대상은 사용자가 입력하는 필드뿐이다. beneficiaryId·yearMonth·organizationId·
 * authorName·createdAt 은 행을 만들면 자동으로 붙는 값이라 '내용'으로 세지 않는다.
 */
export function hasClassMatchingContent(m: Pick<ClassMatching,
  'group' | 'staffId' | 'staffIds' | 'staffNameOverride' | 'reasonForReducedHours'
>): boolean {
  return !!(
    m.group?.trim()
    || m.staffId?.trim()
    || m.staffIds?.some(id => id?.trim())
    || m.staffNameOverride?.trim()
    || m.reasonForReducedHours?.trim()
  );
}
