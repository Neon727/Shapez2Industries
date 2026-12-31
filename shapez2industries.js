// ==UserScript==
// @name         Shapez2Industries
// @id           shapez2industries 
// @version      0.1.0
// @author       Neon
// @description  Press Ctrl+M to back up and convert a vanilla save for shapez Industries.
// ==/UserScript==

const METADATA = {
    website: "https://neondoesstuff.com",
    author: "Neon",
    name: "Shapez2Industries",
    version: "0.1.1",
    id: "shapez2industries",
    description: "Press Ctrl+M to back up and convert a vanilla save for shapez Industries.",
    minimumGameVersion: ">=1.5.0",
    doesNotAffectSavegame: true,
};

const CONVERSION_OPTIONS = {
    strictEntityFilter: false, // Set true only if you want unknown entity types removed
};

const MAX_SAVEGAMES = 30;
const BACKUP_SUFFIX = " (pre-conversion backup)";
const INDUSTRIES_BALANCER_VARIANTS = {
    merger: { variant: "smart-merger", rotationVariant: 2 },
    "merger-inverse": { variant: "smart-merger", rotationVariant: 1 },
    splitter: { variant: "smart-splitter", rotationVariant: 2 },
    "splitter-inverse": { variant: "smart-splitter", rotationVariant: 1 },
};

const KNOWN_INDUSTRIES_BUILDINGS = [
    "miner-deep",
    "balancer-smart-splitter",
    "balancer-smart-merger",
    "underground_belt-smart",
    "stacker-quad",
    "cutter-laser",
    "storage-mini",
    "painter-quad",
    "shape_combiner",
    "belt_crossing",
    "hyperlink",
    "shape_compressor",
];

class Mod extends shapez.Mod {
    init() {
        this.pendingConvertSaveId = null;
        this.pendingConvertSave = null;
        this.pendingConvertBackup = null;
        this.pendingBalancerVariantChanges = [];
        this._activeEscapeHandler = null;

        this.signals.gameDeserialized.add(this.onGameDeserialized, this);
        this.signals.stateEntered.add((state) => this.onStateEntered(state));

        this.modInterface.registerCss(`
            #shapez2industries-menu-button {
                position: fixed;
                right: calc(20px * var(--ui-scale));
                bottom: calc(20px * var(--ui-scale));
                z-index: 9999;
                width: calc(54px * var(--ui-scale));
                height: calc(54px * var(--ui-scale));
                padding: 0;
                border: 2px solid #63b3ed;
                border-radius: 50%;
                background: #22262e;
                color: #ebf8ff;
                font: 700 calc(14px * var(--ui-scale)) 'Barlow', sans-serif;
                cursor: pointer;
                box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
            }

            #shapez2industries-menu-button:hover,
            #shapez2industries-menu-button:focus-visible {
                background: #2b6cb0;
                outline: 2px solid #90cdf4;
                outline-offset: 2px;
            }

            .shapez2industries-modal-overlay {
                position: fixed;
                inset: 0;
                z-index: 99999;
                display: flex;
                align-items: center;
                justify-content: center;
                box-sizing: border-box;
                padding: calc(16px * var(--ui-scale, 1));
                background: rgba(14, 17, 22, 0.78);
                font-family: 'Barlow', sans-serif;
            }

            .shapez2industries-modal-card {
                box-sizing: border-box;
                padding: calc(20px * var(--ui-scale, 1));
                border: 1px solid #4c5968;
                border-radius: 6px;
                background: #252a32;
                color: #eef2f6;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
                font-size: calc(14px * var(--ui-scale, 1));
            }

            .shapez2industries-modal-title {
                margin: 0 0 10px;
                color: #f3f5f7;
                font-size: calc(18px * var(--ui-scale, 1));
                font-weight: 700;
                letter-spacing: 0.02em;
            }

            .shapez2industries-modal-button {
                box-sizing: border-box;
                border: 1px solid #526274;
                border-radius: 4px;
                padding: calc(9px * var(--ui-scale, 1)) calc(12px * var(--ui-scale, 1));
                color: #f3f5f7;
                font: 600 calc(14px * var(--ui-scale, 1)) 'Barlow', sans-serif;
                cursor: pointer;
                transition: background-color 120ms ease, border-color 120ms ease;
            }

            .shapez2industries-modal-button:focus-visible {
                outline: 2px solid #70d6ce;
                outline-offset: 2px;
            }

            .shapez2industries-modal-button-primary {
                border-color: #51c7bc;
                background: #267d79;
            }

            .shapez2industries-modal-button-primary:hover {
                background: #31948e;
            }

            .shapez2industries-modal-button-secondary {
                background: #303741;
            }

            .shapez2industries-modal-button-secondary:hover {
                background: #3a4552;
            }

            .shapez2industries-modal-button-quiet {
                background: transparent;
                color: #c1cad4;
            }

            .shapez2industries-modal-button-quiet:hover {
                background: #303741;
            }
        `);

        window.addEventListener("keydown", (event) => {
            if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "m") {
                event.preventDefault();
                this.handleConvertHotkey();
            }
        });
    }

    onStateEntered(state) {
        const isMainMenu = state && state.key === "MainMenuState";
        const existingButton = document.getElementById("shapez2industries-menu-button");
        if (!isMainMenu) {
            if (existingButton) existingButton.remove();
            return;
        }
        if (existingButton) return;

        const button = document.createElement("button");
        button.id = "shapez2industries-menu-button";
        button.type = "button";
        button.textContent = "S2I";
        button.title = "Shapez2Industries save tools";
        button.setAttribute("aria-label", "Open Shapez2Industries save tools");
        button.addEventListener("click", () => this.openToolsMenuModal());
        document.body.appendChild(button);
    }

    handleConvertHotkey() {
        const industriesInfo = this.detectIndustriesModInfo();
        if (!industriesInfo.enabled) {
            this.openErrorModal(
                "shapez Industries Required",
                "shapez Industries is not enabled in this session. Enable shapez Industries before converting a shapez save."
            );
            return;
        }

        this.openSavePickerModal();
    }

    openToolsMenuModal() {
        if (document.getElementById("shapez2industries-modal")) return;

        const overlay = document.createElement("div");
        overlay.id = "shapez2industries-modal";
        overlay.className = "shapez2industries-modal-overlay";

        const card = document.createElement("div");
        card.className = "shapez2industries-modal-card";
        Object.assign(card.style, {
            width: "380px",
            maxWidth: "calc(100vw - 32px)",
        });

        const title = document.createElement("h2");
        title.className = "shapez2industries-modal-title";
        title.textContent = "Shapez2Industries";
        title.style.marginBottom = "8px";
        card.appendChild(title);

        const description = document.createElement("p");
        description.textContent = "Convert a vanilla save or open a safe copy of a pre-conversion backup.";
        Object.assign(description.style, {
            margin: "0 0 16px 0",
            color: "#cbd5e0",
            fontSize: "14px",
            lineHeight: "1.45",
        });
        card.appendChild(description);

        const closeModal = () => {
            overlay.remove();
            if (this._activeEscapeHandler) {
                window.removeEventListener("keydown", this._activeEscapeHandler);
                this._activeEscapeHandler = null;
            }
        };

        this._activeEscapeHandler = (event) => {
            if (event.key === "Escape") closeModal();
        };
        window.addEventListener("keydown", this._activeEscapeHandler);
        overlay.addEventListener("click", (event) => {
            if (event.target === overlay) closeModal();
        });

        const addAction = (label, action) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className =
                "shapez2industries-modal-button shapez2industries-modal-button-secondary";
            button.textContent = label;
            Object.assign(button.style, {
                display: "block",
                width: "100%",
                marginBottom: "8px",
                textAlign: "left",
            });
            button.addEventListener("click", () => {
                closeModal();
                action();
            });
            card.appendChild(button);
        };

        addAction("Convert a vanilla save", () => this.handleConvertHotkey());
        addAction("Restore a pre-conversion backup", () => this.openSavePickerModal("restore"));

        const cancelButton = document.createElement("button");
        cancelButton.type = "button";
        cancelButton.className =
            "shapez2industries-modal-button shapez2industries-modal-button-quiet";
        cancelButton.textContent = "Close";
        Object.assign(cancelButton.style, {
            width: "100%",
            marginTop: "4px",
        });
        cancelButton.addEventListener("click", closeModal);
        card.appendChild(cancelButton);

        overlay.appendChild(card);
        document.body.appendChild(overlay);
    }

    isBackupSave(save) {
        return !!(save && typeof save.name === "string" && save.name.endsWith(BACKUP_SUFFIX));
    }

    detectIndustriesModInfo() {
        const fallback = { id: "shapez-industries", version: "1.1.6", enabled: false };
        const modMgr = this.modLoader || (this.app && (this.app.modLoader || this.app.modMgr));

        const candidates = [];
        if (modMgr) {
            if (Array.isArray(modMgr.mods)) {
                candidates.push(...modMgr.mods);
            } else if (modMgr.mods && typeof modMgr.mods === "object") {
                candidates.push(...Object.values(modMgr.mods));
            }
        }

        for (const entry of candidates) {
            if (!entry) continue;
            const meta = entry.metadata || entry.METADATA || (entry.mod && entry.mod.metadata) || entry.meta;
            const rawId = (meta && meta.id) || entry.id || "";
            const rawName = (meta && meta.name) || entry.name || "";
            if (`${rawId} ${rawName}`.toLowerCase().includes("industr")) {
                const hasActiveModLoader = !!(this.modLoader || (this.app && this.app.modLoader));

                return {
                    id: meta && meta.id ? meta.id : rawId || fallback.id,
                    version: (meta && meta.version) || entry.version || fallback.version,
                    enabled: hasActiveModLoader
                        ? true
                        : entry.enabled !== false &&
                          entry.disabled !== true &&
                          !(meta && (meta.enabled === false || meta.disabled === true)),
                };
            }
        }

        if (typeof document !== "undefined") {
            const scripts = Array.from(document.querySelectorAll("script[src]"));
            const hasScript = scripts.some((s) => /shapez[-_]?industries/i.test(s.src || ""));
            if (hasScript) {
                return { ...fallback, enabled: true };
            }
        }

        return fallback;
    }

    findIndustriesSourceText() {
        if (typeof document === "undefined") return null;

        const scripts = Array.from(document.querySelectorAll("script"));
        for (const script of scripts) {
            const text = script.textContent || "";
            if (/shapez[-_]?industries|miner-deep|balancer-smart-splitter|shape_combiner/i.test(text)) {
                return text;
            }
        }

        return null;
    }

    inspectRuntimeRegistries(root, sourceText = null) {
        const knownBuildingIds = new Set(KNOWN_INDUSTRIES_BUILDINGS);

        if (typeof shapez !== "undefined") {
            for (const key of Object.keys(shapez)) {
                const cls = shapez[key];
                if (typeof cls === "function" && cls.prototype && typeof cls.prototype.getId === "function") {
                    try {
                        const instance = Object.create(cls.prototype);
                        const id = instance.getId();
                        if (typeof id === "string" && id.length > 0) {
                            knownBuildingIds.add(id);
                        }
                    } catch (_) {
                        // Ignore classes whose getId() requires initialized fields
                    }
                }
            }
        }

        const effectiveSource = sourceText || this.findIndustriesSourceText();
        if (effectiveSource) {
            const parsed = this.parseIndustriesSourceText(effectiveSource);
            for (const id of parsed.buildingIds) {
                knownBuildingIds.add(id);
            }
        }

        const upgradeKeys =
            root && root.hubGoals && root.hubGoals.upgradeLevels
                ? Object.keys(root.hubGoals.upgradeLevels)
                : [];

        return { knownBuildingIds, upgradeKeys };
    }

    parseIndustriesSourceText(sourceText) {
        if (!sourceText || typeof sourceText !== "string") {
            return { id: null, version: null, buildingIds: [], upgradeKeys: [] };
        }

        const idMatch = sourceText.match(/\bid\s*:\s*["'`]([^"'`]+)["'`]/);
        const versionMatch = sourceText.match(/\bversion\s*:\s*["'`]([^"'`]+)["'`]/);

        const buildingIds = new Set(KNOWN_INDUSTRIES_BUILDINGS);

        const getIdRegex = /getId\s*\(\s*\)\s*\{[^}]*return\s*["'`]([^"'`]+)["'`]/g;
        let match;
        while ((match = getIdRegex.exec(sourceText)) !== null) {
            buildingIds.add(match[1]);
        }

        const literalIdRegex = /["'`]([a-z][a-z0-9]*(?:[-_][a-z0-9]+)+)["'`]/g;
        while ((match = literalIdRegex.exec(sourceText)) !== null) {
            const candidate = match[1];
            if (
                /miner|balancer|belt|stacker|cutter|storage|painter|combiner|crossing|hyperlink|compressor|splitter|merger|underground/i.test(
                    candidate
                )
            ) {
                buildingIds.add(candidate);
            }
        }

        const upgradeKeys = new Set();
        const upgradeRegex = /upgradeLevels\s*\[\s*["'`]([^"'`]+)["'`]\s*\]/g;
        while ((match = upgradeRegex.exec(sourceText)) !== null) {
            upgradeKeys.add(match[1]);
        }

        return {
            id: idMatch ? idMatch[1] : null,
            version: versionMatch ? versionMatch[1] : null,
            buildingIds: Array.from(buildingIds),
            upgradeKeys: Array.from(upgradeKeys),
        };
    }

    onGameDeserialized(root, data) {
        const currentSave = this.pendingConvertSave;
        if (!currentSave) return;

        const saveId = currentSave.internalId;
        if (!this.pendingConvertSaveId || saveId !== this.pendingConvertSaveId) {
            return;
        }

        this.pendingConvertSaveId = null;
        this.pendingConvertSave = null;

        const industriesInfo = this.detectIndustriesModInfo();
        if (!industriesInfo.enabled) {
            this.pendingConvertBackup = null;
            this.openErrorModal(
                "Conversion Cancelled",
                "shapez Industries is not enabled, so the save was not converted."
            );
            return;
        }

        console.log("[shapez2industries] Converting save on load:", saveId);

        try {
            const backup = this.pendingConvertBackup;
            this.pendingConvertBackup = null;
            if (!backup) {
                throw new Error("The safety backup was not available, so the save was not converted.");
            }

            const report = this.convertSaveData(root, data);
            report.balancerVariantChanges = this.pendingBalancerVariantChanges;
            this.pendingBalancerVariantChanges = [];

            if (
                typeof currentSave.updateData !== "function" ||
                typeof currentSave.writeSavegameAndMetadata !== "function"
            ) {
                throw new Error("This shapez version does not expose the save APIs needed to persist the conversion.");
            }

            if (currentSave.updateData(root) === false) {
                throw new Error("shapez could not serialize the converted save.");
            }

            currentSave
                .writeSavegameAndMetadata()
                .then(() => {
                    console.log("[shapez2industries] Conversion finished and save persisted.");
                    this.openConversionSummary(currentSave, backup, report);
                })
                .catch((err) => {
                    this.handleConversionError(err);
                });
        } catch (err) {
            this.handleConversionError(err);
        }
    }

    handleConversionError(err) {
        console.error("[shapez2industries] Conversion failed:", err);
        this.openErrorModal(
            "Conversion Error",
            `An error occurred while converting the save: ${err && err.message ? err.message : err}`
        );
    }

    async prepareSaveForConversion(saveId) {
        const savegameMgr = this.app && this.app.savegameMgr;
        if (!savegameMgr || typeof savegameMgr.getSavegameById !== "function") {
            throw new Error("shapez does not expose the save-loading API required for conversion.");
        }

        this.ensureSaveCopyAvailable();
        const metadata = savegameMgr.getSavegamesMetaData().find((save) => save.internalId === saveId);
        if (!metadata) {
            throw new Error("The selected save is no longer available.");
        }
        if (this.isBackupSave(metadata)) {
            throw new Error("Restore this backup to a separate working save before converting it.");
        }

        const savegame = savegameMgr && savegameMgr.getSavegameById(saveId);
        if (!savegame || typeof savegame.readAsync !== "function") {
            throw new Error("shapez could not open the selected save for backup.");
        }

        await savegame.readAsync();
        const backup = await this.createBackupSavegame(savegame);
        const balancerVariantChanges = this.convertLegacyBalancerVariants(
            savegame.currentData && savegame.currentData.dump
        );
        return { savegame, backup, balancerVariantChanges };
    }

    async prepareBackupRestore(saveId) {
        const savegameMgr = this.app && this.app.savegameMgr;
        if (!savegameMgr || typeof savegameMgr.getSavegameById !== "function") {
            throw new Error("shapez does not expose the save-loading API required to restore a backup.");
        }

        this.ensureSaveCopyAvailable();
        const metadata = savegameMgr.getSavegamesMetaData().find((save) => save.internalId === saveId);
        if (!metadata || !this.isBackupSave(metadata)) {
            throw new Error("The selected save is not a pre-conversion backup.");
        }

        const backup = savegameMgr.getSavegameById(saveId);
        if (!backup || typeof backup.readAsync !== "function") {
            throw new Error("shapez could not open the selected backup.");
        }
        await backup.readAsync();
        const originalName = metadata.name.slice(0, -BACKUP_SUFFIX.length) || "Restored save";
        const restoredData = JSON.parse(JSON.stringify(backup.currentData));
        const balancerVariantChanges = this.detectIndustriesModInfo().enabled
            ? this.convertLegacyBalancerVariants(restoredData.dump)
            : [];
        const restored = await this.createSavegameCopy(
            {
                currentData: restoredData,
                metaDataRef: backup.metaDataRef,
                internalId: backup.internalId,
            },
            `${originalName} (restored)`
        );
        return {
            savegame: restored.savegame,
            name: restored.name,
            sourceName: metadata.name,
            balancerVariantChanges,
        };
    }

    ensureSaveCopyAvailable() {
        const savegameMgr = this.app && this.app.savegameMgr;
        if (!savegameMgr || typeof savegameMgr.getSavegamesMetaData !== "function") {
            throw new Error("Could not read the save list, so a safety copy could not be created.");
        }
        const savegames = savegameMgr.getSavegamesMetaData();
        if (!Array.isArray(savegames)) {
            throw new Error("Could not read the save list, so a safety copy could not be created.");
        }
        if (savegames.length >= MAX_SAVEGAMES) {
            throw new Error(
                "There is no room for a safety copy. shapez allows up to 30 saves; delete or export a save, then try again."
            );
        }
        if (typeof savegameMgr.createNewSavegame !== "function") {
            throw new Error("This shapez version does not expose the save-copy API required for this action.");
        }
        return savegameMgr;
    }

    async createBackupSavegame(currentSave) {
        if (this.isBackupSave(currentSave.metaDataRef)) {
            throw new Error("Restore this backup to a separate working save before converting it.");
        }

        const originalName =
            (currentSave.metaDataRef && currentSave.metaDataRef.name) || `Save ${currentSave.internalId}`;
        const copy = await this.createSavegameCopy(currentSave, `${originalName}${BACKUP_SUFFIX}`);
        console.log("[shapez2industries] Safety backup created:", copy.name);
        return { name: copy.name, internalId: copy.internalId };
    }

    async createSavegameCopy(sourceSave, copyName) {
        const savegameMgr = this.ensureSaveCopyAvailable();
        if (
            !sourceSave.currentData ||
            typeof sourceSave.currentData !== "object" ||
            !sourceSave.metaDataRef
        ) {
            throw new Error("The source save data is unavailable, so a safety copy could not be created.");
        }

        const copyData = JSON.parse(JSON.stringify(sourceSave.currentData));
        const copy = savegameMgr.createNewSavegame();
        if (
            !copy ||
            !copy.metaDataRef ||
            typeof copy.writeSavegameAndMetadata !== "function"
        ) {
            throw new Error("shapez did not provide the save APIs needed to persist a safety copy.");
        }

        copy.metaDataRef.name = copyName;
        copy.currentData = copyData;
        try {
            await copy.writeSavegameAndMetadata();
        } catch (writeError) {
            if (typeof savegameMgr.deleteSavegame === "function") {
                try {
                    await savegameMgr.deleteSavegame(copy.metaDataRef);
                } catch (cleanupError) {
                    throw new Error(
                        `Could not write the safety copy (${writeError && writeError.message ? writeError.message : writeError}) and could not remove the incomplete copy (${cleanupError && cleanupError.message ? cleanupError.message : cleanupError}).`
                    );
                }
            }
            throw new Error(
                `Could not write the safety copy: ${writeError && writeError.message ? writeError.message : writeError}`
            );
        }

        return { savegame: copy, name: copyName, internalId: copy.internalId };
    }

    convertLegacyBalancerVariants(data) {
        const changes = [];
        if (!data || !Array.isArray(data.entities)) return changes;

        for (const entity of data.entities) {
            const staticMapEntity =
                entity && entity.components && entity.components.StaticMapEntity;
            if (!staticMapEntity || staticMapEntity.code === undefined) continue;

            if (
                typeof shapez.getBuildingDataFromCode !== "function" ||
                typeof shapez.getCodeFromBuildingData !== "function"
            ) {
                throw new Error(
                    "This shapez version does not expose building-code lookup APIs required to convert vanilla balancers."
                );
            }

            const buildingData = shapez.getBuildingDataFromCode(staticMapEntity.code);
            if (!buildingData || !buildingData.metaInstance || buildingData.metaInstance.getId() !== "balancer") {
                continue;
            }

            const replacement = INDUSTRIES_BALANCER_VARIANTS[buildingData.variant];
            if (!replacement) continue;
            const replacementCode = shapez.getCodeFromBuildingData(
                buildingData.metaInstance,
                replacement.variant,
                replacement.rotationVariant
            );
            if (replacementCode === undefined || replacementCode === null) {
                throw new Error(
                    `shapez Industries does not have a registered ${replacement.variant} balancer variant.`
                );
            }

            changes.push({
                from: buildingData.variant,
                to: replacement.variant,
            });
            staticMapEntity.code = replacementCode;
        }

        if (changes.length > 0) {
            console.log("[shapez2industries] Converted vanilla balancer variants:", changes);
        }
        return changes;
    }

    convertSaveData(root, data, parsedFromSource = null) {
        const detected = this.detectIndustriesModInfo();
        const targetId = (parsedFromSource && parsedFromSource.id) || detected.id;
        const targetVersion = (parsedFromSource && parsedFromSource.version) || detected.version;
        const report = {
            targetId,
            targetVersion,
            unknownEntityTypes: [],
            correctedUpgradeKeys: [],
            balancerVariantChanges: [],
        };

        if (data && Array.isArray(data.mods)) {
            const existing = data.mods.find((m) => m && m.id === targetId);
            if (!existing) {
                data.mods.push({ id: targetId, version: targetVersion });
            } else if (targetVersion) {
                existing.version = targetVersion;
            }
        }

        const sourceText = parsedFromSource ? null : this.findIndustriesSourceText();
        const runtimeInfo = this.inspectRuntimeRegistries(root, sourceText);
        const combinedBuildingIds = new Set(runtimeInfo.knownBuildingIds);

        if (parsedFromSource && Array.isArray(parsedFromSource.buildingIds)) {
            for (const id of parsedFromSource.buildingIds) {
                combinedBuildingIds.add(id);
            }
        }

        console.log("[shapez2industries] Target mod:", targetId, targetVersion);
        console.log("[shapez2industries] Active upgrade keys:", runtimeInfo.upgradeKeys);
        console.log("[shapez2industries] Known building IDs:", Array.from(combinedBuildingIds));

        if (root && root.hubGoals && root.hubGoals.upgradeLevels) {
            for (const key of Object.keys(root.hubGoals.upgradeLevels)) {
                const val = root.hubGoals.upgradeLevels[key];
                if (typeof val !== "number" || !Number.isFinite(val) || val < 1) {
                    root.hubGoals.upgradeLevels[key] = 1;
                    report.correctedUpgradeKeys.push(key);
                }
            }
        }

        if (data && Array.isArray(data.entities) && combinedBuildingIds.size > 0) {
            const unknownTypes = new Set();
            for (const ent of data.entities) {
                if (ent && typeof ent.type === "string" && !combinedBuildingIds.has(ent.type)) {
                    unknownTypes.add(ent.type);
                }
            }

            if (unknownTypes.size > 0) {
                console.warn("[shapez2industries] Unrecognized entity types:", Array.from(unknownTypes));
                report.unknownEntityTypes = Array.from(unknownTypes);
            }

            if (CONVERSION_OPTIONS.strictEntityFilter) {
                const beforeCount = data.entities.length;
                data.entities = data.entities.filter((ent) => {
                    if (!ent || typeof ent.type !== "string") return true;
                    return combinedBuildingIds.has(ent.type);
                });
                console.log(`[shapez-industries-converter] Filtered entities: ${beforeCount} -> ${data.entities.length}`);
            }
        }

        return report;
    }

    openConversionSummary(currentSave, backup, report) {
        if (document.getElementById("shapez2industries-modal")) return;

        const overlay = document.createElement("div");
        overlay.id = "shapez2industries-modal";
        overlay.className = "shapez2industries-modal-overlay";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");

        const card = document.createElement("div");
        card.className = "shapez2industries-modal-card";
        Object.assign(card.style, {
            width: "400px",
            maxWidth: "calc(100vw - 32px)",
            maxHeight: "calc(100vh - 32px)",
            overflowY: "auto",
        });

        const title = document.createElement("h2");
        title.className = "shapez2industries-modal-title";
        title.textContent = "Conversion complete!";
        title.style.color = "#70d6ce";
        card.appendChild(title);

        const description = document.createElement("p");
        description.textContent = "Your save is ready to play with shapez Industries.";
        Object.assign(description.style, {
            margin: "0 0 16px",
            color: "#c5ced8",
            lineHeight: "1.45",
        });
        card.appendChild(description);

        if (report.balancerVariantChanges.length > 0) {
            const count = document.createElement("div");
            count.textContent = `${report.balancerVariantChanges.length} balancers updated`;
            Object.assign(count.style, {
                marginBottom: "12px",
                color: "#eef2f6",
                fontWeight: "600",
            });
            card.appendChild(count);
        }

        const backupNote = document.createElement("div");
        backupNote.textContent = `Backup saved: ${backup.name}`;
        Object.assign(backupNote.style, {
            padding: "10px 12px",
            borderLeft: "3px solid #70d6ce",
            borderRadius: "3px",
            background: "#303741",
            color: "#d7e0e8",
            overflowWrap: "anywhere",
        });
        card.appendChild(backupNote);

        const notices = [];
        if (report.correctedUpgradeKeys.length > 0) {
            notices.push(`${report.correctedUpgradeKeys.length} upgrade values were repaired.`);
        }
        if (report.unknownEntityTypes.length > 0) {
            notices.push(
                `Unrecognized entities were left unchanged: ${report.unknownEntityTypes.join(", ")}.`
            );
        }
        if (notices.length > 0) {
            const notice = document.createElement("p");
            notice.textContent = notices.join(" ");
            Object.assign(notice.style, {
                margin: "12px 0 0",
                color: "#f0c674",
                lineHeight: "1.45",
            });
            card.appendChild(notice);
        }

        const closeModal = () => {
            overlay.remove();
            if (this._activeEscapeHandler) {
                window.removeEventListener("keydown", this._activeEscapeHandler);
                this._activeEscapeHandler = null;
            }
        };

        this._activeEscapeHandler = (event) => {
            if (event.key === "Escape") closeModal();
        };
        window.addEventListener("keydown", this._activeEscapeHandler);

        overlay.addEventListener("click", (event) => {
            if (event.target === overlay) closeModal();
        });

        const okBtn = document.createElement("button");
        okBtn.type = "button";
        okBtn.className =
            "shapez2industries-modal-button shapez2industries-modal-button-primary";
        okBtn.textContent = "Continue";
        Object.assign(okBtn.style, {
            width: "100%",
            marginTop: "16px",
        });
        okBtn.addEventListener("click", closeModal);
        card.appendChild(okBtn);

        overlay.appendChild(card);
        document.body.appendChild(overlay);
    }

    openErrorModal(headingText, messageText) {
        if (document.getElementById("shapez2industries-modal")) return;

        const overlay = document.createElement("div");
        overlay.id = "shapez2industries-modal";
        overlay.className = "shapez2industries-modal-overlay";

        const card = document.createElement("div");
        card.className = "shapez2industries-modal-card";
        Object.assign(card.style, {
            width: "360px",
            maxWidth: "calc(100vw - 32px)",
        });

        const title = document.createElement("h2");
        title.className = "shapez2industries-modal-title";
        title.textContent = headingText;
        title.style.color = "#f08c83";
        card.appendChild(title);

        const body = document.createElement("p");
        body.textContent = messageText;
        Object.assign(body.style, {
            margin: "0 0 16px 0",
            fontSize: "14px",
            lineHeight: "1.45",
            color: "#e2e8f0",
        });
        card.appendChild(body);

        const closeModal = () => {
            overlay.remove();
            if (this._activeEscapeHandler) {
                window.removeEventListener("keydown", this._activeEscapeHandler);
                this._activeEscapeHandler = null;
            }
        };

        this._activeEscapeHandler = (e) => {
            if (e.key === "Escape") closeModal();
        };
        window.addEventListener("keydown", this._activeEscapeHandler);

        overlay.addEventListener("click", (e) => {
            if (e.target === overlay) closeModal();
        });

        const okBtn = document.createElement("button");
        okBtn.type = "button";
        okBtn.className =
            "shapez2industries-modal-button shapez2industries-modal-button-secondary";
        okBtn.textContent = "Close";
        Object.assign(okBtn.style, {
            width: "100%",
            marginTop: "4px",
        });
        okBtn.addEventListener("click", closeModal);
        card.appendChild(okBtn);

        overlay.appendChild(card);
        document.body.appendChild(overlay);
    }

    openSavePickerModal(mode = "convert") {
        if (document.getElementById("shapez2industries-modal")) return;

        const allSavegames =
            (this.app && this.app.savegameMgr && this.app.savegameMgr.getSavegamesMetaData()) || [];
        const isRestoring = mode === "restore";
        const savegames = allSavegames.filter((save) => this.isBackupSave(save) === isRestoring);

        const overlay = document.createElement("div");
        overlay.id = "shapez2industries-modal";
        overlay.className = "shapez2industries-modal-overlay";

        const card = document.createElement("div");
        card.className = "shapez2industries-modal-card";
        Object.assign(card.style, {
            width: "360px",
            maxWidth: "calc(100vw - 32px)",
            maxHeight: "70vh",
            overflowY: "auto",
        });

        const title = document.createElement("h2");
        title.className = "shapez2industries-modal-title";
        title.textContent = isRestoring ? "Restore a Pre-Conversion Backup" : "Choose a Save to Convert";
        title.style.marginBottom = "14px";
        card.appendChild(title);

        const closeModal = () => {
            overlay.remove();
            if (this._activeEscapeHandler) {
                window.removeEventListener("keydown", this._activeEscapeHandler);
                this._activeEscapeHandler = null;
            }
        };

        let preparingSave = false;
        this._activeEscapeHandler = (e) => {
            if (e.key === "Escape" && !preparingSave) closeModal();
        };
        window.addEventListener("keydown", this._activeEscapeHandler);

        overlay.addEventListener("click", (e) => {
            if (e.target === overlay && !preparingSave) closeModal();
        });

        if (savegames.length === 0) {
            const empty = document.createElement("p");
            empty.textContent = isRestoring
                ? "No pre-conversion backups were found."
                : "No convertible saves found. Restore a backup first if you need to make a working copy.";
            empty.style.opacity = "0.7";
            card.appendChild(empty);
        } else {
            for (const save of savegames) {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className =
                    "shapez2industries-modal-button shapez2industries-modal-button-secondary";
                btn.textContent = save.name || `Save ${save.internalId}`;
                Object.assign(btn.style, {
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    marginBottom: "8px",
                });

                btn.addEventListener("click", async () => {
                    if (preparingSave) return;
                    preparingSave = true;
                    for (const pickerButton of card.querySelectorAll("button")) {
                        pickerButton.disabled = true;
                    }
                    btn.disabled = true;
                    btn.textContent = isRestoring ? "Preparing restored save..." : "Preparing save backup...";
                    let prepared;
                    try {
                        prepared = isRestoring
                            ? await this.prepareBackupRestore(save.internalId)
                            : await this.prepareSaveForConversion(save.internalId);
                    } catch (err) {
                        this.pendingConvertSaveId = null;
                        this.pendingConvertSave = null;
                        this.pendingConvertBackup = null;
                        closeModal();
                        this.openErrorModal(
                            isRestoring ? "Restore Error" : "Backup Error",
                            `The save was not loaded because the safety copy could not be prepared: ${
                                err && err.message ? err.message : err
                            }`
                        );
                        return;
                    }

                    if (isRestoring) {
                        closeModal();
                        try {
                            this.app.stateMgr.moveToState("InGameState", { savegame: prepared.savegame });
                        } catch (err) {
                            this.openErrorModal(
                                "Load Error",
                                `The restored copy "${prepared.name}" is saved, but shapez could not load it: ${
                                    err && err.message ? err.message : err
                                }`
                            );
                        }
                        return;
                    }

                    this.pendingConvertSaveId = save.internalId;
                    this.pendingConvertSave = prepared.savegame;
                    this.pendingConvertBackup = prepared.backup;
                    this.pendingBalancerVariantChanges = prepared.balancerVariantChanges;
                    closeModal();
                    try {
                        this.app.stateMgr.moveToState("InGameState", { savegame: prepared.savegame });
                    } catch (err) {
                        this.pendingConvertSaveId = null;
                        this.pendingConvertSave = null;
                        this.pendingConvertBackup = null;
                        this.openErrorModal(
                            "Load Error",
                            `The backup "${prepared.backup.name}" was created, but shapez could not load the save: ${
                                err && err.message ? err.message : err
                            }`
                        );
                    }
                });

                card.appendChild(btn);
            }
        }

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className =
            "shapez2industries-modal-button shapez2industries-modal-button-quiet";
        cancelBtn.textContent = "Cancel";
        Object.assign(cancelBtn.style, {
            width: "100%",
            marginTop: "8px",
        });
        cancelBtn.addEventListener("click", closeModal);
        card.appendChild(cancelBtn);

        overlay.appendChild(card);
        document.body.appendChild(overlay);
    }
}
