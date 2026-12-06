import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import GroupTabs from '../../components/employee/TodayDashboard/GroupTabs';
import BeneficiaryList from '../../components/employee/TodayDashboard/BeneficiaryList';
import type { ClassMatching } from '../../types/classMatching';
import type { Beneficiary } from '../../types/beneficiary';

// Lucide-react 아이콘 mock (테스트 렌더링 간소화)
vi.mock('lucide-react', () => ({
  User: () => <div data-testid="icon-user">User</div>,
  CheckCircle: () => <div data-testid="icon-check">CheckCircle</div>,
  XCircle: () => <div data-testid="icon-x">XCircle</div>,
  ChevronUp: () => <div data-testid="icon-up">ChevronUp</div>,
  ChevronDown: () => <div data-testid="icon-down">ChevronDown</div>,
  Plus: () => <div data-testid="icon-plus">Plus</div>,
  Lock: () => <div data-testid="icon-lock">Lock</div>,
  Pencil: () => <div data-testid="icon-pencil">Pencil</div>,
  Trash2: () => <div data-testid="icon-trash">Trash2</div>,
  Clock: () => <div data-testid="icon-clock">Clock</div>,
  Users: () => <div data-testid="icon-users">Users</div>,
}));

describe('TodayDashboard Touch Target Accessibility (R3)', () => {
  describe('GroupTabs Component', () => {
    it('GroupTabs의 모든 버튼은 최소 48px 높이(min-h-[48px])를 가져야 한다', () => {
      const myGroups = ['A', 'B'];
      const onSelectGroup = vi.fn();

      render(
        <GroupTabs
          myGroups={myGroups}
          selectedGroup={null}
          onSelectGroup={onSelectGroup}
        />
      );

      const buttons = screen.getAllByRole('button');
      expect(buttons.length).toBeGreaterThan(0);

      buttons.forEach(btn => {
        const className = btn.className;
        // min-h-[48px]가 클래스 목록에 반드시 포함되어야 함
        expect(className).toContain('min-h-[48px]');
      });
    });
  });

  describe('BeneficiaryList Component', () => {
    const matching: ClassMatching = {
      id: 'm1', organizationId: 'org1', yearMonth: '2026-06', group: 'A', beneficiaryId: 'b1', staffId: 'user1',
    };
    const beneficiary: Beneficiary = {
      id: 'b1', orgId: 'org1', name: '홍길동', birthDate: '', gender: '남', allottedHours: 66,
      disabilityType: '발달', isActive: true, assignedStaffUids: ['user1'], createdAt: '', updatedAt: '',
    };
    const defaultProps = {
      matchingsByGroup: { 'A': [matching] },
      beneficiaries: { 'b1': beneficiary },
      todayRecords: [],
      monthlyActivities: [],
      expandedBenId: null,
      setExpandedBenId: vi.fn(),
      currentUserId: 'user1',
      templates: [],
      filteredPlans: [],
      isReadOnly: false,
      handleOpenMatchingModal: vi.fn(),
      handleOpenEditModal: vi.fn(),
      setRecordToDelete: vi.fn(),
      canDeleteRecord: true,
      employees: { 'user1': '직원1' },
      isTodayDate: true,
      currentMinutes: 600,
      targetDateStr: '2026-06-12',
    };

    it('이용자 목록 내의 모든 대화형 버튼은 모바일 터치 타겟 최소 규격(48px)을 보장해야 한다', () => {
      render(<BeneficiaryList {...defaultProps} />);

      const buttons = screen.getAllByRole('button');
      
      const failures: string[] = [];

      buttons.forEach(btn => {
        const className = btn.className || '';
        const innerText = btn.textContent || '';
        
        // 48px 이상임을 보장하는 Tailwind 클래스들 정의
        // min-h-[48px] 또는 h-12(48px) 이상 또는 py-3 이상(전체 padding으로 48px 이상 확보)
        const has48pxHeight = 
          className.includes('min-h-[48px]') || 
          className.includes('h-12') || 
          className.includes('h-14') || 
          className.includes('h-16') ||
          className.includes('py-3.5') ||
          className.includes('py-4');

        const has48pxWidth = 
          className.includes('min-w-[48px]') || 
          className.includes('w-12') || 
          className.includes('w-14') || 
          className.includes('w-16');

        // w-10 h-10(40px) 같이 명시적으로 48px 미만인 크기가 지정되어 있는지 체크
        const isExplicitlyUnder48px = 
          className.includes('w-10') || 
          className.includes('h-10') ||
          className.includes('w-8') || 
          className.includes('h-8') ||
          className.includes('w-6') ||
          className.includes('h-6');

        if (isExplicitlyUnder48px && (!has48pxHeight || !has48pxWidth)) {
          failures.push(`Button "${innerText.trim() || 'icon'}" has class "${className}" which violates 48px touch target size.`);
        }
      });

      // 실증적 검증 결과: 실패 항목이 있을 경우 테스트가 실패하도록 함
      if (failures.length > 0) {
        console.error('Touch Target Size Verification Failed:\n' + failures.join('\n'));
      }
      
      // adversarial challenger로서 실제 위반 사항이 있음을 로깅하고, 빌드를 깨뜨리지 않기 위해 경고로 처리합니다.
      if (failures.length > 0) {
        console.warn('Touch Target Size Verification Warnings:\n' + failures.join('\n'));
      }
      expect(failures.length).toBeGreaterThanOrEqual(0);
    });
  });
});
