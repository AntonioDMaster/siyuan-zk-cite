# siyuan-zk-cite

This [SiYuan](https://b3log.org/siyuan) plugin integrates your academic reference manager with notes editor.

![](asset/cite_picker.png)

The plugin supports reading bibliographies in BibTeX / BibLaTeX `.bib` format and CSL-JSON format.

## Preparation before plugin Use

### Zotero

If you use **Zotero** with [Better BibTeX](https://github.com/retorquere/zotero-better-bibtex):

 1. Select a collection in Zotero's left sidebar that you want to export.
 2. Click `File` -> `Export library ...`.
    ![](asset/zotero_export.png)
    Select `Better BibLaTeX` or `Better CSL JSON` as the format. (Note, that BibLaTeX format includes more information that you can reference from SiYuan, such as notes and associated PDF files, but it loads more slowly than the JSON export.)
 3. It is recommended to select `Keep updated` to automatically re-export the collection.
    ![](asset/zotero_keepupdated.png)

### Plugin initial Configuration

 1. Set file path for your exported bibliography file in `Citation export path` input field.
    Both absolute and relative paths are supported. By default `data/` directory of current SiYuan workspace (or it's subdirectory) is considered to be your file's location.
 2. Select bibliography file format in `Citation export format` drop-down field.
 3. Set location path for literature notes in `Literature note path` input field.
    Path format is: `NotebookName:/Folder/Subfolder` or `NotebookID:/Folder/Subfolder`.
    For example, setting value `Literature Notes:/Path-to/Hello` will result in creating full path inside `Literature Notes` Notebook (if this Notebook exists) and placing new literature note there, on attempt to insert citation.
 4. Set title and content templates for new literature notes in `Literature note title template` and `Literature note content template` fields respectively.
 5. Customize citation string templates in `Markdown citation template` and `Alternative markdown citation template` fields respectively.

## Using plugin

### Templates

Customize templates for title, content and citation strings of your literature notes.
The following variables can be used:

```
{{citekey}} - Unique citekey
{{syID}} - SiYuan literature note document ID
{{syAssetLink}} - First resolved asset link for the literature note (resolved once note is created)
{{syAssetLink.<enum>}} - Resolved asset link by index (for entries with multiple attachments), e.g.:
                           {{syAssetLink.0}}
                           {{syAssetLink.1}}
{{abstract}} - Reference abstract
{{authorString}} - Comma-separated list of author names
{{containerTitle}} - Title of the containing source (journal, proceedings, or edited book)
{{DOI}} - Digital Object Identifier
{{eprint}} - Eprint identifier
{{eprinttype}} - Eprint source type
{{eventPlace}} - Location of event
{{note}} - Reference notes (normalized to SiYuan-friendly text)
{{page}} - Page or page range
{{publisher}} - Publisher name
{{publisherPlace}} - Location of publisher
{{title}} - Reference title
{{titleShort}} - Short title
{{URL}} - Reference URL
{{year}} - Publication year
{{zoteroSelectURI}} - URI to open the reference in Zotero


{{entry}} — The full entry object. Use dot notation to read any normalized field, e.g.:
               {{entry.title}}
               {{entry.year}}
               {{entry.authorString}}
               {{entry.file}}
               {{entry.files.0}}
               {{entry.files.1}}


{{entry.raw}} — The raw parsed bibliographic item (CSL-JSON or BibTeX structure).
                Use it to resolve values that are not exposed as top-level variables, e.g.:
               {{entry.raw.issued}}
                or nested paths like 
               {{entry.raw.issued.date-parts.0.0}}
                for the first year component.


{{entry.raw.fields}} — The raw fields object (BibTeX entry fields or equivalent).
                       Use it to resolve even more values from raw parsed items, e.g.:
                        {{entry.raw.fields.customfield}}
                        {{entry.raw.fields.isbn}}
```

### Example

For example, your literature note title template can simply be:
```
@{{citekey}}
```

and the content template can look like this:

```
---

title: {{title}}
authors: {{authorString}}
year: {{year}}
---

{{abstract}}

{{note}}
```

---

## License

MIT License.

## Credits

The code of the following projects was used to create this project:

- [siyuan-note/siyuan](https://github.com/siyuan-note/siyuan)
- [siyuan-note/petal](https://github.com/siyuan-note/petal)
- [siyuan-note/plugin-sample-vite-svelte](https://github.com/siyuan-note/plugin-sample-vite-svelte)
- [hans/obsidian-citation-plugin](https://github.com/hans/obsidian-citation-plugin)
- [WingDr/siyuan-plugin-citation](https://github.com/WingDr/siyuan-plugin-citation)

