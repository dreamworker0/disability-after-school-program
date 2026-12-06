---
name: dashboard-ui-pattern
description: 대시보드 및 통계 차트 컴포넌트 추가 시 준수해야 할 UI 레이아웃, 컬러 통일성 및 필터 컨트롤 패턴
---

# Dashboard & Chart UI Pattern Guide

장애인활동지원앱 대시보드 영역의 일관된 사용자 경험(UX)과 심미성을 높이기 위한 UI 디자인/개발 가이드입니다. 통계, 차트, 데이터 시각화 컴포넌트를 추가하거나 수정할 때 반드시 이 패턴을 따르십시오.

## 1. 컴포넌트 구조 분류
대시보드 페이지 구성은 다음 3개의 핵심 계층으로 모듈화되어야 합니다.
- **`TodayDashboard.tsx` 등 메인 대시보드**: 전체 레이아웃 (당일 활동, 미결재 기록, 월간 통계 등 영역 관리) 파사드
- **`DashboardWidget.tsx` 등 위젯 컨테이너**: 특정 목적의 차트/데이터 그룹화 및 데이터 패칭 로직(커스텀 훅 연동) 제어
- **`[Name]Chart.tsx`**: 순수 표시용(프리젠테이셔널) 차트 컴포넌트 (Recharts 래퍼)

## 2. 디자인 일관성 (컬러와 툴팁)
### 브랜드 컬러 연동
*   활동 유형(예: 송영, 일반활동, 휴게 등)에 고유 색상이 지정되어 있다면, 차트 범례와 막대(또는 선)에 해당 색상을 매핑하십시오. (`emojiUtils.ts` 등의 맵핑 참조)
*   지정 색상이 없다면, CSS/Tailwind에 정의된 브랜드 기본 팔레트(`primary`, `secondary`, `accent`)를 사용합니다.

### Recharts 툴팁 포맷
*   차트에서 특정 막대/선을 호버할 때 나타나는 Tooltip에는 **모든 관련 Metric이 표시되도록** 구성하세요.
*   단위(예: 시간, 명, 원) 포맷터(Formatter)를 반드시 지정합니다.

```tsx
<Tooltip 
  formatter={(value: number, name: string) => {
    if (name === 'durationHours') return [`${value} 시간`, '지원시간'];
    if (name === 'count') return [`${value} 회`, '활동횟수'];
    if (name === 'amount') return [`${value.toLocaleString()} 원`, '예상 급여액'];
    return [value, name];
  }}
/>
```

## 3. 필터 및 컨트롤러 위치
*   **기간 필터 / 당사자 필터**: 대시보드의 위젯(카드) 상단 우측 영역에 버튼 트리거 또는 드롭다운으로 배치합니다.
*   **데이터 필터링**: 필터 로직은 프리젠테이셔널 차트 컨테이너가 아니라, 데이터를 Fetch하거나 Caching하는 상위 단위 컨트롤러(`useTodayDashboard` 커스텀 훅 등)에서 처리합니다.

## 4. 성능 최적화 (Premium 경험)
*   부드러운 애니메이션: Recharts의 애니메이션 기능을 끄지 마십시오. (단, 렌더링 부하가 큰 경우 최우선으로 개선)
*   플랫(Flat) 디자인: 테두리가 너무 두껍거나 과도한 그림자를 사용하지 말고, 전체 앱 디자인 시스템에 맞춘 깔끔한 배경(예: `bg-surface-50`)을 사용합니다.
*   Glassmorphism/다크모드: 위젯의 배경은 테마 시스템을 따르며, 다크 모드 시 글씨색과 대비(Contrast) 문제가 없는지 확인해야 합니다.

## 5. 레이아웃 및 Z-Index 규칙 (Sticky Header 관리)
*   **Sticky Header**: 목록 상단에 카테고리/헤더를 고정(`sticky`)할 때, 스크롤 시 상단 네비게이션 바(Top Nav)나 타 요소와 겹치지 않도록 `top-` 위치값(예: `top-16`, `top-24`)을 정확히 할당합니다.
*   **Z-Index 계층**: 컴포넌트 간 Z-Index 충돌 방지를 위해 다음 규칙을 준수합니다.
    - 일반 요소 및 백그라운드: 기본값(`auto` 또는 `z-0` ~ `z-10`)
    - Sticky 헤더 및 탭 바: `z-20` ~ `z-30`
    - 드롭다운 메뉴 및 팝오버: `z-40` ~ `z-50`
    - 상단 네비게이션 바 (GNB): `z-50`
    - 모달(Modal) 및 전체 화면 오버레이: `z-100` 이상
*   Sticky 속성 적용 시 배경색(예: `bg-surface-50`, `bg-white`)을 명시하여 투명한 배경으로 인해 텍스트가 겹쳐 보이지 않도록 합니다.
