/**
 * Firestore — 알림 (Notifications) 관련 함수
 */
import {
    doc, updateDoc,
    collection, query, where, getDocs, addDoc, deleteDoc,
    orderBy, limit, serverTimestamp, onSnapshot,
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { captureError } from '../sentry';
import { NotificationSchema, type Notification } from '../../types/notification';
import { fromFirestore } from '../../schemas/common';

/**
 * 알림 생성.
 *
 * `senderUid` 는 호출부가 넘기지 않고 여기서 현재 사용자로 채운다 — `firestore.rules` 가
 * `senderUid == request.auth.uid` 를 요구하므로 값이 토큰과 어긋나면 애초에 저장되지 않는다.
 * 서버 발신(functions/src/utils/sendNotification.ts 등)은 Admin SDK 라 이 경로를 타지 않는다.
 */
export const createNotification = async (data: Record<string, unknown>) => {
    try {
        return await addDoc(collection(db, 'notifications'), {
            ...data,
            senderUid: auth.currentUser?.uid ?? '',
            read: false,
            createdAt: serverTimestamp(),
        });
    } catch (error) {
        captureError(error as Error, { context: 'createNotification', data });
        throw error;
    }
};

// 알림 목록 조회
export const getNotifications = async (uid: string, limitCount = 20) => {
    try {
        const q = query(
            collection(db, 'notifications'),
            where('targetUid', '==', uid),
            orderBy('createdAt', 'desc'),
            limit(limitCount)
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => fromFirestore(d, NotificationSchema));
    } catch (error) {
        captureError(error as Error, { context: 'getNotifications', uid });
        throw error;
    }
};

// 알림 읽음 처리
export const markNotificationRead = async (notificationId: string) => {
    try {
        await updateDoc(doc(db, 'notifications', notificationId), {
            read: true,
        });
    } catch (error) {
        captureError(error as Error, { context: 'markNotificationRead', notificationId });
        throw error;
    }
};

// 미읽은 알림 실시간 구독
export const subscribeNotifications = (uid: string, callback: (notifications: Notification[]) => void) => {
    const q = query(
        collection(db, 'notifications'),
        where('targetUid', '==', uid),
        where('read', '==', false),
        orderBy('createdAt', 'desc'),
        limit(10)
    );
    return onSnapshot(q, (snap) => {
        const notifications = snap.docs.map(d => fromFirestore(d, NotificationSchema));
        callback(notifications);
    }, (error) => {
        console.error('[Notifications] Snapshot error:', error);
    });
};

// 알림 삭제 처리
export const deleteNotification = async (notificationId: string) => {
    try {
        await deleteDoc(doc(db, 'notifications', notificationId));
    } catch (error) {
        captureError(error as Error, { context: 'deleteNotification', notificationId });
        throw error;
    }
};
