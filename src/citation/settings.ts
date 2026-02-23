import { CitationSettings, DEFAULT_CITATION_SETTINGS } from "./types";

export const CITATION_SETTINGS_STORAGE = "citation-settings.json";

const normalizePathInput = (value: string): string => {
    const trimmed = value.trim();
    const quoted =
        (trimmed.startsWith("\"") && trimmed.endsWith("\"")) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"));
    let raw = quoted ? trimmed.slice(1, -1).trim() : trimmed;
    if (raw.startsWith("file://")) {
        raw = raw.slice("file://".length);
    }
    try {
        raw = decodeURIComponent(raw);
    } catch (error) {
        // Keep raw value if decode fails.
    }
    return raw.replace(/\\/g, "/");
};

export const normalizeCitationSettings = (input: Partial<CitationSettings> | null | undefined): CitationSettings => {
    const legacyInput = (input || {}) as Partial<CitationSettings> & { literatureNoteFolder?: string };
    const migratedLiteraturePath = legacyInput.literatureNotePath || legacyInput.literatureNoteFolder || "";
    const merged = {
        ...DEFAULT_CITATION_SETTINGS,
        ...legacyInput,
        literatureNotePath: migratedLiteraturePath || DEFAULT_CITATION_SETTINGS.literatureNotePath,
    };
    return {
        citationExportPath: normalizePathInput(String(merged.citationExportPath || "")),
        citationExportFormat: merged.citationExportFormat === "biblatex" ? "biblatex" : "csl-json",
        literatureNoteTitleTemplate: String(merged.literatureNoteTitleTemplate || DEFAULT_CITATION_SETTINGS.literatureNoteTitleTemplate),
        literatureNotePath: normalizePathInput(String(merged.literatureNotePath || DEFAULT_CITATION_SETTINGS.literatureNotePath)),
        literatureNoteContentTemplate: String(merged.literatureNoteContentTemplate || DEFAULT_CITATION_SETTINGS.literatureNoteContentTemplate),
        markdownCitationTemplate: String(merged.markdownCitationTemplate || DEFAULT_CITATION_SETTINGS.markdownCitationTemplate),
        alternativeMarkdownCitationTemplate: String(merged.alternativeMarkdownCitationTemplate || DEFAULT_CITATION_SETTINGS.alternativeMarkdownCitationTemplate),
        debugMessages: Boolean(merged.debugMessages),
    };
};
