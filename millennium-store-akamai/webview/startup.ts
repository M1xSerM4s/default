import { surface, Surface } from "./surfaces";

type Label = "Модуль · loading" | "Модуль · interactive" | "Модуль · complete" |
    "Модуль · нет документа" | "Вход main" | "Ожидание · клиент" | "Ожидание · документ" |
    "Ожидание · видимость" | "Ожидание · opener" | "Маршрут подтверждён" |
    "Выход · рамка" | "Выход · ожидание завершено" | "Защитная пауза" |
    "Ошибка запуска" | "Ошибка связи" | "Страница готова" | "Разрешение получено";
const printed = new Set<Label>();

export function route():Surface | null {
    try { return surface(new URL(location.href)); } catch { return null; }
}

function overlay() {
    return /overlay|gamepad/i.test(navigator.userAgent) || /overlay|gamepad/i.test(window.name);
}
export function trace(label:Label) {
    try {
        if (printed.has(label) || !route() || overlay()) return;
        printed.add(label);
        console.info("[Store Akamai] "+label);
    } catch { /* No diagnostic failure should prevent a retry. */ }
}

// Module evaluation precedes Starlight's call to the default export. Only
// fixed markers are emitted, and never on an unclassified route.
export function moduleMarker() {
    try {
        const state = typeof document==="undefined" ? null : document.readyState;
        trace(state==="loading" ? "Модуль · loading" : state==="interactive" ?
            "Модуль · interactive" : state==="complete" ? "Модуль · complete" : "Модуль · нет документа");
    } catch { trace("Ошибка запуска"); }
}

export function current():Surface | null {
    try {
        const area=route();
        if (!area || overlay()) return null;
        if (window!==window.top) { trace("Выход · рамка"); return null; }
        if (window.opener) { trace("Ожидание · opener"); return null; }
        if (!/Valve Steam Client\b/i.test(navigator.userAgent)) { trace("Ожидание · клиент"); return null; }
        return area;
    } catch { trace("Ошибка запуска"); return null; }
}

// A retry is not a grant. On a provisional or unrecognized address, the
// only permitted activity is a bounded, URL-only timer. In particular we
// never register an event listener to learn about another site's navigation.
export function canWait() {
    if (window!==window.top) return false;
    if (location.href==="about:blank" || location.href.startsWith("data:text/")) return true;
    if (location.origin!=="https://store.steampowered.com" &&
        location.origin!=="https://steamcommunity.com") return false;
    if (/^\/(?:account|login|checkout|cart|agecheck|chat|tradeoffer|trade|inventory|my|openid|oauth|privacy|payment|support)(?:\/|$)/i.test(location.pathname)) return false;
    return true;
}
export function ready() {
    return typeof document!=="undefined" && !!document.body &&
        (document.readyState==="interactive" || document.readyState==="complete");
}
