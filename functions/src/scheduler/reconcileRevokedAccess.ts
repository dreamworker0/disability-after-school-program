/**
 * reconcileRevokedAccess — '차단됐다고 표시된 계정'이 실제로 잠겨 있는지 매일 확인한다.
 *
 * 회수의 정본은 `users.status` 다(disabled·resigned). 실제 차단은 세 가지가 함께 이뤄져야 한다:
 * claims 초기화 + refresh token 폐기 + Auth 계정 disable.
 *
 * 평상시에는 두 경로가 이를 보장한다 — `disableUser` 콜러블(빠른 경로)과 `setCustomClaims`
 * 트리거(상태 쓰기 시 회수). 그런데 둘 다 **쓰기가 일어나야** 동작한다. 그래서 다음 구멍이 남는다:
 *
 *  - 두 경로 이전에 생긴 계정 — status 만 바뀌고 실제 회수가 없던 시절의 잔재. 그 문서에
 *    다시 쓰기가 일어나지 않으면 영원히 살아 있다.
 *  - 트리거가 일시적 장애로 실패한 건 — 트리거는 재시도하지 않는다(cloud-functions.md §4).
 *
 * 화면에는 '차단됨'으로 보이는데 실제로는 접근이 열려 있는 상태라 **아무도 눈치채지 못한다.**
 * 그래서 사람의 확인에 기대지 않고 하루 한 번 서버가 스스로 대조해 메운다.
 *
 * 멱등: 이미 잠긴 계정은 Auth 호출 없이 건너뛰므로 재실행해도 같은 결과다(retryCount 0).
 * 읽기 비용: 대상이 disabled·resigned 사용자로 한정돼 전체 사용자 수와 무관하게 작다.
 *
 * (주간활동 앱에서 이식. 그쪽은 nightlyMaintenance 러너 안의 작업이지만, 이 앱에는 러너가 없어
 *  독립 스케줄 함수로 둔다. 배포 직후 첫 실행이 기존 '퇴사·비활성인데 계정이 살아 있는' 잔재를 정리한다.)
 */
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { log } from "../utils/helpers";
import { ensureAccessRevoked } from "../utils/authRevocation";

/** 회수돼 있어야 할 재직 상태 — 'on_leave'(휴직)는 로그인 가능 상태라 제외한다. */
const REVOKED_STATUSES = ["disabled", "resigned"] as const;

export async function runReconcileRevokedAccess(): Promise<void> {
        const db = getFirestore();

        try {
            const snap = await db
                .collection("users")
                .where("status", "in", [...REVOKED_STATUSES])
                .get();

            if (snap.empty) {
                log("INFO", "reconcileRevokedAccess", "회수 상태 사용자 없음 — 대조할 대상이 없다");
                return;
            }

            let revoked = 0;
            let alreadyRevoked = 0;
            let noAuthUser = 0;
            let failed = 0;

            // 한 건이 실패해도 나머지는 계속 처리한다 — 한 계정 때문에 나머지가 열린 채로 남으면 안 된다.
            const results = await Promise.allSettled(
                snap.docs.map((doc) => ensureAccessRevoked(doc.id)),
            );

            results.forEach((result, index) => {
                if (result.status === "rejected") {
                    failed++;
                    log("ERROR", "reconcileRevokedAccess", "계정 회수 실패", {
                        uid: snap.docs[index].id,
                        error: String(result.reason),
                    });
                    return;
                }
                if (result.value === "revoked") {
                    revoked++;
                    // 이건 정상이 아니다 — 차단됐어야 할 계정이 살아 있었다는 뜻이라 uid 를 남긴다.
                    log("WARNING", "reconcileRevokedAccess", "차단 표시 계정이 살아 있어 회수했다", {
                        uid: snap.docs[index].id,
                        status: snap.docs[index].get("status"),
                    });
                } else if (result.value === "already-revoked") {
                    alreadyRevoked++;
                } else {
                    noAuthUser++;
                }
            });

            log(
                revoked > 0 || failed > 0 ? "WARNING" : "INFO",
                "reconcileRevokedAccess",
                `대조 완료: 대상 ${snap.size}건 (신규 회수 ${revoked}, 이미 회수 ${alreadyRevoked}, `
                + `Auth 계정 없음 ${noAuthUser}, 실패 ${failed})`,
            );
        } catch (err: unknown) {
            // 스케줄러는 throw 하지 않는다(cloud-functions.md §4). 다음 실행이 같은 대상을 다시 잡는다.
            log("ERROR", "reconcileRevokedAccess", "대조 실패", {
                error: (err as Error).message,
            });
        }
}

export const reconcileRevokedAccess = onSchedule(
    {
        schedule: "20 3 * * *", // 매일 03:20 KST (timeZone 이 Asia/Seoul 이므로 KST 기준)
        timeZone: "Asia/Seoul",
        retryCount: 0,
    },
    async function () {
        await runReconcileRevokedAccess();
    },
);
