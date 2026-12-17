import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import "./styled-select.css";

function textOf(node) {
  return Children.toArray(node).map(x=>typeof x==="string"||typeof x==="number"?String(x):isValidElement(x)?textOf(x.props.children):"").join("");
}
function optionsOf(children, group, inheritedDisabled=false) {
  return Children.toArray(children).flatMap(child=>{
    if(!isValidElement(child))return [];
    if(child.type==="option")return [{value:String(child.props.value??textOf(child.props.children)),label:child.props.label||textOf(child.props.children),disabled:inheritedDisabled||!!child.props.disabled,group}];
    if(child.type==="optgroup")return optionsOf(child.props.children,child.props.label,inheritedDisabled||!!child.props.disabled);
    return optionsOf(child.props.children,group,inheritedDisabled);
  });
}

/** A visual listbox over a real form select. The native control preserves existing
 * change-event handlers, form data/validation and value semantics, but never opens
 * the browser menu. Options stay in the viewport even inside scrolling dialogs. */
export default function StyledSelect({children,value,defaultValue,onChange,disabled,required,className="",id,name,multiple,size,style,onBlur,onFocus,onInvalid, ...props}) {
  const uid=useId(), listId="pv-select-list-"+uid, nativeId=id?id+"-native":undefined;
  const native=useRef(null),trigger=useRef(null),list=useRef(null),root=useRef(null),typed=useRef({text:"",at:0}),pointerInside=useRef(false);
  const options=optionsOf(children);
  const [uncontrolled,setUncontrolled]=useState(defaultValue==null?null:String(defaultValue));
  const selectedValue=value==null?(uncontrolled??options.find(o=>!o.disabled)?.value??""):String(value);
  const selected=options.find(o=>o.value===selectedValue);
  const [open,setOpen]=useState(false),[active,setActive]=useState(-1),[position,setPosition]=useState(null),[label,setLabel]=useState("");
  const close=()=>{pointerInside.current=false;setOpen(false);setPosition(null);};
  useLayoutEffect(()=>{
    const el=root.current;
    if(el&&!props["aria-label"]&&!props["aria-labelledby"]){
      const field=el.closest("label,.form-field,.pdv-registration-field");
      const text=field?.querySelector(".form-field__label,label")?.textContent?.trim()||Array.from(field?.childNodes||[]).filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).filter(Boolean).join(" ");
      setLabel(text||el.closest("label")?.textContent?.trim()?.split("\n")[0]||"Selecionar opção");
    }
  },[props["aria-label"],props["aria-labelledby"]]);
  useEffect(()=>{if(disabled)close();},[disabled]);
  useLayoutEffect(()=>{
    if(!open)return;
    function place(){
      const rect=trigger.current?.getBoundingClientRect();
      if(!rect||rect.bottom<0||rect.top>innerHeight){close();return;}
      const spaceBelow=innerHeight-rect.bottom-12, spaceAbove=rect.top-12;
      const above=spaceBelow<160&&spaceAbove>spaceBelow;
      const height=Math.max(75,Math.min(280,above?spaceAbove:spaceBelow));
      const width=Math.min(Math.max(rect.width,180),innerWidth-16);
      setPosition({left:Math.max(8,Math.min(rect.left,innerWidth-width-8)),width,maxHeight:height,...(above?{bottom:innerHeight-rect.top+6}:{top:rect.bottom+6})});
    }
    function outside(event){if(!root.current?.contains(event.target)&&!list.current?.contains(event.target))close();}
    place();
    document.addEventListener("pointerdown",outside,true);
    window.addEventListener("resize",place);window.addEventListener("scroll",place,true);
    return()=>{document.removeEventListener("pointerdown",outside,true);window.removeEventListener("resize",place);window.removeEventListener("scroll",place,true);};
  },[open]);
  useEffect(()=>{if(open&&active>=0){const el=list.current?.querySelector('[data-index="'+active+'"]');if(el&&list.current){const a=el.getBoundingClientRect(),b=list.current.getBoundingClientRect();if(a.top<b.top)list.current.scrollTop-=b.top-a.top;else if(a.bottom>b.bottom)list.current.scrollTop+=a.bottom-b.bottom;}}},[active,open,position]);
  function show(direction=1){
    if(disabled||!options.length)return;
    const current=options.findIndex(o=>o.value===selectedValue&&!o.disabled);
    const fallback=direction>0?options.findIndex(o=>!o.disabled):options.findLastIndex(o=>!o.disabled);
    setActive(current>=0?current:fallback);setOpen(true);
  }
  function move(direction) {
    for(let i=active+direction;i>=0&&i<options.length;i+=direction)if(!options[i].disabled){setActive(i);return;}
  }
  function selectAt(index){
    const option=options[index];if(!option||option.disabled||disabled)return;
    if(native.current&&option.value!==native.current.value){
      native.current.value=option.value;
      native.current.dispatchEvent(new Event("change",{bubbles:true}));
    }
    if(value==null)setUncontrolled(option.value);
    close();trigger.current?.focus({preventScroll:true});
  }
  function keyDown(e){
    if(disabled)return;
    if(e.key==="Escape"&&open){e.preventDefault();e.stopPropagation();close();return;}
    if(e.key==="Tab"){close();return;}
    if(["ArrowDown","ArrowUp","Home","End","Enter"," "].includes(e.key)){
      e.preventDefault();
      if(!open){show(e.key==="ArrowUp"?-1:1);return;}
      if(e.key==="ArrowDown")move(1);else if(e.key==="ArrowUp")move(-1);
      else if(e.key==="Home")setActive(options.findIndex(o=>!o.disabled));else if(e.key==="End")setActive(options.findLastIndex(o=>!o.disabled));else selectAt(active);
      return;
    }
    if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
      e.preventDefault();
      const now=Date.now();typed.current={text:(now-typed.current.at>650?"":typed.current.text)+e.key.toLocaleLowerCase("pt-BR"),at:now};
      const normalize=s=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLocaleLowerCase("pt-BR");
      const found=options.findIndex(o=>!o.disabled&&normalize(o.label).startsWith(normalize(typed.current.text)));
      if(found>=0){setActive(found);if(!open)setOpen(true);}
    }
  }
  if(multiple||Number(size)>1)return <select {...props} id={id} name={name} value={value} defaultValue={defaultValue} disabled={disabled} required={required} className={className} style={style} multiple={multiple} size={size} onChange={onChange} onBlur={onBlur} onFocus={onFocus} onInvalid={onInvalid}>{children}</select>;
  return <div ref={root} className={`pv-select ${className.includes("compact-select")?"pv-select--compact":""}`} style={style}>
    <button ref={trigger} id={id} type="button" role="combobox" className={`pv-select-trigger ${className}`} disabled={disabled} aria-expanded={open} aria-haspopup="listbox" aria-controls={listId} aria-activedescendant={open&&active>=0?listId+"-"+active:undefined} aria-required={required||undefined} aria-invalid={props["aria-invalid"]} aria-describedby={props["aria-describedby"]} aria-label={props["aria-label"]||(!props["aria-labelledby"]?label||"Selecionar opção":undefined)} aria-labelledby={props["aria-labelledby"]} title={props.title} onKeyDown={keyDown} onFocus={onFocus} onBlur={e=>{if(!pointerInside.current)close();onBlur?.(e);}} onClick={()=>open?close():show()}>
      <span className="pv-select-value">{selected?.label||"Selecione..."}</span><ChevronDown aria-hidden="true" size={17} className={open?"pv-select-chevron is-open":"pv-select-chevron"}/>
    </button>
    {/* The trigger must be the first labelable descendant, never the native select. */}
    <select {...props} ref={native} id={nativeId} name={name} value={value} defaultValue={defaultValue} disabled={disabled} required={required} tabIndex={-1} aria-hidden="true" className="pv-select-native" onClick={event=>event.preventDefault()} onFocus={()=>trigger.current?.focus()} onInvalid={e=>{onInvalid?.(e);trigger.current?.focus();show();}} onChange={e=>{if(value==null)setUncontrolled(e.target.value);onChange?.(e);}}>{children}</select>
    {open&&position&&createPortal(<div ref={list} id={listId} role="listbox" aria-label={props["aria-label"]||label||"Opções"} className="pv-select-list" style={position} onPointerDownCapture={()=>{pointerInside.current=true;}} onPointerUpCapture={()=>setTimeout(()=>{pointerInside.current=false;},0)} onPointerCancelCapture={()=>{pointerInside.current=false;}}>
      {options.map((o,i)=><div key={i} role="presentation">{o.group&&(i===0||options[i-1].group!==o.group)&&<div className="pv-select-group">{o.group}</div>}<div role="option" id={listId+"-"+i} data-index={i} aria-selected={o.value===selectedValue} aria-disabled={o.disabled||undefined} className={`pv-select-option ${i===active?"is-active":""} ${o.value===selectedValue?"is-selected":""}`} onMouseDown={e=>e.preventDefault()} onMouseEnter={()=>!o.disabled&&setActive(i)} onClick={()=>selectAt(i)}><span>{o.label||"—"}</span>{o.value===selectedValue&&<Check size={16} aria-hidden="true"/>}</div></div>)}
    </div>,document.body)}
  </div>;
}
