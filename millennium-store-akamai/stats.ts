export const labels=["Магазин","Каталог","Мастерская","Сообщество","Площадка","Профиль","Новости"];
export const metrics=()=>({loaded:0,pending:0,errors:0,images:0,confirmed:0,sets:0,lazy:0,backgrounds:0,
    restored:0,priority:0,tried:0,rescued:0,links:0});
export type Counts=ReturnType<typeof metrics>;
export type Section={title:string; rows:[string,number,string][]};
export function groups(c:Counts):Section[] {
    return [
        {title:"Картинки на момент сводки",rows:[
            ["Загрузились",c.loaded,"Браузер получил изображение с ненулевой шириной, включая кеш."],
            ["Ожидаются",c.pending,"Загрузка не завершена или ещё отложена браузером."],
            ["С ошибкой",c.errors,"Загрузка завершилась без изображения. После восстановления число может уменьшиться."]
        ]},
        {title:"Действия с начала документа",rows:[
            ["Адреса картинок",c.images,"Сколько раз подставлен адрес Akamai. Это попытки, успех здесь не учитывается."],
            ["Загрузки после замены",c.confirmed,"Браузер подтвердил загрузку с подставленного прямого адреса. Включает кеш и отложенные картинки, без фонов и наборов размеров."],
            ["Наборы размеров",c.sets,"Изменённые списки вариантов. Браузер сам выбирает размер."],
            ["Отложенные адреса",c.lazy,"Подготовлены для будущей загрузки при прокрутке."],
            ["Фоны",c.backgrounds,"Новый фон установлен после успешной пробной загрузки."],
            ["Приоритет",c.priority,"Просьбы к браузеру раньше загрузить ближайшие миниатюры."],
            ["Проверки резерва",c.tried,"Начаты пробные загрузки для зависших или повреждённых миниатюр."],
            ["Резерв применён",c.rescued,"Запасная копия загрузилась и её адрес подставлен."],
            ["Возвраты",c.restored,"Возвращены исходные адреса или списки после ошибки или ожидания."]
        ]},
        {title:"Переходы по магазину",rows:[
            ["Ссылки подготовлены",c.links,"Добавлен параметр сервера. Это не клики и не загрузки картинок."]
        ]}
    ];
}
export const scopeNote="Учтены обычные картинки с адресом вне форм и служебных блоков, без фонов. Одно изображение может участвовать в нескольких действиях.";
export function covers(total:number, restored:number):Section {
    return {title:"Библиотека · с запуска плагина",rows:[
        ["Замены обложек",total,"Подстановки адреса для видимых сетевых обложек. Локальные файлы пропускаются."],
        ["Возвраты обложек",restored,"Исходный сервер восстановлен после ошибки."]
    ]};
}
export const palette={base:"#102033",card:"#1c344c",muted:"#c5d5e6",accent:"#84e2ff",text:"#f4f9ff"};
export function popup(doc:Document,title:string,sections:Section[],note:string,close:()=>void) {
    const el=doc.createElement("aside");
    el.style.cssText="all:initial;position:fixed;top:10px;right:10px;z-index:2147483647;box-sizing:border-box;width:min(370px,calc(100vw - 20px));max-height:calc(100vh - 20px);overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;background:#102033;color:#f4f9ff;border:1px solid #537996;border-radius:14px;box-shadow:0 12px 36px #0008;padding:16px;font:15px/1.45 'Segoe UI',sans-serif;text-align:left";
    function item(parent:HTMLElement,tag:string,text:string,css="") {
        const node=doc.createElement(tag);
        node.style.cssText="all:unset;display:block;box-sizing:border-box;color:inherit;font:inherit;"+css;
        node.textContent=text;
        parent.append(node);
        return node;
    }
    const button=item(el,"button","×","float:right;cursor:pointer;text-align:center;font-size:22px;width:32px;background:#294963;border-radius:8px");
    button.setAttribute("aria-label","Закрыть статистику");
    button.onclick=close;
    item(el,"div","Store Akamai 0.3.0","color:#84e2ff;font-weight:600");
    item(el,"div",title,"font-size:19px;font-weight:650");
    item(el,"div",note,"color:#c5d5e6;font-size:13px;margin:6px 0");
    for(const section of sections){
        item(el,"div",section.title,"font-weight:650;margin:14px 0 5px;color:#84e2ff");
        for(const [label,value,desc] of section.rows){
            const row=item(el,"div","","display:grid;grid-template-columns:1fr auto;gap:2px 8px;background:#1c344c;border-radius:7px;padding:7px 10px;margin-top:4px");
            item(row,"span",label);
            item(row,"b",String(value),"font-weight:bold;font-variant-numeric:tabular-nums;color:#84e2ff");
            item(row,"div",desc,"grid-column:1/-1;font-size:13px;color:#c5d5e6");
        }
    }
    return el;
}
