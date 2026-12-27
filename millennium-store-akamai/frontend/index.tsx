import {comparison,requests} from "./compare";
import {journal} from "./journal";
import {preference} from "./preference";
import {names,hostNote} from "../cdn";
import { library } from "./library";
import { definePlugin } from "millennium";
import { useState, useEffect } from "react";
import { Gate, UNKNOWN, ACTIVE } from "./gate";
import {connection} from "./connection";
import {age,stages} from "./diagnostics";
import {groups,Section,covers,palette as p,scopeNote,hintText,akamaiNote} from "../stats";

let bench:ReturnType<typeof comparison>|undefined;
let prefs:ReturnType<typeof preference>|undefined;
let report:ReturnType<typeof journal>|undefined;
let desktop:ReturnType<typeof library>|undefined;
let browser:ReturnType<typeof connection>|undefined;
let showStats=false;
let gate:Gate|undefined;
let dispose:(()=>void)|undefined;

const hint={color:p.muted,fontSize:13,lineHeight:1.35};
const heading={color:p.accent,fontWeight:650,fontSize:14,margin:"10px 0 4px"};
const grid={display:"grid",gap:4,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,110px),1fr))"};
const focus={
    onFocus:(e:React.FocusEvent<HTMLElement>)=>{e.currentTarget.style.outline="2px solid #84e2ff";},
    onBlur:(e:React.FocusEvent<HTMLElement>)=>{e.currentTarget.style.outline="";}
};
function group(section:Section) {
    return <div key={section.title}><div style={heading}>{section.title}</div>
        <div style={{display:"grid",gap:3,gridTemplateColumns:"minmax(0,1fr)"}}>
        {section.rows.map(([label,value,desc])=>
            <details key={label} style={{background:p.card,borderRadius:6,minWidth:0}}>
                <summary {...focus} style={{cursor:"pointer",lineHeight:1.3,listStyle:"none",padding:"5px 8px",
                    display:"flex",flexDirection:"row-reverse",alignItems:"center",justifyContent:"space-between",gap:2}}>
                    <strong style={{fontSize:16,color:p.accent,fontVariantNumeric:"tabular-nums"}}>{value}</strong>
                    <span style={{fontSize:14}}>{label}</span>
                </summary>
                <div style={{...hint,padding:"4px 6px 7px"}}>{desc}</div>
            </details>)}</div></div>;
}
function Settings() {
    const [,refresh]=useState(0);
    const update=()=>refresh(v=>v+1);
    useEffect(()=>{
        const timer=window.setInterval(update,500);
        return ()=>{window.clearInterval(timer);bench?.cancel();};
    },[]);
    const [help,explain]=useState("");
    const state=gate?.status()??UNKNOWN;
    const {stage,sample,fresh,lastIssue}=browser?.view()??{stage:"P0",lastIssue:undefined,sample:undefined,fresh:false};
    const live=fresh && state===ACTIVE;
    const lib=desktop?.status();
    const speed=bench?.view(),verified=state===ACTIVE && report?.available();
    const cfg=prefs?.state(),mode=prefs?.get()??"steam",log=report?.status();
    const ordinary=["OK","B1","B2","P0","D0"].includes(stage);
    const toggle=(label:string,enabled:boolean,change:(v:boolean)=>void)=>
        <button {...focus} type="button" role="switch" aria-checked={enabled}
            style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,
                textAlign:"left",width:"100%",boxSizing:"border-box",padding:"6px 8px",
                borderRadius:8,border:"1px solid #52728b",color:p.text,background:p.card,
                font:"inherit",whiteSpace:"normal",cursor:"pointer"}}
            onClick={()=>{change(!enabled);update();}}>
            <span>{label}</span><strong style={{color:enabled?p.accent:p.muted}}>{enabled?"Вкл":"Выкл"}</strong>
        </button>;
    return <div style={{background:p.base,color:p.text,font:"15px/1.45 'Segoe UI',sans-serif",
        padding:9,borderRadius:12,maxHeight:"min(750px, 94vh)",overflowY:"auto",boxSizing:"border-box",
        minWidth:0,width:"100%",overflowWrap:"anywhere",whiteSpace:"normal"}}>
        <div style={{...hint,letterSpacing:1}}>STORE AKAMAI · 0.4.0</div>
        <div style={{...grid,margin:"4px 0 6px"}}>
            <div><div style={hint}>Плагин</div><b style={{color:state===ACTIVE?"#87efc0":"#ffcf81"}}>{state}</b></div>
            <div><div style={hint}>Страница{ordinary?"":" · "+stage}</div><b style={{color:live?"#87efc0":ordinary?p.muted:"#ffcf81"}}>{stages[stage]}</b></div>
        </div>
        {sample?<div style={{marginBottom:6}}>
            <b>{live?"Сейчас":"Прошлая сводка"} · {sample.section}</b>
            <div style={hint}>Обновлено {age(sample.time)}</div>
        </div>:<p style={hint}>Сводки ещё нет. Откройте поддерживаемый раздел в главном окне Steam.</p>}
        <div style={{display:"grid",gap:7}}>
            {toggle("Ручная пауза",gate?.manual??false,value=>{if(gate){gate.manual=value;gate.report();}})}
            {toggle("Автопоказ на 5 секунд",showStats,value=>{showStats=value;})}
            <div style={{...hint,background:p.card,padding:6,borderRadius:6}}>
                Akamai и Fastly с этого ПК · {requests} загрузок обложек
                <button type="button" style={{display:"block",width:"100%",marginTop:4,padding:6,border:"1px solid #52728b",borderRadius:6,background:p.base,color:p.accent,cursor:"pointer"}}
                    disabled={!speed?.running && !verified}
                    onClick={()=>{if(speed?.running)bench?.cancel();else void bench?.start();update();}}>
                    {speed?.running?"Отменить · "+speed.done+"/"+requests:"Сравнить CDN"}</button>
                {state===ACTIVE && !verified && <div>Вход не подтверждён</div>}
                {speed?.running && <progress style={{width:"100%"}} max={requests} value={speed.done}/>}
                {speed && !speed.running && <div>Медиана полной загрузки · пар {speed.pairs}
                    <div>Akamai · {speed.a}</div><div>Fastly · {speed.f}</div>
                    <b style={{color:p.accent}}>{speed.note}</b>
                    <div>Выберите вручную. Скорость видео и игр может отличаться.</div>
                </div>}
            </div>
            <label style={{...hint,display:"flex",alignItems:"center",gap:6}}>CDN
                <select value={mode} disabled={!cfg?.ready || cfg.saving}
                    style={{flex:1,minWidth:0,padding:5,background:p.card,color:p.text,fontSize:15}}
                    onChange={e=>{void prefs?.choose(e.currentTarget.value);update();}}>
                    {Object.entries(names).map(([id,label])=><option key={id} value={id}>{label}</option>)}
                </select>
            </label>
            <div style={hint}>{!cfg?.ready?"Чтение настройки…":cfg.failed?"Настройка не сохранена. Выберите CDN повторно.":cfg.saving?"Сохранение…":"Для новых и ожидающих загрузок"}
                {sample && <div>{hostNote(mode,sample.counts.aka,sample.counts.fast).replace("сейчас",live?"сейчас":"в прошлой сводке")}</div>}
            </div>
        </div>
        <div style={{...hint,color:"#ffe0a1",fontWeight:600,marginTop:8}}>{hintText}</div>
        {lastIssue && lastIssue!==stage && !["C3","D0"].includes(lastIssue) &&
            <div style={hint}>Последняя проверка · {lastIssue} · {stages[lastIssue]}</div>}
        {sample && <div>
            {groups(sample.counts,sample.section,sample.mode).map(section=>{
                if(!section.lead)return <details key={section.title}><summary style={heading}>{section.title}</summary>{group({...section,title:""})}</details>;
                const active=section.rows.find(([label])=>help===label);
                return <div key="state">
                    <div style={heading}>{live?section.title:section.title.replace("сейчас","при последнем ответе")}</div>
                    <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:3}}>
                        {section.rows.map(([label,value])=>
                            <button key={label} {...focus} type="button" aria-expanded={help===label}
                                onClick={()=>explain(help===label?"":label)}
                                style={{font:"inherit",textAlign:"center",whiteSpace:"normal",border:0,cursor:"pointer",
                                    background:p.card,borderRadius:6,color:p.text,minWidth:0,padding:"6px 1px"}}>
                                <strong style={{color:p.accent,fontSize:22,display:"block",fontVariantNumeric:"tabular-nums"}}>{value}</strong>
                                <span style={{fontSize:12}}>{label}</span>
                            </button>)}
                    </div>
                    {active && <div style={{...hint,marginTop:5}}>{active[2]}</div>}
                </div>;
            })}
            {sample.fastly && <div style={hint}>В ссылке запрошен Fastly.</div>}
            {sample.akamai && <div style={{color:p.accent,fontSize:14,marginTop:6}}>{akamaiNote}</div>}
            <div style={{...hint,marginTop:6}}>{scopeNote}</div>
        </div>}
        <details style={{marginTop:8}}>
            <summary style={heading}>Диагностика · {log?(log.recording?"идёт":"остановлена"):"выкл"}</summary>
            <div style={hint}>Только публичный магазин. До 120 строк в памяти. Через 10 минут, при смене входа или паузе отчёт стирается. Отправки нет.</div>
            {!log && <button type="button" disabled={!verified} onClick={()=>{report?.start();update();}}>Начать сбор</button>}
            {!log && state===ACTIVE && !verified && <div style={hint}>Вход не подтверждён клиентом</div>}
            {log && <div style={{display:"grid",gap:4}}>
                <div>До удаления {log.left} с · {log.size}/120</div>
                {log.recording?<button onClick={()=>{report?.stop();update();}}>Остановить для просмотра</button>:<div>
                    <button onClick={()=>report?.show()}>Показать отчёт</button>
                    <textarea readOnly ref={report?.ref} rows={6} aria-label="Отчёт" style={{width:"100%",boxSizing:"border-box"}}
                        onCopy={e=>{if(!report?.canCopy())e.preventDefault();}}/>
                    <div style={hint}>Проверьте текст. Системный буфер может синхронизироваться и сохранять историю.</div>
                    <button onClick={()=>report?.copy()}>Копировать отчёт</button>
                </div>}
                <button onClick={()=>{report?.erase();update();}}>Стереть</button>
            </div>}
        </details>
        <div style={heading}>Библиотека</div>
        <div style={hint}>{lib?.lastSeen!==undefined?"Распознана · "+age(lib.lastSeen):lib?.lastState??"Нет подтверждения"}</div>
        {lib && lib.lastSeen!==undefined && group(covers(lib.total,lib.restored))}
        <div style={{...hint,marginTop:8}}>На странице · Ctrl+Shift+K или Alt+Shift+K</div>
    </div>;
}

export default definePlugin(()=>{
    const panel=()=>({title:"Store Akamai",icon:<span>A</span>,content:<Settings/>,onDismount:dispose!});
    if(gate && dispose) return panel();
    const monitor=gate=new Gate();
    const log=report=journal(()=>monitor.allowed(),()=>bench?.cancel());
    const speed=bench=comparison(log.identity,()=>monitor.allowed());
    const cfg=prefs=preference(()=>{page.pause();local.switchMode();});
    const local=desktop=library(()=>monitor.allowed(),cfg.get);
    const page=browser=connection(()=>monitor.allowed(),()=>showStats,cfg.get,log);
    monitor.onPause=()=>{speed.cancel();log.erase();page.pause();try{local.stop();}catch{/* destroyed popup */}};
    const timer=window.setInterval(()=>{void monitor.sample().then(()=>{
        if(monitor.allowed() && cfg.state().ready){speed.guard();log.guard();local.tick();void page.tick();}
    });},500);
    void monitor.sample();
    const invalidate=()=>monitor.invalidate();
    window.addEventListener("pagehide",invalidate);
    window.addEventListener("pageshow",invalidate);
    dispose=()=>{
        clearInterval(timer);
        speed.cancel();log.close();cfg.close();page.stop();monitor.stop();
        if(gate===monitor){bench=undefined;prefs=undefined;report=undefined;gate=undefined;desktop=undefined;browser=undefined;showStats=false;}
        window.removeEventListener("pagehide",invalidate);
        window.removeEventListener("pageshow",invalidate);
    };
    return panel();
});
