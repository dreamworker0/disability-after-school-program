/**
 * 서식 단추 동작(src/lib/markdownEditing.ts) — 바뀐 글과 새 선택 범위를 고정한다.
 */
import { describe, it, expect } from 'vitest';
import { toggleWrap, toggleLinePrefix, insertLink } from '../../lib/markdownEditing';

const selected = (r: { text: string; selectionStart: number; selectionEnd: number }) =>
    r.text.slice(r.selectionStart, r.selectionEnd);

describe('toggleWrap', () => {
    it('선택한 글자를 감싸고 그 글자를 계속 선택해 둔다', () => {
        const r = toggleWrap('반영했습니다', 0, 2, '**', '굵은 글자');
        expect(r.text).toBe('**반영**했습니다');
        expect(selected(r)).toBe('반영');
    });

    it('선택 바깥에 기호가 있으면 벗긴다', () => {
        const r = toggleWrap('**반영**했습니다', 2, 4, '**', '굵은 글자');
        expect(r.text).toBe('반영했습니다');
        expect(selected(r)).toBe('반영');
    });

    it('기호까지 선택했으면 벗긴다', () => {
        const r = toggleWrap('`코드` 끝', 0, 4, '`', '코드');
        expect(r.text).toBe('코드 끝');
        expect(selected(r)).toBe('코드');
    });

    it('굵은 글자 안에서 [기울임]을 누르면 굵게를 벗기지 않고 굵게+기울임이 된다', () => {
        const r = toggleWrap('**가나**', 2, 4, '*', '기울인 글자');
        expect(r.text).toBe('***가나***');
        expect(selected(r)).toBe('가나');
        // 다시 누르면 기울임만 벗긴다
        const back = toggleWrap(r.text, r.selectionStart, r.selectionEnd, '*', '기울인 글자');
        expect(back.text).toBe('**가나**');
        // 굵게+기울임에서 [굵게]를 누르면 굵게만 벗긴다
        expect(toggleWrap(r.text, r.selectionStart, r.selectionEnd, '**', '굵은 글자').text).toBe('*가나*');
    });

    it('굵게 기호까지 골라 [기울임]을 누르면 굵게를 벗기지 않는다', () => {
        expect(toggleWrap('**가나**', 0, 6, '*', '기울인 글자').text).toBe('***가나***');
    });

    it('선택이 없으면 자리표시 글자를 넣고 선택한다', () => {
        const r = toggleWrap('가나', 1, 1, '*', '기울인 글자');
        expect(r.text).toBe('가*기울인 글자*나');
        expect(selected(r)).toBe('기울인 글자');
    });

    it('선택 앞뒤 공백은 기호 밖으로 뺀다', () => {
        const r = toggleWrap('가 나 다', 1, 4, '**', '굵은 글자');
        expect(r.text).toBe('가 **나** 다');
        expect(selected(r)).toBe('나');
    });
});

describe('toggleLinePrefix', () => {
    it('커서만 있으면 그 줄에 기호를 붙이고 커서를 줄 끝에 둔다', () => {
        const r = toggleLinePrefix('첫째\n둘째', 4, 4, 'bullet');
        expect(r.text).toBe('첫째\n- 둘째');
        expect(r.selectionStart).toBe(r.text.length);
        expect(r.selectionEnd).toBe(r.text.length);
    });

    it('빈 칸에서도 기호를 붙인다', () => {
        expect(toggleLinePrefix('', 0, 0, 'bullet').text).toBe('- ');
    });

    it('여러 줄에 번호를 차례로 매기고 빈 줄은 그대로 두며 바뀐 줄 전체를 선택한다', () => {
        const src = '가\n\n나\n다';
        const r = toggleLinePrefix(src, 0, src.length, 'ordered');
        expect(r.text).toBe('1. 가\n\n2. 나\n3. 다');
        expect(selected(r)).toBe(r.text);
    });

    it('모든 줄에 이미 있으면 뗀다', () => {
        const src = '> 가\n> 나';
        expect(toggleLinePrefix(src, 0, src.length, 'quote').text).toBe('가\n나');
    });

    it('다른 줄 기호는 떼고 새로 단다(목록 → 번호)', () => {
        const src = '- 가\n- 나';
        expect(toggleLinePrefix(src, 0, src.length, 'ordered').text).toBe('1. 가\n2. 나');
    });

    it('줄 끝 다음(다음 줄 맨 앞)에서 끝난 선택은 다음 줄을 넣지 않는다', () => {
        const src = '가\n나';
        expect(toggleLinePrefix(src, 0, 2, 'heading').text).toBe('## 가\n나');
    });
});

describe('insertLink', () => {
    it('글자를 골랐으면 그 글자로 링크를 만들고 주소 자리를 선택한다', () => {
        const r = insertLink('안내 보기', 0, 2);
        expect(r.text).toBe('[안내](https://) 보기');
        expect(selected(r)).toBe('https://');
    });

    it('주소를 골랐으면 주소로 쓰고 글자 자리를 선택한다', () => {
        const r = insertLink('https://a.kr', 0, 12);
        expect(r.text).toBe('[링크 글자](https://a.kr)');
        expect(selected(r)).toBe('링크 글자');
    });

    it('선택이 없으면 자리표시 글자로 넣는다', () => {
        const r = insertLink('', 0, 0);
        expect(r.text).toBe('[링크 글자](https://)');
        expect(selected(r)).toBe('https://');
    });
});
