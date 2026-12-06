// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from "eslint-plugin-storybook";

import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([globalIgnores(['dist', 'coverage', 'functions', 'ios', 'android', 'public', 'scripts/print-css-repro']), {
  files: ['**/*.{js,jsx}'],
  extends: [
    js.configs.recommended,
    reactHooks.configs.flat.recommended,
    reactRefresh.configs.vite,
    jsxA11y.flatConfigs.recommended,
  ],
  languageOptions: {
    ecmaVersion: 2020,
    globals: globals.browser,
    parserOptions: {
      ecmaVersion: 'latest',
      ecmaFeatures: { jsx: true },
      sourceType: 'module',
    },
  },
  rules: {
    'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
    'no-restricted-globals': ['error',
      { name: 'confirm', message: 'window.confirm 금지 → useConfirm() 훅을 사용하세요.' },
      { name: 'alert', message: 'window.alert 금지 → useToast() 훅을 사용하세요.' },
      { name: 'prompt', message: 'window.prompt 금지 → useConfirm() 또는 커스텀 입력 UI를 사용하세요.' },
    ],
    'no-restricted-properties': ['error',
      { object: 'window', property: 'confirm', message: 'window.confirm 금지 → useConfirm() 훅을 사용하세요.' },
      { object: 'window', property: 'alert', message: 'window.alert 금지 → useToast() 훅을 사용하세요.' },
      { object: 'window', property: 'prompt', message: 'window.prompt 금지 → useConfirm() 또는 커스텀 입력 UI를 사용하세요.' },
      { object: 'globalThis', property: 'confirm', message: 'globalThis.confirm 금지 → useConfirm() 훅을 사용하세요.' },
      { object: 'globalThis', property: 'alert', message: 'globalThis.alert 금지 → useToast() 훅을 사용하세요.' },
      { object: 'globalThis', property: 'prompt', message: 'globalThis.prompt 금지 → useConfirm() 또는 커스텀 입력 UI를 사용하세요.' },
    ],
  },
}, {
  files: ['**/*.{ts,tsx}'],
  extends: [
    js.configs.recommended,
    ...tseslint.configs.recommended,
    reactHooks.configs.flat.recommended,
    reactRefresh.configs.vite,
    jsxA11y.flatConfigs.recommended,
  ],
  languageOptions: {
    ecmaVersion: 2020,
    globals: globals.browser,
    parser: tseslint.parser,
    parserOptions: {
      ecmaVersion: 'latest',
      ecmaFeatures: { jsx: true },
      sourceType: 'module',
    },
  },
  rules: {
    '@typescript-eslint/no-unused-vars': ['warn', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^_', ignoreRestSiblings: true }],
    '@typescript-eslint/no-explicit-any': 'warn',
    '@typescript-eslint/no-empty-object-type': 'off',
    'no-unused-vars': 'off',
    'no-restricted-globals': ['error',
      { name: 'confirm', message: 'window.confirm 금지 → useConfirm() 훅을 사용하세요.' },
      { name: 'alert', message: 'window.alert 금지 → useToast() 훅을 사용하세요.' },
      { name: 'prompt', message: 'window.prompt 금지 → useConfirm() 또는 커스텀 입력 UI를 사용하세요.' },
    ],
    'no-restricted-properties': ['error',
      { object: 'window', property: 'confirm', message: 'window.confirm 금지 → useConfirm() 훅을 사용하세요.' },
      { object: 'window', property: 'alert', message: 'window.alert 금지 → useToast() 훅을 사용하세요.' },
      { object: 'window', property: 'prompt', message: 'window.prompt 금지 → useConfirm() 또는 커스텀 입력 UI를 사용하세요.' },
      { object: 'globalThis', property: 'confirm', message: 'globalThis.confirm 금지 → useConfirm() 훅을 사용하세요.' },
      { object: 'globalThis', property: 'alert', message: 'globalThis.alert 금지 → useToast() 훅을 사용하세요.' },
      { object: 'globalThis', property: 'prompt', message: 'globalThis.prompt 금지 → useConfirm() 또는 커스텀 입력 UI를 사용하세요.' },
      // users 문서에는 uid 필드가 없다(joinOrganization 이 쓰지 않는다). userData.uid 는 늘 비어 있어
      // 작성자·본인 판정이 빈 값이 되고, createdBy == request.auth.uid 규칙에 막힌다(#91 퇴사 저장 사고).
      { object: 'userData', property: 'uid', message: 'userData.uid 는 항상 비어 있습니다 → users 문서 id(= Auth uid)인 userData.id 를 쓰세요.' },
    ],
    'no-restricted-imports': ['error', {
      paths: [
        {
          name: 'firebase',
          message: 'firebase 루트 import 금지 → firebase/app, firebase/firestore, firebase/auth 등 sub-path 를 사용하세요. 트리쉐이킹 손실 방지.',
        },
        {
          name: 'react-hot-toast',
          message: 'react-hot-toast 금지 — <Toaster />가 없어 화면에 나오지 않는다. 컴포넌트는 useToast(), React 밖은 src/lib/toast 를 사용하세요.',
        },
      ],
    }],
    'jsx-a11y/click-events-have-key-events': 'warn',
    'jsx-a11y/no-static-element-interactions': 'warn',
    'jsx-a11y/no-noninteractive-element-interactions': 'error',
    'jsx-a11y/label-has-associated-control': 'error',
    // 모달·검색 드롭다운이 열릴 때 입력란으로 포커스를 옮기는 의도된 용도뿐이라 끈다(포커스 관리 권장 패턴).
    'jsx-a11y/no-autofocus': 'off',
    // ignoreNonDOM — <UserManual role="admin"> 처럼 컴포넌트의 `role` prop(앱 권한)은 ARIA role 이 아니다.
    'jsx-a11y/aria-role': ['error', { ignoreNonDOM: true }],
    'jsx-a11y/interactive-supports-focus': 'error',
    'react-hooks/refs': 'off',
    'react-hooks/immutability': 'off',
    'react-hooks/set-state-in-effect': 'off',
  },
}, {
  files: ['scripts/**/*.js', '*.config.js', '*.config.ts'],
  languageOptions: {
    globals: globals.node,
  },
}, {
  // scripts/ 는 ESM("type": "module")으로 실행된다. 이 환경에서 `firebase-admin` 루트의
  // default·네임스페이스 export 에는 `.firestore`/`.auth`/`.apps`/`.credential` 이 없어
  // `admin.firestore()` 가 런타임에 TypeError 로 죽는다 — 타입 검사로는 잡히지 않는다.
  // 실제로 migrate-template·db-export 등 6개 스크립트가 이 이유로 실행 불가였다(ADR-0007).
  // 타입 전용 import 는 허용한다(`import type admin from 'firebase-admin'`).
  files: ['scripts/**/*.{ts,js}'],
  rules: {
    '@typescript-eslint/no-restricted-imports': ['error', {
      paths: [
        {
          name: 'firebase-admin',
          message: 'firebase-admin 루트 값 import 금지 → firebase-admin/app, firebase-admin/firestore, firebase-admin/auth 서브패스를 사용하세요. ESM 에서 루트 export 에는 .firestore/.auth/.apps 가 없어 런타임에 TypeError 로 죽습니다. 타입만 필요하면 `import type` 을 쓰세요.',
          allowTypeImports: true,
        },
      ],
    }],
  },
}, {
  files: ['**/*.test.{js,jsx,ts,tsx}', '**/__tests__/**/*.{js,jsx,ts,tsx}'],
  languageOptions: {
    globals: {
      vi: 'readonly',
      describe: 'readonly',
      it: 'readonly',
      expect: 'readonly',
      beforeEach: 'readonly',
      afterEach: 'readonly',
      beforeAll: 'readonly',
      afterAll: 'readonly',
    },
  },
  rules: {
    // 테스트 모킹(부분 픽스처·모듈 패스스루)에는 any 가 불가피하고 안전성 이득이 없어 허용.
    '@typescript-eslint/no-explicit-any': 'off',
  },
}, ...storybook.configs["flat/recommended"]])
