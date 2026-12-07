<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";
import type { UnderlayImportPendingPageSelection } from "@ek-aiot/2d-editor-core";

import type { EditorMessages } from "../../../types/ui";

const props = defineProps<{
  pending: UnderlayImportPendingPageSelection | null;
  messages: EditorMessages["canvasSettings"];
}>();

const emit = defineEmits<{
  (e: "confirm", page: number): void;
  (e: "cancel"): void;
}>();

const titleId = `ek-underlay-page-dialog-title-${useId()}`;
const dialogRef = ref<HTMLFormElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const pageInput = ref("1");

function onWindowKeydown(event: KeyboardEvent): void {
  if (!props.pending) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    emit("cancel");
    return;
  }
  if (event.key === "Tab") {
    const dialog = dialogRef.value;
    if (!dialog) return;
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }
}

watch(
  () => props.pending,
  (next, previous) => {
    if (next && !previous) {
      window.addEventListener("keydown", onWindowKeydown, true);
    } else if (!next && previous) {
      window.removeEventListener("keydown", onWindowKeydown, true);
    }
    if (!next) return;
    pageInput.value = String(next.defaultPage);
    void nextTick(() => {
      inputRef.value?.focus();
      inputRef.value?.select();
    });
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeydown, true);
});

const parsedPage = computed<number | null>(() => {
  if (!props.pending) return null;
  const trimmed = String(pageInput.value ?? "").trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > props.pending.pageCount) return null;
  return num;
});

const displayFileName = computed(() => {
  const name = props.pending?.fileName.trim() ?? "";
  return name.length > 0 ? name : props.messages.underlayUnnamedFile;
});

const descriptionText = computed(() => {
  if (!props.pending) return "";
  return props.messages.underlayPageDialogDescription
    .replace("{fileName}", displayFileName.value)
    .replace("{count}", String(props.pending.pageCount));
});

const inputLabel = computed(() => {
  if (!props.pending) return "";
  return props.messages.underlayPageInputLabel.replace("{count}", String(props.pending.pageCount));
});

const invalidMessage = computed(() => {
  if (!props.pending || parsedPage.value !== null) return null;
  return props.messages.underlayPageInvalid.replace("{count}", String(props.pending.pageCount));
});

function onSubmit(): void {
  if (parsedPage.value === null) return;
  emit("confirm", parsedPage.value);
}
</script>

<template>
  <div
    v-if="pending"
    class="ek-underlay-dialog-backdrop"
    data-testid="underlay-page-dialog-backdrop"
    @click.self="emit('cancel')"
  >
    <form
      ref="dialogRef"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      class="ek-underlay-dialog"
      data-testid="underlay-page-dialog"
      @submit.prevent="onSubmit"
      @keydown.stop
    >
      <h2 :id="titleId" class="ek-underlay-dialog-title">
        {{ messages.underlayPageDialogTitle }}
      </h2>
      <p class="ek-underlay-dialog-description">{{ descriptionText }}</p>

      <label class="block">
        <div class="text-[11px] text-[var(--ek-text-muted)]">{{ inputLabel }}</div>
        <input
          ref="inputRef"
          :value="pageInput"
          class="ek-underlay-dialog-input"
          data-testid="underlay-page-input"
          type="number"
          inputmode="numeric"
          :min="1"
          :max="pending.pageCount"
          step="1"
          @input="pageInput = ($event.target as HTMLInputElement).value"
        />
      </label>

      <div v-if="invalidMessage" role="alert" class="ek-underlay-dialog-error">
        {{ invalidMessage }}
      </div>

      <div class="ek-underlay-dialog-actions">
        <button
          type="button"
          class="ek-underlay-dialog-btn"
          data-testid="underlay-page-cancel"
          @click="emit('cancel')"
        >
          {{ messages.underlayPageCancel }}
        </button>
        <button
          type="submit"
          class="ek-underlay-dialog-btn ek-underlay-dialog-btn--primary"
          data-testid="underlay-page-confirm"
          :disabled="parsedPage === null"
        >
          {{ messages.underlayPageConfirm }}
        </button>
      </div>
    </form>
  </div>
</template>
