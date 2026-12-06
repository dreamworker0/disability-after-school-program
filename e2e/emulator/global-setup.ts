// Playwright globalSetup — 에뮬레이터 기동 확인 후 기준 데이터를 시드한다.
// 직접 `playwright test --config playwright.emulator.config.ts`를 실행하면
// 에뮬레이터가 없어 실패하므로, 반드시 `npm run test:e2e:emulator`로 실행한다.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AUTH_EMULATOR_HOST, FIRESTORE_EMULATOR_HOST } from './constants';

async function assertEmulatorUp(name: string, host: string) {
    try {
        await fetch(`http://${host}/`);
    } catch {
        throw new Error(
            `${name} 에뮬레이터(${host})에 연결할 수 없습니다.\n` +
            `에뮬레이터와 함께 실행하려면: npm run test:e2e:emulator`
        );
    }
}

export default async function globalSetup() {
    await assertEmulatorUp('Auth', AUTH_EMULATOR_HOST);
    await assertEmulatorUp('Firestore', FIRESTORE_EMULATOR_HOST);
    // firebase-admin 을 playwright 로더 컨텍스트에서 동적 import 하면 gaxios→uuid(ESM override)
    // require 링킹이 깨진다. 시드는 별도 tsx 프로세스로 실행해 로더 상호작용을 회피한다.
    const seedCli = fileURLToPath(new URL('./seed-cli.ts', import.meta.url));
    execFileSync('npx', ['tsx', seedCli], { stdio: 'inherit', shell: true });
}
