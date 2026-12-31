# Compatibility

Shapez2Industries is a small conversion helper, not a general save-migration framework. It adjusts selected save metadata and hub upgrade values, then asks shapez to serialize the loaded game. It cannot guarantee that every save or third-party mod will be compatible with shapez Industries.

## Requirements and version support

| Component | Support |
| --- | --- |
| shapez | 1.5.0 or newer (the minimum declared by the mod) |
| shapez Industries | Must be installed and loaded; the active ID and version are detected at runtime |
| Shapez2Industries | Install the script in the shapez `mods` folder and restart the game |

No comprehensive cross-version compatibility matrix has been verified yet. Treat saves from other mod combinations or older releases as unverified, and test with a backup first.

## Tested-version matrix

The automated tests use synthetic save data and do not verify compatibility in the actual game. In-game combinations should be recorded here only after they have been tested directly.

| shapez | shapez Industries | Shapez2Industries | Result |
| --- | --- | --- | --- |
| Not yet verified | Not yet verified | 0.1.0 | In-game testing still needed |

## Conversion behavior

When you select a save with **Ctrl+M**, the mod creates a separate copy of the selected save before conversion. The copy is named with the suffix **`(pre-conversion backup)`** and appears in shapez's save list. If the save list already contains 30 saves, conversion is stopped rather than risk shapez removing an older save to make room.

The main menu's **S2I** circle opens the conversion and restore actions. The conversion picker excludes backup entries to prevent nested backups. Choose **Restore a pre-conversion backup** to create and load a separate `(restored)` save while preserving both the backup and the existing converted save.

After creating the backup, Shapez2Industries:

- Rewrites vanilla balancer variants (`merger`, `merger-inverse`, `splitter`, and `splitter-inverse`) to the corresponding shapez Industries smart-balancer variants before deserialization; the original save remains untouched in the backup
- Adds or updates the active shapez Industries entry in the serialized mod list when available
- Does not mark Shapez2Industries itself as a required save dependency; the converter can be removed after conversion
- Repairs hub upgrade values that are not numbers, are not finite, or are below `1`
- Reports entity types it does not recognize
- Keeps unrecognized entities by default; strict filtering is disabled
- Asks shapez to serialize and persist the converted game
- Checks the selected save and required save-copy APIs before loading

On success, a compact in-game dialog confirms the conversion, shows the balancer count and backup name, and displays repair or unrecognized-entity notices only when needed. Keep the backup until you have confirmed the converted save loads and behaves as expected.

## Known limitations

- Unknown entities are not converted or removed by this mod. Whether they work in Industries depends on the active game and mod versions.
- The list of recognized building IDs is based on built-in IDs and runtime/source inspection; it is not an authoritative catalog of every Industries building.
- If shapez does not expose the save read/write APIs expected by the converter, conversion is stopped and an error is shown.
- The repository's automated fixture tests exercise the converter's data handling and backup flow; they are not a substitute for testing an actual game save in the target mod setup.

## Compatibility reports

When reporting a compatibility problem, include:

- shapez version
- shapez Industries version
- Shapez2Industries version
- Whether the pre-conversion backup was created
- The full `[shapez2industries]` console error or warning
- Steps that reproduce the problem

Do not post save files publicly. They may contain personal game data.
