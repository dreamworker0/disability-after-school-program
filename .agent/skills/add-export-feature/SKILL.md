---
name: add-export-feature
description: 화면의 데이터를 엑셀(Excel) 파일로 내보내는 기능을 추가할 때 사용하는 패턴 가이드. PDF/A4 인쇄 출력은 이 스킬이 아니라 add-print-view를 사용한다
---

# 엑셀(Excel) 내보내기 모듈 추가 스킬

엑셀 내보내기 로직은 `src/lib/excel/` 디렉터리에 도메인별로 분리되어 있다 (예: `src/lib/excel/activityRecord.ts`, `src/lib/excel/programs.ts`). 새 내보내기 기능도 같은 패턴으로 추가해 일관성과 번들 사이즈 최적화를 유지한다.

> ⛔ **bare `'xlsx'` import 금지 — [do-not-reintroduce R6](../../rules/do-not-reintroduce.md).** 원본 `xlsx` 패키지는 npm 발행이 중단돼 보안 패치가 없다. 반드시 패치 미러 **`@e965/xlsx`** 를 import한다 (API 동일). vite alias로 `'xlsx'`가 해석되는 것도 아니다 — alias에는 `@`뿐이다.

## 1. 엑셀 내보내기 패턴 (`src/lib/excel/{도메인명}.ts`)

1. **파일 분리**: 도메인별로 별도 파일 생성.
2. **동적 임포트 필수**: xlsx 계열은 크기가 커서 반드시 **함수 내부에서 동적 import**한다 (초기 로딩 방어). 이 청크들은 `vite.config.js`의 `globIgnores`로 SW 프리캐시에서도 제외되어 있다.

```typescript
export async function downloadDataExcel(
    records: ActivityRecord[],
    filename = '내보내기',
    { onError }: { onError?: (msg: string) => void } = {},
) {
    // 1. 빈 데이터 체크
    if (!records || records.length === 0) {
        onError?.('다운로드할 데이터가 없습니다.');
        return false;
    }

    // 2. 동적 import (번들 최적화) ★매우 중요 — @e965/xlsx만 사용 (R6)
    const XLSX = await import('@e965/xlsx');

    // 3. 데이터 매핑 (사용자가 보기 편하게 한글 헤더 사용)
    const rows = records.map((rec) => ({
        '일자': rec.activityDate || '',
        '당사자명': rec.beneficiaryName || '',
        '활동내용': rec.details || '',
    }));

    // 4. 워크시트 생성 및 열 너비 설정
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 12 }, { wch: 14 }, { wch: 30 }];

    // 5. 다운로드 트리거
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '데이터');
    XLSX.writeFile(wb, `${filename}.xlsx`);
}
```

### 셀 서식(테두리·배경·병합)이 필요하면 ExcelJS

`@e965/xlsx` 커뮤니티 버전은 셀 서식을 파일에 기록하지 못한다. 인쇄본과 동일한 서식의 시트가 필요하면 **ExcelJS + file-saver**를 (역시 동적 import로) 쓴다 — 실전 예: `src/lib/excel/activityRecord.ts`의 `makeSheetStyler` 및 시비 기록지 함수들.

```typescript
const ExcelJS = (await import('exceljs')).default;
const { saveAs } = await import('file-saver');
```

## 2. PDF / 인쇄 출력은 이 스킬의 범위가 아니다

PDF·A4 양식 출력은 **브라우저 네이티브 인쇄**(`window.print()` + `PrintViewShell`)로 처리한다 → [add-print-view](../add-print-view/SKILL.md) 스킬을 따를 것. `src/lib/pdf/` 같은 디렉터리는 존재하지 않으며, html2canvas/html2pdf.js류 DOM 캡처 PDF는 재도입 금지다 ([do-not-reintroduce R1](../../rules/do-not-reintroduce.md)).

## 3. 체크리스트

- [ ] `@e965/xlsx`만 사용 — bare `'xlsx'` import 금지 (R6)
- [ ] `import('@e965/xlsx')` / `import('exceljs')`를 함수 내부에 배치해 **동적 임포트** 준수
- [ ] Firestore Timestamp 데이터가 섞여있다면 `?.toDate?.()`로 순수 Date 변환
- [ ] 컴포넌트 레벨에서 `onError`를 주입해 에러 시 Toast 알림 연결
- [ ] PDF/인쇄 요청이면 이 스킬이 아니라 [add-print-view](../add-print-view/SKILL.md)로 전환
