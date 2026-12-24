// Carregue o leitor e seu worker somente ao receber uma planta em PDF.
export async function firstPage(data) {
  const { getDocument, GlobalWorkerOptions } =
    await import("pdfjs-dist/build/pdf.mjs");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  GlobalWorkerOptions.workerSrc = worker.default;
  return rasterPage(getDocument, data, () => document.createElement("canvas"));
}
export async function rasterPage(getDocument, data, canvasFactory) {
  const task = getDocument({
    data,
    isEvalSupported: false,
    disableWorkerRendering: true,
    maxImageSize: 32000000,
  });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: 2200 / Math.max(width, height),
    });
    const canvas = canvasFactory();
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({
      canvasContext: canvas.getContext("2d"),
      viewport,
      background: "#fff",
    }).promise;
    return canvas;
  } catch {
    throw Error("Use um PDF sem senha ou exporte a página como imagem.");
  } finally {
    await task.destroy();
  }
}
