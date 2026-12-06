/**
 * SearchableSelect — 선택 해제(X) 컨트롤 접근성
 *
 * 예전엔 <span role="button" onMouseDown> 이라 Tab 으로 닿지 않고 Enter/Space 로도 누를 수 없어
 * 키보드·스크린리더 사용자는 선택을 지울 방법이 없었다(jsx-a11y/interactive-supports-focus).
 */
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import SearchableSelect from '../../components/common/SearchableSelect';

const options = [
    { value: 'p1', label: '미술 활동' },
    { value: 'p2', label: '체육 활동' },
];

describe('SearchableSelect 선택 해제', () => {
    it('값이 있으면 이름이 있는 진짜 버튼으로 렌더되고, 누르면 값을 비운다', () => {
        const onChange = vi.fn();
        render(<SearchableSelect options={options} value="p1" onChange={onChange} />);

        const clear = screen.getByRole('button', { name: '선택 해제' });
        expect(clear.tagName).toBe('BUTTON');
        fireEvent.click(clear);

        expect(onChange).toHaveBeenCalledWith('');
    });

    it('탭 순서에 있고 Enter 로 지울 수 있다', async () => {
        const user = userEvent.setup();
        const onChange = vi.fn();
        render(<SearchableSelect options={options} value="p1" onChange={onChange} />);

        // 입력란을 거쳐 Tab 하면 포커스 시 드롭다운이 열리며 X 가 숨으므로, 버튼에 직접 포커스를 준다.
        const clear = screen.getByRole('button', { name: '선택 해제' });
        expect(clear).not.toHaveAttribute('tabindex', '-1');
        clear.focus();
        expect(clear).toHaveFocus();
        await user.keyboard('{Enter}');

        expect(onChange).toHaveBeenCalledWith('');
    });

    it('값이 없으면 선택 해제 버튼을 그리지 않는다', () => {
        render(<SearchableSelect options={options} value="" onChange={vi.fn()} />);
        expect(screen.queryByRole('button', { name: '선택 해제' })).not.toBeInTheDocument();
    });
});
