// Texto de un PDF armado por renglones (pdf.js agrupa por posición vertical).
// Sirve para los resúmenes de tarjeta que son PDF con texto (no escaneados).
export async function pdfText(file) {
    const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const lines = [];
    for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const { items } = await page.getTextContent();
        // Renglón = misma altura (con tolerancia); dentro del renglón, de izquierda a derecha.
        const rows = [];
        for (const it of items) {
            if (!it.str?.trim()) continue;
            const y = it.transform[5];
            const x = it.transform[4];
            let row = rows.find((r) => Math.abs(r.y - y) < 3);
            if (!row) rows.push((row = { y, parts: [] }));
            row.parts.push({ x, s: it.str });
        }
        rows.sort((a, b) => b.y - a.y);
        for (const r of rows) lines.push(r.parts.sort((a, b) => a.x - b.x).map((x) => x.s.trim()).join(' '));
    }
    return lines.join('\n');
}

export function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}
