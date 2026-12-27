import {validCDN,type CDN} from "../cdn.ts";
import {pageKey} from "./address.ts";
const store = "https://store.steampowered.com";
const keys = new Set(("snr l cc term tags sort_by page p start count category1 category2 category3 " +
    "supportedlang os specials filter displayterm developer publisher franchise maxprice price " +
    "controllersupport languages hidef2p infinite ndl dlc appid tab sort genre utm_source utm_campaign utm_medium utm_content utm_term").split(" "));
const unsafe = /[\p{C}\\<>"%]|(?:token|password|sessionid|authcode|bearer|secret|api_key|wishlist|login|checkout|account|redirect|agecheck|addtocart|addfreelicense|ajax|oauth|profile|activate|licenses|cart|library|preferences|settings|openid|overlay)/iu;
const slug = /^[\p{L}\p{M}\p{N}_.!~'()+, -]+$/u;

function publicPath(path: string) {
    if (path === "/") return true;
    if (!path.startsWith("/") || path.includes("//")) return false;
    const parts = path.slice(1).replace(/\/$/, "").split("/").map(decodeURIComponent);
    if (parts.some(p => !slug.test(p) || unsafe.test(p) || p.length > 200 || !p.trim() ||
        /^\.{1,2}$/.test(p.trim()))) return false;
    const [route, value] = parts;
    switch (route) {
        case "search": case "specials": return parts.length === 1;
        case "app": case "sub": case "bundle":
            return (parts.length === 2 || parts.length === 3) &&
                /^[1-9][0-9]{0,9}$/.test(value) && Number(value) <= 4294967295;
        case "category": case "sale": case "genre": return parts.length === 2;
        case "tags": return parts.length === 3 && /^[a-z]{2,16}(-[a-z]{2,8})?$/i.test(value);
        case "charts": return parts.length === 1 || (parts.length <= 3 &&
            /^(topselling|mostplayed|newreleases|topnewreleases|gamepad|steamdeck|weekly)$/.test(value) &&
            (parts.length === 2 || /^([a-zA-Z]{2}|[0-9]{4}-[0-9]{2}-[0-9]{2})$/.test(parts[2])));
        default: return false;
    }
}

// Never reconstruct the query with URLSearchParams: retain order and encoding.
export function prepare(raw: string, mode:CDN="akamai"): string | null {
    try {
        if (!validCDN(mode) || mode==="steam" || !raw || raw.length > 4096 || /[\s\p{C}\\<>"]|%(?![a-f\d]{2})/iu.test(raw)) return null;
        const local = raw.startsWith(store + "/") ? raw.slice(store.length) : raw;
        if (!local.startsWith("/") || local.startsWith("//")) return null;
        const hash = raw.indexOf("#");
        const fragment = hash < 0 ? "" : raw.slice(hash);
        const anchor = pageKey(fragment)==="" ? "" : decodeURIComponent(fragment.slice(1));
        if (unsafe.test(anchor) || !/^[\p{L}\p{N}_+.~ -]{0,120}$/u.test(anchor)) return null;
        const noHash = raw.slice(0, hash < 0 ? raw.length : hash);
        const query = noHash.indexOf("?");
        const path = query < 0 ? noHash : noHash.slice(0, query);
        if (!publicPath(path.startsWith(store) ? path.slice(store.length) : path)) return null;
        const fields: string[] = [];
        let marked = false;
        if (query >= 0 && query + 1 < noHash.length) {
            for (const pair of noHash.slice(query + 1).split("&")) {
                const eq = pair.indexOf("=");
                if (eq < 1) return null;
                const key = decodeURIComponent(pair.slice(0,eq));
                if (!keys.has(key) && key !== "_cdn") return null;
                const value = decodeURIComponent(pair.slice(eq+1).replace(/\+/g," "));
                if (unsafe.test(value) || !/^[\p{L}\p{M}\p{N} _.,!~'()+-]{0,256}$/u.test(value) ||
                    /[a-z\d]{32,}/i.test(value)) return null;
                if (key !== "_cdn") fields.push(pair);
                else {
                    if (!marked) fields.push("_cdn="+mode);
                    marked = true;
                }
            }
        }
        if (!marked) fields.push("_cdn="+mode);
        return path + "?" + fields.join("&") + fragment;
    } catch { return null; }
}

const fast = "https://shared.fastly.steamstatic.com";
const akamai = "https://shared.akamai.steamstatic.com";
function image(raw: string, market=false): string | null {
    if (market && /^https:\/\/community\.fastly\.steamstatic\.com\/economy\/image\/[A-Za-z0-9_-]{100,512}$/.test(raw) ||
        /^https:\/\/shared\.fastly\.steamstatic\.com\/community_assets\/images\/apps\/[1-9]\d{0,9}\/[a-f0-9]{40}\.jpg$/.test(raw) ||
        /^https:\/\/clan\.fastly\.steamstatic\.com\/images\/[1-9]\d{0,9}\/[a-f0-9]{40}\.png$/.test(raw) ||
        /^https:\/\/store\.fastly\.steamstatic\.com\/public\/images\/loyalty\/reactions\/still\/\d{1,4}\.png\?v=\d{1,4}$/.test(raw) ||
        /^https:\/\/community\.fastly\.steamstatic\.com\/public\/images\/(?:skin_1\/(?:forum_icon_Comments|forum_icon_Unread|icon_PinnedPost|iconRules)\.png|\/sharedfiles\/guides\/categories\/strategy_\w+_default\.png\?v=2)$/.test(raw))
        return raw.replace(".fastly.",".akamai.");
    if (!raw.startsWith(fast + "/")) return null;
    const suffix = raw.slice(fast.length);
    if (/^\/store_item_assets\/steam\/clusters\/seasonalsales\/[a-f0-9]{24}\/[a-f0-9]{40}\/(?:page_bg|tiled_bg)(?:_mobile)?(?:_alt)?_[a-z]+\.(?:jpg|webp)(?:\?t=\d{1,16})?$/.test(suffix))
        return akamai + suffix;
    return /^\/store_item_assets\/steam\/(?:apps|bundles|subs|packages)\/[1-9]\d{0,9}\/(?:[a-zA-Z0-9_-]+\/){0,3}[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.(?:jpg|jpeg|png|webp|avif)(?:\?t=\d{1,16})?$/.test(suffix)
        ? akamai + suffix : null;
}

export function picture(raw: string, set: boolean, market=false, mode:CDN="akamai"): string | null {
    if (!validCDN(mode) || mode==="steam" || raw.length > 4096 || /[\r\n]/.test(raw)) return null;
    // Validate each entire candidate against the original one-way allowlist.
    function map(url:string) {
        const canonical=url.replace(".akamai.steamstatic.com/",".fastly.steamstatic.com/");
        const other=image(canonical,market);
        if (!other || (url!==canonical && url!==other)) return null;
        return mode==="fastly"?canonical:other;
    }
    if (!set) {const to=map(raw);return to===raw?null:to;}
    let changed=false;
    const result: string[] = [];
    for (const part of raw.split(",")) {
        const m = /^(\S+)(\s+(?:\d+w|\d+(?:\.\d+)?x))?$/.exec(part.trim());
        if (!m) return null;
        const rewritten=map(m[1]);
        if(rewritten!==m[1]) changed=true;
        if (!rewritten) return null;
        result.push(rewritten + (m[2] ?? ""));
    }
    return changed ? result.join(", ") : null;
}

// Accept one CSSOM URL only. Never rewrite the entire style attribute.
export function background(value: string, market=false, mode:CDN="akamai") {
    const match = /^url\(\s*(["']?)(https:\/\/[^\s"')]+)\1\s*\)$/.exec(value);
    return match ? picture(match[2],false,market,mode) : null;
}
