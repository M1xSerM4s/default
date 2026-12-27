export type CDN="steam"|"fastly"|"akamai";
export function validCDN(value:unknown):value is CDN {
    return value==="steam" || value==="akamai" || value==="fastly";
}
export const names={steam:"Выбор Steam",akamai:"Akamai",fastly:"Fastly"};
export const hostNote=(mode:CDN,a:number,f:number)=>
    "Выбрано · "+names[mode]+" · Адреса изображений сейчас · Akamai "+(a+f?a:"—")+" · Fastly "+(a+f?f:"—")+". Фактический сервер неизвестен.";
