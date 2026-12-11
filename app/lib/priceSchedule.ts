import type { GameConfig } from "../context/GameContext";
import { priceAndStageAtElapsed } from "./dropPrice";

// The published price schedule of a drop: when the price changes and to what.
// Built from priceAndStageAtElapsed(), so the table always matches the price
// the drop actually charges. PG reviewers asked for the price basis to be
// visible up front (시간대별 판매가·최저가 사전공시).

export type ScheduleRow = { atSeconds: number; price: number; isFloor: boolean };

const MAX_ROWS = 12;
const SAMPLE_ROWS = 7;

// Seconds of game time until the price first hits the floor (null = never
// within the search window). Price only steps down, so bisect.
export function secondsToFloor(config: GameConfig, maxSeconds = 60 * 60 * 24 * 60): number | null {
  const atFloor = (t: number) => priceAndStageAtElapsed(t, config).price <= config.floorPrice;
  if (atFloor(0)) return 0;
  if (!atFloor(maxSeconds)) return null;
  let lo = 0;
  let hi = maxSeconds;
  while (hi - lo > 0.001) {
    const mid = (lo + hi) / 2;
    if (atFloor(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

// Single-stage drops (no fast/final zones) step by dropAmount per second
// every dropIntervalSeconds — list every step when there are few of them.
// Anything else (many small steps, multi-stage) is sampled at even times.
export function priceSchedule(config: GameConfig): ScheduleRow[] {
  const { startPrice, floorPrice, dropAmount, dropIntervalSeconds, fastDropPrice, fastDropAmount } = config;
  const end = secondsToFloor(config);
  if (end == null) return [{ atSeconds: 0, price: startPrice, isFloor: false }];

  const singleStage = fastDropPrice == null || fastDropAmount == null;
  const interval = dropIntervalSeconds > 0 ? dropIntervalSeconds : 1;
  const stepWon = interval * dropAmount;
  if (singleStage && stepWon > 0) {
    const steps = Math.ceil((startPrice - floorPrice) / stepWon);
    if (steps + 1 <= MAX_ROWS) {
      return Array.from({ length: steps + 1 }, (_, k) => {
        const price = priceAndStageAtElapsed(k * interval, config).price;
        return { atSeconds: k * interval, price, isFloor: price <= floorPrice };
      });
    }
  }

  const rows: ScheduleRow[] = [];
  for (let i = 0; i < SAMPLE_ROWS; i++) {
    const t = i === SAMPLE_ROWS - 1 ? end : (end * i) / (SAMPLE_ROWS - 1);
    const price = priceAndStageAtElapsed(t, config).price;
    if (rows.length && rows[rows.length - 1].price === price) continue;
    rows.push({ atSeconds: t, price, isFloor: price <= floorPrice });
  }
  return rows;
}

// "4시간마다 ₩14,400씩" for single-stage drops; null when the rule has zones.
export function dropRuleText(config: GameConfig): string | null {
  const { dropAmount, dropIntervalSeconds, fastDropPrice, fastDropAmount } = config;
  if (fastDropPrice != null && fastDropAmount != null) return null;
  const interval = dropIntervalSeconds > 0 ? dropIntervalSeconds : 1;
  const stepWon = Math.round(interval * dropAmount);
  const every =
    interval % 3600 === 0 ? `${interval / 3600}시간마다`
    : interval % 60 === 0 ? `${interval / 60}분마다`
    : `${interval}초마다`;
  return `${every} ₩${stepWon.toLocaleString("ko-KR")}씩`;
}
