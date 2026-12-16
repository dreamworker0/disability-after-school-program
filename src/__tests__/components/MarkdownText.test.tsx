/**
 * MarkdownText — 건의 질문·운영자 답변 표시. 서식은 살리고, 글 안의 HTML 은 실행하지 않는다.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MarkdownText from '../../components/common/MarkdownText';

describe('MarkdownText', () => {
    it('굵게·목록·번호 목록·링크를 그린다', () => {
        const { container } = render(
            <MarkdownText text={['**중요**', '- 하나', '- 둘', '', '3. 셋', '', '[안내](https://a.kr)'].join('\n')} />,
        );
        expect(container.querySelector('strong')?.textContent).toBe('중요');
        expect(container.querySelectorAll('ul li')).toHaveLength(2);
        expect(container.querySelector('ol')).toHaveAttribute('start', '3');
        const link = screen.getByRole('link', { name: '안내' });
        expect(link).toHaveAttribute('href', 'https://a.kr');
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    });

    it('문단 안의 줄바꿈을 <br> 로 살린다', () => {
        const { container } = render(<MarkdownText text={'첫 줄\n둘째 줄'} />);
        expect(container.querySelectorAll('p')).toHaveLength(1);
        expect(container.querySelectorAll('br')).toHaveLength(1);
    });

    it('글 안의 HTML 은 글자로만 보인다', () => {
        const { container } = render(<MarkdownText text={'<img src=x onerror="alert(1)"> <script>alert(1)</script>'} />);
        expect(container.querySelector('img')).toBeNull();
        expect(container.querySelector('script')).toBeNull();
        expect(container.textContent).toContain('<img src=x');
    });

    it('javascript: 링크는 링크로 그리지 않는다', () => {
        render(<MarkdownText text="[누르기](javascript:alert(1))" />);
        expect(screen.queryByRole('link')).toBeNull();
    });

    it('stopLinkPropagation 이면 링크의 클릭·Enter 가 감싼 카드로 올라가지 않는다', () => {
        const onCard = vi.fn();
        // 알림함의 알림 카드처럼, 눌리면 읽음 처리하는 바깥 요소
        render(
            <div role="button" tabIndex={0} onClick={onCard} onKeyDown={onCard}>
                <MarkdownText text="https://a.kr" stopLinkPropagation />
            </div>,
        );
        fireEvent.click(screen.getByRole('link'));
        fireEvent.keyDown(screen.getByRole('link'), { key: 'Enter' });
        expect(onCard).not.toHaveBeenCalled();
    });

    it('stopLinkPropagation 이 없으면 클릭이 올라간다(기본 동작)', () => {
        const onCard = vi.fn();
        render(
            <div role="button" tabIndex={0} onClick={onCard} onKeyDown={onCard}>
                <MarkdownText text="https://a.kr" />
            </div>,
        );
        fireEvent.click(screen.getByRole('link'));
        expect(onCard).toHaveBeenCalledTimes(1);
    });
});
