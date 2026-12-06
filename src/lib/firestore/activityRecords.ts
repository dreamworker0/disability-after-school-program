/**
 * 활동기록(activityRecords) 도메인 CRUD 진입점(배럴).
 *
 * 원래 하나의 큰 파일이었으나 관심사별 모듈로 분리했다. 소비자(훅·컴포넌트·테스트)와
 * firestore/index.ts 의 `export *` 재노출 호환을 위해 공개 API를 그대로 재노출한다.
 * - activityRecordsShared:       COL·fromDoc·sortForDisplay (모듈 공용, 내부 전용)
 * - activityRecordsQueries:      단발성 조회(getX) 함수들
 * - activityRecordsSubscription: 월별 하이브리드 델타 실시간 구독
 * - activityRecordsMutations:    생성·수정·삭제·확인·일괄 배치 + 충돌 에러
 */
export * from './activityRecordsQueries';
export * from './activityRecordsSubscription';
export * from './activityRecordsMutations';
