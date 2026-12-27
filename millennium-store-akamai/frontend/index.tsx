import { library } from "./library";
import { definePlugin } from "millennium";
import { useState, useEffect } from "react";
import { Gate, UNKNOWN, ACTIVE } from "./gate";
import {connection} from "./connection";
import {age,stages} from "./diagnostics";
import {groups,Section,covers,palette as p,scopeNote} from "../stats";

let desktop:ReturnType<typeof library>|undefined;
let browser:ReturnType<typeof connection>|undefined;
let showStats=false;
let gate:Gate|undefined;
let dispose:(()=>void)|undefined;

const hint={color:p.muted,fontSize:13,lineHeight:1.45};
const heading={color:p.accent,fontWeight:650,fontSize:15,margin:"15px 0 6px"};
const grid={display:"grid",gap:6,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,145px),1fr))"};
function group(section:Section) {
    return <div key={section.title}><div style={heading}>{section.title}</div>
        <div style={grid}>{section.rows.map(([label,value,desc])=>
            <details key={label} style={{background:p.card,borderRadius:8,padding:"9px 10px",minWidth:0}}>
                <summary style={{cursor:"pointer",lineHeight:1.4}}>
                    <strong style={{fontSize:20,color:p.accent}}>{value}</strong>
                    <div style={{fontSize:14}}>{label}</div>
                </summary>
                <div style={{...hint,marginTop:5}}>{desc}</div>
            </details>)}</div></div>;
}
function Settings() {
    const [,refresh]=useState(0);
    const update=()=>refresh(v=>v+1);
    useEffect(()=>{
        const timer=window.setInterval(update,500);
        return ()=>window.clearInterval(timer);
    },[]);
    const state=gate?.status()??UNKNOWN;
    const {stage,sample,fresh,lastIssue}=browser?.view()??{stage:"P0",lastIssue:undefined,sample:undefined,fresh:false};
    const live=fresh && state===ACTIVE;
    const lib=desktop?.status();
    const toggle=(label:string,enabled:boolean,change:(v:boolean)=>void)=>
        <button type="button" role="switch" aria-checked={enabled}
            style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,
                textAlign:"left",width:"100%",boxSizing:"border-box",padding:"10px 12px",
                borderRadius:8,border:"1px solid #52728b",color:p.text,background:p.card,
                font:"inherit",whiteSpace:"normal",cursor:"pointer"}}
            onClick={()=>{change(!enabled);update();}}>
            <span>{label}</span><strong style={{color:enabled?p.accent:p.muted}}>{enabled?"Вкл":"Выкл"}</strong>
        </button>;
    return <div style={{background:p.base,color:p.text,font:"15px/1.45 'Segoe UI',sans-serif",
        padding:12,borderRadius:12,maxHeight:"70vh",overflowY:"auto",boxSizing:"border-box",
        minWidth:0,width:"100%",overflowWrap:"anywhere",whiteSpace:"normal"}}>
        <div style={{...hint,letterSpacing:1}}>STORE AKAMAI · 0.3.0</div>
        <div style={{...grid,margin:"8px 0 12px"}}>
            <div><div style={hint}>Плагин</div><b style={{color:state===ACTIVE?"#87efc0":"#ffcf81"}}>{state}</b></div>
            <div><div style={hint}>Страница · {stage}</div><b style={{color:live?"#87efc0":"#ffcf81"}}>{stages[stage]}</b></div>
        </div>
        {sample?<div style={{marginBottom:10}}>
            <b>{live?"Сейчас":"Прошлая сводка"} · {sample.section}</b>
            <div style={hint}>Обновлено {age(sample.time)} · действия с начала документа</div>
        </div>:<p style={hint}>Сводки ещё нет. Откройте публичный раздел в главном окне Steam.</p>}
        <div style={{display:"grid",gap:7}}>
            {toggle("Ручная пауза",gate?.manual??false,value=>{if(gate){gate.manual=value;gate.report();}})}
            {toggle("Автопоказ на 5 секунд",showStats,value=>{showStats=value;})}
        </div>
        <div style={{...hint,marginTop:8}}>На странице нажмите Ctrl+Shift+K или Alt+Shift+K. Здесь нажмите на число для пояснения.</div>
        {lastIssue && lastIssue!==stage && <p style={hint}>Последняя проблема · {lastIssue} · {stages[lastIssue]}</p>}
        <div style={heading}>Библиотека</div>
        <div style={hint}>{lib?.lastSeen!==undefined?"Распознана · "+age(lib.lastSeen):lib?.lastState??"Нет подтверждения"}</div>
        {lib && group({...covers(lib.total,lib.restored),title:"С запуска плагина"})}
        {sample && <div>
            <div style={heading}>{live?"Текущая страница":"Прошлая сводка"} · {sample.section}</div>
            <div style={hint}>{scopeNote}</div>
            {groups(sample.counts).map(group)}
        </div>}
    </div>;
}

export default definePlugin(()=>{
    const panel=()=>({title:"Store Akamai",icon:<span>A</span>,content:<Settings/>,onDismount:dispose!});
    if(gate && dispose) return panel();
    const monitor=gate=new Gate();
    const local=desktop=library(()=>monitor.allowed());
    const page=browser=connection(()=>monitor.allowed(),()=>showStats);
    monitor.onPause=()=>{page.pause();try{local.stop();}catch{/* destroyed popup */}};
    const timer=window.setInterval(()=>{void monitor.sample().then(()=>{
        if(monitor.allowed()){local.tick();void page.tick();}
    });},500);
    void monitor.sample();
    const invalidate=()=>monitor.invalidate();
    window.addEventListener("pagehide",invalidate);
    window.addEventListener("pageshow",invalidate);
    dispose=()=>{
        clearInterval(timer);
        page.stop();monitor.stop();
        if(gate===monitor){gate=undefined;desktop=undefined;browser=undefined;showStats=false;}
        window.removeEventListener("pagehide",invalidate);
        window.removeEventListener("pageshow",invalidate);
    };
    return panel();
});
