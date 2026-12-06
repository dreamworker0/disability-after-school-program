/**
 * useDepartmentManager — 기관 부서(organization.departments) CRUD.
 * useEmployeeManager 에서 추출한 서브훅. 직원 생명주기와 무관한 부서 관리 로직만 담당한다.
 * 상태를 직접 소유하지 않고 부모의 organization/setOrganization·fetchData 를 받아 조작한다.
 */
import { useCallback } from 'react';
import { doc, writeBatch } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { updateOrganization } from '../../lib/firestore';
import type { User } from '../../types/user';
import type { Organization } from '../../types/organization';
import type { useToast } from '../useToast';
import type { useConfirm } from '../useConfirm';
import type useRetry from '../useRetry';

type ShowToast = ReturnType<typeof useToast>['showToast'];
type Confirm = ReturnType<typeof useConfirm>['confirm'];
type RunWithRetry = ReturnType<typeof useRetry>['runWithRetry'];

interface DepartmentManagerDeps {
    orgId?: string | null;
    organization: Organization | null;
    setOrganization: React.Dispatch<React.SetStateAction<Organization | null>>;
    employees: User[];
    disabledEmployees: User[];
    runWithRetry: RunWithRetry;
    showToast: ShowToast;
    confirm: Confirm;
    fetchData: () => Promise<void>;
}

export function useDepartmentManager({
    orgId,
    organization,
    setOrganization,
    employees,
    disabledEmployees,
    runWithRetry,
    showToast,
    confirm,
    fetchData,
}: DepartmentManagerDeps) {
    const handleAddDepartment = useCallback(async (newDept: string) => {
        if (!orgId || !organization) return;
        const deptName = newDept.trim();
        if (!deptName) return;

        if (organization.departments?.includes(deptName)) {
            showToast('이미 존재하는 부서입니다.', 'warning');
            return;
        }

        const nextDepartments = [...(organization.departments || []), deptName];
        await runWithRetry('add-dept', async () => {
            await updateOrganization(orgId, { departments: nextDepartments });
            setOrganization({ ...organization, departments: nextDepartments });
            showToast('부서가 추가되었습니다.', 'success');
        }, { errorMessage: '부서 추가에 실패했습니다.' });
    }, [orgId, organization, setOrganization, runWithRetry, showToast]);

    const handleDeleteDepartment = useCallback(async (deptName: string) => {
        if (!orgId || !organization) return;
        const name = deptName.trim();
        if (!name) return;

        const hasMember = [...employees, ...disabledEmployees].some(emp => emp.department === name);
        if (hasMember) {
            showToast(`'${name}' 부서에 소속된 직원이 있어 삭제할 수 없습니다.`, 'error');
            return;
        }

        if (!await confirm({ message: `'${name}' 부서를 삭제하시겠습니까?`, confirmColor: 'danger' })) return;

        const nextDepartments = (organization.departments || []).filter(d => d !== name);
        await runWithRetry('del-dept', async () => {
            await updateOrganization(orgId, { departments: nextDepartments });
            setOrganization({ ...organization, departments: nextDepartments });
            showToast('부서가 삭제되었습니다.', 'success');
        }, { errorMessage: '부서 삭제에 실패했습니다.' });
    }, [orgId, organization, setOrganization, employees, disabledEmployees, confirm, runWithRetry, showToast]);

    const handleEditDepartment = useCallback(async (oldName: string, newName: string) => {
        if (!orgId || !organization) return;
        const trimmedOld = oldName.trim();
        const trimmedNew = newName.trim();
        if (!trimmedOld || !trimmedNew || trimmedOld === trimmedNew) return;

        if (organization.departments?.includes(trimmedNew)) {
            showToast('이미 존재하는 부서입니다.', 'warning');
            return;
        }

        const nextDepartments = (organization.departments || []).map(d => d === trimmedOld ? trimmedNew : d);
        await runWithRetry('edit-dept', async () => {
            // 1. 소속된 직원들의 부서명도 함께 업데이트.
            //    빈 배치를 commit 하면 Firestore 가 invalid-argument 로 던지므로(소속 직원이 없는
            //    부서명 수정 시), 갱신할 직원이 있을 때만 배치를 만들어 커밋한다.
            const usersToUpdate = [...employees, ...disabledEmployees].filter(emp => emp.department === trimmedOld);
            if (usersToUpdate.length > 0) {
                const batch = writeBatch(db);
                usersToUpdate.forEach(user => {
                    const userRef = doc(db, 'users', user.id);
                    batch.update(userRef, { department: trimmedNew });
                });
                await batch.commit();
            }

            // 2. 기관 정보 업데이트
            await updateOrganization(orgId, { departments: nextDepartments });
            setOrganization({ ...organization, departments: nextDepartments });
            showToast('부서명이 수정되었습니다.', 'success');
            await fetchData();
        }, { errorMessage: '부서명 수정에 실패했습니다.' });
    }, [orgId, organization, setOrganization, employees, disabledEmployees, runWithRetry, showToast, fetchData]);

    return { handleAddDepartment, handleDeleteDepartment, handleEditDepartment };
}
