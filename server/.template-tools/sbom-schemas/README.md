# CycloneDX schemas

This directory contains the official CycloneDX 1.7 JSON schema and its referenced
schemas. `origins.json` records download URLs, retrieval dates, licenses and
SHA-256 hashes. `LICENSE` contains the upstream Apache-2.0 license.

Keep schema files unchanged and exclude them from automatic formatting.
The SBOM helper checks their hashes and resolves references from this directory.
Unknown references fail validation.

To update the schemas:

1. Review the upstream specification and referenced schemas.
2. Download the original files and update `origins.json`.
3. Update the helper's required schema version and run its tests.

Validation checks document structure, duplicate `bom-ref` identifiers and missing
dependency references. It cannot establish whether the inventory is complete.
Keep scope and completeness declarations in generated SBOMs.
