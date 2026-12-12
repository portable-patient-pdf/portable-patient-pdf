import { DATA, FORMAT_MAJOR, MANIFEST, NAMESPACE, REDACTION, SPEC_URL } from "./format.js";

export interface Metadata {
    title: string;
    generatedAt: string;
    creator: string;
    producer: string;
    level: "A" | "B" | "U";
    includesRedaction: boolean;
}

const fields = [
    ["DocumentType", "Text", "Declares the file a Portable Patient PDF"],
    ["SchemaVersion", "Integer", "Major version of the Portable Patient PDF format"],
    ["SpecURL", "URI", "Address of the format specification"],
    ["DataFileName", "Text", "Name of the attached FHIR data file"],
    ["ManifestFileName", "Text", "Name of the attached manifest"],
    ["RedactionFileName", "Text", "Name of the attached redaction manifest"],
] as const;

function xml(text: string): string {
    return Array.from(text, scalar => {
        const code = scalar.codePointAt(0)!;
        if (code < 32 && code !== 9 && code !== 10 && code !== 13
            || code >= 0xd800 && code <= 0xdfff || code === 0xfffe || code === 0xffff) {
            throw new TypeError("Metadata contains a character that XML 1.0 cannot represent.");
        }
        return scalar;
    }).join("").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

/** Construct PPP metadata for a PDF whose archival level has been established by the caller. */
export function buildXMP(metadata: Metadata): Uint8Array<ArrayBuffer> {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(metadata.generatedAt)
        || Number.isNaN(Date.parse(metadata.generatedAt))) {
        throw new TypeError("Expected a UTC generation timestamp.");
    }
    if (!["A", "B", "U"].includes(metadata.level)) throw new TypeError("Invalid PDF/A-3 level.");
    const definitions = fields.map(([name, type, description]) =>
        `<rdf:li rdf:parseType="Resource"><pdfaProperty:name>${name}</pdfaProperty:name>
<pdfaProperty:valueType>${type}</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category>
<pdfaProperty:description>${description}</pdfaProperty:description></rdf:li>`).join("\n");
    const redaction = metadata.includesRedaction ? `<ppp:RedactionFileName>${REDACTION}</ppp:RedactionFileName>` : "";
    return new TextEncoder().encode(`<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"
xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"
xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:ppp="${NAMESPACE}">
<pdfaid:part>3</pdfaid:part><pdfaid:conformance>${metadata.level}</pdfaid:conformance>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(metadata.title)}</rdf:li></rdf:Alt></dc:title>
<xmp:CreateDate>${metadata.generatedAt}</xmp:CreateDate><xmp:ModifyDate>${metadata.generatedAt}</xmp:ModifyDate>
<xmp:CreatorTool>${xml(metadata.creator)}</xmp:CreatorTool><pdf:Producer>${xml(metadata.producer)}</pdf:Producer>
<ppp:DocumentType>PATIENT-DOCUMENT</ppp:DocumentType><ppp:SchemaVersion>${FORMAT_MAJOR}</ppp:SchemaVersion>
<ppp:SpecURL>${SPEC_URL}</ppp:SpecURL><ppp:DataFileName>${DATA}</ppp:DataFileName>
<ppp:ManifestFileName>${MANIFEST}</ppp:ManifestFileName>${redaction}
</rdf:Description>
<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/"
xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource">
<pdfaSchema:namespaceURI>${NAMESPACE}</pdfaSchema:namespaceURI><pdfaSchema:prefix>ppp</pdfaSchema:prefix>
<pdfaSchema:schema>Portable Patient PDF</pdfaSchema:schema>
<pdfaSchema:property><rdf:Seq>${definitions}</rdf:Seq></pdfaSchema:property>
</rdf:li></rdf:Bag></pdfaExtension:schemas>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`);
}
