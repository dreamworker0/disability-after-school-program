/**
 * MarkdownEditor — 운영자 답변 칸의 서식 단추 줄 + 쓰기/미리보기 탭
 */
import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import MarkdownEditor from '../../components/common/MarkdownEditor';

function Harness({ initial = '', maxLength, help }: { initial?: string; maxLength?: number; help?: string }) {
    const [value, setValue] = useState(initial);
    return <MarkdownEditor id="ed" value={value} onChange={setValue} ariaLabel="답변" maxLength={maxLength} help={help} />;
}

const textarea = () => screen.getByLabelText('답변') as HTMLTextAreaElement;

describe('MarkdownEditor', () => {
    it('단추 줄은 "서식" 도구 모음이고 단추마다 이름과 단축키 설명이 있다', () => {
        render(<Harness />);
        const toolbar = screen.getByRole('toolbar', { name: '서식' });
        const names = Array.from(toolbar.querySelectorAll('button')).map(b => b.getAttribute('aria-label'));
        expect(names).toEqual(['굵게', '기울임', '제목', '목록', '번호 목록', '인용', '코드', '링크']);
        expect(screen.getByRole('button', { name: '굵게' })).toHaveAttribute('title', '굵게 (Ctrl+B)');
        expect(screen.getByRole('button', { name: '링크' })).toHaveAttribute('title', '링크 (Ctrl+K)');
    });

    it('글자를 고르고 [굵게]를 누르면 감싸고, 그 글자를 계속 선택해 둔다', () => {
        render(<Harness initial="반영했습니다" />);
        const el = textarea();
        el.setSelectionRange(0, 2);
        fireEvent.click(screen.getByRole('button', { name: '굵게' }));
        expect(el.value).toBe('**반영**했습니다');
        expect(el.value.slice(el.selectionStart, el.selectionEnd)).toBe('반영');
        expect(document.activeElement).toBe(el);
    });

    it('단추를 눌러도 입력 칸의 선택이 풀리지 않게 mousedown 을 막는다', () => {
        render(<Harness />);
        const notPrevented = fireEvent.mouseDown(screen.getByRole('button', { name: '굵게' }));
        expect(notPrevented).toBe(false);
    });

    it('[목록]·[번호 목록]은 커서가 있는 줄 앞에 기호를 붙인다', () => {
        render(<Harness initial="첫째" />);
        textarea().setSelectionRange(0, 0);
        fireEvent.click(screen.getByRole('button', { name: '목록' }));
        expect(textarea().value).toBe('- 첫째');
        fireEvent.click(screen.getByRole('button', { name: '번호 목록' }));
        expect(textarea().value).toBe('1. 첫째');
    });

    it('Ctrl+B·Ctrl+I·Ctrl+K 단축키', () => {
        render(<Harness initial="가나" />);
        const el = textarea();
        el.setSelectionRange(0, 2);
        fireEvent.keyDown(el, { key: 'b', ctrlKey: true });
        expect(el.value).toBe('**가나**');

        el.setSelectionRange(2, 4);
        fireEvent.keyDown(el, { key: 'i', ctrlKey: true });
        expect(el.value).toBe('***가나***');

        el.setSelectionRange(0, 0);
        fireEvent.keyDown(el, { key: 'K', metaKey: true });
        expect(el.value.startsWith('[링크 글자](https://)')).toBe(true);
    });

    it('글자 수 상한을 넘게 되면 서식을 적용하지 않는다', () => {
        render(<Harness initial="가나다" maxLength={5} />);
        const el = textarea();
        el.setSelectionRange(0, 3);
        fireEvent.click(screen.getByRole('button', { name: '굵게' }));
        expect(el.value).toBe('가나다');
        expect(el).toHaveAttribute('maxLength', '5');
    });

    it('도움말은 aria-describedby 로 입력 칸에 이어진다', () => {
        render(<Harness help="서식 안내" />);
        const helpId = textarea().getAttribute('aria-describedby');
        expect(helpId).toBeTruthy();
        expect(document.getElementById(helpId!)).toHaveTextContent('서식 안내');
    });

    it('[미리보기]에서는 서식대로 보이고 단추 줄이 숨는다, [쓰기]로 돌아오면 글이 그대로이고 입력 칸에 포커스된다', () => {
        render(<Harness initial={'**중요**\n- 하나'} />);
        const write = screen.getByRole('button', { name: '쓰기' });
        const preview = screen.getByRole('button', { name: '미리보기' });
        expect(write).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(preview);
        expect(preview).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('중요').tagName).toBe('STRONG');
        expect(screen.queryByRole('toolbar')).toBeNull();
        expect(screen.queryByLabelText('답변')).toBeNull();

        fireEvent.click(write);
        expect(textarea().value).toBe('**중요**\n- 하나');
        expect(document.activeElement).toBe(textarea());
    });

    it('처음 그릴 때는 포커스를 가져가지 않는다(autoFocus 없음)', () => {
        render(<Harness initial="가" />);
        expect(document.activeElement).not.toBe(textarea());
    });

    it('빈 글을 미리 보면 안내가 뜬다', () => {
        render(<Harness />);
        fireEvent.click(screen.getByRole('button', { name: '미리보기' }));
        expect(screen.getByText('미리 볼 내용이 없어요.')).toBeInTheDocument();
    });
});
