<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { Plus } from "@lucide/vue";
import {
  createDefaultMotionRule,
  motionPickerCatalog,
  resolveImpeller,
  resolvePartMaterial,
  type MotionPickerCatalogItem,
  type MotionRequest,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "../../../components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "../../../components/ui/popover";
import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import {
  applyDefaultMotionRuleToStore,
  resolveMotionChoiceAnimation,
  resolveMotionChoiceIcon,
} from "./motion/motionUiHelpers";

const props = withDefaults(
  defineProps<{
    node: NodeInstance;
    editable?: boolean;
    request?: MotionRequest;
    variant?: "primary" | "compact";
  }>(),
  {
    editable: true,
    request: undefined,
    variant: "compact",
  },
);

const emit = defineEmits<{
  selectRule: [ruleId: string];
  requestConsumed: [];
}>();

const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const mp = computed(() => runtime.messages.motionPanel);
const labels = computed(() => runtime.messages.sidebar.rotationFeedback);

const open = ref(false);
const query = ref("");
const pendingPropertyId = ref<string | undefined>(undefined);
const popoverBodyRef = ref<HTMLElement | null>(null);
const triggerWrapRef = ref<HTMLElement | null>(null);

const sourceMaterial = computed(() =>
  store.materials.find((material) => material.type === props.node.type),
);
const resolvedMaterial = computed(() =>
  resolvePartMaterial(props.node, sourceMaterial.value, store.materials),
);
const resolvedImpeller = computed(() => resolveImpeller(props.node, resolvedMaterial.value));

const catalog = computed(() => {
  void store.documentRevision;
  return motionPickerCatalog({
    node: props.node,
    document: store.document,
    materials: store.materials,
    material: resolvedMaterial.value,
    locale: runtime.locale,
  });
});

function focusSearchInput(): void {
  void nextTick(() => {
    const input = popoverBodyRef.value?.querySelector<HTMLInputElement>('input[role="combobox"]');
    input?.focus();
  });
}

function handleOpenAutoFocus(event: Event): void {
  event.preventDefault();
  focusSearchInput();
}

function closePicker(): void {
  open.value = false;
  void nextTick(() => {
    triggerWrapRef.value?.querySelector<HTMLButtonElement>("button")?.focus();
  });
}

onMounted(() => {
  if (open.value) focusSearchInput();
});

watch(open, (isOpen) => {
  if (isOpen) {
    focusSearchInput();
  } else {
    query.value = "";
    pendingPropertyId.value = undefined;
  }
});

watch(
  () => props.editable,
  (isEditable) => {
    if (!isEditable) open.value = false;
  },
);

watch(
  () => props.request,
  (request) => {
    if (request && !request.locate && props.editable && request.nodeId === props.node.id) {
      pendingPropertyId.value = request.propertyId;
      open.value = true;
      emit("requestConsumed");
    }
  },
  { immediate: true },
);

function choose(item: MotionPickerCatalogItem): void {
  if (!props.editable) return;
  const propertyId = pendingPropertyId.value ?? props.request?.propertyId;
  open.value = false;

  if (item.singleton && item.configured && item.existingRuleId) {
    emit("selectRule", item.existingRuleId);
    return;
  }

  const created = createDefaultMotionRule(item.choice, {
    node: props.node,
    document: store.document,
    materials: store.materials,
    material: resolvedMaterial.value,
    propertyId,
    locale: runtime.locale,
  });
  if (!created) return;

  applyDefaultMotionRuleToStore(store, props.node.id, created);
  emit("selectRule", created.targetRuleId);
}
</script>

<template>
  <Popover v-model:open="open">
    <span ref="triggerWrapRef" class="inline-flex">
      <PopoverTrigger as-child>
        <Button
          type="button"
          name="addMotion"
          data-testid="motion-add-trigger"
          data-ek-ui-control=""
          :variant="props.variant === 'primary' ? 'default' : 'outline'"
          size="sm"
          :disabled="!props.editable || !catalog.available"
          :aria-expanded="open"
        >
          <Plus :size="14" aria-hidden="true" />
          <span>{{ mp.addMotionAction }}</span>
        </Button>
      </PopoverTrigger>
    </span>
    <PopoverContent
      v-if="props.editable && catalog.available"
      class="ek-motion-picker-popover"
      align="end"
      :side-offset="6"
      data-testid="motion-picker-popover"
      @open-auto-focus="handleOpenAutoFocus"
      @keydown.stop
    >
      <div ref="popoverBodyRef">
        <Command v-model="query" @escape="closePicker">
          <CommandInput
            name="motionSearch"
            data-testid="motion-picker-search"
            :placeholder="mp.searchPlaceholder"
            :aria-label="labels.searchMotion"
          />
          <CommandList>
            <CommandEmpty data-testid="motion-picker-empty">
              {{ mp.noMatchingMotion }}
            </CommandEmpty>
            <CommandGroup
              v-for="group in catalog.groups"
              :key="group.id"
              :heading="group.title"
              :data-picker-group="group.id"
            >
              <CommandItem
                v-for="item in group.items"
                :key="item.choice"
                :value="item.choice"
                :label="item.label"
                :keywords="item.keywords"
                :name="'motion-' + item.choice"
                :data-motion-choice="item.choice"
                :data-testid="'motion-choice-' + item.choice"
                @select="choose(item)"
              >
                <span class="ek-motion-picker-item-icon" aria-hidden="true">
                  <component
                    :is="resolveMotionChoiceIcon(item.choice)"
                    :size="14"
                    :data-motion-anim="resolveMotionChoiceAnimation(item.choice)"
                  />
                </span>
                <span class="ek-motion-picker-item-label">
                  {{ item.label }}
                  <template v-if="item.choice === 'svgRotation' && resolvedImpeller?.svg?.name">
                    · {{ resolvedImpeller.svg.name }}
                  </template>
                </span>
                <Badge
                  v-if="item.singleton && item.configured"
                  variant="secondary"
                  data-testid="motion-picker-configured-badge"
                >
                  {{ mp.configuredBadge }}
                </Badge>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </div>
    </PopoverContent>
  </Popover>
</template>
