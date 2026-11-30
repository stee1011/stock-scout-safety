# HardwarePro implementation plan

## User experience
- Replace the template home screen with a professional, responsive HardwarePro inventory workspace using the requested slate-and-orange palette, Lucide icons, and formal wording.
- Build local sign-in for administrator and worker roles, first-login password change, inactivity sign-out, permission-aware navigation, and access-denied handling.
- Add dashboard, inventory, item details, stock-in/out, transactions, reports, owner messages/outbox, barcode labels, users, audit log, and settings views. Make the worker experience phone-first and hide costs and restricted actions.

## Offline data and workflows
- Keep all business data on the device behind typed data-access functions, using IndexedDB through Dexie as the brief's reliable offline fallback; add schema versions and demo stock/movement records.
- Support item management, stock movement validation, audit history, user administration, WhatsApp message drafts/outbox, and local backup export/import.
- Add report filters and practical CSV/print exports, plus offline-aware messaging, scanner/manual barcode entry, and camera-unavailable handling.
- Add installable PWA metadata and guarded production-only service-worker caching so the published app can reopen offline after its first successful load.

## Validation
- Add focused tests for stock quantity protection and role-based privacy/access rules.
- Verify app routes, sign-in, stock workflows, exports/backup, responsive worker navigation, build diagnostics, and absence of emoji characters in source strings.

## Technical decisions
- Preserve TanStack Start and its generated route system rather than replacing the project's router.
- Use Dexie/IndexedDB instead of sql.js because the brief explicitly allows this fallback and it avoids a Wasm download/initialization dependency.
- Keep all app data local; do not connect Lovable Cloud or any remote database. WhatsApp sending will use the device's click-to-chat handoff and a local pending outbox when offline.
