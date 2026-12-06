# 글로벌 룰: PWA 및 오프라인 우선주의 체크 (Offline-First Validation)

이 규칙은 `장애청소년 방과후활동 지원 관리` 프로젝트에서 데이터를 읽거나 쓰는 기능을 추가/수정할 때 **반드시 준수**해야 하는 글로벌 행동 규칙입니다.

## 1. 목적
장애인 돌봄 및 활동 지원 서비스 특성상 네트워크 환경이 열악한 복지관 외부 현장이나 엘리베이터, 지하 공간 등에서 데이터 입력을 시도할 수 있습니다. 기능을 구현할 때 오프라인 상황과 PWA 특성을 고려한 코드를 우선적으로 작성하기 위함입니다.

## 2. 세부 원칙
- **선행 룰 확인**: 데이터 CUD(생성/수정/삭제) 로직 구현 요청을 받을 시 항상 이 규칙을 염두에 둡니다.
- **오프라인 감지**: 사용자 디바이스의 네트워크 상태(`navigator.onLine` 또는 관련된 hook)를 인지하고 UI에 반영되어야 합니다.
- **Firestore 캐싱 고려**: Firestore의 Offline Persistence 기능을 켜두었거나 관련 hook(`useRetry` 등)을 사용하는 경우 무한 로딩 상태에 빠지지 않도록 Timeout과 재시도(Retry) 로직을 결합해야 합니다.
- **낙관적 업데이트 (Optimistic Update)**: UI에서는 일단 업데이트된 화면을 먼저 표시하여 사용자 경험의 중단을 방지해야 합니다.

## 3. 에이전트 체크리스트
에이전트는 사용자가 "저장 기능 만들어줘", "버튼 눌렀을 때 API 호출되게 해줘" 등을 요청할 때 다음을 체크해야 합니다:
1. "오프라인 상태에서 이 기능을 사용할 경우 어떻게 UI를 처리할 것인가?"
2. 네트워크 오류, 지연(Timeout) 시 재시도 로직(`useRetry().runWithRetry`)을 사용하는가?
3. 작성된 코드가 브라우저의 오프라인 상태 또는 서비스 워커와 충돌하지 않는가?

요구사항이 분명치 않다면 사용자와 위 항목들을 먼저 논의하세요.

> ⛔ **자체 오프라인 쓰기 큐를 새로 구현하지 않는다.** 과거의 큐(`offlineSync.ts` 등)는 실사용 경로가 없어
> 2026-06 제거됐다. 오프라인 쓰기는 Firestore 네이티브 오프라인 퍼시스턴스에 맡기고,
> UI는 `OfflineBanner` + `runWithRetry`로 처리한다 → [do-not-reintroduce R9](do-not-reintroduce.md)

---

## 4. 낙관적 동시성 제어 (Optimistic Concurrency)

동일 기록을 두 사용자가 동시에 수정할 때 데이터 유실을 방지하는 패턴이다.
`lib/firestore/activityRecords.ts`의 `updateActivityRecord`에 구현되어 있다.

### 4.1 동작 방식

```typescript
// updateActivityRecord(id, data, expectedUpdatedAt?)
// - 온라인 + expectedUpdatedAt 제공 시 → 트랜잭션으로 서버 updatedAt 확인 후 수정
// - 오프라인 또는 expectedUpdatedAt 없을 때 → 단순 updateDoc (네이티브 큐 처리)

try {
    const newUpdatedAt = await updateActivityRecord(id, formData, record.updatedAt);
    // 성공 시 newUpdatedAt으로 로컬 토큰 갱신 (연속 편집 false-conflict 방지)
    setRecord(prev => ({ ...prev, updatedAt: newUpdatedAt ?? prev.updatedAt }));
} catch (err) {
    if (err instanceof ActivityRecordConflictError) {
        // 다른 사용자가 먼저 수정 — 사용자에게 알리고 최신본 재로드
        toast.error('다른 사용자가 수정했습니다. 최신 내용을 불러옵니다.');
        const latest = await getActivityRecordById(id);
        if (latest) setRecord(latest);
    } else {
        toast.error('저장에 실패했습니다.');
    }
}
```

### 4.2 에이전트 지침

- 활동 기록 **수정** 로직을 새로 구현할 때 반드시 `expectedUpdatedAt`을 전달해 동시성 충돌을 감지한다.
- `ActivityRecordConflictError`를 catch하지 않으면 다른 사용자의 변경이 **무음으로 덮어써진다.**
- 오프라인 환경에서는 트랜잭션이 동작하지 않으므로 단순 `updateDoc`으로 자동 폴백된다.
