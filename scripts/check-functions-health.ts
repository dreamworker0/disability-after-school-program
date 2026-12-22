#!/usr/bin/env node
/**
 * Cloud Functions 상태 리포트 스크립트
 * Firebase CLI 로 최근 로그를 받아 심각도별·함수별 빈도를 출력합니다. (모든 함수 대상)
 * 실행: npm run health
 *
 * 로그 조회 자체가 실패하면 종료 코드 1 — 점검을 못 했는데 정상처럼 보이지 않게 한다.
 */
import { execSync } from 'child_process';
import { summarizeFunctionLogs } from './lib/functionsHealth';

const LINES = 200;

console.log('📊 Cloud Functions 상태 리포트');
console.log('═'.repeat(50));

try {
    const output = execSync(`npx firebase-tools functions:log -n ${LINES}`, {
        encoding: 'utf-8',
        // 처음 실행하면 npx 가 CLI 를 내려받느라 오래 걸린다
        timeout: 120_000,
        maxBuffer: 50 * 1024 * 1024,
    });

    const { entries, errors, warnings, errorsByFunction } = summarizeFunctionLogs(output);
    if (entries === 0) {
        throw new Error('로그를 한 건도 읽지 못했습니다 (CLI 출력 형식이 바뀌었을 수 있음)');
    }

    console.log(`최근 로그: ${entries}건`);
    console.log(`   🔴 에러: ${errors}`);
    console.log(`   🟡 경고: ${warnings}`);

    if (errorsByFunction.length > 0) {
        console.log('\n함수별 에러 빈도:');
        for (const [name, count] of errorsByFunction) console.log(`   ${name}: ${count}회`);
    }

    console.log('\n' + '═'.repeat(50));
    if (errors === 0) {
        console.log('✅ 최근 로그에 에러 없음');
    } else if (errors <= 5) {
        console.log(`⚠️  소수 에러 발견 (${errors}회). 모니터링을 계속하세요.`);
    } else {
        console.log(`🚨 에러 빈도 높음 (${errors}회)! 점검이 필요합니다.`);
    }
} catch (err: unknown) {
    console.log('⚠️  로그 조회 실패 — Firebase CLI 인증 또는 네트워크 확인 필요');
    console.log(`   상세: ${(err instanceof Error ? err.message : String(err)).slice(0, 300)}`);
    console.log('\n💡 팁: "firebase login" 실행 후 다시 시도하세요.');
    process.exitCode = 1;
}
