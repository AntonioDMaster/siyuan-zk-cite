import { getFileText } from "@/api";
import { logDebug } from "@/logger";
import { parseBibLatexEntries } from "./parse-bib";
import { parseCslJsonEntries } from "./parse-csl";
import { CitationDatabaseType, CitationEntry } from "./types";

const dedupe = (items: string[]): string[] => {
    return Array.from(new Set(items.filter(Boolean)));
};

const WINDOWS_DRIVE_ABSOLUTE_RE = /^[A-Za-z]:\//;

const isAbsolutePath = (path: string): boolean => {
    return path.startsWith("/") || WINDOWS_DRIVE_ABSOLUTE_RE.test(path);
};

const buildCandidatePaths = (path: string, pluginName?: string): string[] => {
    const raw = path.trim().replace(/\\/g, "/");
    const isAbsolute = isAbsolutePath(raw);
    const noLeadingSlash = raw.replace(/^\/+/, "");
    const candidates: string[] = [];

    // Rule 1: absolute paths are treated as global paths.
    // Supports Unix-style (/tmp/x.bib), Windows drive-letter (C:/tmp/x.bib),
    // and UNC paths (//server/share/x.bib).
    if (isAbsolute) {
        candidates.push(raw);

        // Rule 2: allow mapping global absolute paths that include /data/ segment.
        const dataIndex = raw.indexOf("/data/");
        if (dataIndex > 0) {
            candidates.push(raw.slice(dataIndex));
        }

        // Rule 3: allow mapping absolute plugin paths to /data/plugins/<plugin>/...
        if (pluginName) {
            const marker = `/plugins/${pluginName}/`;
            const markerIndex = raw.indexOf(marker);
            if (markerIndex !== -1) {
                candidates.push(`/data${raw.slice(markerIndex)}`);
            }
        }
    } else {
        // Relative paths are only allowed under workspace data directory.
        if (noLeadingSlash.startsWith("data/")) {
            candidates.push(`/${noLeadingSlash}`);
        } else {
            candidates.push(`/data/${noLeadingSlash}`);
        }
        if (pluginName) {
            candidates.push(`/data/plugins/${pluginName}/${noLeadingSlash}`);
        }
    }
    return dedupe(candidates);
};

const isKernelErrorJson = (content: string): { code: number; msg: string } | null => {
    const text = content.trim();
    if (!text.startsWith("{") || !text.endsWith("}")) {
        return null;
    }
    try {
        const parsed = JSON.parse(text) as { code?: number; msg?: string };
        if (typeof parsed?.code === "number" && parsed.code !== 0) {
            return {
                code: parsed.code,
                msg: parsed.msg || "",
            };
        }
    } catch (error) {
        return null;
    }
    return null;
};

const readText = async (path: string, pluginName?: string): Promise<string> => {
    const candidates = buildCandidatePaths(path, pluginName);
    logDebug("siyuan-zk-cite: bibliography path candidates", candidates);
    let lastError: Error | null = null;

    for (const candidate of candidates) {
        try {
            const content = await getFileText(candidate);
            const kernelError = isKernelErrorJson(content);
            if (kernelError) {
                lastError = new Error(`Unable to read bibliography file (${kernelError.code}): ${kernelError.msg}`);
                continue;
            }
            return content;
        } catch (error) {
            lastError = error as Error;
        }
    }

    throw lastError || new Error(`Unable to read bibliography file: ${path}`);
};

export const loadBibliographyEntries = async (
    path: string,
    format: CitationDatabaseType,
    pluginName?: string,
): Promise<CitationEntry[]> => {
    if (!path || !path.trim()) {
        return [];
    }
    const raw = await readText(path.trim(), pluginName);
    if (format === "csl-json") {
        return parseCslJsonEntries(raw);
    }
    return parseBibLatexEntries(raw);
};
