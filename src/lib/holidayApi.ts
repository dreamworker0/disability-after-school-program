/**
 * 공공데이터 포털 - 한국천문연구원 특일 정보
 *
 * 클라이언트는 Firestore `system/holidays` 캐시만 읽는다.
 * 캐시는 서버 스케줄러(syncHolidaysScheduled)가 매주 월요일 갱신한다.
 */

import { db } from './firebase';
import { doc, getDoc } from 'firebase/firestore';
import { logger } from './logger';



// 연도별 메모리 캐시
const cache: Record<number, Record<string, string>> = {};

/**
 * 특정 연도의 공휴일 목록을 가져옵니다.
 * Firestore `system/holidays` 문서에서 조회하며,
 * 데이터가 없으면 빈 맵을 반환합니다 (서버 스케줄러가 갱신할 때까지 대기).
 *
 * @param {number} year - 조회할 연도 (예: 2026)
 * @returns {Promise<Object>} { 'YYYY-MM-DD': '공휴일명', ... }
 */
export const fetchPublicHolidays = async (year: number) => {
    // 1. 메모리 캐시 확인
    if (cache[year]) return cache[year];

    const yearStr = String(year);

    try {
        // 2. Firestore 캐시에서 조회
        const docRef = doc(db, 'system', 'holidays');
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
            const data = docSnap.data() as Record<string, unknown>;
            if (data[yearStr]) {
                const map = data[yearStr] as Record<string, string>;
                cache[year] = map;
                return map;
            }
        }

        // Firestore에 데이터가 없는 경우 (스케줄러가 아직 실행 전)
        logger.warn(`Firestore에 ${year}년 공휴일 데이터가 없습니다. 서버 스케줄러가 갱신할 때까지 빈 맵을 사용합니다.`);
    } catch (dbError) {
        logger.warn('Firestore에서 휴일 정보를 가져오지 못했습니다:', dbError);
    }

    return {};
};

/**
 * 공휴일 데이터를 월별로 그룹핑합니다.
 * @param {Object} holidayMap - { 'YYYY-MM-DD': '공휴일명' }
 * @returns {Object} { month: [{ date, name }] }
 */
export const groupHolidaysByMonth = (holidayMap: Record<string, string>) => {
    const grouped: Record<number, { date: string; name: string }[]> = {};
    Object.entries(holidayMap)
        .sort(([a], [b]) => a.localeCompare(b))
        .forEach(([date, name]) => {
            const month = parseInt(date.slice(5, 7));
            if (!grouped[month]) grouped[month] = [];
            grouped[month].push({ date, name });
        });
    return grouped;
};
