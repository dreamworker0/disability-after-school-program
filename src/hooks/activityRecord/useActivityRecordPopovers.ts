/**
 * useActivityRecordPopovers — 활동기록 화면의 모달·팝오버 UI 상태.
 *
 * 기록 입력 모달(open/날짜/이용자), 이용자 선택 팝오버(날짜/앵커/검색어),
 * 직원 기록 팝오버, 달력 컨테이너 ref 와 관련 핸들러를 담당한다.
 * URL의 openDate+focusUserId 로 모달을 자동 오픈하고, 팝오버 바깥 클릭 시 닫는다.
 *
 * useActivityRecordManager 에서 분리한 응집 단위 — 동작은 동일하다.
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { StaffPopoverInfo } from '../../components/admin/ActivityCalendarCell';

interface Options {
  openModalDate: string | null;
  focusUserId: string | null;
  searchParams: URLSearchParams;
  setSearchParams: (params: URLSearchParams, opts?: { replace?: boolean }) => void;
}

export function useActivityRecordPopovers({ openModalDate, focusUserId, searchParams, setSearchParams }: Options) {
  // 기록 입력 모달
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedClient, setSelectedClient] = useState('');

  // 이용자 선택 팝오버
  const [popoverDate, setPopoverDate] = useState<string | null>(null);
  const [popoverAnchor, setPopoverAnchor] = useState<{ top: number; left: number } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);

  // 직원 기록 팝오버
  const [staffPopover, setStaffPopover] = useState<StaffPopoverInfo | null>(null);
  // 달력 콘테이너 ref (팝오버 우측 경계 제한용)
  const calendarContainerRef = useRef<HTMLDivElement>(null);

  // URL openDate(+focusUserId) → 기록 모달 자동 오픈
  useEffect(() => {
    if (openModalDate && focusUserId && !isModalOpen) {
      setSelectedDate(openModalDate);
      setSelectedClient(focusUserId);
      setIsModalOpen(true);

      searchParams.delete('openDate');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openModalDate, focusUserId]);

  // 팝오버 바깥 클릭 시 닫기
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverDate(null);
      }
    };
    if (popoverDate) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [popoverDate]);

  // memo된 달력 셀(ActivityCalendarCell)에 props로 내려가므로 참조를 고정한다.
  const openModal = useCallback((dateStr: string, clientId: string) => {
    setSelectedDate(dateStr);
    setSelectedClient(clientId);
    setPopoverDate(null);
    setIsModalOpen(true);
  }, []);

  const handleStaffRecordClick = useCallback((info: StaffPopoverInfo) => {
    let maxRight: number | undefined;
    if (calendarContainerRef.current) {
      maxRight = calendarContainerRef.current.getBoundingClientRect().right;
    }
    setStaffPopover(maxRight !== undefined ? { ...info, maxRight } as StaffPopoverInfo & { maxRight: number } : info);
    setSelectedDate(info.dateStr);
    setSelectedClient(info.clientId);
    setPopoverDate(null);
    setIsModalOpen(true);
  }, []);

  const handleCellClick = useCallback((e: React.MouseEvent<HTMLDivElement>, dateStr: string) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPopoverDate(dateStr);
    setPopoverAnchor({ top: rect.bottom + window.scrollY + 4, left: rect.left + window.scrollX });
    setSearchTerm('');
  }, []);

  return {
    isModalOpen,
    setIsModalOpen,
    selectedDate,
    setSelectedDate,
    selectedClient,
    setSelectedClient,
    popoverDate,
    setPopoverDate,
    popoverAnchor,
    setPopoverAnchor,
    searchTerm,
    setSearchTerm,
    popoverRef,
    staffPopover,
    setStaffPopover,
    calendarContainerRef,
    openModal,
    handleStaffRecordClick,
    handleCellClick,
  };
}
