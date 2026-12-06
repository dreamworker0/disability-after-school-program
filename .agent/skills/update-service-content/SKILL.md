---
name: update-service-content
description: 랜딩 페이지·FAQ·업데이트 소식(릴리스노트) 등 서비스 소개 콘텐츠를 갱신할 때 사용하는 체크리스트 (faqData→functions 동기화, 배포 트리거 조건 포함)
---

# 서비스 콘텐츠(랜딩·FAQ·업데이트 소식) 갱신 스킬

기능 릴리스 후 반복되는 커밋 유형이다 (예: `feat(content): 랜딩·FAQ·업데이트 소식 최신화`). 세 표면은 모두 **비로그인 경량 엔트리**(`src/lightEntry.tsx`)에 직접 import되어 있다:

| 표면 | 데이터/컴포넌트 | 라우트 |
|---|---|---|
| 랜딩 페이지 | `src/components/auth/LandingPage.tsx` | `/` |
| FAQ | `src/lib/faqData.ts` → `src/components/auth/FAQPage.tsx` | `/faq` (+`#id` 딥링크) |
| 업데이트 소식 | `src/lib/releaseNotes.ts` → `src/components/auth/ReleaseNotesPage.tsx` | `/release-notes` |

> ⛔ **`functions/src/utils/faqData.ts`를 직접 수정하지 말 것.** 정본은 `src/lib/faqData.ts` 하나다. functions 쪽 파일은 [`functions/scripts/sync-shared.mjs`](../../../functions/scripts/sync-shared.mjs)(functions `prebuild`·`pretest`)가 정본을 `functions/src/utils/faqData.ts`로 복사하며 빌드 때마다 덮어쓴다(`legalVersions.ts`·`beneficiaryReferences.ts` 도 같은 방식). 과거 이 prebuild 경로 버그로 **AI FAQ가 낡은 데이터로 답변하는 사고**가 있었다 — 복사본을 고치면 다음 빌드에서 사라진다. 커밋된 복사본이 정본과 다르면 pre-commit·CI 의 `npm run check:functions-shared` 가 막는다 → `npm run sync:functions-shared` 후 복사본도 함께 커밋.

---

## 1. FAQ 갱신 — `src/lib/faqData.ts`

항목 형식:

```ts
{
    id: "how-to-apply",          // kebab-case 고유 ID — URL 해시 딥링크(/faq#how-to-apply)에 사용
    question: "기관 도입은 어떻게 신청하나요?",
    answer: [                     // 문단 배열 — 문단마다 한 요소
        "본문 문단...",
        "💡 팁·주의는 💡 접두 관례",
    ],
}
```

규칙:
- **기존 `id`를 바꾸지 않는다** — 외부 공유된 딥링크(`FAQPage`의 링크 복사 기능)와 AI 답변의 FAQ 토큰(`AskAIModal`이 `/faq#${id}`로 이동)이 깨진다.
- `FAQPage.tsx`는 `FAQ_ITEMS`로 JSON-LD(FAQ 구조화 데이터)도 자동 생성하므로 별도 SEO 작업 불필요.
- 서비스 정책(요금, 승인 소요일 등)을 답변에 쓸 때는 **현재 운영 실태와 일치**하는지 확인.

### FAQ는 AI 도우미의 지식 베이스다 (functions 동기화)
`FAQ_ITEMS`와 `buildFaqPromptText()`는 Cloud Functions에서도 쓰인다 — `functions/src/api/askAI.ts`(AI에게 물어보기), `functions/src/api/generateFeedbackDraft.ts`·`functions/src/api/regenerateFeedbackDraft.ts`. 따라서:

- FAQ 수정이 **웹 FAQ 페이지에는 프론트 배포만으로** 반영되지만, **AI 답변에는 functions 빌드+배포가 되어야** 반영된다.
- master push 시 `deploy.yml`이 프론트·functions를 함께 배포하므로 보통 자동 해결되지만, `--only hosting` 수동 배포 등 부분 배포 시 AI FAQ가 낡은 채 남는다 — FAQ를 고쳤으면 functions도 배포됐는지 확인.
- `cd functions && npm run build`(prebuild)·`npm test`(pretest)가 복사를 수행한다. 루트에서는 `npm run sync:functions-shared` (스크립트가 자기 위치 기준 경로라 cwd 무관).

---

## 2. 업데이트 소식 갱신 — `src/lib/releaseNotes.ts`

항목 형식 (배열 **맨 앞**에 최신 항목 추가):

```ts
{
    date: '2026-07-02',                       // 실제 배포일
    title: '한 줄 요약 + 이모지 🧾',
    items: [
        { type: 'new', text: '...' },         // new=✨신규 / improved=💡개선 / fixed=🐛수정 배지
        { type: 'improved', text: '...' },
        { type: 'fixed', text: '...' },
    ],
}
```

규칙 (파일 헤더 주석이 정본):
- **사용자가 이해할 수 있는 변경만** 기술한다. 기술 용어(컴포넌트명, Firestore, Cloud Functions 등) 금지 — "화면 전환 속도가 빨라졌습니다"처럼 사용자 체감 언어로.
- 리팩터링·내부 성능 작업은 체감 효과가 있을 때만, 효과 중심으로 쓴다.
- `type`은 `'new' | 'improved' | 'fixed'` 세 가지뿐 (`ReleaseItem` 타입) — 배지 매핑은 `ReleaseNotesPage.tsx`에 있다.

---

## 3. 랜딩 페이지 갱신 — `src/components/auth/LandingPage.tsx`

- **주장은 현실과 일치해야 한다**: 요금 문구(현재 "당사자 1인당 5,000원"), 기능 나열, 지원 환경 등은 실제 배포된 기능·운영 정책과 대조한다. 요금이 바뀌면 랜딩과 FAQ의 요금 관련 답변을 **같은 커밋에서 함께** 수정.
- 랜딩은 경량 엔트리 소속이다 — **무거운 의존성 추가 금지** (차트·에디터 등을 정적 import하면 비로그인 첫 로드가 커진다). 빌드 후 `scripts/check-bundle-size.ts`가 지키고 있지만, 애초에 넣지 않는 게 원칙.
- 다크모드: 랜딩/인증 화면은 `useForceLightMode`로 라이트 고정이므로 `dark:` 페어링 부담이 없다 — 단 이 전제를 깨는 변경(강제 라이트 해제)은 별도 검토.

---

## 4. 배포 트리거 주의

- **master push = 프로덕션 배포**다 (`deploy.yml`). 단 `paths-ignore: ['.github/**', '**.md']` — **`.md`만 바꾼 커밋은 배포를 건너뛴다.**
- 이 스킬이 다루는 파일(`faqData.ts`, `releaseNotes.ts`, `LandingPage.tsx`)은 전부 **코드(.ts/.tsx)라서 배포가 돈다.** "문서만 고쳤으니 배포 안 되겠지"라고 착각하지 말 것 — 콘텐츠 커밋도 일반 릴리스와 동일하게 CI를 통과해야 하고, push 후 `gh run watch`로 감시한다.
- 반대로 릴리스노트만 `.md`로 옮기자는 제안은 하지 말 것 — 소식 페이지는 TS 데이터에서 렌더링되는 현 구조가 정본.

---

## 5. 콘텐츠 릴리스 체크리스트

- [ ] 새 기능이 **실제로 프로덕션에 배포된 후** 소식/랜딩에 기술 (배포 전 홍보 금지)
- [ ] `releaseNotes.ts` 맨 앞에 항목 추가 — 배포일, 사용자 언어, type 3종만
- [ ] FAQ: 정본 `src/lib/faqData.ts`만 수정, 기존 `id` 유지, 새 항목은 고유 kebab-case id → `npm run sync:functions-shared` 로 복사본 갱신 후 함께 커밋
- [ ] FAQ 변경 시 functions까지 배포됐는지 확인 (AI FAQ 반영 조건)
- [ ] 랜딩 문구(요금·기능 주장)가 현실과 일치 — 요금 변경은 랜딩+FAQ 동시 수정
- [ ] 경량 엔트리에 무거운 의존성 미추가 (번들 사이즈 게이트 통과)
- [ ] `npm run type-check` + 로컬에서 `/`·`/faq`·`/release-notes` 눈으로 확인 (비로그인 화면이므로 mock E2E/로컬 dev로 충분)
- [ ] push 후 Actions 감시 (`gh run list` / `gh run watch`) — 콘텐츠 커밋도 배포를 돌린다
