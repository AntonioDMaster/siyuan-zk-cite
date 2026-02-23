import { App, getAllEditor, openMobileFileById, openTab, Protyle } from "siyuan";
import {
    createDocWithMd,
    deleteBlock,
    getChildBlocks,
    getIDsByHPath,
    lsNotebooks,
    prependBlock,
    readDir,
    renderSprig,
    sql,
} from "@/api";
import { logDebug, logError, logWarn } from "@/logger";
import { CitationStore } from "./store";
import { CitationEntry, CitationSettings } from "./types";
import { getTemplateVariables, normalizeDocPath, renderTemplate, sanitizeDocTitle } from "./template";

interface OpenOrCreateResult {
    docId: string;
    title: string;
    created: boolean;
}

interface NotebookMeta {
    id: string;
    name: string;
    closed?: boolean;
}

interface LiteratureNoteTarget {
    notebookId: string;
    folderPath: string;
}

interface CitationTemplateContext {
    syID?: string;
    syAssetLink?: string | string[];
}

interface InsertContext {
    editor?: unknown;
    preservedRange?: Range | null;
}

const NOTE_DEBUG_PREFIX = "[siyuan-zk-cite][note-create]";
const ACTION_DEBUG_PREFIX = "[siyuan-zk-cite][action]";
const SIYUAN_ACTION_OPEN = ".action{";
const SIYUAN_ACTION_LINE_REGEX = /\.action\{/;
const SIYUAN_ACTION_MARKER_PREFIX = "__ZKCITE_ACTION_LINE__";
const ESCAPED_ACTION_OPEN_TOKEN = "__ZKCITE_ESCAPED_ACTION_OPEN_6C4F9569__";

export class CitationActionError extends Error {
    constructor(public code: string, message?: string) {
        super(message || code);
    }
}

const escapeSql = (value: string): string => {
    return value.replace(/'/g, "''");
};

const quoteText = (text: string): string => {
    return text.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
};

const normalizeFolderPath = (value: string): string => {
    return value
        .split("/")
        .map((segment) => sanitizeDocTitle(segment))
        .filter(Boolean)
        .join("/");
};

const findNotebook = (notebooks: NotebookMeta[], token: string): NotebookMeta | undefined => {
    const normalized = token.trim();
    if (!normalized) {
        return undefined;
    }
    const lower = normalized.toLowerCase();
    return notebooks.find((item) => item.id === normalized) ||
        notebooks.find((item) => item.name === normalized) ||
        notebooks.find((item) => (item.name || "").toLowerCase() === lower);
};

const resolveEditor = (editor?: unknown): Protyle | null => {
    const direct = editor as { insert?: unknown };
    if (direct && typeof direct.insert === "function") {
        logDebug(ACTION_DEBUG_PREFIX, "resolveEditor: direct editor");
        return editor as Protyle;
    }

    const wrapped = editor as { protyle?: { insert?: unknown } };
    if (wrapped?.protyle && typeof wrapped.protyle.insert === "function") {
        logDebug(ACTION_DEBUG_PREFIX, "resolveEditor: wrapped.protyle");
        return wrapped.protyle as Protyle;
    }

    const maybeInstance = editor as { getInstance?: () => unknown };
    if (maybeInstance?.getInstance && typeof maybeInstance.getInstance === "function") {
        const instance = maybeInstance.getInstance() as { insert?: unknown } | undefined;
        if (instance && typeof instance.insert === "function") {
            logDebug(ACTION_DEBUG_PREFIX, "resolveEditor: getInstance()");
            return instance as Protyle;
        }
    }

    const editors = getAllEditor();
    if (!editors || editors.length === 0) {
        return null;
    }

    const first = editors[0] as { insert?: unknown; protyle?: { insert?: unknown } };
    if (typeof first.insert === "function") {
        logDebug(ACTION_DEBUG_PREFIX, "resolveEditor: getAllEditor()[0]");
        return first as Protyle;
    }
    if (first.protyle && typeof first.protyle.insert === "function") {
        logDebug(ACTION_DEBUG_PREFIX, "resolveEditor: getAllEditor()[0].protyle");
        return first.protyle as Protyle;
    }
    logDebug(ACTION_DEBUG_PREFIX, "resolveEditor: not found");
    return null;
};

const restoreEditorRange = (range?: Range | null): void => {
    if (!range) {
        return;
    }
    const selection = window.getSelection();
    if (!selection) {
        return;
    }
    try {
        selection.removeAllRanges();
        selection.addRange(range);
    } catch (error) {
        logDebug(ACTION_DEBUG_PREFIX, "restoreEditorRange failed", error);
    }
};

interface WorkspaceDirEntry {
    isDir: boolean;
    isSymlink: boolean;
    name: string;
}

const normalizePathSeparators = (value: string): string => {
    return value.replace(/\\/g, "/");
};

const getPathBaseName = (value: string): string => {
    const normalized = normalizePathSeparators(value);
    const index = normalized.lastIndexOf("/");
    return index === -1 ? normalized : normalized.slice(index + 1);
};

const stripExtension = (fileName: string): string => {
    const index = fileName.lastIndexOf(".");
    return index > 0 ? fileName.slice(0, index) : fileName;
};

const normalizeAssetFileName = (fileName: string): string => {
    return fileName.replace(/-\d{14}-\w{7}(?=\.[^.]+$|$)/, "");
};

const isAbsolutePathLike = (value: string): boolean => {
    const trimmed = value.trim();
    if (!trimmed) {
        return false;
    }
    return (
        trimmed.startsWith("file://") ||
        trimmed.startsWith("/") ||
        trimmed.startsWith("\\\\") ||
        /^[A-Za-z]:[\\/]/.test(trimmed)
    );
};

const toFileUri = (value: string): string => {
    const trimmed = value.trim();
    if (!trimmed) {
        return "";
    }
    if (trimmed.startsWith("file://")) {
        return trimmed;
    }
    if (trimmed.startsWith("\\\\")) {
        const normalizedUncPath = trimmed.replace(/\\/g, "/").replace(/^\/+/, "");
        return `file://${encodeURI(normalizedUncPath)}`;
    }
    if (/^[A-Za-z]:[\\/]/.test(trimmed)) {
        const normalizedWindowsPath = trimmed.replace(/\\/g, "/");
        return `file:///${encodeURI(normalizedWindowsPath)}`;
    }
    const normalizedPath = trimmed.replace(/\\/g, "/");
    if (normalizedPath.startsWith("/")) {
        return `file://${encodeURI(normalizedPath)}`;
    }
    return `file://${encodeURI(normalizedPath)}`;
};

const stripAttachmentDescriptor = (value: string): string => {
    let current = value.trim();
    // Some bibliography exports append descriptor suffixes like ":PDF".
    for (let index = 0; index < 2; index += 1) {
        const match = current.match(/^(.*\.[A-Za-z0-9]{1,8})(:[^\/\\]+)$/);
        if (!match) {
            break;
        }
        current = match[1];
    }
    return current;
};

const escapeActionOpenInValue = (value: unknown): unknown => {
    if (typeof value === "string") {
        return value.split(SIYUAN_ACTION_OPEN).join(ESCAPED_ACTION_OPEN_TOKEN);
    }
    if (Array.isArray(value)) {
        return value.map((item) => escapeActionOpenInValue(item));
    }
    if (value && typeof value === "object") {
        const source = value as Record<string, unknown>;
        const target: Record<string, unknown> = {};
        Object.entries(source).forEach(([key, itemValue]) => {
            target[key] = escapeActionOpenInValue(itemValue);
        });
        return target;
    }
    return value;
};

const buildActionMarker = (index: number, kind: "START" | "END"): string => {
    return `${SIYUAN_ACTION_MARKER_PREFIX}${index}_${kind}__`;
};

const convertActionSyntaxToGoTemplate = (input: string): { output: string; hasAction: boolean; ok: boolean } => {
    let i = 0;
    let hasAction = false;
    let output = "";
    while (i < input.length) {
        if (!input.startsWith(SIYUAN_ACTION_OPEN, i)) {
            output += input[i];
            i += 1;
            continue;
        }
        hasAction = true;
        i += SIYUAN_ACTION_OPEN.length;
        output += "{{";
        let depth = 1;
        let body = "";
        let quote: "'" | "\"" | "`" | null = null;
        let escaped = false;
        while (i < input.length) {
            const ch = input[i];
            if (quote) {
                body += ch;
                if (quote !== "`") {
                    if (escaped) {
                        escaped = false;
                    } else if (ch === "\\") {
                        escaped = true;
                    } else if (ch === quote) {
                        quote = null;
                    }
                } else if (ch === "`") {
                    quote = null;
                }
                i += 1;
                continue;
            }

            if (ch === "\"" || ch === "'" || ch === "`") {
                quote = ch;
                body += ch;
                i += 1;
                continue;
            }
            if (ch === "{") {
                depth += 1;
                body += ch;
                i += 1;
                continue;
            }
            if (ch === "}") {
                depth -= 1;
                if (depth === 0) {
                    i += 1;
                    output += `${body}}}`;
                    break;
                }
                body += ch;
                i += 1;
                continue;
            }
            body += ch;
            i += 1;
        }
        if (depth !== 0) {
            return {
                output: input,
                hasAction,
                ok: false,
            };
        }
    }
    return {
        output,
        hasAction,
        ok: true,
    };
};

const extractRenderedActionLines = (rendered: string, count: number): string[] | null => {
    const values: string[] = [];
    let cursor = 0;
    for (let i = 0; i < count; i += 1) {
        const startMarker = buildActionMarker(i, "START");
        const endMarker = buildActionMarker(i, "END");
        const start = rendered.indexOf(startMarker, cursor);
        if (start === -1) {
            return null;
        }
        const contentStart = start + startMarker.length;
        const end = rendered.indexOf(endMarker, contentStart);
        if (end === -1) {
            return null;
        }
        values.push(rendered.slice(contentStart, end));
        cursor = end + endMarker.length;
    }
    return values;
};

export class CitationActions {
    constructor(
        private app: App,
        private store: CitationStore,
        private getSettings: () => CitationSettings,
        private isMobile: boolean,
    ) {}

    renderCitation(entry: CitationEntry, useAlternative = false, context?: CitationTemplateContext): string {
        const settings = this.getSettings();
        const variables = getTemplateVariables(entry, {
            syID: context?.syID || "",
            syAssetLink: context?.syAssetLink || "",
        });
        const template = useAlternative
            ? settings.alternativeMarkdownCitationTemplate
            : settings.markdownCitationTemplate;
        return renderTemplate(template, variables);
    }

    renderLiteratureTitle(entry: CitationEntry): string {
        const settings = this.getSettings();
        const variables = getTemplateVariables(entry);
        const rendered = renderTemplate(settings.literatureNoteTitleTemplate, variables);
        return sanitizeDocTitle(rendered) || entry.citekey;
    }

    async renderLiteratureContent(entry: CitationEntry, context?: CitationTemplateContext): Promise<string> {
        const settings = this.getSettings();
        const variables = getTemplateVariables(entry, {
            syID: context?.syID || "",
            syAssetLink: context?.syAssetLink || "",
        });
        // Keep all library-derived text untouched by second-pass .action{} execution.
        const escapedVariables = escapeActionOpenInValue(variables) as Record<string, unknown>;
        const firstPass = renderTemplate(settings.literatureNoteContentTemplate, escapedVariables);
        const secondPass = await this.renderSiYuanActionTemplates(firstPass);
        return secondPass.split(ESCAPED_ACTION_OPEN_TOKEN).join(SIYUAN_ACTION_OPEN);
    }

    async insertMarkdownCitation(citekey: string, useAlternative: boolean, context?: InsertContext): Promise<void> {
        logDebug(ACTION_DEBUG_PREFIX, "insertMarkdownCitation: start", {
            citekey,
            useAlternative,
        });
        const entry = this.store.get(citekey);
        if (!entry) {
            throw new CitationActionError("ENTRY_NOT_FOUND");
        }
        const target = resolveEditor(context?.editor);
        if (!target) {
            throw new CitationActionError("EDITOR_REQUIRED");
        }
        restoreEditorRange(context?.preservedRange);
        // Keep literature-note state in sync: selecting a citation should ensure
        // the corresponding literature note exists in configured target path.
        const noteResult = await this.openOrCreateLiteratureNote(entry, false);
        logDebug(ACTION_DEBUG_PREFIX, "insertMarkdownCitation: ensured literature note", {
            citekey,
            docId: noteResult.docId,
            created: noteResult.created,
        });
        const rendered = this.renderCitation(entry, useAlternative, {
            syID: noteResult.docId,
        });
        (target as unknown as { insert: (html: string, isBlock?: boolean, useProtyleRange?: boolean) => void })
            .insert(rendered, false, true);
        logDebug(ACTION_DEBUG_PREFIX, "insertMarkdownCitation: inserted", {
            citekey,
            rendered,
        });
    }

    async ensureLiteratureNote(citekey: string): Promise<OpenOrCreateResult> {
        const entry = this.store.get(citekey);
        if (!entry) {
            throw new CitationActionError("ENTRY_NOT_FOUND");
        }
        logDebug(NOTE_DEBUG_PREFIX, "ensureLiteratureNote", { citekey });
        return this.openOrCreateLiteratureNote(entry, false);
    }

    async insertLiteratureNoteContent(citekey: string, context?: InsertContext): Promise<void> {
        logDebug(ACTION_DEBUG_PREFIX, "insertLiteratureNoteContent: start", { citekey });
        const entry = this.store.get(citekey);
        if (!entry) {
            throw new CitationActionError("ENTRY_NOT_FOUND");
        }
        const target = resolveEditor(context?.editor);
        if (!target) {
            throw new CitationActionError("EDITOR_REQUIRED");
        }
        restoreEditorRange(context?.preservedRange);
        const noteResult = await this.openOrCreateLiteratureNote(entry, false);
        const content = await this.renderLiteratureContent(entry, {
            syID: noteResult.docId,
        });
        (target as unknown as { insert: (html: string, isBlock?: boolean, useProtyleRange?: boolean) => void })
            .insert(content, false, true);
        logDebug(ACTION_DEBUG_PREFIX, "insertLiteratureNoteContent: inserted", {
            citekey,
            contentLength: content.length,
            syID: noteResult.docId,
        });
    }

    async insertLiteratureNoteLink(citekey: string, context?: InsertContext): Promise<void> {
        logDebug(ACTION_DEBUG_PREFIX, "insertLiteratureNoteLink: start", { citekey });
        const entry = this.store.get(citekey);
        if (!entry) {
            throw new CitationActionError("ENTRY_NOT_FOUND");
        }
        const result = await this.openOrCreateLiteratureNote(entry, false);
        const target = resolveEditor(context?.editor);
        if (!target) {
            throw new CitationActionError("EDITOR_REQUIRED");
        }
        restoreEditorRange(context?.preservedRange);
        const linkText = `((${result.docId} "${quoteText(result.title)}"))`;
        (target as unknown as { insert: (html: string, isBlock?: boolean, useProtyleRange?: boolean) => void })
            .insert(linkText, false, true);
        logDebug(ACTION_DEBUG_PREFIX, "insertLiteratureNoteLink: inserted", {
            citekey,
            docId: result.docId,
            created: result.created,
            linkText,
        });
    }

    async openLiteratureNote(citekey: string): Promise<void> {
        const entry = this.store.get(citekey);
        if (!entry) {
            throw new CitationActionError("ENTRY_NOT_FOUND");
        }
        await this.openOrCreateLiteratureNote(entry, true);
    }

    private async openOrCreateLiteratureNote(entry: CitationEntry, openAfter: boolean): Promise<OpenOrCreateResult> {
        const settings = this.getSettings();
        const title = this.renderLiteratureTitle(entry);
        const notebooks = await lsNotebooks();
        const notebookList: NotebookMeta[] = notebooks?.notebooks || [];
        logDebug(NOTE_DEBUG_PREFIX, "Start openOrCreate", {
            citekey: entry.citekey,
            openAfter,
            literatureNotePath: settings.literatureNotePath,
            notebookCount: notebookList.length,
        });
        const target = this.resolveLiteratureNoteTarget(settings.literatureNotePath, notebookList);
        const notePath = normalizeDocPath(target.folderPath, title);
        logDebug(NOTE_DEBUG_PREFIX, "Resolved target", {
            notebookId: target.notebookId,
            folderPath: target.folderPath,
            notePath,
            renderedTitle: title,
        });

        // Path is deterministic for this entry/title template; check by target path first.
        const existingByPath = await this.findDocByPath(target, notePath);
        if (existingByPath) {
            logDebug(NOTE_DEBUG_PREFIX, "Found existing note by path", {
                notePath,
                docId: existingByPath.id,
            });
            if (openAfter) {
                await this.openDoc(existingByPath.id);
            }
            return { docId: existingByPath.id, title, created: false };
        }

        // Fallback compatibility search by title scoped to notebook/folder.
        const existing = await this.findDocByTitle(title, target);
        if (existing) {
            logDebug(NOTE_DEBUG_PREFIX, "Found existing note by title", {
                title,
                docId: existing.id,
            });
            if (openAfter) {
                await this.openDoc(existing.id);
            }
            return { docId: existing.id, title, created: false };
        }

        const syAssetLinks = await this.resolveSyAssetLinks(entry);
        const content = await this.renderLiteratureContent(entry, {
            syAssetLink: syAssetLinks,
        });
        logDebug(NOTE_DEBUG_PREFIX, "Creating new note", {
            notebookId: target.notebookId,
            notePath,
            syAssetLink: syAssetLinks,
            contentLength: content.length,
        });
        const createdDocId = await createDocWithMd(target.notebookId, notePath, content);
        let docId = createdDocId;
        logDebug(NOTE_DEBUG_PREFIX, "createDocWithMd response", {
            createdDocId,
        });

        // Some kernel responses may yield null on errors/collisions; verify by path.
        if (!docId) {
            const createdOrExisting = await this.findDocByPath(target, notePath);
            if (createdOrExisting?.id) {
                docId = createdOrExisting.id;
                logDebug(NOTE_DEBUG_PREFIX, "Recovered doc id by path after create", {
                    docId,
                });
            }
        }
        if (!docId) {
            logError(NOTE_DEBUG_PREFIX, "Failed to create note", {
                notebookId: target.notebookId,
                notePath,
                title,
            });
            throw new CitationActionError("LITERATURE_NOTE_CREATE_FAILED");
        }
        const contentWithSyID = await this.renderLiteratureContent(entry, {
            syID: docId,
            syAssetLink: syAssetLinks,
        });
        await this.replaceDocumentContent(docId, contentWithSyID);

        if (openAfter) {
            await this.openDoc(docId);
        }
        logDebug(NOTE_DEBUG_PREFIX, "Created new note successfully", {
            docId,
            notePath,
        });
        return { docId, title, created: true };
    }

    private async openDoc(docId: string): Promise<void> {
        if (this.isMobile) {
            openMobileFileById(this.app, docId);
            return;
        }
        await openTab({
            app: this.app,
            doc: { id: docId },
        });
    }

    private resolveLiteratureNoteTarget(pathSetting: string, notebooks: NotebookMeta[]): LiteratureNoteTarget {
        const openedNotebook = notebooks.find((item) => !item.closed) || notebooks[0];
        if (!openedNotebook) {
            throw new CitationActionError("NOTEBOOK_REQUIRED");
        }

        const raw = (pathSetting || "").trim();
        logDebug(NOTE_DEBUG_PREFIX, "Resolve literature note path", {
            raw,
            openedNotebook: {
                id: openedNotebook.id,
                name: openedNotebook.name,
            },
        });
        if (!raw) {
            return {
                notebookId: openedNotebook.id,
                folderPath: "",
            };
        }

        const delimiter = raw.indexOf(":");
        if (delimiter > 0) {
            const notebookToken = raw.slice(0, delimiter).trim();
            const folderPart = raw.slice(delimiter + 1).trim();
            const notebook = findNotebook(notebooks, notebookToken);
            if (!notebook) {
                logError(NOTE_DEBUG_PREFIX, "Notebook token not found", {
                    notebookToken,
                    availableNotebooks: notebooks.map((item) => ({
                        id: item.id,
                        name: item.name,
                        closed: item.closed,
                    })),
                });
                throw new CitationActionError("LITERATURE_NOTE_PATH_INVALID");
            }
            return {
                notebookId: notebook.id,
                folderPath: normalizeFolderPath(folderPart),
            };
        }

        const notebookOnly = findNotebook(notebooks, raw);
        if (notebookOnly) {
            return {
                notebookId: notebookOnly.id,
                folderPath: "",
            };
        }

        return {
            notebookId: openedNotebook.id,
            folderPath: normalizeFolderPath(raw),
        };
    }

    private async replaceDocumentContent(docId: string, markdown: string): Promise<void> {
        try {
            const childBlocks = await getChildBlocks(docId as BlockId);
            const children = childBlocks || [];

            if (!markdown.trim()) {
                for (const child of children) {
                    if (child?.id) {
                        await deleteBlock(child.id);
                    }
                }
                return;
            }

            // Remove all existing blocks so no default empty paragraph remains, then insert
            // content at the very beginning (single block from our markdown).
            for (const child of children) {
                if (child?.id) {
                    await deleteBlock(child.id);
                }
            }
            await prependBlock("markdown", markdown.trim(), docId);
        } catch (error) {
            logWarn(NOTE_DEBUG_PREFIX, "Failed to rewrite document content with syID", {
                docId,
                error,
            });
        }
    }

    private async renderSiYuanActionTemplates(content: string): Promise<string> {
        if (!content || !content.includes(SIYUAN_ACTION_OPEN)) {
            return content;
        }
        const lines = content.split("\n");
        const actionLineIndexes = lines
            .map((line, index) => (SIYUAN_ACTION_LINE_REGEX.test(line) ? index : -1))
            .filter((index) => index !== -1);
        if (actionLineIndexes.length === 0) {
            return content;
        }

        const actionLines = actionLineIndexes.map((lineIndex, seq) => {
            const line = lines[lineIndex];
            return `${buildActionMarker(seq, "START")}${line}${buildActionMarker(seq, "END")}`;
        });
        const actionBundle = actionLines.join("\n");
        const converted = convertActionSyntaxToGoTemplate(actionBundle);
        if (!converted.ok) {
            logWarn(NOTE_DEBUG_PREFIX, "Skip second-pass SiYuan template rendering: invalid .action{} syntax");
            return content;
        }
        if (!converted.hasAction) {
            return content;
        }

        let renderedBundle = "";
        try {
            const rendered = await renderSprig(converted.output);
            if (typeof rendered !== "string") {
                logWarn(NOTE_DEBUG_PREFIX, "Skip second-pass SiYuan template rendering: unexpected renderSprig payload");
                return content;
            }
            renderedBundle = rendered;
        } catch (error) {
            logWarn(NOTE_DEBUG_PREFIX, "Skip second-pass SiYuan template rendering: renderSprig failed", error);
            return content;
        }

        const renderedLines = extractRenderedActionLines(renderedBundle, actionLineIndexes.length);
        if (!renderedLines) {
            logWarn(NOTE_DEBUG_PREFIX, "Skip second-pass SiYuan template rendering: marker extraction failed");
            return content;
        }

        const outputLines = [...lines];
        actionLineIndexes.forEach((lineIndex, seq) => {
            outputLines[lineIndex] = renderedLines[seq];
        });
        return outputLines.join("\n");
    }

    private getEntryFileReferences(entry: CitationEntry): string[] {
        const raw = (entry.raw && typeof entry.raw === "object")
            ? (entry.raw as Record<string, unknown>)
            : {};
        const rawFields = (raw.fields && typeof raw.fields === "object")
            ? (raw.fields as Record<string, unknown>)
            : {};

        const candidates: unknown[] = [
            entry.files,
            entry.file,
            raw.files,
            raw.file,
            rawFields.files,
            rawFields.file,
        ];

        const references: string[] = [];
        const pushCandidate = (candidate: unknown): void => {
            if (typeof candidate === "string" && candidate.trim() !== "") {
                this.extractFileCandidates(candidate)
                    .forEach((item) => references.push(item));
                return;
            }
            if (Array.isArray(candidate)) {
                for (const item of candidate) {
                    pushCandidate(item);
                }
            }
        };

        candidates.forEach((candidate) => pushCandidate(candidate));
        return Array.from(new Set(references));
    }

    private extractFileCandidates(reference: string): string[] {
        if (!reference.trim()) {
            return [];
        }
        const items = reference
            .replace(/\r\n/g, "\n")
            .replace(/\r/g, "\n")
            .split(/[;\n]/g)
            .map((item) => item.trim())
            .filter(Boolean);
        return items
            .map((item) => {
                let value = item.trim();
                if ((value.startsWith("{") && value.endsWith("}")) || (value.startsWith("\"") && value.endsWith("\""))) {
                    value = value.slice(1, -1).trim();
                }
                value = value.replace(/^'+|'+$/g, "");
                return stripAttachmentDescriptor(value);
            })
            .filter(Boolean);
    }

    private normalizeReadDirEntries(payload: unknown): WorkspaceDirEntry[] {
        const list = Array.isArray(payload)
            ? payload
            : (payload && typeof payload === "object" && Array.isArray((payload as Record<string, unknown>).data))
                ? ((payload as Record<string, unknown>).data as unknown[])
                : [];
        return list
            .map((item) => {
                const data = item as Record<string, unknown>;
                const name = typeof data.name === "string" ? data.name : "";
                if (!name) {
                    return null;
                }
                return {
                    isDir: Boolean(data.isDir),
                    isSymlink: Boolean(data.isSymlink),
                    name,
                } satisfies WorkspaceDirEntry;
            })
            .filter((item): item is WorkspaceDirEntry => item !== null);
    }

    private async listWorkspaceAssetPaths(root: string): Promise<string[]> {
        const stack: string[] = [root];
        const files: string[] = [];
        while (stack.length > 0) {
            const current = stack.pop() as string;
            let response: unknown;
            try {
                response = await readDir(current);
            } catch (error) {
                logDebug(NOTE_DEBUG_PREFIX, "readDir failed during asset scan", {
                    current,
                    error,
                });
                continue;
            }
            const entries = this.normalizeReadDirEntries(response);
            for (const entry of entries) {
                if (!entry.name || entry.name === "." || entry.name === "..") {
                    continue;
                }
                const childPath = `${current.replace(/\/+$/g, "")}/${entry.name}`;
                if (entry.isDir && !entry.isSymlink) {
                    stack.push(childPath);
                    continue;
                }
                if (entry.isDir) {
                    continue;
                }
                const normalizedAssetPath = childPath.replace(/^\/data\//, "");
                if (normalizedAssetPath.startsWith("assets/")) {
                    files.push(normalizedAssetPath);
                }
            }
        }
        return files;
    }

    private async findWorkspaceAssetByName(fileReference: string): Promise<string> {
        const requestedNameRaw = getPathBaseName(fileReference.trim());
        const requestedName = normalizeAssetFileName(requestedNameRaw).trim();
        if (!requestedName) {
            return "";
        }
        const requestedNameLower = requestedName.toLowerCase();
        const requestedStemLower = stripExtension(requestedName).toLowerCase();
        const paths = await this.listWorkspaceAssetPaths("/data/assets");
        const matches = paths.filter((assetPath) => {
            const assetName = normalizeAssetFileName(getPathBaseName(assetPath)).trim();
            if (!assetName) {
                return false;
            }
            const assetNameLower = assetName.toLowerCase();
            const assetStemLower = stripExtension(assetName).toLowerCase();
            return (
                assetNameLower === requestedNameLower ||
                assetStemLower === requestedStemLower ||
                assetNameLower === requestedStemLower ||
                assetStemLower === requestedNameLower
            );
        });
        matches.sort((left, right) => {
            if (left.length !== right.length) {
                return left.length - right.length;
            }
            return left.localeCompare(right);
        });
        return matches[0] || "";
    }

    private async resolveSyAssetLinks(entry: CitationEntry): Promise<string[]> {
        const fileCandidates = this.getEntryFileReferences(entry);
        const resolvedLinks: string[] = [];
        for (const candidate of fileCandidates) {
            if (isAbsolutePathLike(candidate)) {
                const absoluteLink = toFileUri(candidate);
                logDebug(NOTE_DEBUG_PREFIX, "syAssetLink resolved from absolute file path", {
                    citekey: entry.citekey,
                    candidate,
                    absoluteLink,
                });
                if (absoluteLink && !resolvedLinks.includes(absoluteLink)) {
                    resolvedLinks.push(absoluteLink);
                }
                continue;
            }
            const resolvedAssetPath = await this.findWorkspaceAssetByName(candidate);
            if (resolvedAssetPath && !resolvedLinks.includes(resolvedAssetPath)) {
                resolvedLinks.push(resolvedAssetPath);
            }
        }

        if (resolvedLinks.length > 0) {
            logDebug(NOTE_DEBUG_PREFIX, "syAssetLink resolved from entry attachments", {
                citekey: entry.citekey,
                fileCandidates,
                resolvedLinks,
            });
            return resolvedLinks;
        }

        const fallbackAssetPath = await this.findWorkspaceAssetByName(entry.citekey);
        logDebug(NOTE_DEBUG_PREFIX, "syAssetLink fallback from workspace assets", {
            citekey: entry.citekey,
            fallbackAssetPath,
        });
        return fallbackAssetPath ? [fallbackAssetPath] : [];
    }

    private async findDocByTitle(title: string, target: LiteratureNoteTarget): Promise<{ id: string } | null> {
        const escapedTitle = escapeSql(title);
        const escapedFolder = escapeSql(target.folderPath);
        const escapedNotebook = escapeSql(target.notebookId);
        const folderClause = escapedFolder
            ? ` and hpath like '/${escapedFolder}/%'`
            : "";
        const query = `select id from blocks where type = 'd' and box = '${escapedNotebook}' and content = '${escapedTitle}'${folderClause} order by updated desc limit 1`;
        const rows = await sql(query);
        logDebug(NOTE_DEBUG_PREFIX, "findDocByTitle", {
            title,
            notebookId: target.notebookId,
            folderPath: target.folderPath,
            rowCount: rows?.length || 0,
        });
        if (!rows || rows.length === 0) {
            return null;
        }
        return rows[0];
    }

    private async findDocByPath(target: LiteratureNoteTarget, notePath: string): Promise<{ id: string } | null> {
        const ids = await getIDsByHPath(target.notebookId, notePath);
        logDebug(NOTE_DEBUG_PREFIX, "findDocByPath", {
            notebookId: target.notebookId,
            notePath,
            ids,
        });
        if (!ids || ids.length === 0) {
            return null;
        }
        return { id: ids[0] };
    }
}
