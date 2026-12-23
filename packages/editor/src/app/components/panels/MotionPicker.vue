<script setup lang="ts">
import {
  mountVersionEditor,
  mountBitmapEditor,
  mountSvgPartEditor,
  resolvePartMaterial as partMaterial,
} from "@ek-aiot/2d-editor-core";

import { computed, ref, inject, nextTick, watchEffect, watch } from "vue";
import {
  motionChoices,
  getNodeDeviceBinding,
  type MotionChoice,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { motionNavigationKey, rotationEditorKey } from "../../rotationEditor";
import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
const props = defineProps<{
  node: NodeInstance;
  request?: import("@ek-aiot/2d-editor-core").MotionRequest;
}>();
defineEmits<{ bind: [] }>();
const editor = inject(rotationEditorKey)!;
const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);
const store = useEditorScopedStore();
const bound = computed(() =>
  getNodeDeviceBinding({ dataSources: store.dataSources }, props.node.id),
);
const open = ref(false),
  query = ref("");
const root = ref<HTMLElement>();
const source = computed(() => store.materials.find((m) => m.type === props.node.type));
const material = computed(() => partMaterial(props.node, source.value, store.materials));
const partRoot = ref<HTMLElement>();
watchEffect((cleanup) => {
  const node = props.node;
  if (partRoot.value)
    cleanup(
      mountSvgPartEditor(partRoot.value, runtime.locale === "en-US", node, source.value, (part) =>
        store.setSvgPart(node.id, part),
      ),
    );
});
const versionRoot = ref<HTMLElement>();
const navigation = inject(motionNavigationKey, undefined);
watchEffect((cleanup) => {
  if (versionRoot.value)
    cleanup(
      mountVersionEditor(
        versionRoot.value,
        runtime.locale === "en-US",
        props.node,
        store.nodes,
        store.materials,
        navigation?.publisher,
        (command) => store.copyMotion(command),
      ),
    );
});
const bitmapRoot = ref<HTMLElement>();
watchEffect((cleanup) => {
  const node = props.node;
  if (bitmapRoot.value)
    cleanup(
      mountBitmapEditor(
        bitmapRoot.value,
        runtime.locale === "en-US",
        node,
        store.materials,
        (layers) => store.setBitmapLayers(node.id, layers),
        (asset) => store.setFrameAsset(node.id, asset),
      ),
    );
});
const groups = computed(() =>
  motionChoices(
    props.node.type,
    query.value,
    labels.value,
    material.value?.impeller,
    material.value?.valveHandle,
  ),
);
function toggle(show: boolean) {
  open.value = show;
  query.value = "";
  void nextTick(() => root.value?.querySelector<HTMLElement>(show ? "input" : "button")?.focus());
}
watch(
  () => props.request,
  (request) => {
    if (request) toggle(true);
  },
  { immediate: true },
);
function choose(choice: MotionChoice) {
  open.value = false;
  const selector = editor.picker.start(
    choice,
    props.node.id,
    props.node.motion?.rotation,
    props.request?.propertyId,
    material.value?.impeller,
    material.value?.valveHandle,
  );
  if (!selector) return;
  const panel = root.value?.closest('[role="tabpanel"]');
  void nextTick(() =>
    (
      panel?.querySelector<HTMLElement>("[name=continueTransform]") ??
      Array.from(panel?.querySelectorAll<HTMLElement>(selector) ?? []).pop()
    )?.focus(),
  );
}
</script>
<template>
  <div ref="root" class="ek-motion-picker" @keydown.esc.stop="toggle(false)">
    <button type="button" name="addMotion" :aria-expanded="open" @click="toggle(!open)">
      {{ labels.addMotion }}
    </button>
    <template v-if="open">
      <input
        v-model="query"
        type="search"
        name="motionSearch"
        :aria-label="labels.searchMotion"
        :placeholder="labels.searchMotion"
      />
      <span v-if="!groups.length" role="status">{{ labels.noMotion }}</span>
      <div v-for="group in groups" :key="group.title">
        <strong v-if="group.title">{{ group.title }}</strong>
        <button
          v-for="choice in group.items"
          :key="choice"
          type="button"
          :name="'motion-' + choice"
          @click="choose(choice)"
        >
          <i aria-hidden="true" :data-motion="choice" />{{ labels[choice]
          }}<span v-if="choice === 'svgRotation'"> · {{ material?.impeller?.svg?.name }}</span>
        </button>
      </div>
      <small
        v-if="
          !material?.impeller &&
          !material?.valveHandle &&
          node.type !== 'rect' &&
          !node.geometryData
        "
        >{{ labels.missingPart }}</small
      >
      <div ref="versionRoot" class="ek-svg-import break-all" />
      <div ref="bitmapRoot" class="ek-svg-import" />
      <div v-if="!material?.impeller" ref="partRoot" class="ek-svg-import" />
      <button
        v-if="!bound && !node.geometryData"
        type="button"
        name="motionBind"
        @click="$emit('bind')"
      >
        {{ labels.bindMotion }}
      </button>
    </template>
  </div>
</template>
