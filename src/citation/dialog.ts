import { svelteDialog } from "@/libs/dialog";
import CitationPicker from "./picker.svelte";
import type { CitationEntry } from "./types";

export interface CitationPickerI18n {
    title: string;
    placeholder: string;
    emptyText: string;
    primaryHint: string;
    secondaryHint: string;
}

export interface CitationPickerResult {
    citekey: string;
    useAlternative: boolean;
}

export const openCitationPickerDialog = async (args: {
    entries: CitationEntry[];
    i18n: CitationPickerI18n;
    width?: string;
    height?: string;
}): Promise<CitationPickerResult | null> => {
    return new Promise((resolve) => {
        let resolved = false;
        const resolveOnce = (value: CitationPickerResult | null): void => {
            if (resolved) {
                return;
            }
            resolved = true;
            resolve(value);
        };

        const { component, close } = svelteDialog({
            title: args.i18n.title,
            width: args.width || "760px",
            height: args.height || "70vh",
            callback: () => {
                resolveOnce(null);
            },
            constructor: (container) => {
                return new CitationPicker({
                    target: container,
                    props: {
                        entries: args.entries,
                        placeholder: args.i18n.placeholder,
                        emptyText: args.i18n.emptyText,
                        primaryHint: args.i18n.primaryHint,
                        secondaryHint: args.i18n.secondaryHint,
                    },
                });
            },
        });

        component.$on("submit", (event: CustomEvent<CitationPickerResult>) => {
            resolveOnce(event.detail);
            close();
        });

        component.$on("cancel", () => {
            resolveOnce(null);
            close();
        });
    });
};
