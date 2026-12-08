/**
 * anonymizeDeletedAuthUsers — Auth 계정이 지워진 사용자의 문서를 매일 익명화한다.
 *
 * 예전에는 1세대 Auth 트리거 `onUserDelete`(firebase-functions/v1 `auth.user().onDelete`)가
 * 계정 삭제 즉시 이 일을 했다. 그런데 1세대 함수는 Node 24 런타임을 지원하지 않고,
 * 2세대에는 "계정 삭제" 이벤트가 없다. 그래서 런타임을 Node 24 로 올리면서(2026-12)
 * 트리거를 이 대조 스케줄러로 바꿨다. 계정 삭제 후 익명화까지 최대 하루가 걸린다.
 *
 * 앱에는 Auth 계정을 지우는 경로가 없다 — 삭제는 Firebase 콘솔이나 관리 스크립트에서만 일어난다.
 *
 * 동작: 아직 익명화되지 않은(`deletedAt` 없음) users 문서의 uid 를 Auth 에 100개씩 대조하고,
 * Auth 에 없는 uid 만 익명화한다(utils/anonymizeDeletedUser).
 *
 * 안전장치: Auth 에 없는 계정이 대상의 절반을 넘고 10건을 넘으면 아무것도 바꾸지 않고 ERROR 로
 * 멈춘다. 잘못된 프로젝트·자격 증명으로 대조해 정상 사용자를 한꺼번에 지우는 사고를 막는다.
 * 실제로 그만큼 지운 경우라면 로그를 확인한 뒤 수동으로 처리한다.
 *
 * 멱등: 익명화된 문서에는 deletedAt 이 생겨 다음 실행부터 대상에서 빠진다(retryCount 0).
 * 읽기 비용: users 컬렉션 전체를 하루 한 번 읽는다. 사용자 수가 작아(기관 직원) 무시할 만하다.
 */
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { log } from "../utils/helpers";
import { anonymizeDeletedUser } from "../utils/anonymizeDeletedUser";

/** Auth getUsers 한 번에 넣을 수 있는 최대 식별자 수. */
const AUTH_BATCH = 100;
/** 이 비율과 건수를 둘 다 넘으면 이상 상황으로 보고 멈춘다. */
const MAX_MISSING_RATIO = 0.5;
const MAX_MISSING_COUNT = 10;

export async function runAnonymizeDeletedAuthUsers(): Promise<void> {
    try {
        const snap = await getFirestore().collection("users").get();
        const candidates = snap.docs.filter((doc) => !doc.get("deletedAt")).map((doc) => doc.id);

        if (candidates.length === 0) {
            log("INFO", "anonymizeDeletedAuthUsers", "대조할 사용자 없음");
            return;
        }

        const missing: string[] = [];
        for (let i = 0; i < candidates.length; i += AUTH_BATCH) {
            const batch = candidates.slice(i, i + AUTH_BATCH).map((uid) => ({ uid }));
            const result = await getAuth().getUsers(batch);
            for (const id of result.notFound) {
                if ("uid" in id) missing.push(id.uid);
            }
        }

        if (missing.length === 0) {
            log("INFO", "anonymizeDeletedAuthUsers", `대조 완료: 대상 ${candidates.length}건, 삭제된 계정 없음`);
            return;
        }

        if (missing.length > MAX_MISSING_COUNT && missing.length / candidates.length > MAX_MISSING_RATIO) {
            log("ERROR", "anonymizeDeletedAuthUsers",
                "Auth 에 없는 계정이 비정상적으로 많아 익명화를 멈췄다 — 프로젝트·자격 증명을 확인할 것", {
                    candidates: candidates.length,
                    missing: missing.length,
                });
            return;
        }

        let anonymized = 0;
        let failed = 0;
        // 한 건이 실패해도 나머지는 계속 처리한다. 실패 건은 deletedAt 이 없으니 다음 실행이 다시 잡는다.
        const results = await Promise.allSettled(missing.map((uid) => anonymizeDeletedUser(uid)));
        results.forEach((result, index) => {
            if (result.status === "rejected") {
                failed++;
                log("ERROR", "anonymizeDeletedAuthUsers", "익명화 실패", {
                    uid: missing[index],
                    error: String(result.reason),
                });
                return;
            }
            if (result.value === "anonymized") {
                anonymized++;
                log("INFO", "anonymizeDeletedAuthUsers", "삭제된 계정의 사용자 문서를 익명화했다", { uid: missing[index] });
            }
        });

        log(failed > 0 ? "WARNING" : "INFO", "anonymizeDeletedAuthUsers",
            `대조 완료: 대상 ${candidates.length}건 (익명화 ${anonymized}, 실패 ${failed})`);
    } catch (err: unknown) {
        // 스케줄러는 throw 하지 않는다(cloud-functions.md §4). 다음 실행이 같은 대상을 다시 잡는다.
        log("ERROR", "anonymizeDeletedAuthUsers", "대조 실패", { error: (err as Error).message });
    }
}

export const anonymizeDeletedAuthUsers = onSchedule(
    {
        schedule: "40 3 * * *", // 매일 03:40 KST (timeZone 이 Asia/Seoul 이므로 KST 기준)
        timeZone: "Asia/Seoul",
        retryCount: 0,
    },
    async function () {
        await runAnonymizeDeletedAuthUsers();
    },
);
