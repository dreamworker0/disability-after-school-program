import { describe, expect, it } from 'vitest';
import { excludeReason, isBinary, scanContent } from '../lib/publicSync';

// 이 파일도 공개본 검사 대상이다. 잡혀야 하는 값은 소스에 그 모양으로 남지 않게 실행 중에 이어 붙인다.
const join = (...parts: string[]) => parts.join('');
const REAL_LOOKING_PHONE = join('010-', '4821-', '7395');
const RRN_LIKE = join('900101', '-1234567');
const PRIVATE_KEY_HEADER = join('-----BEGIN ', 'PRIVATE KEY-----');

describe('excludeReason — 공개본에서 빼는 경로', () => {
    it.each([
        'docs/활동계획서 기록지_주간활동.xlsx',
        'docs/4월 부모연대 기록지.XLSX',
        'data/export.csv',
        'docs/공문.hwpx',
        'docs/report.pdf',
        'backups/activity-plans-migration.json',
        'functions/backups/x.json',
        '.env',
        '.env.local',
        'functions/.env.production',
        'serviceAccountKey.json',
        'android/app/google-services.json',
        'keys/release.keystore',
    ])('%s 는 뺀다', (path) => {
        expect(excludeReason(path)).not.toBeNull();
    });

    it.each([
        '.env.local.example',
        'functions/.env.example',
        'src/lib/excel/activityPlan.ts',
        'docs/방과후-분기-체크리스트.md',
        'LICENSE',
        'src/components/admin/common/BulkUploadShell.tsx',
    ])('%s 는 남긴다', (path) => {
        expect(excludeReason(path)).toBeNull();
    });
});

describe('scanContent — 공개하면 안 되는 값', () => {
    it('더미 전화번호는 통과시킨다', () => {
        const text = [
            '010-1234-5678', '010-0000-0000', '01012345678', '010-9999-9999', '010 2222 2222',
            '011-123-4567', '016-1234-5678', '019 1234 5678', '019 123 4567',
        ].join('\n');
        expect(scanContent('a.ts', text)).toEqual([]);
    });

    it('실제 모양의 전화번호는 잡고 줄 번호를 알려 준다', () => {
        const findings = scanContent('a.ts', `ok\nconst phone = "${REAL_LOOKING_PHONE}";`);
        expect(findings).toHaveLength(1);
        expect(findings[0]).toMatchObject({ path: 'a.ts', line: 2, kind: '휴대전화 번호' });
        // 로그에 번호 전체가 남지 않는다
        expect(findings[0].preview).not.toContain('7395');
    });

    it('긴 숫자 안의 일부는 전화번호로 보지 않는다', () => {
        expect(scanContent('a.ts', 'id: 9010482173951')).toEqual([]);
    });

    it('주민등록번호 모양을 잡는다', () => {
        expect(scanContent('a.ts', RRN_LIKE)[0]?.kind).toBe('주민등록번호');
    });

    it('비밀키·토큰을 잡는다', () => {
        const text = [
            PRIVATE_KEY_HEADER,
            `apiKey: "AIza${'A'.repeat(35)}"`,
            `token = "ghp_${'a'.repeat(36)}"`,
            `AKIA${'B'.repeat(16)}`,
        ].join('\n');
        expect(scanContent('a.ts', text).map((f) => f.kind)).toEqual(['개인키', 'Google API 키', 'GitHub 토큰', 'AWS 액세스 키']);
    });

    it('패턴 이름만 적은 문서 예시는 잡지 않는다', () => {
        const text = 'grep -rnE "AKIA|sk-[A-Za-z0-9]{20,}|ghp_|xoxb-|-----BEGIN.*PRIVATE KEY" .';
        expect(scanContent('a.md', text)).toEqual([]);
    });
});

describe('isBinary', () => {
    it('NUL 바이트가 있으면 이진 파일이다', () => {
        expect(isBinary(new Uint8Array([0x50, 0x4b, 0x00, 0x01]))).toBe(true);
        expect(isBinary(new TextEncoder().encode('텍스트 파일'))).toBe(false);
    });
});
