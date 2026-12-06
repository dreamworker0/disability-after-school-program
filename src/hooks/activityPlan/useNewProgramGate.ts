/**
 * useNewProgramGate — 분류표에 없는 프로그램으로 계획을 저장하려 할 때의 '새로운 프로그램 분류 지정' 관문.
 *
 * 저장할 계획에 미등록 프로그램이 있으면 바로 저장하지 않고 모달을 띄워 대분류/중분류를 먼저 정하게 하고,
 * 모달에서 확인하면 보관해 둔 저장 함수(submitCallback)를 실행한다. 없으면 즉시 저장한다.
 * (지정하지 않으면 월별 보고서에서 대분류가 '내부'로 처리된다)
 *
 * useActivityPlanManager 에서 분리한 응집 단위 — 동작은 동일하다.
 */
import { useState } from 'react';
import { resolveNewProgramDefaults } from '../../lib/activityPlanProgramCategory';
import { findNewProgramNames } from '../../lib/activityPlanManagerSelectors';
import type { ActivityPlan, ActivityPlanFormData } from '../../types/activityPlan';

export type PendingNewProgram = { subCategory: string; mainCategory: string; midCategory: string };

interface Options {
  /** 기관이 없으면 아무것도 하지 않는다 */
  orgId: string | null | undefined;
  /** 분류표의 프로그램명 — 비활성 포함 전체 (비활성은 이미 등록된 것이라 신규로 잡지 않는다) */
  knownProgramNames: ReadonlySet<string>;
  /** 그 달 계획 — 삭제된 프로그램이 남긴 대분류를 복원하는 데 쓴다 */
  plans: ActivityPlan[];
}

export function useNewProgramGate({ orgId, knownProgramNames, plans }: Options) {
  const [newProgramModalOpen, setNewProgramModalOpen] = useState(false);
  const [pendingNewPrograms, setPendingNewPrograms] = useState<PendingNewProgram[]>([]);
  const [submitCallback, setSubmitCallback] = useState<(() => Promise<void>) | null>(null);

  const checkAndSubmit = (plansToCheck: ActivityPlanFormData[], executeSubmit: () => Promise<void>) => {
    if (!orgId) return;
    const newProgNames = findNewProgramNames(plansToCheck, knownProgramNames);
    if (newProgNames.length > 0) {
      // 삭제된 프로그램이 계획에 대분류를 남겼다면 그 값으로 복원(예: 외부), 없으면 '기타'
      setPendingNewPrograms(resolveNewProgramDefaults(newProgNames, plans));
      setSubmitCallback(() => executeSubmit);
      setNewProgramModalOpen(true);
    } else {
      executeSubmit();
    }
  };

  return {
    checkAndSubmit,
    newProgramModalOpen, setNewProgramModalOpen,
    pendingNewPrograms, setPendingNewPrograms,
    submitCallback, setSubmitCallback,
  };
}
