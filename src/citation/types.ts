export type CitationDatabaseType = "csl-json" | "biblatex";

export interface CitationAuthor {
    given?: string;
    family?: string;
    literal?: string;
}

export interface CitationEntry {
    id?: string;
    citekey: string;
    type?: string;
    abstract?: string;
    author?: CitationAuthor[];
    authorString?: string;
    containerTitle?: string;
    containerTitleShort?: string;
    DOI?: string;
    eprint?: string;
    eprinttype?: string;
    event?: string;
    eventPlace?: string;
    file?: string;
    files?: string[];
    issued?: string;
    issuedDate?: string;
    note?: string;
    page?: string;
    publisher?: string;
    publisherPlace?: string;
    title?: string;
    titleShort?: string;
    URL?: string;
    year?: string;
    zoteroSelectURI?: string;
    raw?: unknown;
}

export interface CitationLibrary {
    entries: Record<string, CitationEntry>;
}

export interface CitationSettings {
    citationExportPath: string;
    citationExportFormat: CitationDatabaseType;
    literatureNoteTitleTemplate: string;
    literatureNotePath: string;
    literatureNoteContentTemplate: string;
    markdownCitationTemplate: string;
    alternativeMarkdownCitationTemplate: string;
    debugMessages: boolean;
}

export const TEMPLATE_VARIABLES: Record<string, string> = {
    citekey: "templateVariableDescCitekey",
    syID: "templateVariableDescSyID",
    syAssetLink: "templateVariableDescSyAssetLink",
    abstract: "templateVariableDescAbstract",
    authorString: "templateVariableDescAuthorString",
    containerTitle: "templateVariableDescContainerTitle",
    DOI: "templateVariableDescDOI",
    eprint: "templateVariableDescEprint",
    eprinttype: "templateVariableDescEprintType",
    eventPlace: "templateVariableDescEventPlace",
    note: "templateVariableDescNote",
    page: "templateVariableDescPage",
    publisher: "templateVariableDescPublisher",
    publisherPlace: "templateVariableDescPublisherPlace",
    title: "templateVariableDescTitle",
    titleShort: "templateVariableDescTitleShort",
    URL: "templateVariableDescURL",
    year: "templateVariableDescYear",
    zoteroSelectURI: "templateVariableDescZoteroSelectURI",
};

export const DEFAULT_CITATION_SETTINGS: CitationSettings = {
    citationExportPath: "",
    citationExportFormat: "csl-json",
    literatureNoteTitleTemplate: "@{{citekey}}",
    literatureNotePath: "Literature Notes:/",
    literatureNoteContentTemplate: "---\ntitle: {{title}}\nauthors: {{authorString}}\nyear: {{year}}\n---\n\n{{abstract}}\n\n{{note}}",
    markdownCitationTemplate: "(({{syID}} '{{title}} ({{authorString}} {{year}})'))",
    alternativeMarkdownCitationTemplate: "(({{syID}} '@{{citekey}}'))",
    debugMessages: false,
};
