/**
 * Minimal pure-TypeScript PDF 1.4 vector generator so the built-in Demo Board
 * ships with a real, searchable multi-page schematic PDF for immediate testing.
 */
export interface PdfDrawPage {
  width: number;
  height: number;
  commands: string[];
}

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function buildDemoSchematicPdf(pages: PdfDrawPage[]): Uint8Array {
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length; // 1-based object ID
  };

  // 1: Catalog (placeholder, updated later)
  const catalogId = addObj('');
  // 2: Pages (placeholder, updated later)
  const pagesId = addObj('');
  // 3: Font Helvetica
  const fontRegularId = addObj(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  );
  // 4: Font Courier-Bold
  const fontMonoId = addObj(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>',
  );

  const pageIds: number[] = [];

  for (const page of pages) {
    const streamContent = page.commands.join('\n');
    const contentId = addObj(
      `<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream`,
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.width} ${page.height}] ` +
        `/Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontMonoId} 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

export function pdfRect(x: number, y: number, w: number, h: number, stroke = '0.2 0.3 0.45'): string {
  return `q ${stroke} RG 1.2 w ${x} ${y} ${w} ${h} re S Q`;
}

export function pdfLine(x1: number, y1: number, x2: number, y2: number, stroke = '0.15 0.65 0.55'): string {
  return `q ${stroke} RG 1.1 w ${x1} ${y1} m ${x2} ${y2} l S Q`;
}

export function pdfText(
  x: number,
  y: number,
  text: string,
  size = 10,
  font: 'F1' | 'F2' = 'F2',
  rgb = '0.08 0.12 0.2',
): string {
  return `BT /${font} ${size} Tf ${rgb} rg ${x} ${y} Td (${escapePdfText(text)}) Tj ET`;
}
