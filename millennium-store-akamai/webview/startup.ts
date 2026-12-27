import {surface,Surface} from "./surfaces";

export function current():Surface|null {
    try {
        if(window!==window.top || window.opener || document.hidden || !document.body ||
            document.readyState==="loading" || /overlay|gamepad/i.test(navigator.userAgent+" "+window.name) ||
            !/Valve Steam Client\b/i.test(navigator.userAgent)) return null;
        return surface(new URL(location.href));
    } catch { return null; }
}
