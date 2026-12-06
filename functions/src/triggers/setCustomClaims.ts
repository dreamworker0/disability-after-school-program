/**
 * setCustomClaims — 사용자 문서 변경 시 Custom Claims 자동 설정
 *
 * users/{uid} 문서가 생성/수정/삭제될 때 Firebase Auth Custom Claims를 동기화.
 * Claims에 role과 orgId를 저장하여 Firestore 보안 규칙에서 get() 호출 없이
 * 역할/기관 검증이 가능하도록 함.
 *
 * 동기화 판단은 utils/customClaims.ts 가 맡는다 — 문서 before/after 가 아니라
 * **실제 Auth 계정의 claims** 를 읽어 대조하므로, 어떤 이유로 어긋났든 users
 * 문서에 쓰기가 일어나는 시점에 스스로 복구된다.
 */
import { onDocumentWritten } from "firebase-functions/firestore";
import { isRevokedStatus, syncCustomClaims } from "../utils/customClaims";
import { ensureAccessRevoked } from "../utils/authRevocation";

export const setCustomClaims = onDocumentWritten(
    {
        document: "users/{uid}",
        region: "asia-northeast3",
    },
    async (event) => {
        const uid = event.params.uid;
        const after = event.data?.after?.data() ?? null;

        try {
            const result = await syncCustomClaims(uid, after);

            switch (result) {
            case "updated":
                console.log(`[CustomClaims] Claims 설정 완료: ${uid}`);
                break;
            case "cleared":
                console.log(`[CustomClaims] Claims 초기화: ${uid}`);
                break;
            case "no-auth-user":
                console.warn(`[CustomClaims] Auth 계정 없음, Claims 설정 스킵: ${uid}`);
                break;
            case "in-sync":
                // 이미 일치 — 로그 소음을 만들지 않는다.
                break;
            }

            // 회수 상태면 계정 잠금까지 서버가 책임진다.
            //
            // claims 초기화는 위 syncCustomClaims 가 이미 했지만, refresh token 폐기와 Auth 계정
            // disable 은 disableUser 콜러블만 하고 있었다. 그 호출이 실패하면(오프라인·App Check·
            // 함수 장애) 화면에는 '퇴사·차단됨'인데 계정은 살아 있는 상태가 남고, 관리자가
            // 눈치채고 다시 처리해 주기를 기다려야 했다. 상태 쓰기가 곧 회수가 되게 해서
            // 그 수동 복구 단계를 없앤다. (이미 잠긴 계정은 Auth 호출 없이 건너뛴다.)
            if (isRevokedStatus(after?.status)) {
                const revoked = await ensureAccessRevoked(uid);
                if (revoked === "revoked") {
                    console.warn(
                        `[CustomClaims] 회수 상태인데 계정이 살아 있어 잠갔다: ${uid}`,
                    );
                }
            }
        } catch (err: unknown) {
            // 트리거는 throw 하지 않는다(cloud-functions.md §4). 일시적 장애 재시도는
            // syncCustomClaims 안에서 끝났고, 여기까지 온 것은 복구 불가 상태다.
            // 어긋남은 다음 users 문서 쓰기 때 자동 복구되며, 즉시 복구가 필요하면
            // scripts/migrateCustomClaims.ts 로 전체 재동기화한다. 회수 상태(disabled·resigned)
            // 계정은 scheduler/reconcileRevokedAccess 가 매일 대조해 잠근다.
            console.error(`[CustomClaims] Claims 설정 실패: ${uid}`, err);
        }
    }
);
