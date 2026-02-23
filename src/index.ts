import { getFrontend, IMenuItem, Plugin, Protyle, showMessage } from "siyuan";
import "./index.scss";
import { SettingUtils } from "./libs/setting-utils";
import { CitationActions, CitationActionError } from "./citation/actions";
import { openCitationPickerDialog } from "./citation/dialog";
import { loadBibliographyEntries } from "./citation/loader";
import { CITATION_SETTINGS_STORAGE, normalizeCitationSettings } from "./citation/settings";
import { CitationStore } from "./citation/store";
import { CitationSettings, DEFAULT_CITATION_SETTINGS, TEMPLATE_VARIABLES } from "./citation/types";
import { logDebug, logError, setDebugMessagesEnabled } from "./logger";

type PickerMode =
    | "openLiteratureNote"
    | "insertLiteratureNoteLink"
    | "insertLiteratureNoteContent"
    | "insertMarkdownCitation";

const SETTINGS_FORM_KEY = "citation-settings";

export default class SiYuanZkCitationPlugin extends Plugin {
    private isMobile = false;
    private isLoading = false;
    private settings: CitationSettings = { ...DEFAULT_CITATION_SETTINGS };
    private readonly store = new CitationStore();
    private settingUtils: SettingUtils | null = null;
    private actions: CitationActions;

    updateProtyleToolbar(toolbar: Array<string | IMenuItem>) {
        toolbar.push("|");
        toolbar.push({
            name: "insert-citation",
            icon: "iconQuote",
            tipPosition: "n",
            tip: this.t("insertMarkdownCitation"),
            click: (protyle: Protyle) => {
                void this.runPickerAction("insertMarkdownCitation", protyle);
            },
        });
        return toolbar;
    }

    async onload() {
        const frontend = getFrontend();
        this.isMobile = frontend === "mobile" || frontend === "browser-mobile";
        this.actions = new CitationActions(this.app, this.store, () => this.settings, this.isMobile);
        setDebugMessagesEnabled(this.settings.debugMessages);

        await this.initializeSettings();
        this.registerCommands();
        this.registerSlashCommands();

        if (this.settings.citationExportPath) {
            await this.refreshLibrary(false);
        }
    }

    openSetting(): void {
        this.settingUtils?.plugin.setting.open(this.name);
    }

    private async initializeSettings(): Promise<void> {
        this.settingUtils = new SettingUtils({
            plugin: this,
            name: SETTINGS_FORM_KEY,
            callback: async (data) => {
                this.settings = normalizeCitationSettings(data as Partial<CitationSettings>);
                setDebugMessagesEnabled(this.settings.debugMessages);
                await this.saveData(CITATION_SETTINGS_STORAGE, this.settings);
                await this.refreshLibrary(true);
            },
            width: this.isMobile ? "92vw" : "780px",
            height: this.isMobile ? "90vh" : "680px",
        });

        this.settingUtils.addItem({
            key: "citationExportPath",
            value: DEFAULT_CITATION_SETTINGS.citationExportPath,
            type: "textinput",
            title: this.t("settingCitationExportPathTitle"),
            description: this.t("settingCitationExportPathDesc"),
        });
        this.settingUtils.addItem({
            key: "citationExportFormat",
            value: DEFAULT_CITATION_SETTINGS.citationExportFormat,
            type: "select",
            title: this.t("settingCitationExportFormatTitle"),
            description: this.t("settingCitationExportFormatDesc"),
            options: {
                "csl-json": this.t("settingCitationExportFormatOptionCsl"),
                biblatex: this.t("settingCitationExportFormatOptionBiblatex"),
            },
        });
        this.settingUtils.addItem({
            key: "literatureNotePath",
            value: DEFAULT_CITATION_SETTINGS.literatureNotePath,
            type: "textinput",
            title: this.t("settingLiteratureNotePathTitle"),
            description: this.t("settingLiteratureNotePathDesc"),
        });
        this.settingUtils.addItem({
            key: "literatureNoteTitleTemplate",
            value: DEFAULT_CITATION_SETTINGS.literatureNoteTitleTemplate,
            type: "textinput",
            title: this.t("settingLiteratureNoteTitleTemplateTitle"),
            description: this.t("settingLiteratureNoteTitleTemplateDesc"),
        });
        this.settingUtils.addItem({
            key: "literatureNoteContentTemplate",
            value: DEFAULT_CITATION_SETTINGS.literatureNoteContentTemplate,
            type: "textarea",
            title: this.t("settingLiteratureNoteContentTemplateTitle"),
            description: this.t("settingLiteratureNoteContentTemplateDesc"),
            direction: "column",
        });
        this.settingUtils.addItem({
            key: "markdownCitationTemplate",
            value: DEFAULT_CITATION_SETTINGS.markdownCitationTemplate,
            type: "textinput",
            title: this.t("settingMarkdownCitationTemplateTitle"),
            description: this.t("settingMarkdownCitationTemplateDesc"),
        });
        this.settingUtils.addItem({
            key: "alternativeMarkdownCitationTemplate",
            value: DEFAULT_CITATION_SETTINGS.alternativeMarkdownCitationTemplate,
            type: "textinput",
            title: this.t("settingAlternativeMarkdownCitationTemplateTitle"),
            description: this.t("settingAlternativeMarkdownCitationTemplateDesc"),
        });
        this.settingUtils.addItem({
            key: "debugMessages",
            value: DEFAULT_CITATION_SETTINGS.debugMessages,
            type: "checkbox",
            title: this.t("settingDebugMessagesTitle"),
            description: this.t("settingDebugMessagesDesc"),
        });

        const variableRows = Object.entries(TEMPLATE_VARIABLES)
            .map(([key, descriptionI18nKey]) => {
                const variableName = this.escapeHtml(`{{${key}}}`);
                const description = this.escapeHtml(this.t(descriptionI18nKey));
                return `<div class="zk-cite-template-variables__row"><code>${variableName}</code><span class="zk-cite-template-variables__desc">- ${description}</span></div>`;
            })
            .join("");
        const variableDescription = [
            `<div class="zk-cite-template-variables__intro">${this.escapeHtml(this.t("settingTemplateVariablesDesc"))}</div>`,
            `<div class="zk-cite-template-variables">${variableRows}</div>`,
            `<div class="zk-cite-template-variables__advanced">${this.escapeHtml(this.t("settingTemplateVariablesAdvanced"))}</div>`,
            `<div class="zk-cite-template-variables__advanced">${this.escapeHtml(this.t("settingTemplateActionSyntaxNote"))}</div>`,
        ].join("");
        this.settingUtils.addItem({
            key: "templateVariablesHint",
            value: "",
            type: "hint",
            title: this.t("settingTemplateVariablesTitle"),
            description: variableDescription,
        });

        await this.settingUtils.load();
        const loadedFromData = await this.loadData(CITATION_SETTINGS_STORAGE);
        this.settings = normalizeCitationSettings(
            (loadedFromData as Partial<CitationSettings>) ||
                (this.settingUtils.dump() as Partial<CitationSettings>),
        );
        setDebugMessagesEnabled(this.settings.debugMessages);
        await this.saveData(CITATION_SETTINGS_STORAGE, this.settings);
    }

    private registerCommands(): void {
        this.addCommand({
            langKey: "openLiteratureNote",
            hotkey: "⇧⌘O",
            callback: () => {
                void this.runPickerAction("openLiteratureNote");
            },
        });

        this.addCommand({
            langKey: "refreshCitations",
            hotkey: "⇧⌘R",
            callback: () => {
                void this.refreshLibrary(true);
            },
        });

        this.addCommand({
            langKey: "insertLiteratureNoteLink",
            hotkey: "⇧⌘E",
            editorCallback: (protyle: unknown) => {
                void this.runPickerAction("insertLiteratureNoteLink", protyle as Protyle);
            },
            callback: () => {
                void this.runPickerAction("insertLiteratureNoteLink");
            },
        });

        this.addCommand({
            langKey: "insertLiteratureNoteContent",
            hotkey: "",
            editorCallback: (protyle: unknown) => {
                void this.runPickerAction("insertLiteratureNoteContent", protyle as Protyle);
            },
            callback: () => {
                void this.runPickerAction("insertLiteratureNoteContent");
            },
        });

        this.addCommand({
            langKey: "insertMarkdownCitation",
            hotkey: "",
            editorCallback: (protyle: unknown) => {
                void this.runPickerAction("insertMarkdownCitation", protyle as Protyle);
            },
            callback: () => {
                void this.runPickerAction("insertMarkdownCitation");
            },
        });
    }

    private registerSlashCommands(): void {
        this.protyleSlash = [
            {
                filter: ["cite", "citation", "insert citation"],
                html: `<div class="b3-list-item__first"><span class="b3-list-item__text">${this.t("insertMarkdownCitation")}</span></div>`,
                id: "insertMarkdownCitation",
                callback: (protyle: Protyle) => {
                    void this.runPickerAction("insertMarkdownCitation", protyle);
                },
            },
        ];
    }

    private async refreshLibrary(notify: boolean): Promise<void> {
        if (this.isLoading) {
            return;
        }

        if (!this.settings.citationExportPath) {
            this.store.clear();
            if (notify) {
                this.showError("errorInvalidPath");
            }
            return;
        }

        this.isLoading = true;
        try {
            const entries = await loadBibliographyEntries(
                this.settings.citationExportPath,
                this.settings.citationExportFormat,
                this.name,
            );
            this.store.replace(entries);
            if (notify) {
                showMessage(this.t("libraryLoaded", { count: this.store.size }));
            }
        } catch (error) {
            logError(error);
            this.store.clear();
            this.showError("errorParseBibliography");
        } finally {
            this.isLoading = false;
        }
    }

    private async runPickerAction(mode: PickerMode, protyle?: unknown): Promise<void> {
        const preservedRange = this.captureCurrentSelectionRange();
        logDebug("[siyuan-zk-cite] runPickerAction start", {
            mode,
            librarySize: this.store.size,
            hasCitationPath: Boolean(this.settings.citationExportPath),
            literatureNotePath: this.settings.literatureNotePath,
            createsLiteratureNote: mode === "openLiteratureNote" || mode === "insertLiteratureNoteLink",
            hasPreservedRange: Boolean(preservedRange),
        });
        if (this.store.size === 0 && this.settings.citationExportPath) {
            await this.refreshLibrary(false);
        }
        if (this.store.size === 0) {
            this.showError("errorNoLibraryLoaded");
            return;
        }

        const result = await openCitationPickerDialog({
            entries: this.store.list(),
            i18n: {
                title: this.t(mode),
                placeholder: this.t("citationPickerPlaceholder"),
                emptyText: this.t("citationPickerNoResults"),
                primaryHint: this.t("citationPickerPrimaryHint"),
                secondaryHint: this.t("citationPickerSecondaryHint"),
            },
        });

        if (!result) {
            logDebug("[siyuan-zk-cite] picker cancelled", { mode });
            return;
        }
        logDebug("[siyuan-zk-cite] picker selected", {
            mode,
            citekey: result.citekey,
            useAlternative: result.useAlternative,
        });
        if (mode === "insertMarkdownCitation") {
            logDebug("[siyuan-zk-cite] mode insertMarkdownCitation inserts citation text and ensures literature note exists.");
        }

        try {
            if (mode === "openLiteratureNote") {
                await this.actions.openLiteratureNote(result.citekey);
                return;
            }
            if (mode === "insertLiteratureNoteLink") {
                await this.actions.insertLiteratureNoteLink(result.citekey, {
                    editor: protyle,
                    preservedRange,
                });
                return;
            }
            if (mode === "insertLiteratureNoteContent") {
                await this.actions.insertLiteratureNoteContent(result.citekey, {
                    editor: protyle,
                    preservedRange,
                });
                return;
            }
            await this.actions.insertMarkdownCitation(result.citekey, result.useAlternative, {
                editor: protyle,
                preservedRange,
            });
        } catch (error) {
            logError("[siyuan-zk-cite] runPickerAction failed", {
                mode,
                selectedCitekey: result.citekey,
                error,
            });
            if (error instanceof CitationActionError) {
                this.showActionError(error.code);
                return;
            }
            this.showError("errorUnknown");
        }
    }

    private showActionError(code: string): void {
        if (code === "ENTRY_NOT_FOUND") {
            this.showError("errorEntryNotFound");
            return;
        }
        if (code === "EDITOR_REQUIRED") {
            this.showError("errorEditorRequired");
            return;
        }
        if (code === "NOTEBOOK_REQUIRED") {
            this.showError("errorNotebookRequired");
            return;
        }
        if (code === "LITERATURE_NOTE_PATH_INVALID") {
            this.showError("errorLiteratureNotePathInvalid");
            return;
        }
        if (code === "LITERATURE_NOTE_CREATE_FAILED") {
            this.showError("errorLiteratureNoteCreateFailed");
            return;
        }
        this.showError("errorUnknown");
    }

    private showError(key: string): void {
        showMessage(this.t(key), 7000, "error");
    }

    private captureCurrentSelectionRange(): Range | null {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            return null;
        }
        try {
            return selection.getRangeAt(0).cloneRange();
        } catch (error) {
            logDebug("[siyuan-zk-cite] captureCurrentSelectionRange failed", error);
            return null;
        }
    }

    private escapeHtml(value: string): string {
        return value
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    private t(key: string, variables?: Record<string, string | number>): string {
        const dict = this.i18n as Record<string, string>;
        let text = String(dict[key] || key);
        if (!variables) {
            return text;
        }
        Object.entries(variables).forEach(([name, value]) => {
            text = text.split(`\${${name}}`).join(String(value));
        });
        return text;
    }
}
