import { maskEmail, maskName, maskPhone } from "../utils/maskPii";

describe("maskPhone", () => {
    it("하이픈이 있는 번호를 앞 3자리와 뒤 2자리만 남기고 가린다", () => {
        expect(maskPhone("010-1234-5678")).toBe("010****78");
    });

    it("하이픈이 없는 번호도 동일하게 처리한다", () => {
        expect(maskPhone("01012345678")).toBe("010****78");
    });

    it("공백·괄호 등 숫자가 아닌 문자를 제거한 뒤 마스킹한다", () => {
        expect(maskPhone("(010) 1234 5678")).toBe("010****78");
    });

    it("7자리 미만이면 전체를 가린다", () => {
        expect(maskPhone("12345")).toBe("***");
        expect(maskPhone("")).toBe("***");
    });

    it("원본 번호가 결과에 남지 않는다", () => {
        expect(maskPhone("010-1234-5678")).not.toContain("1234");
    });
});

describe("maskEmail", () => {
    it("로컬 파트 앞 2글자만 남기고 도메인은 유지한다", () => {
        expect(maskEmail("jwblue@sasw.or.kr")).toBe("jw***@sasw.or.kr");
    });

    it("로컬 파트 길이를 노출하지 않는다 (마스킹 길이 고정)", () => {
        expect(maskEmail("ab@x.com")).toBe("ab***@x.com");
        expect(maskEmail("abcdefghijklmnop@x.com")).toBe("ab***@x.com");
    });

    it("@ 가 여러 개면 마지막 @ 를 도메인 구분자로 본다", () => {
        expect(maskEmail("a@b@example.com")).toBe("a@***@example.com");
    });

    it("이메일 형식이 아니면 전체를 가린다", () => {
        expect(maskEmail("이메일없음")).toBe("***");
        expect(maskEmail("@nolocal.com")).toBe("***");
        expect(maskEmail("nodomain@")).toBe("***");
        expect(maskEmail("")).toBe("***");
    });
});

describe("maskName", () => {
    it("3글자 이름은 가운데를 가린다", () => {
        expect(maskName("김종원")).toBe("김*원");
    });

    it("2글자 이름은 끝 글자를 가린다", () => {
        expect(maskName("김민")).toBe("김*");
    });

    it("4글자 이상도 처음과 끝만 남긴다", () => {
        expect(maskName("남궁민수")).toBe("남**수");
    });

    it("1글자 이하는 전체를 가린다", () => {
        expect(maskName("김")).toBe("*");
        expect(maskName("")).toBe("*");
    });

    it("앞뒤 공백은 제거한 뒤 마스킹한다", () => {
        expect(maskName("  김종원  ")).toBe("김*원");
    });
});
