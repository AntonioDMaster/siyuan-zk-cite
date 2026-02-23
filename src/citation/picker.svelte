<script lang="ts">
    import { createEventDispatcher, onMount } from "svelte";
    import type { CitationEntry } from "./types";

    export let entries: CitationEntry[] = [];
    export let placeholder = "";
    export let emptyText = "";
    export let primaryHint = "";
    export let secondaryHint = "";

    const dispatch = createEventDispatcher<{
        submit: { citekey: string; useAlternative: boolean };
        cancel: void;
    }>();

    let query = "";
    let highlighted = 0;
    let searchInput: HTMLInputElement;

    $: filtered = entries
        .filter((entry) => {
            const text = query.trim().toLowerCase();
            if (!text) {
                return true;
            }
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
                .toLowerCase()
                .includes(text);
        })
        .slice(0, 50);

    $: {
        if (highlighted >= filtered.length) {
            highlighted = Math.max(filtered.length - 1, 0);
        }
    }

    const submit = (useAlternative = false): void => {
        const current = filtered[highlighted];
        if (!current) {
            return;
        }
        dispatch("submit", {
            citekey: current.citekey,
            useAlternative,
        });
    };

    const onKeyDown = (event: KeyboardEvent): void => {
        if (["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(event.key)) {
            event.stopPropagation();
            event.stopImmediatePropagation?.();
        }
        if (event.key === "ArrowDown") {
            event.preventDefault();
            if (filtered.length > 0) {
                highlighted = (highlighted + 1) % filtered.length;
            }
            return;
        }
        if (event.key === "ArrowUp") {
            event.preventDefault();
            if (filtered.length > 0) {
                highlighted = (highlighted - 1 + filtered.length) % filtered.length;
            }
            return;
        }
        if (event.key === "Enter") {
            event.preventDefault();
            submit(event.shiftKey);
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            dispatch("cancel");
        }
    };

    onMount(() => {
        setTimeout(() => {
            searchInput?.focus();
            searchInput?.select();
        }, 0);
    });
</script>

<div class="citation-picker" role="dialog" aria-label={placeholder}>
    <input
        bind:this={searchInput}
        bind:value={query}
        class="b3-text-field fn__block"
        placeholder={placeholder}
        on:keydown|capture={onKeyDown}
        on:click|stopPropagation
    />

    <div class="citation-picker__hint">
        <span>{primaryHint}</span>
        <span>{secondaryHint}</span>
    </div>

    {#if filtered.length === 0}
        <div class="citation-picker__empty">{emptyText}</div>
    {:else}
        <div class="citation-picker__list">
            {#each filtered as entry, index (entry.citekey)}
                <button
                    class="citation-picker__item b3-button"
                    class:citation-picker__item--active={index === highlighted}
                    on:click={() => {
                        highlighted = index;
                        submit(false);
                    }}
                >
                    <div class="citation-picker__line citation-picker__line--title">
                        {entry.title || entry.citekey}
                    </div>
                    <div class="citation-picker__line citation-picker__line--meta">
                        <span class="citation-picker__meta-key">{entry.citekey}</span>
                        <span class="citation-picker__meta-extra">
                            {entry.authorString || ""}{entry.year ? ` (${entry.year})` : ""}
                        </span>
                    </div>
                </button>
            {/each}
        </div>
    {/if}
</div>
