import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ModalShell from '../../components/common/ModalShell';
import ConfirmModal from '../../components/common/ConfirmModal';

/** 여는 버튼 + ModalShell. 닫힐 때 포커스가 여는 버튼으로 돌아오는지 보려고 둘 다 렌더한다. */
function Harness() {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" onClick={() => setOpen(true)}>열기</button>
            <ModalShell isOpen={open} onClose={() => setOpen(false)} ariaLabel="테스트 대화상자">
                <input aria-label="이름" />
                <button type="button" onClick={() => setOpen(false)}>닫기</button>
            </ModalShell>
        </>
    );
}

const flushTimers = () => act(() => new Promise(resolve => setTimeout(resolve, 0)));

describe('ModalShell 키보드 포커스 (useDialogFocus)', () => {
    it('열리면 대화상자로 포커스가 가고(모바일 키보드가 저절로 뜨지 않게), Tab 은 안쪽 처음으로 들어간다', async () => {
        render(<Harness />);
        const opener = screen.getByText('열기');
        opener.focus();
        fireEvent.click(opener);
        await flushTimers();

        const dialog = screen.getByRole('dialog', { name: '테스트 대화상자' });
        expect(document.activeElement).toBe(dialog);

        fireEvent.keyDown(document, { key: 'Tab' });
        expect(document.activeElement).toBe(screen.getByLabelText('이름'));
    });

    it('Tab 이 대화상자 밖으로 나가지 않는다 (끝 → 처음, 처음 → 끝)', async () => {
        render(<Harness />);
        fireEvent.click(screen.getByText('열기'));
        await flushTimers();

        const input = screen.getByLabelText('이름');
        const close = screen.getByText('닫기');

        close.focus();
        fireEvent.keyDown(document, { key: 'Tab' });
        expect(document.activeElement).toBe(input);

        input.focus();
        fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
        expect(document.activeElement).toBe(close);
    });

    it('닫히면 여는 버튼으로 포커스가 돌아온다', async () => {
        render(<Harness />);
        const opener = screen.getByText('열기');
        opener.focus();
        fireEvent.click(opener);
        await flushTimers();

        fireEvent.click(screen.getByText('닫기'));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.activeElement).toBe(opener);
    });

    // 기관 탈퇴처럼 ModalShell 안에서 confirm() 을 부르면 App 루트의 ConfirmModal 이 위에 뜬다.
    // 예전에는 ModalShell 의 가두기가 먼저 실행돼 확인창 안의 Tab 이 뒤쪽 모달로 포커스를 빼 버렸다.
    it('위에 뜬 확인창 안에서 Tab/Shift+Tab 을 눌러도 포커스가 확인창을 벗어나지 않는다', async () => {
        render(
            <>
                <ModalShell isOpen onClose={() => {}} ariaLabel="기관 탈퇴">
                    <select aria-label="탈퇴 사유"><option>사유</option></select>
                    <button type="button">탈퇴 신청</button>
                </ModalShell>
                <ConfirmModal open title="기관 탈퇴 확인" message="정말 탈퇴할까요?" confirmText="탈퇴 진행" onConfirm={() => {}} onCancel={() => {}} />
            </>
        );
        // ConfirmModal 은 50ms 뒤 확인 버튼으로 포커스를 옮긴다
        await act(() => new Promise(resolve => setTimeout(resolve, 80)));

        const confirmDialog = screen.getByRole('dialog', { name: '기관 탈퇴 확인' });
        expect(document.activeElement).toBe(screen.getByText('탈퇴 진행'));

        fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
        expect(confirmDialog.contains(document.activeElement)).toBe(true);

        fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
        expect(confirmDialog.contains(document.activeElement)).toBe(true);
    });
});
