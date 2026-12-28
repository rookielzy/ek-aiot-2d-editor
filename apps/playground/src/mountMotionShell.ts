import { createPinia } from "pinia";
import { createApp, h, shallowRef } from "vue";
import { createEditorStore, EditorShell } from "@ek-aiot/2d-editor";
import type { DemoAppearanceProps } from "../../shared/demoControls";
import type { HostProps, MotionShellMount } from "../../shared/motionHostControls";

export function mountMotionShell(
  root: HTMLElement,
  appearance: DemoAppearanceProps = {},
): MotionShellMount {
  return (doc, initial, ready) => {
    const props = shallowRef<HostProps>(initial);
    const shell = shallowRef<InstanceType<typeof EditorShell> | null>(null);
    const app = createApp({
      setup() {
        const storeId = "motion-host";
        createEditorStore(storeId)().resetDocument(doc, storeId, "replace");
        return () =>
          h(EditorShell, {
            ...props.value,
            ...appearance,
            storeId,
            ref: shell,
            onStageReady: ready,
          });
      },
    }).use(createPinia());
    app.mount(root);
    return {
      shell: () => shell.value,
      update: (value) => {
        props.value = value;
      },
      destroy: () => app.unmount(),
    };
  };
}
