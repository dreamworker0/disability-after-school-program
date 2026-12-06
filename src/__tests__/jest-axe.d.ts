// jest-axe 는 타입 선언을 동봉하지 않고(@types/jest-axe 는 jest 전용 매처 타입), 이 저장소는
// src/__tests__/setup.ts 에서 'jest-axe/extend-expect' 로 vitest 에 매처를 등록한다.
// 실제로 쓰는 API(axe·configureAxe·toHaveNoViolations)만 선언한다.
// vitest 매처 타입 확장은 jest-axe-vitest.d.ts — 이 파일은 모듈이 아니어야(ambient) 선언이 잡힌다.
declare module 'jest-axe' {
    import type { AxeResults, RunOptions, Spec } from 'axe-core';

    interface JestAxeConfigureOptions extends RunOptions {
        globalOptions?: Spec;
        impactLevels?: Array<'minor' | 'moderate' | 'serious' | 'critical'>;
    }

    export type JestAxe = (html: Element | string, options?: RunOptions) => Promise<AxeResults>;

    export const axe: JestAxe;
    export function configureAxe(options?: JestAxeConfigureOptions): JestAxe;
    export const toHaveNoViolations: {
        toHaveNoViolations(results?: Partial<AxeResults>): { message(): string; pass: boolean };
    };
}

declare module 'jest-axe/extend-expect';
