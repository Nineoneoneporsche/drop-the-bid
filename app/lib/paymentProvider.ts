// Which payment gateway the site takes payments through. Toss Payments
// declined the merchant application (2026-11: it only onboards fixed-product,
// fixed-price sales), so the default is "none": /payment's 결제하기 button
// works up to the click and then only shows a "결제 연동 준비 중" notice (no
// SDK, no charge), and /api/payment/confirm + /recheck approve and look up
// nothing. The Toss integration stays in the codebase, reachable only with
// NEXT_PUBLIC_PAYMENT_PROVIDER=toss (local rehearsal, or a future contract).
//
// "portone_test" (2026-12, KG이니시스 review): 결제하기 opens the Inicis
// 가상계좌 window through PortOne's TEST channel (lib/portoneTest.ts). Test
// payments move no money, so nothing is confirmed server-side and no order
// is created — the confirm/recheck routes still refuse exactly as with
// "none". Live payments will need their own provider value plus webhook
// verification; this one never becomes live.
//
// NEXT_PUBLIC_* is inlined at build time on the client, so the literal
// process.env.NEXT_PUBLIC_PAYMENT_PROVIDER below must stay spelled out.
export type PaymentProvider = "toss" | "portone_test" | "none";

export function resolvePaymentProvider(
  value: string | undefined = process.env.NEXT_PUBLIC_PAYMENT_PROVIDER,
): PaymentProvider {
  return value === "toss" || value === "portone_test" ? value : "none";
}
