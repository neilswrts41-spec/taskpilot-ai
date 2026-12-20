import React, { useEffect, useMemo, useState } from "react";

const pad = (value) => String(value).padStart(2,"0");
const toISO = (date) => date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate());
const fromISO = (value) => { const parts=value.split("-").map(Number); return new Date(parts[0],parts[1]-1,parts[2],12); };
const todayInZone = (timeZone) => {
  const parts = new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part)=>[part.type,part.value]));
  return values.year+"-"+values.month+"-"+values.day;
};
const zonedDateTimeISO = (date,time,timeZone) => {
  const dateParts=date.split("-").map(Number); const timeParts=(time || "00:00").split(":").map(Number);
  const target=Date.UTC(dateParts[0],dateParts[1]-1,dateParts[2],timeParts[0] || 0,timeParts[1] || 0);
  const parts=new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(target));
  const values=Object.fromEntries(parts.map((part)=>[part.type,part.value]));
  const represented=Date.UTC(Number(values.year),Number(values.month)-1,Number(values.day),Number(values.hour),Number(values.minute),Number(values.second));
  return new Date(target-(represented-target)).toISOString();
};
const partsInZone = (value,timeZone) => {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(value));
  return Object.fromEntries(parts.map((part)=>[part.type,part.value]));
};
const eventDate = (event,timeZone) => {
  if (event.date) return event.date;
  const p=partsInZone(event.startsAt,event.timezone || timeZone);
  return p.year+"-"+p.month+"-"+p.day;
};
const labelDate = (value,options={weekday:"short",day:"numeric",month:"short"}) => fromISO(value).toLocaleDateString("en-ZA",options);
const eventTypes = [["meeting","Meeting"],["milestone","Milestone"],["review","Review"],["reminder","Reminder"],["other","Other"]];

function displayEvent(event,departments,defaultTimezone) {
  const date=eventDate(event,defaultTimezone);
  const department=departments.find((item)=>item.id===event.departmentId);
  const type=String(event.eventType || "other");
  return {...event,date,kind:type.charAt(0).toUpperCase()+type.slice(1),department:department?.name || "Unassigned",task:false,status:"scheduled"};
}

export default function OperationalCalendar({
  tasks=[],events:externalEvents,departments=[],timezone="Africa/Johannesburg",
  firstDayOfWeek="monday",defaultView="month",defaultStartTime="09:00",defaultEndTime="10:00",onCreateEvent,onUpdateEvent,onDeleteEvent
}) {
  const today=todayInZone(timezone);
  const [localEvents,setLocalEvents]=useState([]);
  const [view,setView]=useState(defaultView);
  const [month,setMonth]=useState(()=>{const date=fromISO(today);date.setDate(1);return date;});
  const [selected,setSelected]=useState(today);
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [date,setDate]=useState(today);
  const [startTime,setStartTime]=useState(defaultStartTime);
  const [endTime,setEndTime]=useState(defaultEndTime);
  const [departmentId,setDepartmentId]=useState("");
  const [kind,setKind]=useState("meeting");
  const [location,setLocation]=useState("");
  const [linkedTaskId,setLinkedTaskId]=useState("");
  const [allDay,setAllDay]=useState(false);
  const [editing,setEditing]=useState(null);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const [departmentFilter,setDepartmentFilter]=useState("all");
  const [typeFilter,setTypeFilter]=useState("all");

  useEffect(()=>{const d=fromISO(today);d.setDate(1);setMonth(d);setSelected(today);setDate(today);},[timezone]);
  const rawEvents=externalEvents===undefined ? localEvents : externalEvents;
  const events=rawEvents.map((event)=>displayEvent(event,departments,timezone));
  const taskEntries=tasks.filter((task)=>task.dueDate).map((task)=>({
    id:"task-"+task.id,date:String(task.dueDate).slice(0,10),title:task.title,
    department:task.department || "Unassigned",kind:"Task deadline",status:task.status,task:true,taskId:task.id
  }));
  const allEntries=[...taskEntries,...events];
  const filteredEntries=allEntries.filter((entry)=>{
    const departmentMatches=departmentFilter==="all" || entry.department===departmentFilter;
    const typeMatches=typeFilter==="all" || (typeFilter==="task" ? entry.task : !entry.task && entry.eventType===typeFilter);
    return departmentMatches && typeMatches;
  });
  const selectedEntries=filteredEntries.filter((entry)=>entry.date===selected).sort((a,b)=>a.title.localeCompare(b.title));
  const eventDates=new Set(filteredEntries.map((entry)=>entry.date));
  const monthDays=useMemo(()=>{
    const first=new Date(month.getFullYear(),month.getMonth(),1,12);
    const offset=firstDayOfWeek==="sunday"?first.getDay():(first.getDay()+6)%7;
    const start=new Date(first);start.setDate(1-offset);
    return Array.from({length:42},(_,index)=>{const day=new Date(start);day.setDate(start.getDate()+index);return toISO(day);});
  },[month,firstDayOfWeek]);
  const weekDays=useMemo(()=>{
    const first=fromISO(selected);const offset=firstDayOfWeek==="sunday"?first.getDay():(first.getDay()+6)%7;first.setDate(first.getDate()-offset);
    return Array.from({length:7},(_,index)=>{const day=new Date(first);day.setDate(first.getDate()+index);return toISO(day);});
  },[selected,firstDayOfWeek]);
  const agendaEntries=filteredEntries.filter((entry)=>entry.date>=selected).sort((a,b)=>a.date.localeCompare(b.date) || a.title.localeCompare(b.title));

  function resetForm(nextDate=selected) {
    setEditing(null);setTitle("");setDescription("");setDate(nextDate);setStartTime(defaultStartTime);setEndTime(defaultEndTime);
    setDepartmentId("");setKind("meeting");setLocation("");setLinkedTaskId("");setAllDay(false);setError("");
  }
  function selectDate(value) { setSelected(value);setDate(value);setError(""); }
  function movePeriod(direction) {
    if(view==="month") {
      const next=new Date(month.getFullYear(),month.getMonth()+direction,1,12);
      setMonth(next);setSelected(toISO(next));setDate(toISO(next));
    } else {
      const next=fromISO(selected);next.setDate(next.getDate()+(view==="week"?direction*7:direction));
      setSelected(toISO(next));setDate(toISO(next));setMonth(new Date(next.getFullYear(),next.getMonth(),1,12));
    }
  }
  function goToday() { setSelected(today);setDate(today);setMonth(new Date(fromISO(today).getFullYear(),fromISO(today).getMonth(),1,12)); }
  function editEvent(event) {
    const dateValue=eventDate(event,timezone);
    const start=partsInZone(event.startsAt,event.timezone || timezone);
    const end=event.endsAt ? partsInZone(event.endsAt,event.timezone || timezone) : null;
    setEditing(event);setTitle(event.title || "");setDescription(event.description || "");
    setDate(dateValue);setStartTime(start.hour+":"+start.minute);
    setEndTime(end ? end.hour+":"+end.minute : "");
    setDepartmentId(event.departmentId || "");setKind(event.eventType || "other");
    setLocation(event.location || "");setLinkedTaskId(event.linkedTaskId || "");setAllDay(Boolean(event.allDay));setSelected(dateValue);
    setMonth(new Date(fromISO(dateValue).getFullYear(),fromISO(dateValue).getMonth(),1,12));setError("");
  }
  async function saveEvent(event) {
    event.preventDefault();
    if(!title.trim()) {setError("Enter an event title.");return;}
    if(!date) {setError("Choose an event date.");return;}
    const startsAt=zonedDateTimeISO(date,allDay?"00:00":startTime,timezone);
    const endsAt=allDay || !endTime ? null : zonedDateTimeISO(date,endTime,timezone);
    if(endsAt && new Date(endsAt)<new Date(startsAt)) {setError("The end time must be after the start time.");return;}
    const payload={
      title:title.trim(),description:description.trim(),eventType:kind,startsAt,endsAt,
      timezone,allDay,location:location.trim(),departmentId:departmentId || null,linkedTaskId:linkedTaskId || null
    };
    setSaving(true);setError("");
    try {
      if(editing && onUpdateEvent) await onUpdateEvent(editing.id,payload);
      else if(editing) setLocalEvents((current)=>current.map((item)=>item.id===editing.id ? {...item,...payload} : item));
      else if(onCreateEvent) await onCreateEvent(payload);
      else setLocalEvents((current)=>[{id:globalThis.crypto?.randomUUID?.() || String(Date.now()),...payload},...current]);
      resetForm(date);setSelected(date);setMonth(new Date(fromISO(date).getFullYear(),fromISO(date).getMonth(),1,12));
    } catch(saveError) {setError(saveError.message || "Calendar event could not be saved.");}
    finally {setSaving(false);}
  }
  async function removeEvent(event) {
    try {
      if(onDeleteEvent) await onDeleteEvent(event.id);
      else setLocalEvents((current)=>current.filter((item)=>item.id!==event.id));
      if(editing?.id===event.id) resetForm();
    } catch(removeError) {setError(removeError.message || "Calendar event could not be removed.");}
  }
  const heading=view==="month" ? month.toLocaleDateString("en-ZA",{month:"long",year:"numeric"}) :
    view==="week" ? labelDate(weekDays[0])+" – "+labelDate(weekDays[6]) :
    labelDate(selected,{weekday:"long",day:"numeric",month:"long",year:"numeric"});

  function renderAgendaItem(entry) {
    return <article className={"agenda-item "+(entry.task?"task-item":"")} key={entry.id}>
      <span>{entry.kind}</span><b>{entry.title}</b>
      <small>{entry.department || "Unassigned"}{entry.task ? " · "+(entry.status==="done"?"Completed":"Outstanding") : ""}</small>
      {!entry.task && <div className="agenda-actions"><button type="button" onClick={()=>editEvent(entry)}>Edit</button><button type="button" onClick={()=>removeEvent(entry)}>Delete</button></div>}
    </article>;
  }

  return <section className="panel calendar-panel">
    <div className="calendar-heading"><div><label>CONNECTED SCHEDULE</label><h2>Organisation calendar</h2><p>One shared view of meetings, events, milestones and live task deadlines.</p></div><div className="calendar-legend"><span><i className="legend-task"/>Task deadline</span><span><i className="legend-event"/>Calendar event</span></div></div>
    <div className="calendar-toolbar">
      <div className="calendar-views">{[["month","Month"],["week","Week"],["day","Day"],["agenda","Agenda"]].map(([value,label])=><button type="button" key={value} className={view===value?"selected":""} onClick={()=>setView(value)}>{label}</button>)}</div>
      <div className="calendar-navigation"><button type="button" onClick={()=>movePeriod(-1)} aria-label="Previous period">‹</button><b>{heading}</b><button type="button" onClick={()=>movePeriod(1)} aria-label="Next period">›</button><button type="button" className="today-button" onClick={goToday}>Today</button></div>
    </div>
    <div className="calendar-filters">
      <label>Department<select value={departmentFilter} onChange={(event)=>setDepartmentFilter(event.target.value)}><option value="all">All departments</option>{departments.map((item)=><option key={item.id} value={item.name}>{item.name}</option>)}<option value="Unassigned">Unassigned</option></select></label>
      <label>Type<select value={typeFilter} onChange={(event)=>setTypeFilter(event.target.value)}><option value="all">All items</option><option value="task">Task deadlines</option>{eventTypes.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    </div>
    <div className="calendar-layout">
      <div className="calendar-main">
        {(view==="month" || view==="week") && <div className="calendar-grid">
          {(firstDayOfWeek==="sunday"?["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]:["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]).map((day)=><span className="calendar-weekday" key={day}>{day}</span>)}
          {(view==="month"?monthDays:weekDays).map((day)=>{
            const dayEntries=filteredEntries.filter((entry)=>entry.date===day);
            const inMonth=day.slice(0,7)===toISO(month).slice(0,7);
            return <button type="button" key={day} onClick={()=>selectDate(day)} className={"calendar-day "+(view==="month"&&!inMonth?"outside ":"")+(day===selected?"selected ":"")+(day===today?"is-today":"")}>
              <span>{fromISO(day).getDate()}</span>{dayEntries.length>0 && <i/>}{dayEntries.length>0 && <small>{dayEntries.length}</small>}
            </button>;
          })}
        </div>}
        {view==="day" && <div className="calendar-day-view"><div className="day-view-date">{labelDate(selected,{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</div>{selectedEntries.length?selectedEntries.map(renderAgendaItem):<p className="agenda-empty">Nothing scheduled for this day.</p>}</div>}
        {view==="agenda" && <div className="calendar-agenda-view">{agendaEntries.length?agendaEntries.map((entry)=><div className="agenda-date-group" key={entry.id}><time>{labelDate(entry.date)}</time>{renderAgendaItem(entry)}</div>):<p className="agenda-empty">No upcoming commitments in this filtered view.</p>}</div>}
      </div>
      <aside className="calendar-agenda">
        <div className="agenda-date"><label>SELECTED DATE</label><b>{labelDate(selected,{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</b><small>{selectedEntries.length} scheduled item{selectedEntries.length===1?"":"s"}</small></div>
        <div className="agenda-list">{selectedEntries.length?selectedEntries.map(renderAgendaItem):<p className="agenda-empty">Nothing scheduled for this date.</p>}</div>
        <form className="event-form" onSubmit={saveEvent}>
          <label>{editing?"EDIT EVENT":"SCHEDULE AN EVENT"}</label>
          <input value={title} onChange={(event)=>setTitle(event.target.value)} placeholder="Event title" maxLength={300} required/>
          <textarea value={description} onChange={(event)=>setDescription(event.target.value)} placeholder="Description or meeting purpose" maxLength={2000} rows={2}/>
          <label className="event-form-field">DATE<input type="date" value={date} onChange={(event)=>{setDate(event.target.value);setSelected(event.target.value);}} required/></label>
          <div className="event-form-row"><label className="event-form-field">CATEGORY<select value={kind} onChange={(event)=>setKind(event.target.value)}>{eventTypes.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><label className="event-form-field">DEPARTMENT<select value={departmentId} onChange={(event)=>setDepartmentId(event.target.value)}><option value="">Unassigned</option>{departments.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
          <label className="event-all-day"><input type="checkbox" checked={allDay} onChange={(event)=>setAllDay(event.target.checked)}/> All-day event</label>
          {!allDay && <div className="event-form-row"><label className="event-form-field">START<input type="time" value={startTime} onChange={(event)=>setStartTime(event.target.value)} required/></label><label className="event-form-field">END<input type="time" value={endTime} onChange={(event)=>setEndTime(event.target.value)}/></label></div>}
          <label className="event-form-field">RELATED TASK<select value={linkedTaskId} onChange={(event)=>setLinkedTaskId(event.target.value)}><option value="">No linked task</option>{tasks.map((task)=><option key={task.id} value={task.id}>{task.title}</option>)}</select></label>
          <label className="event-form-field">LOCATION<input value={location} onChange={(event)=>setLocation(event.target.value)} placeholder="Optional location" maxLength={300}/></label>
          <div className="event-form-actions"><button type="submit" disabled={saving || !title.trim()}>{saving?"Saving…":editing?"Save changes":"+ Save event"}</button>{editing && <button type="button" className="event-cancel" onClick={()=>resetForm()}>Cancel edit</button>}</div>
          {error && <small className="calendar-error" role="alert">{error}</small>}
        </form>
      </aside>
    </div>
    <p className="calendar-footnote">Task deadlines are read from their original task records. Editing a deadline in the task register moves it here automatically.</p>
  </section>;
}
