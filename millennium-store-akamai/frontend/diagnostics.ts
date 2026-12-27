import {labels,metrics,type Counts} from "../stats.ts";

export const stages={
    P0:"Обработка приостановлена", B0:"Клиент не видит браузер",
    B1:"Вкладка не активна", B2:"Главное окно не подтверждено",
    B3:"Раздел вне области обработки", A0:"API Millennium недоступен",
    A1:"API не ответил вовремя", T0:"Страница ещё не найдена",
    T1:"Несколько одинаковых страниц", T2:"Не удалось запросить список страниц",
    C0:"Не удалось подключиться", C1:"Не удалось создать изолированную среду",
    C2:"Модуль графики не запустился", C3:"Документ сменился или связь прервалась",
    D0:"Страница скрыта или загружается", D1:"Защищённая страница",
    D2:"Ошибка обработки", OK:"Подключена"
};
export type Stage=keyof typeof stages;
export function decode(data:unknown) {
    const counts=metrics();
    const keys=Object.keys(counts) as (keyof Counts)[];
    if (!Array.isArray(data) || data.length!==keys.length+1 || !Array.from(data).every(n=>
        Number.isSafeInteger(n) && n>=0 && n<=1000000) || data[0]>=labels.length) return undefined;
    keys.forEach((key,i)=>counts[key]=data[i+1]);
    return {section:labels[data[0]], counts};
}
export type Sample=NonNullable<ReturnType<typeof decode>> & {time:number;akamai:boolean;fastly:boolean;mode:import("../cdn").CDN};
export function age(time:number) {
    const delta=Date.now()-time;
    return delta<0?"давность неизвестна":delta<1000?"только что":Math.floor(delta/1000)+" с назад";
}
