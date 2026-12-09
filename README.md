# Chief Tailors

**Chief Tailors** is an offline-first desktop application for managing a tailoring shop's customer register, measurement history, stitching instructions, and printable order slips. It is designed for a single shop computer and supports an English/Urdu workflow.

The application runs locally on Windows. Customer and order data is stored in a local SQLite database; the app does not require an internet connection or a hosted service for normal operation.

## What it does

- **Create and manage slips** with customer details, slip number, order and return dates, measurements, stitching notes, total, and advance paid.
- **Reuse customer records** and look up customers by name or phone number.
- **Review customer history**, including previous slips and saved measurements.
- **Search and browse the register** with paginated results and search across slip details, customer text, and partial phone numbers.
- **Print or save a slip as PDF.**
- **Customize shop details** shown on the printed slip, including names, addresses, contact numbers, and footer text.
- **Export and restore register backups** containing shop settings, customers, and slips.
- **Create automatic SQLite backups** locally and, when configured, in a secondary folder.
- **Work offline** with local database and application assets.

## Technology

- Electron
- React and TypeScript
- Vite via Electron Vite
- SQLite (`better-sqlite3`) with full-text search indexes
- Tailwind CSS

The renderer communicates with the Electron main process through a narrow preload API. Database operations and file/print dialogs are handled by the desktop process rather than browser HTTP endpoints.

## Requirements

For development and packaging:

- Windows (the provided production installer target is Windows NSIS)
- Node.js **22.12.0 or newer**
- npm

The installed application bundles Electron and does not require Node.js on the shop computer.

## Development

Install dependencies from the lockfile:

```powershell
npm ci
```

Start the desktop application in development mode:

```powershell
npm run dev
```

### Available commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Electron and the Vite development server |
| `npm run lint` | Type-check the TypeScript application |
| `npm test` | Run the SQLite/database test suite |
| `npm run build` | Build the Electron application into `out/` |
| `npm run start` | Preview the production build |
| `npm run package:win` | Build and create the Windows NSIS installer |
| `npm run clean` | Remove generated `dist/` and `out/` build directories |

Run the relevant checks before packaging or publishing:

```powershell
npm run lint
npm test
npm run build
```

## Windows release

Create the Windows installer with:

```powershell
npm run package:win
```

The installer is written to `release/`. It uses NSIS, allows the user to choose an installation directory, and creates Start Menu and desktop shortcuts. The build computer needs the project dependencies installed; the packaged application does not need Node.js or network access to run.

## Data storage and backups

### Application database

The live SQLite database is stored in Electron's per-user application data directory as `cheef_tailors.db`. The exact directory is determined by Electron and the current operating system account. The application creates a new, empty register when no database exists.

For legacy installations, if the live database is missing and `data/cheef_tailors.db` exists beside the application, the app copies it into the per-user data directory using SQLite's backup API. The bundled/source database is not modified, and an existing live database takes precedence.

### Automatic backups

- A daily SQLite backup is attempted when the application starts and checked again every six hours.
- Daily backup files are kept in the app's per-user `backups` directory.
- The app retains the 14 most recent daily backup files in each backup directory it manages.
- A secondary backup folder can be selected in Settings. On Windows, `D:\ChiefTailorsBackups` is suggested when a `D:\` drive is available.
- Backup status and secondary-folder errors are available in Settings. A secondary backup failure does not replace the primary local backup.

Automatic database backups are distinct from exported register backups: they are SQLite database files intended for recovery, while the register export is a portable JSON file.

### Export and restore

Use **Export Register Backup** to save shop settings, customers, and slips to a JSON file. Use **Restore Register Backup** to select a compatible export and replace the current register.

> **Important:** Restore replaces the current register. Export a backup first and verify that the file is stored somewhere safe. Before restoring, the app also writes a safety export of the current data to the app's `backups` folder. Restore validates the backup before applying it, and backups from earlier supported versions are accepted.

Backups may contain customer names, phone numbers, addresses, measurements, and order information. Store exported and automatic backups with the same care as the live database, and restrict access to the Windows account and backup locations.

## Architecture and data boundaries

- The application is intended for a **single local shop computer**. There is no cloud synchronization, hosted API, or multi-user collaboration.
- SQLite persistence and search are implemented in `src/shared/database.ts`.
- Electron lifecycle, native dialogs, printing, and IPC handlers are implemented in `electron/main.ts`.
- The preload bridge is defined in `electron/preload.ts`; the UI calls it through `src/lib/api.ts`.
- The React interface and printable slip views are in `src/components/` and `src/App.tsx`.
- Database tests are in `src/shared/database.test.ts`.

The application does not currently provide a payment ledger, order-status workflow, or payment dashboard. Total and advance paid are recorded on each slip.

## Operational guidance

1. Use a dedicated Windows user account for shop operations.
2. Keep regular backups on a separate drive or other protected location; a backup on the same computer is not protection against drive failure.
3. Periodically confirm that the secondary backup location is available and that Settings shows a recent successful backup.
4. Test recovery using a copy of a backup before relying on it for a real recovery.
5. Before replacing or uninstalling the app, export the register and confirm the backup is accessible.

## Project layout

```text
electron/                 Electron main process and preload bridge
src/
  components/             Register, customer, settings, and slip UI
  lib/                    Renderer API wrapper
  shared/                 SQLite data service and database tests
  types/                  Shared TypeScript data contracts
build/                    Installer assets
public/                   Static application assets
```
