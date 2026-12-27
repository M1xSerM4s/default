import type {journal} from "./journal";
import {palette as p} from "../stats";
import {names} from "../cdn";

const muted:React.CSSProperties={color:"#bed3e5",fontSize:14,lineHeight:1.38};
const row:React.CSSProperties={display:"flex",justifyContent:"space-between",gap:5,alignItems:"center",flexWrap:"wrap"};
const primary:React.CSSProperties={font:"600 15px/1.3 'Segoe UI',sans-serif",width:"100%",boxSizing:"border-box",
    whiteSpace:"normal",padding:"9px 4px",cursor:"pointer",background:"linear-gradient(105deg,#78deff,#58adff)",
    color:"#062441",border:0,borderRadius:6};
const focus={
    onFocus:(e:React.FocusEvent<HTMLElement>)=>{e.currentTarget.style.outline="2px solid #fff";},
    onBlur:(e:React.FocusEvent<HTMLElement>)=>{e.currentTarget.style.outline="";}
};
function reveal(el?:HTMLElement,move=false){
    const box=el?.closest("details[data-report]");
    if(!box)return;
    box.ownerDocument.defaultView?.requestAnimationFrame(()=>{
        if(!box.isConnected)return;
        if(move)box.querySelector<HTMLElement>("button:not(:disabled)")?.focus({preventScroll:true});
        box.scrollIntoView({block:"start"});
    });
}
function triple(values:number[],offset:number){
    return <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:3}}>
        {["Готово","Ждут","Сбой"].map((label,i)=>
            <div key={label} style={{textAlign:"center",borderRadius:4,background:"#102337",padding:"4px 0"}}>
                <strong style={{display:"block",fontSize:18,color:["#86efc1","#ffe099","#ffb1aa"][i]}}>{values[offset+i]}</strong>
                <span style={{fontSize:13,color:p.muted}}>{label}</span>
            </div>)}
    </div>;
}
export function reportPanel(report:ReturnType<typeof journal>|undefined,verified:boolean,update:()=>void){
    const log=report?.status(),version=report?.version();
    const color=!log?p.muted:log.recording?"#ffe3a3":"#8af3cd";
    const action=(fn:()=>void)=>(e:React.MouseEvent<HTMLButtonElement>)=>{
        const el=e?.currentTarget;
        reveal(el,true);fn();update();
    };
    const pad=(v:number)=>String(v).padStart(2,"0");
    return <details data-report="true" style={{marginTop:8,background:"#142b42",borderRadius:9,
        border:"1px solid #4683ac",minWidth:0,overflowWrap:"anywhere",scrollMarginTop:8}}
        onToggle={e=>{if(e.currentTarget.open)reveal(e.currentTarget);}}>
        <summary {...focus} style={{padding:"9px 8px",color:"#a8e6ff",fontWeight:650,fontSize:15,cursor:"pointer"}}>
            <span style={{float:"right",fontSize:13,borderRadius:10,padding:"1px 8px",color,background:"#091e32"}}>
                {log?log.recording?"Запись":"Готово":"Выкл"}
            </span>Диагностика
        </summary>
        <div style={{padding:"1px 8px 9px",...muted}}>
            {!log?<div key="off" style={{display:"grid",gap:9}}>
                <div>В отчёте видны разделы Steam, CDN и числа. Без адресов, имён и порядка переходов.</div>
                <div>До 10 минут в памяти. При паузе или смене входа всё стирается. Отправка только вручную.</div>
                <button {...focus} type="button" disabled={!verified} style={{...primary,opacity:verified?1:.58}}
                    onClick={action(()=>report?.start(version!))}>Начать сбор</button>
                {!verified && <div>Нужны активный плагин и подтверждённый вход.</div>}
            </div>:<div key="session" ref={report?.summaryRef} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr)",gap:8}}>
                <div style={row}><span>До удаления</span><strong style={{fontVariantNumeric:"tabular-nums",color,fontSize:18}}>
                    {pad(Math.floor(log.left/60))}:{pad(log.left%60)}</strong></div>
                <div style={{height:5,borderRadius:5,background:"#091e32"}}>
                    <div style={{width:(log.size/120*100)+"%",height:"100%",borderRadius:5,background:color}}/>
                </div>
                <div style={{...row,fontSize:13}}><span>Записей {log.size}/120</span><span>Разделов {log.sections}</span></div>
                {log.recording?<button {...focus} type="button" style={primary}
                    onClick={action(()=>report?.stop(log.version))}>Остановить для просмотра</button>:<div style={{display:"grid",gap:7,minWidth:0}}>
                    {!log.shown && <button {...focus} type="button" style={primary}
                        onClick={action(()=>report?.show(log.version))}>Показать отчёт</button>}
                    <textarea {...focus} readOnly ref={report?.ref} rows={8} aria-label="Отчёт" wrap="soft"
                        style={{display:log.shown?"block":"none",width:"100%",minWidth:0,boxSizing:"border-box",borderRadius:6,
                            color:"#e3f3ff",background:"#071a2b",border:"1px solid #527792",padding:8,resize:"vertical",
                            font:"14px/1.42 Consolas,monospace",whiteSpace:"pre-wrap",overflowWrap:"anywhere",overflowX:"hidden"}}
                        onCopy={e=>{if(!report?.canCopy(log.version))e.preventDefault();}}/>
                    {log.shown && <div>Проверьте текст. Буфер обмена может сохранять историю и синхронизироваться.</div>}
                    <button {...focus} type="button" disabled={!log.canCopy} style={{...primary,display:log.shown?"block":"none",opacity:log.canCopy?1:.6}}
                        onClick={()=>{report?.copy(log.version);update();}}>Копировать отчёт</button>
                    {log.shown && <div role="status" style={{color:log.copyState==="Отчёт скопирован"?"#8af3cd":"#ffe3a3"}}>
                        {!log.size?"Копировать нечего":log.copyState || "Можно выделить текст и нажать Ctrl+C."}</div>}
                </div>}
                <button {...focus} type="button" style={{...primary,background:"#142b42",color:p.muted,border:"1px solid #45637b",padding:6}}
                    onClick={action(()=>{if(report?.version()===log.version)report.erase();})}>Стереть</button>
                {!log.groups && <div>{log.errors?"Есть коды сбоев подключения.":"Нет снимков. Откройте поддерживаемый раздел во время записи."}</div>}
                {log.groups>0 && <div>Последний снимок каждой группы. В профиле, желаемом и библиотеке — только обложки.</div>}
                {log.cards.map(card=><div key={card.title+card.mode} style={{background:"#203f5b",borderRadius:7,padding:7}}>
                    <div style={{...row,marginBottom:6}}><b style={{color:p.text,fontSize:15}}>{card.title}</b>
                        <span style={{fontSize:13,color:p.accent}}>{names[card.mode]}</span></div>
                    {card.last.slice(0,3).some(Boolean)?triple(card.last,0):<div>Нет подходящих статичных картинок</div>}
                    {card.ugc && <div style={{marginTop:6}}>Превью{card.last.slice(3).some(Boolean)?triple(card.last,3):" · нет данных"}</div>}
                    <div style={{marginTop:6,fontSize:13}}>Замен {card.changes} · Возвратов {card.returns}</div>
                </div>)}
                <details><summary style={{color:p.accent,cursor:"pointer"}} {...focus}>Как читать числа</summary>
                    Пик указан отдельно для каждого состояния. Действия считаются после первого снимка. Фоны в снимок не входят.
                </details>
            </div>}
        </div>
    </details>;
}
