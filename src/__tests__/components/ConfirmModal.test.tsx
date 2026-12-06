import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
// App 이 실제로 렌더하는 연결 컴포넌트를 그대로 검증한다 (테스트 전용 래퍼를 두면
// App 쪽 props 누락을 잡지 못한다 — 2026-11 기관 신청 반려 불가 사고).
import ConfirmModalHost from '../../components/common/ConfirmModalHost';
import { useConfirmStore } from '../../store/useConfirmStore';

describe('ConfirmModal Component', () => {
    beforeEach(() => {
        // Zustand 스토어 초기화
        useConfirmStore.setState({
            open: true,
            options: {
                type: 'confirm',
                title: '확인 모달',
                message: '진행하시겠습니까?',
                confirmColor: 'primary',
                inputPlaceholder: '',
                confirmText: '확인',
                cancelText: '취소',
            },
            resolveCallback: vi.fn(),
        });
    });

    it('store 상태에 따라 모달 제목과 내용이 올바르게 렌더링된다', () => {
        render(<ConfirmModalHost />);
        expect(screen.getByText('확인 모달')).toBeInTheDocument();
        expect(screen.getByText('진행하시겠습니까?')).toBeInTheDocument();
    });

    it('다크 모드에서도 사용하기 적합한 dialog 역할을 가진다', () => {
        render(<ConfirmModalHost />);
        const dialog = screen.getByRole('dialog');
        expect(dialog).toBeInTheDocument();
        // 테마를 전환하는 클래스들이 제대로 포함되어있는지 확인
        // 모달창 래퍼 자체가 .glass-card를 가진 요소이다.
        expect(dialog.classList.contains('glass-card')).toBe(true);
    });

    it('확인 버튼 클릭 시 resolve에 true를 전달하고 닫힌다', async () => {
        render(<ConfirmModalHost />);
        const resolveFn = useConfirmStore.getState().resolveCallback;
        
        fireEvent.click(screen.getByText('확인'));
        expect(resolveFn).toHaveBeenCalledWith(true);
        expect(useConfirmStore.getState().open).toBe(false);
    });

    it('취소 버튼 클릭 시 resolve에 false를 전달하고 닫힌다', () => {
        render(<ConfirmModalHost />);
        const resolveFn = useConfirmStore.getState().resolveCallback;
        
        fireEvent.click(screen.getByText('취소'));
        expect(resolveFn).toHaveBeenCalledWith(false);
        expect(useConfirmStore.getState().open).toBe(false);
    });

    it('타입이 input일 때 입력박스가 렌더링되고 입력값을 resolve로 전달한다', () => {
        useConfirmStore.setState({
            ...useConfirmStore.getState(),
            options: {
                ...useConfirmStore.getState().options,
                type: 'input',
                inputPlaceholder: '반려 사유 입력'
            },
            resolveCallback: useConfirmStore.getState().resolveCallback || vi.fn()
        });
        render(<ConfirmModalHost />);
        
        const input = screen.getByPlaceholderText('반려 사유 입력');
        expect(input).toBeInTheDocument();

        fireEvent.change(input, { target: { value: '일정 중복' } });
        const resolveFn = useConfirmStore.getState().resolveCallback;
        fireEvent.click(screen.getByText('확인'));

        expect(resolveFn).toHaveBeenCalledWith('일정 중복');
    });
    it('입력 모드는 inputLabel 을 보여주고, 실제 confirm() 호출이 입력값으로 풀린다', async () => {
        useConfirmStore.setState({ open: false, options: { message: '' }, resolveCallback: null });
        render(<ConfirmModalHost />);

        let pending!: Promise<boolean | string | null>;
        act(() => {
            pending = useConfirmStore.getState().confirm({
                title: '기관 신청 거절',
                message: '사유를 입력하세요',
                type: 'input',
                inputLabel: '반려 사유',
                inputPlaceholder: '예: 서류 불일치',
            });
        });

        expect(screen.getByText('반려 사유')).toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('예: 서류 불일치'), { target: { value: '고유번호증 기관명 불일치' } });
        fireEvent.click(screen.getByText('확인'));

        await expect(pending).resolves.toBe('고유번호증 기관명 불일치');
    });

    it('열린 상태에서 confirm() 을 다시 부르면 이전 호출은 null 로 끝난다', async () => {
        useConfirmStore.setState({ open: false, options: { message: '' }, resolveCallback: null });
        const first = useConfirmStore.getState().confirm({ message: '첫 번째' });
        const second = useConfirmStore.getState().confirm({ message: '두 번째' });

        await expect(first).resolves.toBeNull();
        useConfirmStore.getState().handleConfirm();
        await expect(second).resolves.toBe(true);
    });
});
