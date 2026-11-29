# Localization

WWW Note supports English (`en`), Russian (`ru`), and the system language (`auto`). System mode uses Russian on Russian-language systems and English elsewhere. Choose a language in Appearance or on the lock screen.

## Application strings

- `locales/en.json` maps Russian source strings to English translations.
- `electron/localization.cjs` implements `t()` for static strings and `lt` for static template segments. Interpolated values are never translated.
- `ui/localization.js` initializes the renderer from the main process bootstrap. It translates the initial HTML once, before any user documents are loaded. Dynamic controls use `t()` and `lt` directly.
- Electron dialogs, tray entries, validation errors, and export labels use the same catalog. Dates and numbers use the current locale.

Example:

```js
const label = t('Новый документ');
const title = lt`Продолжить: ${document.title}`;
```

Add the corresponding English entries to `locales/en.json`. Never pass document bodies, user-created titles, filenames, or arbitrary HTML containing user content into `t()`. Keep technical identifiers, file formats, IPC channels, and storage paths stable across languages.

## Persistence and switching

The `language` preference accepts only `auto`, `en`, or `ru`. Before changing language, the main process flushes both editor windows and the quick draft, saves the preference, updates the tray menu, and reloads both renderers. Existing document content is left unchanged.

The profile's appearance cache stores the language choice for the lock screen. Switching language while locked updates only that non-sensitive cache; the preference is copied into the encrypted database after a successful unlock.

## Checks

```bash
npm test
npm run test:localization
```

The UI check covers translated settings and commands, saving edits during a language change, persistence after restart, language switching on the lock screen, and preservation of user text. Tests use isolated temporary profiles.
