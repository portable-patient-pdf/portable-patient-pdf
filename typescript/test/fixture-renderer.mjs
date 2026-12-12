import { breakTextIntoLines, PDFArray, PDFDocument, PDFName, PDFString } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

export function fixtureRenderer(fontBytes) {
    return async function render({ title, notice, sources = [], details = [] }) {
        const pdf = await PDFDocument.create({ updateMetadata: false });
        pdf.registerFontkit(fontkit);
        const font = await pdf.embedFont(fontBytes);
        const page = pdf.addPage();
        const lines = [title, notice, "About this document", "The FHIR record and manifest accompany these pages.",
            ...details, ...sources.flatMap(source => [source.label,
                ...(source.text ?? ["Pages unavailable for safe source-text redaction."])])]
            .flatMap(text => text.split("\n"));
        let y = 730;
        for (const [index, line] of lines.entries()) {
            const size = index === 0 ? 14 : 10;
            for (const run of breakTextIntoLines(line, [" "], 490, text => font.widthOfTextAtSize(text, size))) {
                page.drawText(run, { x: 55, y, font, size });
                y -= 18;
            }
        }
        const baseURL = "https://portable-patient-pdf.github.io/";
        const annotations = PDFArray.withContext(pdf.context);
        const link = (text, url, x, y) => {
            const width = font.widthOfTextAtSize(text, 9);
            page.drawText(text, { x, y, size: 9, font });
            annotations.push(pdf.context.register(pdf.context.obj({
                Type: "Annot", Subtype: "Link", Rect: [x, y - 2, x + width, y + 10],
                F: 4, Border: [0, 0, 0], A: { S: "URI", URI: PDFString.of(url) },
            })));
            return x + width;
        };
        ["spec/1/", "about/", "read/"].forEach((path, i) => link(baseURL + path, baseURL + path, 55, 435 - i * 15));
        const opening = "This is a Portable Patient PDF. ";
        page.drawText(opening, { x: 55, y: 30, size: 9, font });
        const end = link("About the format", baseURL + "about/", 55 + font.widthOfTextAtSize(opening, 9), 30);
        page.drawText(" · ", { x: end, y: 30, size: 9, font });
        link("How to read this file", baseURL + "read/", end + font.widthOfTextAtSize(" · ", 9), 30);
        page.node.set(PDFName.of("Annots"), annotations);
        return { pages: await pdf.save(), sourceNotices: Object.fromEntries(sources.map(source => [source.resource, { firstPage: 1, lastPage: 1 }])) };
    };
}
