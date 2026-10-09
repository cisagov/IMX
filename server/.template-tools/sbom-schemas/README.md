# Vendored CycloneDX schemas

These are the official CycloneDX 1.7 JSON schema and its referenced schemas.
`origins.json` records each download URL, retrieval date, license, and SHA-256.
The upstream Apache-2.0 license is preserved in `LICENSE`.

Keep the upstream files byte-for-byte unchanged. Exclude this directory from
automatic formatting and link rewriting. The helper checks schema hashes before
validation and resolves references only from this directory; it never retrieves
schemas from URLs supplied by a BOM. Unknown schema references fail closed.

To update, review the upstream specification and dependency schemas, download
their exact bytes, update the provenance manifest and helper's required schema
version together, and run the helper tests. Do not merely relabel an older BOM
with a newer `specVersion`.

Schema validation verifies document structure and supported formats. The helper
also rejects duplicate `bom-ref` identifiers and dangling dependency references.
Neither check proves that a scanner discovered every component; generated BOMs
therefore retain explicit scope and incomplete inventory declarations.
