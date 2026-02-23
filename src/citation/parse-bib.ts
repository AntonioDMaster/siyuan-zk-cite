import { CitationAuthor, CitationEntry } from "./types";

interface RawBibEntry {
    type: string;
    key: string;
    fields: Record<string, string>;
}

const PROPERTY_MAPPING: Record<string, keyof CitationEntry> = {
    abstract: "abstract",
    booktitle: "containerTitle",
    date: "issued",
    doi: "DOI",
    eprint: "eprint",
    eprinttype: "eprinttype",
    eventtitle: "event",
    file: "file",
    journal: "containerTitle",
    journaltitle: "containerTitle",
    location: "publisherPlace",
    note: "note",
    pages: "page",
    publisher: "publisher",
    shortjournal: "containerTitleShort",
    shorttitle: "titleShort",
    title: "title",
    url: "URL",
    venue: "eventPlace",
    year: "year",
    zoteroselecturi: "zoteroSelectURI",
    zotero_select_uri: "zoteroSelectURI",
    "zotero-select-uri": "zoteroSelectURI",
};

const consumeWhitespace = (input: string, index: number): number => {
    while (index < input.length && /\s/.test(input[index])) {
        index += 1;
    }
    return index;
};

const convertListEnvironments = (input: string): string => {
    let text = input;
    const listRe = /\\begin\{(itemize|enumerate)\}([\s\S]*?)\\end\{\1\}/g;
    let guard = 0;
    while (guard < 20 && listRe.test(text)) {
        listRe.lastIndex = 0;
        text = text.replace(listRe, (_match, kind: string, body: string) => {
            const parts = body
                .split(/\\item\b/g)
                .map((part) => part.trim())
                .filter(Boolean);
            if (parts.length === 0) {
                return "";
            }
            return parts
                .map((part, index) => {
                    const prefix = kind === "enumerate" ? `${index + 1}. ` : "- ";
                    return `${prefix}${part}`;
                })
                .join("\n");
        });
        guard += 1;
    }
    return text;
};

const LATEX_CHAR_ESCAPES: Record<string, string> = {
    "\\": "\n",
    "&": "&",
    "%": "%",
    "$": "$",
    "#": "#",
    "_": "_",
    "{": "{",
    "}": "}",
    "~": " ",
};

const LATEX_MACROS: Record<string, string> = {
    LaTeX: "LaTeX",
    TeX: "TeX",
    textasciitilde: "~",
    textbackslash: "\\",
    ldots: "...",
};

const LATEX_ACCENTS: Record<string, string> = {
    "'": "\u0301",
    "`": "\u0300",
    "^": "\u0302",
    "\"": "\u0308",
    "~": "\u0303",
    "=": "\u0304",
    ".": "\u0307",
    "u": "\u0306",
    "v": "\u030C",
    "H": "\u030B",
    "c": "\u0327",
    "d": "\u0323",
    "b": "\u0331",
    "r": "\u030A",
};

const parseBracketArg = (input: string, start: number): { value: string; next: number; found: boolean } => {
    let i = consumeWhitespace(input, start);
    if (input[i] !== "[") {
        return { value: "", next: start, found: false };
    }
    i += 1;
    let depth = 1;
    let out = "";
    while (i < input.length) {
        const ch = input[i];
        if (ch === "[") {
            depth += 1;
            out += ch;
            i += 1;
            continue;
        }
        if (ch === "]") {
            depth -= 1;
            if (depth === 0) {
                return { value: out, next: i + 1, found: true };
            }
            out += ch;
            i += 1;
            continue;
        }
        out += ch;
        i += 1;
    }
    return { value: out, next: i, found: true };
};

const parseBraceArg = (input: string, start: number): { value: string; next: number; found: boolean } => {
    let i = consumeWhitespace(input, start);
    if (input[i] !== "{") {
        return { value: "", next: start, found: false };
    }
    i += 1;
    let depth = 1;
    let out = "";
    while (i < input.length) {
        const ch = input[i];
        if (ch === "{") {
            depth += 1;
            out += ch;
            i += 1;
            continue;
        }
        if (ch === "}") {
            depth -= 1;
            if (depth === 0) {
                return { value: out, next: i + 1, found: true };
            }
            out += ch;
            i += 1;
            continue;
        }
        out += ch;
        i += 1;
    }
    return { value: out, next: i, found: true };
};

const renderLatexFragment = (input: string): string => {
    let out = "";
    let i = 0;
    while (i < input.length) {
        const ch = input[i];
        if (ch !== "\\") {
            out += ch;
            i += 1;
            continue;
        }

        if (i + 1 >= input.length) {
            out += "\\";
            i += 1;
            continue;
        }

        const escapedChar = input[i + 1];
        if (LATEX_CHAR_ESCAPES[escapedChar] !== undefined) {
            out += LATEX_CHAR_ESCAPES[escapedChar];
            i += 2;
            continue;
        }

        if (LATEX_ACCENTS[escapedChar]) {
            const accent = LATEX_ACCENTS[escapedChar];
            let nextPos = i + 2;
            const braced = parseBraceArg(input, nextPos);
            let base = "";
            if (braced.found) {
                base = renderLatexFragment(braced.value).trim().slice(0, 1);
                nextPos = braced.next;
            } else {
                const direct = input[nextPos] || "";
                if (/[A-Za-z]/.test(direct)) {
                    base = direct;
                    nextPos += 1;
                }
            }
            if (base) {
                out += `${base}${accent}`.normalize("NFC");
            }
            i = nextPos;
            continue;
        }

        let j = i + 1;
        while (j < input.length && /[A-Za-z@]/.test(input[j])) {
            j += 1;
        }
        const command = input.slice(i + 1, j);
        if (!command) {
            out += "\\";
            i += 1;
            continue;
        }

        i = j;

        if (command === "par") {
            out += "\n\n";
            continue;
        }

        const optional = parseBracketArg(input, i);
        if (optional.found) {
            i = optional.next;
        }

        if (command === "href") {
            const urlArg = parseBraceArg(input, i);
            if (!urlArg.found) {
                continue;
            }
            i = urlArg.next;
            const textArg = parseBraceArg(input, i);
            if (textArg.found) {
                i = textArg.next;
                const label = renderLatexFragment(textArg.value).trim();
                const url = renderLatexFragment(urlArg.value).trim();
                out += label && url ? `[${label}](${url})` : label || url;
            } else {
                const url = renderLatexFragment(urlArg.value).trim();
                out += url;
            }
            continue;
        }

        const arg = parseBraceArg(input, i);
        const hasArg = arg.found;
        if (hasArg) {
            i = arg.next;
        }
        const inner = hasArg ? renderLatexFragment(arg.value).trim() : "";

        if (command === "section" || command === "subsection" || command === "subsubsection" || command === "paragraph") {
            out += inner ? `${inner}\n\n` : "";
            continue;
        }
        if (command === "item") {
            out += "\n- ";
            if (inner) {
                out += inner;
            }
            continue;
        }
        if (command === "textbf" || command === "bfseries" || command === "mkbibbold") {
            out += inner ? `**${inner}**` : "";
            continue;
        }
        if (command === "textit" || command === "emph" || command === "mkbibemph" || command === "mkbibitalic") {
            out += inner ? `*${inner}*` : "";
            continue;
        }
        if (command === "texttt") {
            out += inner ? `\`${inner}\`` : "";
            continue;
        }
        if (command === "mkbibquote" || command === "enquote") {
            out += inner ? `"${inner}"` : "";
            continue;
        }
        if (command === "mkbibparens") {
            out += inner ? `(${inner})` : "";
            continue;
        }
        if (command === "mkbibbrackets") {
            out += inner ? `[${inner}]` : "";
            continue;
        }
        if (command === "url") {
            out += inner;
            continue;
        }
        if (command === "textsuperscript") {
            out += inner ? `^${inner}` : "";
            continue;
        }
        if (command === "textsubscript") {
            out += inner ? `~${inner}` : "";
            continue;
        }
        if (command === "texorpdfstring") {
            out += inner;
            continue;
        }
        if (command === "newline" || command === "linebreak") {
            out += "\n";
            continue;
        }
        if (command === "begin" || command === "end") {
            // List environments are handled in a dedicated preprocessing pass.
            continue;
        }
        if (LATEX_MACROS[command] !== undefined) {
            out += LATEX_MACROS[command];
            continue;
        }
        if (hasArg) {
            // Unknown command: keep readable text content from its primary argument.
            out += inner;
        }
    }
    return out;
};

const stripComments = (raw: string): string => {
    return raw
        .split("\n")
        .map((line) => (line.trimStart().startsWith("%") ? "" : line))
        .join("\n");
};

const readDelimited = (input: string, start: number): { value: string; next: number } => {
    const opener = input[start];
    const closer = opener === "{" ? "}" : ")";
    let depth = 1;
    let i = start + 1;
    let inQuote = false;
    let escaped = false;

    while (i < input.length) {
        const char = input[i];
        if (escaped) {
            escaped = false;
            i += 1;
            continue;
        }
        if (char === "\\") {
            escaped = true;
            i += 1;
            continue;
        }
        if (char === "\"") {
            inQuote = !inQuote;
            i += 1;
            continue;
        }
        if (!inQuote && char === opener) {
            depth += 1;
        } else if (!inQuote && char === closer) {
            depth -= 1;
            if (depth === 0) {
                return {
                    value: input.slice(start + 1, i),
                    next: i + 1,
                };
            }
        }
        i += 1;
    }
    return { value: input.slice(start + 1), next: input.length };
};

const splitTopLevel = (input: string, separator: string): string[] => {
    const parts: string[] = [];
    let current = "";
    let braceDepth = 0;
    let parenDepth = 0;
    let inQuote = false;
    let escaped = false;

    for (let i = 0; i < input.length; i += 1) {
        const char = input[i];
        if (escaped) {
            current += char;
            escaped = false;
            continue;
        }
        if (char === "\\") {
            current += char;
            escaped = true;
            continue;
        }
        if (char === "\"") {
            inQuote = !inQuote;
            current += char;
            continue;
        }
        if (!inQuote) {
            if (char === "{") {
                braceDepth += 1;
            } else if (char === "}") {
                braceDepth = Math.max(0, braceDepth - 1);
            } else if (char === "(") {
                parenDepth += 1;
            } else if (char === ")") {
                parenDepth = Math.max(0, parenDepth - 1);
            } else if (char === separator && braceDepth === 0 && parenDepth === 0) {
                parts.push(current);
                current = "";
                continue;
            }
        }
        current += char;
    }
    if (current.trim()) {
        parts.push(current);
    }
    return parts;
};

const unwrapValue = (value: string, preserveWhitespace = false): string => {
    let result = value.trim();
    while (result.length >= 2) {
        const first = result[0];
        const last = result[result.length - 1];
        const wrapped =
            (first === "{" && last === "}") ||
            (first === "\"" && last === "\"") ||
            (first === "(" && last === ")");
        if (!wrapped) {
            break;
        }
        result = result.slice(1, -1).trim();
    }
    result = result.replace(/\\([{}])/g, "$1");
    if (!preserveWhitespace) {
        result = result.replace(/\s+/g, " ");
    } else {
        result = result
            .replace(/\r\n/g, "\n")
            .replace(/\r/g, "\n")
            .replace(/\t/g, "    ");
    }
    return result.trim();
};

const normalizeBibNote = (rawNote: string): string => {
    let note = rawNote
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n");

    note = convertListEnvironments(note);
    note = renderLatexFragment(note);

    note = note
        .replace(/``/g, "\"")
        .replace(/''/g, "\"")
        .replace(/---/g, " - ")
        .replace(/--/g, " - ")
        .replace(/~/g, " ")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n[ \t]+/g, "\n")
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

    return note;
};

const parseFields = (rawFields: string): Record<string, string> => {
    const fields: Record<string, string> = {};
    const chunks = splitTopLevel(rawFields, ",");
    chunks.forEach((chunk) => {
        const eqIndex = chunk.indexOf("=");
        if (eqIndex <= 0) {
            return;
        }
        const key = chunk.slice(0, eqIndex).trim().toLowerCase();
        const rawValue = chunk.slice(eqIndex + 1).trim();
        if (!key) {
            return;
        }
        const preserveWhitespace = key === "note";
        let normalized = unwrapValue(rawValue, preserveWhitespace);
        if (key === "note") {
            normalized = normalizeBibNote(normalized);
        }
        fields[key] = normalized;
    });
    return fields;
};

const parseEntries = (raw: string): RawBibEntry[] => {
    const content = stripComments(raw);
    const entries: RawBibEntry[] = [];
    let i = 0;

    while (i < content.length) {
        const at = content.indexOf("@", i);
        if (at === -1) {
            break;
        }
        i = at + 1;
        i = consumeWhitespace(content, i);

        let typeStart = i;
        while (i < content.length && /[a-zA-Z]/.test(content[i])) {
            i += 1;
        }
        const type = content.slice(typeStart, i).trim().toLowerCase();
        i = consumeWhitespace(content, i);
        const opener = content[i];
        if ((opener !== "{" && opener !== "(") || !type) {
            i += 1;
            continue;
        }

        const { value, next } = readDelimited(content, i);
        i = next;

        const commaIndex = value.indexOf(",");
        if (commaIndex === -1) {
            continue;
        }
        const key = value.slice(0, commaIndex).trim();
        const fieldsPart = value.slice(commaIndex + 1).trim();
        if (!key) {
            continue;
        }
        entries.push({
            type,
            key,
            fields: parseFields(fieldsPart),
        });
    }

    return entries;
};

const parseAuthorName = (raw: string): CitationAuthor => {
    const name = unwrapValue(raw);
    if (!name) {
        return {};
    }
    if (name.includes(",")) {
        const [family, given] = name.split(",").map((part) => part.trim());
        return {
            given: given || "",
            family: family || "",
        };
    }
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length <= 1) {
        return { literal: name };
    }
    return {
        given: parts.slice(0, -1).join(" "),
        family: parts[parts.length - 1],
    };
};

const parseAuthors = (rawAuthor: string | undefined): CitationAuthor[] => {
    if (!rawAuthor) {
        return [];
    }
    const names = splitTopLevel(rawAuthor, ",")
        .join(",")
        .split(/\s+and\s+/i)
        .map((name) => name.trim())
        .filter(Boolean);
    return names.map(parseAuthorName);
};

const toAuthorString = (authors: CitationAuthor[]): string => {
    return authors
        .map((author) => {
            if (author.literal) {
                return author.literal;
            }
            return [author.given, author.family].filter(Boolean).join(" ").trim();
        })
        .filter(Boolean)
        .join(", ");
};

const parseFiles = (entry: RawBibEntry): string[] => {
    const list: string[] = [];
    const pushDelimited = (rawValue?: string): void => {
        if (!rawValue) {
            return;
        }
        rawValue
            .split(";")
            .map((part) => part.trim())
            .filter(Boolean)
            .forEach((part) => list.push(part));
    };
    pushDelimited(entry.fields.file);
    pushDelimited(entry.fields.files);
    return list;
};

const normalizeEntry = (entry: RawBibEntry): CitationEntry => {
    const normalized: CitationEntry = {
        id: entry.key.trim(),
        citekey: entry.key.trim(),
        type: entry.type,
        raw: entry,
    };

    Object.entries(PROPERTY_MAPPING).forEach(([source, target]) => {
        const value = entry.fields[source];
        if (value !== undefined && value !== "") {
            (normalized as unknown as Record<string, unknown>)[target] = value;
        }
    });

    const authors = parseAuthors(entry.fields.author);
    normalized.author = authors;
    normalized.authorString = toAuthorString(authors);
    const files = parseFiles(entry);
    if (files.length > 0) {
        normalized.files = files;
        if (!normalized.file) {
            normalized.file = files[0];
        }
    }
    if (!normalized.year) {
        const rawDate = normalized.issued || entry.fields.date || "";
        const match = rawDate.match(/\d{4}/);
        if (match) {
            normalized.year = match[0];
        }
    }

    return normalized;
};

export const parseBibLatexEntries = (databaseRaw: string): CitationEntry[] => {
    const raw = databaseRaw.trim();
    if (!raw) {
        return [];
    }
    const entries = parseEntries(databaseRaw);
    if (entries.length === 0) {
        throw new Error("No BibLaTeX entries parsed. Check citation path and format.");
    }
    return entries
        .map(normalizeEntry)
        .filter((entry) => entry.citekey.length > 0);
};
