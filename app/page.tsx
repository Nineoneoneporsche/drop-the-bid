"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { useGame, formatKRW } from "./context/GameContext";
import { ProductThumb } from "./components/ProductImage";
import BottomNav from "./components/BottomNav";
import SiteFooter from "./components/SiteFooter";
import PendingWinBanner from "./components/PendingWinBanner";
import CatalogThumb from "./components/CatalogThumb";
import { DROP_CATALOG, catalogItemByName } from "./lib/dropCatalog";
import { getServerNow } from "./lib/serverClock";
import { homeCta, parseScheduledStart, scheduleStatus, secondsUntil, showLive } from "./lib/auctionSchedule";
import { REVIEW_DROP_MODE, floorReachedAtMs } from "./lib/reviewDrop";
import CatalogScheduleLabel from "./components/CatalogScheduleLabel";
import PriceScheduleCard from "./components/PriceScheduleCard";

function fmtCountdown(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export default function HomePage() {
  const { state } = useGame();
  const router = useRouter();

  const { participantCount, spectatorCount, phase } = state;
  // Server-synced clock (app/lib/serverClock.ts), never raw Date.now(): the
  // countdown and the join button match what the DB will decide. The DB
  // still makes the actual call (join_game_participant / start_game).
  const [nowMs, setNowMs] = useState(() => getServerNow());
  useEffect(() => {
    const t = setInterval(() => setNowMs(getServerNow()), 500);
    return () => clearInterval(t);
  }, []);

  const scheduledStartMs = parseScheduledStart(state.config.gameStartTime);
  const leadMinutes = state.config.joinLeadMinutes;
  const status = scheduleStatus({ phase, scheduledStartMs, leadMinutes, nowMs, participantCount });
  const auctionLive = status === "game";
  // Review mode (app/lib/reviewDrop.ts): a live round is "상시 참여 가능" and
  // counts down to the floor price instead of showing 관전만 가능.
  const reviewLive = REVIEW_DROP_MODE && auctionLive;
  const floorAtMs = reviewLive && state.gameStartedAt
    ? floorReachedAtMs(state.gameStartedAt, state.config, state.pausedTotalMs)
    : null;
  const toFloor = floorAtMs != null ? secondsUntil(floorAtMs, nowMs) : null;
  const cta = reviewLive
    ? { kind: "join" as const, label: "드랍 참여하기", sub: "상시 참여 가능" }
    : homeCta(status, { scheduledStartMs, leadMinutes, nowMs });
  const counting = status === "beforeJoinWindow" || status === "joinOpen";
  const countdown = counting && scheduledStartMs != null
    ? secondsUntil(scheduledStartMs, nowMs)
    : reviewLive && toFloor != null && toFloor > 0 ? toFloor : null;
  const statusColor = auctionLive ? "#ff2d2d" : status === "starting" ? "#e8ff00" : counting ? "#a855f7" : "rgba(255,255,255,0.6)";

  const start = state.config.startPrice;
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const todayItem = catalogItemByName(state.config.productName);

  return (
    <main className="bg-[#0a0a0a] flex flex-col max-w-md mx-auto">

      {/* ── HERO ── */}
      <div className="relative flex-shrink-0" style={{ height: "52vh" }}>

        <Image
          src="/finalmainimage.png"
          alt="드랍더비드"
          fill
          priority
          style={{ objectFit: "cover", objectPosition: "center top" }}
        />

        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.38) 18%, rgba(0,0,0,0.0) 36%, rgba(0,0,0,0.0) 62%, rgba(0,0,0,0.55) 82%, rgba(0,0,0,0.94) 100%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(to right, rgba(0,0,0,0.75) 0%, transparent 32%, transparent 68%, rgba(0,0,0,0.75) 100%)",
          }}
        />

        {/* Top bar */}
        <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 pt-10">
          <div className="flex items-center gap-2.5">
            {showLive(phase) && (
              <span className="flex items-center gap-1.5 bg-red-600 text-white text-xs font-extrabold px-2 py-1 uppercase tracking-[0.18em]">
                <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
                LIVE
              </span>
            )}
            <span
              className="text-white text-xs tabular-nums font-medium"
              style={{ textShadow: "0 1px 6px rgba(0,0,0,0.9)" }}
            >
              <span className="material-symbols-outlined" style={{fontSize:"12px",verticalAlign:"-1px"}}>group</span> {participantCount} · <span className="material-symbols-outlined" style={{fontSize:"12px",verticalAlign:"-1px"}}>visibility</span> {spectatorCount.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Headline */}
        <div className="absolute left-0 right-0 pl-10 pr-5" style={{ top: "42%" }}>
          <h1
            className="font-extrabold leading-[1.08] mb-3"
            style={{
              fontSize: "2.1rem",
              letterSpacing: "-0.025em",
            }}
          >
            <span className="text-white">기다릴수록</span>
            <br />
            <span className="gold-shimmer-text">낮아지는 가격,</span>
            <br />
            <span className="text-white">원할 때 구매하세요</span>
          </h1>

          <p
            className="text-sm font-medium flex items-center gap-1.5"
            style={{
              color: "rgba(255,255,255,0.70)",
              textShadow: "0 2px 8px rgba(0,0,0,1), 0 4px 24px rgba(0,0,0,1)",
            }}
          >
            <span className="material-symbols-outlined" style={{fontSize:"15px",verticalAlign:"-3px"}}>group</span>{" "}
            <span className="text-orange-400 font-semibold tabular-nums">
              {participantCount}명
            </span>
            이 기다리고 있습니다.
          </p>
        </div>
      </div>

      {/* ── BELOW HERO ── */}
      <div className="px-4 pt-3.5 pb-28">

        {/* Stats card */}
        <div
          className="mb-3"
          style={{
            background: "rgba(6,6,6,0.90)",
            borderRadius: "12px",
            border: "1px solid rgba(139,92,246,0.55)",
            boxShadow:
              "0 0 16px rgba(139,92,246,0.22), 0 0 40px rgba(139,92,246,0.10), inset 0 1px 0 rgba(167,139,250,0.10)",
          }}
        >
          <div className="grid grid-cols-2 divide-x divide-y divide-white/[0.06]">

            {/* 시작 가격 */}
            <div className="px-4 py-3.5">
              <p className="text-xs uppercase tracking-[0.16em] text-white/60 font-medium mb-1">
                시작 가격
              </p>
              <p
                className="text-white font-extrabold tabular-nums leading-none"
                style={{ fontSize: "1.65rem" }}
              >
                {formatKRW(start)}
              </p>
              <button
                type="button"
                onClick={() => setScheduleOpen(true)}
                className="text-[#c084fc] text-xs mt-1.5 underline underline-offset-2"
              >
                가격 일정 보기 ›
              </button>
            </div>

            {/* 최저가 — an absolute amount, not a 할인율: a percentage invites
                "discount from what?" (Kakao Pay declined on that, 2026-11-24) */}
            <div className="px-4 py-3.5">
              <p className="text-xs uppercase tracking-[0.16em] text-white/60 font-medium mb-1">
                최저가
              </p>
              <p className="text-white font-semibold tabular-nums text-[1.35rem] leading-none">
                {formatKRW(state.config.floorPrice)}
              </p>
              <p className="text-white/45 text-xs mt-1">공지된 일정에 따라 인하</p>
            </div>

            {/* 참가자 수 */}
            <div className="px-4 py-3.5">
              <p className="text-xs uppercase tracking-[0.16em] text-white/60 font-medium mb-1">
                참가자 수
              </p>
              <p className="text-white font-semibold text-[1.35rem] leading-none">
                <span className="tabular-nums">{participantCount}</span>
                <span className="text-sm ml-0.5">명</span>
              </p>
              <p className="text-white/45 text-xs mt-1">참여 신청</p>
            </div>

            {/* DTB까지 남은시간 */}
            <div className="px-4 py-3.5">
              <p className="text-xs uppercase tracking-[0.16em] text-white/60 font-medium mb-1">
                드랍 상태
              </p>
              <p
                className="font-extrabold tabular-nums leading-none"
                style={{
                  fontSize: countdown === null ? "1.1rem" : "1.65rem",
                  color: auctionLive ? "#ff2d2d" : status === "starting" ? "#e8ff00" : "#f5f3ff",
                  textShadow: countdown === null
                    ? "none"
                    : "0 0 6px rgba(255,255,255,0.7), 0 0 14px #c084fc, 0 0 28px #a855f7",
                }}
              >
                {countdown !== null
                  ? fmtCountdown(countdown)
                  : reviewLive
                  ? "최저가 진행 중"
                  : auctionLive
                  ? "드랍 진행 중"
                  : status === "starting"
                  ? "곧 시작"
                  : status === "missedNoParticipants"
                  ? "시작 안 됨"
                  : status === "ended"
                  ? "드랍 종료"
                  : "예정 없음"}
              </p>
              <p className="text-xs mt-1" style={{ color: statusColor }}>
                {status === "joinOpen"
                  ? "지금 참가 가능"
                  : status === "beforeJoinWindow"
                  ? "드랍 시작까지"
                  : reviewLive
                  ? (countdown !== null ? "최저가 도달까지 · 상시 참여 가능" : "상시 참여 가능")
                  : auctionLive
                  ? "관전만 가능합니다"
                  : status === "starting"
                  ? "드랍이 곧 시작됩니다"
                  : status === "missedNoParticipants"
                  ? "참가자가 없어 시작되지 않았습니다"
                  : status === "ended"
                  ? "다음 드랍을 기다려주세요"
                  : "예정된 드랍이 없습니다"}
              </p>
            </div>

          </div>
        </div>

        {/* Product card */}
        <div
          className="flex items-center gap-4 px-4 py-3.5 mb-3"
          style={{
            background: "rgba(255,255,255,0.03)",
            borderRadius: "10px",
            border: "1px solid rgba(255,255,255,0.08)",
          }}
        >
          <ProductThumb alt={state.config.productName} size={64} rounded="rounded-sm" />
          <div className="flex-1 min-w-0">
            <p className="text-xs uppercase tracking-[0.22em] text-orange-400 font-semibold mb-1">
              오늘의 드랍
            </p>
            <p className="text-white font-semibold text-base leading-snug">
              {state.config.productName}
            </p>
            <p className="text-white text-sm tabular-nums mt-1">
              시작가 {formatKRW(start)}
              {todayItem && (
                <Link href={`/drops/${todayItem.id}`} className="ml-2 text-white/60 text-xs underline underline-offset-2">
                  상품 상세 ›
                </Link>
              )}
            </p>
          </div>
        </div>

        {/* CTAs */}
        <PendingWinBanner className="mb-3" />
        <div className="flex flex-col gap-2">
          {cta.kind === "watch" ? (
            <button
              onClick={() => router.push("/join")}
              className="w-full font-extrabold text-base text-white tracking-wide transition-all active:scale-[0.98] active:opacity-90 flex flex-col items-center py-4 gap-1"
              style={{
                background: "linear-gradient(135deg, #374151 0%, #1f2937 100%)",
                borderRadius: "10px",
                border: "1px solid rgba(248,113,113,0.35)",
                boxShadow: "0 4px 24px rgba(239,68,68,0.15)",
              }}
            >
              <span className="flex items-center gap-2"><span className="material-symbols-outlined" style={{fontSize:"20px"}}>visibility</span>{cta.label}</span>
              <span className="text-xs font-medium text-white/50 tracking-normal">
                {cta.sub}
              </span>
            </button>
          ) : cta.kind === "join" ? (
            <button
              onClick={() => router.push("/join")}
              className="w-full font-extrabold text-base text-white tracking-wide transition-all active:scale-[0.98] active:opacity-90 flex flex-col items-center py-4 gap-1 bid-btn-purple-plain rounded-[10px] relative overflow-hidden"
            >
              <div className="bid-shimmer absolute inset-y-0 w-[40%]" style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.18), transparent)" }} />
              <span className="flex items-center gap-2"><span className="material-symbols-outlined" style={{fontSize:"20px"}}>local_fire_department</span>{cta.label}</span>
              <span className="text-xs font-medium text-white/60 tracking-normal tabular-nums">
                {cta.sub}
              </span>
            </button>
          ) : (
            <button
              disabled
              aria-disabled="true"
              className="w-full font-extrabold text-base text-white/60 tracking-wide flex flex-col items-center py-4 gap-1 rounded-[10px] cursor-not-allowed"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
            >
              <span className="flex items-center gap-2 tabular-nums"><span className="material-symbols-outlined" style={{fontSize:"20px"}}>schedule</span>{cta.label}</span>
              <span className="text-xs font-medium text-white/45 tracking-normal">
                {cta.sub}
              </span>
            </button>
          )}
        </div>


        {/* 예정된 드랍 — the catalog (lib/dropCatalog.ts), so the home page
            shows the store's product lineup, not just today's drop. */}
        <div className="mt-6">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs uppercase tracking-[0.16em] text-white/60 font-medium">예정된 드랍</p>
            <Link href="/drops" className="text-xs text-white/55">전체 보기</Link>
          </div>
          <div className="flex flex-col gap-2">
            {DROP_CATALOG.slice(0, 3).map((item) => (
              <Link
                key={item.id}
                href={`/drops/${item.id}`}
                className="flex items-center gap-3 px-3 py-2.5"
                style={{ background: "rgba(255,255,255,0.03)", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.08)" }}
              >
                <CatalogThumb item={item} size={44} />
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold leading-snug line-clamp-1">{item.name}</p>
                  <p className="text-white/55 text-xs tabular-nums mt-0.5">정가 {formatKRW(item.retailPrice)} · <CatalogScheduleLabel item={item} short /></p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <SiteFooter withBottomNav />
      {/* 가격 일정 sheet — the full schedule stays one tap away instead of
          crowding the home page */}
      {scheduleOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70"
          onClick={() => setScheduleOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="가격 일정"
        >
          <div
            className="w-full max-w-md rounded-t-2xl bg-[#0f0f0f] border-t border-white/10 px-4 pt-4 pb-8"
            style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom, 0px))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <p className="text-white font-bold text-base">{state.config.productName}</p>
              <button
                type="button"
                onClick={() => setScheduleOpen(false)}
                className="text-white/60 text-sm"
                aria-label="닫기"
              >
                닫기
              </button>
            </div>
            <PriceScheduleCard />
          </div>
        </div>
      )}

      <BottomNav />
    </main>
  );
}
