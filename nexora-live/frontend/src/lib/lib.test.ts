import { describe, expect, it } from "vitest";
import { SeenDonations, tierFor } from "../alerts/logic";
import { move, resize } from "../overlay/model";
import { money, parseTenge, plural, shortMoney } from "./format";
import type { AlertTier } from "./types";

const nb = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

describe("money", () => {
  it("formats tiyn", () => {
    expect(nb(money(150_000))).toBe("1 500 ₸");
    expect(nb(money(150_050))).toBe("1 500,50 ₸");
    expect(nb(shortMoney(125_000_000))).toBe("1,3 млн");
  });
  it("parses what people type", () => {
    expect(parseTenge("1 500,50")).toBe(150_050);
    expect(parseTenge("2000 ₸")).toBe(200_000);
    for (const bad of ["", "0", "-5", "1.234", "1e5", "abc"]) expect(parseTenge(bad)).toBeNull();
  });
  it("declines Russian nouns", () => {
    const f = (n: number) => nb(plural(n, "донат", "доната", "донатов"));
    expect([1, 2, 5, 11, 21, 112].map(f)).toEqual(["1 донат", "2 доната", "5 донатов", "11 донатов", "21 донат", "112 донатов"]);
  });
});

describe("alerts", () => {
  const tier = (m: number): AlertTier => ({ min_amount_minor: m, style: "neon", sound: "none", duration_ms: 5000 });
  it("picks the tier by amount", () => {
    const t = [tier(0), tier(1000), tier(5000)];
    expect([0, 999, 1000, 4999, 5000, 9e9].map((a) => tierFor(a, t).tier.min_amount_minor)).toEqual([0, 0, 1000, 1000, 5000, 5000]);
  });
  it("replays only donations missed while disconnected, in order, once", () => {
    const d = (id: string, at: string) => ({ id, donor_name: "a", message: "", amount_minor: 1, confirmed_at: `2026-01-01T12:0${at}:00Z`, aired_at: `2026-01-01T12:0${at}:00Z` });
    const s = new SeenDonations();
    s.begin("2026-01-01T12:02:00Z", [d("old", "1")]);
    expect(s.take(d("live", "3"))).toBe(true);
    const recent = [d("m2", "5"), d("m1", "4"), d("live", "3"), d("old", "1"), d("ancient", "0")];
    expect(s.missed(recent).map((x) => x.id)).toEqual(["m1", "m2"]);
    expect(s.missed(recent)).toEqual([]);
    expect(s.take(d("m1", "4"))).toBe(false);
  });
});

describe("editor geometry", () => {
  const b = { x: 100, y: 100, w: 200, h: 100 };
  it("resizes from any side and keeps the opposite edge", () => {
    expect(resize(b, "se", 50, 20)).toEqual({ x: 100, y: 100, w: 250, h: 120 });
    expect(resize(b, "nw", 50, 20)).toEqual({ x: 150, y: 120, w: 150, h: 80 });
    expect(resize(b, "w", 900, 0)).toEqual({ x: 240, y: 100, w: 60, h: 100 });
  });
  it("snaps to the centre and never loses an element", () => {
    expect(move(b, 297, 0, 1000, 1000, 8)).toMatchObject({ x: 400, gx: 500 });
    expect(move(b, 9999, -9999, 1000, 1000, 8)).toMatchObject({ x: 960, y: -60 });
  });
});
