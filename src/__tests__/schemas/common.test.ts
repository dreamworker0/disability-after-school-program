import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { withCatchLog, createZodConverter } from '../../schemas/common';
import * as sentryLib from '../../lib/sentry';
import * as Sentry from '@sentry/react';

// Sentry captureError 모의(Mock)
vi.mock('../../lib/sentry', () => ({
  captureError: vi.fn(),
}));

// sentryApi 가 재수출하는 심볼 전부를 제공해야 re-export 해석이 깨지지 않는다
vi.mock('@sentry/react', () => ({
  init: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  setUser: vi.fn(),
  setTag: vi.fn(),
  setMeasurement: vi.fn(),
  browserTracingIntegration: vi.fn(),
}));

describe('schemas/common', () => {
  describe('withCatchLog', () => {
    it('should return the fallback value when validation fails', async () => {
      // String schema that falls back to 'default' using withCatchLog
      const schema = z.string().catch(withCatchLog('default'));

      const result = schema.parse(123); // Invalid input (number instead of string)

      expect(result).toBe('default');
      // Sentry 리포팅은 withSentry(동적 import) 뒤에 비동기로 일어난다
      await vi.waitFor(() => expect(Sentry.captureMessage).toHaveBeenCalled());
    });

    it('Sentry 에는 입력 원문 대신 모양·오류 경로만 보낸다 (2026-12 보안 점검)', async () => {
      vi.mocked(Sentry.captureMessage).mockClear();
      const schema = z.object({ birth: z.string() }).catch(withCatchLog({ birth: '' }));
      schema.parse({ birth: 20100304, memo: '홍길동 발작 이력' });

      await vi.waitFor(() => expect(Sentry.captureMessage).toHaveBeenCalled());
      const sent = JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls[0]);
      expect(sent).not.toContain('홍길동');
      expect(sent).not.toContain('20100304');
      expect(sent).toContain('"keys":["birth","memo"]');
      expect(sent).toContain('"path":"birth"');
    });

    it('should return the parsed value when validation succeeds', () => {
      const schema = z.string().catch(withCatchLog('default'));
      
      const result = schema.parse('valid string');
      
      expect(result).toBe('valid string');
    });
  });

  describe('createZodConverter', () => {
    const testSchema = z.object({
      name: z.string(),
      age: z.number(),
    });

    const converter = createZodConverter(testSchema);

    it('toFirestore should remove the id field', () => {
      const modelObject = { id: 'doc-1', name: 'John', age: 30 };
      const firestoreData = converter.toFirestore(modelObject);
      
      expect(firestoreData).toEqual({ name: 'John', age: 30 });
      expect(firestoreData).not.toHaveProperty('id');
    });

    it('fromFirestore should parse valid data successfully', () => {
      const snapshot = {
        id: 'doc-1',
        ref: { path: 'users/doc-1' },
        data: () => ({ name: 'Alice', age: 25 }),
      } as unknown as import('firebase/firestore').QueryDocumentSnapshot;

      const result = converter.fromFirestore(snapshot);
      
      expect(result).toEqual({ id: 'doc-1', name: 'Alice', age: 25 });
    });

    it('fromFirestore should handle parsing failure gracefully and call captureError', () => {
      const snapshot = {
        id: 'doc-2',
        ref: { path: 'users/doc-2' },
        data: () => ({ name: 'Bob', age: 'twenty' }), // age should be number
      } as unknown as import('firebase/firestore').QueryDocumentSnapshot;

      const result = converter.fromFirestore(snapshot);
      
      // Fallback: returns the raw data but merged with id
      expect(result).toEqual({ id: 'doc-2', name: 'Bob', age: 'twenty' });
      expect(sentryLib.captureError).toHaveBeenCalled();
    });

    it('Sentry 에는 문서 원문을 보내지 않고 필드 경로·이름만 보낸다 (2026-12 보안 점검)', () => {
      vi.mocked(sentryLib.captureError).mockClear();
      const snapshot = {
        id: 'doc-3',
        ref: { path: 'beneficiaries/doc-3' },
        data: () => ({ name: '홍길동', age: '2010-03-04 메모: 발작 이력' }),
      } as unknown as import('firebase/firestore').QueryDocumentSnapshot;

      converter.fromFirestore(snapshot);

      const sent = JSON.stringify(vi.mocked(sentryLib.captureError).mock.calls[0]);
      expect(sent).not.toContain('홍길동');
      expect(sent).not.toContain('발작');
      expect(sent).toContain('beneficiaries/doc-3');
      expect(sent).toContain('"path":"age"');
      expect(sent).toContain('"fields":["name","age"]');
    });
  });
});
