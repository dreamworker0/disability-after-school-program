---
name: firestore-query-optimization
description: Firestore 읽기 비용 방어 및 쿼리 최적화 가이드 — 서버측 필터링, 월 데이터 캐시 계층(monthlyOrgData·monthCache 델타 동기화), localCache 통계 패턴, computeDashboardStats 빈도 상향 금지(R8). 월 단위 데이터 조회·통계·대시보드 쿼리를 추가하거나 수정할 때 참고
---
<!-- 자동 생성: check-agent-docs --fix 로 생성. 직접 고치지 말고 원본 .agent/skills/firestore-query-optimization/SKILL.md 를 고친 뒤 재생성한다. -->

이 스킬의 원본은 [`.agent/skills/firestore-query-optimization/SKILL.md`](../../../.agent/skills/firestore-query-optimization/SKILL.md) 이다 (Antigravity 와 공유).
작업을 시작하기 전에 원본을 끝까지 읽고 그 절차를 따른다.
