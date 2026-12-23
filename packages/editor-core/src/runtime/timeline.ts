import { createSequenceGroupCommand } from "../commands/motionCommands";
import { createReuseSequenceCommand } from "../headless/clipboard";
import type { DocumentCommand, ReadonlyEditorDocument } from "../commands/types";
import { editKeys } from "./keyframeEditor";
import { cloneSequenceStep, type SequenceKey, type SequenceStep } from "../types/scenario";
import type { StageHandle } from "../stage/createStage/publicTypes";
import { createPlaybackClock } from "../stage/createStage/playbackClock";
import { planSequence, sequenceFrames, sequenceReason } from "./sequence";
import { simulationLabels } from "./simulation";

export function simulationPanelClass(open: boolean) {
  return (
    (open ? "w-full max-h-[42%] " : "max-h-[70%] ") +
    "absolute bottom-3 left-3 z-20 max-w-[calc(100%-1.5rem)] overflow-auto rounded-lg bg-white p-2 text-xs text-slate-900 shadow-md"
  );
}

function layout(doc: ReadonlyEditorDocument) {
  const plan = planSequence(doc);
  if (plan.error || !plan.duration || !Number.isFinite(plan.duration) || plan.issues.length) return;
  const tracks = doc.nodes.flatMap(({ id, name, sequence }) => {
    if (!sequence) return [];
    const start = plan.starts.get(id)!;
    return [
      { id, name, start, step: sequence, end: start + sequence.duration * (sequence.cycles ?? 1) },
    ];
  });
  return { tracks, duration: plan.duration, starts: plan.starts };
}
type Track = NonNullable<ReturnType<typeof layout>>["tracks"][number];
type Handle = "move" | "start" | "end";
function retime(track: Track, handle: Handle, delta: number) {
  const step = cloneSequenceStep(track.step);
  const minimum = Math.max(
    1,
    ...step.inputs.map((i) => i.keyframes?.[i.keyframes.length - 1]?.at ?? 0),
  );
  const count = step.cycles ?? 1;
  const delay = step.delay ?? 0;
  if (handle === "end")
    step.duration = Math.max(minimum, step.duration + Math.round(delta / count));
  else {
    if (step.relation === "same") return step;
    if (handle === "start") {
      const cycles = Math.min(
        step.duration - minimum,
        Math.max(-Math.floor(delay / count), Math.round(delta / count)),
      );
      step.duration -= cycles;
      delta = cycles * count;
    }
    step.delay = Math.max(0, delay + delta);
  }
  return step;
}

export function attachTimeline(
  host: HTMLElement,
  locale: "zh-CN" | "en-US",
  stage: () => Pick<StageHandle, "seekSimulation" | "setMotionSimulation"> | null | undefined,
  save?: (id: string, step: SequenceStep) => void,
  commit?: (command: DocumentCommand) => void,
) {
  const zh = locale === "zh-CN";
  const labels = simulationLabels[locale];
  const owner = host.ownerDocument;
  const muted = new Set<string>(),
    solo = new Set<string>(),
    markers = new Set<number>();
  let position = 0,
    scale = 0.1,
    snap = true,
    loop = false,
    from = 0,
    to: number | undefined;
  let selected: string | undefined,
    channel = 0;
  let cleanup = () => {};
  function render(doc: ReadonlyEditorDocument) {
    const focus = owner.activeElement;
    const name = host.contains(focus) ? focus?.getAttribute("name") : null;
    const scroll = host.scrollLeft;
    cleanup();
    host.replaceChildren();
    const tree = owner.createElement("div");
    tree.className = "sticky left-0 flex flex-wrap items-center gap-2";
    host.append(tree);
    const groupNumbers = new Map<string, number>();
    const chosen = new Set<string>();
    const groupName = (id: string) => (zh ? "组 " : "Group ") + groupNumbers.get(id)!;
    for (const { id, sequence } of doc.nodes) {
      if (!sequence) continue;
      const row = add(tree, "label", "flex items-center gap-1 rounded border px-1");
      if (commit) {
        const box = add(row, "input", "");
        box.type = "checkbox";
        box.name = "selectTrack-" + id;
        box.onchange = () => {
          if (box.checked) chosen.add(id);
          else chosen.delete(id);
          group.disabled = !chosen.size;
        };
      }
      for (const key of sequence.groups ?? []) {
        if (!groupNumbers.has(key)) groupNumbers.set(key, groupNumbers.size + 1);
      }
      const relation = sequence.relation;
      const wait = relation
        ? [
            labels[relation === "start" ? "afterStart" : relation],
            sequence.threshold ?? sequence.signal,
            sequence.after,
          ]
        : [labels.root];
      row.append(
        [...(sequence.groups ?? []).map(groupName), id].join(" › ") +
          " ← " +
          wait.filter(Boolean).join(" "),
      );
    }
    const group = button(tree, "groupTracks", zh ? "编组" : "Group tracks", () =>
      commit?.(createSequenceGroupCommand({ ids: [...chosen] })),
    );
    group.disabled = true;
    if (!commit) group.remove();
    else
      for (const key of groupNumbers.keys()) {
        const actions = add(tree, "div", "flex items-center gap-1");
        actions.role = "group";
        actions.ariaLabel = groupName(key);
        actions.append(groupName(key));
        button(actions, "ungroupTracks", zh ? "解组" : "Ungroup", () =>
          commit(createSequenceGroupCommand({ ungroup: key })),
        );
        button(actions, "reuseTracks", zh ? "复用（含对象）" : "Reuse with objects", () => {
          commit(createReuseSequenceCommand(doc, key));
        });
      }
    const result = layout(doc);
    if (!result) {
      host.tabIndex = 0;
      host.focus();
      stage()?.setMotionSimulation(null);
      const plan = planSequence(doc);
      add(host, "p", "").textContent = plan.error
        ? sequenceReason(plan, labels)
        : zh
          ? "请先配置可确定起止时间的有限步骤"
          : "Configure finite steps with known start and end times";
      return;
    }
    const initial = result;
    let current = initial;
    if (to !== undefined) to = Math.min(to, current.duration);
    if (from >= (to ?? current.duration)) {
      from = 0;
      to = undefined;
    }
    for (const set of [muted, solo])
      for (const id of set) if (!initial.starts.has(id)) set.delete(id);
    let frames: ReturnType<typeof sequenceFrames> = [];
    let playing = false;
    function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls: string) {
      const el = owner.createElement(tag);
      el.className = cls;
      parent.append(el);
      return el;
    }
    const bar = add(host, "div", "sticky left-0 flex flex-wrap items-center gap-1 py-1");
    function button(parent: HTMLElement, key: string, title: string, click: () => void) {
      const b = add(
        parent,
        "button",
        "rounded border px-1 py-0.5 aria-pressed:bg-blue-100 disabled:opacity-50",
      );
      b.type = "button";
      b.name = key;
      b.textContent = title;
      b.onclick = click;
      return b;
    }
    function toggle(
      key: string,
      title: string,
      get: () => boolean,
      set: (v: boolean) => void,
      parent = bar,
    ) {
      const b = button(parent, key, title, () => {
        set(!get());
        b.ariaPressed = String(get());
      });
      b.ariaPressed = String(get());
      return b;
    }
    const clock = createPlaybackClock((seconds) => {
      let next = position + seconds * 1000;
      const end = Math.min(to ?? current.duration, current.duration);
      if (loop && from < end && next >= end) next = from + ((next - from) % (end - from));
      else if (next >= current.duration) pause();
      seek(next);
    });
    const play = button(bar, "timelinePlay", labels.play, () => {
      if (playing) return pause();
      if (loop && (position < from || position >= (to ?? current.duration))) seek(from);
      else if (position >= current.duration) seek(0);
      playing = true;
      play.textContent = labels.pause;
      clock.setRunning(true);
    });
    button(bar, "timelineEnd", zh ? "跳至终态" : "Jump to end", () => {
      pause();
      seek(current.duration);
    });
    function pause() {
      playing = false;
      clock.setRunning(false);
      play.textContent = labels.play;
    }
    const time = add(bar, "output", "tabular-nums");
    function zoom(factor: number) {
      scale = Math.max(0.0125, Math.min(2, scale * factor));
      if (selected) render(doc);
      else paint();
      host.scrollLeft = Math.max(0, position * scale - host.clientWidth / 2);
    }
    button(bar, "zoomOut", "−", () => zoom(0.5));
    button(bar, "zoomIn", "+", () => zoom(2));
    toggle(
      "snap",
      zh ? "吸附" : "Snap",
      () => snap,
      (v) => (snap = v),
    );
    toggle(
      "loop",
      zh ? "循环" : "Loop",
      () => loop,
      (v) => {
        loop = v;
        if (playing && loop && (position < from || position >= (to ?? current.duration)))
          seek(from);
      },
    );
    const left = button(bar, "loopStart", "", () => {
      if (Math.round(position) < (to ?? current.duration)) from = Math.round(position);
      paint();
    });
    const right = button(bar, "loopEnd", "", () => {
      if (Math.round(position) > from) to = Math.round(position);
      paint();
    });
    button(bar, "resetLoop", labels.reset, () => {
      from = 0;
      to = undefined;
      paint();
    });
    button(bar, "marker", zh ? "+ 标记" : "+ Marker", () => {
      markers.add(Math.round(position));
      showMarkers();
    });
    const list = add(bar, "div", "flex flex-wrap gap-1");
    function showMarkers() {
      list.replaceChildren();
      for (const at of [...markers].sort((a, b) => a - b)) {
        button(list, "marker-" + at, "◆ " + at, () => {
          pause();
          seek(at);
        });
        button(list, "removeMarker-" + at, "×", () => {
          markers.delete(at);
          showMarkers();
        });
      }
      paint();
    }
    const grid = add(host, "div", "relative ml-36");
    const ruler = add(grid, "div", "relative h-5 text-slate-600");
    const seekBar = add(grid, "input", "block w-full accent-blue-600");
    seekBar.type = "range";
    seekBar.name = "timelineSeek";
    seekBar.min = "0";
    seekBar.step = "1";
    seekBar.ariaLabel = zh ? "播放头（毫秒）" : "Playhead (ms)";
    seekBar.oninput = () => {
      pause();
      seek(seekBar.valueAsNumber);
    };
    const line = add(grid, "div", "pointer-events-none absolute inset-y-0 z-10 w-px bg-red-500");
    function seek(at: number) {
      position = Math.max(0, Math.min(current.duration, at));
      seekBar.value = String(Math.round(position));
      line.style.left = position * scale + "px";
      time.textContent = Math.round(position) + " / " + current.duration + " ms";
      stage()?.seekSimulation(frames, position);
    }
    function project(source: ReadonlyEditorDocument) {
      const visible = new Map(
        [...current.starts].filter(([id]) => !muted.has(id) && (!solo.size || solo.has(id))),
      );
      frames = sequenceFrames(source, visible);
      seek(position);
    }
    let cancel: (() => void) | undefined;
    function drag(
      b: HTMLButtonElement,
      e: PointerEvent,
      apply: (x: number, commit: boolean) => void,
      restore: () => void,
    ) {
      if (cancel || e.button !== 0 || !save) return;
      pause();
      b.focus();
      if (e.pointerId !== undefined) b.setPointerCapture?.(e.pointerId);
      const original = position;
      cancel = () => {
        b.onpointermove = b.onpointerup = b.onpointercancel = b.onlostpointercapture = null;
        cancel = undefined;
        position = original;
        restore();
        project(doc);
      };
      b.onpointercancel = b.onlostpointercapture = cancel;
      b.onpointermove = (event) => apply(event.clientX, false);
      b.onpointerup = (event) => {
        cancel?.();
        apply(event.clientX, true);
      };
    }
    function handle(parent: HTMLElement, track: Track, kind: Handle, title: string) {
      const b = button(parent, kind + "-" + track.id, title, () => {});
      b.className =
        "min-w-0 border-0 bg-transparent p-0 touch-none select-none overflow-hidden disabled:opacity-50 " +
        (kind === "move" ? "flex-1 cursor-move" : "w-1/4 max-w-4 shrink-0 cursor-ew-resize");
      b.ariaLabel =
        {
          start: zh ? "裁剪起点" : "Trim start",
          end: zh ? "裁剪终点" : "Trim end",
          move: zh ? "移动" : "Move",
        }[kind] +
        " " +
        track.name;
      b.disabled = !save || (kind !== "end" && track.step.relation === "same");
      function apply(delta: number, commit: boolean) {
        const step = retime(track, kind, delta);
        const draft = {
          ...doc,
          nodes: doc.nodes.map((n) => (n.id === track.id ? { ...n, sequence: step } : n)),
        };
        const next = layout(draft);
        if (!next) return;
        if (commit) {
          if (
            step.duration !== track.step.duration ||
            (step.delay ?? 0) !== (track.step.delay ?? 0)
          )
            save?.(track.id, step);
          return;
        }
        current = next;
        paint();
        project(draft);
      }
      b.onkeydown = (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        pause();
        const quantum = kind === "move" ? 1 : (track.step.cycles ?? 1);
        apply((e.key === "ArrowLeft" ? -1 : 1) * Math.max(quantum, snap ? 100 : 1), true);
      };
      b.onpointerdown = (e) => {
        const origin = e.clientX;
        const bound = kind === "end" ? track.end : track.start;
        const points = [
          ...markers,
          ...initial.tracks.flatMap((t) => (t === track ? [] : [t.start, t.end])),
        ];
        function delta(x: number) {
          const raw = bound + Math.round((x - origin) / scale);
          if (Math.abs(x - origin) < 2) return 0;
          if (!snap) return raw - bound;
          let closest = Math.round(raw / 100) * 100;
          for (const point of points)
            if (Math.abs(point - raw) < Math.abs(closest - raw)) closest = point;
          return closest - bound;
        }
        drag(
          b,
          e,
          (x, commit) => apply(delta(x), commit),
          () => {
            current = initial;
            paint();
          },
        );
      };
    }
    const panel = add(host, "div", "sticky left-0 flex flex-wrap items-center gap-2 py-1");
    const clips = initial.tracks.map((track) => {
      const row = add(grid, "div", "relative flex h-9 items-center border-b");
      const header = add(row, "div", "absolute -left-36 flex w-36 items-center gap-1 pr-1");
      const label = add(header, "span", "min-w-0 flex-1 truncate");
      label.textContent = track.name || track.id;
      label.title = track.id;
      for (const [set, key, title] of [
        [solo, "solo", zh ? "独播" : "Solo"],
        [muted, "mute", zh ? "静音" : "Mute"],
      ] as const)
        toggle(
          key + "-" + track.id,
          title,
          () => set.has(track.id),
          (on) => {
            if (on) set.add(track.id);
            else set.delete(track.id);
            project(doc);
          },
          header,
        );
      const numeric = track.step.inputs.flatMap((i, index) => (i.kind === "number" ? [index] : []));
      if (numeric.length) {
        const open = button(header, "keys-" + track.id, "◆", () => {
          selected = selected === track.id ? undefined : track.id;
          channel = numeric[0]!;
          render(doc);
        });
        open.ariaLabel = (zh ? "关键帧 " : "Keyframes ") + track.name;
        open.ariaPressed = String(selected === track.id);
      }
      const clip = add(row, "div", "absolute flex h-8 rounded bg-blue-100 text-blue-900");
      handle(clip, track, "start", "[");
      handle(clip, track, "move", track.name || track.id);
      handle(clip, track, "end", "]");
      if (selected === track.id && numeric.length) {
        if (!numeric.includes(channel)) channel = numeric[0]!;
        const input = track.step.inputs[channel]!;
        const keys = input.keyframes ?? [];
        const {
          start,
          step: { duration },
        } = track;
        const elapsed = Math.round(Math.max(0, position - start));
        const local = position >= track.end ? duration : elapsed % duration;
        const options = add(panel, "select", "rounded border");
        options.name = "keyInput";
        options.ariaLabel = zh
          ? "模拟输入（不改变输入映射）"
          : "Simulated input (mapping unchanged)";
        for (const i of numeric) {
          const option = add(options, "option", "");
          const source = track.step.inputs[i]!;
          option.textContent = source.deviceId + " · " + source.propertyId;
          option.value = String(i);
        }
        options.value = String(channel);
        options.onchange = () => {
          channel = Number(options.value);
          render(doc);
        };
        function update(next: SequenceKey[]) {
          const step = cloneSequenceStep(track.step);
          if (next.length) step.inputs[channel]!.keyframes = next;
          else delete step.inputs[channel]!.keyframes;
          return step;
        }
        // Earlier cycle boundaries already show the next initial value.
        const cycleStart = track.end - duration;
        const selectKey = editKeys(
          panel,
          input,
          duration,
          local,
          zh,
          save ? (next) => save(track.id, update(next)) : undefined,
          (at) => {
            pause();
            seek(cycleStart + at);
          },
        );
        const lane = add(grid, "div", "relative h-5");
        for (const [index, key] of keys.entries()) {
          const marker = button(lane, "key-" + key.at, "◆", () => {
            pause();
            seek(cycleStart + key.at);
            selectKey(key);
          });
          marker.className = "absolute touch-none select-none text-blue-900";
          marker.style.transform = "translateX(-50%)";
          marker.style.left = (cycleStart + key.at) * scale + "px";
          marker.title = key.at + " ms · " + key.value;
          if (!save) continue;
          function move(at: number, commit: boolean) {
            at = Math.min(
              (keys[index + 1]?.at ?? duration + 1) - 1,
              Math.max((keys[index - 1]?.at ?? -1) + 1, at),
            );
            const step = update(keys.map((k) => (k === key ? { ...key, at } : k)));
            if (commit) {
              if (at !== key.at) save?.(track.id, step);
              return;
            }
            marker.style.left = (cycleStart + at) * scale + "px";
            selectKey({ ...key, at });
            position = cycleStart + at;
            project({
              ...doc,
              nodes: doc.nodes.map((n) => (n.id === track.id ? { ...n, sequence: step } : n)),
            });
          }
          marker.onkeydown = (e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            pause();
            move(key.at + (e.key === "ArrowLeft" ? -1 : 1) * (snap ? 100 : 1), true);
          };
          marker.onpointerdown = (e) => {
            function target(x: number) {
              if (Math.abs(x - e.clientX) < 2) return key.at;
              const t = key.at + (x - e.clientX) / scale;
              return snap ? Math.round(t / 100) * 100 : Math.round(t);
            }
            drag(
              marker,
              e,
              (x, commit) => move(target(x), commit),
              () => {
                marker.style.left = (cycleStart + key.at) * scale + "px";
                selectKey(key);
              },
            );
          };
        }
      }
      return clip;
    });
    function paint() {
      const width = Math.max(300, current.duration * scale + 150);
      grid.style.width = width + "px";
      seekBar.max = String(current.duration);
      seekBar.style.width = current.duration * scale + "px";
      line.style.left = position * scale + "px";
      left.textContent = (zh ? "起点 " : "In ") + from;
      right.textContent = (zh ? "终点 " : "Out ") + (to ?? current.duration);
      ruler.replaceChildren();
      const interval = (Math.max(1, Math.ceil(width / 50000)) * 100) / scale;
      for (let at = 0; at * scale < width; at += interval) {
        const tick = add(ruler, "span", "absolute border-l pl-1");
        tick.style.left = at * scale + "px";
        tick.textContent = Math.round(at) + " ms";
      }
      for (const at of markers) {
        if (at > current.duration) continue;
        const tick = add(ruler, "span", "absolute text-amber-600");
        tick.style.left = at * scale + "px";
        tick.textContent = "◆";
      }
      current.tracks.forEach(({ start, end }, i) => {
        const clip = clips[i]!;
        clip.style.left = start * scale + "px";
        clip.style.width = (end - start) * scale + "px";
        clip.title = start + " – " + end + " ms";
      });
    }
    host.onkeydown = (e) => {
      if (e.key === "Escape" && cancel) {
        e.stopPropagation();
        cancel();
      }
    };
    cleanup = () => {
      pause();
      host.onkeydown = null;
      cancel = undefined;
    };
    host.insertBefore(panel, grid);
    showMarkers();
    project(doc);
    host.scrollLeft = scroll;
    if (name)
      Array.from(host.querySelectorAll<HTMLElement>("button,input"))
        .find((el) => el.getAttribute("name") === name)
        ?.focus();
    else seekBar.focus();
  }
  return {
    render,
    destroy() {
      cleanup();
      host.replaceChildren();
      stage()?.setMotionSimulation(null);
    },
  };
}
