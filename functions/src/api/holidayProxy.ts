/**
 * holidayProxy — 공공데이터 포털 공휴일 API 프록시
 */
import { defineString } from "firebase-functions/params";
import { createAuthenticatedProxy } from "../utils/createAuthenticatedProxy";
import { fetchWithRetry } from "../utils/fetchWithRetry";
import { log } from "../utils/helpers";

const HOLIDAY_API_KEY = defineString("HOLIDAY_API_KEY");

export const holidayProxy = createAuthenticatedProxy("holidayProxy", async (req, res) => {
    const { solYear, numOfRows = 50 } = req.query;

    if (!solYear) {
        res.status(400).json({ error: "solYear is required" });
        return;
    }

    const apiKey = HOLIDAY_API_KEY.value();
    const url =
        `https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo` +
        `?serviceKey=${apiKey}&solYear=${solYear}&numOfRows=${numOfRows}&_type=json`;

    const response = await fetchWithRetry(url, {
        timeoutMs: 5000,
        retries: 2, // 2번 추가 재시도 (총 3번)
    });
    const data = await response.json();

    log("INFO", "holidayProxy", `공휴일 조회 완료: ${solYear}년`);
    res.status(200).json(data);
});
