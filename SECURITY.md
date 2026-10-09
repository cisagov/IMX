# Security

This policy applies to this repository and its published releases.

## Reporting

Public disclosure is prohibited before remediation coordination.

Contact the project maintainers privately to coordinate vulnerability reports.

Reports should include:

- affected component and version;
- reproduction details;
- impact assessment;
- proposed remediation, when available.

## Ownership

The owning development team handles triage and remediation. The security team
provides policy, guidance, and escalation support.

## Controls

The `security:*` mise tasks provide:

- dependency and license analysis;
- working-tree and history secret detection;
- IaC and container scanning;
- SonarQube and Opengrep SAST;
- locally validated CycloneDX 1.7 source, development/build, and release-image
  inventories where applicable.

Trivy usage telemetry and version notices are disabled; vulnerability-data
downloads remain enabled. SBOMs stay in internal GitLab artifact storage and
must not be attached to public releases or added to mirrored source trees.

Image signing and provenance attestation remain disabled until the internal
Sigstore service and trust-root distribution are available. Generated jobs do
not publish repository metadata to public signing, attestation, or transparency
services; SBOMs and reports stay inside GitLab. Fetching upstream packages,
vulnerability data, and verification metadata remains allowed. CI enforces the
configured security controls. Template freshness is advisory:
`mise run template:status` reports it, and a scheduled pipeline opens an update
merge request automatically.

## Supported versions

The default branch and published releases receive security updates. Unsupported
versions require an upgrade before remediation.
