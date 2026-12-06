/**
 * 프로젝트 전역 상수
 * 여러 컴포넌트에서 공유하는 도메인 기본 상태 및 값을 한 곳에서 관리합니다.
 */

// 타임슬롯 기준
export const TIME_SLOTS = ['오전송영', '오전', '점심', '오후1', '오후2', '오후송영', '기타'] as const;
export type TimeSlot = typeof TIME_SLOTS[number];

// 일괄 입력/업로드 모달의 기본 타임슬롯 (TIME_SLOTS 에서 '기타' 제외한 6개)
export const DEFAULT_TIME_SLOTS: string[] = ['오전송영', '오전', '점심', '오후1', '오후2', '오후송영'];

// 프로그램 대분류 카테고리
export const PROGRAM_MAIN_CATEGORIES = ['내부', '외부', '협력', '송영', '기타'] as const;
export type ProgramMainCategory = typeof PROGRAM_MAIN_CATEGORIES[number];

// 활동 상태 한글 라벨
export const ACTIVITY_STATUS_LABEL = {
  planned: '예정',
  completed: '완료',
  absent: '결석',
  hidden: '숨김(삭제)',
  pending_review: '미승인/검토대기'
} as const;
export type ActivityStatus = keyof typeof ACTIVITY_STATUS_LABEL;

// 기관 자진 탈퇴 사유 카테고리 (코드 → 라벨)
// 기관관리자 탈퇴 화면 select 및 슈퍼관리자 통계 표시에서 공유
export const ORG_WITHDRAWAL_REASONS = {
  service_inconvenience: '서비스 이용 불편',
  org_closed: '기관 폐업/사업 종료',
  moved_to_other: '타 서비스로 이전',
  temporary_stop: '일시 중단 (추후 재이용)',
  etc: '기타',
} as const;
export type OrgWithdrawalReason = keyof typeof ORG_WITHDRAWAL_REASONS;

// 코드에 해당하는 라벨을 안전하게 반환 (미등록 코드는 코드 원문 또는 '기타')
export const getWithdrawalReasonLabel = (reason?: string): string => {
  if (!reason) return ORG_WITHDRAWAL_REASONS.etc;
  return (ORG_WITHDRAWAL_REASONS as Record<string, string>)[reason] ?? reason;
};
