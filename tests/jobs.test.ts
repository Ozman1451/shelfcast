import { describe, expect, it } from "vitest";
import { mapLine, combiner, partitionOf, reduceInto, type Vec } from "../engine/jobs";

const P = "P,1764000000,s1,p1,v1,leather|gift,6,20,0,0,0";
const S = "S,1764003600,s1,p1,v1,leather|gift,6,20,100,5,1";

describe("MapReduce job", () => {
  it("map emits daily, tag and hour keys", () => {
    const { m, emit } = combiner();
    mapLine(P, emit);
    mapLine(S, emit);
    expect(m.get("D|s1|p1|2025-11-24")).toEqual([100, 5, 1, 0]);
    expect(m.get("T|s1|leather")).toEqual([100, 5, 0, 1]);
    expect(m.get("T|s1|gift")).toEqual([100, 5, 0, 1]);
    expect(m.get("H|s1|6|20")).toEqual([100, 0, 0, 1]);
  });

  it("ignores blank and malformed lines", () => {
    const { m, emit } = combiner();
    mapLine("", emit);
    mapLine("garbage,line", emit);
    expect(m.size).toBe(0);
  });

  it("combiner + reducer give the same result as one pass (associativity)", () => {
    const lines = Array.from({ length: 200 }, (_, i) => `S,${1764000000 + i * 3600},s${i % 3},p${i % 5},v${i},t${i % 4},${i % 7},${i % 24},${i},${i % 9},${i % 2}`);
    const whole = combiner();
    lines.forEach((l) => mapLine(l, whole.emit));
    const a = combiner(), b = combiner();
    lines.slice(0, 77).forEach((l) => mapLine(l, a.emit));
    lines.slice(77).forEach((l) => mapLine(l, b.emit));
    const merged = new Map<string, Vec>();
    reduceInto(merged, [...a.m]);
    reduceInto(merged, [...b.m]);
    expect(merged).toEqual(whole.m);
  });

  it("partitioner is deterministic and in range", () => {
    for (const k of ["D|a|b|c", "T|x|y", "H|1|2|3"]) {
      const p = partitionOf(k, 4);
      expect(p).toBe(partitionOf(k, 4));
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(4);
    }
  });
});
