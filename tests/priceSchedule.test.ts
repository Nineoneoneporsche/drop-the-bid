import { describe, expect, it } from "vitest";
import type { GameConfig } from "../app/context/GameContext";
import { dropRuleText, priceSchedule, secondsToFloor } from "../app/lib/priceSchedule";
import { priceAndStageAtElapsed } from "../app/lib/dropPrice";

// Mirrors DEFAULT_CONFIG (importing GameContext pulls in the Supabase client).
const DEFAULT_CONFIG: GameConfig = {
  productName: "Apple iPad Air 11형 Wi-Fi 128GB",
  startPrice: 899_000,
  dropAmount: 1_000,
  floorPrice: 550_000,
  gameStartTime: null,
  joinLeadMinutes: 10,
  fastDropPrice: null,
  fastDropAmount: null,
  finalDropPrice: null,
  finalDropAmount: null,
  dropIntervalSeconds: 1,
  fastDropIntervalSeconds: 1,
  finalDropIntervalSeconds: 1,
  operatorNickname: "운영자",
  operatorMessages: [],
};

// Production config on 2026-12-11: ₩1/sec stepped every 4h → ₩14,400 a step.
const prod: GameConfig = {
  ...DEFAULT_CONFIG,
  startPrice: 899_000,
  floorPrice: 812_600,
  dropAmount: 1,
  dropIntervalSeconds: 14_400,
};

describe("priceSchedule", () => {
  it("lists every step of a coarse single-stage drop", () => {
    const rows = priceSchedule(prod);
    expect(rows.map((r) => r.price)).toEqual([899_000, 884_600, 870_200, 855_800, 841_400, 827_000, 812_600]);
    expect(rows.map((r) => r.atSeconds / 3600)).toEqual([0, 4, 8, 12, 16, 20, 24]);
    expect(rows.filter((r) => r.isFloor)).toHaveLength(1);
    expect(rows[rows.length - 1].isFloor).toBe(true);
  });

  it("samples a fine-grained drop and still ends on the floor", () => {
    const rows = priceSchedule(DEFAULT_CONFIG); // ₩1,000 every second
    expect(rows.length).toBeLessThanOrEqual(7);
    expect(rows[0]).toMatchObject({ atSeconds: 0, price: 899_000 });
    expect(rows[rows.length - 1].price).toBe(550_000);
    for (const r of rows) expect(r.price).toBe(priceAndStageAtElapsed(r.atSeconds, DEFAULT_CONFIG).price);
  });

  it("matches the charged price for multi-stage drops", () => {
    const zoned: GameConfig = { ...DEFAULT_CONFIG, fastDropPrice: 700_000, fastDropAmount: 2_000 };
    for (const r of priceSchedule(zoned)) expect(r.price).toBe(priceAndStageAtElapsed(r.atSeconds, zoned).price);
    expect(dropRuleText(zoned)).toBeNull();
  });
});

describe("secondsToFloor / dropRuleText", () => {
  it("finds the first floor moment", () => {
    expect(Math.round(secondsToFloor(prod)!)).toBe(24 * 3600);
  });
  it("describes the step rule", () => {
    expect(dropRuleText(prod)).toBe("4시간마다 ₩14,400씩");
    expect(dropRuleText(DEFAULT_CONFIG)).toBe("1초마다 ₩1,000씩");
  });
});
