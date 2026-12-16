/**
 * 작은 마크다운 해석기 — 건의·문의 질문과 운영자 답변 표시용
 *
 * ⛔ 정본은 이 파일(src/lib/miniMarkdown.ts) 하나다. functions/src/utils/miniMarkdown.ts 는
 * functions/scripts/sync-shared.mjs 가 복사한 사본이므로 직접 고치지 않는다.
 * 운영자 화면·알림함(프런트)과 답변 푸시·이메일(Cloud Functions)이 **같은 해석**을 써야
 * 앱에서는 목록인데 메일에서는 별표가 보이는 식으로 어긋나지 않는다.
 * 그래서 이 파일은 아무것도 import 하지 않는다(브라우저·Node 어디서나 그대로 돈다).
 *
 * 외부 라이브러리(react-markdown 등)를 쓰지 않는 이유:
 *  - 필요한 문법이 몇 가지뿐이고, 서버 이메일 쪽에도 같은 것을 따로 들여야 한다.
 *  - 라이브러리의 HTML 허용 옵션 같은 것을 아예 갖지 않는 편이 안전하다.
 *
 * 지원: 문단(한 줄 바꿈 유지) / # 제목(1~3) / -·*·+ 목록 / 1. 번호 목록(시작 번호 유지) /
 *       > 인용 / --- 구분선 / **굵게** / *기울임* / `코드` / [글자](주소) / 맨 주소 자동 링크
 * 지원하지 않음: 표·이미지·HTML·각주
 *
 * **HTML은 해석하지 않는다.** 결과는 문자열이 아니라 구조(AST)이고, 그리는 쪽이 글자를 글자로만
 * 넣는다(React는 자동 이스케이프, 이메일은 renderMarkdownEmailHtml 이 이스케이프). 사용자가 쓴
 * 질문을 그대로 그려도 스크립트가 끼어들 수 없다. 링크는 http·https·mailto 만 링크로 만든다.
 */

export type MdInline =
    | { type: 'text'; text: string }
    | { type: 'strong'; children: MdInline[] }
    | { type: 'em'; children: MdInline[] }
    | { type: 'code'; text: string }
    | { type: 'link'; href: string; children: MdInline[] };

export type MdBlock =
    | { type: 'paragraph'; lines: MdInline[][] }
    | { type: 'heading'; level: 1 | 2 | 3; children: MdInline[] }
    | { type: 'list'; ordered: boolean; start: number; items: MdInline[][] }
    | { type: 'quote'; lines: MdInline[][] }
    | { type: 'hr' };

const HEADING_RE = /^(#{1,3})\s+(.*)$/;
const BULLET_RE = /^\s*[-*+]\s+(.*)$/;
const ORDERED_RE = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;
const HR_RE = /^\s*([-*_])(\s*\1){2,}\s*$/;

/** 링크로 만들어도 되는 주소인가 — javascript:·data: 같은 것은 글자로 남긴다 */
export function isSafeHref(href: string): boolean {
    return /^(https?:\/\/|mailto:)/i.test(href.trim());
}

// ── 인라인 ──

interface InlineMatch {
    index: number;
    length: number;
    node: MdInline;
}

/** 맨 주소 — 끝에 붙은 문장부호(.,;:!?)])는 주소에서 뺀다 */
const URL_RE = /https?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]]/;

function findFirst(text: string): InlineMatch | null {
    const candidates: InlineMatch[] = [];

    const code = /`([^`\n]+)`/.exec(text);
    if (code) candidates.push({ index: code.index, length: code[0].length, node: { type: 'code', text: code[1] } });

    const link = /\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(text);
    if (link) {
        candidates.push(isSafeHref(link[2])
            ? { index: link.index, length: link[0].length, node: { type: 'link', href: link[2], children: parseInline(link[1]) } }
            // 안전하지 않은 주소는 글자 그대로 둔다(대괄호까지) — 무엇을 적었는지는 보이게
            : { index: link.index, length: link[0].length, node: { type: 'text', text: link[0] } });
    }

    // 굵게+기울임(***글자***) — 서식 단추로 굵은 글자에 기울임을 더하면 이렇게 된다.
    // 굵게보다 먼저 봐야 '**' 가 별표 하나를 남긴 채 짝을 맺지 않는다.
    const strongEm = /\*\*\*(?=[^\s*])([^\n]*?[^\s*])\*\*\*(?!\*)/.exec(text);
    if (strongEm) {
        candidates.push({
            index: strongEm.index,
            length: strongEm[0].length,
            node: { type: 'strong', children: [{ type: 'em', children: parseInline(strongEm[1]) }] },
        });
    }

    const strong = /\*\*(?=\S)([^\n]*?\S)\*\*/.exec(text);
    if (strong) candidates.push({ index: strong.index, length: strong[0].length, node: { type: 'strong', children: parseInline(strong[1]) } });

    // 기울임은 별표 하나 — 굵게(**)의 별표와 헷갈리지 않게 앞뒤가 별표가 아닌 경우만,
    // 그리고 '2 * 3'처럼 공백이 붙은 별표는 기울임이 아니다.
    const em = /(^|[^*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?!\*)/.exec(text);
    if (em) {
        const lead = em[1].length;
        candidates.push({ index: em.index + lead, length: em[0].length - lead, node: { type: 'em', children: parseInline(em[2]) } });
    }

    const url = URL_RE.exec(text);
    if (url) candidates.push({ index: url.index, length: url[0].length, node: { type: 'link', href: url[0], children: [{ type: 'text', text: url[0] }] } });

    if (candidates.length === 0) return null;
    // 가장 앞에서 시작하는 것. 같은 자리면 위에 적은 순서(코드 → 링크 → 굵게+기울임 → 굵게 → 기울임 → 주소)가 이긴다.
    return candidates.reduce((best, c) => (c.index < best.index ? c : best));
}

export function parseInline(text: string): MdInline[] {
    const out: MdInline[] = [];
    let rest = text;
    while (rest) {
        const m = findFirst(rest);
        if (!m) {
            out.push({ type: 'text', text: rest });
            break;
        }
        if (m.index > 0) out.push({ type: 'text', text: rest.slice(0, m.index) });
        out.push(m.node);
        rest = rest.slice(m.index + m.length);
    }
    return out;
}

// ── 블록 ──

export function parseMarkdown(source: string): MdBlock[] {
    const lines = (source ?? '').replace(/\r\n?/g, '\n').split('\n');
    const blocks: MdBlock[] = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) { i++; continue; }

        if (HR_RE.test(line)) { blocks.push({ type: 'hr' }); i++; continue; }

        const h = HEADING_RE.exec(line);
        if (h) {
            blocks.push({ type: 'heading', level: h[1].length as 1 | 2 | 3, children: parseInline(h[2].trim()) });
            i++;
            continue;
        }

        if (QUOTE_RE.test(line)) {
            const quoted: MdInline[][] = [];
            let q: RegExpExecArray | null;
            while (i < lines.length && (q = QUOTE_RE.exec(lines[i]))) {
                quoted.push(parseInline(q[1]));
                i++;
            }
            blocks.push({ type: 'quote', lines: quoted });
            continue;
        }

        const bullet = BULLET_RE.exec(line);
        const ordered = ORDERED_RE.exec(line);
        if (bullet || ordered) {
            const re = bullet ? BULLET_RE : ORDERED_RE;
            const items: MdInline[][] = [];
            const start = ordered && !bullet ? Number(ordered[1]) : 1;
            let m: RegExpExecArray | null;
            while (i < lines.length && !HR_RE.test(lines[i]) && (m = re.exec(lines[i]))) {
                items.push(parseInline((bullet ? m[1] : m[2]).trim()));
                i++;
            }
            blocks.push({ type: 'list', ordered: !bullet, start, items });
            continue;
        }

        // 문단 — 빈 줄이나 다른 블록이 나올 때까지. 한 줄 바꿈도 줄바꿈으로 살린다
        // (지금까지 답변이 줄바꿈 그대로 보였으므로, 마크다운 표준처럼 붙여 쓰면 기존 답변이 뭉개진다).
        const para: MdInline[][] = [];
        while (i < lines.length && lines[i].trim()
            && !HR_RE.test(lines[i]) && !HEADING_RE.test(lines[i]) && !QUOTE_RE.test(lines[i])
            && !BULLET_RE.test(lines[i]) && !ORDERED_RE.test(lines[i])) {
            para.push(parseInline(lines[i]));
            i++;
        }
        blocks.push({ type: 'paragraph', lines: para });
    }
    return blocks;
}

// ── 글자만 (푸시 미리보기·목록 한 줄 요약) ──

function inlineText(nodes: MdInline[]): string {
    return nodes.map(n => {
        switch (n.type) {
            case 'text': return n.text;
            case 'code': return n.text;
            case 'link': return inlineText(n.children);
            default: return inlineText(n.children);
        }
    }).join('');
}

/** 기호를 걷어낸 글자 — 줄 구분은 유지한다(목록은 '• ', 번호 목록은 '1. '). 링크는 글자만 남긴다. */
export function markdownToPlainText(source: string): string {
    return parseMarkdown(source).map(b => {
        switch (b.type) {
            case 'paragraph': return b.lines.map(inlineText).join('\n');
            case 'heading': return inlineText(b.children);
            case 'quote': return b.lines.map(inlineText).join('\n');
            case 'list': return b.items.map((it, k) => `${b.ordered ? `${b.start + k}.` : '•'} ${inlineText(it)}`).join('\n');
            default: return '';
        }
    }).filter(Boolean).join('\n');
}

/** 평문으로 바꾼 뒤 max 글자에서 자른다(푸시 미리보기 등) */
export function markdownPreview(source: string, max = 80): string {
    const plain = markdownToPlainText(source);
    return plain.length > max ? `${plain.slice(0, max)}...` : plain;
}

// ── 이메일 HTML ──

function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function inlineHtml(nodes: MdInline[]): string {
    return nodes.map(n => {
        switch (n.type) {
            case 'text': return escapeHtml(n.text);
            case 'strong': return `<strong>${inlineHtml(n.children)}</strong>`;
            case 'em': return `<em>${inlineHtml(n.children)}</em>`;
            case 'code': return `<code style="background:#F1F5F9;border-radius:4px;padding:1px 4px;font-family:Consolas,monospace;font-size:0.9em;">${escapeHtml(n.text)}</code>`;
            case 'link': return `<a href="${escapeHtml(n.href)}" style="color:#2563EB;text-decoration:underline;" target="_blank" rel="noopener noreferrer">${inlineHtml(n.children)}</a>`;
            default: return '';
        }
    }).join('');
}

/**
 * 이메일 본문용 HTML. 메일 프로그램은 <style>을 자주 버리므로 스타일은 전부 인라인으로 단다.
 * 사용자·운영자가 쓴 글자는 전부 이스케이프한다. 바깥 글자색·크기는 감싸는 쪽이 정한다.
 */
export function renderMarkdownEmailHtml(source: string): string {
    const P = 'margin:0 0 10px;';
    return parseMarkdown(source).map(b => {
        switch (b.type) {
            case 'paragraph': return `<p style="${P}">${b.lines.map(inlineHtml).join('<br>')}</p>`;
            case 'heading': {
                const size = b.level === 1 ? 18 : b.level === 2 ? 16 : 15;
                return `<p style="margin:12px 0 6px;font-size:${size}px;font-weight:bold;">${inlineHtml(b.children)}</p>`;
            }
            case 'quote': return `<blockquote style="margin:0 0 10px;padding:4px 12px;border-left:3px solid #CBD5E1;color:#475569;">${b.lines.map(inlineHtml).join('<br>')}</blockquote>`;
            case 'list': {
                const tag = b.ordered ? 'ol' : 'ul';
                const start = b.ordered && b.start !== 1 ? ` start="${b.start}"` : '';
                return `<${tag}${start} style="margin:0 0 10px;padding-left:22px;">${b.items.map(it => `<li style="margin:2px 0;">${inlineHtml(it)}</li>`).join('')}</${tag}>`;
            }
            case 'hr': return '<hr style="border:none;border-top:1px solid #E2E8F0;margin:12px 0;">';
            default: return '';
        }
    }).join('');
}
