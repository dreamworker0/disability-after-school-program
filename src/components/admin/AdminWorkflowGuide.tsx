/**
 * AdminWorkflowGuide — 운영 순서 가이드
 * "이용자 → 반편성 → 활동계획 → 활동기록 → 기록지 출력" 순서를 데이터로 자동 감지해
 * 지금 어디까지 됐는지/다음에 뭘 해야 하는지 안내한다.
 * 핵심 단계(1~4)가 모두 완료된 기관에는 표시하지 않아 화면을 어지럽히지 않는다.
 */
import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { CheckCircle2, Circle, ArrowRight, ListChecks, X } from 'lucide-react';
import { getClassMatchings } from '../../lib/firestore/classMatchings';
import { getActivityPlansByMonth } from '../../lib/firestore/activityPlans';
import { getActivityRecordsByMonth } from '../../lib/firestore/activityRecords';
import { getOrganization, updateOrganization } from '../../lib/firestore/organizations';
import { logger } from '../../lib/logger';
import type { Organization } from '../../types/organization';

interface Props {
  organizationId?: string | null;
  beneficiaryCount: number;
  /** 최초 설정 위자드가 떠 있는 동안에는 숨긴다 */
  hidden?: boolean;
}

export default function AdminWorkflowGuide({ organizationId, beneficiaryCount, hidden }: Props) {
  const navigate = useNavigate();
  const [signals, setSignals] = useState<{ matching: boolean; plan: boolean; record: boolean } | null>(null);
  /** 이번 세션에서만 접어 둔 상태 — "지금은 그만 보기"는 개인 취향이라 저장하지 않는다. */
  const [dismissed, setDismissed] = useState(false);
  const yearMonth = format(new Date(), 'yyyy-MM');

  useEffect(() => {
    if (!organizationId || hidden) return;

    let cancelled = false;
    (async () => {
      try {
        // 준비 완료 표시는 **기관 문서**에 있다. 기기에 두면 담당자마다 다르게 보이고,
        // 한 번 켜지면 새 달에 반편성이 비어 있어도 영영 안내가 안 뜬다.
        // 값이 이번 달일 때만 신뢰해 추가 조회를 건너뛴다 — 달이 바뀌면 다시 판정한다.
        const org = (await getOrganization(organizationId)) as Organization | null;
        if (cancelled) return;
        if (org?.workflowGuideCompletedYearMonth === yearMonth) return;

        const [matchings, plans, records] = await Promise.all([
          getClassMatchings(organizationId, yearMonth),
          getActivityPlansByMonth(organizationId, yearMonth),
          getActivityRecordsByMonth(organizationId, yearMonth),
        ]);
        if (cancelled) return;
        setSignals({
          matching: matchings.some(m => m.group),
          plan: plans.length > 0,
          // status:'hidden' 은 화면에서 슬롯을 감출 때 생기는 툼스톤이라 기록이 아니다.
          // 그냥 세면 실제로는 한 줄도 안 쓴 기관이 STEP 4 완료로 표시된다.
          record: records.some(r => r.status !== 'hidden'),
        });
      } catch (err) {
        logger.error('운영 가이드 신호 조회 실패', err);
      }
    })();
    return () => { cancelled = true; };
  }, [organizationId, hidden, yearMonth]);

  const steps = useMemo(() => [
    { n: 1, title: '이용자 등록', desc: '서비스 이용자(당사자)를 등록합니다.', done: beneficiaryCount > 0, path: '/admin/beneficiaries' },
    { n: 2, title: '반편성', desc: '이용자를 반에 배정하고 담당 직원을 지정합니다.', done: !!signals?.matching, path: '/admin/class-matching' },
    { n: 3, title: '활동계획', desc: '월별 활동계획을 입력하거나 일괄 업로드합니다.', done: !!signals?.plan, path: '/admin/activity-plans' },
    { n: 4, title: '활동기록', desc: '실제 활동기록을 입력하거나 일괄 업로드합니다.', done: !!signals?.record, path: '/admin/activity-records' },
    { n: 5, title: '기록지 출력', desc: '월별 활동계획 및 기록지를 검수하고 출력합니다.', done: false, path: '/admin/monthly-activity-report' },
  ], [beneficiaryCount, signals]);

  const coreDone = !!signals && steps.slice(0, 4).every(s => s.done);

  // 이번 달 준비 완료를 기관에 남겨 다음 진입부터 조회를 아낀다.
  // employee 도 이 화면에 들어올 수 있고 기관 문서 쓰기는 admin 전용이라, 실패해도
  // 화면 동작에는 영향이 없다(다음 진입에서 다시 판정할 뿐).
  useEffect(() => {
    if (!coreDone || !organizationId) return;
    updateOrganization(organizationId, { workflowGuideCompletedYearMonth: yearMonth })
      .catch(err => logger.warn('운영 가이드 완료 표시 저장 실패(무시 가능)', err));
  }, [coreDone, organizationId, yearMonth]);

  if (hidden || dismissed || !signals || coreDone) return null;

  // 다음에 해야 할 단계 = 아직 안 된 첫 단계
  const nextStep = steps.find(s => !s.done)?.n ?? 5;

  return (
    <div className="glass-card border-2 border-primary-200 dark:border-primary-800/40 p-6 mb-6 animate-fade-in">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-lg font-bold text-surface-900 dark:text-surface-100 flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
            <ListChecks className="w-4 h-4 text-primary-600 dark:text-primary-400" />
          </span>
          운영 순서 가이드
        </h2>
        <button
          onClick={() => setDismissed(true)}
          className="text-surface-400 hover:text-surface-600 dark:hover:text-surface-300 transition-colors"
          aria-label="닫기"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <p className="text-xs text-surface-500 dark:text-surface-400 mb-4">
        기록지를 출력하려면 아래 순서로 준비하세요. <span className="text-surface-400">(이번 달 기준)</span>
      </p>

      <ol className="space-y-2">
        {steps.map(s => {
          const isNext = s.n === nextStep;
          return (
            <li
              key={s.n}
              className={`flex items-center gap-3 rounded-lg border p-3 transition-colors ${
                isNext
                  ? 'border-primary-300 dark:border-primary-700/60 bg-primary-50/60 dark:bg-primary-900/15'
                  : 'border-surface-200 dark:border-surface-700 bg-white/50 dark:bg-surface-800/30'
              }`}
            >
              {s.done
                ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                : <Circle className={`w-5 h-5 shrink-0 ${isNext ? 'text-primary-500' : 'text-surface-300 dark:text-surface-600'}`} />}
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold ${s.done ? 'text-surface-500 dark:text-surface-400' : 'text-surface-900 dark:text-surface-100'}`}>
                  STEP {s.n}. {s.title}
                  {isNext && <span className="ml-2 text-[10px] font-bold text-primary-600 dark:text-primary-400 bg-primary-100 dark:bg-primary-900/40 px-1.5 py-0.5 rounded">다음 할 일</span>}
                </p>
                <p className="text-xs text-surface-500 dark:text-surface-400 mt-0.5">{s.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate(s.path)}
                className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors shadow-sm ${
                  isNext
                    ? 'bg-primary-600 hover:bg-primary-700 text-white'
                    : 'bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 text-surface-700 dark:text-surface-200 hover:bg-surface-50 dark:hover:bg-surface-700'
                }`}
              >
                바로가기 <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
