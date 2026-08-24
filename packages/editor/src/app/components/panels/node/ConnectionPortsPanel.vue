<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Check, Pencil } from "@lucide/vue";
import {
  isInstanceConnectionPortEditableNode,
  type DeepReadonly,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";

const props = defineProps<{ node: DeepReadonly<NodeInstance>; editable: boolean }>();
const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.nodeBusiness);
const ports = computed(() => props.node.connectionPorts ?? []);
const objectRenderType = computed(
  () =>
    store.materials.find((material) => material.type === props.node.type)?.defaultVisual.renderType,
);
const available = computed(
  () =>
    props.editable &&
    ports.value.length > 0 &&
    isInstanceConnectionPortEditableNode(props.node, objectRenderType.value ?? null),
);
const active = computed(
  () => available.value && uiRuntime.connectionPortEditTarget?.nodeId === props.node.id,
);
const selectedPort = computed(() =>
  active.value
    ? (ports.value.find((port) => port.id === uiRuntime.connectionPortEditTarget?.selectedPortId) ??
      null)
    : null,
);
const duplicateNames = computed(() => {
  const counts = new Map<string, number>();
  for (const port of ports.value) {
    const name = port.name.trim();
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
});
const nameDraft = ref("");
const descriptionDraft = ref("");
const nameEditing = ref(false);
const descriptionEditing = ref(false);

function resetDrafts(): void {
  nameDraft.value = selectedPort.value?.name ?? "";
  descriptionDraft.value = selectedPort.value?.description ?? "";
  nameEditing.value = false;
  descriptionEditing.value = false;
}

watch(selectedPort, resetDrafts, { immediate: true });

function enter(): void {
  const firstPort = ports.value[0];
  if (!available.value || !firstPort) return;
  uiRuntime.setConnectionPortEditTarget({ nodeId: props.node.id, selectedPortId: firstPort.id });
}

function selectPort(portId: string): void {
  if (!active.value) return;
  uiRuntime.setConnectionPortEditTarget({ nodeId: props.node.id, selectedPortId: portId });
}

function done(): void {
  uiRuntime.setConnectionPortEditTarget(null);
}

function commit(field: "name" | "description"): void {
  const port = selectedPort.value;
  const editing = field === "name" ? nameEditing : descriptionEditing;
  if (!port || !editing.value) return;
  editing.value = false;
  const value = field === "name" ? nameDraft.value : descriptionDraft.value;
  const result = store.patchInstanceConnectionPort({
    nodeId: props.node.id,
    portId: port.id,
    patch: field === "name" ? { name: value } : { description: value },
  });
  if (result.status === "changed") {
    if (field === "name") nameDraft.value = value.trim();
    else descriptionDraft.value = value.trim();
    return;
  }
  resetDrafts();
}

function cancel(field: "name" | "description"): void {
  if (field === "name") {
    nameEditing.value = false;
    nameDraft.value = selectedPort.value?.name ?? "";
  } else {
    descriptionEditing.value = false;
    descriptionDraft.value = selectedPort.value?.description ?? "";
  }
}

function onKeydown(field: "name" | "description", event: KeyboardEvent): void {
  if (event.key === "Enter") {
    event.preventDefault();
    commit(field);
  } else if (event.key === "Escape") {
    event.preventDefault();
    cancel(field);
  }
}

function onNameInput(event: Event): void {
  nameEditing.value = true;
  nameDraft.value = (event.target as HTMLInputElement).value;
}

function onDescriptionInput(event: Event): void {
  descriptionEditing.value = true;
  descriptionDraft.value = (event.target as HTMLInputElement).value;
}
</script>

<template>
  <div v-if="available" :class="ui.card" data-testid="connection-ports-panel">
    <div class="flex items-center justify-between gap-2">
      <div>
        <div :class="ui.fieldLabel">{{ messages.connectionPorts }}</div>
        <div class="mt-0.5 text-[11px] text-[var(--ek-text-muted)]">
          {{ messages.portCount.replace("{count}", String(ports.length)) }}
        </div>
      </div>
      <button v-if="!active" type="button" :class="ui.buttonSecondaryCompact" @click="enter">
        <Pencil :size="13" aria-hidden="true" />
        {{ messages.editPorts }}
      </button>
      <button v-else type="button" :class="ui.buttonPrimary" @click="done">
        <Check :size="13" aria-hidden="true" />
        {{ messages.done }}
      </button>
    </div>

    <template v-if="active">
      <div class="mt-2 grid gap-1">
        <button
          v-for="port in ports"
          :key="port.id"
          type="button"
          class="flex min-h-8 items-center justify-between rounded border px-2 py-1 text-left text-xs"
          :class="
            selectedPort?.id === port.id
              ? 'border-[var(--ek-accent)] bg-[var(--ek-accent-soft)]'
              : 'border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)]'
          "
          :data-conflict="duplicateNames.get(port.name.trim())! > 1 || undefined"
          @click="selectPort(port.id)"
        >
          <span>{{ port.name }}</span>
          <span v-if="duplicateNames.get(port.name.trim())! > 1" :class="ui.warningText">
            {{ messages.nameConflict }}
          </span>
        </button>
      </div>

      <div v-if="selectedPort" class="mt-2 space-y-2">
        <div>
          <div :class="ui.fieldLabel">{{ messages.portId }}</div>
          <code class="block break-all text-[11px] text-[var(--ek-text-muted)]">{{
            selectedPort.id
          }}</code>
        </div>
        <label class="block">
          <div :class="ui.fieldLabel">{{ messages.portName }}</div>
          <input
            data-testid="connection-port-name"
            :class="ui.inputCompact"
            :value="nameDraft"
            @focus="nameEditing = true"
            @input="onNameInput"
            @blur="commit('name')"
            @keydown="onKeydown('name', $event)"
          />
        </label>
        <label class="block">
          <div :class="ui.fieldLabel">{{ messages.portDescription }}</div>
          <input
            data-testid="connection-port-description"
            :class="ui.inputCompact"
            :value="descriptionDraft"
            @focus="descriptionEditing = true"
            @input="onDescriptionInput"
            @blur="commit('description')"
            @keydown="onKeydown('description', $event)"
          />
        </label>
      </div>
    </template>
  </div>
</template>
