// Compare only. Never update the URL or normalize query parameters.
export function pageKey(raw:string) {
    const hash=raw.indexOf("#");
    return hash>=0 && /^#scrollTop=[0-9]{1,12}(?:\.[0-9]{1,6})?$/.test(raw.slice(hash))
        ? raw.slice(0,hash):raw;
}
export function samePage(candidate:string,expected:string) {
    return candidate===expected || pageKey(candidate)===pageKey(expected);
}
export function requested(raw:string) {
    return new URL(raw).searchParams.getAll("_cdn").some(value=>value==="akamai");
}
