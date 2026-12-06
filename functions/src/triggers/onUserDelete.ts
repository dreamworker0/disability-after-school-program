import * as functions from 'firebase-functions/v1';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { log } from '../utils/helpers';

export const onUserDelete = functions
    .region('asia-northeast3')
    .auth.user()
    .onDelete(async (user) => {
        const uid = user.uid;
        const db = getFirestore();

        const userRef = db.collection('users').doc(uid);
        try {
            await userRef.update({
                name: '*** (탈퇴된 사용자)',
                email: `deleted-user-${uid}@example.com`,
                phone: '***-****-****',
                status: 'disabled',
                // role/organizationId 제거 — 삭제된 사용자가 기관 멤버 쿼리
                // (where organizationId == ...)나 admin 존재 판정에 잡히지 않도록 한다.
                role: null,
                organizationId: null,
                photoURL: '',
                // Timestamp 로 저장 — withdrawOrganization/deleteOrganization 등 다른 생명주기
                // 필드와 타입 일관성 유지(문자열/Timestamp 혼재 시 향후 범위 쿼리 누락 방지).
                deletedAt: FieldValue.serverTimestamp()
            });
            log('INFO', 'onUserDelete', '유저 익명화 처리 완료', { uid });
        } catch (error: any) {
            if (error.code === 5) {
                log('INFO', 'onUserDelete', '유저 문서가 존재하지 않아 익명화를 생략합니다.', { uid });
            } else {
                log('ERROR', 'onUserDelete', '유저 익명화 실패', { uid, error: error.message });
            }
        }
    });
