import { useState, useEffect } from 'react';

/**
 * 엑셀 붙여넣기형 일괄 입력 모달의 공통 행 상태 로직.
 *
 * 여러 BulkInputModal(당사자/프로그램/활동계획)이 동일하게 갖던
 * rows 상태 + 실행취소(Ctrl+Z) 히스토리 + 행 추가/삭제/수정 로직을 추출한 훅.
 * 초기화·붙여넣기 매핑·저장·렌더는 모달마다 다르므로 각 모달에 남겨 둔다.
 *
 * @param isOpen 모달 오픈 여부 (닫혀 있으면 키 핸들러 비활성)
 * @param createNewRow 빈 행 1개를 생성하는 팩토리 (행 추가 시 사용)
 */
export function useBulkRows<T extends { id: string }>(
  isOpen: boolean,
  createNewRow: () => T,
) {
  const [rows, setRows] = useState<T[]>([]);
  const [activeRowIndex, setActiveRowIndex] = useState<number>(0);
  const [activeColIndex, setActiveColIndex] = useState<number>(0);
  const [, setPastRows] = useState<T[][]>([]);

  /** 현재 행 스냅샷을 실행취소 히스토리에 적재 (변경 직전 호출) */
  const pushHistory = (currentRows: T[]) => {
    setPastRows(prev => [...prev, currentRows]);
  };

  // Ctrl/Cmd + Z 로 직전 상태 복원
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setPastRows(prev => {
          if (prev.length === 0) return prev;
          const lastState = prev[prev.length - 1];
          setRows(lastState);
          return prev.slice(0, -1);
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const addRow = () => {
    pushHistory(rows);
    setRows([...rows, createNewRow()]);
  };

  const removeRow = (id: string) => {
    pushHistory(rows);
    setRows(rows.filter(r => r.id !== id));
  };

  const changeRow = <K extends keyof T>(id: string, field: K, value: T[K]) => {
    setRows(rows.map(r => r.id === id ? { ...r, [field]: value } : r));
  };

  return {
    rows, setRows,
    activeRowIndex, setActiveRowIndex,
    activeColIndex, setActiveColIndex,
    pushHistory,
    addRow, removeRow, changeRow,
  };
}
