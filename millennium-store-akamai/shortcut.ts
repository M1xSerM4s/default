// Physical KeyK works across keyboard layouts. Some embedded browsers expose
// only the localized key. Never suppress an event or inspect editable fields.
export function shortcut(e:KeyboardEvent) {
    return e.isTrusted && !e.repeat && !e.isComposing && e.shiftKey && !e.metaKey &&
        e.altKey !== e.ctrlKey && (e.code==="KeyK" ||
        ((!e.code || e.code==="Unidentified") && /^[kKлЛ]$/.test(e.key))) &&
        !(e.target as Element | null)?.closest?.("input,textarea,select,[contenteditable],form,[role=textbox]");
}
