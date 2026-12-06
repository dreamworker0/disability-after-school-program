# 📚 Storybook 초기 설정 가이드

> **목적**: 21개 공통 컴포넌트의 시각적 카탈로그 및 독립 테스트 환경 구축

---

## 설치 방법

```bash
# Storybook 초기화 (Vite + React 자동 감지)
npx storybook@latest init

# 실행
npm run storybook
```

---

## 우선 작성 대상 (5개 핵심 컴포넌트)

### 1. ConfirmModal
```
src/components/common/ConfirmModal.stories.tsx
```
- 기본 확인/취소 다이얼로그
- 위험 액션 (삭제 확인) 변형
- 다크 모드 변형

### 2. Skeleton
```
src/components/common/Skeleton.stories.tsx
```
- 텍스트 스켈레톤
- 카드 스켈레톤
- 테이블 행 스켈레톤

### 3. SearchableSelect
```
src/components/common/SearchableSelect.stories.tsx
```
- 기본 드롭다운
- 검색 필터링
- 다중 선택

### 4. OfflineBanner
```
src/components/common/OfflineBanner.stories.tsx
```
- 오프라인 상태
- 온라인 복구 상태

### 5. ErrorBoundary
```
src/components/common/ErrorBoundary.stories.tsx
```
- 에러 발생 시 폴백 UI
- 에러 복구 버튼

---

## 참고사항

- Storybook은 별도 포트(6006)에서 실행됨
- TailwindCSS v4 플러그인 설정 필요 (`.storybook/preview.ts`에서 `index.css` import)
- 다크 모드 테스트를 위해 `@storybook/addon-themes` 애드온 권장
