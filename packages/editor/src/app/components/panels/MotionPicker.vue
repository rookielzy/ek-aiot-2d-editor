<script setup lang="ts">
import { computed, ref, inject, nextTick, watch } from "vue";
import {
  motionChoices,
  getNodeDeviceBinding,
  type MotionChoice,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";
import { rotationEditorKey } from "../../rotationEditor";
import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
const props = defineProps<{
  node: NodeInstance;
  propertyId?: string;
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
const groups = computed(() => motionChoices(props.node.type, query.value, labels.value));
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
  if (choice === "rotation" || choice === "indicator") {
    editor.open(props.node.id, props.node.motion?.rotation);
    if (choice === "indicator" || props.propertyId)
      editor.changeFeedback(props.propertyId ? { propertyId: props.propertyId } : {});
    return;
  }
  const selector = editor.picker.start({ choice, propertyId: props.propertyId });
  const panel = root.value?.closest('[role="tabpanel"]');
  void nextTick(() =>
    Array.from(panel?.querySelectorAll<HTMLElement>(selector) ?? [])
      .pop()
      ?.focus(),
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
          <i aria-hidden="true" :data-motion="choice" />{{ labels[choice] }}
        </button>
      </div>
      <small v-if="node.type !== 'pipe_path'">{{ labels.missingPart }}</small>
      <button
        v-if="!bound && node.type !== 'pipe_path'"
        type="button"
        name="motionBind"
        @click="$emit('bind')"
      >
        {{ labels.bindMotion }}
      </button>
    </template>
  </div>
</template>
