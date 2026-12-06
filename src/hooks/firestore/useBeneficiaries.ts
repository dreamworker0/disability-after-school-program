import { useState, useEffect } from 'react';
import { getBeneficiaries } from '../../lib/firestore/beneficiaries';
import type { Beneficiary } from '../../types/beneficiary';
import { localCache } from '../../lib/localCache';

export function useBeneficiaries(orgId: string | undefined) {
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function fetchBeneficiaries() {
      if (!orgId) {
        if (isMounted) {
          setBeneficiaries([]);
          setLoading(false);
        }
        return;
      }
      try {
        setLoading(true);
        const data = await getBeneficiaries(orgId);
        if (isMounted) {
          setBeneficiaries(data);
          setError(null);
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err : new Error('Failed to fetch beneficiaries'));
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    fetchBeneficiaries();

    // 로컬 캐시 무효화 구독 등록
    let unsub: (() => void) | undefined;
    if (orgId) {
      unsub = localCache.subscribe(`beneficiaries_${orgId}`, () => {
        fetchBeneficiaries();
      });
    }

    return () => {
      isMounted = false;
      if (unsub) {
        unsub();
      }
    };
  }, [orgId]);

  return { beneficiaries, setBeneficiaries, loading, error };
}

