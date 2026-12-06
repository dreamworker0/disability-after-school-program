---
name: add-print-view
description: 화면 데이터를 A4 인쇄·PDF 출력용 React 뷰로 내보내는 기능(활동계획지/월별활동기록지 등)을 추가할 때 사용하는 패턴 가이드
---

# 인쇄 뷰 (Print View) 추가 스킬

`MonthlyActivityPlanPrintView`, `MonthlyActivityPrintView` 등 **A4 출력물**을 만드는 기능의 공통 패턴이다. 출력은 **브라우저 네이티브 인쇄**(`window.print()` → 인쇄 대화상자에서 "PDF로 저장")로 처리한다. 인쇄는 벡터 출력이라 표 선·글자가 선명하고 파일도 작다. 컴포넌트는 `src/components/{role}/{Feature}/`에 둔다.

> ⚠️ **DOM 캡처 방식(html2canvas/html2pdf.js) 재도입 금지.** 과거 PDF 다운로드는 html2canvas 비트맵 캡처(수십 MB로 비대·oklch 색/rowSpan 잘림 문제)여서 2026-06 제거되고 네이티브 인쇄로 일원화됐다. 다시 "PDF 다운로드" 요청이 오면 인쇄 대화상자의 "PDF로 저장"으로 안내한다.

> ℹ️ 경계: **인쇄·PDF 출력은 전부 이 스킬** 담당이다. [add-export-feature](../add-export-feature/SKILL.md)는 **Excel(.xlsx) 내보내기 전용**이며, 그쪽 문서도 PDF 요청은 이 스킬로 위임한다.

---

## 1. 구성 — Wrapper(모달) + PrintView(출력 본문) 2분리

| 컴포넌트 | 역할 |
|---|---|
| `{Feature}PrintWrapper.tsx` | 모달 컨테이너. 대상(이용자/월 등) **선택 UI** 제공 → 선택 완료 시 PrintView 렌더 |
| `{Feature}PrintView.tsx` | 실제 **A4 출력 본문**. 공통 골격 `PrintViewShell`로 감싸고 표/서식만 채운다 |

데이터는 도메인 훅(예: `useMonthlyActivityReport`)에서 받아 Wrapper가 PrintView로 내려준다. PrintView는 표시 전용 — Firestore를 직접 호출하지 않는다 (D9).

```tsx
// {Feature}PrintWrapper.tsx — 선택 → PrintView 전환
export default function ActivityPlanPrintWrapper({ isOpen, onClose, initialMonth }: Props) {
  const { userData } = useAuth();
  const [selectedClientId, setSelectedClientId] = useState('');
  const {
    loading, activeClients, client, reportData,
    setCurrentMonth, setSelectedClient, organization,
  } = useMonthlyActivityReport(userData?.organizationId ?? undefined);

  if (!isOpen) return null;

  // 1) 대상 미선택 → 선택 모달
  if (!selectedClientId || !client) {
    return (/* glass 모달 + <select> 로 activeClients 선택 */);
  }

  // 2) 선택 완료 → 출력 뷰
  return (
    <MonthlyActivityPlanPrintView
      client={client}
      reportData={reportData}
      organizationName={organization?.name}
      onClose={() => { setSelectedClientId(''); setSelectedClient(''); onClose(); }}
    />
  );
}
```

---

## 2. 출력 골격 — `PrintViewShell` 로 감싼다

`src/components/admin/MonthlyActivity/PrintViewShell.tsx`가 공통 골격이다. 풀스크린 오버레이 + 줌/인쇄/닫기 컨트롤 + A4(794px) 컨테이너 + **인쇄용 CSS**를 모두 제공하므로, PrintView는 골격에 표/서식(`children`)만 채운다.

```tsx
// {Feature}PrintView.tsx
export default function MonthlyActivityPrintView({ client, reportData, organizationName, onClose }: Props) {
  return (
    <PrintViewShell
      title="월별 활동 기록지 미리보기"
      onClose={onClose}
      onExportExcel={() => downloadExcel(reportData)}  // 선택: 있으면 '엑셀 저장' 버튼 노출
      headerExtras={<SealToggle .../>}                  // 선택: '직인 포함' 등 추가 컨트롤(인쇄 시 숨김)
    >
      {/* A4 본문 — 제목·표·서명란. bg-white text-black 고정 */}
      <PrintDocHeader organizationName={organizationName} />
      <MonthlyTable rows={reportData.rows} />
      <SignatureBlock />
    </PrintViewShell>
  );
}
```

`PrintViewShell` props: `title`(미리보기 바 제목), `onClose`, `children`(A4 본문) 필수 / `onExportExcel`·`headerExtras`·`headerClassName` 선택. 인쇄 버튼은 골격 안에서 `window.print()`를 호출한다 — PrintView가 별도 인쇄 핸들러를 만들 필요 없다.

### 골격이 내부에서 처리하는 인쇄 CSS (직접 다시 쓰지 말 것)
- `@page { size: A4 portrait; margin: 10mm; }`
- **문서만 인쇄**: `body * { visibility: hidden }` → `#print-zoom-container, * { visibility: visible }` (오버레이 뒤 화면·다크 배경이 종이에 안 찍히게).
- **다크모드 대응**: 인쇄 시 `html { color-scheme: light !important }` + `background:#fff` 강제.
- **셀 배경색 보존**: `print-color-adjust: exact`.
- **줌 해제**: 화면 줌은 `#print-zoom-container`의 `transform: scale()`, 인쇄 시 `transform: none !important`.

---

## 3. 출력 본문 작성 규칙

- **A4 폭 고정 794px**: 본문 컨테이너를 `min-w-[794px] max-w-[794px]`로 둔다(골격이 이미 적용). 화면은 이 폭, 인쇄는 `print:w-full`로 용지에 맞춘다.
- **다크모드 무관**: 출력물은 항상 흰 배경·검은 글씨. 본문에 `bg-white text-black`을 명시하고 `dark:` 페어링을 두지 않는다(골격의 `.print-doc` 규칙이 흰배경/검은글씨/회색 보더를 강제). 단, **모달 셸·버튼 등 화면 UI**에는 D7/D8(커스텀 토큰 + `dark:`)을 정상 적용한다.
- **인쇄 시 숨길 요소**: 줌/닫기/인쇄 버튼 등 컨트롤은 골격 헤더(`print:hidden`)에 있다. 본문에 화면 전용 강조(예: 검수 이슈 분홍 행)를 두면 `@media print`에서 흰색으로 되돌린다.
- **rowSpan 금지 → dc-top/dc-mid/dc-bot**: 세로 병합이 필요한 표(날짜/요일/제공자/합계)는 `rowSpan` 대신 매 행에 셀을 두고 `dc-top`(아래선 제거)·`dc-mid`(위·아래선 제거)·`dc-bot`(위선 제거) 클래스로 내부 가로선만 숨겨 '병합'처럼 보이게 한다. (`rowSpan`은 과거 캡처 버그의 잔재였고, 시비 표에서 잘림을 유발 → 제거됨.)
- **기관 직인**: 투명 PNG는 `img.seal-stamp` 클래스를 달아 골격의 흰배경 강제를 무력화한다. 직인은 Storage URL이 아니라 **Firestore data URI(PNG)** 로 저장한다(캡처/인쇄 CORS 회피).

---

## 4. 체크리스트

- [ ] Wrapper(선택 UI) / PrintView(출력 본문) 2분리 구조
- [ ] 데이터는 도메인 훅에서 주입 (PrintView는 표시 전용, Firestore 직접 호출 금지 → D9)
- [ ] 출력 본문을 `PrintViewShell`로 감쌈 (인쇄 CSS·줌·컨트롤 재사용, `window.print()` 사용)
- [ ] **html2canvas/html2pdf.js 등 DOM 캡처 미사용** (네이티브 인쇄로 일원화)
- [ ] 출력 본문 폭 `794px`, 라이트 고정(`bg-white text-black`), 컨트롤은 골격 헤더(`print:hidden`)
- [ ] 세로 병합은 `rowSpan` 대신 `dc-top/dc-mid/dc-bot`
- [ ] 직인은 `img.seal-stamp` + Firestore data URI
- [ ] 화면 UI(모달/버튼)는 D7·D8·터치타겟 48px(D16) 준수
- [ ] **실기기/브라우저 인쇄 미리보기로 검증** (헤드리스에서 재현 안 되는 인쇄 레이아웃 이슈 있음)
