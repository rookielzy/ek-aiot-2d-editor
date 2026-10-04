<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Check, Pencil, Plus, Trash2, X } from "@lucide/vue";
import {
  connectionPortAngleToOutward,
  connectionPortOutwardToAngle,
  connectionPortPercentToPosition,
  connectionPortPositionToPercent,
  createDefaultConnectionPortCatalog,
  FIRST_ENABLED_CONNECTION_CATEGORY,
  isInstanceConnectionPortEditableNode,
  isTopologyPortOccupied,
  resolveConnectionPortCatalog,
  type ConnectionPortRoleType,
  type DeepReadonly,
  type NodeInstance,
  type UpdateInstanceConnectionPortPatch,
} from "@ek-aiot/2d-editor-core";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { useControlDraftSession } from "../../../composables/useControlDraftSession";

const props = defineProps<{ node: DeepReadonly<NodeInstance>; editable: boolean }>();
const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.nodeBusiness);
const catalog = computed(() =>
  uiRuntime.connectionPortCatalog
    ? resolveConnectionPortCatalog(uiRuntime.connectionPortCatalog)
    : createDefaultConnectionPortCatalog({
        processPipingLabel: messages.value.categoryProcessPiping,
        waterLabel: messages.value.mediumWater,
      }),
);
const authoringCategory = computed(
  () => catalog.value.categories.find(({ id }) => id === FIRST_ENABLED_CONNECTION_CATEGORY)!,
);
const ports = computed(() => props.node.connectionPorts ?? []);
const objectRenderType = computed(
  () =>
    store.materials.find((material) => material.type === props.node.type)?.defaultVisual.renderType,
);
const available = computed(
  () =>
    props.editable &&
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
function isPortOccupied(portId: string): boolean {
  return isTopologyPortOccupied(store.document.topologicalConnections, {
    nodeId: props.node.id,
    portId,
  });
}
const selectedPortOccupied = computed(() =>
  selectedPort.value ? isPortOccupied(selectedPort.value.id) : false,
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
const geometryEnabled = computed(() => active.value && selectedPort.value !== null);
const geometryTargetKey = computed(
  () => `connection-port:${props.node.id}:${selectedPort.value?.id ?? "none"}`,
);
const canonicalPositionPercent = computed(() =>
  selectedPort.value
    ? (connectionPortPositionToPercent(selectedPort.value.position) ?? { x: 0, y: 0 })
    : { x: 0, y: 0 },
);
const canonicalAngle = computed(() =>
  selectedPort.value ? (connectionPortOutwardToAngle(selectedPort.value.outward) ?? 0) : 0,
);

type GeometryField = "x" | "y" | "angle";

function parseDraftNumber(raw: string): number {
  return raw.trim().length > 0 ? Number(raw) : Number.NaN;
}

function resolveGeometryPatch(
  field: GeometryField,
  raw: string,
): Pick<UpdateInstanceConnectionPortPatch, "position" | "outward"> | null {
  const value = parseDraftNumber(raw);
  if (field === "angle") {
    const outward = connectionPortAngleToOutward(value);
    return outward ? { outward } : null;
  }
  const percent = canonicalPositionPercent.value;
  const position = connectionPortPercentToPosition({
    x: field === "x" ? value : percent.x,
    y: field === "y" ? value : percent.y,
  });
  return position ? { position } : null;
}

function createGeometryProjection(field: GeometryField, raw: string) {
  const patch = resolveGeometryPatch(field, raw) ?? {
    position: { x: Number.NaN, y: Number.NaN },
  };
  return {
    kind: "connection-port-geometry" as const,
    nodeId: props.node.id,
    portId: selectedPort.value?.id ?? "",
    patch,
  };
}

function commitGeometry(field: GeometryField, raw: string) {
  const port = selectedPort.value;
  const patch = resolveGeometryPatch(field, raw);
  if (!port || !patch) return { status: "failed" as const };
  return store.patchInstanceConnectionPort({
    nodeId: props.node.id,
    portId: port.id,
    catalog: catalog.value,
    patch,
  });
}

const positionXDraft = useControlDraftSession({
  targetKey: geometryTargetKey,
  fieldKey: "connection-port.position.x",
  enabled: geometryEnabled,
  canonicalValue: computed(() => String(canonicalPositionPercent.value.x)),
  createProjection: (raw) => createGeometryProjection("x", raw),
  commit: (raw) => commitGeometry("x", raw),
});
const positionYDraft = useControlDraftSession({
  targetKey: geometryTargetKey,
  fieldKey: "connection-port.position.y",
  enabled: geometryEnabled,
  canonicalValue: computed(() => String(canonicalPositionPercent.value.y)),
  createProjection: (raw) => createGeometryProjection("y", raw),
  commit: (raw) => commitGeometry("y", raw),
});
const angleDraft = useControlDraftSession({
  targetKey: geometryTargetKey,
  fieldKey: "connection-port.outward",
  enabled: geometryEnabled,
  canonicalValue: computed(() => String(canonicalAngle.value)),
  createProjection: (raw) => createGeometryProjection("angle", raw),
  commit: (raw) => commitGeometry("angle", raw),
});
const positionXValue = computed(() => positionXDraft.value.value);
const positionYValue = computed(() => positionYDraft.value.value);
const angleValue = computed(() => angleDraft.value.value);

function onPositionXInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!positionXDraft.input(input.value)) input.value = positionXDraft.value.value;
}

function onPositionYInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!positionYDraft.input(input.value)) input.value = positionYDraft.value.value;
}

function onAngleInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!angleDraft.input(input.value)) input.value = angleDraft.value.value;
}
const placement = computed(() => uiRuntime.connectionPortEditTarget?.placement);
const placementProposal = computed(() =>
  typeof placement.value === "object" ? placement.value : null,
);
const newPortName = ref("");
const newPortDescription = ref("");
const newPortRole = ref<ConnectionPortRoleType | "">("");
const newPortMedium = ref("");
const newPortX = ref(50);
const newPortY = ref(50);
const newPortAngle = ref(0);
const draftValid = computed(
  () =>
    newPortName.value.trim().length > 0 &&
    newPortRole.value !== "" &&
    Number.isFinite(newPortX.value) &&
    newPortX.value >= 0 &&
    newPortX.value <= 100 &&
    Number.isFinite(newPortY.value) &&
    newPortY.value >= 0 &&
    newPortY.value <= 100 &&
    Number.isFinite(newPortAngle.value),
);

function nextDefaultName(): string {
  const names = new Set(ports.value.map((port) => port.name.trim()));
  for (let index = 1; ; index += 1) {
    const candidate = messages.value.defaultPortName.replace("{index}", String(index));
    if (!names.has(candidate)) return candidate;
  }
}

function resetNewPortDraft(): void {
  newPortName.value = nextDefaultName();
  newPortDescription.value = "";
  newPortRole.value = "";
  newPortMedium.value = "";
  const proposal = placementProposal.value;
  newPortX.value = proposal ? proposal.position.x * 100 : 50;
  newPortY.value = proposal ? proposal.position.y * 100 : 50;
  newPortAngle.value = proposal
    ? (Math.atan2(proposal.outward.y, proposal.outward.x) * 180) / Math.PI
    : 0;
  if (newPortAngle.value < 0) newPortAngle.value += 360;
}

function resetDrafts(): void {
  nameDraft.value = selectedPort.value?.name ?? "";
  descriptionDraft.value = selectedPort.value?.description ?? "";
  nameEditing.value = false;
  descriptionEditing.value = false;
}

watch(selectedPort, resetDrafts, { immediate: true });
watch(placementProposal, (proposal, previous) => {
  if (proposal && proposal !== previous) resetNewPortDraft();
});

function enter(): void {
  const firstPort = ports.value[0];
  if (!available.value) return;
  uiRuntime.setConnectionPortEditTarget({
    nodeId: props.node.id,
    ...(firstPort ? { selectedPortId: firstPort.id } : {}),
  });
}

function startPlacement(): void {
  if (!active.value) return;
  resetNewPortDraft();
  uiRuntime.setConnectionPortEditTarget({ nodeId: props.node.id, placement: "placing" });
}

function cancelPlacement(): void {
  if (!active.value) return;
  uiRuntime.setConnectionPortEditTarget({ nodeId: props.node.id });
}

function confirmPlacement(): void {
  if (!placementProposal.value || !draftValid.value || newPortRole.value === "") return;
  const radians = (newPortAngle.value * Math.PI) / 180;
  const outwardX = Math.cos(radians);
  const outwardY = Math.sin(radians);
  const result = store.addInstanceConnectionPort({
    nodeId: props.node.id,
    catalog: catalog.value,
    port: {
      name: newPortName.value,
      description: newPortDescription.value,
      role: newPortRole.value,
      medium: newPortMedium.value || null,
      position: { x: newPortX.value / 100, y: newPortY.value / 100 },
      outward: {
        x: Math.abs(outwardX) < 1e-12 ? 0 : outwardX,
        y: Math.abs(outwardY) < 1e-12 ? 0 : outwardY,
      },
    },
  });
  if (result.status !== "changed") return;
  uiRuntime.setConnectionPortEditTarget({
    nodeId: props.node.id,
    selectedPortId: result.output?.portId,
  });
}

function selectPort(portId: string): void {
  if (!active.value) return;
  uiRuntime.setConnectionPortEditTarget({ nodeId: props.node.id, selectedPortId: portId });
}

function done(): void {
  uiRuntime.setConnectionPortEditTarget(null);
}

function deleteSelectedPort(): void {
  const port = selectedPort.value;
  if (!port || selectedPortOccupied.value) return;
  const result = store.deleteInstanceConnectionPort({ nodeId: props.node.id, portId: port.id });
  if (result.status !== "changed") return;
  const nextPort = ports.value.find((candidate) => candidate.id !== port.id);
  uiRuntime.setConnectionPortEditTarget({
    nodeId: props.node.id,
    ...(nextPort ? { selectedPortId: nextPort.id } : {}),
  });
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
    catalog: catalog.value,
    patch: field === "name" ? { name: value } : { description: value },
  });
  if (result.status === "changed") {
    if (field === "name") nameDraft.value = value.trim();
    else descriptionDraft.value = value.trim();
    return;
  }
  resetDrafts();
}

function unavailableHistoricalValue(value: string): string {
  return messages.value.unavailableHistoricalValue.replace("{value}", value);
}

function commitSemanticPatch(patch: UpdateInstanceConnectionPortPatch, event: Event): void {
  const port = selectedPort.value;
  if (!port || selectedPortOccupied.value) return;
  const result = store.patchInstanceConnectionPort({
    nodeId: props.node.id,
    portId: port.id,
    catalog: catalog.value,
    patch,
  });
  if (result.status === "changed" || result.status === "no-op") return;
  const select = event.target;
  if (!(select instanceof HTMLSelectElement)) return;
  if (Object.prototype.hasOwnProperty.call(patch, "role")) select.value = port.role;
  if (Object.prototype.hasOwnProperty.call(patch, "category")) select.value = port.category;
  if (Object.prototype.hasOwnProperty.call(patch, "medium")) select.value = port.medium ?? "";
}

function onExistingRoleChange(event: Event): void {
  const select = event.target as HTMLSelectElement;
  commitSemanticPatch({ role: select.value as ConnectionPortRoleType }, event);
}

function onExistingCategoryChange(event: Event): void {
  const select = event.target as HTMLSelectElement;
  commitSemanticPatch({ category: select.value }, event);
}

function onExistingMediumChange(event: Event): void {
  const select = event.target as HTMLSelectElement;
  commitSemanticPatch({ medium: select.value || null }, event);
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
      <div class="mt-2 flex items-center justify-end gap-1">
        <button
          type="button"
          :class="[ui.buttonSecondaryCompact, 'grid h-8 w-8 place-items-center p-0']"
          :title="messages.addPort"
          :aria-label="messages.addPort"
          data-testid="connection-port-add"
          @click="startPlacement"
        >
          <Plus :size="15" aria-hidden="true" />
        </button>
      </div>

      <div v-if="placement" class="mt-2 space-y-2" @keydown.esc.prevent="cancelPlacement">
        <div v-if="placement === 'placing'" class="text-xs text-[var(--ek-text-muted)]">
          {{ messages.placePortHint }}
        </div>
        <template v-else>
          <label class="block">
            <div :class="ui.fieldLabel">{{ messages.portName }}</div>
            <input v-model="newPortName" :class="ui.inputCompact" />
          </label>
          <label class="block">
            <div :class="ui.fieldLabel">{{ messages.portDescription }}</div>
            <input v-model="newPortDescription" :class="ui.inputCompact" />
          </label>
          <label class="block">
            <div :class="ui.fieldLabel">{{ messages.portRole }}</div>
            <select
              v-model="newPortRole"
              :class="ui.inputCompact"
              data-testid="connection-port-role"
              :aria-label="messages.portRole"
            >
              <option value="">{{ messages.selectRole }}</option>
              <option value="inlet">{{ messages.roleInlet }}</option>
              <option value="outlet">{{ messages.roleOutlet }}</option>
              <option value="bidirectional">{{ messages.roleBidirectional }}</option>
            </select>
          </label>
          <div>
            <div :class="ui.fieldLabel">{{ messages.portCategory }}</div>
            <div class="text-xs">{{ authoringCategory.label }}</div>
          </div>
          <label class="block">
            <div :class="ui.fieldLabel">{{ messages.portMedium }}</div>
            <select
              v-model="newPortMedium"
              :class="ui.inputCompact"
              data-testid="connection-port-medium"
              :aria-label="messages.portMedium"
            >
              <option value="">{{ messages.mediumUnspecified }}</option>
              <option v-for="item in catalog.media" :key="item.id" :value="item.id">
                {{ item.label }}
              </option>
            </select>
          </label>
          <div class="grid grid-cols-3 gap-2">
            <label>
              <div :class="ui.fieldLabel">{{ messages.positionX }}</div>
              <input
                v-model.number="newPortX"
                type="number"
                min="0"
                max="100"
                :class="ui.inputCompact"
              />
            </label>
            <label>
              <div :class="ui.fieldLabel">{{ messages.positionY }}</div>
              <input
                v-model.number="newPortY"
                type="number"
                min="0"
                max="100"
                :class="ui.inputCompact"
              />
            </label>
            <label>
              <div :class="ui.fieldLabel">{{ messages.directionAngle }}</div>
              <input v-model.number="newPortAngle" type="number" :class="ui.inputCompact" />
            </label>
          </div>
        </template>
        <div class="flex justify-end gap-2">
          <button
            type="button"
            :class="ui.buttonSecondaryCompact"
            data-testid="connection-port-cancel"
            @click="cancelPlacement"
          >
            <X :size="13" aria-hidden="true" />
            {{ messages.cancel }}
          </button>
          <button
            v-if="placement !== 'placing'"
            type="button"
            :class="ui.buttonPrimary"
            :disabled="!draftValid"
            data-testid="connection-port-confirm"
            @click="confirmPlacement"
          >
            <Check :size="13" aria-hidden="true" />
            {{ messages.confirm }}
          </button>
        </div>
      </div>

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
          :data-port-id="port.id"
          :data-occupied="isPortOccupied(port.id) || undefined"
          @click="selectPort(port.id)"
        >
          <span>{{ port.name }}</span>
          <span v-if="duplicateNames.get(port.name.trim())! > 1" :class="ui.warningText">
            {{ messages.nameConflict }}
          </span>
          <span v-else-if="isPortOccupied(port.id)" :class="ui.warningText">
            {{ messages.occupiedPortStatus }}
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
        <div class="grid grid-cols-3 gap-2">
          <label>
            <div :class="ui.fieldLabel">{{ messages.positionX }}</div>
            <input
              data-testid="connection-port-position-x"
              type="number"
              min="0"
              max="100"
              :class="ui.inputCompact"
              :value="positionXValue"
              @input="onPositionXInput"
              @blur="positionXDraft.onBlur"
              @keydown="positionXDraft.onKeydown"
            />
          </label>
          <label>
            <div :class="ui.fieldLabel">{{ messages.positionY }}</div>
            <input
              data-testid="connection-port-position-y"
              type="number"
              min="0"
              max="100"
              :class="ui.inputCompact"
              :value="positionYValue"
              @input="onPositionYInput"
              @blur="positionYDraft.onBlur"
              @keydown="positionYDraft.onKeydown"
            />
          </label>
          <label>
            <div :class="ui.fieldLabel">{{ messages.directionAngle }}</div>
            <input
              data-testid="connection-port-direction-angle"
              type="number"
              :class="ui.inputCompact"
              :value="angleValue"
              @input="onAngleInput"
              @blur="angleDraft.onBlur"
              @keydown="angleDraft.onKeydown"
            />
          </label>
        </div>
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
        <label class="block">
          <div :class="ui.fieldLabel">{{ messages.portRole }}</div>
          <select
            data-testid="connection-port-existing-role"
            :aria-label="messages.portRole"
            :class="ui.inputCompact"
            :value="selectedPort.role"
            :disabled="selectedPortOccupied"
            @change="onExistingRoleChange"
          >
            <option value="inlet">{{ messages.roleInlet }}</option>
            <option value="outlet">{{ messages.roleOutlet }}</option>
            <option value="bidirectional">{{ messages.roleBidirectional }}</option>
          </select>
        </label>
        <label class="block">
          <div :class="ui.fieldLabel">{{ messages.portCategory }}</div>
          <select
            data-testid="connection-port-existing-category"
            :aria-label="messages.portCategory"
            :class="ui.inputCompact"
            :value="selectedPort.category"
            :disabled="selectedPortOccupied"
            @change="onExistingCategoryChange"
          >
            <option
              v-if="selectedPort.category !== FIRST_ENABLED_CONNECTION_CATEGORY"
              :value="selectedPort.category"
              disabled
            >
              {{
                unavailableHistoricalValue(
                  catalog.categories.find(({ id }) => id === selectedPort?.category)?.label ??
                    selectedPort.category,
                )
              }}
            </option>
            <option :value="FIRST_ENABLED_CONNECTION_CATEGORY">
              {{ authoringCategory.label }}
            </option>
          </select>
        </label>
        <label class="block">
          <div :class="ui.fieldLabel">{{ messages.portMedium }}</div>
          <select
            data-testid="connection-port-existing-medium"
            :aria-label="messages.portMedium"
            :class="ui.inputCompact"
            :value="selectedPort.medium ?? ''"
            :disabled="selectedPortOccupied"
            @change="onExistingMediumChange"
          >
            <option
              v-if="
                selectedPort.medium && !catalog.media.some(({ id }) => id === selectedPort?.medium)
              "
              :value="selectedPort.medium"
              disabled
            >
              {{ unavailableHistoricalValue(selectedPort.medium) }}
            </option>
            <option value="">{{ messages.mediumUnspecified }}</option>
            <option v-for="item in catalog.media" :key="item.id" :value="item.id">
              {{ item.label }}
            </option>
          </select>
        </label>
        <div v-if="selectedPortOccupied" :class="ui.warningText">
          {{ messages.occupiedPortSemanticsLocked }}
        </div>
        <div class="flex justify-end">
          <button
            type="button"
            :class="ui.buttonSecondaryCompact"
            :disabled="selectedPortOccupied"
            :title="messages.deletePort"
            data-testid="connection-port-delete"
            @click="deleteSelectedPort"
          >
            <Trash2 :size="13" aria-hidden="true" />
            {{ messages.deletePort }}
          </button>
        </div>
      </div>
    </template>
  </div>
</template>
