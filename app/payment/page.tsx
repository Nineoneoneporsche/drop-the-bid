"use client";

import { useEffect, useRef, useState } from "react";
import { ProductThumb } from "../components/ProductImage";
import HomeButton from "../components/HomeButton";
import { supabase } from "../lib/supabase";
import { getServerNow } from "../lib/serverClock";
import { secondsUntilDeadline, WINNER_PAYMENT_WINDOW_SECONDS } from "../lib/paymentWindow";
import { hasOrderForAuctionWin } from "../lib/winOrder";
import { fetchMyCurrentWin, type ClientAuctionWin, type WinLookupClient } from "../lib/auctionWin";
import { missingShippingFields, shippingFromMetadata, SHIPPING_FIELD_LABELS, type ShippingInfo } from "../lib/shipping";
import { checkTossClientKey } from "../lib/tossEnv";
import { resolvePaymentProvider } from "../lib/paymentProvider";
import { isPortoneCancel, PORTONE_TEST_CHANNEL_KEY, PORTONE_TEST_STORE_ID, PORTONE_TEST_VA_VALID_HOURS } from "../lib/portoneTest";

// No built-in key (M4-A): without a well-formed NEXT_PUBLIC_TOSS_CLIENT_KEY
// the Toss SDK is never started (see handlePay()). NEXT_PUBLIC_* values are
// inlined at build time, so this is decided once per build. When the build
// exposes NEXT_PUBLIC_VERCEL_ENV the key's mode must match it too (live in
// production, test elsewhere); either way /api/payment/confirm re-checks
// both keys against VERCEL_ENV and approves nothing on a mismatch. The key
// itself is never shown or logged.
// "none" (default — no gateway contracted): no pay button, the Toss SDK is
// never loaded. See lib/paymentProvider.ts.
// "portone_test": the Inicis 가상계좌 test window via PortOne — no money
// moves and no order is created (see handlePay()).
const PROVIDER = resolvePaymentProvider();
const PAYMENTS_OPEN = PROVIDER !== "none";
const PORTONE_TEST = PROVIDER === "portone_test";

const TOSS_CLIENT = checkTossClientKey(process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY, process.env.NEXT_PUBLIC_VERCEL_ENV);

// Launch policy: one option — Toss's CARD 통합결제창, where the buyer
// picks a card or an easy-pay inside Toss's window. No per-provider buttons
// (requestPayment always sends method "CARD"), no transfer / virtual
// account.
const PAY_METHOD_LABEL = PORTONE_TEST ? "가상계좌 (무통장입금)" : "카드·간편결제";

function fmt(n: number) { return "₩" + n.toLocaleString("ko-KR"); }
function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export default function PaymentPage() {
  const [verifying, setVerifying]   = useState(true);
  const [notWinner, setNotWinner]   = useState(false);
  // This win already has an order (UX check only — the DB's one-active-
  // payment-per-win guard is what actually blocks a second payment).
  const [alreadyPaid, setAlreadyPaid] = useState(false);
  // This round's auction_wins row (M1): winId, price, product name and
  // payment deadline all come from it — never from game_state or the URL.
  const [win,       setWin]         = useState<ClientAuctionWin | null>(null);
  const PRICE = win?.winning_price ?? 0;
  const PRODUCT_NAME = win?.product_name ?? "";
  const [guestId,   setGuestId]     = useState("");
  const [email,     setEmail]       = useState("");
  const [profile,   setProfile]     = useState<ShippingInfo | null>(null);

  const [timeLeft, setTimeLeft] = useState(WINNER_PAYMENT_WINDOW_SECONDS);
  const [expired,  setExpired]  = useState(false);
  const [agreed,   setAgreed]   = useState(false);
  const [paying,   setPaying]   = useState(false);
  const [error,    setError]    = useState("");

  // Server-anchored — auction_wins.payment_deadline (written by
  // claim_winner()), never a client-side "when this page happened to load"
  // timestamp. This is what makes the countdown below survive a page
  // refresh instead of resetting back to the full window every time.
  const [deadlineMs, setDeadlineMs] = useState<number | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Verify winner from Supabase — the win comes from auction_wins, not the
  // URL: the current round's row (game_state.round_key), which RLS returns
  // only to its winner. Identity is the signed-in Supabase Auth user (same
  // identity /api/payment/confirm verifies server-side), not localStorage's
  // dtb_guest — which leaveGame() clears and another browser/device never
  // has — so a real winner can always get back here. This is a display
  // gate only; the confirm API re-reads the win (winner_id, price,
  // deadline) from auction_wins and re-checks shipping regardless.
  useEffect(() => {
    async function verify() {
      const { data: { session } } = await supabase.auth.getSession();
      const gId = session?.user && !session.user.is_anonymous ? session.user.id : "";

      if (!gId) { setNotWinner(true); setVerifying(false); return; }

      const current = await fetchMyCurrentWin(supabase as unknown as WinLookupClient);
      if (current.status !== "ok" || !(current.win.winning_price > 0)) {
        setNotWinner(true);
        setVerifying(false);
        return;
      }

      setGuestId(gId);
      setEmail(session!.user.email ?? "");
      setWin(current.win);
      setDeadlineMs(new Date(current.win.payment_deadline).getTime());

      if (await hasOrderForAuctionWin(gId, current.win)) {
        setAlreadyPaid(true);
        setVerifying(false);
        return;
      }

      // Shipping info from the same Auth session
      setProfile(shippingFromMetadata(session!.user.user_metadata));

      setVerifying(false);
    }
    verify();
  }, []);

  useEffect(() => {
    if (verifying || notWinner || deadlineMs == null) return;
    const tick = () => {
      const remaining = secondsUntilDeadline(deadlineMs, getServerNow());
      if (remaining <= 0) {
        setTimeLeft(0);
        setExpired(true);
        if (timerRef.current) clearInterval(timerRef.current);
      } else {
        setTimeLeft(remaining);
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    timerRef.current = t;
    return () => clearInterval(t);
  }, [verifying, notWinner, deadlineMs]);

  // UX gate only — /api/payment/confirm re-validates the same rule
  // server-side before Toss is contacted.
  const missingShipping = profile ? missingShippingFields(profile) : null;
  const shippingComplete = missingShipping !== null && missingShipping.length === 0;
  const canPay = agreed && !expired && !paying && !!win && PRICE > 0 && shippingComplete;
  // No gateway contracted yet ("none"): the pay button still works up to the
  // click (PG review checks that the flow reaches it), then says payment is
  // not connected yet. Nothing is charged and no order is created.
  const [notConnected, setNotConnected] = useState(false);
  // portone_test: the test 가상계좌 was issued (nothing to deposit, no order).
  const [testIssued, setTestIssued] = useState(false);

  async function handlePay() {
    if (!canPay || !win) return;
    setError("");
    if (!PAYMENTS_OPEN) {
      setNotConnected(true);
      return;
    }
    setPaying(true);

    if (PORTONE_TEST) {
      await payWithPortoneTest(win);
      return;
    }

    if (!TOSS_CLIENT.ok) {
      setPaying(false);
      setError("결제 시스템 설정 오류로 결제를 진행할 수 없습니다. 운영자에게 문의해주세요.");
      return;
    }

    try {
      const { loadTossPayments } = await import("@tosspayments/tosspayments-sdk");
      const tossPayments = await loadTossPayments(TOSS_CLIENT.clientKey);

      const customerKey = guestId || crypto.randomUUID();

      const payment = tossPayments.payment({ customerKey });
      const orderId = `DTB-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

      await payment.requestPayment({
        method: "CARD",
        amount: { currency: "KRW", value: PRICE },
        orderId,
        orderName: win.product_name,
        // winId rides along to /payment/success (Toss appends paymentKey/
        // orderId/amount to this URL) and is sent with the confirm request.
        successUrl: `${window.location.origin}/payment/success?winId=${encodeURIComponent(win.id)}`,
        failUrl:    `${window.location.origin}/payment/fail`,
      });
    } catch (e: unknown) {
      setPaying(false);
      // Closing the window is not an error. Anything else gets our own
      // text — the SDK's raw message is never shown.
      const code = e && typeof e === "object" ? (e as { code?: unknown }).code : undefined;
      const msg = e instanceof Error ? e.message : "";
      if (code === "USER_CANCEL" || code === "PAY_PROCESS_CANCELED" || msg.includes("취소")) return;
      setError("결제창을 열지 못했습니다. 잠시 후 다시 시도해주세요.");
    }
  }

  // KG이니시스 가상계좌 through PortOne's test channel. PC resolves the
  // promise; mobile leaves for /payment/portone-result via redirectUrl.
  async function payWithPortoneTest(w: ClientAuctionWin) {
    try {
      const PortOne = (await import("@portone/browser-sdk/v2")).default;
      const res = await PortOne.requestPayment({
        storeId: PORTONE_TEST_STORE_ID,
        channelKey: PORTONE_TEST_CHANNEL_KEY,
        paymentId: `DTB-TEST-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        orderName: w.product_name,
        totalAmount: PRICE,
        currency: "KRW",
        payMethod: "VIRTUAL_ACCOUNT",
        virtualAccount: { accountExpiry: { validHours: PORTONE_TEST_VA_VALID_HOURS } },
        customer: {
          fullName: profile?.recipientName || undefined,
          phoneNumber: profile?.phone.replace(/\D/g, "") || undefined,
          email: email || undefined,
        },
        redirectUrl: `${window.location.origin}/payment/portone-result`,
      });
      setPaying(false);
      if (!res) return; // redirected
      if (res.code != null) {
        if (!isPortoneCancel(res.code, res.message)) setError("결제창을 열지 못했습니다. 잠시 후 다시 시도해주세요.");
        return;
      }
      setTestIssued(true);
    } catch {
      setPaying(false);
      setError("결제창을 열지 못했습니다. 잠시 후 다시 시도해주세요.");
    }
  }

  if (verifying) {
    return (
      <main className="min-h-screen bg-[#0f0f0f] flex items-center justify-center">
        <div className="text-center">
          <svg className="animate-spin w-8 h-8 text-[#a855f7] mx-auto mb-4" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
          </svg>
          <p className="text-white/60 text-sm">구매 정보를 확인하고 있습니다...</p>
        </div>
      </main>
    );
  }

  if (alreadyPaid) {
    return (
      <main className="min-h-screen bg-[#0f0f0f] flex flex-col items-center justify-center px-4 text-center">
        <div className="w-16 h-16 rounded-full bg-[#a855f7]/15 border border-[#a855f7]/30 flex items-center justify-center mb-5">
          <svg viewBox="0 0 24 24" className="w-8 h-8 text-[#a855f7]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        <h1 className="text-lg font-extrabold text-white mb-2">이미 결제가 완료된 구매 건입니다.</h1>
        <p className="text-white/50 text-sm leading-relaxed mb-8">주문 내역은 마이페이지에서 확인할 수 있습니다.</p>
        <a href="/mypage" className="block w-full max-w-xs py-3.5 text-center text-white font-semibold text-base rounded-xl bid-btn-purple">주문 내역 보기</a>
      </main>
    );
  }

  if (notWinner) {
    return (
      <main className="min-h-screen bg-[#0f0f0f] flex flex-col items-center justify-center px-4 text-center">
        <div className="w-16 h-16 rounded-full bg-white/8 flex items-center justify-center mb-5">
          <span className="material-symbols-outlined text-white/40" style={{ fontSize: "32px" }}>block</span>
        </div>
        <h1 className="text-lg font-extrabold text-white mb-2">접근할 수 없습니다</h1>
        <p className="text-white/50 text-sm leading-relaxed mb-8">구매를 확정한 드랍의 결제 페이지에만<br/>접근할 수 있습니다.</p>
        <a href="/" className="text-[#a855f7] text-sm font-semibold">← 홈으로 돌아가기</a>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0f0f0f] flex flex-col max-w-md mx-auto">
      {/* Header */}
      <div className="bg-[#141414] px-4 pt-10 pb-4 border-b border-white/15 flex-shrink-0">
        <div className="mb-3"><HomeButton /></div>
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-lg font-extrabold text-white">결제하기</h1>
            <p className="text-white/65 text-xs mt-0.5">구매 상품을 확인하고 결제를 완료하세요.</p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wider text-white/60 mb-0.5">남은 시간</p>
            <p className={`font-extrabold text-2xl tabular-nums leading-none ${
              expired ? "text-white/45" : timeLeft < 60 ? "text-red-500" : "text-[#a855f7]"
            }`}>
              {fmtTime(timeLeft)}
            </p>
          </div>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto">
        {expired && (
          <div className="px-4 py-3 bg-red-500/10 border-b border-red-500/20">
            <p className="text-red-400 text-sm font-semibold text-center">결제 시간이 만료되었습니다.</p>
          </div>
        )}
        {error && (
          <div className="px-4 py-3 bg-red-500/10 border-b border-red-500/20">
            <p className="text-red-400 text-sm text-center">{error}</p>
          </div>
        )}

        {/* Product */}
        <div className="px-4 py-5 border-b border-white/15">
          <p className="text-xs uppercase tracking-[0.12em] text-white/60 font-medium mb-4">상품 정보</p>
          <div className="flex gap-4">
            <ProductThumb alt={PRODUCT_NAME} size={80} rounded="rounded-sm" />
            <div className="flex-1 min-w-0">
              <p className="text-white/70 text-base font-semibold leading-snug">{PRODUCT_NAME}</p>
              {win && <p className="text-white/55 text-xs mt-1">시작가 {fmt(win.start_price)}</p>}
              <p className="text-[#c084fc] font-extrabold text-2xl tabular-nums mt-1 leading-none">{fmt(PRICE)}</p>
            </div>
          </div>
          <div className="border-t border-white/15 mt-4 pt-4 space-y-2">
            {[["상품 금액", fmt(PRICE)], ["배송비", "무료"]].map(([label, value]) => (
              <div key={label} className="flex justify-between">
                <span className="text-white/60 text-sm">{label}</span>
                <span className="text-white/80 text-sm font-medium">{value}</span>
              </div>
            ))}
            <div className="border-t border-white/15 pt-2 flex justify-between">
              <span className="text-white text-sm font-semibold">합계</span>
              <span className="text-[#c084fc] font-extrabold text-sm tabular-nums">{fmt(PRICE)}</span>
            </div>
          </div>
        </div>

        {/* Payment method */}
        <div className="px-4 py-5 border-b border-white/15">
          <p className="text-xs uppercase tracking-[0.12em] text-white/60 font-medium mb-4">결제 수단</p>
          <div className="space-y-2">
            <div className="w-full flex items-center gap-3 px-4 py-3.5 text-left border border-[#a855f7] bg-[#a855f7]/10">
              <div className="w-8 h-8 rounded-sm flex items-center justify-center flex-shrink-0" style={{ background: "rgba(255,255,255,0.1)" }}>
                <svg viewBox="0 0 24 24" className="w-4 h-4 text-white/50" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="1" y="4" width="22" height="16" rx="2" /><line x1="1" y1="10" x2="23" y2="10" />
                </svg>
              </div>
              <span className="flex-1 text-base font-semibold text-white">{PAYMENTS_OPEN ? PAY_METHOD_LABEL : "결제 수단 준비 중"}</span>
            </div>
            <p className="text-white/35 text-xs pt-1">
              {PORTONE_TEST
                ? "결제창에서 입금할 은행을 선택하면 입금 전용 계좌가 발급됩니다. 현재 테스트 결제 환경으로, 실제 입금·청구는 이루어지지 않습니다."
                : PAYMENTS_OPEN
                ? "결제창에서 카드 또는 간편결제를 선택해 결제합니다."
                : "현재 결제 수단을 준비하고 있어 온라인 결제를 진행할 수 없습니다. 구매 건은 고객센터로 문의해주세요."}
            </p>
          </div>
        </div>

        {/* Delivery */}
        <div className="px-4 py-5 border-b border-white/15">
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs uppercase tracking-[0.12em] text-white/60 font-medium">배송지</p>
            <a href="/mypage?from=payment" className="text-xs text-white/75 border border-white/30 px-2.5 py-1 hover:text-white hover:border-white/50">배송지 변경</a>
          </div>
          {profile && (profile.address || profile.recipientName) ? (
            <>
              <p className="text-white/70 text-base font-semibold">{profile.recipientName || "받는 분 미등록"}{profile.phone ? ` · ${profile.phone}` : ""}</p>
              {profile.postcode && <p className="text-white/50 text-xs mt-0.5">({profile.postcode})</p>}
              {profile.address && <p className="text-white/70 text-base mt-1">{profile.address}</p>}
              {profile.addressDetail && <p className="text-white/70 text-base">{profile.addressDetail}</p>}
              <span className="inline-block mt-2 bg-white/12 text-white/65 text-xs font-medium px-2 py-0.5">기본 배송지</span>
            </>
          ) : (
            <p className="text-white/40 text-sm">배송지 정보가 없습니다. <a href="/mypage?from=payment" className="underline text-white/70">마이페이지에서 등록</a>해주세요.</p>
          )}
          {!shippingComplete && (
            <div className="mt-3 px-3 py-2.5 bg-red-500/10 border border-red-500/20">
              <p className="text-red-400 text-xs leading-relaxed">
                배송지 필수 정보가 없어 결제할 수 없습니다
                {missingShipping && missingShipping.length > 0 && ` (${missingShipping.map(f => SHIPPING_FIELD_LABELS[f]).join(", ")})`}.
                {" "}<a href="/mypage?from=payment" className="underline font-semibold">마이페이지에서 등록하기</a>
              </p>
            </div>
          )}
        </div>

        {/* Agreement */}
        <div className="px-4 py-5">
          <button onClick={() => setAgreed((a) => !a)} className="w-full flex items-start gap-3 text-left">
            <div className={`w-5 h-5 border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors ${agreed ? "bg-[#a855f7] border-[#a855f7]" : "border-white/20 bg-transparent"}`}>
              {agreed && (
                <svg viewBox="0 0 12 12" className="w-3 h-3" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="1,6 5,10 11,2" />
                </svg>
              )}
            </div>
            <p className="text-white/70 text-base leading-relaxed">
              주문 내용을 확인했으며, 이용약관·환불정책 및 결제를 위한 개인정보 수집·이용에 동의합니다.{" "}
              <span className="text-[#a855f7] font-semibold">(필수)</span>
            </p>
          </button>
          <p className="text-white/45 text-xs mt-3 pl-8 flex gap-3">
            <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline">이용약관</a>
            <a href="/refund" target="_blank" rel="noopener noreferrer" className="underline">환불정책</a>
            <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">개인정보처리방침</a>
          </p>
        </div>
      </div>

      {/* Sticky CTA */}
      <div className="flex-shrink-0 bg-[#141414] border-t border-white/15 px-4 pt-4 pb-8">
        <button
          onClick={handlePay}
          disabled={!canPay}
          className="w-full py-4 text-base font-semibold transition-all active:opacity-80 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          style={canPay ? { background: "linear-gradient(180deg, #bf7af0 0%, #a855f7 55%, #8b3fd9 100%)", color: "#fff" } : { background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.2)" }}
        >
          {paying ? (
            <>
              <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
              </svg>
              결제창 열리는 중...
            </>
          ) : `${fmt(PRICE)} 결제하기`}
        </button>
        {notConnected && (
          <p role="status" className="text-center text-[#c084fc] text-sm mt-3 leading-relaxed">
            결제 연동 준비 중입니다.<br />
            <span className="text-white/55 text-xs">결제는 진행되지 않았으며, 연동이 완료되면 결제하실 수 있습니다.</span>
          </p>
        )}
        {testIssued && (
          <p role="status" className="text-center text-[#c084fc] text-sm mt-3 leading-relaxed">
            테스트 가상계좌가 발급되었습니다.<br />
            <span className="text-white/55 text-xs">테스트 결제 환경이라 실제 입금·청구는 이루어지지 않으며 주문은 생성되지 않습니다.</span>
          </p>
        )}
        {!agreed && !expired && shippingComplete && <p className="text-center text-white/55 text-xs mt-2">동의 후 결제 가능합니다.</p>}
        {!expired && !shippingComplete && <p className="text-center text-white/55 text-xs mt-2">배송지 정보를 등록한 후 결제 가능합니다.</p>}
        {expired && <p className="text-center text-red-400 text-xs mt-2">결제 가능 시간이 만료되었습니다.</p>}
      </div>
    </main>
  );
}

