// Production builds get NEXT_PUBLIC_PAYMENT_PROVIDER unset → "none": no
// checkout, and the payment routes refuse before touching Toss or the DB.
// (vitest.config.ts sets "toss" for the payment suites; this file flips it.)
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resolvePaymentProvider } from "../app/lib/paymentProvider";
import { PAYMENT_NOT_AVAILABLE } from "../app/lib/paymentCodes";

describe("resolvePaymentProvider", () => {
  it("is 'none' unless explicitly 'toss' or 'portone_test'", () => {
    for (const v of ["", "none", "TOSS", "kakaopay", "portone", "PORTONE_TEST"]) expect(resolvePaymentProvider(v)).toBe("none");
    expect(resolvePaymentProvider("toss")).toBe("toss");
    expect(resolvePaymentProvider("portone_test")).toBe("portone_test");
  });
});

describe.each([undefined, "portone_test"])("payment routes with provider %s", (provider) => {
  let saved: string | undefined;
  beforeEach(() => {
    saved = process.env.NEXT_PUBLIC_PAYMENT_PROVIDER;
    if (provider) process.env.NEXT_PUBLIC_PAYMENT_PROVIDER = provider;
    else delete process.env.NEXT_PUBLIC_PAYMENT_PROVIDER;
  });
  afterEach(() => { process.env.NEXT_PUBLIC_PAYMENT_PROVIDER = saved; });

  const post = (url: string) => new NextRequest(url, { method: "POST", body: JSON.stringify({}) });

  it("/api/payment/confirm refuses with PAYMENT_NOT_AVAILABLE", async () => {
    const { POST } = await import("../app/api/payment/confirm/route");
    const res = await POST(post("http://localhost/api/payment/confirm"));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe(PAYMENT_NOT_AVAILABLE);
  });
  it("/api/payment/recheck refuses with PAYMENT_NOT_AVAILABLE", async () => {
    const { POST } = await import("../app/api/payment/recheck/route");
    const res = await POST(post("http://localhost/api/payment/recheck"));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe(PAYMENT_NOT_AVAILABLE);
  });
});

describe("checkout page", () => {
  it("with no provider the pay button only shows a notice; the Toss SDK stays gated; names no gateway", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "app", "payment", "page.tsx"), "utf8");
    const gate = src.indexOf("if (!PAYMENTS_OPEN) {");
    expect(gate).toBeGreaterThan(-1);
    expect(src.slice(gate, gate + 120)).toContain("setNotConnected(true);");
    expect(gate).toBeLessThan(src.indexOf("@tosspayments/tosspayments-sdk"));
    expect(src).toContain("결제 연동 준비 중입니다.");
    expect(src).toContain("결제 수단 준비 중");
    expect(src.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")).not.toMatch(/토스페이먼츠/);
  });

  it("portone_test only opens the test channel's 가상계좌 window and says no order is made", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "app", "payment", "page.tsx"), "utf8");
    const gate = src.indexOf("if (!PAYMENTS_OPEN) {");
    const call = src.indexOf("await payWithPortoneTest(win);");
    expect(gate).toBeGreaterThan(-1);
    expect(call).toBeGreaterThan(gate);
    expect(call).toBeLessThan(src.indexOf("@tosspayments/tosspayments-sdk"));
    expect(src).toContain('payMethod: "VIRTUAL_ACCOUNT"');
    expect(src).toContain("PORTONE_TEST_CHANNEL_KEY");
    expect(src).toContain("주문은 생성되지 않습니다");
  });
});
