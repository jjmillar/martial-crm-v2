Objective: a document cloud per school in Ajustes: upload basic files (max 5 MB), see them all, rename them and sort them into folders, with the signed informed consents always there as PDFs in a fixed folder nobody can delete, and a storage quota so the database doesn't fill up.
Branch: `nube` (one commit per task, PR + Netlify deploy preview; DB push and merge only with the user's OK) · Test runner: `npm run test:db` + `npm run test` + `npm run lint` + `npm run typecheck` + `npm run build`.

## Specs

- **S1 Where.** "Agreguemos el menu de ajustes de la escuela, una nube, donde sean visibles todos los documentos que se suban, y la posibilidad de subir documentos". Ajustes → Escuela → "Nube" (accordion), for the school's CEO/owner and admins.
- **S2 Files.** "que se suban en los diferentes formatos basicos, en no mas de 5mb". Allowlist: PDF, images (JPG, PNG, WebP), Word/Excel/PowerPoint (old and new), OpenDocument, TXT, CSV. 5 MB per file, checked in the browser, in the bucket and in the database.
- **S3 Edit = organize only.** "Que éstos se puedan editar a modo visible solamente como cambiarles el nombre y ordenarlos en carpetas". The content is never edited: rename, move to a folder, download/see, delete. Folders: create, rename, delete (their files go to "Sin carpeta").
- **S4 Signed consents.** "incluyendo los consentimientos informados firmados que queden en formato pdf aqui en una carpeta por defecto inamovible para que el usuario no la borre". Fixed folder "Consentimientos firmados": lists every signature of the school (trial class and students), each one downloadable as a real PDF (logo, texts accepted, signer, signature, evidence). It is built from the signature rows (which are never edited or deleted), so the folder and its files can't be renamed, moved or deleted, and it uses no storage.
- **S5 Space and security.** "busca sobre esto y preocúpate de la seguridad y uso de la base de datos, ya que una nube debería tener cierto espacio para que no colapse por ahora". Quota per school (default 200 MB, set only by the platform in `cloud_quotas`), shown as a usage bar; uploads over the quota are refused. Supabase Free includes 1 GB of file storage, Pro 100 GB then about USD 0.021/GB. OWASP File Upload: allowlist of types, file signature checked in the browser, random storage names, size limit, download as attachment, private bucket with short signed URLs.
- **S6 Who.** Only the school's admins and owner (and the platform CEO) see or change the cloud; never teachers, students or `anon`, never another school. Deletions are logged in the audit log.
- **S7 House rules.** impeccable craft-floor + screenshots (390/1440, light/dark); pop-ups in place; toggles not checkboxes; no tabs; no eyebrows; lists show 10 + "Mostrar más".

## Tasks

- [x] **T1 DB.** Migration `20261207000001_cloud.sql` (tables `cloud_folders`, `cloud_files`, `cloud_quotas`; RPCs register/rename/move/delete, folders, usage; `cloud_object_access()` for storage) + `20261207000002_cloud_storage.sql` (private bucket `nube`, 5 MB, mime allowlist, policies). Test first: `scripts/db/cloud.check.mjs` (stub `storage.objects`).
  - Files: supabase/migrations/20261207000001_cloud.sql, supabase/migrations/20261207000002_cloud_storage.sql, scripts/db/cloud.check.mjs, scripts/db/security.check.mjs
  - Risk: high (new storage, security) → security check + advisors after push.
- [x] **T2 File rules + PDF.** `src/modules/nube/files.ts` (types allowlist, extension ↔ signature check, size, safe names) and `src/modules/nube/pdf.ts` (minimal PDF writer: Helvetica text + JPEG images, no new dependency) + `consentPdf.ts` (signature → PDF). Unit tests first.
  - Files: src/modules/nube/*.ts, *.test.ts
  - Risk: medium.
- [x] **T3 UI.** `src/modules/nube/Nube.tsx` + api + css, wired in AjustesPage. Mocked Playwright QA at 390/1440, light/dark.
  - UI: impeccable (craft-floor)
  - Files: src/modules/nube/*, src/modules/ajustes/AjustesPage.tsx
  - Risk: medium.
- [x] **T4 Docs.** docs/security.md section, regen types after push, release log.

## Log
- 2026-12-07 card "Nube" (Trello MOjoCPyy), literal request: "Agreguemos el menu de ajustes de la escuela, una nube, donde sean visibles todos los documentos que se suban, y la posibilidad de subir documentos, que se suban en los diferentes foratos basicos, en no mas de 5mb. Que éstos se puedan editar a modo visible solamente como cambiarles el nombre y ordenarlos en carpetas, que sea una nube donde todos los documentos sean visibles, incluyendo los consentimients informados firmados que queden en formato pdf aqui em una carpeta por defecto innamobible para que el usuario no al borre. Además busca sobre esto y preofucpate de la seguridad y uso de la base de datos, ya que una nube debería tener cierto espacio para que no colapse por ahora. Despues cuando venda el crm, analizaremos ls espacios mas reales y aterrizados para ajustar precios."
- T1: cloud.check.mjs written first, RED observed (cloud_files missing); then 63/63 PASS (one expectation fixed: the refused cross-school upload counts in school 2's usage). Full test:db green, security.check unchanged (no new anon RPC).
- T2: files/pdf/consentPdf tests written first, RED observed (modules missing); then 18/18 GREEN. PDF checked with pypdf (strict) and rendered with PyMuPDF.
- T3: UI + Nube.test.tsx written after the code (no RED; 6 tests). Mocked Playwright QA (scratchpad %TEMP%/mcrm-nube/qa-nube.mjs) 64/64 at 390/1440, light/dark: usage, fixed consents folder, consent PDF download (logo + signature embedded, checked rendered), rename/move, delete (RPC then storage), upload refusing wrong type and fake PNG, new folder, empty states. Fixed after the shots: "0 KB" for tiny files, "⋯" on consent rows.
- T4: docs/security.md section. Pending the user's OK: db push (2 migrations), types regen, advisors, merge to main.
- 2026-12-09 user OK ("te doy el OK para la nube"): `db push --include-all` applied 20261207000001/2 to production (20261209000001 from PR #9 was already there; its file was placed temporarily, uncommitted, so the history matched). Types regenerated (they also include the check-in questions tables, already live). Advisors: only the expected "authenticated can execute SECURITY DEFINER" for the cloud RPCs; nothing for anon. Bucket `nube` checked: private, 5 MB, 15 MIME types.
