<script setup lang="ts">
import { classifyTopologyConnectionPort } from "@ek-aiot/2d-editor-core";
import { ArrowUpRight } from "@lucide/vue";
import { computed, ref } from "vue";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { ConnectionPort, NodeInstance } from "../../../../types/schema";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.visualConnectionPromotion);
const sourceNodeId = ref("");
const sourcePortId = ref("");
const targetNodeId = ref("");
const targetPortId = ref("");
const routeMode = ref<"orthogonal" | "free">("orthogonal");
const errorMessage = ref("");

function portsFor(nodeId: string): readonly ConnectionPort[] {
  return store.nodes.find((node) => node.id === nodeId)?.connectionPorts ?? [];
}

function compareNodes(
  left: Readonly<Pick<NodeInstance, "id" | "name">>,
  right: Readonly<Pick<NodeInstance, "id" | "name">>,
): number {
  return left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
}

function comparePorts(left: ConnectionPort, right: ConnectionPort): number {
  return left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
}

const sourceNodes = computed(() =>
  store.nodes
    .filter((node) =>
      node.connectionPorts?.some(
        (port) =>
          classifyTopologyConnectionPort({
            candidate: { node, port },
            connections: store.document.topologicalConnections,
          }) === "available",
      ),
    )
    .slice()
    .sort(compareNodes),
);

const sourcePorts = computed(() =>
  portsFor(sourceNodeId.value)
    .filter(
      (port) =>
        classifyTopologyConnectionPort({
          candidate: { node: { id: sourceNodeId.value }, port },
          connections: store.document.topologicalConnections,
        }) === "available",
    )
    .slice()
    .sort(comparePorts),
);

const selectedSource = computed(() => {
  const node = store.nodes.find((candidate) => candidate.id === sourceNodeId.value);
  const port = node?.connectionPorts?.find((candidate) => candidate.id === sourcePortId.value);
  return node && port ? { node, port } : null;
});

function isCompatibleTarget(
  node: Readonly<Pick<NodeInstance, "id">>,
  port: ConnectionPort,
): boolean {
  const source = selectedSource.value;
  if (!source) return false;
  return (
    classifyTopologyConnectionPort({
      candidate: { node, port },
      connections: store.document.topologicalConnections,
      source,
    }) === "available"
  );
}

const targetNodes = computed(() =>
  store.nodes
    .filter((node) => node.connectionPorts?.some((port) => isCompatibleTarget(node, port)))
    .slice()
    .sort(compareNodes),
);

const targetPorts = computed(() =>
  portsFor(targetNodeId.value)
    .filter((port) => isCompatibleTarget({ id: targetNodeId.value }, port))
    .slice()
    .sort(comparePorts),
);

const canPromote = computed(
  () =>
    props.editable &&
    props.node.type === "pipe_path" &&
    props.node.geometryData?.kind === "pipe_path" &&
    Boolean(sourceNodeId.value && sourcePortId.value && targetNodeId.value && targetPortId.value),
);

function resetTarget(): void {
  targetNodeId.value = "";
  targetPortId.value = "";
  errorMessage.value = "";
}

function selectSourceNode(event: Event): void {
  sourceNodeId.value = (event.target as HTMLSelectElement).value;
  sourcePortId.value = "";
  resetTarget();
}

function selectSourcePort(event: Event): void {
  sourcePortId.value = (event.target as HTMLSelectElement).value;
  resetTarget();
}

function selectTargetNode(event: Event): void {
  targetNodeId.value = (event.target as HTMLSelectElement).value;
  targetPortId.value = "";
  errorMessage.value = "";
}

function selectTargetPort(event: Event): void {
  targetPortId.value = (event.target as HTMLSelectElement).value;
  errorMessage.value = "";
}

function promote(): void {
  if (!canPromote.value) return;
  const result = store.promoteVisualConnection({
    visualPipeNodeId: props.node.id,
    source: { nodeId: sourceNodeId.value, portId: sourcePortId.value },
    target: { nodeId: targetNodeId.value, portId: targetPortId.value },
    routeMode: routeMode.value,
    waypoints: [],
  });
  errorMessage.value =
    result.status === "failed" ? (result.domainError?.message ?? result.message) : "";
}
</script>

<template>
  <section class="space-y-2 border-t border-[var(--ek-panel-border)] pt-3">
    <div :class="ui.sectionTitle">{{ messages.title }}</div>

    <label class="block">
      <div :class="ui.fieldLabel">{{ messages.sourceNode }}</div>
      <select
        name="promotion-source-node"
        :aria-label="messages.sourceNode"
        :class="ui.input"
        :disabled="!editable"
        :value="sourceNodeId"
        @change="selectSourceNode"
      >
        <option value="">{{ messages.selectNode }}</option>
        <option v-for="candidate in sourceNodes" :key="candidate.id" :value="candidate.id">
          {{ candidate.name }} ({{ candidate.id }})
        </option>
      </select>
    </label>

    <label class="block">
      <div :class="ui.fieldLabel">{{ messages.sourcePort }}</div>
      <select
        name="promotion-source-port"
        :aria-label="messages.sourcePort"
        :class="ui.input"
        :disabled="!editable || !sourceNodeId"
        :value="sourcePortId"
        @change="selectSourcePort"
      >
        <option value="">{{ messages.selectPort }}</option>
        <option v-for="port in sourcePorts" :key="port.id" :value="port.id">
          {{ port.name }} ({{ port.id }})
        </option>
      </select>
    </label>

    <label class="block">
      <div :class="ui.fieldLabel">{{ messages.targetNode }}</div>
      <select
        name="promotion-target-node"
        :aria-label="messages.targetNode"
        :class="ui.input"
        :disabled="!editable || !sourcePortId"
        :value="targetNodeId"
        @change="selectTargetNode"
      >
        <option value="">{{ messages.selectNode }}</option>
        <option v-for="candidate in targetNodes" :key="candidate.id" :value="candidate.id">
          {{ candidate.name }} ({{ candidate.id }})
        </option>
      </select>
    </label>

    <label class="block">
      <div :class="ui.fieldLabel">{{ messages.targetPort }}</div>
      <select
        name="promotion-target-port"
        :aria-label="messages.targetPort"
        :class="ui.input"
        :disabled="!editable || !targetNodeId"
        :value="targetPortId"
        @change="selectTargetPort"
      >
        <option value="">{{ messages.selectPort }}</option>
        <option v-for="port in targetPorts" :key="port.id" :value="port.id">
          {{ port.name }} ({{ port.id }})
        </option>
      </select>
    </label>

    <div :class="ui.fieldLabel">{{ messages.mode }}</div>
    <div class="grid w-full grid-cols-2 gap-1" role="group" :aria-label="messages.mode">
      <button
        v-for="mode in ['orthogonal', 'free'] as const"
        :key="mode"
        type="button"
        class="min-h-11 min-w-0 rounded border px-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        :class="
          routeMode === mode
            ? 'border-[var(--ek-accent)] bg-[var(--ek-accent-soft)] text-[var(--ek-text-primary)]'
            : 'border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] text-[var(--ek-text-primary)] hover:border-[var(--ek-accent)]'
        "
        :disabled="!editable"
        :aria-pressed="routeMode === mode"
        @click="routeMode = mode"
      >
        {{ mode === "orthogonal" ? messages.orthogonal : messages.free }}
      </button>
    </div>

    <div v-if="errorMessage" :class="ui.warningText" role="alert">{{ errorMessage }}</div>
    <button
      type="button"
      data-promote-connection
      class="flex min-h-11 w-full min-w-0 items-center justify-center gap-2"
      :class="ui.buttonSecondary"
      :disabled="!canPromote"
      @click="promote"
    >
      <ArrowUpRight :size="14" aria-hidden="true" />
      <span>{{ messages.promote }}</span>
    </button>
  </section>
</template>
