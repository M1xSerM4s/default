import { prepare } from "./rules.ts";
import {pageKey} from "./address.ts";

export type Surface = "store" | "catalog" | "workshop" | "community" | "market" | "profile" | "news" | "wishlist" | "guides";
export const sections:Record<Surface,number>={store:0,catalog:1,workshop:2,community:3,market:4,profile:5,news:6,wishlist:7,guides:8};
const queryKeys = new Set(("id appid p page l cc snr sort sort_by order actualsort browsesort section " +
    "browsefilter bShowIncompatibleTags searchtext searchText requiredtags[] excludedtags[] " +
    "numperpage days period textsearch query start count filter tab view _cdn language " +
    "filetype childpublishedfileid searchtype onlypublic hubfilter hubcategory hubsubcategory " +
    "sort_column sort_dir category_730_Type[] category_730_Weapon[]").split(" "));

// This classifier never returns the route or identifiers to the client.
export function surface(url:URL):Surface | null {
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.href.length>4096) return null;
    if (pageKey(url.href)!==url.href) url=new URL(pageKey(url.href));
    const path = url.pathname;
    if (/^#scrollTop/i.test(url.hash) || /(?:secret|signature|password|token|session|auth|bearer|[a-z0-9]{32})/i.test(url.hash)) return null;
    if (url.hostname === "store.steampowered.com" && prepare(url.href)) return "store";
    if (!["store.steampowered.com","steamcommunity.com"].includes(url.hostname) ||
        !/^#?[\w.-]{0,64}$/.test(url.hash) || /(?:token|secret|session|oauth|login|overlay|trade|checkout|account|auth|inventory|chat|payment)/i.test(url.hash)) return null;
    for (const [key,value] of url.searchParams) {
        if (url.hostname==="steamcommunity.com" && /^\d{1,7}$/.test(value) && (
            key==="fp" && /^\/(?:app\/\d+\/|workshop\/)?discussions\//.test(path) ||
            /^(?:artpage|screenshotspage|allguidepage|discussionspage|workshopitemspage)$/.test(key) && /^\/app\/\d+\//.test(path)
        )) continue;
        if (key==="filterLanguage" && /^\/app\/\d+\//.test(path) && /^[a-z]{2,16}$/.test(value)) continue;
        if (!queryKeys.has(key) || !/^[\p{L}\p{M}\p{N} ._+,()-]{0,128}$/u.test(value) ||
            /(?:secret|signature|bearer|auth|token|session|private|friends|subscriptions|subscribed|password|tradeoffer|overlay|[a-z0-9]{32})/i.test(value)) return null;
    }
    const store=url.hostname==="store.steampowered.com";
    const restricted=store
        ? /^\/wishlist(?:\/(?:id\/[a-zA-Z0-9_-]{2,32}|profiles\/\d{17}))?\/?$/.test(path)
        : /^\/(?:id\/[a-zA-Z0-9_-]{2,32}|profiles\/\d{17})(?:\/(?:screenshots|images|recommended(?:\/\d+)?|guides))?\/?$/.test(path);
    if(restricted) {
        if (/\/(?:login|edit|settings|account|payment|trade|inventory|chat|checkout|overlay|oauth|my)(?:\/|$)/i.test(path) ||
            /(?:token|secret|session|signature|password|[a-z0-9]{32})/i.test(path) || url.hash) return null;
        // Only the confirmed, single literal sort on a store wishlist.
        const releaseSort=store && url.searchParams.getAll("sort").length===1 &&
            url.search.slice(1).split("&").includes("sort=releasedate");
        for (const [key,v] of url.searchParams) {
            if (key==="sort" && releaseSort && v==="releasedate") continue;
            if (key==="l" && /^[a-z]{2,16}$/.test(v) || key==="p" && /^\d{1,6}$/.test(v) ||
                key==="snr" && /^[0-9_]{1,60}$/.test(v) || key==="_cdn" && (v==="akamai" || v==="fastly")) continue;
            return null;
        }
        return store?"wishlist":"profile";
    }
    if (store) {
        if (/^\/news(?:\/(?:app|group)\/\d+(?:\/view\/\d+)?)?\/?$/.test(path)) return "news";
        if (/^\/(?:publisher\/[\w-]+|developer\/[\w-]+|franchise\/[\w-]+|curator\/\d+[\w-]*|explore|charts|greatondeck|points\/shop|free|demos|about)\/?$/.test(path)) return "catalog";
        return null;
    }
    if (/^\/market(?:\/search|\/listings\/\d+\/(?:[a-zA-Z0-9_.()!-]|%[a-f\d]{2}){1,240})?\/?$/i.test(path)) return "market";
    if (/^\/(?:workshop(?:\/browse)?|sharedfiles\/filedetails|workshop\/filedetails|app\/\d+\/workshop)\/?$/.test(path)) return "workshop";
    if (/^\/app\/\d+\/guides\/?$/.test(path)) return "guides";
    if (/^\/app\/\d+\/(?:allnews|news|announcements)\/?$/.test(path)) return "news";
    if (/^\/workshop\/discussions(?:\/\d+(?:\/\d+)?)?\/?$/.test(path)) return "community";
    if (/^\/games\/[\w-]+\/announcements(?:\/detail\/\d+)?\/?$/.test(path)) return "news";
    if (path === "/" || /^\/(?:app\/\d+(?:\/(?:reviews|negativereviews|positivereviews|screenshots|images|discussions(?:\/\d+(?:\/\d+)?)?))?|discussions(?:\/forum\/\d+(?:\/\d+)?)?|games\/[\w-]+)\/?$/.test(path)) return "community";
    return null;
}

// Only sized previews. No extra keys, duplicate keys or changed encoding.
// Host substitution is additionally limited to public rescue routes.
export function thumbnail(src:string):boolean {
    if (src.length>350 || !/^https:\/\/images\.steamusercontent\.com\/ugc\/\d{1,20}\/[A-Fa-f0-9]{40}\/\?/.test(src)) return false;
    const query = src.slice(src.indexOf("?")+1);
    if (query.includes("&&") && !/^imw=\d+&&ima=/.test(query)) return false;
    const seen = new Set<string>();
    for (const pair of query.replace("&&","&").split("&")) {
        const key = pair.split("=")[0];
        if (seen.has(key) || !/^(?:im[wh]=[1-9]\d{0,2}|im[wh]=1024|ima=fit|impolicy=Letterbox|imcolor=%23000000|letterbox=(?:true|false))$/.test(pair)) return false;
        seen.add(key);
    }
    return ["imw","ima","impolicy","imcolor","letterbox"].every(k=>seen.has(k));
}

export function rescueRoute(url:URL | Location) {
    return url.hostname === "steamcommunity.com" &&
        /^\/(?:workshop(?:\/browse)?|app\/\d+\/(?:workshop|guides|screenshots))\/?$/.test(url.pathname);
}
