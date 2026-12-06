import type { z } from 'zod';
import { logger } from '../logger';

/**
 * Firestore 문서 → 도메인 객체 파서 팩토리.
 *
 * 모든 firestore CRUD 모듈이 반복하던 `fromDoc` 패턴을 한 곳으로 모은다.
 * AI_RULES.md: Firestore 데이터는 `as` 캐스팅이나 bare `schema.parse(data)` 로
 * 바인딩하지 않는다. 여기서는 항상 `safeParse` 로 검증하고, 실패 시(= data 자체가
 * 객체가 아닌 극단 케이스. 필드별 `.catch` 폴백이 모두 존재하므로 그 외에는 도달하지
 * 않는다) 에러를 로깅한 뒤 스키마의 폴백 기본값(`schema.parse({ id })`)을 반환해
 * 렌더가 깨지지 않게 한다.
 *
 * @param schema 도메인 Zod 스키마 (필드별 `.catch` 폴백을 갖추고 있어야 한다)
 * @param label  로그 식별용 도메인 이름 (예: 'ActivityRecord')
 * @returns `(id, data) => 검증된 도메인 객체` 형태의 파서
 *
 * @example
 * const fromDoc = createDocParser(ActivityRecordSchema, 'ActivityRecord');
 * return snap.docs.map(d => fromDoc(d.id, d.data()));
 */
export function createDocParser<S extends z.ZodType>(
  schema: S,
  label: string,
): (id: string, data: Record<string, unknown>) => z.infer<S> {
  return (id, data) => {
    const parsed = schema.safeParse({ ...data, id });
    if (!parsed.success) {
      logger.error(`[Zod Validation Error] ${label} ID: ${id}`, parsed.error.format());
      return schema.parse({ id });
    }
    return parsed.data;
  };
}
