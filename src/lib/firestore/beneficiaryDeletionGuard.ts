/**
 * 이용자 삭제 가드 — 보존 대상 자식이 남아 있으면 삭제를 막는다.
 *
 * 설계 원칙:
 * 1. 검사는 **저장 계층**에 둔다. `deleteBeneficiary` 자신이 호출하므로
 *    화면·일괄 처리 등 어떤 호출부도 빠뜨릴 수 없다.
 * 2. 삭제는 **fail-closed**. 확인에 실패했을 때 잘못 허용하면 되돌릴 수 없는
 *    고아가 남지만, 잘못 막으면 잠시 후 다시 시도하면 그만이다.
 *
 * Firestore 규칙으로는 강제할 수 없다 — rules 는 "다른 컬렉션에 참조가 없음"을
 * 증명할 수 없기 때문이다. 그래서 차단은 여기서, 탐지는 진단 스크립트가 맡는다.
 */
import { collection, query, where, getCountFromServer, getDocs, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { logger } from '../logger';
import { BLOCKING_BENEFICIARY_REFERENCES, type BeneficiaryReference } from './beneficiaryReferences';

export interface BeneficiaryReferenceCount {
  label: string;
  collection: string;
  count: number;
}

/** 보존 대상 자식이 남아 있어 삭제할 수 없음 */
export class BeneficiaryDeletionBlockedError extends Error {
  constructor(public readonly blocks: BeneficiaryReferenceCount[]) {
    super(`이용자를 삭제할 수 없습니다: ${blocks.map(b => `${b.label} ${b.count}건`).join(', ')}`);
    this.name = 'BeneficiaryDeletionBlockedError';
  }
}

/** 참조 여부를 확인하지 못함 — 확인 불가 시에는 삭제를 진행하지 않는다 */
export class BeneficiaryDeletionCheckFailedError extends Error {
  constructor(public readonly collectionName: string, cause?: unknown) {
    super(`참조 확인에 실패했습니다 (${collectionName})`);
    this.name = 'BeneficiaryDeletionCheckFailedError';
    this.cause = cause;
  }
}

/**
 * 집계 쿼리가 막힌 환경에서 문서를 직접 훑을 때의 상한.
 * 이 수만큼 읽고도 판정하지 못하면 "확인 불가"로 던진다(추정으로 통과시키지 않는다).
 */
const FALLBACK_SCAN_LIMIT = 100;

/**
 * 한 컬렉션에서 이 이용자를 참조하는 문서 수를 센다.
 *
 * `ref.ignoreWhen` 이 있으면 그 조건에 해당하는 문서(예: status:'hidden' 툼스톤)는
 * 실제 데이터가 아니므로 차단 판단에서 뺀다. **빼는 방식이 중요하다** —
 * `where(field, '!=', value)` 로 직접 세면 Firestore 가 그 필드 자체가 없는 문서까지
 * 결과에서 제외해, status 가 없는 레거시 기록이 "0건"으로 보여 삭제가 통과된다(fail-open).
 * 그래서 전체 건수에서 **정확히 일치하는** 건수를 빼, 미지의 값은 항상 실제 데이터로 센다.
 *
 * 집계 쿼리가 막힌 환경에서는 문서를 직접 읽어 분류한다. 상한까지 읽고도 실제
 * 데이터를 못 찾았고 더 남아 있을 수 있으면 던진다(추정으로 통과시키지 않는다).
 */
async function countReferences(
  ref: BeneficiaryReference,
  orgId: string,
  beneficiaryId: string
): Promise<number> {
  const q = query(
    collection(db, ref.collection),
    where(ref.orgField, '==', orgId),
    where(ref.field, '==', beneficiaryId)
  );

  try {
    const total = (await getCountFromServer(q)).data().count;
    if (!ref.ignoreWhen || total === 0) return total;
    // 등가 필터만 추가하므로 복합 인덱스 없이 단일필드 인덱스로 충족된다.
    const ignoredQ = query(q, where(ref.ignoreWhen.field, '==', ref.ignoreWhen.value));
    const ignored = (await getCountFromServer(ignoredQ)).data().count;
    return Math.max(0, total - ignored);
  } catch (aggErr) {
    logger.warn(`[deletion-guard] ${ref.collection} 집계 실패, 문서 확인으로 폴백`, aggErr);
    try {
      // 제외 조건이 없으면 "1건 이상인가"만 알면 충분하다.
      if (!ref.ignoreWhen) {
        const snap = await getDocs(query(q, limit(1)));
        return snap.size;
      }
      const { field, value } = ref.ignoreWhen;
      const snap = await getDocs(query(q, limit(FALLBACK_SCAN_LIMIT)));
      const real = snap.docs.filter(d => d.get(field) !== value).length;
      if (real > 0) return real;
      // 상한을 꽉 채웠다면 그 뒤에 실제 데이터가 더 있을 수 있다 — 통과시키지 않는다.
      if (snap.size >= FALLBACK_SCAN_LIMIT) {
        throw new BeneficiaryDeletionCheckFailedError(ref.collection);
      }
      return 0;
    } catch (err) {
      if (err instanceof BeneficiaryDeletionCheckFailedError) throw err;
      throw new BeneficiaryDeletionCheckFailedError(ref.collection, err);
    }
  }
}

/**
 * 이용자를 삭제해도 되는지 확인한다. 문제가 있으면 예외를 던진다.
 *
 * @throws {BeneficiaryDeletionBlockedError} 보존 대상 참조가 남아 있을 때
 * @throws {BeneficiaryDeletionCheckFailedError} 참조 확인 자체가 실패했을 때
 */
export async function assertBeneficiaryDeletable(orgId: string, beneficiaryId: string): Promise<void> {
  const counts = await Promise.all(
    BLOCKING_BENEFICIARY_REFERENCES.map(async ref => ({
      label: ref.label,
      collection: ref.collection,
      count: await countReferences(ref, orgId, beneficiaryId),
    }))
  );

  const blocks = counts.filter(c => c.count > 0);
  if (blocks.length > 0) throw new BeneficiaryDeletionBlockedError(blocks);
}
