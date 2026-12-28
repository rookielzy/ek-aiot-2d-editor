<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { AlertCircle, CheckCircle2, FileUp, Layers, Plus, Upload } from "@lucide/vue";
import {
  EMPTY_SELECT_VALUE,
  buildSvgImportPlacement,
  canConfirmSvgImport,
  decodeSelectValue,
  defaultSvgPartName,
  encodeSelectValue,
  inspectSvg,
  resolveSvgImportNoteKind,
  stripSvgFileExtension,
  validateSvgFileSize,
  type MaterialItem,
  type SvgImportDraft,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { Input } from "../../../../components/ui/input";
import { Label } from "../../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import AssetDialogPortalScope from "./AssetDialogPortalScope.vue";

const props = defineProps<{
  open: boolean;
  editable: boolean;
}>();

const emit = defineEmits<{
  "update:open": [open: boolean];
  imported: [material: MaterialItem];
  place: [input: { materialType: string; dropWorld: { x: number; y: number } }];
}>();

const runtime = useEditorUiRuntime();
const ma = computed(() => runtime.messages.motionAssets);

const fileInputRef = ref<HTMLInputElement | null>(null);
const draft = ref<SvgImportDraft | null>(null);
const fileName = ref("");
const materialName = ref("");
const selectedCandidate = ref<string>(EMPTY_SELECT_VALUE);
const partName = ref("");
const errorMessage = ref("");
const importedMaterial = ref<MaterialItem | null>(null);
let activeReader: FileReader | undefined;

const candidateIndex = computed<number | null>(() => {
  const decoded = decodeSelectValue(selectedCandidate.value);
  if (decoded === "") return null;
  const parsed = Number(decoded);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
});

const isolatedPreview = computed(() => {
  if (!draft.value || candidateIndex.value === null) return "";
  try {
    return draft.value.isolate(candidateIndex.value);
  } catch {
    return "";
  }
});

const noteKind = computed(() => (draft.value ? resolveSvgImportNoteKind(draft.value) : null));

const canConfirm = computed(() => {
  if (!props.editable || !draft.value) return false;
  return canConfirmSvgImport(materialName.value, candidateIndex.value, partName.value);
});

function abortReader(): void {
  activeReader?.abort();
  activeReader = undefined;
}

function resetWizard(): void {
  abortReader();
  draft.value = null;
  fileName.value = "";
  materialName.value = "";
  selectedCandidate.value = EMPTY_SELECT_VALUE;
  partName.value = "";
  errorMessage.value = "";
  importedMaterial.value = null;
  if (fileInputRef.value) {
    fileInputRef.value.value = "";
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      resetWizard();
    }
  },
);

watch(
  () => props.editable,
  (isEditable) => {
    if (!isEditable && props.open) {
      emit("update:open", false);
    }
  },
);

onBeforeUnmount(() => {
  abortReader();
});

function triggerFileChoose(): void {
  if (!props.editable) return;
  fileInputRef.value?.click();
}

function handleFileChange(event: Event): void {
  if (!props.editable || draft.value) return;
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  input.value = "";
  abortReader();
  draft.value = null;
  importedMaterial.value = null;
  errorMessage.value = "";

  const sizeError = validateSvgFileSize(file.size, file.name);
  if (sizeError) {
    errorMessage.value = ma.value.importFailedPrefix + sizeError.detail;
    return;
  }

  const reader = (activeReader = new FileReader());
  reader.onerror = () => {
    if (activeReader !== reader) return;
    errorMessage.value = ma.value.importFailedPrefix + file.name;
  };
  reader.onload = () => {
    if (activeReader !== reader) return;
    try {
      const inspected = inspectSvg(String(reader.result ?? ""));
      draft.value = inspected;
      fileName.value = file.name;
      materialName.value = stripSvgFileExtension(file.name);
      selectedCandidate.value = EMPTY_SELECT_VALUE;
      partName.value = "";
      errorMessage.value = "";
    } catch (error) {
      const detail = error instanceof Error ? error.message : "SVG";
      errorMessage.value = `${ma.value.importFailedPrefix}${file.name} · ${detail}`;
    }
  };
  reader.readAsText(file, "UTF-8");
}

function handleCandidateChange(value: unknown): void {
  const next = encodeSelectValue(decodeSelectValue(String(value ?? "")));
  selectedCandidate.value = next;
  const decoded = decodeSelectValue(next);
  if (!draft.value || decoded === "") {
    partName.value = "";
    return;
  }
  partName.value = defaultSvgPartName(draft.value, Number(decoded));
}

function handleConfirm(): void {
  if (!canConfirm.value || !draft.value) return;
  const idx = candidateIndex.value;
  const material = draft.value.confirm(
    materialName.value,
    idx !== null ? { index: idx, name: partName.value } : undefined,
  );
  draft.value = null;
  fileName.value = "";
  materialName.value = "";
  selectedCandidate.value = EMPTY_SELECT_VALUE;
  partName.value = "";
  importedMaterial.value = material;
  emit("imported", material);
}

function handlePlaceOnCanvas(): void {
  if (!props.editable || !importedMaterial.value) return;
  emit("place", buildSvgImportPlacement(importedMaterial.value));
  emit("update:open", false);
}

function handleStartAnother(): void {
  resetWizard();
  triggerFileChoose();
}

function handleDialogKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape") {
    event.stopPropagation();
  }
}
</script>

<template>
  <Dialog :open="props.open" @update:open="emit('update:open', $event)">
    <DialogContent
      class="ek-asset-dialog ek-asset-dialog--compact"
      data-testid="svg-import-dialog"
      :close-label="ma.importCancel"
      @keydown="handleDialogKeydown"
    >
      <AssetDialogPortalScope>
        <div class="ek-asset-dialog-header">
          <DialogHeader class="p-0">
            <DialogTitle class="flex items-center gap-2">
              <FileUp class="size-4" aria-hidden="true" />
              <span>{{ ma.importSvgTitle }}</span>
            </DialogTitle>
            <DialogDescription>{{ ma.importSvgDescription }}</DialogDescription>
          </DialogHeader>
        </div>

        <div class="ek-asset-dialog-body">
          <input
            ref="fileInputRef"
            type="file"
            name="svgFile"
            accept=".svg,image/svg+xml"
            class="hidden"
            :disabled="!props.editable || Boolean(draft)"
            @change="handleFileChange"
          />

          <div
            v-if="errorMessage"
            role="alert"
            class="ek-asset-alert ek-asset-alert--error"
            data-testid="svg-import-error"
          >
            <AlertCircle class="size-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span class="break-all">{{ errorMessage }}</span>
          </div>

          <!-- Step 3: Imported Confirmation -->
          <template v-if="importedMaterial">
            <div
              class="ek-asset-alert ek-asset-alert--success"
              role="status"
              data-testid="svg-import-success"
            >
              <CheckCircle2 class="size-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{{ ma.importSuccessSummary.replace("{name}", importedMaterial.name) }}</span>
            </div>

            <div class="ek-asset-preview-card">
              <div class="ek-asset-preview-stage">
                <img
                  v-if="importedMaterial.thumbnail"
                  :src="importedMaterial.thumbnail"
                  :alt="importedMaterial.name"
                />
              </div>
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="font-medium truncate">{{ importedMaterial.name }}</span>
                <Badge v-if="importedMaterial.impeller?.svg" variant="live">
                  {{ importedMaterial.impeller.svg.name }}
                </Badge>
                <Badge v-else variant="secondary">{{ ma.importStaticOnly }}</Badge>
              </div>
            </div>
          </template>

          <!-- Step 2: Inspect, Preview & Configure Draft -->
          <template v-else-if="draft">
            <div class="ek-asset-preview-grid">
              <div class="ek-asset-preview-card">
                <span class="ek-asset-hint font-medium">{{ ma.importStaticPreview }}</span>
                <div class="ek-asset-preview-stage">
                  <img
                    :src="draft.preview"
                    :alt="ma.importStaticPreview"
                    data-testid="svg-import-static-preview"
                  />
                </div>
              </div>

              <div v-if="candidateIndex !== null && isolatedPreview" class="ek-asset-preview-card">
                <span class="ek-asset-hint font-medium flex items-center gap-1">
                  <Layers class="size-3" aria-hidden="true" />
                  <span>{{ ma.importPartPreview }}</span>
                </span>
                <div class="ek-asset-preview-stage">
                  <img
                    :src="isolatedPreview"
                    :alt="ma.importPartPreview"
                    data-testid="svg-import-part-preview"
                  />
                </div>
              </div>
            </div>

            <div class="ek-asset-field-grid">
              <div class="ek-asset-field ek-asset-field--full">
                <Label for="ek-svg-import-name">{{ ma.importMaterialName }}</Label>
                <Input
                  id="ek-svg-import-name"
                  v-model="materialName"
                  name="svgName"
                  size="sm"
                  data-testid="svg-import-name"
                  :disabled="!props.editable"
                />
              </div>

              <template v-if="draft.candidates.length > 0">
                <div class="ek-asset-field">
                  <Label>{{ ma.importCandidatePart }}</Label>
                  <Select
                    :model-value="selectedCandidate"
                    :disabled="!props.editable"
                    @update:model-value="handleCandidateChange"
                  >
                    <SelectTrigger
                      size="sm"
                      name="svgCandidate"
                      data-testid="svg-import-candidate"
                      :aria-label="ma.importCandidatePart"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem :value="EMPTY_SELECT_VALUE">
                        {{ ma.importStaticOnly }}
                      </SelectItem>
                      <SelectItem
                        v-for="(candidate, index) in draft.candidates"
                        :key="index"
                        :value="String(index)"
                      >
                        {{ candidate.label }}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div v-if="candidateIndex !== null" class="ek-asset-field">
                  <Label for="ek-svg-import-part-name">{{ ma.importPartName }}</Label>
                  <Input
                    id="ek-svg-import-part-name"
                    v-model="partName"
                    name="svgPart"
                    size="sm"
                    data-testid="svg-import-part-name"
                    :disabled="!props.editable"
                  />
                </div>
              </template>

              <div
                v-else
                class="ek-asset-field ek-asset-field--full ek-asset-alert ek-asset-alert--warning"
                data-testid="svg-import-fallback-note"
              >
                <span v-if="noteKind === 'unsupported_fallback'">
                  {{ ma.importUnsupportedFallback.replace("{detail}", draft.unsupported) }}
                </span>
                <span v-else-if="noteKind === 'group_on_canvas'">
                  {{ ma.importGroupOnCanvas }}
                </span>
                <span v-else>
                  {{ ma.importNoPaths }}
                </span>
              </div>
            </div>
          </template>

          <!-- Step 1: Choose SVG File -->
          <template v-else>
            <div class="ek-asset-card items-center text-center py-6">
              <Upload class="size-6 opacity-70" aria-hidden="true" />
              <p class="ek-asset-hint max-w-sm">{{ ma.importFileHint }}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="svg-import-choose-file"
                :disabled="!props.editable"
                @click="triggerFileChoose"
              >
                <FileUp class="size-3.5" aria-hidden="true" />
                <span>{{ ma.importChooseFile }}</span>
              </Button>
            </div>
          </template>
        </div>

        <div class="ek-asset-dialog-footer">
          <template v-if="importedMaterial">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="svg-import-another"
              @click="handleStartAnother"
            >
              {{ ma.importAnother }}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="svg-import-done"
              @click="emit('update:open', false)"
            >
              {{ ma.importDone }}
            </Button>
            <Button
              type="button"
              size="sm"
              name="svgPlace"
              data-testid="svg-import-place"
              :disabled="!props.editable"
              @click="handlePlaceOnCanvas"
            >
              <Plus class="size-3.5" aria-hidden="true" />
              <span>{{ ma.importAddToCanvas.replace("{name}", importedMaterial.name) }}</span>
            </Button>
          </template>

          <template v-else-if="draft">
            <Button
              type="button"
              variant="outline"
              size="sm"
              name="svgCancel"
              data-testid="svg-import-cancel"
              @click="resetWizard"
            >
              {{ ma.importCancel }}
            </Button>
            <Button
              type="button"
              size="sm"
              name="svgConfirm"
              data-testid="svg-import-confirm"
              :disabled="!canConfirm"
              @click="handleConfirm"
            >
              {{ ma.importConfirm }}
            </Button>
          </template>

          <template v-else>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="svg-import-close"
              @click="emit('update:open', false)"
            >
              {{ ma.importCancel }}
            </Button>
          </template>
        </div>
      </AssetDialogPortalScope>
    </DialogContent>
  </Dialog>
</template>
