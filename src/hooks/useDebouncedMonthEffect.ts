import { useEffect, useRef } from 'react';

/**
 * 월 이동 등 자주 바뀌는 키에 묶인 페칭을, 첫 실행은 즉시·이후 변경은 짧게 디바운스해 실행한다.
 * 사용자가 ◀/▶로 빠르게 여러 달을 이동하면 거쳐 가는 중간 월이 모두 페칭되어 비용·지연이
 * 생기던 문제를, 마지막으로 멈춘 월만 페칭하도록 줄인다(기존 seq 가드와 함께 동작).
 *
 * @param run    실행할 콜백 (보통 fetchData). deps 변경 시점의 최신 클로저가 캡처된다.
 * @param deps   키 의존성 (예: [currentMonth, orgId]).
 * @param ready  false면 실행하지 않는다 (예: orgId가 아직 없음). true가 된 첫 실행은 즉시 실행.
 * @param delayMs 디바운스 지연 (기본 300ms).
 */
export function useDebouncedMonthEffect(
  run: () => void,
  deps: unknown[],
  ready = true,
  delayMs = 300,
) {
  const firstRef = useRef(true);
  useEffect(() => {
    if (!ready) return;
    // 콜드 진입(또는 ready가 처음 true가 된 시점)은 지연 없이 즉시 실행한다.
    if (firstRef.current) {
      firstRef.current = false;
      run();
      return;
    }
    const t = setTimeout(run, delayMs);
    return () => clearTimeout(t);
    // run은 deps 변경 시점의 최신값을 캡처하므로 의도적으로 deps에서 제외한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
