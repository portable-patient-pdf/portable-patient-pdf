# PPP 1 local release review

No code or distributions have been published from this work. These are review findings for the local integration, not changes to the published specification.

## Verified locally

- The installed npm tarball passes its shipped unit tests and Chromium reader smoke test.
- The qpdf-backed reader checks an encoded size bound and stops decoding a Flate attachment when its expanded bytes exceed the configured limit.
- The original writer retains exact FHIR and source bytes under qpdf and veraPDF PDF/A-3b verification. Both installed readers accept the result.
- The three regenerated redaction styles pass veraPDF with embedded fonts. The final-byte audit catches deliberately reintroduced values in pages, Info, XMP, FHIR JSON, and the manifest. Manifests cite fresh resource IDs and carry notices for sources that cannot be safely rendered.
- A separately generated synthetic IPS Bundle exercises the structured redactor at larger scale. Its redacted result passes the pinned HL7 validator against FHIR R4 core with zero errors. The public minimal fixture separately passes IPS 2.0.1 with no application allowlist, and its three redacted variants pass R4 core validation.

## Review findings to close before release

1. Resolve Appendix D's open date rules. The local implementation uses export-time instants for Bundle timestamps and Provenance.recorded, removes original optional instants, and represents an observation redacted to month precision as an effectivePeriod with month-precision bounds and a note. The existing FHIR R4 validator rejects month-only effectiveDateTime on some observations. Public text must distinguish fresh export timestamps from exact dates inherited from a record. The local experimental redacted API still accepts a caller-specified export timestamp.
2. Source documents currently use cited-only or not-shown carriage. Text-only reconstruction needs aligned rendered-page recognition and text-layer spelling, scanner patterns, and fuzzy checking where the specification requires them. The local implementation does not publish an OCR claim.
3. Make the release's supported audit surface explicit. The local post-write audit refuses tagged pages, outlines, opaque data, and PDF graphics outside the supported text renderer. A broader renderer or attachment surface needs a corresponding independent audit before support is advertised.
4. Package the pinned qpdf runtime with notices for linked dependencies or document a reproducible external runtime distribution. The current npm smoke artifact takes a separately built qpdf factory.
5. Finalize checks for Appendix D departures and run full writer distribution smoke coverage in both Node and a browser. The independently generated public fixture already passes unredacted IPS, and all three redacted transformations pass FHIR R4.
