// 시드를 별도 프로세스(tsx)로 실행하기 위한 진입점.
// playwright globalSetup 로더 컨텍스트에서 firebase-admin 을 동적 import 하면
// gaxios → uuid(ESM override) 의 CJS require 링킹이 깨지므로(로더 상호작용),
// global-setup.ts 가 이 파일을 child tsx 프로세스로 실행한다.
import { seedEmulators } from './seed';

seedEmulators()
    .then(() => {
        console.log('[seed-cli] 시드 완료');
        process.exit(0);
    })
    .catch((err) => {
        console.error('[seed-cli] 시드 실패:', err);
        process.exit(1);
    });
