import { z } from 'zod';
import { Timestamp, WithFieldValue, PartialWithFieldValue, SetOptions } from 'firebase/firestore';
import type { QueryDocumentSnapshot, DocumentData, FirestoreDataConverter } from 'firebase/firestore';
import { captureError } from '../lib/sentry';
import { withSentry } from '../lib/sentryLazy';

/**
 * Sentry 로 보낼 파싱 오류 요약 — 필드 경로·오류 종류만 담는다.
 *
 * ⚠️ 문서 원문(rawData·input)은 보내지 않는다(2026-12 보안 점검). 형식이 어긋난 이용자 문서의
 * 생년월일·장애 정보·메모가 그대로 외부 오류 수집 서비스에 쌓였다. 원인을 찾을 때는
 * 문서 경로(docId·path)로 콘솔에서 직접 연다.
 */
export function summarizeZodIssues(error: unknown): { path: string; code: string; message: string }[] {
    const issues = (error as { issues?: unknown })?.issues;
    if (!Array.isArray(issues)) return [];
    return issues.slice(0, 20).map((issue: { path?: unknown; code?: unknown; message?: unknown }) => ({
        path: Array.isArray(issue.path) ? issue.path.join('.') : '',
        code: String(issue.code ?? ''),
        message: String(issue.message ?? '').slice(0, 200),
    }));
}

/** 입력값의 모양만 — 원문 대신 필드 이름 목록 */
function describeShape(input: unknown): { type: string; keys?: string[] } {
    const type = Object.prototype.toString.call(input);
    if (input && typeof input === 'object' && !Array.isArray(input)) {
        return { type, keys: Object.keys(input as Record<string, unknown>).slice(0, 50) };
    }
    return { type };
}

/**
 * Zod `.catch()` 시 발생하는 에러를 로깅(Sentry)하고 폴백값을 반환하는 유틸리티
 */
export function withCatchLog<T>(fallbackValue: T): (ctx: { error: unknown; input: unknown }) => T {
    return (ctx) => {
        let typeStr: string;
        try {
            typeStr = Object.prototype.toString.call(ctx?.input);
            if (ctx?.input && typeof ctx.input === 'object' && 'id' in ctx.input) {
                typeStr += ` id: ${(ctx.input as Record<string, unknown>).id}`;
            }
        } catch {
            typeStr = "unparseable";
        }
        
        const errorMsg = `[Zod Catch Fallback] Parsing failed for type ${typeStr}`;
        // 콘솔 로그도 Sentry 이동 기록(breadcrumb)으로 올라가므로 원문은 개발 환경에서만 찍는다
        if (import.meta.env.DEV) {
            console.warn(errorMsg, ctx?.error, 'Input:', ctx?.input);
        } else {
            console.warn(errorMsg);
        }

        // Sentry를 직접 호출하여 토스트 알림을 띄우지 않고, 레벨을 warning으로 설정
        withSentry(Sentry => Sentry.captureMessage(errorMsg, {
            level: 'warning',
            extra: {
                inputShape: describeShape(ctx?.input),
                issues: summarizeZodIssues(ctx?.error),
            }
        }));
        
        return fallbackValue;
    };
}

/** Firestore Timestamp → Date 변환 스키마 (공통) */
export const timestampSchema = z.union([
    z.instanceof(Timestamp).transform(t => t.toDate()),
    z.date(),
    z.null(),
]).nullable();

/**
 * 날짜 필드 공통 스키마 — Firestore Timestamp / ISO 문자열 / Date 를 모두 받아
 * ISO 문자열로 정규화한다. fromDoc 의 수동 toDate() 변환을 대체한다.
 * (번들 분할 환경에서 instanceof 가 어긋날 수 있어 toDate 메서드 유무로 판별)
 */
export const dateStringOrTimestamp = z.union([
    z.string(),
    z.custom<Timestamp>((val) => !!val && typeof (val as { toDate?: unknown }).toDate === 'function')
        .transform((t) => t.toDate().toISOString()),
    z.date().transform((d) => d.toISOString()),
]);
/**
 * Zod 스키마를 이용한 Firestore Converter를 생성합니다.
 * @param schema 변환에 사용할 Zod Object Schema
 * @returns FirestoreDataConverter
 */
export function createZodConverter<T extends z.ZodTypeAny>(schema: T): FirestoreDataConverter<z.infer<T> & { id: string }> {
    return {
        toFirestore(modelObject: WithFieldValue<z.infer<T> & { id: string }> | PartialWithFieldValue<z.infer<T> & { id: string }>): DocumentData {
            const data = modelObject as Record<string, unknown>;
            const { id: _id, ...rest } = data;
            return rest;
        },
        fromFirestore(snapshot: QueryDocumentSnapshot): z.infer<T> & { id: string } {
            const data = snapshot.data() || {};
            const parsed = schema.safeParse(data);
            if (!parsed.success) {
                const firstError = parsed.error.issues[0];
                const errorDetail = firstError ? `${firstError.path.join('.')}: ${firstError.message}` : 'Unknown Zod Error';
                const errorMsg = `[Zod] Parsing failed for ${snapshot.ref.path} - ${errorDetail}`;
                
                captureError(new Error(errorMsg), {
                    docId: snapshot.id,
                    path: snapshot.ref.path,
                    issues: summarizeZodIssues(parsed.error),
                    fields: Object.keys(data).slice(0, 50),
                });
                return { ...data, id: snapshot.id } as z.infer<T> & { id: string };
            }
            return { ...(parsed.data as Record<string, unknown>), id: snapshot.id } as z.infer<T> & { id: string };
        }
    };
}

/**
 * Snapshot 또는 일반 객체를 Zod 스키마로 안전하게 파싱하여 반환하는 헬퍼 함수
 * 캐스팅(as unknown as)을 대체하고 타입 안정성을 보장합니다.
 */
export function fromFirestore<T extends z.ZodTypeAny>(
    snapshot: QueryDocumentSnapshot | DocumentData,
    schema: T
): z.infer<T> {
    let data;
    let id: string;
    if (snapshot && typeof snapshot.data === 'function') {
        data = snapshot.data();
        id = snapshot.id;
    } else {
        data = snapshot;
        id = snapshot?.id || '';
    }

    const parsed = schema.safeParse({ id, ...data });
    if (!parsed.success) {
        const firstError = parsed.error.issues[0];
        const errorDetail = firstError ? `${firstError.path.join('.')}: ${firstError.message}` : 'Unknown Zod Error';
        const errorMsg = `[Zod] Parsing failed for doc ${id} - ${errorDetail}`;
        
        captureError(new Error(errorMsg), {
            docId: id,
            issues: summarizeZodIssues(parsed.error),
            fields: Object.keys((data ?? {}) as Record<string, unknown>).slice(0, 50),
        });
        
        // 크래시 방지를 위해 파싱되지 않은 원본에 id만 병합하여 반환
        return { id, ...data } as z.infer<T>;
    }
    
    return parsed.data;
}
