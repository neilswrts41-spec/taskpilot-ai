import React, { useEffect, useMemo, useRef, useState } from "react";
import { loadTasks, saveTasks } from "./taskStore.js";
import ExecutiveOverview from "./ExecutiveOverview.jsx";
import CompanyAdmin from "./CompanyAdmin.jsx";
import OperationalCalendar from "./OperationalCalendar.jsx";
import AuthScreen from "./AuthScreen.jsx";
import { authClient } from "./authClient.js";
import OrganisationSetup from "./OrganisationSetup.jsx";
import { apiFetch, getAuthToken } from "./api.js";

const makeId = () => globalThis.crypto?.randomUUID?.() || String(Date.now()+Math.random());
const dateInZone = (timeZone) => {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const values=Object.fromEntries(parts.map((part)=>[part.type,part.value]));
  return values.year+"-"+values.month+"-"+values.day;
};
const isActive = (task) => !["done","cancelled"].includes(task.status);
const statusOptions = [["open","Not started"],["in_progress","In progress"],["blocked","Blocked"],["done","Completed"],["cancelled","Cancelled"]];
const navItems = [
  {id:"overview",label:"Executive overview",icon:"overview",group:"WORKSPACE"},
  {id:"calendar",label:"Company calendar",icon:"calendar"},
  {id:"departments",label:"Departments",icon:"departments"},
  {id:"tasks",label:"Tasks & priorities",icon:"tasks"},
  {id:"meetings",label:"Meetings & events",icon:"meetings"},
  {id:"reports",label:"Reports & insights",icon:"reports",executive:true},
  {id:"assistant",label:"AI assistant",icon:"assistant"},
  {id:"admin",label:"Company administration",icon:"settings",executive:true},
  {id:"settings",label:"Settings",icon:"settings"}
];
const iconMarkup = {
  overview:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
  departments:<><path d="M4 20v-2a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v2M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM16 4h5v6h-5zM18.5 10v3M16 20h5"/></>,
  tasks:<><path d="m4 7 2 2 4-4M13 7h7M4 17l2 2 4-4M13 17h7"/></>,
  meetings:<><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 9h18M8 13h3M8 17h7"/></>,
  reports:<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>,
  assistant:<><path d="M12 3 14 9l6 3-6 2-2 7-2-7-6-2 6-3z"/><path d="m19 3 .8 2.2L22 6l-2.2.8L19 9l-.8-2.2L16 6l2.2-.8z"/></>,
  settings:<><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4L7.3 15a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 2Z"/></>,
  search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  bell:<><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  menu:<><path d="M3 6h18M3 12h18M3 18h18"/></>
};
function Glyph({name}) { return <svg viewBox="0 0 24 24" aria-hidden="true">{iconMarkup[name] || iconMarkup.overview}</svg>; }

export default function App() {
  const {data:session,isPending:authPending} = authClient.useSession();
  const [accountLoading,setAccountLoading] = useState(true);
  const [accountError,setAccountError] = useState("");
  const [organisations,setOrganisations] = useState([]);
  const [workspaceUser,setWorkspaceUser] = useState(null);
  const [activeOrg,setActiveOrg] = useState(null);
  const [departments,setDepartments] = useState([]);
  const [members,setMembers] = useState([]);
  const [adminMembers,setAdminMembers] = useState([]);
  const [inviteToken,setInviteToken] = useState(() => { try { return new URLSearchParams(window.location.hash.slice(1)).get("invite") || ""; } catch { return ""; } });
  const [inviteMessage,setInviteMessage] = useState("");
  const acceptedInviteOrgRef = useRef("");
  const [calendarEvents,setCalendarEvents] = useState([]);
  const [activity,setActivity] = useState([]);
  const [notes,setNotes] = useState("");
  const [tasks,setTasks] = useState(() => loadTasks());
  const [summary,setSummary] = useState("Your AI-generated summary will appear here after you analyse a note.");
  const [suggestions,setSuggestions] = useState([]);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("AI suggestions must be reviewed before saving.");
  const [filter,setFilter] = useState("all");
  const [activeSection,setActiveSection] = useState("overview");
  const [sidebarOpen,setSidebarOpen] = useState(false);
  const [accountMenuOpen,setAccountMenuOpen] = useState(false);
  const [notificationsOpen,setNotificationsOpen] = useState(false);
  const [globalSearch,setGlobalSearch] = useState("");
  const [searchOpen,setSearchOpen] = useState(false);
  const [reportRange,setReportRange] = useState("all");
  const [reportDepartment,setReportDepartment] = useState("all");
  const [darkMode,setDarkMode] = useState(() => { try { return localStorage.getItem("taskpilot-theme") === "dark"; } catch { return false; } });
  const [compactMode,setCompactMode] = useState(() => { try { return localStorage.getItem("taskpilot-density") === "compact"; } catch { return false; } });
  const [settingsTab,setSettingsTab] = useState("profile");
  const [preferences,setPreferences] = useState(() => {
    const defaults={emailTaskUpdates:true,emailCalendarChanges:true,inAppReminders:true,weeklyDigest:false,firstDayOfWeek:"monday",defaultCalendarView:"month",workDays:["monday","tuesday","wednesday","thursday","friday"],workdayStart:"08:00",workdayEnd:"17:00",fontScale:"normal",reduceMotion:false,highContrast:false};
    try { return {...defaults,...JSON.parse(localStorage.getItem("taskpilot-preferences") || "{}")}; } catch { return defaults; }
  });
  const updatePreference = (key,value) => setPreferences((current)=>({...current,[key]:value}));

  useEffect(() => {
    try { localStorage.setItem("taskpilot-theme",darkMode ? "dark" : "light"); } catch {}
  },[darkMode]);
  useEffect(() => {
    try { localStorage.setItem("taskpilot-density",compactMode ? "compact" : "comfortable"); } catch {}
  },[compactMode]);
  useEffect(() => {
    try { localStorage.setItem("taskpilot-preferences",JSON.stringify(preferences)); } catch {}
  },[preferences]);

  const persistLocal = (next) => {
    setTasks(next);
    if (!saveTasks(next)) setNotice("Your change is visible, but browser storage could not save it. Check available storage before refreshing.");
  };
  async function refreshActivity() {
    if (!activeOrg?.id) return;
    try {
      const data=await apiFetch("/api/organisations/"+activeOrg.id+"/audit-events");
      setActivity(data.activity || []);
    } catch {}
  }
  async function syncTask(id,key,value) {
    if (!activeOrg) return;
    const apiKey = key === "department" ? "departmentId" : key;
    const apiValue = key === "department" ? (departments.find((item) => item.name === value)?.id || null) : value;
    try {
      const result = await apiFetch("/api/organisations/"+activeOrg.id+"/tasks/"+id,{method:"PATCH",body:JSON.stringify({[apiKey]:apiValue})});
      if (result.task) {
        const saved = result.task;
        setTasks((current) => current.map((task) => task.id === id ? {...task,...saved,dueDate:saved.dueDate ? String(saved.dueDate).slice(0,10) : "",priority:saved.priority ? String(saved.priority).replace(/^./,(c)=>c.toUpperCase()) : task.priority,department:departments.find((item)=>item.id===saved.departmentId)?.name || task.department} : task));
      }
      await refreshActivity();
    } catch (error) { setNotice(error.message || "The change could not be synchronised."); }
  }
  const patch = (id,key,value) => {
    const next = tasks.map((task) => task.id === id ? {...task,[key]:value} : task);
    persistLocal(next);
    if (key !== "title" && key !== "owner") syncTask(id,key,value);
  };
  async function removeTask(id) {
    try {
      await apiFetch("/api/organisations/"+activeOrg.id+"/tasks/"+id,{method:"DELETE"});
      persistLocal(tasks.filter((task) => task.id !== id));
      await refreshActivity();
    } catch (error) { setNotice(error.message || "The action could not be deleted."); }
  }
  const activeTasks = tasks.filter(isActive);
  const completedTasks = tasks.filter((task) => task.status === "done");
  const todayISO = dateInZone(activeOrg?.timezone || "Africa/Johannesburg");
  const overdueTasks = activeTasks.filter((task) => task.dueDate && String(task.dueDate).slice(0,10) < todayISO);
  const visibleTasks = useMemo(() => tasks.filter((task) => {
    const matchesFilter = filter === "all" || (filter === "open" && isActive(task)) || (filter === "done" && task.status === "done") || (filter === "undated" && !task.dueDate && isActive(task));
    const query = globalSearch.trim().toLowerCase();
    const matchesSearch = !query || [task.title,task.owner,task.department,task.status].some((value) => String(value || "").toLowerCase().includes(query));
    return matchesFilter && matchesSearch;
  }),[tasks,filter,globalSearch]);

  useEffect(() => {
    if (authPending) return;
    if (!session?.user) { setAccountLoading(false); setActiveOrg(null); return; }
    let current = true;
    setAccountLoading(true); setAccountError("");
    async function loadAccount() {
      try {
        let acceptedOrganisationId = acceptedInviteOrgRef.current;
        if (inviteToken) {
          try {
            const accepted = await apiFetch("/api/invitations/accept", {
              method: "POST", body: JSON.stringify({ token: inviteToken })
            });
            acceptedOrganisationId = accepted.organisation?.id || "";
            acceptedInviteOrgRef.current = acceptedOrganisationId;
            window.history.replaceState(null, "", window.location.pathname + window.location.search);
            if (current) { setInviteToken(""); setInviteMessage("Invitation accepted. You joined " + (accepted.organisation?.name || "the workspace") + "."); }
          } catch (error) {
            if (current) { setAccountError(error.message || "The invitation could not be accepted. Sign in with the invited email address."); setAccountLoading(false); }
            return;
          }
        }
        const data = await apiFetch("/api/me");
        if (!current) return;
        const list = data.organisations || [];
        setWorkspaceUser(data.user || null);
        setOrganisations(list);
        setActiveOrg(list.find((item) => item.id === acceptedOrganisationId) || list[0] || null);
        acceptedInviteOrgRef.current = "";
        if (!list.length) setAccountLoading(false);
      } catch (error) {
        if (current) { setAccountError(error.message); setAccountLoading(false); }
      }
    }
    loadAccount();
    return () => { current = false; };
  },[authPending,session?.user?.id,inviteToken]);

  useEffect(() => {
    if (!session?.user || !activeOrg?.id) return;
    let current = true;
    setAccountLoading(true); setAccountError("");
    async function loadWorkspace() {
      try {
        const optionalWorkspaceData = async (path, fallback) => {
          try { return await apiFetch(path); }
          catch (error) {
            // Older API deployments may not yet expose newer, non-critical workspace panels.
            // Keep sign-in and core work available while those API routes are brought up to date.
            if (/HTTP 404/.test(error.message || "")) return fallback;
            throw error;
          }
        };
        const [departmentData,taskData,eventData,activityData,memberData,adminMemberData] = await Promise.all([
          apiFetch("/api/organisations/"+activeOrg.id+"/departments"),
          apiFetch("/api/organisations/"+activeOrg.id+"/tasks"),
          apiFetch("/api/organisations/"+activeOrg.id+"/calendar-events"),
          optionalWorkspaceData("/api/organisations/"+activeOrg.id+"/audit-events",{activity:[]}),
          optionalWorkspaceData("/api/organisations/"+activeOrg.id+"/members",{members:[]}),
          optionalWorkspaceData("/api/organisations/"+activeOrg.id+"/members?includeInactive=true",{members:[]})
        ]);
        const departmentList = departmentData.departments || [];
        let taskList = taskData.tasks || [];
        let imported = false;
        try { imported = localStorage.getItem("taskpilot-legacy-imported-v1") === "1"; } catch {}
        if (!imported) {
          if (!taskList.length) {
            const localTasks = loadTasks();
            for (const item of localTasks) {
              const department = departmentList.find((record) => record.name === item.department);
              await apiFetch("/api/organisations/"+activeOrg.id+"/tasks",{method:"POST",body:JSON.stringify({
                title:item.title,owner:"Unassigned",dueDate:item.dueDate || "",priority:item.priority || "Medium",
                confidence:item.confidence || "Medium",source:item.source || "Imported personal action",sourceQuote:item.sourceQuote || "",
                status:item.status || "open",departmentId:department?.id || null
              })});
            }
            if (localTasks.length) taskList = (await apiFetch("/api/organisations/"+activeOrg.id+"/tasks")).tasks || [];
          }
          try { localStorage.setItem("taskpilot-legacy-imported-v1","1"); } catch {}
        }
        if (!current) return;
        const normalisedDepartments = departmentList.map((item) => ({...item,isActive:item.isActive ?? item.is_active ?? true}));
        setDepartments(normalisedDepartments);
        setMembers(memberData.members || []);
        setAdminMembers(adminMemberData.members || memberData.members || []);
        const normalised = taskList.map((item) => ({
          ...item,dueDate:item.dueDate ? String(item.dueDate).slice(0,10) : "",owner:item.owner || "Unassigned",
          priority:item.priority ? String(item.priority).replace(/^./,(c)=>c.toUpperCase()) : "Medium",
          confidence:item.confidence || "Medium",
          status:["open","in_progress","blocked","done","cancelled"].includes(item.status) ? item.status : "open",
          department:item.department || "Unassigned"
        }));
        setTasks(normalised); saveTasks(normalised);
        setCalendarEvents(eventData.events || []);
        setActivity(activityData.activity || []);
      } catch (error) { if (current) setAccountError(error.message || "Workspace data could not be loaded."); }
      finally { if (current) setAccountLoading(false); }
    }
    loadWorkspace();
    return () => { current = false; };
  },[session?.user?.id,activeOrg?.id]);

  async function analyse() {
    setBusy(true); setNotice("Analysing your notes…");
    try {
      const token = await getAuthToken();
      const response = await fetch("/api/analyze",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({notes,departments:departments.map((department)=>department.name)})});
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Analysis failed");
      setSummary(data.summary);
      setSuggestions(data.actionItems.map((item) => {
        const ownerLabel=String(item.owner || "").trim();
        const hasNamedOwner=ownerLabel && !["unassigned","unknown","none","n/a"].includes(ownerLabel.toLowerCase());
        const suggestedOwner=hasNamedOwner ? ownerLabel : "";
        const ownerLookup=suggestedOwner.toLowerCase();
        const member=members.find((entry)=>entry.name.toLowerCase()===ownerLookup || String(entry.email || "").toLowerCase()===ownerLookup);
        return {...item,id:makeId(),ownerUserId:"",suggestedOwner,suggestedOwnerMemberId:member?.id || "",suggestedOwnerInDirectory:Boolean(member),source:"New note",status:"open"};
      }));
      setNotice(data.actionItems.length ? "Review each suggestion. Edit details, then approve or reject it." : "No clear action items found. Your summary is ready.");
    } catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }
  async function approve(item) {
    try {
      const department = departments.find((entry) => entry.name === (item.department || "Unassigned"));
      const result = await apiFetch("/api/organisations/"+activeOrg.id+"/tasks",{method:"POST",body:JSON.stringify({
        title:item.title,ownerUserId:item.ownerUserId || null,owner:"Unassigned",
        dueDate:item.dueDate || "",priority:item.priority || "Medium",
        confidence:item.confidence || "Medium",source:"Captured from notes",sourceQuote:item.sourceQuote || "",
        status:"open",departmentId:department?.id || null
      })});
      const saved = result.task;
      persistLocal([{...saved,dueDate:saved.dueDate ? String(saved.dueDate).slice(0,10) : "",owner:saved.owner || "Unassigned",
        priority:saved.priority ? String(saved.priority).replace(/^./,(c)=>c.toUpperCase()) : "Medium",
        confidence:saved.confidence || item.confidence || "Medium",department:item.department || "Unassigned",source:saved.source || "Captured from notes"},...tasks]);
      await refreshActivity();
      setSuggestions((current) => current.filter((suggestion) => suggestion.id !== item.id));
      setNotice(saved.ownerUserId ? "Action approved and assigned to " + saved.owner + "." : "Action approved without an owner. It remains unassigned and requires follow-up.");
    } catch (error) { setNotice(error.message || "The action could not be saved."); }
  }
  function updateSuggestion(id,key,value) {
    setSuggestions((current) => current.map((item) => item.id === id ? {...item,[key]:value} : item));
  }
  async function createCalendarEvent(event) {
    const result = await apiFetch("/api/organisations/"+activeOrg.id+"/calendar-events",{method:"POST",body:JSON.stringify(event)});
    setCalendarEvents((current) => [...current,result.event]);
    await refreshActivity();
  }
  async function updateCalendarEvent(eventId,event) {
    const result = await apiFetch("/api/organisations/"+activeOrg.id+"/calendar-events/"+eventId,{method:"PATCH",body:JSON.stringify(event)});
    setCalendarEvents((current) => current.map((item) => item.id===eventId ? result.event : item));
    await refreshActivity();
  }
  async function deleteCalendarEvent(eventId) {
    await apiFetch("/api/organisations/"+activeOrg.id+"/calendar-events/"+eventId,{method:"DELETE"});
    setCalendarEvents((current) => current.filter((event) => event.id !== eventId));
    await refreshActivity();
  }

  if (!session?.user) return <AuthScreen invitationPending={Boolean(inviteToken)} />;
  if (authPending || accountLoading) return <main className="auth-shell"><section className="auth-card"><div className="auth-brand"><b>TaskPilot AI</b></div><p>Loading your secure company workspace…</p></section></main>;
  if (accountError) return <main className="auth-shell"><section className="auth-card"><div className="auth-brand"><b>TaskPilot AI</b></div><h1>{inviteToken ? "Invitation needs attention" : "Workspace unavailable"}</h1><p className="auth-intro">{accountError}</p><button className="primary auth-submit" onClick={() => window.location.reload()}>Try again</button>{inviteToken && <button className="quiet" onClick={() => authClient.signOut()}>Sign out and use another account</button>}</section></main>;
  if (!activeOrg) return <OrganisationSetup userName={session.user.name} onCreated={(organisation) => {setOrganisations([organisation]);setActiveOrg(organisation);setAccountError("");}} />;

  const canAdmin = ["owner","executive"].includes(activeOrg.role);
  const isDepartmentManager = activeOrg.role === "department_manager";
  const canViewTeam = canAdmin || isDepartmentManager;
  const overviewLabel = canAdmin ? "Executive overview" : isDepartmentManager ? "Department overview" : "My workspace";
  const visibleNav = navItems.filter((item) => !item.executive || canAdmin).map((item) => item.id === "overview" ? {...item,label:overviewLabel} : item);
  const currentNav = visibleNav.find((item) => item.id === activeSection) || visibleNav[0];
  const rangeDays = reportRange === "all" ? null : Number(reportRange);
  const reportTasks = tasks.filter((task) => {
    const departmentMatches = reportDepartment === "all" || task.department === reportDepartment;
    const createdAt = task.createdAt ? new Date(task.createdAt) : null;
    const dateMatches = !rangeDays || (createdAt && !Number.isNaN(createdAt.getTime()) && createdAt >= new Date(Date.now()-rangeDays*86400000));
    return departmentMatches && dateMatches;
  });
  const reportCompleted = reportTasks.filter((task) => task.status === "done");
  const reportOverdue = reportTasks.filter((task) => isActive(task) && task.dueDate && task.dueDate < todayISO);
  const now = new Date();
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";
  const todayText = now.toLocaleDateString("en-ZA",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  const upcoming = calendarEvents.filter((event) => new Date(event.startsAt) >= now).sort((a,b) => new Date(a.startsAt)-new Date(b.startsAt)).slice(0,5);
  const searchQuery = globalSearch.trim().toLowerCase();
  const searchResults = searchQuery ? [
    ...tasks.filter((task)=>[task.title,task.owner,task.department].some((value)=>String(value || "").toLowerCase().includes(searchQuery))).map((task)=>({id:task.id,title:task.title,subtitle:(task.department || "Unassigned")+" · "+(task.owner || "Unassigned"),type:"Task",target:"tasks",search:task.title})),
    ...departments.filter((department)=>[department.name,department.description].some((value)=>String(value || "").toLowerCase().includes(searchQuery))).map((department)=>({id:department.id,title:department.name,subtitle:"Department workspace",type:"Department",target:"departments",search:department.name})),
    ...calendarEvents.filter((event)=>[event.title,event.description,event.eventType].some((value)=>String(value || "").toLowerCase().includes(searchQuery))).map((event)=>({id:event.id,title:event.title,subtitle:event.eventType+" · "+new Date(event.startsAt).toLocaleDateString("en-ZA"),type:"Event",target:"meetings",search:""}))
  ].slice(0,8) : [];
  const initials = (session.user.name || "TP").split(/\s+/).map((part) => part[0]).join("").slice(0,2).toUpperCase();
  function navigate(section) {
    setActiveSection(section); setSidebarOpen(false); setNotificationsOpen(false); setAccountMenuOpen(false);
  }
  function switchOrganisation(id) {
    const next=organisations.find((item)=>item.id===id);
    if (!next || next.id===activeOrg.id) return;
    setAccountLoading(true);setTasks([]);setDepartments([]);setMembers([]);setCalendarEvents([]);setActivity([]);
    setGlobalSearch("");setSearchOpen(false);setReportDepartment("all");setReportRange("all");
    if (!["owner","executive"].includes(next.role) && ["admin","reports"].includes(activeSection)) setActiveSection("overview");
    setActiveOrg(next);
  }

  return <div className={"tp-shell "+(darkMode ? "tp-dark-mode" : "")+(compactMode ? " tp-compact-mode" : "")+" tp-font-"+preferences.fontScale+(preferences.reduceMotion ? " tp-reduce-motion" : "")+(preferences.highContrast ? " tp-high-contrast" : "")}>
    <aside className={"tp-sidebar "+(sidebarOpen ? "open" : "")}>
      <div className="tp-brand"><div className="tp-brand-mark" aria-label="TaskPilot PT monogram"><svg viewBox="0 0 40 36" aria-hidden="true"><path fill="#85a0ff" d="M1 3h28l-6 7h-8v23H8V10H1z"/><path fill="#ff5a00" fillRule="evenodd" d="M18 13h16l6 6-8 8h-9v6h-7V17zm6 5v4h7l4-4z"/></svg></div><div className="tp-brand-copy"><div className="tp-brand-name">TaskPilot AI</div><small className="tp-brand-tag">EXECUTIVE COMMAND CENTRE</small></div></div>
      <div className="tp-nav-label">WORKSPACE</div>
      {visibleNav.map((item) => <React.Fragment key={item.id}>
        {item.id==="reports" && <div className="tp-nav-label">INTELLIGENCE</div>}
        <button className={"tp-nav-item "+(activeSection===item.id ? "active" : "")} onClick={() => navigate(item.id)} aria-current={activeSection===item.id ? "page" : undefined}>
          <span className="tp-nav-icon"><Glyph name={item.icon}/></span><span className="tp-nav-text">{item.label}</span>
        </button>
      </React.Fragment>)}
      <div className="tp-sidebar-spacer"/>
      <div className="tp-sidebar-footer">
        <button className="tp-user-button" onClick={() => setAccountMenuOpen((open) => !open)} aria-expanded={accountMenuOpen}>
          <span className="tp-avatar">{initials}</span><span className="tp-user-copy"><b>{session.user.name || "Workspace member"}</b><small>{activeOrg.role.replaceAll("_"," ")} · {activeOrg.name}</small></span><span aria-hidden="true">⌃</span>
        </button>
        {accountMenuOpen && <div className="tp-account-menu"><div><b>{session.user.name || "Workspace member"}</b><small>{session.user.email || "Signed-in account"}</small></div><button onClick={() => navigate("admin")} disabled={!canAdmin}>Company administration</button><button onClick={() => authClient.signOut()}>Sign out securely ↗</button></div>}
      </div>
    </aside>
    {sidebarOpen && <button className="tp-sidebar-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}/>}
    <main className="tp-main">
      <header className="tp-topbar">
        <button className="tp-icon-button tp-mobile-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Glyph name="menu"/></button>
        <div className="tp-page-intro"><div className="tp-breadcrumb">{activeOrg.name} / {currentNav.label}</div><h1>{activeSection==="overview" ? greeting+", "+(session.user.name?.split(" ")[0] || "there") : currentNav.label}</h1><p>{activeSection==="overview" ? "Your organisation at a glance. Focus on what moves the business forward." : activeSection==="calendar" ? "One shared schedule for organisational commitments and task deadlines." : activeSection==="assistant" ? "Turn natural-language instructions into reviewable organisational actions." : todayText}</p></div>
        <div className="tp-topbar-actions">
          <button className="tp-theme-toggle" onClick={() => setDarkMode((value)=>!value)} aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"} title={darkMode ? "Switch to light mode" : "Switch to dark mode"}><span aria-hidden="true">{darkMode ? "☀" : "☾"}</span><b>{darkMode ? "Light mode" : "Dark mode"}</b></button>
          <div className="tp-search"><span><Glyph name="search"/></span><input aria-label="Search organisation" placeholder="Search tasks, teams, events…" value={globalSearch} onFocus={()=>setSearchOpen(true)} onChange={(event)=>{setGlobalSearch(event.target.value);setSearchOpen(true);}} onKeyDown={(event)=>{if(event.key==="Enter" && searchResults[0]){navigate(searchResults[0].target);setGlobalSearch(searchResults[0].search);setSearchOpen(false);}}}/>{searchOpen && globalSearch.trim() && <div className="tp-search-results">{searchResults.length ? searchResults.map((item)=><button key={item.type+"-"+item.id} onClick={()=>{navigate(item.target);setGlobalSearch(item.search);setSearchOpen(false);}}><span>{item.type}</span><b>{item.title}</b><small>{item.subtitle}</small></button>) : <p>No matching organisation records.</p>}</div>}</div>
          <select className="tp-org-select" aria-label="Company workspace" value={activeOrg.id} onChange={(event) => switchOrganisation(event.target.value)}>{organisations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          <div className="tp-notification-wrap"><button className="tp-icon-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}><Glyph name="bell"/>{preferences.inAppReminders && (overdueTasks.length || upcoming.length) ? <i className="tp-notification-dot"/> : null}</button>
            {notificationsOpen && <div className="tp-notification-panel"><b>Organisation notifications</b>{!preferences.inAppReminders ? <p>In-app reminders are paused in your notification preferences.</p> : <><p>{overdueTasks.length} overdue task{overdueTasks.length===1?"":"s"} require attention.</p>{upcoming.slice(0,3).map((event) => <div key={event.id}><span>{event.title}</span><small>{new Date(event.startsAt).toLocaleString("en-ZA",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</small></div>)}{!overdueTasks.length && !upcoming.length && <small>You're up to date.</small>}</>}</div>}
          </div>
        </div>
      </header>

      <div className="tp-content">
        {inviteMessage && <p className="tp-feedback" role="status">{inviteMessage}</p>}
        {activeSection==="overview" && <><div className="tp-page-heading"><div><h2>{overviewLabel}</h2><p>{canAdmin ? "Performance, delivery risks and upcoming commitments across "+activeOrg.name+"." : isDepartmentManager ? "Delivery, risks and commitments across your assigned department." : "Your assigned work, deadlines and upcoming commitments."}</p></div><span className="tp-today-chip">{todayText}</span></div><ExecutiveOverview tasks={tasks} departments={departments} events={calendarEvents} activity={activity} members={members} canViewTeam={canAdmin || isDepartmentManager} timezone={activeOrg.timezone || "Africa/Johannesburg"} onNavigate={navigate} notes={notes} setNotes={setNotes} onAnalyse={analyse} busy={busy} suggestions={suggestions} summary={summary} notice={notice}/></>}

        {activeSection==="calendar" && <><div className="tp-page-heading"><div><h2>{canAdmin ? "Company calendar" : isDepartmentManager ? "Department calendar" : "My calendar"}</h2><p>Task due dates remain connected to their source records. Calendar events follow your organisation role and department access.</p></div></div><OperationalCalendar tasks={tasks} events={calendarEvents} departments={departments} timezone={activeOrg.timezone || "Africa/Johannesburg"} firstDayOfWeek={preferences.firstDayOfWeek} defaultView={preferences.defaultCalendarView} defaultStartTime={preferences.workdayStart} defaultEndTime={preferences.workdayEnd} onCreateEvent={createCalendarEvent} onUpdateEvent={updateCalendarEvent} onDeleteEvent={deleteCalendarEvent}/></>}

        {activeSection==="departments" && <><div className="tp-page-heading"><div><h2>Department workspaces</h2><p>Department-level workload and delivery from the organisation's live task records.</p></div>{canAdmin && <button className="tp-primary-button" onClick={() => navigate("admin")}>Manage departments +</button>}</div><div className="tp-workspace-grid">{departments.map((department) => {
          const assigned = tasks.filter((task) => task.departmentId===department.id || task.department===department.name);
          const doneCount = assigned.filter((task) => task.status==="done").length;
          const openCount = assigned.filter(isActive).length;
          const lateCount = assigned.filter((task) => isActive(task) && task.dueDate && task.dueDate < todayISO).length;
          const departmentLead = members.find((member)=>member.role==="department_manager" && member.departmentId===department.id);
          const teamMembers = members.filter((member)=>member.departmentId===department.id);
          const teamCount = teamMembers.length;
          return <article className="tp-workspace-card" key={department.id}><div className="tp-section-heading"><div><span className="tp-kicker">DEPARTMENT</span><h2>{department.name}</h2><p>{department.description || "Connected organisational workspace"}</p><small className="tp-department-meta">{canViewTeam ? (departmentLead ? "Lead: "+departmentLead.name : "Lead not assigned")+" · "+teamCount+" members" : "Your assigned department workspace"}</small></div><span className="tp-status-pill">{department.isActive===false ? "Inactive" : "Active"}</span></div><div className="tp-workspace-grid"><div className="tp-workspace-stat"><span>Total tasks</span><b>{assigned.length}</b></div><div className="tp-workspace-stat"><span>Outstanding</span><b>{openCount}</b></div><div className="tp-workspace-stat"><span>Completed</span><b>{doneCount}</b></div></div><div className="tp-progress-wrap" style={{marginTop:14}}><div className="tp-progress-track"><i style={{width:(assigned.length ? doneCount/assigned.length*100 : 0)+"%"}}/></div><span>{assigned.length ? Math.round(doneCount/assigned.length*100) : 0}%</span></div><p className={lateCount ? "tp-danger-text" : ""} style={{fontSize:9,margin:"10px 0 0"}}>{lateCount} overdue task{lateCount===1?"":"s"}</p>{canViewTeam && <section className="tp-team-panel" aria-label={department.name+" team"}><div className="tp-team-heading"><b>Department team</b><span>{teamCount} active member{teamCount===1?"":"s"}</span></div>{teamMembers.length ? <div className="tp-team-list">{teamMembers.map((member)=><div className="tp-team-member" key={member.id}><span className="tp-team-avatar">{member.name.split(/\s+/).map((part)=>part[0]).join("").slice(0,2).toUpperCase()}</span><span className="tp-team-member-copy"><b>{member.name}</b><small>{member.role.replaceAll("_"," ")}{member.id===departmentLead?.id ? " · Department lead" : ""}</small></span></div>)}</div> : <p className="tp-team-empty">No active members are assigned to this department yet.</p>}</section>}<button className="tp-text-button" onClick={() => {setGlobalSearch(department.name);navigate("tasks");}}>View department tasks →</button></article>;
        })}{!departments.length && <div className="tp-empty-state">No active departments are configured for this organisation.</div>}</div></>}

        {activeSection==="tasks" && <><div className="tp-page-heading"><div><h2>Tasks & priorities</h2><p>Manage accountable work, ownership, deadlines and delivery status.</p></div></div><section className="tp-card"><div className="tp-page-toolbar"><div className="tp-filter-row">{[["all","All tasks"],["open","Outstanding"],["undated","Needs a date"],["done","Completed"]].map(([value,label]) => <button key={value} className={"tp-filter-chip "+(filter===value ? "active" : "")} onClick={() => setFilter(value)}>{label}</button>)}</div><span style={{fontSize:9,color:"var(--tp-muted)"}}>{visibleTasks.length} records</span></div><div className="tp-task-table-wrap"><table className="tp-task-table"><thead><tr><th>Task</th><th>Owner</th><th>Department</th><th>Due date</th><th>Priority</th><th>Status</th>{canAdmin && <th/>}</tr></thead><tbody>{visibleTasks.map((task) => <tr key={task.id}>
          <td className="tp-task-title"><input className="tp-inline-input" style={{maxWidth:220,width:"100%"}} aria-label="Task title" value={task.title} onChange={(event) => patch(task.id,"title",event.target.value)} onBlur={() => syncTask(task.id,"title",task.title)}/><small className="tp-task-sub">{task.source || "Company action"}</small></td>
          <td><select className="tp-inline-select" aria-label="Task owner" value={task.ownerUserId || ""} onChange={(event)=>patch(task.id,"ownerUserId",event.target.value || null)}><option value="">{task.owner || "Unassigned"}</option>{members.map((member)=><option key={member.id} value={member.id}>{member.name}</option>)}</select></td>
          <td><select className="tp-inline-select" aria-label="Task department" value={task.department || "Unassigned"} onChange={(event) => patch(task.id,"department",event.target.value)}><option>Unassigned</option>{departments.map((department) => <option key={department.id}>{department.name}</option>)}</select></td>
          <td><input className="tp-inline-input" aria-label="Task due date" type="date" value={task.dueDate || ""} onChange={(event) => patch(task.id,"dueDate",event.target.value)}/></td>
          <td><select className="tp-inline-select" aria-label="Task priority" value={task.priority || "Medium"} onChange={(event) => patch(task.id,"priority",event.target.value)}><option value="Urgent">Critical</option><option>High</option><option>Medium</option><option>Low</option></select></td>
          <td><select className="tp-inline-select" aria-label="Task status" value={task.status || "open"} onChange={(event) => patch(task.id,"status",event.target.value)}>{statusOptions.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></td>
          {canAdmin && <td><button className="tp-icon-button" aria-label="Delete task" onClick={() => removeTask(task.id)}>×</button></td>}
        </tr>)}</tbody></table></div>{!visibleTasks.length && <div className="tp-empty-state">No tasks match this view.</div>}</section></>}

        {activeSection==="meetings" && <><div className="tp-page-heading"><div><h2>Meetings & events</h2><p>Upcoming company commitments and department events.</p></div><button className="tp-primary-button" onClick={() => navigate("calendar")}>Open calendar +</button></div><section className="tp-card"><div className="tp-record-list">{[...calendarEvents].sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt)).map((event) => <article className="tp-record" key={event.id}><span className="tp-department-mark">▦</span><div className="tp-record-main"><b>{event.title}</b><small>{event.description || "No event description provided."}</small></div><div className="tp-record-meta"><span>{event.eventType}</span><span>{new Date(event.startsAt).toLocaleString("en-ZA",{weekday:"short",day:"numeric",month:"short",hour:event.allDay?undefined:"2-digit",minute:event.allDay?undefined:"2-digit"})}</span></div></article>)}{!calendarEvents.length && <div className="tp-empty-state">No meetings or events have been scheduled yet. Create the first one in the company calendar.</div>}</div></section></>}

        {activeSection==="reports" && canAdmin && <><div className="tp-page-heading"><div><h2>Reports & insights</h2><p>Live operational indicators calculated from current organisation records.</p></div></div><div className="tp-report-filters"><label>Reporting period<select value={reportRange} onChange={(event)=>setReportRange(event.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All recorded tasks</option></select></label><label>Department<select value={reportDepartment} onChange={(event)=>setReportDepartment(event.target.value)}><option value="all">All departments</option>{departments.map((department)=><option key={department.id} value={department.name}>{department.name}</option>)}</select></label></div><div className="tp-metric-grid"><article className="tp-metric-card"><div className="tp-metric-top">Tasks in period</div><strong>{reportTasks.length}</strong><small>Records created in selected period</small></article><article className="tp-metric-card"><div className="tp-metric-top">Completion rate</div><strong>{reportTasks.length ? Math.round(reportCompleted.length/reportTasks.length*100) : 0}%</strong><small>Completed of filtered tasks</small></article><article className="tp-metric-card"><div className="tp-metric-top">Overdue</div><strong>{reportOverdue.length}</strong><small>Outstanding past deadline</small></article><article className="tp-metric-card"><div className="tp-metric-top">Unassigned</div><strong>{reportTasks.filter((task)=>!task.departmentId && (!task.department || task.department==="Unassigned")).length}</strong><small>Without department ownership</small></article></div><div className="tp-overview-grid"><section className="tp-card"><div className="tp-section-heading"><div><span className="tp-kicker">WORKLOAD DISTRIBUTION</span><h2>Tasks by department</h2><p>Current task volume, not a historical trend.</p></div></div>{departments.map((department) => {const count=reportTasks.filter((task)=>task.departmentId===department.id || task.department===department.name).length;return <div className="tp-department-row" key={department.id}><div className="tp-department-name"><b>{department.name}</b></div><div className="tp-progress-wrap"><div className="tp-progress-track"><i style={{width:(reportTasks.length?count/reportTasks.length*100:0)+"%"}}/></div><span>{count}</span></div></div>;})}</section><section className="tp-card"><div className="tp-section-heading"><div><span className="tp-kicker">TASK STATUS</span><h2>Delivery state</h2><p>Distribution of current task records.</p></div></div>{statusOptions.map(([value,label]) => {const count=reportTasks.filter((task)=>task.status===value).length;return <div className="tp-department-row" key={value}><div className="tp-department-name"><b>{label}</b></div><div className="tp-progress-wrap"><div className="tp-progress-track"><i style={{width:(reportTasks.length?count/reportTasks.length*100:0)+"%"}}/></div><span>{count}</span></div></div>;})}</section></div></>}

        {activeSection==="assistant" && <><div className="tp-page-heading"><div><h2>AI operations assistant</h2><p>Analyse notes and turn supported commitments into proposed actions for human review.</p></div><span className="tp-status-pill">Human approval required</span></div><div className="tp-ai-layout"><section className="tp-card"><div className="tp-section-heading"><div><span className="tp-kicker">CAPTURE & CLARIFY</span><h2>What needs to get done?</h2><p>Paste meeting notes, transcripts or rough thoughts. AI will identify supported actions.</p></div></div><textarea className="tp-ai-textarea" value={notes} onChange={(event)=>setNotes(event.target.value)} placeholder="Paste your notes here…"/><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginTop:12,flexWrap:"wrap"}}><small style={{color:"var(--tp-muted)",fontSize:8}}>AI output is a suggestion, not a confirmed fact.</small><button className="tp-primary-button" disabled={busy || !notes.trim() || suggestions.length>0} onClick={analyse}>{busy ? "Analysing…" : suggestions.length ? "Review pending suggestions first" : "✦ Analyse notes"}</button></div><div className="tp-ai-summary" style={{marginTop:15}}><b>AI SUMMARY</b><p style={{margin:"7px 0 0"}}>{summary}</p></div><p className="tp-feedback" role="status">{notice}</p></section><aside className="tp-card"><span className="tp-kicker">TRUST & CONTROL</span><h2 className="tp-card-title">Human-in-the-loop AI</h2><p style={{fontSize:10,lineHeight:1.7,color:"var(--tp-muted)"}}>TaskPilot AI does not silently create or assign company work. Every suggestion remains editable until an authorised user approves it.</p><ul className="tp-ai-rules"><li>Owners are not guessed.</li><li>Deadlines require supporting evidence.</li><li>Source quotes are checked against your notes.</li><li>Approved actions are saved to the active company.</li></ul></aside></div>{suggestions.length>0 && <section className="tp-card"><div className="tp-section-heading"><div><span className="tp-kicker">REVIEW REQUIRED</span><h2>Proposed actions ({suggestions.length})</h2><p>Edit the details, then approve or reject each action.</p></div><button className="tp-secondary-button" onClick={()=>{setSuggestions([]);setNotice("All pending suggestions discarded.");}}>Discard all</button></div><div className="tp-record-list">{suggestions.map((item)=> <article className="tp-suggestion" key={item.id}><label className="tp-field">ACTION TITLE<input value={item.title} onChange={(event)=>updateSuggestion(item.id,"title",event.target.value)}/></label>{item.sourceQuote && <blockquote className="tp-evidence">{item.sourceQuote}</blockquote>}<div className="tp-form-grid"><label className="tp-field">ASSIGN TO<select value={item.ownerUserId || ""} onChange={(event)=>updateSuggestion(item.id,"ownerUserId",event.target.value)}><option value="">Unassigned — choose later</option>{item.suggestedOwnerMemberId && <option value={item.suggestedOwnerMemberId}>Confirm suggested owner: {item.suggestedOwner}</option>}{members.filter((member)=>member.id!==item.suggestedOwnerMemberId).map((member)=><option key={member.id} value={member.id}>{member.name}</option>)}</select><small className="tp-owner-suggestion">{item.ownerUserId ? <>Confirmed owner: <strong>{members.find((member)=>member.id===item.ownerUserId)?.name || "Selected member"}</strong> · Human-confirmed.</> : item.suggestedOwner ? <>AI owner candidate: <strong>{item.suggestedOwner}</strong>{item.suggestedOwnerInDirectory ? " · Select the matching member above to confirm assignment." : " · This person is not an active workspace member; choose a verified member or leave unassigned."}</> : "No accountable owner was established from the notes. This action will remain unassigned until a member is selected."}</small></label><label className="tp-field">DUE DATE<input type="date" value={item.dueDate || ""} onChange={(event)=>updateSuggestion(item.id,"dueDate",event.target.value)}/></label><label className="tp-field">PRIORITY<select value={item.priority || "Medium"} onChange={(event)=>updateSuggestion(item.id,"priority",event.target.value)}><option>Urgent</option><option>High</option><option>Medium</option><option>Low</option></select></label><label className="tp-field">DEPARTMENT<select value={item.department || "Unassigned"} onChange={(event)=>updateSuggestion(item.id,"department",event.target.value)}><option>Unassigned</option>{departments.map((department)=><option key={department.id}>{department.name}</option>)}</select></label></div><div className="tp-suggestion-actions"><span>Confidence: {item.confidence || "Not provided"}</span><button className="tp-secondary-button" onClick={()=>{setSuggestions((current)=>current.filter((entry)=>entry.id!==item.id));setNotice("Suggestion rejected.");}}>Reject</button><button className="tp-primary-button" disabled={!item.title?.trim()} onClick={()=>approve(item)}>{item.ownerUserId ? "Approve assigned action" : "Approve as unassigned"}</button></div></article>)}</div></section>}</>}

        {activeSection==="admin" && canAdmin && <CompanyAdmin organisation={activeOrg} departments={departments} members={adminMembers} onMembersUpdated={(updated)=>{setAdminMembers(updated);setMembers(updated.filter((member)=>member.status==="active"));refreshActivity();}} onOrganisationUpdated={(updated)=>{setActiveOrg((current)=>({...current,...updated}));setOrganisations((current)=>current.map((item)=>item.id===updated.id?{...item,...updated}:item));refreshActivity();}} onDepartmentsUpdated={(updated)=>{setDepartments(updated);refreshActivity();}}/>}
        {activeSection==="settings" && <section className="tp-settings-layout">
          <div className="tp-page-heading"><div><h2>Settings centre</h2><p>Personalise your workspace, manage your preferences and review account controls.</p></div><span className="tp-settings-saved">Saved on this device</span></div>
          <div className="tp-settings-shell">
            <nav className="tp-settings-nav" aria-label="Settings categories">{[["profile","Profile & account","◉"],["notifications","Notifications","♧"],["calendar","Calendar & workday","▦"],["display","Accessibility & display","◐"],["organisation","Organisation","⌂"],["security","Security & sessions","◇"]].map(([key,label,icon])=><button key={key} className={settingsTab===key?"active":""} onClick={()=>setSettingsTab(key)}><span>{icon}</span>{label}</button>)}</nav>
            <div className="tp-settings-panel">
              {settingsTab==="profile" && <><div className="tp-settings-section-title"><span className="tp-kicker">YOUR ACCOUNT</span><h3>Profile & account</h3><p>Identity details associated with your authenticated TaskPilot account.</p></div><div className="tp-profile-summary"><div className="tp-profile-avatar">{(workspaceUser?.display_name || session.user.name || "U").split(/\s+/).map((part)=>part[0]).join("").slice(0,2).toUpperCase()}</div><div><b>{workspaceUser?.display_name || session.user.name || "TaskPilot user"}</b><small>{workspaceUser?.email || session.user.email || "Email unavailable"}</small><span>{activeOrg.role.replaceAll("_"," ")} · {activeOrg.name}</span></div></div><div className="tp-settings-info-grid"><div><small>Account email</small><b>{workspaceUser?.email || session.user.email || "Not available"}</b></div><div><small>Active workspace</small><b>{activeOrg.name}</b></div><div><small>Workspace role</small><b>{activeOrg.role.replaceAll("_"," ")}</b></div><div><small>Time zone</small><b>{activeOrg.timezone || "Africa/Johannesburg"}</b></div></div><p className="tp-settings-callout">Profile editing is not enabled yet. Account identity is managed by your secure sign-in provider; this screen will not pretend local edits update your account.</p></>}
              {settingsTab==="notifications" && <><div className="tp-settings-section-title"><span className="tp-kicker">STAY INFORMED</span><h3>Notification preferences</h3><p>Choose the updates you want TaskPilot to prepare for your workspace.</p></div>{[["emailTaskUpdates","Task and ownership updates","Changes to assigned work and task status."],["emailCalendarChanges","Calendar changes","New, updated and cancelled calendar events."],["inAppReminders","In-app reminders","Deadline and upcoming commitment reminders."],["weeklyDigest","Weekly activity digest","A weekly summary of activity and delivery."]].map(([key,label,desc])=><div className="tp-preference-row" key={key}><div><b>{label}</b><small>{desc}</small></div><button className={"tp-setting-switch "+(preferences[key]?"is-on":"")} role="switch" aria-checked={Boolean(preferences[key])} onClick={()=>updatePreference(key,!preferences[key])}><span/>{preferences[key]?"On":"Off"}</button></div>)}<p className="tp-settings-callout">These are saved preferences only. Email and push delivery channels are not connected yet, so switching them on does not send notifications.</p></>}
              {settingsTab==="calendar" && <><div className="tp-settings-section-title"><span className="tp-kicker">PLAN YOUR TIME</span><h3>Calendar & working days</h3><p>Set your preferred calendar layout and normal working hours.</p></div><div className="tp-preference-row"><div><b>Week starts on</b><small>Choose the first day shown in calendar grids.</small></div><select value={preferences.firstDayOfWeek} onChange={(event)=>updatePreference("firstDayOfWeek",event.target.value)}><option value="monday">Monday</option><option value="sunday">Sunday</option></select></div><div className="tp-preference-row"><div><b>Default calendar view</b><small>Opening view when you visit the calendar.</small></div><select value={preferences.defaultCalendarView} onChange={(event)=>updatePreference("defaultCalendarView",event.target.value)}>{["month","week","day","agenda"].map((v)=><option key={v} value={v}>{v[0].toUpperCase()+v.slice(1)}</option>)}</select></div><div className="tp-preference-row tp-workday-row"><div><b>Working days</b><small>Select the days you normally work.</small></div><div className="tp-day-picker">{[["monday","Mon"],["tuesday","Tue"],["wednesday","Wed"],["thursday","Thu"],["friday","Fri"],["saturday","Sat"],["sunday","Sun"]].map(([key,label])=><button key={key} className={preferences.workDays.includes(key)?"selected":""} onClick={()=>updatePreference("workDays",preferences.workDays.includes(key)?preferences.workDays.filter((day)=>day!==key):[...preferences.workDays,key])}>{label}</button>)}</div></div><div className="tp-preference-row"><div><b>Working hours</b><small>Your usual daily start and finish times.</small></div><div className="tp-time-range"><input type="time" value={preferences.workdayStart} onChange={(event)=>updatePreference("workdayStart",event.target.value)}/><span>to</span><input type="time" value={preferences.workdayEnd} onChange={(event)=>updatePreference("workdayEnd",event.target.value)}/></div></div><p className="tp-settings-callout">These are saved as your personal work pattern. They do not yet alter calendar availability or automatically schedule around non-working days.</p></>}
              {settingsTab==="display" && <><div className="tp-settings-section-title"><span className="tp-kicker">MAKE IT YOURS</span><h3>Accessibility & display</h3><p>Adjust the interface for your comfort and preferred reading density.</p></div><div className="tp-preference-row"><div><b>Colour theme</b><small>Both themes retain the same glass surfaces and luminous accents.</small></div><button className={"tp-setting-switch "+(darkMode?"is-on":"")} role="switch" aria-checked={darkMode} onClick={()=>setDarkMode((value)=>!value)}><span/>{darkMode?"Dark glass":"Light glass"}</button></div><div className="tp-preference-row"><div><b>Interface density</b><small>Choose spacing across workspace panels.</small></div><div className="tp-setting-choice"><button className={!compactMode?"selected":""} onClick={()=>setCompactMode(false)}>Comfortable</button><button className={compactMode?"selected":""} onClick={()=>setCompactMode(true)}>Compact</button></div></div><div className="tp-preference-row"><div><b>Text size</b><small>Increase interface text for easier reading.</small></div><select value={preferences.fontScale} onChange={(event)=>updatePreference("fontScale",event.target.value)}><option value="normal">Standard</option><option value="large">Large</option><option value="larger">Extra large</option></select></div><div className="tp-preference-row"><div><b>Reduce motion</b><small>Limit non-essential interface animations.</small></div><button className={"tp-setting-switch "+(preferences.reduceMotion?"is-on":"")} role="switch" aria-checked={preferences.reduceMotion} onClick={()=>updatePreference("reduceMotion",!preferences.reduceMotion)}><span/>{preferences.reduceMotion?"On":"Off"}</button></div><div className="tp-preference-row"><div><b>Enhanced contrast</b><small>Strengthen borders and text separation.</small></div><button className={"tp-setting-switch "+(preferences.highContrast?"is-on":"")} role="switch" aria-checked={preferences.highContrast} onClick={()=>updatePreference("highContrast",!preferences.highContrast)}><span/>{preferences.highContrast?"On":"Off"}</button></div></>}
              {settingsTab==="organisation" && <><div className="tp-settings-section-title"><span className="tp-kicker">COMPANY WORKSPACE</span><h3>Organisation configuration</h3><p>Company-wide configuration is separate from your personal preferences.</p></div><div className="tp-settings-info-grid"><div><small>Organisation</small><b>{activeOrg.name}</b></div><div><small>Your access level</small><b>{activeOrg.role.replaceAll("_"," ")}</b></div><div><small>Time zone</small><b>{activeOrg.timezone || "Africa/Johannesburg"}</b></div><div><small>Administration access</small><b>{canAdmin?"Authorised administrator":"Restricted"}</b></div></div>{canAdmin?<><p className="tp-settings-callout">You can manage company identity, time zone, departments and membership from the administration workspace.</p><button className="tp-primary-button" onClick={()=>navigate("admin")}>Open company administration →</button></>:<p className="tp-settings-callout">Organisation configuration is restricted to owners and executives. Contact an authorised administrator if company details need to change.</p>}</>}
              {settingsTab==="security" && <><div className="tp-settings-section-title"><span className="tp-kicker">ACCOUNT PROTECTION</span><h3>Security & sessions</h3><p>Review your current sign-in and safely end this session.</p></div><div className="tp-security-status"><span className="tp-security-indicator"/> <div><b>Authenticated session active</b><small>Your account is signed in through the configured Neon authentication provider.</small></div></div><div className="tp-settings-info-grid"><div><small>Signed-in account</small><b>{session.user.email || session.user.name || "Current user"}</b></div><div><small>Session status</small><b>Active on this device</b></div></div><div className="tp-security-actions"><button className="tp-secondary-button" onClick={async()=>{try{await authClient.signOut();}catch(error){setNotice(error.message || "Unable to sign out. Please try again.");}}}>Sign out of this device</button></div><p className="tp-settings-callout">Active-session listing, remote session revocation, password changes and multi-factor controls are not exposed by the current app integration. We will only add them when the authentication provider supports them securely.</p></>}
            </div>
          </div>
        </section>}
      </div>
      <footer className="tp-footer">TaskPilot AI <span>·</span> One Organisation. Connected Departments. Clear Priorities. Smarter Execution.</footer>
    </main>
  </div>;
}
