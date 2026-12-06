import React, { useState, useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import type { Beneficiary, BeneficiaryFormData } from '../../types/beneficiary';
import { updateBeneficiary, addBeneficiary } from '../../lib/firestore/beneficiaries';
import { useBulkRows } from '../../hooks/useBulkRows';
import toast from '../../lib/toast';
import { logger } from '../../lib/logger';
import ErrorBoundary from '../common/ErrorBoundary';
import BulkPasteGridShell from './common/BulkPasteGridShell';

interface BeneficiaryInputRow {
  id: string; // 로컬 식별용
  originalId?: string; // 기존 데이터인 경우 Firestore ID
  name: string;
  birthDate: string;
  gender: string;
  disabilityType: string;
  registrationDate: string; // 등록날짜
  group: string;
  allottedHours: number;
  note: string;
  isActive: boolean;
  assignedStaffUids: string[];
}

interface BeneficiaryBulkInputModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingBeneficiaries: Beneficiary[];
  organizationId: string;
  /** 기관 설정의 월 배정시간 기본값 — 새 행의 초기값 */
  defaultAllottedHours: number;
  onSuccess: () => void;
}

function BeneficiaryBulkInputModal({
  isOpen,
  onClose,
  organizationId,
  defaultAllottedHours,
  onSuccess
}: BeneficiaryBulkInputModalProps) {
  const [loading, setLoading] = useState(false);

  const today = new Date().toISOString().split('T')[0];
  const createNewRow = (): BeneficiaryInputRow => ({
    id: Math.random().toString(36).substring(2, 9),
    name: '',
    birthDate: '',
    gender: '남',
    disabilityType: '지적',
    registrationDate: today,
    group: '',
    allottedHours: defaultAllottedHours,
    note: '',
    isActive: true,
    assignedStaffUids: [],
  });

  const {
    rows, setRows,
    setActiveRowIndex,
    activeRowIndex, activeColIndex, setActiveColIndex,
    pushHistory,
    addRow, removeRow, changeRow,
  } = useBulkRows<BeneficiaryInputRow>(isOpen, createNewRow);

  useEffect(() => {
    if (isOpen) {
      // 기존 데이터를 불러오지 않고 새 입력을 위한 빈 행만 제공
      const initialRows: BeneficiaryInputRow[] = [];
      // 빈 행 20개 기본 제공
      for (let i = 0; i < 20; i++) {
        initialRows.push(createNewRow());
      }
      setRows(initialRows);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handlePaste = (e: React.ClipboardEvent) => {
    // 엑셀에서 복사한 텍스트 붙여넣기 처리
    const text = e.clipboardData.getData('text');
    if (!text) return;
    
    // 만약 단일 셀 내 텍스트 붙여넣기라면 무시하도록 할 수 있지만
    // 표 전체 수준에서 잡거나, 여러 줄일 때만 덮어쓰도록 처리
    const clipRows = text.split('\n').map(r => r.split('\t'));
    
    // 단일 셀 복사/붙여넣기인 경우는 브라우저 기본 동작에 맡김 (선택사항)
    // 여기서는 탭이나 개행이 포함된 경우만 일괄 붙여넣기로 간주
    if (clipRows.length <= 1 && clipRows[0].length <= 1) {
      return; 
    }

    e.preventDefault();
    pushHistory(rows);
    const newRows = rows.map(r => ({ ...r })); // 얕은 복사로 불변성 보장
    let addedCount = 0;

    clipRows.forEach((clipRow, i) => {
      // 엑셀 복사 시 마지막에 빈 줄이 들어가는 경우 무시
      if (clipRow.length <= 1 && clipRow[0].trim() === '') return; 
      
      const targetIndex = activeRowIndex + i;
      
      // 행이 부족하면 추가
      while (targetIndex >= newRows.length) {
        newRows.push(createNewRow());
      }
      
      clipRow.forEach((cellValue, j) => {
        if (cellValue === undefined) return;
        const val = cellValue.trim();
        const targetCol = activeColIndex + j;

        if (targetCol === 0 && val) {
          newRows[targetIndex].name = val;
        } else if (targetCol === 1 && val) {
          let d = val.replace(/\//g, '-').replace(/\./g, '-');
          if(d.endsWith('-')) d = d.slice(0, -1);
          newRows[targetIndex].birthDate = d;
        } else if (targetCol === 2 && val) {
          if (['남', '여'].includes(val)) newRows[targetIndex].gender = val;
        } else if (targetCol === 3 && val) {
          const hours = parseInt(val.replace(/[^0-9]/g, ''), 10);
          if (!isNaN(hours)) newRows[targetIndex].allottedHours = hours;
        } else if (targetCol === 4 && val) {
          if (['지적', '자폐성', '지체', '뇌병변', '기타'].includes(val)) newRows[targetIndex].disabilityType = val;
          else newRows[targetIndex].disabilityType = '기타';
        } else if (targetCol === 5 && val) {
          // 등록날짜: YYYY-MM-DD 형식으로 정리
          let d = val.replace(/\//g, '-').replace(/\./g, '-');
          if(d.endsWith('-')) d = d.slice(0, -1);
          newRows[targetIndex].registrationDate = d;
        }
      });

      addedCount++;
    });
    
    setRows(newRows);
    if (addedCount > 0) {
      toast.success(`${addedCount}개 행을 붙여넣었습니다.`);
    }
  };

  const handleSave = async () => {
    // 이름과 생년월일이 있는 행만 유효한 것으로 간주
    const validRows = rows.filter(r => r.name.trim() !== '' && r.birthDate.trim() !== '');
    
    if (validRows.length === 0) {
      toast.error('저장할 데이터가 없습니다. 이름과 생년월일은 필수입니다.');
      return;
    }

    try {
      setLoading(true);
      
      // 기존/신규 구분하여 저장
      const promises = validRows.map(row => {
        const data: BeneficiaryFormData = {
          name: row.name,
          birthDate: row.birthDate,
          gender: row.gender as '남'|'여',
          disabilityType: row.disabilityType,
          ...(row.registrationDate ? { registrationDate: row.registrationDate } : {}),
          group: row.group,
          allottedHours: row.allottedHours,
          note: row.note,
          isActive: row.isActive,
          assignedStaffUids: row.assignedStaffUids
        };

        if (row.originalId) {
          // 수정
          return updateBeneficiary(row.originalId, data);
        } else {
          // 신규 추가
          return addBeneficiary(organizationId, data);
        }
      });

      await Promise.all(promises);
      toast.success(`${validRows.length}명의 데이터가 저장되었습니다.`);
      onSuccess();
      onClose();
    } catch (err) {
      logger.error(err);
        toast.error('저장 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <BulkPasteGridShell
      isOpen={isOpen}
      title="당사자 일괄 관리 및 등록 (엑셀 붙여넣기 지원)"
      onClose={onClose}
      onSave={handleSave}
      onAddRow={addRow}
      onPaste={handlePaste}
      loading={loading}
      maxWidthClass="max-w-6xl"
      guideContent={
        <>
          <p className="font-bold mb-1">엑셀(스프레드시트) 복사/붙여넣기 가이드</p>
          <p>1. 엑셀에서 아래 열 순서에 맞춰 데이터를 작성하고 복사하세요.</p>
          <p className="font-mono bg-white dark:bg-surface-800 px-2 py-1 rounded my-1 font-semibold text-xs border border-blue-100 dark:border-blue-700 inline-block">
            이름 | 생년월일 | 성별(남/여) | 수급시간 | 장애유형 | 등록날짜
          </p>
          <p>2. 아래 표의 입력칸(이름 부분 등)을 클릭한 후 <strong>Ctrl + V (붙여넣기)</strong> 하시면 일괄 입력됩니다.</p>
          <p>3. 이름과 생년월일이 입력된 행만 저장됩니다. (<strong>Ctrl + Z</strong>를 눌러 실행 취소가 가능합니다.)</p>
        </>
      }
      headerCells={
        <>
          <th className="px-3 py-3 w-10 text-center">No</th>
          <th className="px-3 py-3 w-28">이름*</th>
          <th className="px-3 py-3 w-36">생년월일*</th>
          <th className="px-3 py-3 w-20">성별</th>
          <th className="px-3 py-3 w-28">수급시간</th>
          <th className="px-3 py-3 w-32">장애유형</th>
          <th className="px-3 py-3 w-36">등록날짜</th>
          <th className="px-3 py-3 w-16 text-center">상태</th>
          <th className="px-3 py-3 w-16 text-center">삭제</th>
        </>
      }
      footerCountText={`${rows.filter(r => r.name.trim() !== '' && r.birthDate.trim() !== '').length}건 저장 가능 (이름/생년월일 필수)`}
    >
      {rows.map((row, index) => {
        const isExisting = !!row.originalId;
        return (
          <tr
            key={row.id}
            className={`border-b border-surface-200 dark:border-surface-700 hover:bg-primary-50/50 dark:hover:bg-primary-900/20 transition-colors ${isExisting ? 'bg-surface-50/50 dark:bg-surface-800/30' : 'bg-white dark:bg-surface-900'}`}
            onFocus={() => setActiveRowIndex(index)}
          >
            <td className="px-3 py-2 text-center text-surface-400 font-medium">
              {index + 1}
            </td>
            <td className="px-2 py-1">
              <input
                type="text"
                value={row.name}
                onChange={e => changeRow(row.id, 'name', e.target.value)}
                onFocus={() => setActiveColIndex(0)}
                placeholder="이름"
                className="w-full bg-transparent border-0 focus:ring-1 focus:ring-primary-500 p-1 text-sm rounded hover:bg-surface-100 dark:hover:bg-surface-800"
              />
            </td>
            <td className="px-2 py-1">
              <input
                type="date"
                value={row.birthDate}
                onChange={e => {
                  let val = e.target.value;
                  if (val) {
                    const parts = val.split('-');
                    if (parts[0].length > 4) {
                      parts[0] = parts[0].slice(0, 4);
                      val = parts.join('-');
                    }
                  }
                  changeRow(row.id, 'birthDate', val);
                }}
                onFocus={() => setActiveColIndex(1)}
                max={new Date().toISOString().split('T')[0]}
                className="w-full bg-transparent border-0 focus:ring-1 focus:ring-primary-500 p-1 text-sm rounded hover:bg-surface-100 dark:hover:bg-surface-800"
              />
            </td>
            <td className="px-2 py-1">
              <select
                value={row.gender}
                onChange={e => changeRow(row.id, 'gender', e.target.value)}
                onFocus={() => setActiveColIndex(2)}
                className="w-full bg-transparent border-0 focus:ring-1 focus:ring-primary-500 p-1 text-sm rounded hover:bg-surface-100 dark:hover:bg-surface-800"
              >
                <option value="남" className="bg-white text-surface-900 dark:bg-surface-800 dark:text-surface-100">남</option>
                <option value="여" className="bg-white text-surface-900 dark:bg-surface-800 dark:text-surface-100">여</option>
              </select>
            </td>
            <td className="px-2 py-1">
              <input
                type="number"
                min={1}
                max={999}
                step={1}
                value={row.allottedHours}
                onChange={e => changeRow(row.id, 'allottedHours', Number(e.target.value))}
                onFocus={() => setActiveColIndex(3)}
                aria-label="월 배정시간"
                className="w-full bg-transparent border-0 focus:ring-1 focus:ring-primary-500 p-1 text-sm rounded hover:bg-surface-100 dark:hover:bg-surface-800"
              />
            </td>
            <td className="px-2 py-1">
              <select
                value={row.disabilityType}
                onChange={e => changeRow(row.id, 'disabilityType', e.target.value)}
                onFocus={() => setActiveColIndex(4)}
                className="w-full bg-transparent border-0 focus:ring-1 focus:ring-primary-500 p-1 text-sm rounded hover:bg-surface-100 dark:hover:bg-surface-800"
              >
                <option value="지적" className="bg-white text-surface-900 dark:bg-surface-800 dark:text-surface-100">지적장애</option>
                <option value="자폐성" className="bg-white text-surface-900 dark:bg-surface-800 dark:text-surface-100">자폐성장애</option>
                <option value="지체" className="bg-white text-surface-900 dark:bg-surface-800 dark:text-surface-100">지체장애</option>
                <option value="뇌병변" className="bg-white text-surface-900 dark:bg-surface-800 dark:text-surface-100">뇌병변장애</option>
                <option value="기타" className="bg-white text-surface-900 dark:bg-surface-800 dark:text-surface-100">기타</option>
              </select>
            </td>

            <td className="px-2 py-1">
              <input
                type="date"
                value={row.registrationDate}
                onChange={e => changeRow(row.id, 'registrationDate', e.target.value)}
                onFocus={() => setActiveColIndex(5)}
                max={new Date().toISOString().split('T')[0]}
                className="w-full bg-transparent border-0 focus:ring-1 focus:ring-primary-500 p-1 text-sm rounded hover:bg-surface-100 dark:hover:bg-surface-800"
              />
            </td>

            <td className="px-2 py-1 text-center">
              <label className="flex items-center justify-center cursor-pointer p-1">
                <input
                  type="checkbox"
                  checked={row.isActive}
                  onChange={e => changeRow(row.id, 'isActive', e.target.checked)}
                  onFocus={() => setActiveColIndex(6)}
                  className="w-4 h-4 text-primary-600 rounded border-surface-300"
                />
                <span className="sr-only">{`${index + 1}행 활성 상태`}</span>
              </label>
            </td>
            <td className="px-2 py-1 text-center">
              <button
                onClick={() => removeRow(row.id)}
                className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded transition-colors"
                title="행 삭제"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </td>
          </tr>
        );
      })}
    </BulkPasteGridShell>
  );
}


export default function BeneficiaryBulkInputModalWrapped(props: Parameters<typeof BeneficiaryBulkInputModal>[0]) {
  return (
    <ErrorBoundary>
      <BeneficiaryBulkInputModal {...props} />
    </ErrorBoundary>
  );
}
