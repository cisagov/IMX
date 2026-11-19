# IMX server

The FastAPI application runs as `main:app` on port 8000. Endpoint handlers,
controllers, outbound APIs, database clients, authentication, logging, and startup
configuration have separate packages. STIX/MISP conversion engines are in
`controllers/conversion`. The component and container image name is `server`.

Run `mise run install`, then `mise run dev` from this directory.
Run `mise run check`, `mise run test:coverage`, and `mise run build` to
check the source, exercise the isolated tests, and build the Python distributions.
The `test:e2e` and `test:smoke` tasks start a disposable local server unless
`E2E_BASE_URL` supplies an existing server URL.

Configuration uses Pydantic settings such as `AUTH_MODE`, `BASIC_AUTH_USERNAME`,
`BASIC_AUTH_PASSWORD`, `OIDC_PROVIDER`, and `OIDC_ISSUER`. Deployment values belong
in environment variables or an ignored `.env.local`. Nested application settings,
including named TAXII servers, are loaded from `config.json`; `CONFIG_PATH` selects
an explicit file. Use the repository's `config.json.example` as the starting point.

The client reads public configuration from `/config` and the current profile from
`/users/me`. `/health/live` and `/health/ready` bypass authentication. Browser OIDC
sessions are managed by the client container's OpenResty proxy, which forwards the
access token to this API.

## Conversion APIs

All conversion routes use the same authentication, request logging, size limits,
and error responses as the rest of the API. Synchronous converters run in worker
threads. The client proxy exposes these paths under `/api`.

| Route                | Request                                                               | Response                                                                                   |
| -------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `POST /stix_1`       | JSON `{format, data}` or form fields `format` and JSON-encoded `data` | Raw text, CSV, STIX XML, AIS XML, or STIX 1 JSON for `txt`, `csv`, `xml`, `ais`, or `json` |
| `POST /misp-to-stix` | JSON containing a MISP `Event` or `Attribute`                         | STIX 2.1 bundle JSON                                                                       |
| `POST /stix-to-misp` | JSON `{bundle, title, producer}`                                      | MISP event JSON with event fields at the top level                                         |

`data` for `/stix_1` is an array of document nodes containing `type` and `attribs`.
Conversion responses have their native content type and no extra response
envelope. Invalid conversion data returns 400; MISP conversion routes require a
JSON content type and return 415 for other types. Errors retain the API envelope
with `error`, `status_code`, `message`, and `request_id`.

`MAX_JSON_SIZE` applies to JSON and structured JSON media types, such as
`application/stix+json`, except on `POST /identify-stix` and `POST /identify-stix-vt`,
which use `MAX_IDENTIFY_JSON_SIZE` because the client uploads large text files to
them in chunks. `MAX_UPLOAD_SIZE` applies to multipart bodies, including
their form overhead; URL-encoded forms use `MAX_REQUEST_SIZE`. Oversized requests
return 413, including streamed bodies without a Content-Length header.
`MAX_TEXT_UPLOAD_SIZE` caps the total size of a text file the client will upload
in chunks; the client reads it and `MAX_UPLOAD_SIZE` from `GET /config`.

`POST /bundles` stores bundles, and TAXII publication saves submissions and
updates their status. `PUT /bundles` and `DELETE /bundles` acknowledge requests
without changing stored data. Document conversion uses `/stix_1` with the request
format described above.

## Analyst1

When `A1_ENABLED` is set, the server proxies Analyst1 so its credentials
(`A1_USER`/`A1_PASS`) never reach the browser. `A1_URL` is the Analyst1 API base
(for example `https://a1.example/api/1_0/`); `A1_SSL=false` disables certificate
verification. The `/a1` routes return 503 while the integration is disabled.

| Route                                            | Purpose                                              |
| ------------------------------------------------ | ---------------------------------------------------- |
| `GET /a1/evidence?search_term=&page=&page_size=` | Indicator-value search (wildcards added server-side) |
| `GET /a1/evidence/{id}`                          | One evidence package                                 |
| `GET /a1/evidence/{id}/indicators`               | Every indicator for the package, all pages collected |
| `GET /a1/evidence/{id}/stix`                     | The package as a STIX 2.1 bundle                     |
| `GET /a1/actor/{id}`                             | One threat actor                                     |

`POST /a1/stix-one` keeps the legacy Node contract: `{evPkgs: [{evID, indIDs}]}`
in, and each package's STIX 1.1 AIS XML out, XML-escaped and concatenated for the
client to decode. Errors: 503 when A1 is disabled, 403 when an `evID` is missing,
400 for no `evPkgs` or unconvertible data (including a report TLP other than GREEN,
WHITE or AMBER), and 500 when an Analyst1 lookup fails. A 400 for unconvertible data
says why in `message`. A failed package doesn't stop the others, but the response
then carries the last error.

## Extracting STIX from text and documents

`POST /identify-stix` accepts JSON `{"text": "Observed 192[.]0[.]2[.]8"}` and
returns `{"objects": [...]}` containing STIX 2.1 objects. `POST /identify-stix-vt`
is a compatible alias used by the VirusTotal dialog. These routes identify
observables locally; they do not query VirusTotal or visit extracted URLs.

`PUT /identify-stix-file/{fileName}` accepts a multipart upload in the `file`
field and returns the same response. URL-encode the filename. An optional
`password` form field decrypts supported password-protected PDF and Microsoft
Office documents. Passwords belong in the multipart body, never in the URL.

Document decoding runs in Python without Apache Tika, Java, or another service.
Supported formats include plain text, JSON, CSV/TSV, HTML, XML, PDF, Word 97+
DOC, DOCX/DOCM, XLS, XLSX/XLSM, PPTX/PPTM, RTF, ODT/ODS/ODP, and EML. The existing
browser chooser exposes its original subset of these formats. Image-only PDFs
require OCR before importing; generic archives, pre-Word-97 DOC, and encrypted
OpenDocument files are unsupported. Corrupt documents and incorrect or missing
passwords return 400; unsupported formats return 415. Requests still use the
normal authentication, request IDs, logging, and upload limits. Document text,
archive expansion, and PDF page counts have additional limits: 2 million text
characters, 40 MiB of expanded archive content, 2,000 archive entries, and 500 PDF
pages. Exceeding a processing limit returns 413. Uploaded files are decoded in memory.

Extraction recognizes IP addresses and networks, domains, URLs (including queries),
email and MAC addresses, file hashes and names, paths, and Windows registry keys.
It also recognizes explicit PID/ASN/base64 labels, CVE identifiers, embedded STIX
2.1 JSON objects, and STIX patterns. Common defanged notation such as `[.]` and
`hxxps` is normalized. Regexes locate candidates; Python parsers and STIX 2.1
constructors validate values and generate IDs. STIX patterns become Indicator
objects with `pattern_type: "stix"` and `pattern_version: "2.1"`.

Duplicate observables are removed. Hashes remain separate unless the source
already supplies a structured file object; nearby filenames and hashes are not
assumed to describe the same file. Unlabeled numbers and arbitrary base64-looking
words do not become processes or artifacts. Extraction suggests syntactically
valid objects for analyst review; it does not establish that an observable is
malicious. Text with no matches returns an empty `objects` array.
