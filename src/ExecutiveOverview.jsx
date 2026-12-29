import React, { useMemo } from "react";

const dateText = (value, options={day:"numeric",month:"short"}) => value ? new Date(value).toLocaleDateString("en-ZA",options) : "No date";
const activeTask = (task) => !["done","cancelled"].includes(task.status);
const statusName = (status) => ({open:"Not started",in_progress:"In progress",blocked:"Blocked",awaiting_approval:"Awaiting approval",done:"Completed",cancelled:"Cancelled"}[status] || status || "Not started");

function Donut({done,overdue,total}) {
  const safe = Math.max(total,1);
  const circumference = 2*Math.PI*68;
  const completed = done/safe*circumference;
  const late = overdue/safe*circumference;
  return <div className="tp-ref-donut"><svg viewBox="0 0 170 170" role="img" aria-label={done+" completed, "+overdue+" overdue, "+total+" total tasks"}>
    <circle cx="85" cy="85" r="68" fill="none" stroke="#e6ebf3" strokeWidth="17"/>
    <circle cx="85" cy="85" r="68" fill="none" stroke="#078f91" strokeWidth="17" strokeDasharray={completed+" "+circumference} transform="rotate(-90 85 85)" strokeLinecap="butt"/>
    <circle cx="85" cy="85" r="68" fill="none" stroke="#ff8b00" strokeWidth="17" strokeDasharray={late+" "+circumference} strokeDashoffset={-completed} transform="rotate(-90 85 85)" strokeLinecap="butt"/>
    <text x="85" y="80" textAnchor="middle" className="tp-ref-donut-value">{total ? Math.round(done/total*100) : 0}%</text>
    <text x="85" y="101" textAnchor="middle" className="tp-ref-donut-label">Completed</text>
  </svg></div>;
}

export default function ExecutiveOverview({tasks=[],departments=[],events=[],activity=[],members=[],canViewTeam=false,timezone="Africa/Johannesburg",onNavigate,notes="",setNotes=()=>{},onAnalyse=()=>{},busy=false,suggestions=[],summary="",notice=""}) {
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  const done = tasks.filter(t=>t.status==="done").length;
  const active = tasks.filter(activeTask);
  const overdue = active.filter(t=>t.dueDate && String(t.dueDate).slice(0,10)<today);
  const todayDone = tasks.filter(t=>t.status==="done" && t.updatedAt && new Intl.DateTimeFormat("en-CA",{timeZone:timezone}).format(new Date(t.updatedAt))===today).length;
  const upcoming = [...events].filter(e=>new Date(e.startsAt)>=now).sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt)).slice(0,3);
  const departmentRows = useMemo(()=>departments.map(d=>{
    const assigned=tasks.filter(t=>t.departmentId===d.id || t.department===d.name);
    const completed=assigned.filter(t=>t.status==="done").length;
    return {...d,total:assigned.length,done:completed,rate:assigned.length?Math.round(completed/assigned.length*100):0,late:assigned.filter(t=>activeTask(t)&&t.dueDate&&String(t.dueDate).slice(0,10)<today).length};
  }),[departments,tasks,today]);
  const priorities=[...overdue,...active.filter(t=>!overdue.includes(t)&&["urgent","critical","high"].includes(String(t.priority||"").toLowerCase()))].slice(0,4);
  const topDepartment=departmentRows.length?departmentRows.reduce((a,b)=>a.rate>=b.rate?a:b):null;
  const fmtTime=(value)=>new Date(value).toLocaleString("en-ZA",{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
  const completion=tasks.length?Math.round(done/tasks.length*100):0;
  const chartBars=departmentRows.slice(0,6);
  return <div className="tp-reference-dashboard">
    <section className="tp-reference-welcome">
      <div className="tp-reference-welcome-copy">
        <span className="tp-reference-eyebrow">EXECUTIVE COMMAND CENTRE</span>
        <h2>Welcome back. <span>👋</span></h2>
        <p>Plan Smarter. Work Better. Achieve More.</p>
        <div className="tp-reference-date">▦ &nbsp;{now.toLocaleDateString("en-ZA",{weekday:"long",day:"numeric",month:"long",year:"numeric"})} &nbsp; | &nbsp; {now.toLocaleTimeString("en-ZA",{hour:"2-digit",minute:"2-digit"})}</div>
      </div>
      <div className="tp-reference-wave one"/><div className="tp-reference-wave two"/>
    </section>

    <section className="tp-home-capture" aria-labelledby="tp-home-capture-title">
      <div className="tp-home-capture-copy">
        <span className="tp-home-capture-kicker">✦ YOUR WORK STARTS HERE</span>
        <h2 id="tp-home-capture-title">Turn your notes into clear next steps.</h2>
        <p>Paste meeting notes, project updates or rough thoughts. TaskPilot AI will find the real commitments and prepare actions for your review.</p>
        <div className="tp-home-capture-trust"><span>✓ Owners aren't guessed</span><span>✓ Deadlines need evidence</span><span>✓ You approve every action</span></div>
      </div>
      <div className="tp-home-capture-input">
        <label htmlFor="tp-home-notes">PASTE YOUR NOTES</label>
        <textarea id="tp-home-notes" value={notes} onChange={(event)=>setNotes(event.target.value)} placeholder="Example: Sarah will send the revised proposal by Friday. We moved the planning meeting to next week…" />
        <div className="tp-home-capture-actions">
          <span>{suggestions.length ? suggestions.length+" suggestion"+(suggestions.length===1?"":"s")+" awaiting review" : "Your notes stay here until you analyse them."}</span>
          <button className="tp-primary-button" disabled={busy || (!notes.trim() && suggestions.length===0)} onClick={suggestions.length ? ()=>onNavigate?.("assistant") : onAnalyse}>{busy ? "Analysing notes…" : suggestions.length ? "Review pending actions" : "✦ Analyse notes"}</button>
        </div>
        {summary && <div className="tp-home-capture-summary"><b>AI SUMMARY</b><p>{summary}</p></div>}
        {notice && <p className="tp-home-capture-notice" role="status">{notice}</p>}
        {suggestions.length>0 && <button className="tp-home-review-link" onClick={()=>onNavigate?.("assistant")}>Review and approve your {suggestions.length} proposed action{suggestions.length===1?"":"s"} →</button>}
      </div>
    </section>

    <section className="tp-reference-kpis" aria-label="Executive metrics">
      <article className="tp-reference-kpi blue"><span className="tp-reference-kpi-icon">✓</span><div><small>Active Tasks</small><strong>{active.length}</strong><em>Across your organisation</em></div><span className="tp-reference-spark">⌁</span></article>
      <article className="tp-reference-kpi mint"><span className="tp-reference-kpi-icon">✓</span><div><small>Completed Today</small><strong>{todayDone}</strong><em>{done} completed overall</em></div><span className="tp-reference-spark">⌁</span></article>
      <article className="tp-reference-kpi coral"><span className="tp-reference-kpi-icon">⚠</span><div><small>Overdue Tasks</small><strong>{overdue.length}</strong><em>{overdue.length?"Requires attention":"All deadlines on track"}</em></div><span className="tp-reference-spark">⌁</span></article>
      <article className="tp-reference-kpi violet"><span className="tp-reference-kpi-icon">▦</span><div><small>Upcoming Events</small><strong>{events.filter(e=>new Date(e.startsAt)>=now).length}</strong><em>Scheduled commitments</em></div><span className="tp-reference-spark">⌁</span></article>
    </section>

    <section className="tp-reference-main-grid">
      <article className="tp-reference-panel tp-reference-performance">
        <div className="tp-reference-panel-head"><div><span className="tp-reference-heading-icon">▥</span><h3>Organisation Performance</h3></div><span className="tp-reference-range">Live organisation data</span></div>
        <div className="tp-reference-performance-body">
          <div className="tp-reference-donut-wrap"><Donut done={done} overdue={overdue.length} total={tasks.length}/><div className="tp-reference-legend"><span><i className="teal"/>Completed</span><span><i className="orange"/>Overdue</span><span><i className="grey"/>Remaining</span></div></div>
          <div className="tp-reference-chart"><div className="tp-reference-chart-legend"><span><i className="teal"/>Completed</span><span><i className="orange"/>Outstanding</span></div>
            {chartBars.length?chartBars.map(d=><div className="tp-reference-chart-row" key={d.id}><span>{d.name}</span><div><i style={{width:d.rate+"%"}}/><b style={{width:(100-d.rate)+"%"}}/></div><strong>{d.rate}%</strong></div>):<div className="tp-reference-chart-empty">Department performance will appear when departments and tasks are connected.</div>}
            <small className="tp-reference-chart-note">Department completion rates · live</small>
          </div>
        </div>
      </article>

      <article className="tp-reference-panel tp-reference-priorities">
        <div className="tp-reference-priority-backdrop"/>
        <div className="tp-reference-panel-head"><div><span className="tp-reference-star">★</span><h3>Executive Priorities</h3></div><button onClick={()=>onNavigate?.("tasks")}>View All →</button></div>
        <div className="tp-reference-priority-list">
          {priorities.length?priorities.map((task,i)=><div className="tp-reference-priority" key={task.id}><span className={i===0?"alert":"priority-symbol"}>{i===0?"!":i===1?"▦":"●"}</span><div><b>{task.title}</b><small>{task.dueDate&&String(task.dueDate).slice(0,10)<today?"Overdue":statusName(task.status)} · {task.department||"Unassigned"}</small></div><span>›</span></div>):<div className="tp-reference-priority-empty">No urgent priorities. Your organisation is in good shape.</div>}
          <div className="tp-reference-priority"><span className="priority-symbol">✓</span><div><b>{topDepartment?topDepartment.name:"Department setup"}</b><small>{topDepartment?topDepartment.rate+"% completion · leading department":"Connect departments to see performance"}</small></div><span>›</span></div>
        </div>
      </article>
    </section>

    <section className="tp-reference-bottom-grid">
      <article className="tp-reference-panel tp-reference-calendar">
        <div className="tp-reference-panel-head"><div><span className="tp-reference-heading-icon">▦</span><h3>Upcoming Calendar</h3></div><button onClick={()=>onNavigate?.("calendar")}>View Calendar →</button></div>
        {upcoming.length?upcoming.map((event,i)=><div className="tp-reference-event" key={event.id}><span className={"tp-reference-event-dot dot-"+i}/><div><b>{event.title}</b><small>{fmtTime(event.startsAt)}</small></div></div>):<p className="tp-reference-empty">No upcoming events scheduled.</p>}
      </article>
      <article className="tp-reference-panel tp-reference-departments">
        <div className="tp-reference-panel-head"><div><span className="tp-reference-heading-icon">♟</span><h3>Department Performance</h3></div><button onClick={()=>onNavigate?.("departments")}>View Details →</button></div>
        {departmentRows.slice(0,4).map((d,i)=><div className="tp-reference-dept-row" key={d.id}><span>{d.name}</span><div className="tp-reference-dept-track"><i className={"dept-"+i} style={{width:d.rate+"%"}}/></div><b>{d.rate}%</b><i className={d.late?"risk-dot":"ok-dot"}/></div>)}
        {!departmentRows.length&&<p className="tp-reference-empty">Connect departments to view delivery progress.</p>}
      </article>
      <article className="tp-reference-panel tp-reference-activity">
        <div className="tp-reference-panel-head"><div><span className="tp-reference-heading-icon">ϟ</span><h3>Recent Activity</h3></div><button onClick={()=>onNavigate?.("reports")}>View All →</button></div>
        {activity.slice(0,4).map((item,i)=><div className="tp-reference-activity-row" key={item.id}><span className={"tp-reference-avatar avatar-"+i}>{String(item.actorName||"T").slice(0,1).toUpperCase()}</span><div><b>{String(item.action||"Updated a record").replaceAll("_"," ")}</b><small>{item.actorName||"Organisation member"} · {item.entityType||"Workspace"}</small></div><time>{item.occurredAt?dateText(item.occurredAt,{hour:"2-digit",minute:"2-digit"}):""}</time></div>)}
        {!activity.length&&<p className="tp-reference-empty">New organisation activity will appear here.</p>}
      </article>
      <article className="tp-reference-ai">
        <div className="tp-reference-ai-glow"/>
        <div className="tp-reference-ai-title"><span>✦</span><b>TaskPilot AI</b></div>
        <p>How can I help you today?</p>
        <button className="tp-reference-ai-input" onClick={()=>onNavigate?.("assistant")}>Ask anything... <span>➤</span></button>
        <div className="tp-reference-ai-actions"><button onClick={()=>onNavigate?.("assistant")}>Summarise this week</button><button onClick={()=>onNavigate?.("tasks")}>Find overdue tasks</button><button onClick={()=>onNavigate?.("assistant")}>Create a task</button></div>
      </article>
    </section>
  </div>;
}
