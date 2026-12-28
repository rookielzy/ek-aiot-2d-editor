import { useCallback, useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import { AlertCircle, CheckCircle2, FileUp, Layers, Plus, Upload } from "lucide-react";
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

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../ui/dialog";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { ShellPortalProvider } from "../../ui/portal";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";

export interface SvgImportDialogProps {
  open: boolean;
  editable: boolean;
  messages: ReactEditorMessages;
  onOpenChange: (open: boolean) => void;
  onImported: (material: MaterialItem) => void;
  onPlace: (input: { materialType: string; dropWorld: { x: number; y: number } }) => void;
}

export function SvgImportDialog({
  open,
  editable,
  messages,
  onOpenChange,
  onImported,
  onPlace,
}: SvgImportDialogProps) {
  const ma = messages.motionAssets;
  const idPrefix = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeReaderRef = useRef<FileReader | undefined>(undefined);
  const [dialogPortalEl, setDialogPortalEl] = useState<HTMLDivElement | null>(null);

  const [draft, setDraft] = useState<SvgImportDraft | null>(null);
  const [materialName, setMaterialName] = useState("");
  const [selectedCandidate, setSelectedCandidate] = useState<string>(EMPTY_SELECT_VALUE);
  const [partName, setPartName] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [importedMaterial, setImportedMaterial] = useState<MaterialItem | null>(null);

  const abortReader = useCallback(() => {
    activeReaderRef.current?.abort();
    activeReaderRef.current = undefined;
  }, []);

  const resetWizard = useCallback(() => {
    abortReader();
    setDraft(null);
    setMaterialName("");
    setSelectedCandidate(EMPTY_SELECT_VALUE);
    setPartName("");
    setErrorMessage("");
    setImportedMaterial(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [abortReader]);

  useEffect(() => {
    if (!open) {
      resetWizard();
    }
  }, [open, resetWizard]);

  useEffect(() => {
    if (!editable && open) {
      onOpenChange(false);
    }
  }, [editable, open, onOpenChange]);

  useEffect(() => () => abortReader(), [abortReader]);

  const candidateIndex = useMemo<number | null>(() => {
    const decoded = decodeSelectValue(selectedCandidate);
    if (decoded === "") return null;
    const parsed = Number(decoded);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }, [selectedCandidate]);

  const isolatedPreview = useMemo(() => {
    if (!draft || candidateIndex === null) return "";
    try {
      return draft.isolate(candidateIndex);
    } catch {
      return "";
    }
  }, [draft, candidateIndex]);

  const noteKind = useMemo(() => (draft ? resolveSvgImportNoteKind(draft) : null), [draft]);

  const canConfirm = useMemo(() => {
    if (!editable || !draft) return false;
    return canConfirmSvgImport(materialName, candidateIndex, partName);
  }, [editable, draft, materialName, candidateIndex, partName]);

  function triggerFileChoose(): void {
    if (!editable) return;
    fileInputRef.current?.click();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
    if (!editable || draft) return;
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    abortReader();
    setDraft(null);
    setImportedMaterial(null);
    setErrorMessage("");

    const sizeError = validateSvgFileSize(file.size, file.name);
    if (sizeError) {
      setErrorMessage(ma.importFailedPrefix + sizeError.detail);
      return;
    }

    const reader = new FileReader();
    activeReaderRef.current = reader;
    reader.onerror = () => {
      if (activeReaderRef.current !== reader) return;
      setErrorMessage(ma.importFailedPrefix + file.name);
    };
    reader.onload = () => {
      if (activeReaderRef.current !== reader) return;
      try {
        const inspected = inspectSvg(String(reader.result ?? ""));
        setDraft(inspected);
        setMaterialName(stripSvgFileExtension(file.name));
        setSelectedCandidate(EMPTY_SELECT_VALUE);
        setPartName("");
        setErrorMessage("");
      } catch (error) {
        const detail = error instanceof Error ? error.message : "SVG";
        setErrorMessage(`${ma.importFailedPrefix}${file.name} · ${detail}`);
      }
    };
    reader.readAsText(file, "UTF-8");
  }

  function handleCandidateChange(value: string): void {
    const next = encodeSelectValue(decodeSelectValue(value));
    setSelectedCandidate(next);
    const decoded = decodeSelectValue(next);
    if (!draft || decoded === "") {
      setPartName("");
      return;
    }
    setPartName(defaultSvgPartName(draft, Number(decoded)));
  }

  function handleConfirm(): void {
    if (!canConfirm || !draft) return;
    const material = draft.confirm(
      materialName,
      candidateIndex !== null ? { index: candidateIndex, name: partName } : undefined,
    );
    setDraft(null);
    setMaterialName("");
    setSelectedCandidate(EMPTY_SELECT_VALUE);
    setPartName("");
    setImportedMaterial(material);
    onImported(material);
  }

  function handlePlaceOnCanvas(): void {
    if (!editable || !importedMaterial) return;
    onPlace(buildSvgImportPlacement(importedMaterial));
    onOpenChange(false);
  }

  function handleStartAnother(): void {
    resetWizard();
    triggerFileChoose();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="ek-asset-dialog ek-asset-dialog--compact"
        data-testid="svg-import-dialog"
        closeLabel={ma.importCancel}
        onKeyDown={(event) => {
          if (event.key !== "Escape") event.stopPropagation();
        }}
      >
        <ShellPortalProvider container={dialogPortalEl}>
          <div className="ek-asset-dialog-header">
            <DialogHeader className="p-0">
              <DialogTitle className="flex items-center gap-2">
                <FileUp className="size-4" aria-hidden="true" />
                <span>{ma.importSvgTitle}</span>
              </DialogTitle>
              <DialogDescription>{ma.importSvgDescription}</DialogDescription>
            </DialogHeader>
          </div>

          <div className="ek-asset-dialog-body">
            <input
              ref={fileInputRef}
              type="file"
              name="svgFile"
              accept=".svg,image/svg+xml"
              className="hidden"
              disabled={!editable || Boolean(draft)}
              onChange={handleFileChange}
            />

            {errorMessage ? (
              <div
                role="alert"
                className="ek-asset-alert ek-asset-alert--error"
                data-testid="svg-import-error"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="break-all">{errorMessage}</span>
              </div>
            ) : null}

            {importedMaterial ? (
              <>
                <div
                  className="ek-asset-alert ek-asset-alert--success"
                  role="status"
                  data-testid="svg-import-success"
                >
                  <CheckCircle2 className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{ma.importSuccessSummary.replace("{name}", importedMaterial.name)}</span>
                </div>

                <div className="ek-asset-preview-card">
                  <div className="ek-asset-preview-stage">
                    {importedMaterial.thumbnail ? (
                      <img src={importedMaterial.thumbnail} alt={importedMaterial.name} />
                    ) : null}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium truncate">{importedMaterial.name}</span>
                    {importedMaterial.impeller?.svg ? (
                      <Badge variant="live">{importedMaterial.impeller.svg.name}</Badge>
                    ) : (
                      <Badge variant="secondary">{ma.importStaticOnly}</Badge>
                    )}
                  </div>
                </div>
              </>
            ) : draft ? (
              <>
                <div className="ek-asset-preview-grid">
                  <div className="ek-asset-preview-card">
                    <span className="ek-asset-hint font-medium">{ma.importStaticPreview}</span>
                    <div className="ek-asset-preview-stage">
                      <img
                        src={draft.preview}
                        alt={ma.importStaticPreview}
                        data-testid="svg-import-static-preview"
                      />
                    </div>
                  </div>

                  {candidateIndex !== null && isolatedPreview ? (
                    <div className="ek-asset-preview-card">
                      <span className="ek-asset-hint font-medium flex items-center gap-1">
                        <Layers className="size-3" aria-hidden="true" />
                        <span>{ma.importPartPreview}</span>
                      </span>
                      <div className="ek-asset-preview-stage">
                        <img
                          src={isolatedPreview}
                          alt={ma.importPartPreview}
                          data-testid="svg-import-part-preview"
                        />
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="ek-asset-field-grid">
                  <div className="ek-asset-field ek-asset-field--full">
                    <Label htmlFor={`${idPrefix}-name`}>{ma.importMaterialName}</Label>
                    <Input
                      id={`${idPrefix}-name`}
                      name="svgName"
                      size="sm"
                      data-testid="svg-import-name"
                      value={materialName}
                      disabled={!editable}
                      onChange={(event) => setMaterialName(event.target.value)}
                    />
                  </div>

                  {draft.candidates.length > 0 ? (
                    <>
                      <div className="ek-asset-field">
                        <Label>{ma.importCandidatePart}</Label>
                        <Select
                          value={selectedCandidate}
                          disabled={!editable}
                          onValueChange={handleCandidateChange}
                        >
                          <SelectTrigger
                            size="sm"
                            name="svgCandidate"
                            data-testid="svg-import-candidate"
                            aria-label={ma.importCandidatePart}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={EMPTY_SELECT_VALUE}>
                              {ma.importStaticOnly}
                            </SelectItem>
                            {draft.candidates.map((candidate, index) => (
                              <SelectItem key={index} value={String(index)}>
                                {candidate.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {candidateIndex !== null ? (
                        <div className="ek-asset-field">
                          <Label htmlFor={`${idPrefix}-part-name`}>{ma.importPartName}</Label>
                          <Input
                            id={`${idPrefix}-part-name`}
                            name="svgPart"
                            size="sm"
                            data-testid="svg-import-part-name"
                            value={partName}
                            disabled={!editable}
                            onChange={(event) => setPartName(event.target.value)}
                          />
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <div
                      className="ek-asset-field ek-asset-field--full ek-asset-alert ek-asset-alert--warning"
                      data-testid="svg-import-fallback-note"
                    >
                      {noteKind === "unsupported_fallback"
                        ? ma.importUnsupportedFallback.replace("{detail}", draft.unsupported)
                        : noteKind === "group_on_canvas"
                          ? ma.importGroupOnCanvas
                          : ma.importNoPaths}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="ek-asset-card items-center text-center py-6">
                <Upload className="size-6 opacity-70" aria-hidden="true" />
                <p className="ek-asset-hint max-w-sm">{ma.importFileHint}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="svg-import-choose-file"
                  disabled={!editable}
                  onClick={triggerFileChoose}
                >
                  <FileUp className="size-3.5" aria-hidden="true" />
                  <span>{ma.importChooseFile}</span>
                </Button>
              </div>
            )}
          </div>

          <div className="ek-asset-dialog-footer">
            {importedMaterial ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="svg-import-another"
                  onClick={handleStartAnother}
                >
                  {ma.importAnother}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="svg-import-done"
                  onClick={() => onOpenChange(false)}
                >
                  {ma.importDone}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  name="svgPlace"
                  data-testid="svg-import-place"
                  disabled={!editable}
                  onClick={handlePlaceOnCanvas}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>{ma.importAddToCanvas.replace("{name}", importedMaterial.name)}</span>
                </Button>
              </>
            ) : draft ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  name="svgCancel"
                  data-testid="svg-import-cancel"
                  onClick={resetWizard}
                >
                  {ma.importCancel}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  name="svgConfirm"
                  data-testid="svg-import-confirm"
                  disabled={!canConfirm}
                  onClick={handleConfirm}
                >
                  {ma.importConfirm}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="svg-import-close"
                onClick={() => onOpenChange(false)}
              >
                {ma.importCancel}
              </Button>
            )}
          </div>
        </ShellPortalProvider>
        <div ref={setDialogPortalEl} />
      </DialogContent>
    </Dialog>
  );
}
