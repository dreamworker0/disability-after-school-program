/**
 * 건의·문의 질문과 운영자 답변용 작은 마크다운 해석기(src/lib/miniMarkdown.ts).
 * 운영자 화면·알림함·답변 메일·푸시가 모두 이 해석을 쓰므로(functions 는 사본) 규칙을 여기서 고정한다.
 */
import { describe, it, expect } from 'vitest';
import {
    parseMarkdown, parseInline, markdownToPlainText, markdownPreview, renderMarkdownEmailHtml, isSafeHref,
} from '../../lib/miniMarkdown';

const text = (t: string) => ({ type: 'text', text: t });

describe('parseInline', () => {
    it('굵게·기울임·코드·링크를 읽는다', () => {
        expect(parseInline('**굵게** *기울임* `코드` [안내](https://a.kr)')).toEqual([
            { type: 'strong', children: [text('굵게')] },
            text(' '),
            { type: 'em', children: [text('기울임')] },
            text(' '),
            { type: 'code', text: '코드' },
            text(' '),
            { type: 'link', href: 'https://a.kr', children: [text('안내')] },
        ]);
    });

    it('맨 주소를 링크로 만들고 끝의 문장부호는 뺀다', () => {
        expect(parseInline('주소는 https://a.kr/x. 입니다')).toEqual([
            text('주소는 '),
            { type: 'link', href: 'https://a.kr/x', children: [text('https://a.kr/x')] },
            text('. 입니다'),
        ]);
    });

    it('mailto 링크는 링크로 만든다', () => {
        expect(parseInline('[메일](mailto:help@a.kr)')).toEqual([
            { type: 'link', href: 'mailto:help@a.kr', children: [text('메일')] },
        ]);
    });

    it('javascript:·data: 주소는 링크로 만들지 않고 글자로 남긴다', () => {
        for (const src of ['[누르기](javascript:alert(1))', '[그림](data:text/html,x)']) {
            const nodes = parseInline(src);
            expect(nodes.some(n => n.type === 'link')).toBe(false);
        }
        expect(parseInline('[그림](data:text/html,x)')).toEqual([text('[그림](data:text/html,x)')]);
    });

    it('HTML 은 해석하지 않고 글자 그대로 둔다', () => {
        expect(parseInline('<script>alert(1)</script>')).toEqual([text('<script>alert(1)</script>')]);
    });

    it('짝이 없는 별표·공백 붙은 별표는 글자 그대로', () => {
        expect(parseInline('2 * 3 = 6, **미완')).toEqual([text('2 * 3 = 6, **미완')]);
    });

    it('굵게 안의 링크도 읽는다', () => {
        expect(parseInline('**https://a.kr 참고**')).toEqual([
            {
                type: 'strong',
                children: [
                    { type: 'link', href: 'https://a.kr', children: [text('https://a.kr')] },
                    text(' 참고'),
                ],
            },
        ]);
    });

    it('***굵게+기울임*** 을 읽는다 — 서식 단추로 굵은 글자에 기울임을 더한 모양', () => {
        expect(parseInline('***가나*** 끝')).toEqual([
            { type: 'strong', children: [{ type: 'em', children: [text('가나')] }] },
            text(' 끝'),
        ]);
    });

    it('코드 안의 기호는 서식으로 읽지 않는다', () => {
        expect(parseInline('`**a**`')).toEqual([{ type: 'code', text: '**a**' }]);
    });
});

describe('isSafeHref', () => {
    it('http·https·mailto 만 허용한다', () => {
        expect(isSafeHref('https://a.kr')).toBe(true);
        expect(isSafeHref('HTTP://a.kr')).toBe(true);
        expect(isSafeHref('mailto:a@b.kr')).toBe(true);
        expect(isSafeHref('javascript:alert(1)')).toBe(false);
        expect(isSafeHref('data:text/html,x')).toBe(false);
        expect(isSafeHref('/relative')).toBe(false);
    });
});

describe('parseMarkdown', () => {
    it('문단 안의 한 줄 바꿈을 살리고, 빈 줄로 문단을 나눈다 — 지금까지 답변이 줄바꿈 그대로 보였다', () => {
        expect(parseMarkdown(['첫 줄', '둘째 줄', '', '', '새 문단'].join('\n'))).toEqual([
            { type: 'paragraph', lines: [[text('첫 줄')], [text('둘째 줄')]] },
            { type: 'paragraph', lines: [[text('새 문단')]] },
        ]);
    });

    it('제목 1~3·목록·번호 목록·인용·구분선을 읽는다', () => {
        const blocks = parseMarkdown(['# 안내', '## 둘', '### 셋', '- 하나', '* 둘', '', '3. 셋', '4) 넷', '> 인용', '> 둘째 줄', '---'].join('\n'));
        expect(blocks.map(b => b.type)).toEqual(['heading', 'heading', 'heading', 'list', 'list', 'quote', 'hr']);
        expect(blocks.slice(0, 3).map(b => (b.type === 'heading' ? b.level : 0))).toEqual([1, 2, 3]);
        expect(blocks[3]).toMatchObject({ ordered: false, items: [[{ text: '하나' }], [{ text: '둘' }]] });
        expect(blocks[4]).toMatchObject({ ordered: true, start: 3, items: [[{ text: '셋' }], [{ text: '넷' }]] });
        expect(blocks[5]).toMatchObject({ type: 'quote', lines: [[{ text: '인용' }], [{ text: '둘째 줄' }]] });
    });

    it('#### 이상은 제목이 아니다', () => {
        expect(parseMarkdown('#### 넷')[0].type).toBe('paragraph');
    });

    it('글머리 목록 바로 뒤의 번호 목록은 다른 목록이다', () => {
        const blocks = parseMarkdown(['- 가', '1. 나'].join('\n'));
        expect(blocks).toMatchObject([{ type: 'list', ordered: false }, { type: 'list', ordered: true, start: 1 }]);
    });

    it('줄 앞 굵게(**)는 목록이 아니다', () => {
        expect(parseMarkdown('**중요** 내용')[0].type).toBe('paragraph');
    });

    it('윈도우 줄바꿈(CRLF)도 같은 결과', () => {
        expect(parseMarkdown('가\r\n나')).toEqual(parseMarkdown('가\n나'));
    });

    it('빈 글·공백뿐인 글은 빈 목록', () => {
        expect(parseMarkdown('')).toEqual([]);
        expect(parseMarkdown('  \n\n ')).toEqual([]);
    });
});

describe('markdownToPlainText', () => {
    it('기호를 걷고 목록은 •·번호로 남기며 링크는 글자만 남긴다', () => {
        expect(markdownToPlainText(['# 제목', '**굵게** [안내](https://a.kr)', '- 하나', '3. 셋째', '> 인용', '---'].join('\n')))
            .toBe(['제목', '굵게 안내', '• 하나', '3. 셋째', '인용'].join('\n'));
    });

    it('맨 주소는 주소 그대로 남는다', () => {
        expect(markdownToPlainText('https://a.kr 참고')).toBe('https://a.kr 참고');
    });
});

describe('markdownPreview', () => {
    it('평문으로 바꾼 뒤 자른다 — 푸시에 별표가 보이지 않게', () => {
        expect(markdownPreview('**반영**했습니다', 80)).toBe('반영했습니다');
        expect(markdownPreview('가'.repeat(100), 80)).toBe(`${'가'.repeat(80)}...`);
    });
});

describe('renderMarkdownEmailHtml', () => {
    it('서식을 HTML 로, 글자는 이스케이프해서 넣는다', () => {
        const html = renderMarkdownEmailHtml(['**<b>굵게</b>**', '- <script>x</script>'].join('\n'));
        expect(html).toContain('<strong>&lt;b&gt;굵게&lt;/b&gt;</strong>');
        expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
        expect(html).not.toContain('<script>');
        expect(html).toContain('<ul');
    });

    it('링크 주소의 따옴표도 이스케이프하고 새 창·noopener 를 단다', () => {
        const html = renderMarkdownEmailHtml('[a](https://a.kr/?q="x")');
        expect(html).toContain('href="https://a.kr/?q=&quot;x&quot;"');
        expect(html).toContain('rel="noopener noreferrer"');
    });

    it('위험한 주소는 링크가 아니라 글자다', () => {
        const html = renderMarkdownEmailHtml('[누르기](javascript:alert(1))');
        expect(html).not.toContain('<a ');
        expect(html).toContain('[누르기](javascript:alert(1');
    });

    it('번호 목록의 시작 번호를 지킨다', () => {
        expect(renderMarkdownEmailHtml('3. 셋')).toContain('<ol start="3"');
        expect(renderMarkdownEmailHtml('1. 하나')).not.toContain('start=');
    });
});
