/**
 * 연속 결석 일괄 등록/되돌리기 E2E — 에뮬레이터.
 *
 * 관리자 활동기록 화면(?month=2026-03 고정)에서 '연속 결석 등록' 모달로 기간 결석을 등록하고,
 * 실제로 Firestore(activityRecords)에 어떤 문서가 쓰였는지 에뮬레이터 REST 로 직접 확인한다.
 *
 * 기간 2026-03-05(목) ~ 2026-03-11(수), 7일:
 *  - 3/7(토)·3/8(일): 주말 — 설정 이력이 없으면 주말 제외가 기본값
 *  - 3/10(화): 기관 커스텀 휴일(시드) — 공휴일은 설정과 무관하게 항상 제외
 *  - 3/6(금): 기존 completed 실적(시드) — 건너뜀
 *  → 결석이 쓰여야 하는 날: 3/5·3/9·3/11. 날마다 기본 계획틀 슬롯 6개에 hidden + '기타' 슬롯 absent 1건.
 *
 * 이어서 '되돌리기' 탭으로 같은 기간을 지우면 **일괄 등록 표식이 있는** hidden/absent 만 지워지고,
 * 기존 실적과 표식 없는 기록(같은 날 관리자가 숨긴 계획 칸)은 남아야 한다. 삭제 전 확인 창에서 건수를 보여 준다.
 *
 * 전용 이용자·반편성·휴일·기존 실적은 beforeAll/afterAll 에서 별도 tsx 프로세스로 만들고 정리한다.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gotoWithRetry, signInAs } from './helpers';
import { E2E_PROJECT_ID, E2E_USERS, FIRESTORE_EMULATOR_HOST, ORG_ID } from './constants';
import { BA_BENEFICIARY, BA_EXISTING_RECORD, BA_MANUAL_HIDDEN, BA_YEAR_MONTH } from './bulk-absence.fixtures';

const START = '2026-03-05';
const END = '2026-03-11';
const REASON = '병원입원';
const ABSENT_DATES = ['2026-03-05', '2026-03-09', '2026-03-11'];
// 기관 기본 계획틀이 없을 때의 슬롯(REQUIRED_SLOTS, src/lib/activityRecordManagerSelectors.ts)
const TEMPLATE_SLOTS = ['오전송영', '오전', '점심', '오후1', '오후2', '오후송영'];

// firebase-admin 을 playwright 로더에서 import 하면 gaxios→uuid(ESM override) 링킹이 깨지므로,
// 시드/정리는 별도 tsx 프로세스로 실행한다.
function runAdminScript(fileName: string) {
    const script = fileURLToPath(new URL(`./${fileName}`, import.meta.url));
    execFileSync('npx', ['tsx', script], { stdio: 'inherit', shell: true });
}

type FsValue = { stringValue?: string; booleanValue?: boolean; integerValue?: string; timestampValue?: string; nullValue?: null };
type StoredRecord = Record<string, string | boolean | number | null> & { id: string };

/**
 * 이 이용자의 activityRecords 를 에뮬레이터 REST 로 읽는다.
 * 'Bearer owner' 는 에뮬레이터 전용 관리자 토큰이라 rules 를 우회한다 — 앱이 아니라
 * 저장소에 실제로 무엇이 남았는지를 보려는 것이다.
 */
async function readRecordsOfBeneficiary(): Promise<StoredRecord[]> {
    const url = `http://${FIRESTORE_EMULATOR_HOST}/v1/projects/${E2E_PROJECT_ID}/databases/(default)/documents:runQuery`;
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
        body: JSON.stringify({
            structuredQuery: {
                from: [{ collectionId: 'activityRecords' }],
                where: {
                    fieldFilter: {
                        field: { fieldPath: 'beneficiaryId' },
                        op: 'EQUAL',
                        value: { stringValue: BA_BENEFICIARY.id },
                    },
                },
            },
        }),
    });
    if (!res.ok) throw new Error(`Firestore 에뮬레이터 조회 실패: HTTP ${res.status}`);
    const rows = (await res.json()) as { document?: { name: string; fields: Record<string, FsValue> } }[];
    return rows.filter(r => r.document).map(({ document }) => {
        const out: StoredRecord = { id: document!.name.split('/').pop()! };
        for (const [k, v] of Object.entries(document!.fields)) {
            if (v.stringValue !== undefined) out[k] = v.stringValue;
            else if (v.booleanValue !== undefined) out[k] = v.booleanValue;
            else if (v.integerValue !== undefined) out[k] = Number(v.integerValue);
            else if (v.timestampValue !== undefined) out[k] = v.timestampValue;
            else out[k] = null;
        }
        return out;
    });
}

/** 모달 오버레이(배경 + 본문). role=dialog 가 없어 헤딩으로 찾는다. */
function bulkAbsenceModal(page: Page): Locator {
    return page.locator('div.fixed.inset-0').filter({
        has: page.getByRole('heading', { name: '연속 결석 등록' }),
    });
}

async function openModal(page: Page): Promise<Locator> {
    await page.getByRole('button', { name: '연속 결석 등록' }).click();
    const modal = bulkAbsenceModal(page);
    await expect(modal).toBeVisible({ timeout: 10000 });
    return modal;
}

test.beforeAll(() => {
    runAdminScript('bulk-absence.setup.ts');
});

test.afterAll(() => {
    runAdminScript('bulk-absence.teardown.ts');
});

test('연속 결석 등록 — 주말·휴일·기존 기록을 건너뛰고 결석 기록을 쓰며, 되돌리기는 결석만 지운다', async ({ page }) => {
    await signInAs(page, 'admin');
    await gotoWithRetry(page, `/admin/activity-records?month=${BA_YEAR_MONTH}`);
    await expect(page.getByRole('heading', { name: '활동기록 관리' })).toBeVisible({ timeout: 20000 });

    await test.step('입력 단계: 대상일 미리보기', async () => {
        const modal = await openModal(page);

        // 이용인 목록은 그 달 반편성이 로드된 뒤에 채워진다 — selectOption 은 옵션이 생길 때까지 기다린다.
        await modal.getByLabel('이용인 선택').selectOption({ label: BA_BENEFICIARY.name });
        await modal.getByLabel('시작일').fill(START);
        await modal.getByLabel('종료일').fill(END);

        // 7일 중 주말 2일 + 기관 휴일 1일 제외 → 대상 4일, 그중 기존 실적 1일 건너뜀.
        // 기존 실적은 실시간 구독(records)으로 들어오므로 반영될 때까지 자동 재시도된다.
        await expect(modal.locator('p', { hasText: '중 등록 대상' })).toHaveText(
            /총 7일 중 등록 대상\s*4일\s*\(휴무일 3일 제외\)\s*·\s*기존 기록 1일 건너뜀/,
            { timeout: 15000 },
        );

        const next = modal.getByRole('button', { name: '다음', exact: true });
        await expect(next).toBeDisabled(); // 사유가 없으면 다음 단계로 못 간다
        await modal.getByRole('button', { name: REASON, exact: true }).click();
        await expect(modal.getByLabel('결석 사유')).toHaveValue(REASON);
        await next.click();
    });

    await test.step('확인 단계: 실제 결석 처리될 날짜와 건너뛰는 날짜', async () => {
        const modal = bulkAbsenceModal(page);
        await expect(modal.getByRole('heading', { name: '결석 등록 확인' })).toBeVisible();
        await expect(modal).toContainText(`3일을 '${REASON}'(으)로 결석 처리합니다.`);

        const targetChips = modal.locator('div', { has: page.getByText('대상 날짜:') }).last().locator('span.inline-flex');
        await expect(targetChips).toHaveText(['3/5(목)', '3/9(월)', '3/11(수)']);

        const skipChips = modal.locator('div', { has: page.getByText('기존 기록이 있어 건너뛰는 날짜:') }).last().locator('span.inline-flex');
        await expect(skipChips).toHaveText(['3/6(금)']);

        // 탭 '결석 등록'과 이름이 같아 DOM 순서상 뒤쪽(확인 단계 제출 버튼)을 고른다.
        await modal.getByRole('button', { name: '결석 등록', exact: true }).last().click();
        await expect(page.getByText('3일 결석 처리 완료 (1일은 기존 기록으로 건너뜀)')).toBeVisible({ timeout: 15000 });
        await expect(bulkAbsenceModal(page)).toHaveCount(0); // 성공 시 모달이 닫힌다
    });

    await test.step('Firestore: 대상일마다 hidden 슬롯 + 기타 absent 가 쓰였고 나머지 날은 그대로', async () => {
        const records = await readRecordsOfBeneficiary();

        // 기존 실적은 손대지 않았다
        const existing = records.find(r => r.id === BA_EXISTING_RECORD.id);
        expect(existing?.status).toBe('completed');

        // 같은 날 관리자가 숨긴 계획 칸도 그대로다
        expect(records.find(r => r.id === BA_MANUAL_HIDDEN.id)?.status).toBe('hidden');

        const created = records.filter(r => r.id !== BA_EXISTING_RECORD.id && r.id !== BA_MANUAL_HIDDEN.id);
        // 일괄 등록 문서는 모두 같은 표식을 갖고, 이용인·날짜·칸 고정 ID 로 쓰인다(동시 저장 중복 방지)
        const batchIds = new Set(created.map(r => r.bulkAbsenceBatchId));
        expect(batchIds.size).toBe(1);
        expect([...batchIds][0]).toEqual(expect.any(String));
        created.forEach(r => expect(r.id).toMatch(/^bulkabs_/));
        // 주말(3/7·3/8)·휴일(3/10)·기존 실적일(3/6)에는 아무것도 생기지 않는다
        expect([...new Set(created.map(r => r.date))].sort()).toEqual(ABSENT_DATES);
        expect(created).toHaveLength(ABSENT_DATES.length * (TEMPLATE_SLOTS.length + 1));

        for (const date of ABSENT_DATES) {
            const day = created.filter(r => r.date === date);

            const absent = day.filter(r => r.status === 'absent');
            expect(absent, `${date} absent 기록`).toHaveLength(1);
            expect(absent[0]).toMatchObject({
                orgId: ORG_ID,
                beneficiaryName: BA_BENEFICIARY.name,
                timeSlot: '기타',
                specialNote: REASON,
                activityNote: `(결) ${REASON}`,
                createdBy: E2E_USERS.admin.uid,
                paymentApproved: false,
            });
            // createdAt/updatedAt 은 serverTimestamp — 문자열이 아니라 타임스탬프로 저장돼야 한다
            expect(String(absent[0].createdAt)).toMatch(/^\d{4}-\d{2}-\d{2}T/);

            const hidden = day.filter(r => r.status === 'hidden');
            expect(hidden.map(r => r.timeSlot).sort(), `${date} hidden 슬롯`).toEqual([...TEMPLATE_SLOTS].sort());
            for (const h of hidden) {
                expect(h).toMatchObject({ orgId: ORG_ID, createdBy: E2E_USERS.admin.uid });
            }
        }
    });

    await test.step('같은 기간을 다시 등록하면 새로 쓸 날이 없다', async () => {
        // 실시간 구독이 방금 쓴 absent 를 반영하면 4일 모두 '기존 기록'으로 잡혀야 한다.
        const modal = await openModal(page);
        await modal.getByLabel('이용인 선택').selectOption({ label: BA_BENEFICIARY.name });
        await modal.getByLabel('시작일').fill(START);
        await modal.getByLabel('종료일').fill(END);
        await expect(modal.locator('p', { hasText: '중 등록 대상' })).toContainText('기존 기록 4일 건너뜀', { timeout: 15000 });
        await modal.getByRole('button', { name: '취소', exact: true }).click();
        await expect(bulkAbsenceModal(page)).toHaveCount(0);
    });

    await test.step('되돌리기: 확인 창에서 건수를 보이고, 일괄 등록한 결석만 지운다', async () => {
        const modal = await openModal(page);
        await modal.getByRole('button', { name: '되돌리기', exact: true }).click();
        await modal.getByLabel('이용인 선택').selectOption({ label: BA_BENEFICIARY.name });
        await modal.getByLabel('시작일').fill(START);
        await modal.getByLabel('종료일').fill(END);
        await modal.getByRole('button', { name: '결석 되돌리기' }).click();

        const deleted = ABSENT_DATES.length * (TEMPLATE_SLOTS.length + 1);
        // 삭제 전 확인 창 — 지울 건수와 남길(표식 없는) 건수를 알려 준다
        const confirmDialog = page.getByRole('dialog').filter({ hasText: `일괄 등록한 결석 기록 ${deleted}건을 삭제합니다.` });
        await expect(confirmDialog).toBeVisible({ timeout: 15000 });
        await expect(confirmDialog).toContainText('표식이 없는 결석·숨김 기록 1건');
        await confirmDialog.getByRole('button', { name: '삭제', exact: true }).click();

        await expect(page.getByText(`${deleted}건의 결석 기록이 되돌려졌습니다. (표식 없는 1건은 남김)`)).toBeVisible({ timeout: 15000 });

        const records = await readRecordsOfBeneficiary();
        expect(records.map(r => r.id).sort()).toEqual([BA_EXISTING_RECORD.id, BA_MANUAL_HIDDEN.id].sort());
        expect(records.find(r => r.id === BA_EXISTING_RECORD.id)?.status).toBe('completed');
        expect(records.find(r => r.id === BA_MANUAL_HIDDEN.id)?.status).toBe('hidden');
    });
});
