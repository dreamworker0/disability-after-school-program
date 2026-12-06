#!/usr/bin/env node
/**
 * 보안 감사 스크립트 — npm audit 결과를 파싱하여 심각도별 리포트 출력
 * 실행: npm run audit  (pre-push 훅과 deploy.yml 의 'Security audit' 단계가 부른다)
 *
 * 종료 코드 (2026-11 부터 High 도 차단):
 *  - Critical 또는 High 가 하나라도 있으면 1 — 배포·푸시를 막는다.
 *  - npm audit 자체가 실패하면(타임아웃·JSON 파싱 실패 등) 1 — 예전에는 '0건'으로 보고 통과시켰다.
 *    감사를 못 했는데 통과하면 게이트가 없는 것과 같다.
 *
 * 비상 우회: 고칠 수 없는 High(상위 패키지가 아직 패치 전)가 새로 공개돼 배포가 막히면,
 *   SECURITY_AUDIT_ALLOW_HIGH=1 로 High 만 경고로 낮출 수 있다(Critical·감사 실패는 그대로 차단).
 *   로컬 푸시: SECURITY_AUDIT_ALLOW_HIGH=1 git push
 *   CI 배포: deploy.yml 'Security audit' 단계 env 에 일시적으로 넣는다. 쓰고 나면 반드시 되돌린다.
 *   절차는 OPERATIONS.md §5.3.
 */
import { execSync } from 'child_process';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
// 레지스트리가 느릴 때 오탐 실패를 줄이려고 넉넉히 둔다 (예전 30초)
const AUDIT_TIMEOUT_MS = 120_000;
const ALLOW_HIGH = process.env.SECURITY_AUDIT_ALLOW_HIGH === '1';

interface AuditCounts {
    critical: number;
    high: number;
    moderate: number;
    low: number;
}

function countBySeverity(output: string): AuditCounts {
    const audit = JSON.parse(output) as { vulnerabilities?: Record<string, { severity?: string }> };
    const counts: AuditCounts = { critical: 0, high: 0, moderate: 0, low: 0 };
    for (const info of Object.values(audit.vulnerabilities || {})) {
        const severity = (info.severity || 'low') as keyof AuditCounts;
        if (counts[severity] !== undefined) counts[severity]++;
    }
    return counts;
}

/** @returns 심각도별 개수. 감사를 하지 못했으면 null. */
function runAudit(dir: string, label: string): AuditCounts | null {
    console.log(`\n🔍 ${label} 보안 감사 (${dir})`);
    console.log('─'.repeat(50));

    let output: string;
    try {
        output = execSync('npm audit --json', {
            cwd: dir,
            encoding: 'utf-8',
            timeout: AUDIT_TIMEOUT_MS,
            stdio: ['pipe', 'pipe', 'ignore'],
        });
    } catch (err: unknown) {
        // npm audit 는 취약점이 있으면 비정상 종료 코드를 내지만 stdout 에 JSON 을 남긴다
        output = (err as { stdout?: string }).stdout || '';
        if (!output) {
            const message = err instanceof Error ? err.message : String(err);
            console.log('   ❌ audit 실행 실패:', message.slice(0, 200));
            return null;
        }
    }

    let counts: AuditCounts;
    try {
        counts = countBySeverity(output);
    } catch {
        console.log('   ❌ audit 결과를 해석하지 못했습니다:', output.slice(0, 200));
        return null;
    }

    const total = counts.critical + counts.high + counts.moderate + counts.low;
    if (total === 0) {
        console.log('   ✅ 취약점 없음');
    } else {
        if (counts.critical > 0) console.log(`   🔴 Critical: ${counts.critical}`);
        if (counts.high > 0) console.log(`   🟠 High: ${counts.high}`);
        if (counts.moderate > 0) console.log(`   🟡 Moderate: ${counts.moderate}`);
        if (counts.low > 0) console.log(`   🟢 Low: ${counts.low}`);
    }
    return counts;
}

console.log('🛡️  보안 감사 리포트');
console.log('═'.repeat(50));

const results = [
    runAudit(ROOT, '프론트엔드'),
    runAudit(resolve(ROOT, 'functions'), 'Cloud Functions'),
];

console.log('\n' + '═'.repeat(50));

if (results.some(r => r === null)) {
    console.log('\n🚨 보안 감사를 끝내지 못했습니다(네트워크·레지스트리 오류 등). 잠시 후 다시 실행하세요.');
    process.exit(1);
}

const counts = results as AuditCounts[];
const totalCritical = counts.reduce((sum, c) => sum + c.critical, 0);
const totalHigh = counts.reduce((sum, c) => sum + c.high, 0);

if (totalCritical > 0) {
    console.log(`\n🚨 Critical 취약점 ${totalCritical}개 발견! 즉시 조치 필요 (npm audit fix)`);
    process.exit(1);
}
if (totalHigh > 0) {
    if (ALLOW_HIGH) {
        console.log(`\n⚠️  High 취약점 ${totalHigh}개 — SECURITY_AUDIT_ALLOW_HIGH=1 로 이번만 통과시킵니다. 조치 후 우회를 반드시 거두세요.`);
    } else {
        console.log(`\n🚨 High 취약점 ${totalHigh}개 발견 — 배포를 막습니다. npm audit fix 로 조치하세요.`);
        console.log('   고칠 수 없는 경우의 비상 우회: SECURITY_AUDIT_ALLOW_HIGH=1 (OPERATIONS.md §5.3)');
        process.exit(1);
    }
} else {
    console.log('\n✅ 심각한 취약점 없음');
}
