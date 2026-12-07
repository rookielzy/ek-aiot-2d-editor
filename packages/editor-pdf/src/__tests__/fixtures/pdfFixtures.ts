export interface PdfFixtureOcgLayer {
  readonly name: string;
  readonly defaultVisible: boolean;
  readonly content: string;
}

export interface PdfFixturePageSpec {
  readonly mediaBox: readonly [number, number, number, number];
  readonly cropBox?: readonly [number, number, number, number];
  readonly rotate?: 0 | 90 | 180 | 270;
  readonly content?: string;
  readonly ocgs?: readonly PdfFixtureOcgLayer[];
}

function encodeAscii(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    bytes[i] = text.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function formatBox(box: readonly [number, number, number, number]): string {
  return `[${box[0]} ${box[1]} ${box[2]} ${box[3]}]`;
}

function buildPdfFromObjects(
  objects: readonly string[],
  trailerEntries: readonly string[],
): Uint8Array {
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];

  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} ${trailerEntries.join(" ")} >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF\n`;
  return encodeAscii(pdf);
}

/**
 * Generates a minimal, spec-compliant PDF 1.4 byte buffer with deterministic
 * page boxes, rotation, vector drawing streams, and optional OCG layers.
 */
export function createPdfFixture(pages: readonly PdfFixturePageSpec[]): Uint8Array {
  // Object layout:
  // 1: Catalog
  // 2: Pages
  // Then for each page: Page obj, Content stream obj, plus any OCG objs.
  const objects: string[] = ["", ""];
  const pageRefs: string[] = [];
  const allOcgRefs: string[] = [];
  const onOcgRefs: string[] = [];
  const offOcgRefs: string[] = [];

  for (const page of pages) {
    const pageObjNum = objects.length + 1;
    const contentObjNum = objects.length + 2;
    pageRefs.push(`${pageObjNum} 0 R`);

    // Reserve slots for page and content objects.
    objects.push("", "");

    const propertyEntries: string[] = [];
    const contentParts: string[] = [];
    if (page.content) {
      contentParts.push(page.content);
    }

    if (page.ocgs && page.ocgs.length > 0) {
      for (let layerIndex = 0; layerIndex < page.ocgs.length; layerIndex += 1) {
        const layer = page.ocgs[layerIndex];
        const ocgObjNum = objects.length + 1;
        const ocgRef = `${ocgObjNum} 0 R`;
        objects.push(`<< /Type /OCG /Name (${layer.name}) >>`);
        allOcgRefs.push(ocgRef);
        if (layer.defaultVisible) {
          onOcgRefs.push(ocgRef);
        } else {
          offOcgRefs.push(ocgRef);
        }
        const tag = `OC${layerIndex}`;
        propertyEntries.push(`/${tag} ${ocgRef}`);
        contentParts.push(`/OC /${tag} BDC\n${layer.content}\nEMC`);
      }
    }

    const streamBody = contentParts.join("\n");
    const pageEntries = ["/Type /Page", "/Parent 2 0 R", `/MediaBox ${formatBox(page.mediaBox)}`];
    if (page.cropBox) {
      pageEntries.push(`/CropBox ${formatBox(page.cropBox)}`);
    }
    if (page.rotate !== undefined) {
      pageEntries.push(`/Rotate ${page.rotate}`);
    }
    if (propertyEntries.length > 0) {
      pageEntries.push(`/Resources << /Properties << ${propertyEntries.join(" ")} >> >>`);
    }
    pageEntries.push(`/Contents ${contentObjNum} 0 R`);

    objects[pageObjNum - 1] = `<< ${pageEntries.join(" ")} >>`;
    objects[contentObjNum - 1] =
      `<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream`;
  }

  const catalogEntries = ["/Type /Catalog", "/Pages 2 0 R"];
  if (allOcgRefs.length > 0) {
    catalogEntries.push(
      `/OCProperties << /OCGs [${allOcgRefs.join(" ")}] /D << /ON [${onOcgRefs.join(" ")}] /OFF [${offOcgRefs.join(" ")}] >> >>`,
    );
  }

  objects[0] = `<< ${catalogEntries.join(" ")} >>`;
  objects[1] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pageRefs.length} >>`;

  return buildPdfFromObjects(objects, ["/Root 1 0 R"]);
}

/** Single-page 200x100 pt PDF with a red rectangle covering the top-left quadrant. */
export function createSinglePagePdf(): Uint8Array {
  return createPdfFixture([
    {
      mediaBox: [0, 0, 200, 100],
      // In PDF user space (bottom-left origin), top-left quadrant is x: 0..100, y: 50..100.
      content: "1 0 0 rg 0 50 100 50 re f",
    },
  ]);
}

/** Three-page PDF with distinct page dimensions. */
export function createMultiPagePdf(): Uint8Array {
  return createPdfFixture([
    { mediaBox: [0, 0, 200, 100] },
    { mediaBox: [0, 0, 300, 400] },
    { mediaBox: [0, 0, 595, 842] },
  ]);
}

/** Single-page 200x100 pt PDF rotated 90 degrees clockwise (visible size becomes 100x200 pt). */
export function createRotated90Pdf(): Uint8Array {
  return createPdfFixture([
    {
      mediaBox: [0, 0, 200, 100],
      rotate: 90,
      // Four distinct colored quadrants in unrotated PDF space:
      // [0..100, 0..50]   red   -> after +90 CW, maps to top-left [x: 0..50, y: 0..100]
      // [0..100, 50..100] green -> after +90 CW, maps to top-right [x: 50..100, y: 0..100]
      // [100..200, 0..50] blue  -> after +90 CW, maps to bottom-left [x: 0..50, y: 100..200]
      // [100..200, 50..100] yellow -> after +90 CW, maps to bottom-right [x: 50..100, y: 100..200]
      content: [
        "1 0 0 rg 0 0 100 50 re f",
        "0 1 0 rg 0 50 100 50 re f",
        "0 0 1 rg 100 0 100 50 re f",
        "1 1 0 rg 100 50 100 50 re f",
      ].join("\n"),
    },
  ]);
}

/** Single-page PDF whose CropBox [50, 40, 250, 190] (200x150) is smaller than MediaBox [0, 0, 400, 300]. */
export function createCroppedPdf(): Uint8Array {
  return createPdfFixture([
    {
      mediaBox: [0, 0, 400, 300],
      cropBox: [50, 40, 250, 190],
      // Fill outside CropBox with blue and inside CropBox top-left with red.
      content: [
        "0 0 1 rg 0 0 400 300 re f",
        "1 1 1 rg 50 40 200 150 re f",
        "1 0 0 rg 50 115 100 75 re f",
      ].join("\n"),
    },
  ]);
}

/** Cropped and rotated 90 degrees PDF: CropBox 200x150 rotated becomes 150x200 pt. */
export function createCroppedRotated90Pdf(): Uint8Array {
  return createPdfFixture([
    {
      mediaBox: [0, 0, 400, 300],
      cropBox: [50, 40, 250, 190],
      rotate: 90,
    },
  ]);
}

/** PDF with Standard Security Handler encryption so PDF.js requires a password. */
export function createPasswordProtectedPdf(): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >>",
    "<< /Filter /Standard /V 1 /R 2 /O <0000000000000000000000000000000000000000000000000000000000000000> /U <0000000000000000000000000000000000000000000000000000000000000000> /P -4 >>",
  ];
  return buildPdfFromObjects(objects, [
    "/Root 1 0 R",
    "/Encrypt 4 0 R",
    "/ID [<0123456789abcdef0123456789abcdef> <0123456789abcdef0123456789abcdef>]",
  ]);
}

/** Corrupted PDF: valid %PDF- header but broken object/xref structure. */
export function createCorruptedPdf(): Uint8Array {
  return encodeAscii(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 99 0 R >>\nendobj\nxref\n0 2\nbroken-xref\ntrailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n99999\n%%EOF\n",
  );
}

/**
 * Corrupted PDF whose malformed /Encrypt dictionary triggers a worker FormatError
 * (which PDF.js MessageHandler wraps inside UnknownErrorException).
 */
export function createCorruptedEncryptPdf(): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >>",
    "<< /Filter /UnknownBrokenFilter /V 99 >>",
  ];
  return buildPdfFromObjects(objects, ["/Root 1 0 R", "/Encrypt 4 0 R"]);
}

/** Plain text payload that is not a PDF file. */
export function createNotPdfTextBytes(): Uint8Array {
  return encodeAscii("Hello world, this is plain text, not a PDF document.");
}

/** PNG signature payload that is not a PDF file. */
export function createNotPdfPngBytes(): Uint8Array {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
}
