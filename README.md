# WWW Note

[English](README.md) | [Russian](README.ru.md)

*A minimal, local desktop editor for books, notes, and focused writing, with a calm matte graphite interface.*

Organize folders, chapters, and long-form writing in one quiet workspace. WWW Note runs locally on Windows and stays within reach in the system tray.

## Screenshots

### Editor

![Editor](docs/screenshots/en/editor.png)

### Appearance

![Appearance settings](docs/screenshots/en/appearance.png)

### Lock screen

![Lock screen](docs/screenshots/en/lockscreen.png)

### About and shortcuts

![About WWW Note](docs/screenshots/en/about.png)

## Features

- **Local and private:** your writing stays on your computer. No cloud account or telemetry.
- **English and Russian:** choose English, Russian, or System default in Appearance. You can also switch languages on the lock screen. Language changes preserve your document content.
- **Protected workspace:** PIN unlock, quick locking, configurable auto-lock, and AES-256-GCM encryption when protection is enabled.
- **Your atmosphere:** graphite and warm paper themes, custom background images, blur, dimming, sidebar transparency, and custom colors.
- **Focused writing:** a clean page, focus and typewriter modes, paragraph focus, nested folders and chapters, word goals, and live word, character, and reading-time statistics.
- **Keyboard-first:** global quick capture from any app, document and project search, a command palette, and system tray access.
- **Rich text and images:** Markdown shortcuts, an outline, plain-text paste, image cropping and resizing, and global or per-document typography.
- **Version history and exports:** manual and automatic snapshots, local backups, and document or whole-book export to Markdown, TXT, and PDF.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Open from any app | `Ctrl + Shift + Space` |
| Show or hide folders and chapters | `Ctrl + Tab` |
| Command palette | `Ctrl + K` |
| Find in document | `Ctrl + F` |
| Search projects | `Ctrl + Shift + F` |
| Paste without formatting | `Ctrl + Shift + V` |
| Lock a protected database | `Ctrl + L` |

## Download and installation

Windows x64 builds are available in [GitHub Releases](https://github.com/Top1Designer/WWW-Note/releases). The project is also mirrored on [GitFlic](https://gitflic.ru/project/xf1esta/www-note).

- `WWW Note-<version>-x64-Setup.exe` installs the app with a choice of installation folder and shortcuts.
- `WWW Note-<version>-x64-Portable.exe` runs without installation.

Packaged builds do not require Node.js or .NET. Closing the window minimizes the app to the system tray. To quit, use the tray menu or **About > Quit WWW Note**. Fully quit the running version before updating.

Portable means a standalone executable; the database is stored separately in your local user folder.

## Languages

Open **Appearance > App language** and choose **English**, **Russian**, or **System default**. System mode uses Russian for Russian-language systems and English elsewhere. Both editor windows save their changes before reloading. Your writing, folder names, and document titles are never translated automatically.

## Build from source

Stack: **Electron, JavaScript, HTML/CSS, Tiptap, Lucide**. Use Windows x64, Node.js 24 LTS, and npm.

```bash
npm install
npm start
```

Build the interface and run the unit checks:

```bash
npm run build
npm test
```

Run the language and plain-text paste UI checks:

```bash
npm run test:localization
npm run test:plain-paste
```

Create both Windows x64 packages:

```bash
npm run package:windows
```

The installer and portable executable are written to `release/windows/`. For a portable-only build, use `npm run package:portable`.

If your npm configuration disables dependency install scripts and Electron is missing its binary, run `node node_modules/electron/install.js` before launching or packaging.

### Data and starter appearance

`assets/default-appearance.json` and `assets/default-background.png` contain the public starter appearance. The preset applies only to a new database. Existing preferences are preserved; personal documents, history, and credentials are not part of the preset.

Local databases, backups, uploaded wallpapers, dependencies, and build output are excluded by `.gitignore`. Set `FIESTA_NOTES_HOME` to a separate folder for an isolated development profile. This legacy environment variable and existing storage paths remain stable for compatibility.

See [Architecture](docs/ARCHITECTURE.md) and [Localization](docs/LOCALIZATION.md) for implementation details.

## License

Source code is licensed under the [MIT License](LICENSE). Third-party dependencies retain their original licenses.
