/**
 * FeedbackForm 접근성 회귀 테스트
 *
 * - 대화상자 역할과 제목 연결 (스크린리더가 모달로 인식)
 * - ESC 로 닫기, 단 AI 질문 모달이 떠 있으면 그 모달에 양보
 * - 아이콘 버튼(닫기)에 접근 가능한 이름
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('firebase/storage', () => ({
    ref: vi.fn(),
    uploadBytes: vi.fn(),
    getDownloadURL: vi.fn(),
}));
vi.mock('../../lib/firebase', () => ({ storage: {} }));
vi.mock('../../lib/firestore/feedbacks', () => ({ createFeedback: vi.fn() }));
vi.mock('../../hooks/useAuth', () => ({
    useAuth: () => ({ user: { uid: 'u1' }, userData: { name: '테스트' } }),
}));
vi.mock('../../components/common/AskAIModal', () => ({
    default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div data-testid="ask-ai-modal" /> : null),
}));

import FeedbackForm from '../../components/common/FeedbackForm';
import ModalShell from '../../components/common/ModalShell';

describe('FeedbackForm 접근성', () => {
    const onClose = vi.fn();

    beforeEach(() => {
        onClose.mockClear();
    });

    it('제목이 연결된 모달 대화상자로 렌더된다', () => {
        render(<FeedbackForm onClose={onClose} />);
        expect(screen.getByRole('dialog', { name: '개발자에게 건의하기' })).toBeInTheDocument();
    });

    it('닫기 아이콘 버튼에 접근 가능한 이름이 있다', () => {
        render(<FeedbackForm onClose={onClose} />);
        fireEvent.click(screen.getByRole('button', { name: '건의하기 닫기' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('ESC 를 누르면 닫힌다', () => {
        render(<FeedbackForm onClose={onClose} />);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    // 대화상자에 onKeyDown={e => e.stopPropagation()} 이 있던 시절엔 포커스가 모달 안(입력란)에
    // 있을 때 keydown 이 document 리스너까지 가지 못해 ESC 가 먹지 않았다 — 열리자마자 textarea 에
    // 포커스가 가므로 실제로는 거의 항상 이 경우였다.
    it('입력란에 포커스가 있어도 ESC 로 닫힌다', () => {
        render(<FeedbackForm onClose={onClose} />);
        fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('바깥(배경)을 누르면 닫히고, 대화상자 안을 누르면 닫히지 않는다', () => {
        render(<FeedbackForm onClose={onClose} />);
        fireEvent.click(screen.getByRole('dialog'));
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: '건의하기 창 닫기 (배경)' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('AI 질문 모달이 열려 있으면 ESC 로 건의 모달을 닫지 않는다', () => {
        render(<FeedbackForm onClose={onClose} />);
        fireEvent.click(screen.getByRole('button', { name: /AI에게 먼저 물어보기/ }));
        expect(screen.getByTestId('ask-ai-modal')).toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
    });

    it('ESC 외의 키로는 닫히지 않는다', () => {
        render(<FeedbackForm onClose={onClose} />);
        fireEvent.keyDown(document, { key: 'Enter' });
        expect(onClose).not.toHaveBeenCalled();
    });
});

describe('ModalShell 대화상자 역할', () => {
    it('ariaLabelledBy 로 제목과 연결된다', () => {
        render(
            <ModalShell isOpen ariaLabelledBy="t1" ariaLabel="무시됨">
                <h2 id="t1">반 편성</h2>
            </ModalShell>,
        );
        const dialog = screen.getByRole('dialog', { name: '반 편성' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(dialog).not.toHaveAttribute('aria-label');
    });

    it('ariaLabel 만 주면 그 이름을 쓴다', () => {
        render(<ModalShell isOpen ariaLabel="직원 선택"><p>내용</p></ModalShell>);
        expect(screen.getByRole('dialog', { name: '직원 선택' })).toBeInTheDocument();
    });
});
