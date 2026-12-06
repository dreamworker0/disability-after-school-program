/**
 * 에이전트 문서/스킬 동기화 검사 (하네스 자기검증)
 *
 * 하네스의 1번 실패 모드는 "지침이 코드보다 빨리 늙는 것"이다. 이 스크립트는
 * 손으로 유지되던 에이전트 골격(스킬·CLAUDE.md 표·문서 내 파일 참조)이
 * 실제 디스크 상태와 어긋나면 CI에서 실패시켜, 드리프트를 강제로 잡는다.
 *
 * 검사 항목:
 *  [ERROR] 1. .agent/skills 활성 스킬 ↔ CLAUDE.md 표 양방향 일치
 *            - 표가 아카이브(_archive)/존재하지 않는 스킬을 가리키면 실패
 *            - 활성 스킬이 표에서 누락되면 실패
 *            - AGENTS_SHARED.md 스킬표도 아카이브/부재 스킬을 가리키면 실패 (표→디스크 단방향;
 *              AGENTS_SHARED.md 표는 CLAUDE.md 표의 큐레이션된 부분집합이라 역방향은 검사 안 함)
 *  [ERROR] 2. 모든 SKILL.md(.agent/skills + .claude/skills)에
 *            name·description 프론트매터 존재 + name == 디렉터리명
 *  [WARN]  3. 스킬·룰·워크플로·agents.md·CLAUDE.md·루트 운영 문서가 참조하는
 *            코드 파일 경로가 실재하는지(죽은 링크 탐지). 예시/플레이스홀더는 제외.
 *            (예시 경로 오탐 가능성 때문에 경고로만 — exit 0)
 *  [ERROR] 4. md→md 상대링크 실재성 — 문서가 링크하는 .md 파일이 실제로 존재하는지.
 *            (과거 사례: 존재한 적 없는 구현계획서.md 를 3개 문서가 참조,
 *             OPERATIONS.md 가 삭제된 docs/API_FALLBACK.md 링크 유지)
 *  [ERROR] 5. .agent/skills 활성 스킬마다 .claude/skills/<name>/SKILL.md 래퍼가 있고,
 *            원본 프론트매터로 생성한 내용과 정확히 일치하는지.
 *            Claude Code 는 .claude/skills 만 자동 탐색하므로, 래퍼가 없으면 스킬이 목록에
 *            뜨지 않아 상황에 맞게 자동으로 불러오지 못한다. 원본은 Antigravity 와 공유하는
 *            .agent/skills 하나로 유지한다(래퍼는 이름·설명 + 원본 경로 안내뿐).
 *            `--fix` 로 래퍼를 재생성하고, 원본이 사라진 래퍼는 삭제한다.
 *            자동 생성 표식이 없는 .claude/skills 스킬(run-app 등 하네스 전용)은 대상이 아니다.
 *
 * 사용법:   npx tsx scripts/check-agent-docs.ts [--fix]
 * package.json:  "check:agent-docs": "tsx scripts/check-agent-docs.ts"
 * CI(ci.yml):    - run: npm run check:agent-docs
 *
 * 주의: ci.yml 은 paths-ignore 로 **.md 변경만 있는 PR 은 건너뛴다.
 *       그래서 이 검사는 pre-commit 훅에도 걸어 로컬 커밋(문서 전용 포함)에서 잡는다.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

const errors: string[] = [];
const warnings: string[] = [];

const SKILLS_DIR = path.join(root, '.agent', 'skills');
const CLAUDE_SKILLS_DIR = path.join(root, '.claude', 'skills');
const CLAUDE_MD = path.join(root, 'CLAUDE.md');
const RULES_DIR = path.join(root, '.agent', 'rules');
const WORKFLOWS_DIR = path.join(root, '.agent', 'workflows');
const AGENTS_MD = path.join(root, '.agent', 'agents.md');
const AGENTS_SHARED_MD = path.join(root, 'AGENTS_SHARED.md');
const README_MD = path.join(root, 'README.md');
const ROOT_OPS_MDS = ['OPERATIONS.md', 'ROLLBACK.md', 'AI_RULES.md'].map(f => path.join(root, f));
const DECISIONS_DIR = path.join(root, 'docs', 'decisions');

/** 디렉터리 하위의 직속 스킬 폴더명 목록 (_archive 등 _ 접두 폴더 제외) */
function listSkillDirs(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir, { withFileTypes: true })
        .filter(d => d.isDirectory() && !d.name.startsWith('_'))
        .map(d => d.name);
}

/** 파일 상단 YAML 프론트매터 블록 텍스트 추출 (없으면 null) */
function frontmatter(file: string): string | null {
    const text = fs.readFileSync(file, 'utf8');
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    return m ? m[1] : null;
}

// ── 1 & 2. 스킬 프론트매터 + CLAUDE.md 표 동기화 ───────────────────────────
const activeSkills = listSkillDirs(SKILLS_DIR);

for (const name of activeSkills) {
    const skillFile = path.join(SKILLS_DIR, name, 'SKILL.md');
    if (!fs.existsSync(skillFile)) {
        errors.push(`스킬 디렉터리에 SKILL.md 없음: .agent/skills/${name}/SKILL.md`);
        continue;
    }
    const fm = frontmatter(skillFile);
    if (!fm) {
        errors.push(`프론트매터(---) 없음: .agent/skills/${name}/SKILL.md`);
        continue;
    }
    // name 값은 따옴표가 있을 수 있다 (name: "foo") — 식별자만 추출
    const nameMatch = fm.match(/^name:\s*["']?([A-Za-z0-9_-]+)["']?/m);
    if (!nameMatch) errors.push(`프론트매터에 name 없음: .agent/skills/${name}/SKILL.md`);
    else if (nameMatch[1] !== name)
        errors.push(`name(${nameMatch[1]})가 디렉터리명(${name})과 불일치: .agent/skills/${name}/SKILL.md`);
    if (!/^description:/m.test(fm))
        errors.push(`프론트매터에 description 없음: .agent/skills/${name}/SKILL.md`);
}

// .claude/skills (하네스 전용 스킬) — 프론트매터만 검증, CLAUDE.md 표 대상 아님
for (const name of listSkillDirs(CLAUDE_SKILLS_DIR)) {
    const skillFile = path.join(CLAUDE_SKILLS_DIR, name, 'SKILL.md');
    if (!fs.existsSync(skillFile)) {
        errors.push(`스킬 디렉터리에 SKILL.md 없음: .claude/skills/${name}/SKILL.md`);
        continue;
    }
    const fm = frontmatter(skillFile);
    if (!fm) errors.push(`프론트매터(---) 없음: .claude/skills/${name}/SKILL.md`);
    else if (!/^name:/m.test(fm) || !/^description:/m.test(fm))
        errors.push(`name/description 프론트매터 누락: .claude/skills/${name}/SKILL.md`);
}

// CLAUDE.md 표에서 참조한 .agent/skills 경로 추출
const claudeText = fs.readFileSync(CLAUDE_MD, 'utf8');
const referenced = new Set<string>();
for (const m of claudeText.matchAll(/\.agent\/skills\/([A-Za-z0-9_-]+)\/SKILL\.md/g)) {
    referenced.add(m[1]);
}

// 표 → 디스크: 아카이브/존재하지 않는 스킬을 가리키면 실패
for (const ref of referenced) {
    if (!activeSkills.includes(ref)) {
        const archived = fs.existsSync(path.join(SKILLS_DIR, '_archive', ref));
        errors.push(
            `CLAUDE.md 표가 ${archived ? '아카이브된' : '존재하지 않는'} 스킬을 가리킴: ${ref} ` +
            `(표에서 제거하거나 _archive 에서 복구하세요)`
        );
    }
}
// 디스크 → 표: 활성 스킬이 표에서 누락되면 실패
for (const name of activeSkills) {
    if (!referenced.has(name)) {
        errors.push(`활성 스킬이 CLAUDE.md 표에서 누락됨: ${name} (표에 행을 추가하세요)`);
    }
}

// ── 1b. AGENTS_SHARED.md 스킬표(백틱 안 bare 스킬명 컬럼) 검증 ─────────────────
// CLAUDE.md 표는 위에서 강제되지만, 크로스에이전트 문서 AGENTS_SHARED.md 는 별도 표를 둔다.
// 여기 표가 아카이브/부재 스킬을 가리키면 드리프트다(과거 dashboard-ui-pattern·handle-inapp-browser
// 가 _archive 로 옮겨졌는데도 표에 남아 있던 사례). 표→디스크 단방향만 검사한다.
function extractTableSkillRefs(file: string): Set<string> {
    const refs = new Set<string>();
    if (!fs.existsSync(file)) return refs;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    let inTable = false;
    let skillCol = -1;                                     // '스킬' 컬럼 인덱스(헤더에서 동적 탐색)
    for (const line of lines) {
        if (!inTable) {
            // 스킬표 헤더 행: '| 카테고리 | 작업 | 스킬 |' — 컬럼 순서·공백에 견고하도록 '스킬' 위치를 찾는다
            if (/\|/.test(line) && /스킬/.test(line) && /카테고리/.test(line)) {
                skillCol = line.split('|').map(c => c.trim()).findIndex(c => c === '스킬');
                if (skillCol !== -1) inTable = true;
            }
            continue;
        }
        if (!line.trim().startsWith('|')) break;          // 표 끝(빈 줄/--- 등)
        if (/^[|\s:-]+$/.test(line)) continue;            // 구분선 |---|---|
        const skillCell = line.split('|').map(c => c.trim())[skillCol] ?? '';
        const m = skillCell.match(/`([a-z0-9][a-z0-9-]*)`/);
        if (m) refs.add(m[1]);
    }
    return refs;
}

for (const ref of extractTableSkillRefs(AGENTS_SHARED_MD)) {
    if (!activeSkills.includes(ref)) {
        const archived = fs.existsSync(path.join(SKILLS_DIR, '_archive', ref));
        errors.push(
            `AGENTS_SHARED.md 표가 ${archived ? '아카이브된' : '존재하지 않는'} 스킬을 가리킴: ${ref} ` +
            `(표에서 제거하거나 _archive 에서 복구하세요)`
        );
    }
}

// ── 5. .claude/skills 래퍼 동기화 ──────────────────────────────────────────
const FIX = process.argv.includes('--fix');
const WRAPPER_MARKER = '<!-- 자동 생성: check-agent-docs --fix';
const fixed: string[] = [];

/** 프론트매터에서 description 키의 원문 블록(여러 줄 YAML 포함)을 그대로 떼어낸다 */
function descriptionBlock(fm: string): string | null {
    const lines = fm.split(/\r?\n/);
    const start = lines.findIndex(l => /^description:/.test(l));
    if (start === -1) return null;
    let end = start + 1;
    while (end < lines.length && !/^[A-Za-z_][\w-]*:/.test(lines[end])) end++;
    return lines.slice(start, end).join('\n').trimEnd();
}

function wrapperContent(name: string, description: string): string {
    return [
        '---',
        `name: ${name}`,
        description,
        '---',
        `${WRAPPER_MARKER} 로 생성. 직접 고치지 말고 원본 .agent/skills/${name}/SKILL.md 를 고친 뒤 재생성한다. -->`,
        '',
        `이 스킬의 원본은 [\`.agent/skills/${name}/SKILL.md\`](../../../.agent/skills/${name}/SKILL.md) 이다 (Antigravity 와 공유).`,
        '작업을 시작하기 전에 원본을 끝까지 읽고 그 절차를 따른다.',
        '',
    ].join('\n');
}

for (const name of activeSkills) {
    const src = path.join(SKILLS_DIR, name, 'SKILL.md');
    const fm = fs.existsSync(src) ? frontmatter(src) : null;
    const desc = fm ? descriptionBlock(fm) : null;
    if (!desc) continue; // 원본 프론트매터 오류는 2번 검사가 보고한다
    const expected = wrapperContent(name, desc);
    const wrapper = path.join(CLAUDE_SKILLS_DIR, name, 'SKILL.md');
    const actual = fs.existsSync(wrapper) ? fs.readFileSync(wrapper, 'utf8').replace(/\r\n/g, '\n') : null;
    if (actual === expected) continue;
    if (actual !== null && !actual.includes(WRAPPER_MARKER)) {
        errors.push(`.claude/skills/${name} 가 .agent/skills 와 같은 이름의 수작성 스킬입니다 — 이름을 바꾸거나 하나로 합치세요`);
        continue;
    }
    if (FIX) {
        fs.mkdirSync(path.dirname(wrapper), { recursive: true });
        fs.writeFileSync(wrapper, expected);
        fixed.push(`${actual === null ? '생성' : '갱신'}: .claude/skills/${name}/SKILL.md`);
    } else {
        errors.push(
            `Claude Code 스킬 래퍼 ${actual === null ? '누락' : '불일치'}: .claude/skills/${name}/SKILL.md ` +
            `(npm run check:agent-docs -- --fix 로 재생성)`
        );
    }
}
// 원본이 사라진(아카이브·삭제) 스킬의 래퍼
for (const name of listSkillDirs(CLAUDE_SKILLS_DIR)) {
    if (activeSkills.includes(name)) continue;
    const wrapper = path.join(CLAUDE_SKILLS_DIR, name, 'SKILL.md');
    if (!fs.existsSync(wrapper) || !fs.readFileSync(wrapper, 'utf8').includes(WRAPPER_MARKER)) continue;
    if (FIX) {
        fs.rmSync(path.dirname(wrapper), { recursive: true, force: true });
        fixed.push(`삭제(원본 없음): .claude/skills/${name}`);
    } else {
        errors.push(`원본이 없는 스킬 래퍼: .claude/skills/${name} (npm run check:agent-docs -- --fix 로 정리)`);
    }
}

// ── 3. 문서 내 코드 파일 참조의 죽은 링크 탐지 (경고) ──────────────────────
// 확장자 교체는 tsx? 형태로 — ts 가 tsx 보다 먼저 매치돼 .tsx 가 .ts 로 잘리는 걸 방지
const PATH_RE = /(?:src|functions\/src|scripts|e2e|tests)\/[A-Za-z0-9_./-]+\.(?:tsx?|jsx?|json)/g;
// 예시·플레이스홀더로 보이는 토큰은 제외 (오탐 방지)
const PLACEHOLDER_RE = /[{}<>$]|\.\.\.|example|your|mycomponent|placeholder|xxx|\bfoo\b|\bbar\b|domain\//i;

function scanRefs(file: string, label: string): void {
    const text = fs.readFileSync(file, 'utf8');
    const seen = new Set<string>();
    for (const m of text.matchAll(PATH_RE)) {
        const ref = m[0];
        if (seen.has(ref)) continue;
        seen.add(ref);
        if (PLACEHOLDER_RE.test(ref)) continue;
        if (!fs.existsSync(path.join(root, ref))) {
            warnings.push(`죽은 파일 참조: ${ref}  (${label})`);
        }
    }
}

// ── 4. md→md 상대링크 실재성 검사 (오류) ──────────────────────────────────
// 마크다운 링크 [text](target.md) 의 target 이 실재하는지. 외부 URL·앵커 전용 링크는 제외.
// 링크는 링크를 담은 파일의 디렉터리 기준 상대 경로로 해석한다.
const MD_LINK_RE = /\[[^\]]*\]\(([^()\s]+?\.md)(?:#[^()\s]*)?\)/g;

function scanMdLinks(file: string, label: string): void {
    const text = fs.readFileSync(file, 'utf8');
    const seen = new Set<string>();
    for (const m of text.matchAll(MD_LINK_RE)) {
        const target = m[1];
        if (seen.has(target)) continue;
        seen.add(target);
        if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // http:, mailto: 등 외부 스킴
        const resolved = target.startsWith('/')
            ? path.join(root, target)
            : path.resolve(path.dirname(file), target);
        if (!fs.existsSync(resolved)) {
            errors.push(`깨진 md 링크: ${target}  (${label})`);
        }
    }
}

function checkDoc(file: string): void {
    if (!fs.existsSync(file)) return;
    const label = path.relative(root, file);
    scanRefs(file, label);
    scanMdLinks(file, label);
}

function walkMd(dir: string): void {
    if (!fs.existsSync(dir)) return;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
        if (d.name.startsWith('_')) continue; // _archive 등 의도적으로 묵힌 문서는 검사 제외
        const p = path.join(dir, d.name);
        if (d.isDirectory()) walkMd(p);
        else if (d.name.endsWith('.md')) checkDoc(p);
    }
}

walkMd(SKILLS_DIR);
walkMd(RULES_DIR);
walkMd(WORKFLOWS_DIR);
walkMd(DECISIONS_DIR);
checkDoc(AGENTS_MD);
checkDoc(CLAUDE_MD);
checkDoc(AGENTS_SHARED_MD);
checkDoc(README_MD);
for (const f of ROOT_OPS_MDS) checkDoc(f);

// ── 리포트 ────────────────────────────────────────────────────────────────
console.log(`🔍 에이전트 문서 동기화 검사 — 활성 스킬 ${activeSkills.length}개, 표 참조 ${referenced.size}개\n`);

if (fixed.length > 0) {
    console.log(`🛠  Claude Code 스킬 래퍼 ${fixed.length}건 정리:`);
    for (const f of fixed) console.log(`   - ${f}`);
    console.log('');
}

if (warnings.length > 0) {
    console.warn(`⚠️  죽은 파일 참조 ${warnings.length}건 (경고, 실패 아님):`);
    for (const w of warnings) console.warn(`   - ${w}`);
    console.warn('');
}

if (errors.length > 0) {
    console.error(`❌ 동기화 오류 ${errors.length}건:`);
    for (const e of errors) console.error(`   - ${e}`);
    console.error('\n에이전트 골격이 코드와 어긋났습니다. 위 항목을 맞춰주세요.\n');
    process.exit(1);
}

console.log('✅ 에이전트 문서/스킬이 동기화되어 있습니다.\n');
process.exit(0);
