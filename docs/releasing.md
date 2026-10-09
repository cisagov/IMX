# Releases

Conventional Commits determine semantic versions:

| Commit                             | Release    |
| ---------------------------------- | ---------- |
| `fix: ...`                         | patch      |
| `feat: ...`                        | minor      |
| `feat!: ...` or `BREAKING CHANGE:` | major      |
| Other conventional types           | no release |

Merge requests targeting the default branch preview the version and release
notes without publishing. Default-branch pushes create release commits and tags
when releasable changes exist. Tag pipelines build and publish immutable images
and retain SBOMs as internal GitLab artifacts.

## CI configuration

`SEMANTIC_RELEASE_IMAGE` must include the shared release helpers and presets.
Configure verified `GIT_AUTHOR_EMAIL` and `GIT_COMMITTER_EMAIL` for release
automation, along with registry credentials in CI settings.

`.releaserc.json` extends `/etc/semantic-release/base.json`. Native
`linkCompare: false` and `linkReferences: false` options keep generated release
notes and changelogs free of repository links. The shared CI component runs
Semantic Release directly for publication and its credential-free helper for
previews. Both programs must be present in the approved release image.
The shared `security-public-content` CI job checks publishable content and history.

Image signing, provenance attestation and their verification are disabled.
SBOMs, scan reports, deployment values and container images remain internal
unless separately configured for publication.

## Existing release information

```sh
mise run release:info -- v1.2.3
```

This reads an existing tag and returns JSON containing `schema_version`, `tag`,
`commit`, `version` and `notes`. It uses the changelog at that tag, does not
calculate a new version and does not publish. Review the selected tag and notes
against the publication policy before publishing them.

A mirror must receive both the release commit and its tag. Git mirroring alone
does not create a release page on the destination service.
