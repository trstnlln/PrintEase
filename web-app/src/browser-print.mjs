import { abortable } from "./abort.mjs";
import { paperLabel } from "./paper.mjs";
import { renderPrintPage } from "./pdf.mjs";

export function pagesForPrint(options, count) {
  const ranges = options.pageRanges?.length ? options.pageRanges : [{ start: 1, end: count }];
  const pages = ranges.flatMap(({ start, end }) =>
    Array.from({ length: end - start + 1 }, (_, index) => start + index));
  if (!pages.length || pages.some(page => page < 1 || page > count)) {
    throw new Error("The PDF no longer matches the selected pages.");
  }
  return pages;
}

export function printDialogSettings({ paper, copies, color, duplex }) {
  return `Printer settings · ${paperLabel(paper)} · Scale 100% · ${copies} ${copies === 1 ? "copy" : "copies"} · ${color ? "Color" : "Black & white"} · ${duplex ? "Double-sided" : "Single-sided"}`;
}

export async function prepareBrowserPrint(document, pdf, options, signal, onProgress) {
  const pages = pagesForPrint(options, pdf.numPages);
  const frame = document.createElement("iframe");
  frame.title = "Print document";
  frame.className = "print-frame";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  const urls = [];
  const canvas = document.createElement("canvas");
  const dispose = () => {
    frame.remove();
    urls.forEach(url => URL.revokeObjectURL(url));
    urls.length = 0;
  };
  try {
    document.body.append(frame);
    const printDocument = frame.contentDocument;
    if (!printDocument?.body) throw new Error("The browser could not open the print document.");
    const paperStyles = new Map();
    for (const [index, page] of pages.entries()) {
      signal.throwIfAborted();
      onProgress(index + 1, pages.length);
      const { sheetW, sheetH } = await renderPrintPage(pdf, page, canvas, options, { showMargins: false, dpi: 200 / 72, signal });
      signal.throwIfAborted();
      const bytes = await abortable(new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .95)), signal);
      if (!bytes) throw new Error("The browser could not prepare a page for printing.");
      const url = URL.createObjectURL(bytes);
      urls.push(url);
      const orientation = sheetW > sheetH ? "wide-sheet" : "tall-sheet";
      if (!paperStyles.has(orientation)) {
        const width = Number(sheetW.toFixed(3));
        const height = Number(sheetH.toFixed(3));
        paperStyles.set(orientation, `
          @page ${orientation} { size: ${width}pt ${height}pt; }
          img.${orientation} { page: ${orientation}; width: ${width}pt; height: ${height}pt; }
        `);
      }
      const image = printDocument.createElement("img");
      image.className = orientation;
      image.alt = `PDF page ${page}`;
      image.src = url;
      await abortable(image.decode(), signal);
      printDocument.body.append(image);
    }
    const style = printDocument.createElement("style");
    style.textContent = `
      @page { margin: 0; }
      html, body { margin: 0; padding: 0; background: #fff; color-scheme: light; }
      img { display: block; break-after: page; }
      img:last-child { break-after: auto; }
      ${[...paperStyles.values()].join("\n")}
    `;
    printDocument.head.append(style);
  } catch (error) {
    dispose();
    throw error;
  } finally {
    canvas.width = canvas.height = 0;
  }
  return {
    print() {
      frame.contentWindow.print();
    },
    dispose
  };
}
