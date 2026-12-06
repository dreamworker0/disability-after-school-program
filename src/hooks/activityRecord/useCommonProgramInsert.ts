/**
 * useCommonProgramInsert — 활동기록 화면의 '공통 프로그램(일정 삽입)' 흐름.
 *
 * 반 구성원 각자의 그 날 일정에 [start,end] 프로그램을 끼워넣고 겹친 기록은 분할한다.
 * 삽입 계획은 순수 함수 planCommonProgramInsert(lib/commonProgramInsert)가 만들고, 여기서는
 * 그 계획을 Firestore 에 쓰고 → 로컬 기록에 낙관적으로 병합하고 → 감사 로그를 남긴다.
 * 분류표에 없는 프로그램이면 먼저 '새로운 프로그램 분류 지정' 모달을 거친다.
 *
 * useActivityRecordManager 에서 분리한 응집 단위 — 동작은 동일하다.
 */
import { useMemo, useState } from 'react';
import type React from 'react';
import toast from '../../lib/toast';
import { addActivityRecord, updateActivityRecord, deleteActivityRecord } from '../../lib/firestore/activityRecords';
import { addProgramChangeLog } from '../../lib/firestore/programChangeLogs';
import { getPrograms } from '../../lib/firestore/programs';
import { planCommonProgramInsert, type TemplateSlot } from '../../lib/commonProgramInsert';
import { resolveNewProgramDefaults } from '../../lib/activityPlanProgramCategory';
import {
  buildCommonProgramPreview,
  listMatchingGroups,
  mergeRecordWrites,
  type CommonProgramInsertPreview,
} from '../../lib/activityRecordManagerSelectors';
import { logger } from '../../lib/logger';
import type { ActivityPlan } from '../../types/activityPlan';
import type { ActivityRecord, ActivityRecordFormData } from '../../types/activityRecord';
import type { Beneficiary } from '../../types/beneficiary';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { ClassMatching } from '../../types/classMatching';
import type { DailyPlanTemplate } from '../../types/dailyPlanTemplate';
import type { Program } from '../../types/program';

/** 공통 프로그램(일정 삽입) 제출 파라미터 */
export type CommonProgramChangeParams = {
  date: string;
  group: string;            // 반 이름(로그용)
  startTime: string;        // 'HH:mm' 삽입 시작
  endTime: string;          // 'HH:mm' 삽입 종료
  program: string;          // 삽입할 프로그램명
  reason: string;
};

interface Options {
  /** 로그인 사용자 — organizationId 가 없으면 아무것도 쓰지 않는다 */
  userData: { organizationId?: string | null; id?: string; name?: string } | null | undefined;
  records: ActivityRecord[];
  setRecords: React.Dispatch<React.SetStateAction<ActivityRecord[]>>;
  plans: ActivityPlan[];
  monthlyActivities: BeneficiaryMonthlyActivity[];
  dailyPlanTemplatesData: DailyPlanTemplate[];
  /** 구성원별 계획틀이 없을 때 쓰는 기관 기본 템플릿 */
  fallbackTemplate: TemplateSlot[];
  classMatchings: ClassMatching[];
  beneficiaries: Beneficiary[];
  /** 분류표(programs) — 미등록 프로그램 판별용. 신규 등록 후 setProgramObjects 로 갱신한다 */
  programObjects: Program[];
  setProgramObjects: (programs: Program[]) => void;
}

export function useCommonProgramInsert({
  userData, records, setRecords, plans, monthlyActivities, dailyPlanTemplatesData, fallbackTemplate,
  classMatchings, beneficiaries, programObjects, setProgramObjects,
}: Options) {
  // 공통 프로그램 변경 모달
  const [isCommonProgramModalOpen, setIsCommonProgramModalOpen] = useState(false);

  // '새로운 프로그램 분류 지정' 모달 — 분류표에 없는 프로그램으로 공통 변경 시 대분류/중분류 지정
  const [newProgramModalOpen, setNewProgramModalOpen] = useState(false);
  const [pendingNewPrograms, setPendingNewPrograms] = useState<{ subCategory: string; mainCategory: string; midCategory: string }[]>([]);
  const [submitCallback, setSubmitCallback] = useState<(() => Promise<void>) | null>(null);

  // 분류표(programs) 등록 여부 판별용 이름 집합 — 활성/비활성 전체 기준.
  // 보고서 매칭(getSlotCategory)·사용자 입력(trim)과 일관되게 trim 후 비교한다.
  const knownProgramNames = useMemo(
    () => new Set(programObjects.map(p => p.subCategory.trim()).filter(Boolean)),
    [programObjects]
  );

  /** 월별 그룹(반) 목록 — classMatchings 기준 */
  const commonProgramGroups = useMemo(() => listMatchingGroups(classMatchings), [classMatchings]);

  /**
   * 한 구성원에 대한 일정 삽입/분할 계획. 순수 계산 로직은 lib/commonProgramInsert 로 분리되어 있고,
   * 여기서는 그 달의 데이터(records/plans/monthlyActivities/templates)를 묶어 전달만 한다.
   */
  const planMemberInsert = (beneficiaryId: string, group: string, date: string, winStart: string, winEnd: string, program: string) =>
    planCommonProgramInsert(
      { beneficiaryId, group, date, winStart, winEnd, program },
      { records, plans, monthlyActivities, dailyPlanTemplatesData, fallbackTemplate },
    );

  /** 일정 삽입 미리보기 — 반 구성원별 적용 결과 요약 */
  const getCommonProgramInsertPreview = (group: string, date: string, winStart: string, winEnd: string, program: string): CommonProgramInsertPreview[] =>
    buildCommonProgramPreview(
      { group, date, winStart, winEnd, program },
      classMatchings,
      beneficiaries,
      (beneficiaryId, prog) => planMemberInsert(beneficiaryId, group, date, winStart, winEnd, prog),
    );

  /** 일정 삽입 핸들러 — 반 구성원 각자의 그 날 일정에 [start,end] 프로그램을 끼워넣고 겹친 기록은 분할 */
  const handleCommonProgramSubmit = async ({ date, group, startTime, endTime, program, reason }: CommonProgramChangeParams) => {
    if (!userData?.organizationId) return;
    const prog = program.trim();
    if (!startTime || !endTime || startTime >= endTime || !prog) {
      toast.error('시작·종료 시간과 프로그램명을 올바르게 입력하세요.');
      return;
    }
    const members = classMatchings.filter(m => m.group === group);
    if (members.length === 0) {
      toast.error('반 구성원이 없습니다.');
      return;
    }

    const exec = async () => {
      if (!userData?.organizationId) return;
      try {
        const orgId = userData.organizationId;
        // users 문서 id = Auth uid. 문서에는 uid 필드가 없어(joinOrganization 이 쓰지 않는다)
        // userData.uid 는 비어 있다 — 그러면 createdBy·changedByUid 가 '' 가 되어 규칙에 막힌다.
        const uid = userData.id ?? '';

        // 낙관적 즉시 반영을 위해 쓰기 결과를 누적 (스냅샷과 id 기준 병합)
        const deletedIds: string[] = [];
        const updatedMap = new Map<string, Partial<ActivityRecord>>();
        const createdRecords: ActivityRecord[] = [];
        const nowIso = new Date().toISOString();

        // 각 구성원의 deletes/updates/creates 는 서로 다른 문서를 대상으로 하므로(디스조인트)
        // 순차 await 대신 동시에 실행해 라운드트립 지연을 줄인다. CRUD 함수의 검증·스탬핑·
        // 캐시 무효화 의미는 그대로 유지된다. 낙관적 병합용 누적 맵은 await 전에 동기로 채운다.
        const writeOps: Promise<unknown>[] = [];
        for (const m of members) {
          const name = beneficiaries.find(b => b.id === m.beneficiaryId)?.name ?? '';
          const plan = planMemberInsert(m.beneficiaryId, group, date, startTime, endTime, prog);
          for (const id of plan.deletes) {
            deletedIds.push(id);
            writeOps.push(deleteActivityRecord(id));
          }
          for (const u of plan.updates) {
            const fields = {
              timeSlot: u.piece.timeSlot,
              startTime: u.piece.startTime,
              endTime: u.piece.endTime,
              programCategory: u.piece.programCategory,
              status: 'completed' as const,
            };
            updatedMap.set(u.id, fields);
            writeOps.push(updateActivityRecord(u.id, fields));
          }
          for (const c of plan.creates) {
            const data: ActivityRecordFormData = {
              date,
              beneficiaryId: m.beneficiaryId,
              beneficiaryName: name,
              timeSlot: c.timeSlot,
              programCategory: c.programCategory,
              startTime: c.startTime,
              endTime: c.endTime,
              status: 'completed',
              supportContent: '',
              paymentApproved: false,
              paymentModified: false,
            };
            writeOps.push(
              addActivityRecord(orgId, uid, data).then(docId => {
                createdRecords.push({ id: docId, orgId, createdBy: uid, createdAt: nowIso, updatedAt: nowIso, ...data } as ActivityRecord);
              })
            );
          }
        }
        await Promise.all(writeOps);

        // 로컬 records 즉시 갱신 (실시간 스냅샷 지연 대비, id 기준 병합으로 중복 방지)
        setRecords(prev => mergeRecordWrites(prev, { deletedIds, updated: updatedMap, created: createdRecords }));

        // 감사 로그 (실패해도 변경 자체는 이미 반영됨)
        try {
          await addProgramChangeLog(orgId, {
            date,
            yearMonth: date.slice(0, 7),
            group,
            timeSlots: [`${startTime}~${endTime}`],
            newProgram: prog,
            startTime,
            endTime,
            reason: reason ?? '',
            affectedCount: members.length,
            changedByUid: uid,
            changedByName: userData.name ?? '',
          });
        } catch (logErr) {
          logger.error('프로그램 변경 로그 기록 실패:', logErr);
        }

        toast.success(`${members.length}명에게 ${startTime}~${endTime} ${prog} 일정을 적용했습니다.`);
        setIsCommonProgramModalOpen(false);
        // records 실시간 리스너가 자동으로 갱신하므로 별도 fetch 불필요
      } catch (error) {
        logger.error('일정 삽입 오류:', error);
        toast.error('일정 적용에 실패했습니다.');
      }
    };

    // 분류표에 없는 프로그램이면 먼저 대분류/중분류를 지정하도록 모달을 띄운다
    // (지정하지 않으면 월별 보고서에서 대분류가 '내부'로 처리된다)
    if (!knownProgramNames.has(prog)) {
      setPendingNewPrograms(resolveNewProgramDefaults([prog], plans));
      setSubmitCallback(() => exec);
      setNewProgramModalOpen(true);
      return;
    }
    await exec();
  };

  /** 신규 프로그램 등록 후 분류표(programObjects)를 갱신해 재판별에 반영한다. */
  const handleNewProgramSuccess = () => {
    if (!userData?.organizationId) return;
    getPrograms(userData.organizationId).then(setProgramObjects).catch(logger.error);
  };

  return {
    isCommonProgramModalOpen,
    setIsCommonProgramModalOpen,
    handleCommonProgramSubmit,
    commonProgramGroups,
    getCommonProgramInsertPreview,
    newProgramModalOpen,
    setNewProgramModalOpen,
    pendingNewPrograms,
    setPendingNewPrograms,
    submitCallback,
    setSubmitCallback,
    handleNewProgramSuccess,
  };
}
