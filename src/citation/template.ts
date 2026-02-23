import { CitationEntry } from "./types";

const TEMPLATE_TOKEN_REGEX = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

const asRecord = (value: unknown): Record<string, unknown> => {
    if (!value || typeof value !== "object") {
        return {};
    }
    return value as Record<string, unknown>;
};

const hasOwnKey = (source: Record<string, unknown>, key: string): boolean => {
    return Object.prototype.hasOwnProperty.call(source, key);
};

const tryGetProperty = (source: Record<string, unknown>, segment: string): unknown => {
    if (hasOwnKey(source, segment)) {
        return source[segment];
    }
    const lower = segment.toLowerCase();
    const matchedKey = Object.keys(source).find((key) => key.toLowerCase() === lower);
    return matchedKey ? source[matchedKey] : undefined;
};

const toTemplateString = (value: unknown): string => {
    if (typeof value === "string") {
        return value;
    }
    if (typeof value === "number" || typeof value === "boolean") {
        return String(value);
    }
    if (Array.isArray(value)) {
        for (const item of value) {
            const resolved = toTemplateString(item);
            if (resolved !== "") {
                return resolved;
            }
        }
        return "";
    }
    return "";
};

const pickFirstValue = (...candidates: unknown[]): string => {
    for (const candidate of candidates) {
        const resolved = toTemplateString(candidate);
        if (resolved !== "") {
            return resolved;
        }
    }
    return "";
};

const toCamelCaseKey = (key: string): string => {
    return key.replace(/[-_]+([a-zA-Z0-9])/g, (_match, char: string) => char.toUpperCase());
};

const addSourceRecord = (
    target: Record<string, unknown>,
    source: Record<string, unknown>,
): void => {
    Object.entries(source).forEach(([key, value]) => {
        if (value === undefined || value === null || value === "") {
            return;
        }
        if (!hasOwnKey(target, key)) {
            target[key] = value;
        }
        const camelKey = toCamelCaseKey(key);
        if (camelKey && !hasOwnKey(target, camelKey)) {
            target[camelKey] = value;
        }
    });
};

const getNestedValue = (source: unknown, keyPath: string): unknown => {
    const segments = keyPath.split(".");
    let current: unknown = source;
    for (const segment of segments) {
        if (Array.isArray(current) && /^\d+$/.test(segment)) {
            const index = Number(segment);
            current = current[index];
            continue;
        }
        if (!current || typeof current !== "object") {
            return "";
        }
        const value = tryGetProperty(current as Record<string, unknown>, segment);
        if (value === undefined) {
            return "";
        }
        current = value;
    }
    return current ?? "";
};

const resolveSyAssetLinkIndex = (source: Record<string, unknown>, token: string): string | null => {
    const match = token.match(/^syAssetLink\.(\d+)$/i);
    if (!match) {
        return null;
    }
    const index = Number(match[1]);
    if (!Number.isInteger(index) || index < 0) {
        return "";
    }

    const rootValue = tryGetProperty(source, "syAssetLink");
    if (Array.isArray(rootValue)) {
        return toTemplateString(rootValue[index]);
    }
    if (typeof rootValue === "string") {
        // Backward compatibility: if legacy single-string value is provided,
        // keep index 0 working and leave other indexes empty.
        return index === 0 ? rootValue : "";
    }
    return "";
};

export const getTemplateVariables = (
    entry: CitationEntry,
    extraVariables?: Record<string, unknown>,
): Record<string, unknown> => {
    const extra = { ...(extraVariables || {}) };
    const rawSyAssetLink = extra.syAssetLink;
    delete extra.syAssetLink;

    const syAssetLinkList = (
        Array.isArray(rawSyAssetLink)
            ? rawSyAssetLink
            : (typeof rawSyAssetLink === "string" ? [rawSyAssetLink] : [])
    )
        .map((item) => String(item || "").trim())
        .filter(Boolean);

    const raw = asRecord(entry.raw);
    const rawFields = asRecord(raw.fields);
    const issuedYear = getNestedValue(raw, "issued.date-parts.0.0");
    const id = pickFirstValue(entry.id, raw.id, raw.key, entry.citekey);
    const type = pickFirstValue(entry.type, raw.type, rawFields.type);
    const doi = pickFirstValue(entry.DOI, raw.DOI, raw.doi, rawFields.DOI, rawFields.doi);
    const url = pickFirstValue(entry.URL, raw.URL, raw.url, rawFields.URL, rawFields.url);
    const abstract = pickFirstValue(entry.abstract, raw.abstract, rawFields.abstract);
    const authorString = pickFirstValue(entry.authorString, raw.authorString, rawFields.authorString);
    const defaultZoteroSelectURI = entry.citekey ? `zotero://select/items/@${entry.citekey}` : "";
    const zoteroSelectURI = pickFirstValue(
        entry.zoteroSelectURI,
        raw.zoteroSelectURI,
        raw["zotero-select-uri"],
        raw.zotero_select_uri,
        raw.uri,
        rawFields.zoteroSelectURI,
        rawFields["zotero-select-uri"],
        rawFields.zotero_select_uri,
        rawFields.zoteroselecturi,
        defaultZoteroSelectURI,
    );
    const containerTitle = pickFirstValue(
        entry.containerTitle,
        raw["container-title"],
        raw.containerTitle,
        raw.journal,
        raw.journaltitle,
        raw.booktitle,
        rawFields["container-title"],
        rawFields.journal,
        rawFields.journaltitle,
        rawFields.booktitle,
    );
    const containerTitleShort = pickFirstValue(
        entry.containerTitleShort,
        raw["container-title-short"],
        raw.containerTitleShort,
        raw.shortjournal,
        rawFields.shortjournal,
    );
    const eprint = pickFirstValue(entry.eprint, raw.eprint, rawFields.eprint);
    const eprinttype = pickFirstValue(entry.eprinttype, raw.eprinttype, rawFields.eprinttype);
    const event = pickFirstValue(entry.event, raw.event, raw.eventtitle, rawFields.eventtitle);
    const publisherPlace = pickFirstValue(
        entry.publisherPlace,
        raw["publisher-place"],
        raw.publisherPlace,
        raw.location,
        rawFields["publisher-place"],
        rawFields.location,
    );
    const titleShort = pickFirstValue(entry.titleShort, raw["title-short"], raw.titleShort, raw.shorttitle, rawFields.shorttitle);
    const year = pickFirstValue(entry.year, raw.year, issuedYear, entry.issued, raw.issued, raw.date, rawFields.year, rawFields.date);
    const issued = pickFirstValue(entry.issued, raw.issued, raw.date, rawFields.date);
    const issuedDate = pickFirstValue(entry.issuedDate, issued);
    const page = pickFirstValue(entry.page, raw.page, raw.pages, rawFields.page, rawFields.pages);
    const note = pickFirstValue(entry.note, raw.note, rawFields.note);
    const eventPlace = pickFirstValue(entry.eventPlace, raw["event-place"], raw.eventPlace, raw.venue, rawFields.venue);
    const publisher = pickFirstValue(entry.publisher, raw.publisher, rawFields.publisher);
    const title = pickFirstValue(entry.title, raw.title, rawFields.title);
    const file = pickFirstValue(entry.file, raw.file, rawFields.file);
    const files = (Array.isArray(entry.files) && entry.files.length > 0)
        ? entry.files
        : (Array.isArray(raw.files) ? raw.files : (Array.isArray(rawFields.files) ? rawFields.files : []));

    const templateEntry: Record<string, unknown> = {
        id: id || entry.citekey,
        citekey: entry.citekey,
        type,
        abstract,
        author: entry.author || raw.author || "",
        authorString,
        containerTitle,
        containerTitleShort,
        DOI: doi,
        eprint,
        eprinttype,
        event,
        eventPlace,
        file,
        files,
        issued,
        issuedDate,
        note,
        page,
        publisher,
        publisherPlace,
        title,
        titleShort,
        URL: url,
        year,
        zoteroSelectURI,
    };
    addSourceRecord(templateEntry, raw);
    addSourceRecord(templateEntry, rawFields);
    templateEntry.raw = raw;
    templateEntry.fields = rawFields;
    templateEntry.doi = doi;
    templateEntry.url = url;
    templateEntry.zotero_select_uri = zoteroSelectURI;
    templateEntry.zoteroSelectUri = zoteroSelectURI;

    return {
        citekey: entry.citekey,
        syID: "",
        // Keep `{{syAssetLink}}` backward-compatible (first value),
        // and enable `{{syAssetLink.0}}`, `{{syAssetLink.1}}`, etc.
        syAssetLink: syAssetLinkList,
        abstract,
        authorString,
        containerTitle,
        DOI: doi,
        eprint,
        eprinttype,
        eventPlace,
        note,
        page,
        publisher,
        publisherPlace,
        title,
        titleShort,
        URL: url,
        year,
        zoteroSelectURI,
        // Aliases: support lowercase variable usage in user templates.
        doi,
        url,
        zotero_select_uri: zoteroSelectURI,
        zoteroSelectUri: zoteroSelectURI,
        entry: templateEntry,
        ...extra,
    };
};

export const renderTemplate = (template: string, variables: Record<string, unknown>): string => {
    return template.replace(TEMPLATE_TOKEN_REGEX, (_, token: string) => {
        const syAssetIndexed = resolveSyAssetLinkIndex(variables, token);
        if (syAssetIndexed !== null) {
            return syAssetIndexed;
        }
        const value = getNestedValue(variables, token);
        return toTemplateString(value);
    });
};

export const sanitizeDocTitle = (value: string): string => {
    return value
        .replace(/[\\/:*?"<>|]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
};

export const normalizeDocPath = (folder: string, title: string): string => {
    const cleanFolder = folder
        .split("/")
        .map((segment) => sanitizeDocTitle(segment))
        .filter(Boolean)
        .join("/");
    const cleanTitle = sanitizeDocTitle(title);
    if (!cleanFolder) {
        return `/${cleanTitle}`;
    }
    return `/${cleanFolder}/${cleanTitle}`;
};
