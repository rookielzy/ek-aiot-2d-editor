import type Konva from "konva";
import type { MotionEventRule } from "../../runtime/motionEvents";

export function bindEventSource(
  group: Konva.Group,
  id: string,
  dispatch: (event: MotionEventRule["event"]) => void,
) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.motionSource = id;
  button.textContent = id;
  button.style.cssText =
    "position:absolute;left:4px;top:4px;z-index:1;clip-path:inset(100%);pointer-events:none";
  button.onfocus = () => {
    button.style.clipPath = "none";
    dispatch("focus");
  };
  button.onblur = () => {
    button.style.clipPath = "inset(100%)";
    dispatch("blur");
  };
  button.onclick = () => dispatch("confirm");
  button.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") e.stopPropagation();
  };
  group.getStage()!.container().append(button);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let long = false;
  const clear = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  group.on("mouseenter.motionEvents", () => dispatch("enter"));
  group.on("mouseleave.motionEvents", () => {
    clear();
    dispatch("leave");
  });
  group.on("mousedown.motionEvents touchstart.motionEvents", (e) => {
    clear();
    long = false;
    dispatch("press");
    if (e.type === "touchstart")
      timer = setTimeout(() => {
        long = true;
        dispatch("longpress");
      }, 500);
  });
  group.on("touchmove.motionEvents touchcancel.motionEvents", clear);
  group.on("mouseup.motionEvents touchend.motionEvents", () => {
    clear();
    dispatch("release");
  });
  group.on("click.motionEvents tap.motionEvents", () => {
    if (!long) dispatch("click");
  });
  group.on("dblclick.motionEvents dbltap.motionEvents", (event) => {
    if (event.type === "dblclick" || !long) dispatch("dblclick");
  });
  return {
    group,
    remove() {
      clear();
      group.off(".motionEvents");
      button.remove();
    },
  };
}
