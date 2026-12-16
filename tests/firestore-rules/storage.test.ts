/**
 * Storage rules 테스트.
 *
 * 이 테스트가 생기기 전에는 storage.rules 가 바뀌어도 CI 가 Firestore 스위트만 돌리고
 * 통과를 표시했다 — Storage 규칙은 사실상 검증 없이 나갔다. (통합돌봄 앱 storage.test.ts 에서 이식)
 *
 * 고정하는 보장:
 *  - organizations/** (고유번호증 = OCR 심사 근거)는 직원·관리자·superAdmin·신청자·로그인 사용자·비로그인
 *    누구도 클라이언트에서 쓰거나 지울 수 없다 — submitOrgApplication(Admin SDK)만 쓴다.
 *  - 규칙 기반 읽기는 superAdmin·해당 기관 admin 만.
 *  - 클레임이 없는 사용자도 규칙 평가가 예외 없이 거부로 끝난다(token.get 헬퍼).
 */
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  ADMIN_A,
  ADMIN_B,
  EMP_A,
  EMP_B,
  ORG_A,
  SUPER,
  anon,
  authed,
  createStorageTestEnv,
} from './setup';

let env: RulesTestEnvironment;

const bytes = (n = 1024) => new Uint8Array(n);
const CERT = `organizations/${ORG_A}/uniqueNumberImage.jpg`;

type Ctx = ReturnType<typeof authed>;

/** compat UploadTask 는 thenable 이라 assert* 에 넘기려면 Promise 로 감싼다. */
const put = (ctx: Ctx, path: string, data: Uint8Array, contentType: string) =>
  Promise.resolve(ctx.storage().ref(path).put(data, { contentType }));

const seedFile = async (path: string) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.storage().ref(path).put(bytes(), { contentType: 'image/jpeg' });
  });
};

beforeAll(async () => {
  env = await createStorageTestEnv();
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearStorage();
});

describe('storage — organizations/{orgId}/** (고유번호증: 서버 전용)', () => {
  // 직원이 OCR 심사 근거인 고유번호증을 덮어쓸 수 있던 구멍
  it('employee CANNOT overwrite the org certificate', async () => {
    await seedFile(CERT);
    await assertFails(put(authed(env, EMP_A.uid, EMP_A.claims), CERT, bytes(), 'image/jpeg'));
  });

  it('org admin and superAdmin CANNOT write either (Admin SDK only)', async () => {
    await assertFails(put(authed(env, ADMIN_A.uid, ADMIN_A.claims), CERT, bytes(), 'image/jpeg'));
    await assertFails(put(authed(env, SUPER.uid, SUPER.claims), CERT, bytes(), 'image/jpeg'));
  });

  // 위조 기관 문서(applicantUid=본인)로 organizations/{위조ID}/ 아래 파일을 호스팅하던 경로.
  // 신청자 fallback 자체를 지웠으므로, 클레임 없는 로그인 사용자는 어떤 기관 경로에도 쓸 수 없다.
  it('signed-in user without claims (자칭 신청자) CANNOT upload under any org path', async () => {
    const user = authed(env, 'user-x', {});
    await assertFails(put(user, 'organizations/forged-org/uniqueNumberImage.jpg', bytes(), 'image/jpeg'));
    await assertFails(put(user, 'organizations/forged-org/hosted.pdf', bytes(), 'application/pdf'));
  });

  it('anonymous user CANNOT upload', async () => {
    await assertFails(put(anon(env), CERT, bytes(), 'image/jpeg'));
  });

  it('other-org members CANNOT write', async () => {
    await assertFails(put(authed(env, EMP_B.uid, EMP_B.claims), CERT, bytes(), 'image/jpeg'));
    await assertFails(put(authed(env, ADMIN_B.uid, ADMIN_B.claims), CERT, bytes(), 'image/jpeg'));
  });

  it('nobody can host arbitrary files under an org path', async () => {
    const emp = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(put(emp, `organizations/${ORG_A}/evil.html`, bytes(), 'text/html'));
    await assertFails(put(emp, `organizations/${ORG_A}/a/b/c.png`, bytes(), 'image/png'));
  });

  it('delete is denied for everyone except the server', async () => {
    await seedFile(CERT);
    for (const who of [EMP_A, ADMIN_A, SUPER]) {
      const ctx = authed(env, who.uid, who.claims);
      await assertFails(Promise.resolve(ctx.storage().ref(CERT).delete()));
    }
  });

  it('superAdmin and own-org admin can read; employee, other-org admin, claimless and anonymous cannot', async () => {
    await seedFile(CERT);
    const read = (ctx: Ctx) => Promise.resolve(ctx.storage().ref(CERT).getMetadata());
    await assertSucceeds(read(authed(env, SUPER.uid, SUPER.claims)));
    await assertSucceeds(read(authed(env, ADMIN_A.uid, ADMIN_A.claims)));
    await assertFails(read(authed(env, EMP_A.uid, EMP_A.claims)));
    await assertFails(read(authed(env, ADMIN_B.uid, ADMIN_B.claims)));
    await assertFails(read(authed(env, 'user-x', {})));
    await assertFails(read(anon(env)));
  });
});

// 헬퍼를 token.get 으로 바꾼 뒤에도 피드백 첨부(FeedbackForm) 기존 동작이 그대로인지 확인한다.
describe('storage — feedbacks/{uid}/{fileName}', () => {
  const path = (uid: string) => `feedbacks/${uid}/1727000000000_0.jpg`;

  it('user can upload a feedback image to own folder', async () => {
    await assertSucceeds(put(authed(env, EMP_A.uid, EMP_A.claims), path(EMP_A.uid), bytes(), 'image/jpeg'));
  });

  it('user CANNOT upload into another user folder', async () => {
    await assertFails(put(authed(env, EMP_B.uid, EMP_B.claims), path(EMP_A.uid), bytes(), 'image/jpeg'));
  });

  it('기관 관리자도 자기 폴더에 올릴 수 있다', async () => {
    await assertSucceeds(put(authed(env, ADMIN_A.uid, ADMIN_A.claims), path(ADMIN_A.uid), bytes(), 'image/png'));
  });

  it('기관 소속이 아닌 구글 계정(클레임 없음)은 올릴 수 없다 (2026-12 보안 점검)', async () => {
    await assertFails(put(authed(env, 'user-x', {}), path('user-x'), bytes(), 'image/jpeg'));
  });

  it('화면이 쓰는 파일 이름 형식이 아니면 올릴 수 없다', async () => {
    const emp = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(put(emp, `feedbacks/${EMP_A.uid}/movie.jpg`, bytes(), 'image/jpeg'));
    await assertFails(put(emp, `feedbacks/${EMP_A.uid}/1727000000000_7.jpg`, bytes(), 'image/jpeg'));
    await assertFails(put(emp, `feedbacks/${EMP_A.uid}/1727000000000_0.png`, bytes(), 'image/png'));
  });

  it('이미지가 아니거나(svg 포함) 5MB 이상이면 올릴 수 없다', async () => {
    const emp = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(put(emp, path(EMP_A.uid), bytes(), 'image/svg+xml'));
    await assertFails(put(emp, path(EMP_A.uid), bytes(), 'application/pdf'));
    await assertFails(put(emp, path(EMP_A.uid), bytes(5 * 1024 * 1024), 'image/jpeg'));
  });

  it('이미 있는 파일은 덮어쓸 수 없다', async () => {
    await seedFile(path(EMP_A.uid));
    await assertFails(put(authed(env, EMP_A.uid, EMP_A.claims), path(EMP_A.uid), bytes(), 'image/jpeg'));
  });

  it('OCR 신고 경로에는 아무도 올릴 수 없다', async () => {
    await assertFails(
      put(authed(env, EMP_A.uid, EMP_A.claims), `feedbacks/ocr-report/${EMP_A.uid}/1727000000000_0.jpg`, bytes(), 'image/jpeg')
    );
  });

  it('only the owner and superAdmin can read', async () => {
    await seedFile(path(EMP_A.uid));
    const read = (ctx: Ctx) => Promise.resolve(ctx.storage().ref(path(EMP_A.uid)).getMetadata());
    await assertSucceeds(read(authed(env, EMP_A.uid, EMP_A.claims)));
    await assertSucceeds(read(authed(env, SUPER.uid, SUPER.claims)));
    await assertFails(read(authed(env, EMP_B.uid, EMP_B.claims)));
  });
});
