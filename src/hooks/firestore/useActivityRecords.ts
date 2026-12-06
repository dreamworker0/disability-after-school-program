import { useState, useEffect } from 'react';
import { subscribeActivityRecordsByMonth } from '../../lib/firestore/activityRecords';
import type { ActivityRecord } from '../../types/activityRecord';

export function useMonthlyActivityRecords(orgId: string | undefined, yearMonth: string) {
  const [records, setRecords] = useState<ActivityRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!orgId) {
       
      setRecords([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = subscribeActivityRecordsByMonth(
      orgId,
      yearMonth,
      (updatedRecords) => {
        setRecords(updatedRecords);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [orgId, yearMonth]);

  return { records, setRecords, loading, error };
}
