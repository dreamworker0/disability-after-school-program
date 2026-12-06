type CacheItem<T> = {
  data: T;
  timestamp: number;
};

class LocalMemoryCache {
  private cache: Map<string, CacheItem<unknown>> = new Map();
  // 콜드/만료 상태에서 같은 키를 동시에 요청하면 fetcher가 중복 실행(=중복 풀스캔)되므로
  // 진행 중인 fetch 프로미스를 공유한다(single-flight).
  private pending: Map<string, Promise<unknown>> = new Map();
  // 무효화 구독자: prefix → 콜백 집합. 마운트된 소비 화면이 다른 화면의 mutation으로
  // 인한 캐시 무효화를 즉시 감지해 refetch 하도록 한다(예: 계획틀 수정 → 활동계획 관리 화면 갱신).
  private listeners: Map<string, Set<() => void>> = new Map();

  /**
   * 캐시된 데이터를 가져오거나 갱신합니다.
   * @param key 고유 캐시 키 (예: `beneficiaries_${orgId}`)
   * @param fetcher 실제 데이터를 가져오는 비동기 함수
   * @param ttlMs 캐시 유지 시간 (밀리초). 기본값 1분(60000ms)
   */
  async getOrFetch<T>(key: string, fetcher: () => Promise<T>, ttlMs: number = 60000): Promise<T> {
    const now = Date.now();
    const cached = this.cache.get(key);

    if (cached && now - cached.timestamp < ttlMs) {
      return cached.data as T;
    }

    const inFlight = this.pending.get(key);
    if (inFlight) {
      return inFlight as Promise<T>;
    }

    const fetchPromise = (async () => {
      const data = await fetcher();
      this.cache.set(key, { data, timestamp: Date.now() });
      return data;
    })();
    this.pending.set(key, fetchPromise);

    // invalidate 후 새 fetch가 시작됐을 수 있으므로 내 프로미스일 때만 정리한다
    const cleanup = () => {
      if (this.pending.get(key) === fetchPromise) {
        this.pending.delete(key);
      }
    };
    fetchPromise.then(cleanup, cleanup);

    return fetchPromise;
  }

  /**
   * 특정 캐시를 강제로 삭제합니다. (생성/수정/삭제 액션 후 호출)
   */
  invalidate(key: string) {
    this.cache.delete(key);
    // 무효화 이후의 요청이 무효화 이전에 시작된 fetch 결과에 합류하지 않도록 끊는다
    this.pending.delete(key);
    this.notify(key);
  }

  /**
   * 접두사로 시작하는 모든 캐시를 삭제합니다. (예: `beneficiaries_`)
   */
  invalidatePrefix(prefix: string) {
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
    for (const key of this.pending.keys()) {
      if (key.startsWith(prefix)) {
        this.pending.delete(key);
      }
    }
    this.notify(prefix);
  }

  /**
   * 모든 캐시를 비웁니다.
   */
  clear() {
    this.cache.clear();
    this.pending.clear();
    for (const cbs of this.listeners.values()) {
      cbs.forEach(cb => cb());
    }
  }

  /**
   * 특정 prefix 캐시의 무효화를 구독합니다. 무효화가 발생하면 콜백이 호출됩니다.
   * mutation은 같은 탭(동일 JS 런타임)에서 일어나므로 탭 내 화면 간 즉시 동기화에 사용합니다.
   * (다른 기기/탭의 변경은 전파되지 않음 — 그 경우는 TTL 만료 또는 onSnapshot으로 커버.)
   * @returns 구독 해제 함수 (useEffect cleanup에서 호출)
   */
  subscribe(prefix: string, cb: () => void): () => void {
    let set = this.listeners.get(prefix);
    if (!set) {
      set = new Set();
      this.listeners.set(prefix, set);
    }
    set.add(cb);
    return () => {
      const s = this.listeners.get(prefix);
      if (!s) return;
      s.delete(cb);
      if (s.size === 0) this.listeners.delete(prefix);
    };
  }

  /**
   * 무효화된 key/prefix와 겹치는 구독자에게 통지한다.
   * 한쪽이 다른 쪽의 접두사이면 겹치는 것으로 본다
   * (예: 무효화 `dailyPlanTemplates_org1` ↔ 구독 `dailyPlanTemplates_org1`).
   */
  private notify(invalidated: string) {
    for (const [prefix, cbs] of this.listeners) {
      if (invalidated.startsWith(prefix) || prefix.startsWith(invalidated)) {
        cbs.forEach(cb => cb());
      }
    }
  }
}

export const localCache = new LocalMemoryCache();
