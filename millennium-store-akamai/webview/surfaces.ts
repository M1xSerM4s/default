import { prepare } from "./rules";

export type Surface = "store" | "catalog" | "workshop" | "community" | "market" | "profile" | "news";
const queryKeys = new Set(("id appid p page l cc snr sort sort_by order actualsort browsesort section " +
    "browsefilter bShowIncompatibleTags searchtext searchText requiredtags[] excludedtags[] " +
    "numperpage days period textsearch query start count filter tab view _cdn language " +
    "filetype childpublishedfileid searchtype onlypublic hubfilter hubcategory hubsubcategory " +
    "sort_column sort_dir category_730_Type[] category_730_Weapon[]").split(" "));

// This classifier never returns the route or identifiers to the client.
export function surface(url:URL):Surface | null {
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.href.length>4096) return null;
    const path = url.pathname;
    if (url.hostname === "store.steampowered.com" && prepare(url.href)) return "store";
    if (!["store.steampowered.com","steamcommunity.com"].includes(url.hostname) ||
        !/^#?[\w.-]{0,64}$/.test(url.hash) || /(?:token|secret|session|oauth|login|overlay|trade|checkout|account|auth|inventory|chat|payment)/i.test(url.hash)) return null;
    for (const [key,value] of url.searchParams) {
        if (!queryKeys.has(key) || !/^[\p{L}\p{M}\p{N} ._+,()-]{0,128}$/u.test(value) ||
            /(?:token|session|private|friends|subscriptions|subscribed|password|tradeoffer|overlay|[a-z0-9]{32})/i.test(value)) return null;
    }
    if (url.hostname === "store.steampowered.com") {
        if (/^\/news(?:\/(?:app|group)\/\d+(?:\/view\/\d+)?)?\/?$/.test(path)) return "news";
        if (/^\/(?:wishlist(?:\/(?:id|profiles)\/[a-zA-Z0-9_-]+)?|publisher\/[\w-]+|developer\/[\w-]+|franchise\/[\w-]+|curator\/\d+[\w-]*|explore|charts|greatondeck|points\/shop|free|demos|about)\/?$/.test(path)) return "catalog";
        return null;
    }
    if (/^\/market(?:\/search|\/listings\/\d+\/(?:[a-zA-Z0-9_.()!-]|%[a-f\d]{2}){1,240})?\/?$/i.test(path)) return "market";
    if (/^\/(?:workshop(?:\/browse)?|sharedfiles\/filedetails|workshop\/filedetails|app\/\d+\/workshop)\/?$/.test(path)) return "workshop";
    if (/^\/(?:id\/[\w-]{2,32}|profiles\/\d{17})(?:\/(?:screenshots|images|recommended(?:\/\d+)?|guides))?\/?$/.test(path)) return "profile";
    if (/^\/games\/[\w-]+\/announcements(?:\/detail\/\d+)?\/?$/.test(path)) return "news";
    if (path === "/" || /^\/(?:app\/\d+(?:\/(?:reviews|negativereviews|positivereviews|screenshots|images|guides|allnews|announcements|discussions(?:\/\d+(?:\/\d+)?)?))?|discussions(?:\/forum\/\d+(?:\/\d+)?)?|games\/[\w-]+)\/?$/.test(path)) return "community";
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
