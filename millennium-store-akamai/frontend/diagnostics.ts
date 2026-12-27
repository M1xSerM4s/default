// One volatile snapshot, never a list of documents. No page-supplied strings.
const labels = ["Магазин","Каталог","Мастерская","Сообщество","Площадка","Профиль","Новости"];
let request: {time:number; permitted:boolean} | undefined;
let sample: {time:number; values:number[]} | undefined;
export function forget() { request=sample=undefined; }
export function asked(permitted:boolean) {
    request={time:Date.now(),permitted};
}
export function record(values:number[]) {
    const now=Date.now();
    if (!request?.permitted || now<request.time || now-request.time>=850 ||
        values.length!==9 || !values.every(n=>Number.isSafeInteger(n) && n>=0 && n<=65535) ||
        values[0]>=labels.length || (sample && now>=sample.time && now-sample.time<1000)) return false;
    sample={time:now,values};
    return true;
}
export function diagnostics() {
    if (!request) return "WebKit · нет запросов с момента запуска плагина";
    const now=Date.now();
    const elapsed=now-request.time;
    const age=(ms:number)=>ms<0 ? "время неизвестно" : Math.floor(ms/1000)+" с назад";
    const status=elapsed<0 || elapsed>=8000 ? "нет свежей связи" : "запрос получен";
    const header="WebKit · "+status+" · "+age(elapsed)+
        (request.permitted ? " · разрешено" : " · отказ");
    if (!sample) return header+"\nСводки от страницы ещё нет";
    const [area,links,images,sets,lazy,backgrounds,priority,rescued,restored]=sample.values;
    return header+"\nПоследняя сводка · "+labels[area]+" · "+age(now-sample.time)+
        "\nСсылки "+links+" · IMG "+images+" · srcset "+sets+" · отложенные "+lazy+
        "\nФоны "+backgrounds+" · приоритет "+priority+" · резерв "+rescued+" · возвраты "+restored;
}
