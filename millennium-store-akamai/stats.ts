export const labels=["Магазин","Каталог","Мастерская","Сообщество","Площадка","Профиль","Новости","Список желаемого","Руководства"];
export const metrics=()=>({loaded:0,pending:0,errors:0,images:0,confirmed:0,sets:0,lazy:0,backgrounds:0,
    restored:0,priority:0,tried:0,rescued:0,links:0});
export type Counts=ReturnType<typeof metrics>;
export type Section={title:string; lead?:boolean;rows:[string,number,string][]};
export const hintText="Нажмите на показатель, чтобы узнать, как он считается";
export const akamaiNote="В ссылке запрошен Akamai. Сервер выбирает Steam.";
export const scopeNote="Ноль замен — это нормально, если картинки уже загрузились или используют Akamai.";
export function groups(c:Counts,section:string):Section[] {
    const limited=section==="Профиль" || section==="Список желаемого";
    const preview=section==="Мастерская" || section==="Руководства" || section==="Сообщество";
    const rows:Section["rows"]=[
        ["Запросы через Akamai",c.images,"Сколько раз подставлен прямой адрес Akamai. Это попытки. Браузер может взять картинку из кэша или отменить запрос."],
        ["Загрузка подтверждена",c.confirmed,"Число успешных загрузок с подставленного прямого адреса, включая кэш и отложенные картинки. Без наборов размеров, фонов и резерва."],
    ];
    if(!limited) rows.push(
        ["Наборы размеров",c.sets,"Изменённые списки адресов. Один список считается один раз за замену. Размер выбирает браузер."],
        ["Отложенные адреса",c.lazy,"Число адресов и списков, подготовленных для будущей загрузки при прокрутке."],
        ["Загруженные фоны",c.backgrounds,"Сколько фонов подставлено после успешной пробной загрузки."]);
    if(preview) rows.push(
        ["Повышен приоритет",c.priority,"Сколько раз браузеру предложили раньше загрузить ближайшую миниатюру."],
        ["Проверки резерва",c.tried,"Сколько пробных загрузок начато для зависших или повреждённых миниатюр."],
        ["Резерв применён",c.rescued,"Запасная копия успешно загрузилась и её адрес подставлен вместо картинки или фона. Это не подтверждение показа на экране."]);
    rows.push(["Возвраты",c.restored,"Сколько исходных адресов или списков восстановлено после ошибки или долгого ожидания."]);
    const result:Section[]=[
        {title:limited?"Обложки сейчас":"Картинки сейчас",lead:true,rows:[
            ["Загружено",c.loaded,"Браузер уже показал или подготовил эти изображения, в том числе из кэша. Учитываются и картинки за краем экрана, без фонов."],
            ["Ожидают",c.pending,"Изображения ещё загружаются или ждут прокрутки."],
            ["Ошибки",c.errors,"Столько картинок сейчас не загрузилось. После восстановления число может уменьшиться."]
        ]},
        {title:"С открытия страницы",rows}
    ];
    if(section==="Магазин")result.push({title:"Переходы",rows:[
        ["Ссылки подготовлены",c.links,"Сколько раз в ссылку добавлен параметр сервера. Переходы и картинки здесь не считаются."]
    ]});
    return result;
}
export function covers(total:number,restored:number):Section {
    return {title:"С запуска плагина",rows:[
        ["Замены обложек",total,"Сколько раз подставлен адрес видимой сетевой обложки. Локальные файлы пропускаются."],
        ["Возвраты обложек",restored,"Сколько раз исходный сервер восстановлен после ошибки."]
    ]};
}
export const palette={base:"#102033",card:"#1c344c",muted:"#c5d5e6",accent:"#84e2ff",text:"#f4f9ff"};
export function popup(doc:Document,title:string,sections:Section[],note:string,close:()=>void) {
    const el=doc.createElement("aside");
    el.setAttribute("aria-label","Статистика Store Akamai");
    el.style.cssText="all:initial;display:block;position:fixed;top:10px;right:10px;z-index:2147483647;box-sizing:border-box;width:min(388px,calc(100vw - 20px));max-height:calc(100vh - 20px);overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;overflow-anchor:none;background:#102033;color:#f4f9ff;border:1px solid #537996;border-radius:14px;box-shadow:0 12px 36px #0008;padding:14px;font:15px/1.35 'Segoe UI',sans-serif;text-align:left";
    function item(parent:HTMLElement,tag:string,text:string,css="") {
        const node=doc.createElement(tag);
        node.style.cssText="all:unset;display:block;box-sizing:border-box;color:inherit;font:inherit;"+css;
        node.textContent=text;
        parent.append(node);
        return node;
    }
    function button(parent:HTMLElement,text:string,css:string){
        const node=item(parent,"button",text,"cursor:pointer;"+css) as HTMLButtonElement;
        node.type="button";
        node.onfocus=()=>{node.style.outline="2px solid #84e2ff";node.style.outlineOffset="-2px";};
        node.onblur=()=>{node.style.outline="";};
        return node;
    }
    const x=button(el,"×","float:right;text-align:center;font-size:22px;width:32px;background:#294963;border-radius:8px");
    x.setAttribute("aria-label","Закрыть статистику");
    x.onclick=close;
    el.onkeydown=e=>{if(e.key==="Escape")close();};
    item(el,"div","Store Akamai 0.3.1","color:#84e2ff;font-weight:600");
    item(el,"div",title,"font-size:18px;font-weight:650");
    if(note)item(el,"div",note,"color:#c5d5e6;font-size:13px;margin:4px 0");
    item(el,"div",hintText,"color:#ffe0a1;font-weight:600;font-size:14px;margin:8px 0");
    const values:HTMLElement[][]=[];
    sections.forEach(({title,rows,lead},i)=>{
        values.push([]);
        item(el,"div",title,"font-weight:650;margin:10px 0 5px;color:#84e2ff");
        const box=item(el,"div","","display:grid;gap:4px;grid-template-columns:"+
            (lead?"repeat(auto-fit,minmax(min(100%,82px),1fr))":"minmax(0,1fr)"));
        const help=item(el,"div","","display:none;font-size:14px;color:#e1eefb;margin:6px 0");
        let opened:HTMLButtonElement|undefined;
        for(const [label,value,desc] of rows){
            const row=button(box,"","width:100%;min-width:0;background:#1c344c;border-radius:7px;padding:6px 8px;"+
                (lead?"text-align:center;display:flex;flex-direction:column-reverse;align-items:center;":
                    "display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center"));
            row.setAttribute("aria-expanded","false");
            item(row,"span",label,"font-size:"+(lead?13:14)+"px");
            values[i].push(item(row,"b",String(value),"font-weight:700;font-variant-numeric:tabular-nums;color:#84e2ff;font-size:"+(lead?25:16)+"px"));
            row.onclick=()=>{
                opened?.setAttribute("aria-expanded","false");
                opened=opened===row?undefined:row;
                help.textContent=opened?label+" · "+desc:"";
                help.style.display=opened?"block":"none";
                opened?.setAttribute("aria-expanded","true");
            };
        }
    });
    if(sections[0].lead)item(el,"div",scopeNote,"color:#c5d5e6;font-size:13px;margin-top:9px");
    function update(next:Section[]) {
        next.forEach((group,i)=>group.rows.forEach(([,n],j)=>{
            const node=values[i][j];
            if(node.textContent!==String(n)) node.textContent=String(n);
        }));
    }
    return {el,update,focus:()=>x.focus({preventScroll:true})};
}
