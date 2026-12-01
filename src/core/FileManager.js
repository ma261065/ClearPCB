/**
 * FileManager - Handles save/load operations for schematic files
 * 
 * Uses File System Access API where available, falls back to download/upload
 */

import { zip, unzip, strToU8, strFromU8 } from '../../assets/vendor/fflate.module.js';
import { compactProjectAliases } from './project-field-aliases.js';
import { errorMessage } from './errors.js';
import { ProjectIntegrityError, storableProject } from './project-format.js';

// ==================== Project (de)serialisation ====================
// .cpcb documents are ZIP containers (DEFLATE per entry) holding the project
// split into logical files:
//   manifest.json   — container format/version + the model index
//   options.json     — the document envelope (version/type/created + any other
//                       top-level option fields)
//   schematic.json  — the schematic section (settings/shapes/components/defs),
//                       with 3D meshes hoisted out of `defs`
//   pcb.json         — the board section (omitted when empty)
//   models/m*.obj    — one entry per unique 3D mesh (the bulk of the bytes)
// Splitting the heavy, static meshes into their own entries keeps the document
// body small and lets each part compress independently. The whole thing keeps
// the .cpcb extension.

/** Container manifest filename. */
const _MANIFEST_NAME = 'manifest.json';
const JSON_CONTEXT_WIDTH = 180;

/** @typedef {{position:number, line:number, column:number}} JsonLocation */
/** @typedef {import('./project-field-aliases.js').JsonRecord} JsonRecord */
/** @typedef {import('../components/Component.js').ComponentDefinition & {m3o?: string|null, model3dObj?: string|null}} SerializableComponentDefinition */
/** @typedef {JsonRecord & {defs?: Record<string, SerializableComponentDefinition>}} ProjectSchematic */
/** @typedef {JsonRecord & {format?: string, version?: number, models?: Record<string, string>}} ProjectManifest */
/** @typedef {import('./ProjectDocument.js').ProjectData & {schematic?: ProjectSchematic, pcb?: JsonRecord|null}} ProjectData */
/** @typedef {{name:string, kind?: string, getFile?: () => Promise<File>, createWritable?: () => Promise<FileSystemWritableFileStream>, isSameEntry?(other: FileHandle): Promise<boolean>, queryPermission?: (options?: unknown) => Promise<string>, requestPermission?: (options?: unknown) => Promise<string>}} FileHandle */
/** @typedef {{name:string, path:string, ts:number, handle:FileHandle}} RecentRecord */
/** @typedef {{fileName:string, key:string, timestamp:number}} AutoSaveIndexEntry */
/** @typedef {{success:boolean, fileName?:string, data?:ProjectData, handle?:FileHandle|null, filePath?:string|null, clean?:boolean, cancelled?:boolean, error?:string, errorName?:string, missingHandle?:boolean}} FileOperationResult */
/** @typedef {FileOperationResult} OpenResult */
/** @typedef {FileOperationResult} SaveResult */
/** @typedef {{revision:number, fileName:string}} AutoSaveSnapshot */

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** @param {unknown} error */
const errorName = error => error instanceof Error ? error.name
    : (record(error) && typeof error.name === 'string' ? error.name : undefined);

/** @param {string} text @returns {number|null} */
function locateJsonSyntaxError(text) {
    let index = 0;
    const whitespace = () => {
        while (index < text.length && /[\t\n\r ]/.test(text[index])) index++;
    };
    const fail = () => { throw new Error(String(index)); };
    const string = () => {
        if (text[index++] !== '"') fail();
        while (index < text.length) {
            const char = text[index++];
            if (char === '"') return;
            if (char === '\\') {
                const escape = text[index++];
                if ('"\\/bfnrt'.includes(escape)) continue;
                if (escape === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(index, index + 4))) {
                    index += 4;
                    continue;
                }
                fail();
            }
            if (char.charCodeAt(0) < 0x20) fail();
        }
        fail();
    };
    const value = (depth = 0) => {
        if (depth > 2048) fail();
        whitespace();
        const char = text[index];
        if (char === '"') return string();
        if (char === '{') {
            index++;
            whitespace();
            if (text[index] === '}') { index++; return; }
            while (index < text.length) {
                whitespace();
                if (text[index] !== '"') fail();
                string();
                whitespace();
                if (text[index++] !== ':') fail();
                value(depth + 1);
                whitespace();
                if (text[index] === '}') { index++; return; }
                if (text[index++] !== ',') fail();
            }
            fail();
        }
        if (char === '[') {
            index++;
            whitespace();
            if (text[index] === ']') { index++; return; }
            while (index < text.length) {
                value(depth + 1);
                whitespace();
                if (text[index] === ']') { index++; return; }
                if (text[index++] !== ',') fail();
            }
            fail();
        }
        for (const literal of ['true', 'false', 'null']) {
            if (text.startsWith(literal, index)) {
                index += literal.length;
                return;
            }
        }
        const number = text.slice(index).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
        if (number) {
            index += number[0].length;
            return;
        }
        fail();
    };
    try {
        whitespace();
        value();
        whitespace();
        if (index !== text.length) fail();
    } catch (error) {
        const position = Number(error instanceof Error ? error.message : '');
        return Number.isInteger(position) ? Math.min(text.length, position) : null;
    }
    return null;
}

/** @param {unknown} error @param {string} text @returns {JsonLocation|null} */
function jsonErrorPosition(error, text) {
    const message = String(error instanceof Error ? error.message
        : (record(error) ? error.message || '' : ''));
    const positionMatch = message.match(/\bposition\s+(\d+)/i);
    if (positionMatch) {
        const position = Math.min(text.length, Number(positionMatch[1]));
        const before = text.slice(0, position);
        const lines = before.split('\n');
        return { position, line: lines.length, column: lines[lines.length - 1].length + 1 };
    }
    const locationMatch = message.match(/\bline\s+(\d+)\s+column\s+(\d+)/i);
    if (!locationMatch) {
        const position = locateJsonSyntaxError(text);
        if (position == null) return null;
        const lines = text.slice(0, position).split('\n');
        return { position, line: lines.length, column: lines[lines.length - 1].length + 1 };
    }
    const line = Number(locationMatch[1]);
    const column = Number(locationMatch[2]);
    const lines = text.split('\n');
    const position = lines.slice(0, Math.max(0, line - 1))
        .reduce((total, value) => total + value.length + 1, 0) + Math.max(0, column - 1);
    return { position: Math.min(text.length, position), line, column };
}

/** @param {string} text @param {JsonLocation} location */
function jsonSourceContext(text, location) {
    const lines = text.split('\n');
    const targetIndex = Math.max(0, Math.min(lines.length - 1, location.line - 1));
    const first = Math.max(0, targetIndex - 2);
    const last = Math.min(lines.length - 1, targetIndex + 2);
    const lineNumberWidth = String(last + 1).length;
    const output = [];
    for (let index = first; index <= last; index++) {
        const raw = lines[index].replace(/\t/g, '    ');
        if (index !== targetIndex) {
            const shortened = raw.length > JSON_CONTEXT_WIDTH ? `${raw.slice(0, JSON_CONTEXT_WIDTH)}…` : raw;
            output.push(`${String(index + 1).padStart(lineNumberWidth)} | ${shortened}`);
            continue;
        }
        const rawColumn = Math.max(0, location.column - 1);
        const beforeColumn = lines[index].slice(0, rawColumn).replace(/\t/g, '    ').length;
        const start = Math.max(0, beforeColumn - Math.floor(JSON_CONTEXT_WIDTH / 2));
        const end = Math.min(raw.length, start + JSON_CONTEXT_WIDTH);
        const prefix = start > 0 ? '…' : '';
        const suffix = end < raw.length ? '…' : '';
        const excerpt = `${prefix}${raw.slice(start, end)}${suffix}`;
        const caret = prefix.length + Math.max(0, beforeColumn - start);
        output.push(`${String(index + 1).padStart(lineNumberWidth)} | ${excerpt}`);
        output.push(`${' '.repeat(lineNumberWidth)} | ${' '.repeat(caret)}^`);
    }
    return output.join('\n');
}

/**
 * Parse one project JSON source and preserve actionable source context.
 * @param {string} text
 * @param {string} sourceName
 */
export function parseProjectJSON(text, sourceName) {
    try {
        return JSON.parse(text);
    } catch (error) {
        const location = jsonErrorPosition(error, text);
        const reason = errorMessage(error)
            .replace(/\s+at position\s+\d+(?:\s+\(line\s+\d+\s+column\s+\d+\))?$/i, '')
            .replace(/\s+at line\s+\d+\s+column\s+\d+.*$/i, '');
        if (!location) throw new Error(`Invalid JSON in ${sourceName}.\nReason: ${reason}`);
        throw new Error([
            `Invalid JSON in ${sourceName}.`,
            `Reason: ${reason}`,
            `Location: line ${location.line}, column ${location.column} (character ${location.position})`,
            'Faulty source:',
            jsonSourceContext(text, location),
        ].join('\n'));
    }
}

/**
 * Promise wrapper around fflate's async `zip`.
 * @param {Record<string, Uint8Array>} files
 * @returns {Promise<Uint8Array<ArrayBuffer>>}
 */
function _zip(files) {
    return new Promise((resolve, reject) => {
        zip(files, { level: 6 }, (err, data) => (err ? reject(err) : resolve(data)));
    });
}

/**
 * Promise wrapper around fflate's async `unzip`.
 * @param {Uint8Array} bytes
 * @returns {Promise<Record<string, Uint8Array>>}
 */
function _unzip(bytes) {
    return new Promise((resolve, reject) => {
        unzip(bytes, (err, data) => (err ? reject(err) : resolve(data)));
    });
}

/**
 * Serialise a project to a ZIP-container Blob for on-disk storage. The document
 * is partitioned into separate entries (see file header) so the large, rarely-
 * changing 3D meshes live apart from the editable schematic/board data.
 * @param {ProjectData} data
 * @returns {Promise<Blob>}
 */
async function _serializeProject(data) {
    data = /** @type {ProjectData} */ (compactProjectAliases(data));
    /** @type {Record<string, Uint8Array>} */
    const files = {};

    const { schematic, pcb, ...options } = data || {};

    // Hoist each definition's 3D mesh into its own entry, recording the
    // def-key → entry-path mapping in the manifest. Sequential filenames avoid
    // unsafe characters in def keys.
    /** @type {Record<string, string>} */
    const models = {};
    let sch = null;
    if (schematic) {
        sch = { ...schematic };
        if (sch.defs) {
            /** @type {Record<string, SerializableComponentDefinition>} */
            const defs = {};
            let i = 0;
            for (const [key, def] of Object.entries(sch.defs)) {
                const model3dObj = def && (def.m3o ?? def.model3dObj);
                if (model3dObj) {
                    const entry = `models/m${i++}.obj`;
                    files[entry] = strToU8(model3dObj);
                    models[key] = entry;
                    const rest = { ...def };
                    delete rest.model3dObj;
                    delete rest.m3o;
                    defs[key] = rest;
                } else {
                    defs[key] = def;
                }
            }
            sch.defs = defs;
        }
    }

    const manifest = { format: 'clearpcb-zip', version: 1, models };
    files[_MANIFEST_NAME] = strToU8(JSON.stringify(manifest));
    files['options.json'] = strToU8(JSON.stringify(options));
    if (sch) files['schematic.json'] = strToU8(JSON.stringify(sch));
    if (pcb) files['pcb.json'] = strToU8(JSON.stringify(pcb));

    const zipped = await _zip(files);
    return new Blob([zipped], { type: 'application/zip' });
}

/**
 * Read a project File/Blob (ZIP container) back into the combined document
 * object. Exported so other entry points (e.g. the PWA launch-file handler)
 * decode documents the same way.
 * @param {Blob} file
 * @returns {Promise<ProjectData>}
 */
export async function readProjectFile(file) {
    return _deserializeProject(file);
}

/**
 * @param {Blob} file
 * @returns {Promise<ProjectData>}
 */
async function _deserializeProject(file) {
    const buf = await file.arrayBuffer();
    const entries = await _unzip(new Uint8Array(buf));

    /** @param {string} name */
    const readJSON = (name) => (entries[name]
        ? parseProjectJSON(strFromU8(entries[name]), name)
        : null);

    const manifest = /** @type {ProjectManifest|null} */ (readJSON(_MANIFEST_NAME));
    if (manifest?.format !== 'clearpcb-zip' || manifest.version !== 1) {
        throw new Error('Invalid or unsupported project manifest.');
    }
    const options = /** @type {JsonRecord} */ (readJSON('options.json') || {});
    const schematic = /** @type {ProjectSchematic|null} */ (readJSON('schematic.json'));
    const pcb = /** @type {JsonRecord|null} */ (readJSON('pcb.json'));

    // Re-attach the hoisted 3D meshes onto their definitions.
    if (schematic && schematic.defs && manifest.models) {
        for (const [key, entry] of Object.entries(manifest.models)) {
            const bytes = entries[/** @type {string} */ (entry)];
            if (bytes && schematic.defs[key]) {
                const modelKey = Object.prototype.hasOwnProperty.call(schematic.defs[key], 'n') ? 'm3o' : 'model3dObj';
                schematic.defs[key][modelKey] = strFromU8(bytes);
            }
        }
    }

    const doc = { ...options };
    if (schematic) doc.schematic = schematic;
    if (pcb) doc.pcb = pcb;
    return /** @type {ProjectData} */ (doc);
}

// ==================== FileSystemFileHandle persistence ====================
// ==================== Recent files + file handles (IndexedDB) ============
// One store, one source of truth. Each record is
//   { name, path, ts, handle }
// keyed by file name. The `handle` is a FileSystemFileHandle — structured-
// cloneable, so IndexedDB can persist it (identity + permission grant survive a
// reload); localStorage can't hold it (JSON-only). Keeping the recents metadata
// (path/ts) in the SAME record means the Open ▾ list and the re-openable handle
// can never disagree and there's no cross-store write race. The list is just
// every record sorted by `ts` (newest first), capped at MAX_RECENTS.
const HANDLE_DB_NAME = 'clearpcb-file-handles';
const HANDLE_STORE = 'handles';
const MAX_RECENTS = 10;

function _openHandleDB() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
        let req;
        try { req = indexedDB.open(HANDLE_DB_NAME, 1); }
        catch (e) { reject(e); return; }
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(HANDLE_STORE)) db.createObjectStore(HANDLE_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

/**
 * Normalise a stored value to a record. Tolerates the legacy format where the
 * bare FileSystemFileHandle was stored directly (no metadata wrapper).
 * @param {string} name
 * @param {unknown} value
 * @returns {RecentRecord|null}
 */
function _asRecord(name, value) {
    if (!value) return null;
    // New format: a wrapper object carrying the handle.
    if (record(value) && value.handle) {
        const handle = /** @type {FileHandle} */ (/** @type {unknown} */ (value.handle));
        return {
            name: typeof value.name === 'string' ? value.name : name,
            path: typeof value.path === 'string' ? value.path : (typeof value.name === 'string' ? value.name : name),
            ts: typeof value.ts === 'number' ? value.ts : 0,
            handle,
        };
    }
    // Legacy format: the value IS the handle (has a `kind`/`getFile`).
    if (record(value) && (typeof value.getFile === 'function' || value.kind)) {
        return { name, path: name, ts: 0, handle: /** @type {FileHandle} */ (/** @type {unknown} */ (value)) };
    }
    return null;
}

/** @param {string} name @returns {Promise<RecentRecord|null>} */
async function _idbGetRecord(name) {
    if (!name) return null;
    try {
        const db = await _openHandleDB();
        const value = await new Promise((resolve, reject) => {
            const tx = db.transaction(HANDLE_STORE, 'readonly');
            const r = tx.objectStore(HANDLE_STORE).get(name);
            r.onsuccess = () => resolve(r.result || null);
            r.onerror = () => reject(r.error);
        });
        db.close();
        return _asRecord(name, value);
    } catch { return null; }
}

/** @param {string} name @returns {Promise<FileHandle|null>} */
async function _idbGetHandle(name) {
    const rec = await _idbGetRecord(name);
    return rec ? rec.handle : null;
}

/**
 * Upsert a recents record. Writes name/path/ts plus the handle in a single
 * transaction. If `handle` is omitted, the existing stored handle is preserved
 * (so bumping a recent's position never drops its handle).
 * @param {string} name
 * @param {{path?:string, handle?:FileHandle|null}} [opts]
 */
async function _idbPutRecord(name, { path, handle } = {}) {
    if (!name) return;
    try {
        const existing = await _idbGetRecord(name);
        const record = {
            name,
            path: path || existing?.path || name,
            ts: Date.now(),
            handle: handle || existing?.handle || null,
        };
        const db = await _openHandleDB();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(HANDLE_STORE, 'readwrite');
            tx.objectStore(HANDLE_STORE).put(record, name);
            tx.oncomplete = () => resolve(undefined);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error('tx aborted'));
        });
        db.close();
        await _idbPruneRecents();
    } catch (e) { console.warn('[recents] failed to store record for', name, e); }
}

/** @param {string} name */
async function _idbDeleteRecord(name) {
    if (!name) return;
    try {
        const db = await _openHandleDB();
        await new Promise((resolve) => {
            const tx = db.transaction(HANDLE_STORE, 'readwrite');
            tx.objectStore(HANDLE_STORE).delete(name);
            tx.oncomplete = () => resolve(undefined);
            tx.onerror = () => resolve(undefined);
        });
        db.close();
    } catch { /* non-fatal */ }
}

/** Drop the oldest records beyond MAX_RECENTS so the store stays bounded. */
async function _idbPruneRecents() {
    try {
        const db = await _openHandleDB();
        const entries = await new Promise((resolve) => {
            const tx = db.transaction(HANDLE_STORE, 'readonly');
            const store = tx.objectStore(HANDLE_STORE);
            const rv = store.getAll();
            const rk = store.getAllKeys();
            /** @type {unknown[]} */
            let values = [];
            /** @type {IDBValidKey[]} */
            let keys = [];
            rv.onsuccess = () => { values = rv.result || []; };
            rk.onsuccess = () => { keys = rk.result || []; };
            tx.oncomplete = () => resolve(keys.map((k, i) => {
                const value = values[i];
                return { key: k, ts: record(value) && typeof value.ts === 'number' ? value.ts : 0 };
            }));
            tx.onerror = () => resolve([]);
        });
        const stale = /** @type {Array<{key:IDBValidKey, ts:number}>} */ (entries)
            .sort((a, b) => b.ts - a.ts)
            .slice(MAX_RECENTS);
        if (stale.length) {
            await new Promise((resolve) => {
                const tx = db.transaction(HANDLE_STORE, 'readwrite');
                const store = tx.objectStore(HANDLE_STORE);
                for (const e of stale) store.delete(e.key);
                tx.oncomplete = () => resolve(undefined);
                tx.onerror = () => resolve(undefined);
            });
        }
        db.close();
    } catch { /* non-fatal */ }
}

/**
 * Return all recents records, newest first, capped at MAX_RECENTS.
 * @returns {Promise<Array<{name:string, path:string, ts:number}>>}
 */
async function _idbGetAllRecents() {
    try {
        const db = await _openHandleDB();
        const values = /** @type {unknown[]} */ (await new Promise((resolve, reject) => {
            const tx = db.transaction(HANDLE_STORE, 'readonly');
            const r = tx.objectStore(HANDLE_STORE).getAll();
            r.onsuccess = () => resolve(r.result || []);
            r.onerror = () => reject(r.error);
        }));
        const keys = /** @type {IDBValidKey[]} */ (await new Promise((resolve) => {
            const tx = db.transaction(HANDLE_STORE, 'readonly');
            const r = tx.objectStore(HANDLE_STORE).getAllKeys();
            r.onsuccess = () => resolve(r.result || []);
            r.onerror = () => resolve([]);
        }));
        db.close();
        const records = /** @type {RecentRecord[]} */ (values
            .map((v, i) => _asRecord(String(keys[i]), v))
            .filter((r) => r));
        return records
            .sort((a, b) => b.ts - a.ts)
            .slice(0, MAX_RECENTS)
            .map(({ name, path, ts }) => ({ name, path, ts }));
    } catch { return []; }
}

export class FileManager {
    /** Initialises the file manager with default state (no file open). */
    constructor() {
        // Current file handle (for "Save" without prompting)
        /** @type {FileHandle|null} */
        this.fileHandle = null;
        this.fileName = 'untitled.cpcb';
        /** @type {string|null} */
        this.filePath = null;
        this.isDirty = false;
        this.revision = 0;
        this.saving = false;
        this.loading = false;
        
        // Auto-save key prefix for localStorage
        this.autoSavePrefix = 'clearpcb_autosave_';
        this.autoSaveInterval = 10000; // 10 seconds
        /** @type {ReturnType<typeof setInterval>|null} */
        this.autoSaveTimer = null;
        /** @type {number|null} */
        this.autoSaveIdleHandle = null;
        /** @type {number|null} */
        this.autoSaveSize = null;
        /** @type {{revision:number,fileName:string}|null} */
        this._lastAutoSave = null;
        
        // Callbacks
        /** @type {((dirty:boolean) => void)|null} */
        this.onDirtyChanged = null;
        /** @type {((fileName:string) => void)|null} */
        this.onFileNameChanged = null;
        /** @type {((size:number|null) => void)|null} */
        this.onAutoSaveChanged = null;
        /** @type {(() => void|Promise<void>)|null} */
        this.onAutoSaveSuccess = null;
        /** @type {((error: unknown) => void|Promise<void>)|null} */
        this.onAutoSaveError = null;
        this._autoSaveBackoffMs = 0;
        this._autoSaveErrorNotified = false;
    }
    
    /**
     * Check if File System Access API is available
     */
    hasFileSystemAccess() {
        return 'showSaveFilePicker' in window && 'showOpenFilePicker' in window;
    }
    
    /**
     * Mark document as modified
     * @param {boolean} [dirty]
     */
    setDirty(dirty = true) {
        if (dirty) this.touch();
        if (this.isDirty !== dirty) {
            this.isDirty = dirty;
            if (this.onDirtyChanged) {
                this.onDirtyChanged(dirty);
            }
        }
    }

    touch() {
        this.revision++;
    }

    /**
     * Set the current file name
     * @param {string} name
     */
    setFileName(name) {
        this.fileName = name;
        if (this.onFileNameChanged) {
            this.onFileNameChanged(name);
        }
    }

    /**
     * Set the current file path, deriving fileName from the path if not already set.
     * @param {string|null} path - Full file path or name
     */
    setFilePath(path) {
        this.filePath = path;
        if (!this.fileName && path) {
            const parts = String(path).split(/[\\/]/);
            const name = parts[parts.length - 1];
            if (name) {
                this.setFileName(name);
            }
        }
    }
    
    // ==================== Save Operations ====================
    
    /**
     * Save to current file (or Save As if no file)
     * @param {ProjectData} data
     */
    async save(data) {
        return this._save(data, false);
    }

    /** @param {ProjectData} data @param {boolean} saveAs */
    async _save(data, saveAs) {
        if (this.saving || this.loading) return { success: false, error: 'A file operation is already in progress.' };
        this.saving = true;
        const revision = this.revision;
        const oldFileName = this.fileName;
        try {
            // Check before any permission prompt or file picker; a failure leaves the file untouched.
            const snapshot = /** @type {ProjectData} */ (storableProject(data));
            const result = await (saveAs ? this._saveAsCurrent(snapshot) : this._saveCurrent(snapshot));
            if (!result.success) return result;
            const clean = this.revision === revision;
            this.setDirty(!clean);
            if (clean) {
                this.clearAutoSave(this.fileName);
                if (oldFileName === 'untitled.cpcb' && oldFileName !== this.fileName) this.clearAutoSave(oldFileName);
            }
            return { ...result, clean };
        } catch (err) {
            if (err instanceof ProjectIntegrityError) {
                return { success: false,
                    error: `The project failed its integrity check, so it was not saved and the file on disk is unchanged.\n${err.message}` };
            }
            return { success: false, error: err instanceof Error ? err.message : String(err), errorName: errorName(err) };
        } finally {
            this.saving = false;
        }
    }

    /** @param {ProjectData} data */
    async _saveCurrent(data) {
        if (this.fileHandle) {
            // A handle restored from IndexedDB (e.g. after autosave recovery)
            // may have lost its write grant across the reload. Re-request it
            // now — this runs from a user gesture (Ctrl+S / Save button), so
            // the permission prompt is allowed. Only fall back to Save As if
            // the user actually denies access.
            const allowed = await this._ensureWritePermission(this.fileHandle);
            if (allowed) {
                const result = await this.saveToHandle(data, this.fileHandle);
                if (result.success && this.fileHandle.name) {
                    this.setFileName(this.fileHandle.name);
                    this.setFilePath(this.fileHandle.name);
                }
                return result;
            }
        }
        return this._saveAsCurrent(data);
    }
    
    /**
     * Save As - always prompts for location
     * @param {ProjectData} data
     */
    async saveAs(data) {
        return this._save(data, true);
    }

    /** @param {ProjectData} data */
    async _saveAsCurrent(data) {
        return this.hasFileSystemAccess() ? this.saveWithFilePicker(data) : this.saveWithDownload(data);
    }
    
    /**
     * Save using File System Access API (Chrome/Edge)
     * @param {ProjectData} data
     */
    async saveWithFilePicker(data) {
        try {
            const options = {
                suggestedName: this.fileName,
                types: [{
                    description: 'ClearPCB Project',
                    accept: { 'application/x-clearpcb': ['.cpcb'] }
                }]
            };

            const handle = await /** @type {Window & {showSaveFilePicker(options?: unknown): Promise<FileHandle>}} */ (/** @type {unknown} */ (window)).showSaveFilePicker(options);
            const result = await this.saveToHandle(data, handle);
            if (!result.success) return result;
            
            this.fileHandle = handle;
            this.setFileName(handle.name);
            this.setFilePath(handle.name);
            // Persist the handle + recents metadata in one record so it survives
            // a reload (autosave recovery) and shows in the Open ▾ list.
            await this._recordRecent(handle.name, handle.name, handle);
            
            return { success: true, fileName: handle.name };
        } catch (err) {
            if (errorName(err) === 'AbortError') {
                return { success: false, cancelled: true };
            }
            console.error('Save failed:', err);
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }
    
    /**
     * Ensure we hold a write grant for a handle, requesting it if needed.
     * Must be called from a user gesture for the prompt to appear. Returns
     * true if writing is permitted, false if the user denied access.
     * @param {FileHandle} handle
     */
    async _ensureWritePermission(handle) {
        // Older/non-FSA handles have no permission API — assume writable.
        const queryPermission = handle?.queryPermission;
        const requestPermission = handle?.requestPermission;
        if (typeof queryPermission !== 'function' || typeof requestPermission !== 'function') return true;
        const opts = { mode: 'readwrite' };
        try {
            // Restored handles can hang in Edge's permission query. Do not time out
            // requestPermission: that prompt must wait for the user's decision.
            let timer;
            let permission;
            try {
                permission = await Promise.race([
                    queryPermission.call(handle, opts),
                    new Promise((_, reject) => {
                        timer = setTimeout(() => {
                            const error = new Error('The browser did not respond to the saved file permission check. Your changes are still unsaved; use Save As to choose a file again.');
                            error.name = 'TimeoutError';
                            reject(error);
                        }, 5000);
                    }),
                ]);
            } finally {
                clearTimeout(timer);
            }
            if (permission === 'granted') return true;
            return await requestPermission.call(handle, opts) === 'granted';
        } catch (error) {
            if (errorName(error) === 'TimeoutError') throw error;
            // If the permission API throws (e.g. handle no longer valid),
            // signal a fall back to Save As.
            return false;
        }
    }

    /**
     * Restore a previously persisted file handle for the given file name
     * (used after autosave recovery so "Save" writes back to the original
     * file instead of prompting). Does not request permission — that happens
     * lazily on the next save, which carries a user gesture.
     * @param {string} fileName
     * @returns {Promise<boolean>} true if a handle was restored
     */
    async restoreFileHandle(fileName) {
        const handle = await _idbGetHandle(fileName);
        if (handle) {
            this.fileHandle = handle;
            return true;
        }
        return false;
    }

    /**
     * Save to an existing file handle
     * @param {ProjectData} data
     * @param {FileHandle} handle
     */
    async saveToHandle(data, handle) {
        try {
            const writable = await /** @type {{createWritable: () => Promise<FileSystemWritableFileStream>}} */ (handle).createWritable();
            const blob = await _serializeProject(data);
            await writable.write(blob);
            await writable.close();
            return { success: true, fileName: handle.name };
        } catch (err) {
            console.error('Save failed:', err);
            return { success: false, error: err instanceof Error ? err.message : String(err), errorName: errorName(err) };
        }
    }
    
    /**
     * Save using download (fallback for all browsers)
     * @param {ProjectData} data
     */
    async saveWithDownload(data) {
        const blob = await _serializeProject(data);
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = this.fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        return { success: true, fileName: this.fileName };
    }
    
    // ==================== Load Operations ====================
    
    /**
     * Open file picker and load
     */
    async open() {
        return this.hasFileSystemAccess() ? this.openWithFilePicker() : this.openWithInput();
    }

    /** @param {{fileName:string, filePath?:string|null, handle?:FileHandle|null}} result */
    async adoptOpen(result) {
        this.fileHandle = result.handle || null;
        this.setFileName(result.fileName);
        this.setFilePath(result.filePath || result.fileName);
        this.setDirty(false);
        await this._recordRecent(this.fileName, this.filePath ?? undefined, this.fileHandle);
    }
    
    /**
     * Open using File System Access API (Chrome/Edge)
     */
    async openWithFilePicker() {
        try {
            const options = {
                types: [{
                    description: 'ClearPCB Project',
                    accept: { 'application/x-clearpcb': ['.cpcb'] }
                }]
            };

            const [handle] = await /** @type {Window & {showOpenFilePicker(options?: unknown): Promise<FileHandle[]>}} */ (/** @type {unknown} */ (window)).showOpenFilePicker(options);
            const file = await /** @type {{getFile: () => Promise<File>}} */ (handle).getFile();
            const data = await _deserializeProject(file);

            return { success: true, data, fileName: handle.name, handle };
        } catch (err) {
            if (errorName(err) === 'AbortError') {
                return { success: false, cancelled: true };
            }
            console.error('Open failed:', err);
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    // ==================== Recent files ====================

    /**
     * Return the most-recently-used file list (newest first), as stored for
     * the Open button's dropdown. Each entry is `{name, path, ts}`.
     * @returns {Promise<Array<{name:string, path:string, ts:number}>>}
     */
    getRecentFiles() {
        return _idbGetAllRecents();
    }

    /**
     * Record (or bump to the top of) a file in the recents list, persisting its
     * handle in the same record. Called after a successful open/save.
     * @param {string} name File name (the IndexedDB record key).
     * @param {string} [path] Display path (defaults to name).
     * @param {FileHandle|null} [handle] FileSystemFileHandle (preserved if omitted).
     */
    _recordRecent(name, path, handle) {
        if (!name) return Promise.resolve();
        return _idbPutRecord(name, { path, handle });
    }

    /**
     * Remove a file from the recents list (which also drops its stored handle,
     * since both live in one record).
     * @param {string} name
     */
    removeRecent(name) {
        if (!name) return Promise.resolve();
        return _idbDeleteRecord(name);
    }

    /**
     * Re-open a file straight from a stored handle (a recents-menu click),
     * skipping the file picker. The click supplies the user gesture needed to
     * (re)request read permission. Mirrors {@link openWithFilePicker}'s result
     * shape so callers can run the same load pipeline.
     * @param {string} name The recents entry / handle key.
    * @returns {Promise<{success:boolean, data?:ProjectData, fileName?:string, handle?:FileHandle|null, error?:string, missingHandle?:boolean}>}
     */
    async openRecent(name) {
        if (!name) return { success: false, error: 'No file specified' };
        const handle = await _idbGetHandle(name);
        if (!handle) {
            // No stored handle for this entry. This happens when the file was
            // opened via the input fallback, or when the browser couldn't
            // persist the FileSystemFileHandle (some configs can't structured-
            // clone it). The file itself may well still exist, so don't claim
            // it's gone or drop the recent — just fall back to the normal
            // picker so the user can re-open it (which re-stores the handle).
            return this.openWithFilePicker();
        }
        try {
            const queryPermission = handle.queryPermission;
            const requestPermission = handle.requestPermission;
            if (typeof queryPermission === 'function' && typeof requestPermission === 'function') {
                const opts = { mode: 'read' };
                if (await queryPermission.call(handle, opts) !== 'granted'
                    && await requestPermission.call(handle, opts) !== 'granted') {
                    return { success: false, error: 'Permission to read the file was denied.' };
                }
            }
            const file = await /** @type {{getFile: () => Promise<File>}} */ (handle).getFile();
            const data = await _deserializeProject(file);

            return { success: true, data, fileName: handle.name || name, handle };
        } catch (err) {
            if (errorName(err) === 'NotFoundError') {
                // The file was moved or deleted — drop the dead recent.
                this.removeRecent(name);
                return { success: false, error: 'The file could not be found (it may have been moved or deleted).' };
            }
            if (errorName(err) === 'NotAllowedError') {
                return { success: false, error: 'Permission to read the file was denied.' };
            }
            console.error('Open recent failed:', err);
            return { success: false, error: err instanceof Error ? err.message : String(err) };
        }
    }

    /**
     * Open using file input (fallback for all browsers)
     */
    openWithInput() {
        return new Promise((resolve) => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.cpcb';
            
            input.onchange = async (e) => {
                const target = /** @type {HTMLInputElement|null} */ (e.target);
                const file = target?.files?.[0];
                if (!file) {
                    resolve({ success: false, cancelled: true });
                    return;
                }
                
                try {
                    const data = await _deserializeProject(file);

                    resolve({ success: true, data, fileName: file.name, handle: null });
                } catch (err) {
                    console.error('Open failed:', err);
                    resolve({ success: false, error: err instanceof Error ? err.message : String(err) });
                }
            };
            
            input.click();
        });
    }
    
    // ==================== Auto-save (localStorage) ====================
    
    /**
     * Start auto-save timer. Recheck snapshot readiness when idle work actually runs.
     * @param {() => ProjectData} getDataFn
     * @param {() => boolean} isDirtyFn
     * @param {() => boolean} [canSaveFn]
     */
    startAutoSave(getDataFn, isDirtyFn, canSaveFn = () => true) {
        this.stopAutoSave();
        const saveIfNeeded = () => {
            if (this.loading) return;
            try {
                if (!canSaveFn()) return;
                const dirty = this.isDirty || (typeof isDirtyFn === 'function' && isDirtyFn());
                if (!dirty) return;
                const snapshot = { revision: this.revision, fileName: this.fileName };
                if (this._lastAutoSave?.revision === snapshot.revision
                    && this._lastAutoSave.fileName === snapshot.fileName) return;
                this.autoSaveToStorage(getDataFn(), snapshot);
            } catch (err) {
                console.error('Auto-save snapshot failed:', err);
            }
        };
        this.autoSaveTimer = setInterval(() => {
            if (this.loading || this.autoSaveIdleHandle !== null) return;
            if (!canSaveFn()) return;
            const dirty = this.isDirty || (typeof isDirtyFn === 'function' && isDirtyFn());
            if (!dirty) return;
            if (typeof requestIdleCallback === 'function') {
                this.autoSaveIdleHandle = requestIdleCallback(() => {
                    this.autoSaveIdleHandle = null;
                    saveIfNeeded();
                }, { timeout: 2000 });
                return;
            }
            saveIfNeeded();
        }, this.autoSaveInterval);
    }
    
    /**
     * Stop auto-save timer
     */
    stopAutoSave() {
        if (this.autoSaveTimer) {
            clearInterval(this.autoSaveTimer);
            this.autoSaveTimer = null;
        }
        if (this.autoSaveIdleHandle !== null) {
            if (typeof cancelIdleCallback === 'function') cancelIdleCallback(this.autoSaveIdleHandle);
            this.autoSaveIdleHandle = null;
        }
    }
    
    /**
     * Save to localStorage
     * @param {ProjectData} data
     * @param {AutoSaveSnapshot} [snapshot]
     */
    autoSaveToStorage(data, snapshot = { revision: this.revision, fileName: this.fileName }) {
        // Recovery copies live in browser storage; a project loaded without one (in Node or
        // a worker) has nowhere to keep them, which is not an autosave failure.
        if (typeof localStorage === 'undefined') return;
        try {
            // A project that would not reopen keeps the last good autosave instead.
            data = /** @type {ProjectData} */ (storableProject(data));
            const key = this.autoSavePrefix + encodeURIComponent(snapshot.fileName || 'untitled');
            const json = JSON.stringify({
                timestamp: Date.now(),
                fileName: snapshot.fileName,
                data: data
            });
            localStorage.setItem(key, json);
            this.autoSaveSize = new TextEncoder().encode(json).byteLength;
            this.onAutoSaveChanged?.(this.autoSaveSize);
            // Update autosave index
            /** @type {AutoSaveIndexEntry[]} */
            let index = [];
            try {
                index = JSON.parse(localStorage.getItem(this.autoSavePrefix + 'index') ?? 'null') || [];
            } catch {}
            const existing = index.find(i => i.fileName === snapshot.fileName);
            if (!existing) {
                index.push({ fileName: snapshot.fileName, key, timestamp: Date.now() });
            } else {
                existing.timestamp = Date.now();
            }
            localStorage.setItem(this.autoSavePrefix + 'index', JSON.stringify(index));
            this._lastAutoSave = snapshot;
            // Keep the file handle (if any) persisted in its recents record so
            // a post-reload recovery can "Save" back to the original file.
            if (this.fileHandle && this.fileName) {
                _idbPutRecord(this.fileName, { path: this.filePath || this.fileName, handle: this.fileHandle });
            }
            // Reset failure-backoff state on success.
            this._autoSaveBackoffMs = 0;
            if (this._autoSaveErrorNotified) this._autoSaveErrorNotified = false;
            Promise.resolve().then(() => this.onAutoSaveSuccess?.()).catch(notificationError => {
                console.error('Auto-save success notification failed:', notificationError);
            });
        } catch (err) {
            console.error('Auto-save failed:', err);
            // Notify the user once per failure streak so they know their
            // work isn't being backed up (storage full, private mode, …).
            if (!this._autoSaveErrorNotified) {
                this._autoSaveErrorNotified = true;
                Promise.resolve().then(() => this.onAutoSaveError?.(err)).catch(notificationError => {
                    console.error('Auto-save error notification failed:', notificationError);
                });
            }
        }
    }
    
    /**
     * Check if there's an auto-saved document
     */
    hasAutoSave() {
        // Returns true if any autosave exists
        let index = [];
        try {
            index = JSON.parse(localStorage.getItem(this.autoSavePrefix + 'index') ?? 'null') || [];
        } catch {}
        return index.length > 0;
    }
    
    /**
     * Load auto-saved document
     * @param {string} [fileName]
     */
    loadAutoSave(fileName) {
        // If fileName is provided, load that autosave; else load the most recent
        try {
            let key;
            if (fileName) {
                key = this.autoSavePrefix + encodeURIComponent(fileName);
            } else {
                // Load most recent from index
                /** @type {AutoSaveIndexEntry[]} */
                let index = [];
                try {
                    index = JSON.parse(localStorage.getItem(this.autoSavePrefix + 'index') ?? 'null') || [];
                } catch {}
                if (index.length === 0) return null;
                // Sort by timestamp desc
                index.sort((a, b) => b.timestamp - a.timestamp);
                key = index[0].key;
            }
            const json = localStorage.getItem(key);
            if (!json) return null;
            this.autoSaveSize = new TextEncoder().encode(json).byteLength;
            this.onAutoSaveChanged?.(this.autoSaveSize);
            const saved = JSON.parse(json);
            return {
                timestamp: saved.timestamp,
                fileName: saved.fileName,
                data: saved.data
            };
        } catch (err) {
            console.error('Failed to load auto-save:', err);
            return null;
        }
    }
    
    /**
     * Clear auto-saved document
     * @param {string} [fileName]
     */
    clearAutoSave(fileName) {
        // Remove autosave for a specific file, or all if no fileName
        /** @type {AutoSaveIndexEntry[]} */
        let index = [];
        try {
            index = JSON.parse(localStorage.getItem(this.autoSavePrefix + 'index') ?? 'null') || [];
        } catch {}
        if (fileName) {
            const key = this.autoSavePrefix + encodeURIComponent(fileName);
            localStorage.removeItem(key);
            index = index.filter(i => i.fileName !== fileName);
            // NOTE: the file's recents record (and its handle) is intentionally
            // NOT removed here — clearing a recovery snapshot must not evict the
            // file from the Open ▾ list. Recents are pruned/removed separately.
        } else {
            // Remove all autosaves
            for (const entry of index) {
                localStorage.removeItem(entry.key);
            }
            index = [];
        }
        localStorage.setItem(this.autoSavePrefix + 'index', JSON.stringify(index));
        const clearedCurrent = !fileName || fileName === this.fileName;
        if (!fileName || fileName === this._lastAutoSave?.fileName) this._lastAutoSave = null;
        if (clearedCurrent) {
            this.autoSaveSize = null;
            this.onAutoSaveChanged?.(null);
        }
    }
    
    // ==================== New Document ====================
    
    /**
     * Adopt a new file identity, optionally saving the cleared document for recovery.
     * @param {ProjectData} [data]
     * @param {{autosave?: boolean}} [options]
     */
    newDocument(data = /** @type {ProjectData} */ ({ version: '1.0', type: 'clearpcb-project', schematic: { shapes: [], components: [] } }), { autosave = true } = {}) {
        this.touch();
        this.fileHandle = null;
        this.setFileName('untitled.cpcb');
        this.setFilePath(null);
        this.setDirty(false);
        if (autosave) this.autoSaveToStorage(data);
        else {
            this._lastAutoSave = null;
            this.autoSaveSize = null;
            this.onAutoSaveChanged?.(null);
        }
        return data;
    }
}