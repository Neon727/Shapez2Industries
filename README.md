![Shapez2Industries Logo](./assets/logo_large.png)

Shapez2Industries is a save-conversion utility for **shapez**. It helps you take a save created in vanilla shapez and load it in a session where the **shapez Industries** mod is active.

The conversion happens while a selected save is loading. Shapez2Industries checks that shapez Industries is enabled, adds its mod metadata to the save, identifies known Industries building types, and performs basic compatibility repairs. It also writes useful diagnostic information to the browser console.

You do not need to edit any save files manually. Download the mod, place it in shapez's mods folder, and restart the game. Open the **S2I** circle button in the main menu's bottom-right corner to access conversion and backup tools, or press **Ctrl+M** to go straight to the conversion picker.

> [!WARNING]
> Back up your save before converting it. Conversion intentionally changes save data, and shapez Industries may also modify or reject data that belongs to a different game or mod setup.

## Requirements

- **shapez 1.5.0 or newer**
- The **shapez Industries** mod installed in shapez's mods folder
- A backup of the save you plan to convert
- The browser console if you want detailed conversion diagnostics

Shapez2Industries requires shapez Industries to be loaded when the save is converted. It checks loaded mod metadata and available script and runtime information before proceeding.

## Installation

1. Download [`shapez2industries.js`](./shapez2industries.js).
2. Find the **mods folder inside your shapez installation folder**.
3. Copy `shapez2industries.js` directly into that folder.
4. Put the shapez Industries mod files in the same mods folder.
5. Fully close shapez.
6. Start shapez again.

In shapez, placing a mod in the mods folder enables it automatically for the next session. You do not need to enable Shapez2Industries separately in a mod manager. A restart is required after adding, removing, or updating mods because shapez discovers mods when the game starts.

Keep the original game or save files somewhere safe. Restarting is also recommended after changing mod versions, since stale mod state can cause incorrect conversion detection.

## Converting a save

The conversion process begins only when shapez Industries is enabled and you explicitly select a save.

1. Launch shapez with shapez Industries loaded.
2. Click the **S2I** circle on the main menu and choose **Convert a vanilla save**, or press **Ctrl+M**.
3. Choose a non-backup save from the picker.
4. Shapez2Industries creates a separate **pre-conversion backup** of that save.
5. Shapez starts loading the selected save and the mod applies its conversion during deserialization.
6. Shapez2Industries asks shapez to persist the converted save and shows a summary of the result.

The backup appears as another save with **`(pre-conversion backup)`** appended to its name. Keep it until you have confirmed the converted save works. Shapez supports up to 30 saves; if the save list is full, conversion stops instead of risking the removal of an older save.

Do not close shapez or interrupt the load while the save is being converted. If shapez Industries is missing, a backup cannot be created, or conversion encounters an error, Shapez2Industries displays an in-game error dialog.

The shortcut is exactly **Ctrl+M**: Ctrl must be held, while Alt and Shift must not be held. Pressing the shortcut while the picker or error dialog is already open does not create another copy of the dialog.

## Restoring a backup

The S2I menu includes **Restore a pre-conversion backup**. Choose the backup you want to recover and Shapez2Industries creates a separate save named with **`(restored)`**, then loads that copy. The original backup and converted save are left untouched.

Backups are kept out of the conversion picker to prevent accidental nested backups. To convert a backup, restore it first and then convert the new `(restored)` save. Restoring also needs a free save slot; the tool will not remove another save to make room.

## What happens during conversion

Shapez2Industries:

- Uses the active shapez Industries mod ID and version when updating save metadata
- Adds shapez Industries to the save's mod list if it is not already present
- Converts vanilla balancer merger/splitter variants to the Industries smart-balancer variants before the save is loaded
- Detects known Industries entities from loaded shapez classes and mod source
- Checks entity types and logs any types it cannot recognize
- Checks that the selected save and the required shapez copy/load APIs are available before starting
- Repairs hub upgrade values that are not numbers, are not finite, or are below `1`
- Saves the converted result through shapez's save manager
- Shows a short in-game success dialog with the balancer conversion count and backup name, plus repair or unrecognized-entity notices only when needed

The mod includes a built-in list of common shapez Industries building IDs, such as miners, smart balancers, underground belts, stackers, cutters, storage, painters, combiners, crossings, hyperlinks, and compressors. It also scans loaded shapez classes and recognizable mod source where possible, allowing additional registered building IDs to be added to the known-type list.

The save metadata, upgrade levels, and entity list are handled differently from one another:

- **Mod metadata:** The converter adds or updates the shapez Industries entry.
- **Upgrade levels:** Invalid values are corrected to at least `1`.
- **Entity types:** The mod reports unknown types but does not remove them by default.

## Entity filtering

Unknown entities are reported rather than deleted. Strict entity filtering is disabled, so existing entities are preserved unless shapez Industries itself changes or rejects them.

A code-level option named `CONVERSION_OPTIONS.strictEntityFilter` exists for stricter behavior. It is intentionally disabled because filtering out unknown entities can damage a save or remove data that belongs to a mod that was not detected. Enable it only if you understand its consequences and have a reliable backup.

## Compatibility notes

- Compatibility depends on the versions of shapez, shapez Industries, and Shapez2Industries that are all active together.
- The converter does not guarantee that every old save can be migrated to every future Industries release.
- Existing vanilla buildings that shapez Industries supports should normally remain usable, while custom or malformed data may differ.
- A save that already belongs to another mod setup may require additional migration outside this converter.
- Updating shapez or either mod after conversion may require new testing and a fresh backup.

See [`COMPATABILITY.md`](./COMPATABILITY.md) for the current support notes, tested-version matrix, and known limitations.

## Running the tests

The converter, backup/restore flow, and main-menu button have synthetic fixture tests. With Node.js installed, run:

```sh
node --test tests/conversion.test.js
```

These fixtures test conversion logic; they are not complete game saves and should not be imported into shapez.

## Logs and debugging

Shapez2Industries writes diagnostic messages to the browser console:

- The target shapez Industries mod ID and version
- Active hub upgrade keys
- The list of recognized building IDs
- Any unrecognized entity types
- Conversion success or failure

Open the browser developer tools and look for messages beginning with `[shapez2industries]`. When reporting a conversion problem, include the console error, your shapez version, and the shapez Industries version.

## Troubleshooting

- **The Ctrl+M dialog does not open:** Confirm that `shapez2industries.js` is directly in shapez's mods folder, completely close shapez, and restart it. Adding the file while shapez is running does not enable it until the next start.
- **Shapez Industries is reported as missing:** Confirm that shapez Industries is also in the mods folder, restart shapez, and verify that the mod is discoverable.
- **My mods are not discovered:** Use the mods folder inside the shapez installation, not a random folder or a nested copy. Check that the mod files end in `.js`.
- **The save picker lists no saves:** The current shapez profile may not contain any save metadata yet. Create or load a save first, then try the shortcut again.
- **Conversion fails:** Open the browser console, copy the `[shapez2industries]` error, restore a backup if necessary, and verify that the installed mod versions are compatible.

## Source

The complete mod implementation is in [`shapez2industries.js`](./shapez2industries.js). It extends `shapez.Mod`, listens for game deserialization, and provides the Ctrl+M save picker and in-game error dialogs.
