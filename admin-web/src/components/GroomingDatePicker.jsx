import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

export const dateKey = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
const parse = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, 12); };
export function shiftDay(key, amount) { const d = parse(key); d.setDate(d.getDate() + amount); return dateKey(d); }
export function shiftMonth(key, amount) {
  const d = parse(key);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + amount + 1, 0).getDate();
  return dateKey(new Date(d.getFullYear(), d.getMonth() + amount, Math.min(d.getDate(), lastDay), 12));
}
export function monthDays(key) {
  const current = parse(key);
  const first = new Date(current.getFullYear(), current.getMonth(), 1, 12);
  first.setDate(1 - first.getDay());
  return Array.from({length: 42}, (_, index) => shiftDay(dateKey(first), index));
}
const fullDate = (key) => parse(key).toLocaleDateString("pt-BR", {weekday:"long", day:"numeric", month:"long", year:"numeric"});

export default function GroomingDatePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(value);
  const root = useRef(null);
  const trigger = useRef(null);
  const focusDay = useRef(false);
  const today = dateKey(new Date());
  const close = () => { setOpen(false); trigger.current?.focus(); };
  function select(key) { onChange(key); close(); }
  useEffect(() => {
    if (!open) return;
    function outside(event) { if (!root.current?.contains(event.target)) setOpen(false); }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    if(open && focusDay.current) {
      root.current?.querySelector('[data-day="' + cursor + '"]')?.focus();
      focusDay.current = false;
    }
  }, [open, cursor]);
  function moveFocus(key) { focusDay.current = true; setCursor(key); }
  function dayKeys(event, key) {
    const delta = { ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7 }[event.key];
    let next = delta ? shiftDay(key, delta) : null;
    if(event.key === "Home") next = shiftDay(key,-parse(key).getDay());
    if(event.key === "End") next = shiftDay(key,6-parse(key).getDay());
    if(event.key === "PageUp") next = shiftMonth(key,-1);
    if(event.key === "PageDown") next = shiftMonth(key,1);
    if(next) { event.preventDefault(); moveFocus(next); }
  }
  return <div className="pv-care-date" ref={root} onKeyDown={event=>{if(open&&event.key==="Escape"){event.stopPropagation();close();}}} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}>
    <span className="pv-care-field-label">Data da operação</span>
    <div className="pv-care-date-controls">
      <button type="button" className="pv-care-icon-button" title="Dia anterior" aria-label="Dia anterior" onClick={()=>{setOpen(false);onChange(shiftDay(value,-1));}}><ChevronLeft size={19}/></button>
      <button ref={trigger} type="button" className="pv-care-date-trigger" aria-label={"Selecionar data: "+fullDate(value)} aria-expanded={open} aria-controls="grooming-calendar" onClick={()=>{if(open){close();return;}setCursor(value);focusDay.current=true;setOpen(true);}}><CalendarDays size={19}/><strong>{parse(value).toLocaleDateString("pt-BR")}</strong></button>
      <button type="button" className="pv-care-icon-button" title="Próximo dia" aria-label="Próximo dia" onClick={()=>{setOpen(false);onChange(shiftDay(value,1));}}><ChevronRight size={19}/></button>
      <button type="button" className="pv-care-today" onClick={()=>{setOpen(false);onChange(today);}}>Hoje</button>
    </div>
    {open&&<div id="grooming-calendar" className="pv-care-calendar" role="group" aria-label="Calendário">
      <header><button type="button" className="pv-care-icon-button" aria-label="Mês anterior" onClick={()=>setCursor(key=>shiftMonth(key,-1))}><ChevronLeft size={18}/></button><strong aria-live="polite">{parse(cursor).toLocaleDateString("pt-BR",{month:"long",year:"numeric"})}</strong><button type="button" className="pv-care-icon-button" aria-label="Próximo mês" onClick={()=>setCursor(key=>shiftMonth(key,1))}><ChevronRight size={18}/></button></header>
      <div className="pv-care-calendar-grid">
        {["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"].map(day=><span key={day}>{day}</span>)}
        {monthDays(cursor).map(key=><button key={key} data-day={key} type="button" className={key.slice(0,7)!==cursor.slice(0,7)?"is-outside":""} aria-label={fullDate(key)} aria-pressed={key===value} aria-current={key===today?"date":undefined} tabIndex={key===cursor?0:-1} onKeyDown={event=>dayKeys(event,key)} onClick={()=>select(key)}>{parse(key).getDate()}</button>)}
      </div>
      <footer><button type="button" className="pv-care-today" onClick={()=>select(today)}>Ir para hoje</button></footer>
    </div>}
  </div>;
}
