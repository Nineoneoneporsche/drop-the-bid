import Link from "next/link";
import { isPortoneCancel } from "../../lib/portoneTest";

// Mobile return from the PortOne test 가상계좌 window (provider
// "portone_test"). PortOne appends paymentId / code / message; nothing here
// is trusted or recorded — test payments create no order.
export default async function PortoneResultPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; message?: string }>;
}) {
  const { code, message } = await searchParams;
  const failed = code != null;
  const cancelled = failed && isPortoneCancel(code, message);

  return (
    <main className="min-h-screen bg-[#0f0f0f] flex flex-col items-center justify-center px-4 text-center">
      <h1 className="text-lg font-extrabold text-white mb-2">
        {!failed ? "테스트 가상계좌가 발급되었습니다" : cancelled ? "결제가 취소되었습니다" : "결제를 완료하지 못했습니다"}
      </h1>
      <p className="text-white/55 text-sm leading-relaxed mb-8">
        {failed
          ? "결제는 진행되지 않았습니다. 다시 시도해주세요."
          : <>테스트 결제 환경이라 실제 입금·청구는 이루어지지 않으며<br />주문은 생성되지 않습니다.</>}
      </p>
      {failed && <Link href="/payment" className="block w-full max-w-xs py-3.5 text-white font-semibold text-base rounded-xl bid-btn-purple mb-3">결제 페이지로 돌아가기</Link>}
      <Link href="/" className="text-[#a855f7] text-sm font-semibold">← 홈으로 돌아가기</Link>
    </main>
  );
}
