import { useState, useEffect } from 'react';
import { useAuth } from './useAuth';
import { getPrograms, addProgram, updateProgram, deleteProgram, bulkAddPrograms, countProgramUsage } from '../lib/firestore/programs';
import type { Program, ProgramFormData } from '../types/program';
import { PROGRAM_MAIN_CATEGORIES } from '../types/program';
import { useConfirmStore } from '../store/useConfirmStore';
import { useToastStore } from '../store/useToastStore';
import { logger } from '../lib/logger';

export interface ExcelUploadResult {
  addedCount: number;
  skippedCount: number;
  errors: { row: number; reason: string }[];
}

export function useProgramManager() {
  const { userData } = useAuth();
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const confirm = useConfirmStore(state => state.confirm);
  const showToast = useToastStore(state => state.showToast);

  const fetchData = async () => {
    if (!userData?.organizationId) return;
    try {
      setLoading(true);
      setPrograms(await getPrograms(userData.organizationId));
    } catch (err) {
      logger.error('fetchData error:', err);
        showToast('데이터를 불러오는데 실패했습니다.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userData?.organizationId]);

  const handleSave = async (editingId: string | null, formData: ProgramFormData, onSuccess: () => void) => {
    if (!userData?.organizationId) {
      showToast('기관 정보를 불러올 수 없습니다. 다시 로그인해 주세요.', 'error');
      return;
    }

    // 소분류 중복 검사
    const isDuplicate = programs.some(p => p.subCategory === formData.subCategory && p.id !== editingId);
    if (isDuplicate) {
      showToast('이미 등록된 프로그램명(소분류)입니다.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateProgram(editingId, formData);
        showToast('수정되었습니다.', 'success');
      } else {
        await addProgram(userData.organizationId, formData);
        showToast('등록되었습니다.', 'success');
      }
      onSuccess();
      fetchData();
    } catch (err) {
      logger.error('handleSave error:', err);
        showToast('저장에 실패했습니다.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Program, onSuccess?: () => void) => {
    if (!userData?.organizationId) {
      showToast('기관 정보를 불러올 수 없습니다. 다시 로그인해 주세요.', 'error');
      return;
    }

    // 사용 중인 프로그램을 삭제하면 대분류(외부 등)가 사라지고 계획 재저장 시
    // 잘못 재등록될 수 있으므로, 먼저 사용량을 확인하고 경고한다.
    let usage: { plans: number; records: number } | null = null;
    try {
      usage = await countProgramUsage(userData.organizationId, p.subCategory);
    } catch (err) {
      // 사용량 확인 실패는 삭제를 막지 않는다 (기존 삭제 confirm 으로 진행)
      logger.warn('countProgramUsage 확인 실패:', err);
    }

    if (usage && usage.plans + usage.records > 0) {
      const proceed = await confirm({
        title: '사용 중인 프로그램',
        message: `'${p.subCategory}'은(는) 활동계획 ${usage.plans}건, 활동기록 ${usage.records}건에서 사용 중입니다.\n삭제하면 대분류(외부 등)가 사라지고, 계획을 다시 저장할 때 잘못된 분류로 재등록될 수 있습니다.\n삭제 대신 '비활성' 처리를 권장합니다.\n\n그래도 삭제하시겠습니까?`,
        confirmText: '그래도 삭제',
        confirmColor: 'danger',
      });
      if (!proceed) return;
    } else {
      const ok = await confirm({
        title: '삭제 확인',
        message: `'${p.subCategory}' 프로그램을 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`,
        confirmText: '삭제',
        confirmColor: 'danger',
      });
      if (!ok) return;
    }

    try {
      await deleteProgram(p.id);
      showToast('삭제되었습니다.', 'success');
      if (onSuccess) onSuccess();
      fetchData();
    } catch (err) {
      logger.error('handleDelete error:', err);
        showToast('삭제에 실패했습니다.', 'error');
    }
  };

  const handleDeleteAll = async (onSuccess?: () => void) => {
    if (programs.length === 0) {
      showToast('삭제할 프로그램이 없습니다.', 'info');
      return;
    }
    const ok = await confirm({
      title: '전체 삭제 확인',
      message: `모든 프로그램 분류(${programs.length}개)를 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`,
      confirmText: '전체 삭제',
      confirmColor: 'danger',
    });
    if (!ok) return;

    setLoading(true);
    try {
      await Promise.all(programs.map(p => deleteProgram(p.id)));
      showToast('모든 프로그램이 삭제되었습니다.', 'success');
      if (onSuccess) onSuccess();
      fetchData();
    } catch (err) {
      logger.error('handleDeleteAll error:', err);
        showToast('전체 삭제에 실패했습니다.', 'error');
      setLoading(false);
    }
  };

  const handleToggleActive = async (p: Program) => {
    try {
      await updateProgram(p.id, { isActive: !p.isActive });
      setPrograms(prev => prev.map(x => x.id === p.id ? { ...x, isActive: !p.isActive } : x));
    } catch (err) {
      logger.error('handleToggleActive error:', err);
        showToast('상태 변경에 실패했습니다.', 'error');
    }
  };

  const handleExcelDownload = async () => {
    try {
      const { downloadProgramsExcel } = await import('../lib/excel/programs');
      await downloadProgramsExcel(programs, '프로그램_분류표');
    } catch (err) {
      logger.error('handleExcelDownload error:', err);
        showToast('엑셀 다운로드에 실패했습니다.', 'error');
    }
  };

  const handleExcelUpload = async (selectedFile: File | null, onSuccess?: () => void): Promise<ExcelUploadResult | null> => {
    if (!selectedFile || !userData?.organizationId) return null;

    setUploading(true);
    try {
      const XLSX = await import('@e965/xlsx');
      const buffer = await selectedFile.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, string>>(ws);

      const validMainCategories = new Set(PROGRAM_MAIN_CATEGORIES as unknown as string[]);
      const parsed: ProgramFormData[] = [];
      const errors: { row: number; reason: string }[] = [];

      rawRows.forEach((row, idx) => {
        const rowNum = idx + 2;
        const mainCategory = (row['대분류'] || '').trim();
        const midCategory = (row['중분류'] || '').trim();
        const subCategory = (row['소분류'] || '').trim();
        const isActiveStr = (row['활성여부(Y/N)'] || 'Y').trim().toUpperCase();

        let rowError = '';
        if (!validMainCategories.has(mainCategory)) {
          rowError += `대분류 오류(내부, 외부, 협력, 송영, 기타 중 하나여야 함) `;
        }
        if (!subCategory) {
          rowError += `소분류(프로그램명) 누락 `;
        }

        if (rowError) {
          errors.push({ row: rowNum, reason: rowError.trim() });
          return;
        }

        parsed.push({ mainCategory, midCategory, subCategory, isActive: isActiveStr !== 'N' });
      });

      let addedCount = 0;
      let skippedCount = 0;

      if (parsed.length > 0) {
        const result = await bulkAddPrograms(userData.organizationId, parsed);
        addedCount = result.addedCount;
        skippedCount = result.skippedCount;
      }

      if (parsed.length === 0 && errors.length > 0) {
        showToast('유효한 데이터가 없어 업로드에 실패했습니다.', 'error');
      } else if (parsed.length > 0) {
        const msg = `${addedCount}건 추가됨 / ${skippedCount}건 건너뜀`;
        showToast(msg, 'success');
        if (onSuccess && errors.length === 0) onSuccess(); // 에러가 없을 때만 성공 콜백(주로 모달 닫기) 호출
        fetchData();
      }
      
      return { addedCount, skippedCount, errors };
    } catch (err) {
      logger.error('handleExcelUpload error:', err);
        showToast('엑셀 파일 처리 중 오류가 발생했습니다.', 'error');
      return null;
    } finally {
      setUploading(false);
    }
  };

  return {
    programs,
    loading,
    saving,
    uploading,
    fetchData,
    handleSave,
    handleDelete,
    handleDeleteAll,
    handleToggleActive,
    handleExcelDownload,
    handleExcelUpload,
    userData
  };
}
