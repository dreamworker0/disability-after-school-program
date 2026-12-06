/**
 * 이용자(beneficiaries)를 참조하는 컬렉션 목록 — **단일 진실(single source of truth)**.
 *
 * 삭제 가드·진단 스크립트·정리 스크립트가 각자 목록을 들고 있으면 반드시 갈라진다
 * ("가드는 막았는데 정리는 못 찾는" 상태). 새 컬렉션이 이용자를 참조하게 되면
 * **여기에만** 추가하면 세 곳이 함께 갱신된다.
 *
 * 이 파일은 의존성이 없는 순수 데이터다. 클라이언트(firebase/firestore)와
 * 스크립트(firebase-admin) 양쪽에서 그대로 import 할 수 있도록 유지할 것.
 *
 * ⚠️ Cloud Functions 는 별도 패키지라 이 파일을 직접 import 할 수 없다.
 * `functions/package.json` 의 prebuild 가 `functions/src/utils/beneficiaryReferences.ts` 로
 * **복사**한다 — 그쪽은 생성물이므로 편집하지 말고 항상 이 파일만 고칠 것.
 * (import 를 추가하면 복사본이 깨진다. 순수 데이터를 유지해야 하는 이유이기도 하다)
 */

/**
 * 참조가 발견됐을 때의 처리 방침.
 * - `block`   : 이용자 삭제를 막는다. 자식이 보존 대상(법적 증빙·정산 근거)일 때.
 * - `cascade` : 이용자와 함께 지운다. 자식이 이용자 없이는 의미가 없을 때.
 */
export type BeneficiaryRefPolicy = 'block' | 'cascade';

export interface BeneficiaryReference {
  /** Firestore 컬렉션 이름 */
  collection: string;
  /** 이용자 문서 ID를 담는 필드명 */
  field: string;
  /**
   * 기관 격리 필드명. 컬렉션마다 다르다 —
   * 대부분 `orgId`, classMatchings 등 일부는 `organizationId`.
   * (`.agent/rules/coding-conventions.md` §3.3)
   */
  orgField: 'orgId' | 'organizationId';
  /** 처리 방침 */
  policy: BeneficiaryRefPolicy;
  /** 사용자에게 보여줄 이름 */
  label: string;
  /** 이 방침을 택한 이유 (문서화용) */
  reason: string;
  /**
   * 차단 판단에서 **제외할** 문서 조건 (선택, `block` 정책에만 의미가 있다).
   *
   * 화면 편의를 위해 만들어지는 '빈' 문서가 보존 대상처럼 세어져 삭제를 영구히
   * 막는 것을 방지한다. 판정은 fail-closed 여야 하므로 "이 값이 아닌 것"을 직접
   * 세지 않는다 — Firestore 의 `!=` 는 **필드가 없는 문서까지 제외**해서, status
   * 필드가 빠진 레거시 기록을 "없는 것"으로 취급해 버린다. 대신 전체 건수에서
   * 이 조건에 **정확히 일치하는** 건수를 빼는 방식으로 센다.
   * (자세한 계산은 `beneficiaryDeletionGuard.ts` 참고)
   */
  ignoreWhen?: { field: string; value: string };
}

export const BENEFICIARY_REFERENCES: readonly BeneficiaryReference[] = [
  {
    collection: 'activityRecords',
    field: 'beneficiaryId',
    orgField: 'orgId',
    policy: 'block',
    label: '활동기록',
    reason: '바우처 정산 근거이자 법적 증빙. 삭제 대신 종결일자 설정으로 처리해야 한다.',
    // status:'hidden' 은 기록이 아니라 **툼스톤**이다. 활동기록 모달에서 빈 슬롯을
    // 지우면(=화면에서 감추면) 내용이 전부 빈 문서가 서버에 생긴다
    // (`useActivityRecordModal.ts` handleSlotDelete). 이걸 세면 기록을 한 줄도
    // 쓴 적 없는 이용자가 "활동기록 1건"으로 영구히 삭제 불가가 된다.
    // 표시·집계 경로는 이미 전부 `status !== 'hidden'` 으로 거른다 — 가드만 예외였다.
    ignoreWhen: { field: 'status', value: 'hidden' },
  },
  {
    collection: 'activityPlans',
    field: 'beneficiaryId',
    orgField: 'orgId',
    policy: 'cascade',
    label: '활동계획',
    reason: '수행 전 계획이라 보존 의무가 없고, 대상 이용자가 없으면 의미가 없다.',
  },
  {
    collection: 'beneficiaryMonthlyActivities',
    field: 'beneficiaryId',
    orgField: 'orgId',
    policy: 'cascade',
    label: '월별 활동정보',
    reason: '계획틀 지정·시비 적용 여부 등 이용자에 종속된 설정값이다.',
  },
  {
    collection: 'classMatchings',
    field: 'beneficiaryId',
    orgField: 'organizationId',
    policy: 'cascade',
    label: '반별 매칭',
    reason: '반 배정 정보. 이용자 없이 의미가 없고, 남으면 화면에 문서 ID가 노출된다.',
  },
];

/** 삭제를 차단해야 하는 참조들 */
export const BLOCKING_BENEFICIARY_REFERENCES = BENEFICIARY_REFERENCES.filter(r => r.policy === 'block');

/** 이용자와 함께 지워야 하는 참조들 */
export const CASCADE_BENEFICIARY_REFERENCES = BENEFICIARY_REFERENCES.filter(r => r.policy === 'cascade');

/**
 * 목록에 **의도적으로 넣지 않은** 참조.
 *
 * - `voucherPayments` : 이용자를 ID가 아니라 이름(`beneficiaryName`)으로만 참조한다.
 *   동명이인·공백 표기 차이 때문에 ID 기준으로 안전하게 매칭할 수 없어 가드 대상에서 뺐다.
 *   (`monthlyReportCalculations.ts` 가 이름 정규화로 대조하는 이유이기도 하다)
 * - `beneficiaries/{id}/hourHistories` : 서브컬렉션이라 부모 삭제 경로가 직접 처리한다.
 * - `groups.beneficiaryIds` : 레거시 컬렉션. 앱 코드는 2026-08 에 제거됐고 규칙도 읽기 전용이라
 *   새 참조가 생기지 않는다. 남은 문서는 기관 영구삭제 시 purgeOrganizationData 가 정리한다.
 */
export const BENEFICIARY_REFERENCE_EXCLUSIONS = ['voucherPayments', 'hourHistories', 'groups'] as const;
