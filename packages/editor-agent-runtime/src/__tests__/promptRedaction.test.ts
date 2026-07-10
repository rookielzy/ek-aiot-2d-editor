import { describe, expect, it } from "vitest";

import { redactPrompt, resolvePromptRedactor } from "../server/promptRedaction";

describe("prompt redaction", () => {
  it("masks obvious device, site, and asset identifiers while retaining task wording", () => {
    const prompt =
      "Arrange deviceId=DEVICE_SENTINEL_17 at site=SITE_SENTINEL_24 beside asset:ASSET_SENTINEL_31.";

    const result = redactPrompt(prompt);

    expect(result).toContain("Arrange");
    expect(result).toContain("beside");
    expect(result).not.toContain("DEVICE_SENTINEL_17");
    expect(result).not.toContain("SITE_SENTINEL_24");
    expect(result).not.toContain("ASSET_SENTINEL_31");
    expect(result).toContain("[redacted]");
  });

  it("uses a host-provided stronger redactor when configured", () => {
    const redact = resolvePromptRedactor(() => "HOST_MASKED_PROMPT");

    expect(redact("PROMPT_SENTINEL_44")).toBe("HOST_MASKED_PROMPT");
  });

  it("does not mistake ordinary task wording for an identifier while masking qualified names", () => {
    const result = redactPrompt(
      "Move the device must remain in scope, then inspect site name SITE_SENTINEL_19.",
    );

    expect(result).toContain("device must remain in scope");
    expect(result).not.toContain("SITE_SENTINEL_19");
  });
});
