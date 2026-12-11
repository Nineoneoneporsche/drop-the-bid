"use client";

import { useGame, formatKRW } from "../context/GameContext";
import { catalogItemByName } from "../lib/dropCatalog";
import { parseScheduledStart } from "../lib/auctionSchedule";
import { dropRuleText, priceSchedule } from "../lib/priceSchedule";

function fmtAt(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtOffset(s: number) {
  if (s === 0) return "시작";
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return `시작 +${h ? `${h}시간` : ""}${m ? ` ${m}분` : ""}`.trim();
}

// The current drop's published price schedule (시간대별 판매가·최저가).
// With itemId, renders only while that catalog item is today's drop.
export default function PriceScheduleCard({ itemId }: { itemId?: string }) {
  const { state } = useGame();
  if (!state.isLoaded) return null;
  if (itemId && catalogItemByName(state.config.productName)?.id !== itemId) return null;

  const rows = priceSchedule(state.config);
  const rule = dropRuleText(state.config);
  const live = state.phase === "game" && state.gameStartedAt != null;
  // Wall-clock times only while no pause has been folded in: paused_total_ms
  // is a total, so with it we can't tell which steps happened before the
  // pause — fall back to "시작 +N시간" offsets rather than show wrong times.
  const startMs = live
    ? (state.pausedTotalMs === 0 ? state.gameStartedAt! : null)
    : parseScheduledStart(state.config.gameStartTime);
  const currentIdx = live
    ? rows.reduce((cur, r, i) => (r.price >= state.currentPrice ? i : cur), 0)
    : -1;

  return (
    <div className="bg-[#141414] border border-white/10 rounded-xl px-4 py-3.5">
      <div className="flex items-baseline justify-between mb-2">
        <p className="text-xs uppercase tracking-[0.16em] text-white/60 font-medium">가격 일정</p>
        <p className="text-white/45 text-xs">최저가 {formatKRW(state.config.floorPrice)}</p>
      </div>
      <p className="text-white/55 text-xs leading-relaxed mb-2.5">
        {rule ? `${rule} 인하되며, ` : "아래 일정에 따라 인하되며, "}최저가 도달 후에는 그 가격으로 고정됩니다.
        구매하기를 누른 시점의 가격으로 구매합니다.
        {live && startMs == null && ` (드랍 시작 ${fmtAt(state.gameStartedAt!)})`}
      </p>
      <div className="divide-y divide-white/[0.06]">
        {rows.map((r, i) => {
          const isCurrent = i === currentIdx;
          return (
            <div key={r.atSeconds} className="flex justify-between py-1.5 text-sm tabular-nums">
              <span className={isCurrent ? "text-[#c084fc] font-semibold" : "text-white/55"}>
                {startMs != null ? fmtAt(startMs + r.atSeconds * 1000) : fmtOffset(r.atSeconds)}
                {isCurrent && " · 현재"}
              </span>
              <span className={isCurrent ? "text-white font-bold" : "text-white/85"}>
                {formatKRW(r.price)}
                {r.isFloor && <span className="text-white/45 text-xs ml-1">(최저가)</span>}
              </span>
            </div>
          );
        })}
      </div>
      {live && state.isPaused && !rows[currentIdx]?.isFloor && (
        <p className="text-white/40 text-xs mt-2">일시정지된 시간만큼 이후 일정이 늦춰집니다.</p>
      )}
    </div>
  );
}
