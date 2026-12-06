// setup.ts 가 'jest-axe/extend-expect' 로 등록한 toHaveNoViolations 매처의 vitest 타입.
// @testing-library/jest-dom/types/vitest.d.ts 와 같은 방식(Assertion 인터페이스 병합)이다.
import 'vitest';

interface JestAxeMatchers<R = unknown> {
    toHaveNoViolations(): R;
}

declare module 'vitest' {
    // 타입 파라미터 선언은 vitest 의 Assertion<T = any> 와 똑같아야 병합된다
    interface Assertion<T = any> extends JestAxeMatchers<T> {}
    interface AsymmetricMatchersContaining extends JestAxeMatchers {}
}
