# Architecture

WWW Note is an offline Windows editor built with Electron, JavaScript, Tiptap, and Lucide.

| Area | Responsibility |
| --- | --- |
| `electron/main.cjs` | Window lifecycle, tray, global shortcuts, trusted IPC, native dialogs, and exports |
| `electron/preload.cjs` | Narrow context-isolated API exposed to the renderer |
| `electron/storage.cjs` | Document files, nested folders, preferences, and snapshots |
| `electron/security.cjs` | PIN validation, key handling, encryption, locking, and scheduled backups |
| `electron/backups.cjs` | Backup validation and restoration into a separate folder |
| `electron/export.cjs` | Markdown, text, and print-ready HTML without modifying source documents |
| `ui/` | Editor, navigation drawer, search, settings, media tools, and lock screen |
| `locales/en.json` | English translations for application-owned strings |
| `assets/` | Application branding and the public starter appearance |

## Data flow

The renderer edits Tiptap JSON and sends validated changes through the preload API. The main process owns filesystem access and the database. Documents are stored separately, while the project index keeps folder hierarchy and document metadata. Preferences are independent of document content.

When protection is enabled, local database files and snapshots use AES-256-GCM. The PIN protects the database key. Backups keep the credentials that were active when they were created. Restoring a backup uses a separate destination and preserves the existing database.

The renderer uses context isolation, sandboxing, a restrictive content security policy, and embedded images. Normal editor sessions block external HTTP requests. All editing and saving work without a cloud service.

## Language and display settings

Typography can be global or document-specific. The background and sidebar settings affect presentation only. The bundled starter appearance is applied only to a new database.

Language selection supports English, Russian, and system mode. See [Localization](LOCALIZATION.md) for catalog conventions and the save-before-reload behavior.

## Development and packaging

`npm run build` bundles the renderer. `npm run package:windows` stages the application and creates an NSIS installer and a portable Windows x64 executable. Generated output is ignored by Git. The `.tools/` folder is only an optional local Node.js toolchain and is not required when Node.js is installed normally.
