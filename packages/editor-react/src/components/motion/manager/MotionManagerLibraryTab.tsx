import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  Crosshair,
  Download,
  Layers,
  Link2,
  Trash2,
  Unlink,
  Upload,
} from "lucide-react";
import {
  deleteMotionEntry,
  detachMotionTemplate,
  type MaterialItem,
  type MotionLibraryEntryProjection,
  type MotionLibraryWorkbenchProjection,
  type MotionTemplateReferenceSummary,
  type ReadonlyEditorDocument,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { MotionCopyPreflightPanel } from "./MotionCopyPreflightPanel";
import {
  formatWorkbenchMessage,
  type CopyWizardRequest,
  type MotionManagerDataAdapter,
} from "./types";

export interface MotionManagerLibraryTabProps {
  doc: ReadonlyEditorDocument;
  revision: number;
  selectedNodeIds: readonly string[];
  materials: readonly MaterialItem[];
  library: MotionLibraryWorkbenchProjection;
  editable: boolean;
  messages: ReactEditorMessages;
  adapter: MotionManagerDataAdapter;
  onRefresh: () => void;
  onLocate: (nodeId: string) => void;
}

export function MotionManagerLibraryTab({
  doc,
  revision,
  selectedNodeIds,
  materials,
  library,
  editable,
  messages,
  adapter,
  onRefresh,
  onLocate,
}: MotionManagerLibraryTabProps) {
  const labels = messages.toolbar.motionManager;
  const wb = messages.motionManagerWorkbench;

  const [activeWizard, setActiveWizard] = useState<CopyWizardRequest | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    readonly id: string;
    readonly name: string;
  } | null>(null);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!editable) {
      setActiveWizard(null);
      setPendingDelete(null);
    }
  }, [editable]);

  const shortVersion = (version: string): string =>
    version.length > 8 ? version.slice(0, 8) : version;

  const resolvePublishNodeId = (item: MotionLibraryEntryProjection): string | undefined => {
    const selectedMatch = selectedNodeIds.find((id) => item.publishCandidateNodeIds.includes(id));
    return selectedMatch ?? item.publishCandidateNodeIds[0];
  };

  const openApplyWizard = (entryId: string, name: string) => {
    if (!editable) return;
    setPendingDelete(null);
    setFeedback("");
    setActiveWizard({ action: "applyEntry", entryId, object: name });
  };

  const openPublishWizard = (entryId: string, nodeId: string, objectName: string) => {
    if (!editable) return;
    setPendingDelete(null);
    setFeedback("");
    setActiveWizard({ action: "publish", entryId, nodeId, object: objectName });
  };

  const confirmDeleteEntry = () => {
    if (!editable || !pendingDelete) return;
    const status = adapter.executeCommand(deleteMotionEntry(pendingDelete.id));
    setPendingDelete(null);
    if (status !== "changed") setFeedback(labels.failed);
    onRefresh();
  };

  const handleDetach = (nodeId: string) => {
    if (!editable) return;
    const status = adapter.executeCommand(detachMotionTemplate(nodeId));
    if (status !== "changed") setFeedback(labels.failed);
    onRefresh();
  };

  const refStatusBadgeVariant = (
    status: MotionTemplateReferenceSummary["status"],
  ): "live" | "pending" | "error" => {
    if (status === "linked") return "live";
    if (status === "conflict") return "pending";
    return "error";
  };

  const refStatusLabel = (status: MotionTemplateReferenceSummary["status"]): string => {
    if (status === "linked") return labels.linked;
    if (status === "conflict") return labels.collision;
    return labels.broken;
  };

  const canPublishFromRef = (refItem: MotionTemplateReferenceSummary): boolean => {
    if (refItem.status !== "linked") return false;
    return library.templates.some(
      (tpl) => tpl.entry.id === refItem.id && tpl.publishCandidateNodeIds.includes(refItem.nodeId),
    );
  };

  return (
    <div className="ek-motion-mgr-stack" data-testid="motion-manager-library-tab">
      {activeWizard ? (
        <MotionCopyPreflightPanel
          request={activeWizard}
          doc={doc}
          revision={revision}
          materials={materials}
          lookupDevice={adapter.lookupDevice}
          editable={editable}
          messages={messages}
          executeCommand={adapter.executeCommand}
          onCancel={() => setActiveWizard(null)}
          onCompleted={(summaryText) => {
            setActiveWizard(null);
            setFeedback(summaryText);
            onRefresh();
          }}
        />
      ) : null}

      {pendingDelete ? (
        <section
          className="ek-motion-mgr-subpanel"
          data-testid="motion-library-delete-confirm-panel"
        >
          <div className="ek-motion-mgr-notice-banner ek-motion-mgr-notice-banner--error">
            <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {formatWorkbenchMessage(wb.deleteEntryConfirm, { name: pendingDelete.name })}
            </span>
          </div>
          <div className="ek-motion-mgr-subpanel-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-library-delete-cancel"
              onClick={() => setPendingDelete(null)}
            >
              {labels.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              data-testid="motion-library-delete-confirm"
              onClick={confirmDeleteEntry}
            >
              {labels.confirm}
            </Button>
          </div>
        </section>
      ) : null}

      {feedback ? (
        <div
          className="ek-motion-mgr-notice-banner ek-motion-mgr-notice-banner--info"
          role="status"
          data-testid="motion-library-feedback"
        >
          {feedback}
        </div>
      ) : null}

      {/* Section 1: Shared Templates */}
      <section className="ek-motion-mgr-section" data-testid="motion-library-templates-section">
        <div className="ek-motion-mgr-section-head">
          <div className="ek-motion-mgr-section-title">
            <Layers className="size-3.5" aria-hidden="true" />
            <span>{wb.sharedTemplatesTitle}</span>
            <Badge variant="secondary">{library.templates.length}</Badge>
          </div>
        </div>
        <p className="ek-motion-mgr-section-desc">{wb.sharedTemplatesDesc}</p>

        {library.templates.length === 0 ? (
          <div className="ek-motion-mgr-empty">{wb.emptyTemplates}</div>
        ) : (
          <div className="ek-motion-mgr-card-list">
            {library.templates.map((item) => {
              const publishNodeId = resolvePublishNodeId(item);
              return (
                <article
                  key={item.entry.id}
                  className={`ek-motion-mgr-card${item.hasConflict ? " ek-motion-mgr-card--warning" : ""}`}
                  data-testid={`motion-library-template-${item.entry.id}`}
                >
                  <div className="ek-motion-mgr-card-body">
                    <div className="ek-motion-mgr-card-title">
                      <span>{item.entry.name}</span>
                      <Badge variant="outline">
                        {wb.entryTypeLabel}: {item.entry.type}
                      </Badge>
                      <Badge variant="secondary" title={item.entry.version}>
                        {wb.entryVersionLabel} {shortVersion(item.entry.version)}
                      </Badge>
                      <Badge variant="live">
                        {formatWorkbenchMessage(wb.entryRefsCount, {
                          count: item.linkedRefs.length,
                        })}
                      </Badge>
                      {item.conflictRefs.length > 0 ? (
                        <Badge variant="pending">
                          {formatWorkbenchMessage(wb.entryConflictCount, {
                            count: item.conflictRefs.length,
                          })}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="ek-motion-mgr-card-meta">
                      <span>ID: {item.entry.id}</span>
                    </div>
                  </div>

                  {editable ? (
                    <div className="ek-motion-mgr-card-actions">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`motion-library-apply-${item.entry.id}`}
                        onClick={() => openApplyWizard(item.entry.id, item.entry.name)}
                      >
                        <Download className="size-3.5" aria-hidden="true" />
                        <span>{labels.applyEntry}</span>
                      </Button>
                      {publishNodeId ? (
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          data-testid={`motion-library-publish-${item.entry.id}`}
                          onClick={() =>
                            openPublishWizard(item.entry.id, publishNodeId, item.entry.name)
                          }
                        >
                          <Upload className="size-3.5" aria-hidden="true" />
                          <span>{wb.publishFromNode}</span>
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-testid={`motion-library-delete-${item.entry.id}`}
                        onClick={() => {
                          setActiveWizard(null);
                          setFeedback("");
                          setPendingDelete({ id: item.entry.id, name: item.entry.name });
                        }}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        <span>{wb.deleteEntry}</span>
                      </Button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Independent Presets */}
      <section className="ek-motion-mgr-section" data-testid="motion-library-presets-section">
        <div className="ek-motion-mgr-section-head">
          <div className="ek-motion-mgr-section-title">
            <Bookmark className="size-3.5" aria-hidden="true" />
            <span>{wb.presetsTitle}</span>
            <Badge variant="secondary">{library.presets.length}</Badge>
          </div>
        </div>
        <p className="ek-motion-mgr-section-desc">{wb.presetsDesc}</p>

        {library.presets.length === 0 ? (
          <div className="ek-motion-mgr-empty">{wb.emptyPresets}</div>
        ) : (
          <div className="ek-motion-mgr-card-list">
            {library.presets.map((item) => (
              <article
                key={item.entry.id}
                className="ek-motion-mgr-card"
                data-testid={`motion-library-preset-${item.entry.id}`}
              >
                <div className="ek-motion-mgr-card-body">
                  <div className="ek-motion-mgr-card-title">
                    <span>{item.entry.name}</span>
                    <Badge variant="outline">
                      {wb.entryTypeLabel}: {item.entry.type}
                    </Badge>
                    <Badge variant="secondary" title={item.entry.version}>
                      {wb.entryVersionLabel} {shortVersion(item.entry.version)}
                    </Badge>
                  </div>
                  <div className="ek-motion-mgr-card-meta">
                    <span>ID: {item.entry.id}</span>
                  </div>
                </div>

                {editable ? (
                  <div className="ek-motion-mgr-card-actions">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid={`motion-library-apply-${item.entry.id}`}
                      onClick={() => openApplyWizard(item.entry.id, item.entry.name)}
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      <span>{labels.applyEntry}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      data-testid={`motion-library-delete-${item.entry.id}`}
                      onClick={() => {
                        setActiveWizard(null);
                        setFeedback("");
                        setPendingDelete({ id: item.entry.id, name: item.entry.name });
                      }}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>{wb.deleteEntry}</span>
                    </Button>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Canvas Template References */}
      <section className="ek-motion-mgr-section" data-testid="motion-library-references-section">
        <div className="ek-motion-mgr-section-head">
          <div className="ek-motion-mgr-section-title">
            <Link2 className="size-3.5" aria-hidden="true" />
            <span>{wb.referencesTitle}</span>
            <Badge variant="secondary">{library.allRefs.length}</Badge>
            {library.issueCount > 0 ? <Badge variant="error">{library.issueCount}</Badge> : null}
          </div>
        </div>
        <p className="ek-motion-mgr-section-desc">{wb.referencesDesc}</p>

        {library.allRefs.length === 0 ? (
          <div className="ek-motion-mgr-empty">{wb.emptyReferences}</div>
        ) : (
          <div className="ek-motion-mgr-card-list">
            {library.allRefs.map((refItem) => (
              <article
                key={`${refItem.nodeId}:${refItem.id}`}
                className={`ek-motion-mgr-card${
                  refItem.status === "missing"
                    ? " ek-motion-mgr-card--error"
                    : refItem.status === "conflict"
                      ? " ek-motion-mgr-card--warning"
                      : ""
                }`}
                data-testid={`motion-library-ref-${refItem.nodeId}`}
              >
                <div className="ek-motion-mgr-card-body">
                  <div className="ek-motion-mgr-card-title">
                    <span>
                      {refItem.object} · {refItem.nodeId}
                    </span>
                    <Badge variant={refStatusBadgeVariant(refItem.status)}>
                      {refStatusLabel(refItem.status)}
                    </Badge>
                  </div>
                  <div className="ek-motion-mgr-card-meta">
                    <span>
                      {labels.template}: {refItem.name} ({refItem.id})
                    </span>
                  </div>
                </div>

                {editable ? (
                  <div className="ek-motion-mgr-card-actions">
                    {canPublishFromRef(refItem) ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`motion-library-ref-publish-${refItem.nodeId}`}
                        onClick={() =>
                          openPublishWizard(refItem.id, refItem.nodeId, refItem.object)
                        }
                      >
                        <Upload className="size-3.5" aria-hidden="true" />
                        <span>{labels.publish}</span>
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid={`motion-library-ref-detach-${refItem.nodeId}`}
                      onClick={() => handleDetach(refItem.nodeId)}
                    >
                      <Unlink className="size-3.5" aria-hidden="true" />
                      <span>{labels.detach}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      data-testid={`motion-library-ref-locate-${refItem.nodeId}`}
                      onClick={() => onLocate(refItem.nodeId)}
                    >
                      <Crosshair className="size-3.5" aria-hidden="true" />
                      <span>{labels.locate}</span>
                    </Button>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
