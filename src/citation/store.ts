import { CitationEntry } from "./types";

const searchableText = (entry: CitationEntry): string => {
    return [
        entry.citekey,
        entry.title,
        entry.authorString,
        entry.containerTitle,
        entry.year,
        entry.DOI,
    ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
};

export class CitationStore {
    private entries: Record<string, CitationEntry> = {};
    private searchable: Record<string, string> = {};

    clear(): void {
        this.entries = {};
        this.searchable = {};
    }

    replace(entries: CitationEntry[]): void {
        this.entries = {};
        this.searchable = {};
        entries.forEach((entry) => {
            this.entries[entry.citekey] = entry;
            this.searchable[entry.citekey] = searchableText(entry);
        });
    }

    get size(): number {
        return Object.keys(this.entries).length;
    }

    list(): CitationEntry[] {
        return Object.values(this.entries).sort((a, b) => a.citekey.localeCompare(b.citekey));
    }

    get(citekey: string): CitationEntry | undefined {
        return this.entries[citekey];
    }

    search(query: string, limit = 50): CitationEntry[] {
        const text = query.trim().toLowerCase();
        if (!text) {
            return this.list().slice(0, limit);
        }
        const matched: CitationEntry[] = [];
        for (const [citekey, searchable] of Object.entries(this.searchable)) {
            if (searchable.includes(text)) {
                matched.push(this.entries[citekey]);
            }
            if (matched.length >= limit) {
                break;
            }
        }
        return matched;
    }
}
