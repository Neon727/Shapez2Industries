const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourcePath = path.join(__dirname, "..", "shapez2industries.js");
const fixturePath = path.join(__dirname, "fixtures", "vanilla-save.json");
const source = `${fs.readFileSync(sourcePath, "utf8")}\nglobalThis.ModUnderTest = Mod;\nglobalThis.MetadataUnderTest = METADATA;`;
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

function createMod() {
    const elements = new Map();
    const buildingDataByCode = new Map();
    const codeByBuildingVariant = new Map();
    const shapezApi = {
        Mod: class {},
        getBuildingDataFromCode(code) {
            return buildingDataByCode.get(code);
        },
        getCodeFromBuildingData(metaInstance, variant, rotationVariant) {
            return codeByBuildingVariant.get(
                `${metaInstance.getId()}/${variant}/${rotationVariant}`
            );
        },
    };
    const document = {
        getElementById(id) {
            return elements.get(id) || null;
        },
        querySelectorAll() {
            return [];
        },
        createElement(tagName) {
            return {
                tagName,
                style: {},
                attributes: {},
                listeners: {},
                children: [],
                setAttribute(name, value) {
                    this.attributes[name] = value;
                },
                addEventListener(name, listener) {
                    this.listeners[name] = listener;
                },
                appendChild(child) {
                    this.children.push(child);
                    return child;
                },
                remove() {
                    elements.delete(this.id);
                },
            };
        },
        body: {
            appendChild(element) {
                elements.set(element.id, element);
            },
        },
    };
    const context = {
        shapez: shapezApi,
        console: { log() {}, warn() {}, error() {} },
        window: { addEventListener() {}, removeEventListener() {} },
        document,
    };
    vm.runInNewContext(source, context, { filename: sourcePath });

    const mod = new context.ModUnderTest();
    mod.detectIndustriesModInfo = () => ({
        id: "shapez-industries",
        version: "1.1.6",
        enabled: true,
    });
    mod.findIndustriesSourceText = () => null;
    mod.inspectRuntimeRegistries = () => ({
        knownBuildingIds: new Set(["miner-deep"]),
        upgradeKeys: [],
    });
    mod.testElements = elements;
    mod.testBuildingDataByCode = buildingDataByCode;
    mod.testCodeByBuildingVariant = codeByBuildingVariant;
    return mod;
}

function cloneFixture() {
    return JSON.parse(JSON.stringify(fixture));
}

test("main-menu state adds the S2I button and other states remove it", () => {
    const mod = createMod();
    mod.onStateEntered({ key: "MainMenuState" });
    const button = mod.testElements.get("shapez2industries-menu-button");

    assert.ok(button);
    assert.equal(button.textContent, "S2I");
    assert.equal(button.attributes["aria-label"], "Open Shapez2Industries save tools");

    mod.onStateEntered({ key: "InGameState" });
    assert.equal(mod.testElements.has("shapez2industries-menu-button"), false);
});

test("the converter is not recorded as a savegame dependency", () => {
    const context = {
        shapez: { Mod: class {} },
        console: { log() {}, warn() {}, error() {} },
        window: { addEventListener() {}, removeEventListener() {} },
        document: { getElementById() { return null; } },
    };
    vm.runInNewContext(source, context, { filename: sourcePath });

    assert.equal(context.MetadataUnderTest.doesNotAffectSavegame, true);
});

test("Industries detection uses shapez's active modLoader registry", () => {
    const mod = createMod();
    mod.detectIndustriesModInfo = Object.getPrototypeOf(mod).detectIndustriesModInfo;
    mod.modLoader = {
        mods: [
            {
                metadata: {
                    id: "shapez-industries",
                    name: "shapez Industries",
                    version: "2.3.4",
                    enabled: false,
                },
            },
        ],
    };

    const industriesInfo = mod.detectIndustriesModInfo();
    assert.equal(industriesInfo.id, "shapez-industries");
    assert.equal(industriesInfo.version, "2.3.4");
    assert.equal(industriesInfo.enabled, true);
});

test("Industries detection reports disabled when it is absent from the active mod list", () => {
    const mod = createMod();
    mod.detectIndustriesModInfo = Object.getPrototypeOf(mod).detectIndustriesModInfo;
    mod.modLoader = { mods: [] };

    assert.equal(mod.detectIndustriesModInfo().enabled, false);
});

test("conversion repairs invalid upgrades and reports unknown entities without removing them", () => {
    const mod = createMod();
    const data = cloneFixture();
    const root = { hubGoals: data.hubGoals };

    const report = mod.convertSaveData(root, data);

    assert.equal(data.mods.some((entry) => entry.id === "shapez-industries"), true);
    assert.deepEqual(Array.from(report.correctedUpgradeKeys).sort(), ["invalid-number", "invalid-type"]);
    assert.deepEqual(Array.from(report.unknownEntityTypes), ["future-industries-building"]);
    assert.equal(data.entities.length, 2);
    assert.equal(root.hubGoals.upgradeLevels.valid, 2);
});

test("conversion maps vanilla balancer variants before Industries deserializes the save", async () => {
    const mod = createMod();
    const metadata = { internalId: "source-id", name: "Vanilla Factory" };
    const balancerMeta = { getId: () => "balancer" };
    const sourceVariants = [
        ["vanilla-merger", "merger"],
        ["vanilla-merger-inverse", "merger-inverse"],
        ["vanilla-splitter", "splitter"],
        ["vanilla-splitter-inverse", "splitter-inverse"],
    ];
    const targetCodes = [101, 102, 103, 104];
    for (let i = 0; i < sourceVariants.length; i++) {
        const [sourceCode, sourceVariant] = sourceVariants[i];
        mod.testBuildingDataByCode.set(sourceCode, {
            metaInstance: balancerMeta,
            variant: sourceVariant,
        });
        const targetVariant = i < 2 ? "smart-merger" : "smart-splitter";
        const targetRotationVariant = i % 2 === 0 ? 2 : 1;
        mod.testCodeByBuildingVariant.set(
            `balancer/${targetVariant}/${targetRotationVariant}`,
            targetCodes[i]
        );
        mod.testBuildingDataByCode.set(targetCodes[i], {
            metaInstance: balancerMeta,
            variant: targetVariant,
            rotationVariant: targetRotationVariant,
        });
    }
    const legacyEntities = sourceVariants.map(([code]) => ({
        uid: 1,
        components: { StaticMapEntity: { code } },
    }));
    const sourceSave = {
        internalId: metadata.internalId,
        metaDataRef: metadata,
        currentData: { version: 1010, dump: { entities: legacyEntities } },
        async readAsync() {},
    };
    const backup = {
        internalId: "backup-id",
        metaDataRef: {},
        async writeSavegameAndMetadata() {},
    };
    mod.app = {
        savegameMgr: {
            getSavegamesMetaData: () => [metadata],
            getSavegameById: () => sourceSave,
            createNewSavegame: () => backup,
        },
    };

    const prepared = await mod.prepareSaveForConversion(metadata.internalId);

    assert.deepEqual(
        Array.from(prepared.balancerVariantChanges, (change) => change.to),
        ["smart-merger", "smart-merger", "smart-splitter", "smart-splitter"]
    );
    assert.deepEqual(
        sourceSave.currentData.dump.entities.map((entity) => entity.components.StaticMapEntity.code),
        targetCodes
    );
    assert.deepEqual(
        Array.from(
            backup.currentData.dump.entities,
            (entity) => entity.components.StaticMapEntity.code
        ),
        sourceVariants.map(([code]) => code)
    );
});

test("conversion completion dialog is concise and shows the safety backup", () => {
    const mod = createMod();
    mod.openConversionSummary(
        { internalId: "save-id", metaDataRef: { name: "Factory" } },
        { name: "Factory (pre-conversion backup)" },
        {
            balancerVariantChanges: Array.from({ length: 605 }, () => ({
                from: "merger",
                to: "smart-merger",
            })),
            correctedUpgradeKeys: [],
            unknownEntityTypes: [],
        }
    );

    const dialog = mod.testElements.get("shapez2industries-modal");
    const dialogText = dialog.children[0].children
        .map((child) => child.textContent)
        .join(" ");

    assert.equal(dialog.attributes.role, "dialog");
    assert.match(dialogText, /Conversion complete!/);
    assert.match(dialogText, /605 balancers updated/);
    assert.match(dialogText, /Factory \(pre-conversion backup\)/);
    assert.doesNotMatch(dialogText, /merger -> smart-merger/);
    assert.equal(dialog.children[0].children.length, 5);
});

test("conversion completion dialog retains notices for repairs and unrecognized entities", () => {
    const mod = createMod();
    mod.openConversionSummary(
        { internalId: "save-id", metaDataRef: { name: "Factory" } },
        { name: "Factory (pre-conversion backup)" },
        {
            balancerVariantChanges: [],
            correctedUpgradeKeys: ["miners"],
            unknownEntityTypes: ["custom-building"],
        }
    );

    const dialog = mod.testElements.get("shapez2industries-modal");
    const dialogText = dialog.children[0].children
        .map((child) => child.textContent)
        .join(" ");

    assert.match(dialogText, /1 upgrade values were repaired/);
    assert.match(dialogText, /custom-building/);
    assert.match(dialogText, /left unchanged/);
});

test("backup is a separate persisted copy of the original save data", async () => {
    const mod = createMod();
    const originalData = cloneFixture();
    const saveMetadata = { name: "Vanilla Factory" };
    const writes = [];
    const backup = {
        internalId: "backup-id",
        metaDataRef: {},
        async writeSavegameAndMetadata() {
            writes.push(this.currentData);
        },
    };
    mod.app = {
        savegameMgr: {
            getSavegamesMetaData: () => [saveMetadata],
            createNewSavegame: () => backup,
        },
    };
    const currentSave = {
        internalId: "original-id",
        currentData: originalData,
        metaDataRef: saveMetadata,
        async writeSavegameAndMetadata() {},
    };

    const result = await mod.createBackupSavegame(currentSave);
    originalData.entities[0].type = "changed-after-backup";

    assert.equal(result.name, "Vanilla Factory (pre-conversion backup)");
    assert.equal(result.internalId, "backup-id");
    assert.equal(writes.length, 1);
    assert.equal(writes[0].entities[0].type, "miner-deep");
    assert.equal(backup.metaDataRef.name, result.name);
});

test("conversion refuses to create a backup when the save list is full", async () => {
    const mod = createMod();
    let createCalled = false;
    mod.app = {
        savegameMgr: {
            getSavegamesMetaData: () => Array(30).fill({}),
            createNewSavegame() {
                createCalled = true;
            },
        },
    };

    await assert.rejects(
        mod.createBackupSavegame({ currentData: cloneFixture() }),
        /delete or export a save/
    );
    assert.equal(createCalled, false);
});

test("failed backup writes are cleaned up and prevent loading", async () => {
    const mod = createMod();
    const events = [];
    const savegame = {
        internalId: "original-id",
        currentData: cloneFixture(),
        metaDataRef: { internalId: "original-id", name: "Vanilla Factory" },
        async readAsync() {},
    };
    const backup = {
        internalId: "backup-id",
        metaDataRef: {},
        async writeSavegameAndMetadata() {
            throw new Error("storage full");
        },
    };
    mod.app = {
        savegameMgr: {
            getSavegameById: () => savegame,
            getSavegamesMetaData: () => [savegame.metaDataRef],
            createNewSavegame: () => backup,
            async deleteSavegame(metadata) {
                assert.equal(metadata, backup.metaDataRef);
                events.push("cleanup");
            },
        },
    };

    await assert.rejects(mod.prepareSaveForConversion("original-id"), /Could not write the safety copy/);
    assert.deepEqual(events, ["cleanup"]);
});

test("backups restore to a new save while keeping the original backup unchanged", async () => {
    const mod = createMod();
    const sourceMetadata = {
        internalId: "backup-id",
        name: "Vanilla Factory (pre-conversion backup)",
    };
    const sourceSave = {
        internalId: sourceMetadata.internalId,
        metaDataRef: sourceMetadata,
        currentData: null,
        async readAsync() {
            this.currentData = cloneFixture();
        },
    };
    const restoredSave = {
        internalId: "restored-id",
        metaDataRef: {},
        async writeSavegameAndMetadata() {},
    };
    mod.app = {
        savegameMgr: {
            getSavegamesMetaData: () => [sourceMetadata],
            getSavegameById: () => sourceSave,
            createNewSavegame: () => restoredSave,
        },
    };

    const result = await mod.prepareBackupRestore("backup-id");
    const restoredType = restoredSave.currentData.entities[0].type;
    sourceSave.currentData.entities[0].type = "changed";

    assert.equal(result.name, "Vanilla Factory (restored)");
    assert.equal(result.savegame, restoredSave);
    assert.equal(restoredType, "miner-deep");
    assert.equal(restoredSave.metaDataRef.name, result.name);
});

test("conversion refuses to make a nested backup from a pre-conversion backup", async () => {
    const mod = createMod();
    let createCalled = false;
    mod.app = {
        savegameMgr: {
            getSavegamesMetaData: () => [{}],
            createNewSavegame() {
                createCalled = true;
            },
        },
    };

    await assert.rejects(
        mod.createBackupSavegame({
            internalId: "backup-id",
            currentData: cloneFixture(),
            metaDataRef: { name: "Vanilla Factory (pre-conversion backup)" },
        }),
        /Restore this backup/
    );
    assert.equal(createCalled, false);
});

test("selected save is read and backed up before it is returned for loading", async () => {
    const mod = createMod();
    const events = [];
    const savegame = {
        internalId: "original-id",
        currentData: null,
        metaDataRef: { internalId: "original-id", name: "Vanilla Factory" },
        async readAsync() {
            events.push("read");
            this.currentData = cloneFixture();
        },
        async writeSavegameAndMetadata() {},
    };
    const backup = {
        internalId: "backup-id",
        metaDataRef: {},
        async writeSavegameAndMetadata() {
            events.push("backup");
        },
    };
    mod.app = {
        savegameMgr: {
            getSavegameById: () => savegame,
            getSavegamesMetaData: () => [savegame.metaDataRef],
            createNewSavegame: () => backup,
        },
    };

    const prepared = await mod.prepareSaveForConversion("original-id");

    assert.deepEqual(events, ["read", "backup"]);
    assert.equal(prepared.savegame, savegame);
    assert.equal(prepared.backup.name, "Vanilla Factory (pre-conversion backup)");
});

test("successful conversion backs up first, persists through shapez, and reports a summary", async () => {
    const mod = createMod();
    const originalData = cloneFixture();
    const events = [];
    const backup = {
        internalId: "backup-id",
        metaDataRef: {},
        async writeSavegameAndMetadata() {
            events.push("backup");
        },
    };
    const currentSave = {
        internalId: "original-id",
        currentData: cloneFixture(),
        metaDataRef: { name: "Vanilla Factory" },
        updateData() {
            events.push("update");
        },
        async writeSavegameAndMetadata() {
            events.push("persist");
        },
    };
    mod.app = {
        savegameMgr: {
            getSavegamesMetaData: () => [currentSave.metaDataRef],
        },
    };
    mod.pendingConvertSaveId = currentSave.internalId;
    mod.pendingConvertSave = currentSave;
    mod.pendingConvertBackup = {
        name: "Vanilla Factory (pre-conversion backup)",
        internalId: "backup-id",
    };
    events.push("backup");
    mod.openConversionSummary = (_save, backupInfo, report) => {
        events.push("summary");
        assert.equal(backupInfo.name, "Vanilla Factory (pre-conversion backup)");
        assert.equal(report.unknownEntityTypes.length, 1);
    };
    mod.openErrorModal = (_title, message) => {
        throw new Error(`Unexpected conversion error: ${message}`);
    };

    await mod.onGameDeserialized(
        { hubGoals: originalData.hubGoals },
        originalData
    );

    assert.deepEqual(events, ["backup", "update", "persist", "summary"]);
});
