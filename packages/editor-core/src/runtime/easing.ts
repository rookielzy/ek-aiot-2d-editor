import type { Easing } from "../types/scenario";

function cubic(t: number, a: number, b: number) {
  const u = 1 - t;
  return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
}

export function ease(e: Easing = "linear", t: number): number {
  if (t === 0 || t === 1) return t;
  if (typeof e === "object") {
    // Invert the time coordinate, including curves with a flat tangent.
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (cubic(m, e.x1, e.x2) < t) lo = m;
      else hi = m;
    }
    return cubic((lo + hi) / 2, e.y1, e.y2);
  }
  const u = t - 1;
  switch (e) {
    case "linear":
      return t;
    case "easeIn":
    case "quad":
      return t * t;
    case "easeOut":
      return 1 - u * u;
    case "easeInOut":
      return t < 0.5 ? 2 * t * t : 1 - 2 * u * u;
    case "sine":
      return (1 - Math.cos(Math.PI * t)) / 2;
    case "cubic":
      return t ** 3;
    case "quart":
      return t ** 4;
    case "expo":
      return 2 ** (10 * u);
    case "steps":
      return Math.floor(t * 10) / 10;
    case "back":
      return 1 + 2.70158 * u ** 3 + 1.70158 * u * u;
    case "elastic":
      return 1 + 2 ** (-10 * t) * Math.sin(((10 * t - 0.75) * 2 * Math.PI) / 3);
    case "bounce": {
      const x = t * 2.75;
      if (x < 1) return x * x;
      if (x < 2) return (x - 1.5) ** 2 + 0.75;
      if (x < 2.5) return (x - 2.25) ** 2 + 0.9375;
      return (x - 2.625) ** 2 + 0.984375;
    }
  }
}
