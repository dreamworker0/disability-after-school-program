/**
 * useAdminBadges — 사이드바 배지 카운트 훅
 * 이용자 수, 직원 수를 반환한다.
 */
import { useState, useEffect } from 'react';
import { collection, query, where, getCountFromServer } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from './useAuth';
import { logger } from '../lib/logger';

interface AdminBadges {
  beneficiaryCount: number | null;
  employeeCount: number | null;
}

export default function useAdminBadges(): AdminBadges {
  const { userData } = useAuth();
  const [beneficiaryCount, setBeneficiaryCount] = useState<number | null>(null);
  const [employeeCount, setEmployeeCount] = useState<number | null>(null);

  useEffect(() => {
    const orgId = userData?.organizationId;
    if (!orgId) return;

    let isMounted = true;
    const fetchCounts = async () => {
      try {
        const [bSnap, eSnap] = await Promise.all([
          getCountFromServer(query(collection(db, 'beneficiaries'), where('orgId', '==', orgId), where('isActive', '==', true))),
          getCountFromServer(query(collection(db, 'users'), where('organizationId', '==', orgId))),
        ]);
        if (isMounted) {
          setBeneficiaryCount(bSnap.data().count);
          setEmployeeCount(eSnap.data().count);
        }
      } catch (err) {
        logger.error('Failed to fetch admin badges:', err);
      }
    };

    fetchCounts();
    return () => { isMounted = false; };
  }, [userData?.organizationId]);

  return { beneficiaryCount, employeeCount };
}
