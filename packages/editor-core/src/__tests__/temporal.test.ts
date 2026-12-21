import { it, expect } from "vitest";
import { createTemporalTrigger } from "../index";
it("seeds on first sample and reconnect and only emits stable edges once", () => {
  for (const mode of ["enter", "exit"] as const) {
    const trigger = createTemporalTrigger({ mode });
    const hits = [85, null, 75, 82, 85, 88, 76, null, 85].flatMap((v, i) =>
      trigger.sample({ result: v === null ? null : v > 80, value: v }, i).fired ? [v] : [],
    );
    expect(hits).toEqual(mode === "enter" ? [82] : [76]);
  }
});

it("cancels waits, wakes without packets, holds and cools down", () => {
  const t = createTemporalTrigger({
    mode: "enter",
    enterMs: 3000,
    exitMs: 100,
    holdMs: 500,
    cooldownMs: 5000,
  });
  const send = (result: boolean, now: number) => t.sample({ result }, now);
  send(false, 0);
  send(true, 1);
  send(false, 2000);
  expect(t.advance(3001).active).toBe(false);
  expect(send(true, 4000).due).toBe(7000);
  expect(t.advance(7000).fired).toBe(true);
  expect(send(false, 7010).due).toBe(7500);
  expect(t.advance(7500).active).toBe(false);
  send(true, 7600);
  expect(t.advance(10600)).toMatchObject({ active: true, fired: false });
  expect(send(false, 11000).due).toBe(11100);
});

it("keeps hysteresis and compares only real window samples", () => {
  const up = createTemporalTrigger({ mode: "crossUp", exitThreshold: 0.75 }, "gte");
  const down = createTemporalTrigger({ mode: "crossDown", exitThreshold: 0.75 }, "gte");
  const change = createTemporalTrigger({ mode: "change" });
  const delta = createTemporalTrigger({ mode: "delta", minDelta: 0.1, windowSamples: 3 });
  const outputs = [0.76, 0.81, 0.79, 0.79, 0.74, 0.9].map((value, i) => {
    const reading = { result: value >= 0.8, value };
    delta.advance(i);
    return [up, down, change, delta].map((t) => t.sample(reading, i).fired);
  });
  expect(outputs).toEqual([
    [false, false, false, false],
    [true, false, true, false],
    [false, false, true, false],
    [false, false, false, false],
    [false, true, true, false],
    [true, false, true, true],
  ]);
});

it("holds a restored continuous style without manufacturing an entry", () => {
  const t = createTemporalTrigger({ mode: "continuous", holdMs: 3000 });
  expect(t.sample({ result: true }, 10)).toMatchObject({ active: true, fired: false });
  expect(t.sample({ result: false }, 110)).toMatchObject({ active: true, due: 3010 });
});
