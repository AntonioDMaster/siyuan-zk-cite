import { CitationAuthor, CitationEntry } from "./types";

interface CslDate {
    "date-parts"?: number[][];
}

interface CslEntry {
    id?: string;
    type?: string;
    abstract?: string;
    author?: CitationAuthor[];
    DOI?: string;
    doi?: string;
    file?: string | string[];
    page?: string;
    publisher?: string;
    title?: string;
    URL?: string;
    url?: string;
    note?: string;
    issued?: CslDate;
    "container-title"?: string;
    "container-title-short"?: string;
    "event-place"?: string;
    "publisher-place"?: string;
    "title-short"?: string;
    "zotero-select-uri"?: string;
    zoteroSelectURI?: string;
    "zotero_select_uri"?: string;
    uri?: string | string[];
}

const toAuthorString = (authors?: CitationAuthor[]): string => {
    if (!authors || authors.length === 0) {
        return "";
    }
    return authors
        .map((author) => {
            if (author.literal) {
                return author.literal;
            }
            const parts = [author.given, author.family].filter(Boolean);
            return parts.join(" ").trim();
        })
        .filter(Boolean)
        .join(", ");
};

const toYear = (issued?: CslDate): string => {
    const year = issued?.["date-parts"]?.[0]?.[0];
    if (!year) {
        return "";
    }
    return String(year);
};

export const parseCslJsonEntries = (databaseRaw: string): CitationEntry[] => {
    const parsed = JSON.parse(databaseRaw) as CslEntry[];
    if (!Array.isArray(parsed)) {
        throw new Error("CSL JSON root must be an array.");
    }

    return parsed
        .filter((entry) => typeof entry.id === "string" && entry.id.trim() !== "")
        .map((entry) => {
            const citekey = (entry.id || "").trim();
            const zoteroSelectURI = entry["zotero-select-uri"] || entry.zoteroSelectURI || entry["zotero_select_uri"] ||
                (Array.isArray(entry.uri) ? String(entry.uri[0] || "") : (entry.uri || ""));
            return {
                id: citekey,
                citekey,
                type: entry.type,
                abstract: entry.abstract,
                author: entry.author,
                authorString: toAuthorString(entry.author),
                containerTitle: entry["container-title"],
                containerTitleShort: entry["container-title-short"],
                DOI: entry.DOI || entry.doi,
                eventPlace: entry["event-place"],
                file: Array.isArray(entry.file) ? String(entry.file[0] || "") : entry.file,
                note: entry.note,
                page: entry.page,
                publisher: entry.publisher,
                publisherPlace: entry["publisher-place"],
                title: entry.title,
                titleShort: entry["title-short"],
                URL: entry.URL || entry.url,
                year: toYear(entry.issued),
                zoteroSelectURI,
                raw: entry,
            } satisfies CitationEntry;
        });
};
