import {useEffect,useState} from 'react';
import {ActivityIndicator,StyleSheet,Text,TextInput,View} from 'react-native';
import type {Proposal} from '../planning/contracts';
import type {Routine,TaskContext} from '../planning/routinePlanning';
import {api} from '../services/apiFetch';
import {displayError} from '../services/displayError';
import {calendarDayKey,type CalendarEntry} from '../services/calendarView';
import {normalizeNewPlannerWindow} from '../services/taskDeadline';
import ActionButton from '../components/ActionButton';
import PlannerCalendarButton from './PlannerCalendarButton';
import {colors,input} from '../ui/theme';

type Task={id:string;title:string;minutes:number;revision:number;context:TaskContext|null;suggestion:TaskContext|null};
type Setup={routine:Routine|null;revision:number;tasks:Task[]};
type Plan={proposal:Proposal|null;selected:{taskId:string;title:string;context:TaskContext;startsAt:string;endsAt:string;minutes:number}[];skipped:{taskId:string;title:string;reason:string}[]};
const defaults=():Routine=>({timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,wake:'07:00',sleep:'23:00',place:'Office',start:'09:00',end:'17:00',days:[1,2,3,4,5],allows:'work',breaks:[]});
const label=(value:TaskContext)=>value==='work'?'Work':'Personal';

export default function PlannerPanel({renderHeader}:{
  renderHeader:(refresh:()=>void, disabled:boolean)=>React.ReactNode;
}){
  const [day,setDay]=useState(()=>new Date());
  const [setup,setSetup]=useState<Setup|null>(null),[draft,setDraft]=useState<Routine>(defaults);
  const [editing,setEditing]=useState(false),[events,setEvents]=useState<(CalendarEntry&{revision:number;task_id:string|null})[]>([]);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [plan,setPlan]=useState<Plan|null>(null),[refresh,setRefresh]=useState(0);
  const [removeEvent,setRemoveEvent]=useState<string|null>(null);
  const [eventOpen,setEventOpen]=useState(false),[eventTitle,setEventTitle]=useState(''),[eventStart,setEventStart]=useState('10:00'),[eventEnd,setEventEnd]=useState('11:00');
  const key=calendarDayKey(day);
  const routine=setup?.routine;
  const time=(value:string)=>new Date(value).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',timeZone:routine?.timeZone});
  const wall=(value:string)=>{const [hour,minute]=value.split(':').map(Number);return (hour%12||12)+':'+String(minute).padStart(2,'0')+(hour<12?' AM':' PM');};
  const choose=(date:Date)=>{setDay(date);setPlan(null);setNotice('');setError('');setEventOpen(false);};
  useEffect(()=>{
    let active=true;
    setLoading(true);setError('');
    const start=new Date(day.getFullYear(),day.getMonth(),day.getDate()).toISOString();
    const end=new Date(day.getFullYear(),day.getMonth(),day.getDate()+1).toISOString();
    Promise.all([api<Setup>('/planner/routine'),api<{items:(CalendarEntry&{revision:number;task_id:string|null})[]}>(`/calendar?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`)])
      .then(([data,calendar])=>{if(active){setSetup(data);setEvents(calendar.items);}})
      .catch(reason=>{if(active)setError(displayError(reason));})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[key,refresh]);

  async function perform(action:()=>Promise<void>){
    setBusy(true);setError('');setNotice('');
    try{await action();}catch(reason){setError(displayError(reason));}finally{setBusy(false);}
  }
  function field(name:string,value:string,change:(value:string)=>void,timeField=false){
    return <View style={s.field}><Text style={s.label}>{name}</Text><TextInput accessibilityLabel={name} value={value} editable={!busy} onChangeText={change} maxLength={timeField?5:80} placeholder={timeField?'HH:mm':name==='Meal or travel name'?'e.g. Lunch or commute':'e.g. Office'} placeholderTextColor={colors.subtle} style={input}/></View>;
  }
  function edit(key: keyof Routine,value:unknown){setDraft(previous=>({...previous,[key]:value}));}
  async function saveRoutine(){
    const saved=await api<{routine:Routine;revision:number}>('/planner/routine','PUT',{routine:draft,revision:setup?.revision??0});
    setSetup(previous=>({...saved,tasks:previous?.tasks??[]}));setEditing(false);setPlan(null);setNotice('Routine saved. We’ll use it for future plans.');
  }
  async function setContext(task:Task,context:TaskContext){
    await api(`/planner/tasks/${task.id}/context`,'PUT',{context,revision:task.revision});
    setPlan(null);setRefresh(value=>value+1);
  }
  async function decide(decision:'apply'|'reject'|'undo'){
    if(!plan?.proposal)return;
    const {item}=await api<{item:Proposal}>(`/ai/actions/${plan.proposal.id}/${decision}`,'POST',{confirmed:true});
    setPlan({...plan,proposal:item});
    setNotice(decision==='apply'?'Your plan is on your calendar.':decision==='undo'?'Plan removed from your calendar.':'Suggestion dismissed.');
    setRefresh(value=>value+1);
  }
  const scheduledIds=new Set(events.map(event=>event.task_id).filter(Boolean));
  const pending=(setup?.tasks??[]).filter(task=>!scheduledIds.has(task.id));
  return <View style={s.page}>
    {renderHeader(()=>setRefresh(n=>n+1),loading||busy)}
    <View style={s.row}>
      {[0,1].map(offset=>{const date=new Date();date.setDate(date.getDate()+offset);return <ActionButton key={offset} title={offset?'Tomorrow':'Today'} variant={calendarDayKey(date)===key?'primary':'secondary'} disabled={busy} onPress={()=>choose(date)}/>;})}
      <PlannerCalendarButton start={key+' 09:00'} end={key+' 17:00'} title="Choose date" disabled={busy} onError={setError} onSelect={choose}/>
    </View>
    <Text style={s.body}>{day.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</Text>
    {loading?<ActivityIndicator accessibilityLabel="Loading your day"/>:null}
    {error?<View style={s.card}><Text accessibilityRole="alert" style={s.error}>{error}</Text><ActionButton title="Reload day" disabled={busy} onPress={()=>setRefresh(n=>n+1)}/></View>:null}
    {!loading && setup && <>
      {(!routine||editing)?<View style={s.card}>
        <Text style={s.heading}>Tell us about your usual day</Text>
        <Text style={s.body}>Save this once. Work tasks go into work hours. Personal tasks go before or after work. Sleep, meals, travel and meetings stay clear.</Text>
        <Text style={s.hint}>24-hour time · 20:00 means 8 PM · {draft.timeZone}</Text>
        <View style={s.row}>{field('I wake up at',draft.wake,v=>edit('wake',v),true)}{field('I go to bed at',draft.sleep,v=>edit('sleep',v),true)}</View>
        {field('Where do you work or study?',draft.place,v=>edit('place',v))}
        <View style={s.row}>{field('I start at',draft.start,v=>edit('start',v),true)}{field('I finish at',draft.end,v=>edit('end',v),true)}</View>
        <Text style={s.label}>Which days?</Text>
        <View style={s.row}>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((name,index)=><ActionButton key={name} title={name} variant={draft.days.includes(index)?'primary':'secondary'} disabled={busy} onPress={()=>edit('days',draft.days.includes(index)?draft.days.filter(d=>d!==index):[...draft.days,index])}/>)}</View>
        <Text style={s.label}>During {draft.place||'work'}, I can do…</Text>
        <View style={s.row}><ActionButton title="Only work tasks" variant={draft.allows==='work'?'primary':'secondary'} disabled={busy} onPress={()=>edit('allows','work')}/><ActionButton title="Work and personal tasks" variant={draft.allows==='both'?'primary':'secondary'} disabled={busy} onPress={()=>edit('allows','both')}/></View>
        <Text style={s.label}>Daily meals and travel</Text>
        {draft.breaks.map((slot,index)=><View key={index} style={s.card}>
          {field('Meal or travel name',slot.title,v=>edit('breaks',draft.breaks.map((b,i)=>i===index?{...b,title:v}:b)))}
          <View style={s.row}>{field('Starts',slot.start,v=>edit('breaks',draft.breaks.map((b,i)=>i===index?{...b,start:v}:b)),true)}{field('Ends',slot.end,v=>edit('breaks',draft.breaks.map((b,i)=>i===index?{...b,end:v}:b)),true)}</View>
          <ActionButton title="Remove" disabled={busy} onPress={()=>edit('breaks',draft.breaks.filter((_,i)=>i!==index))}/>
        </View>)}
        <ActionButton title="+ Add meal or travel" disabled={busy||draft.breaks.length>=10} onPress={()=>edit('breaks',[...draft.breaks,{title:'',start:'13:00',end:'14:00'}])}/>
        <ActionButton title={busy?'Saving…':'Save my routine'} variant="primary" disabled={busy} onPress={()=>void perform(saveRoutine)}/>
        {routine?<ActionButton title="Cancel" disabled={busy} onPress={()=>setEditing(false)}/>:null}
      </View>:<>
        <View style={s.card}>
          <View style={s.between}><Text style={s.heading}>Your routine</Text><ActionButton title="Edit" disabled={busy} onPress={()=>{setDraft({...routine,breaks:routine.breaks??[]});setEditing(true);setPlan(null);}}/></View>
          {routine.days.includes(day.getDay())?<><Text style={s.label}>{routine.place} · {wall(routine.start)} – {wall(routine.end)}</Text><Text style={s.body}>{routine.allows==='work'?'Work tasks during these hours. Personal tasks before or after.':'Work and personal tasks can fit during these hours.'}</Text></>:<Text style={s.body}>Day off · Personal tasks only</Text>}
          <Text style={s.hint}>Sleep · {wall(routine.sleep)} – {wall(routine.wake)}</Text>
          {(routine.breaks??[]).map((slot,index)=><Text key={index} style={s.body}>{slot.title} · {wall(slot.start)} – {wall(slot.end)} · Busy</Text>)}
          <Text style={s.hint}>Routine and suggested times use {routine.timeZone}.</Text>
        </View>
        <View style={s.card}>
          <Text style={s.heading}>Meetings and appointments</Text>
          <Text style={s.body}>These block both work and personal tasks.</Text>
          {events.length?events.map(event=><View key={event.id} style={s.event}><Text style={s.label}>{event.title}</Text><Text style={s.body}>{time(event.starts_at)} – {time(event.ends_at)}</Text>
            {!event.task_id && (removeEvent===event.id?<View style={{gap:8}}><Text style={s.body}>Remove this appointment? Its time will become available.</Text><View style={s.row}><ActionButton title="Remove appointment" disabled={busy} onPress={()=>void perform(async()=>{await api('/calendar/'+event.id,'DELETE',{revision:event.revision});setRemoveEvent(null);setPlan(null);setRefresh(n=>n+1);})}/><ActionButton title="Keep it" disabled={busy} onPress={()=>setRemoveEvent(null)}/></View></View>:<ActionButton title="Remove" disabled={busy} onPress={()=>setRemoveEvent(event.id)}/>)}
            </View>):<Text style={s.hint}>Nothing booked yet.</Text>}
          <ActionButton title="+ Add meeting or appointment" disabled={busy} onPress={()=>setEventOpen(!eventOpen)}/>
          {eventOpen?<View style={{gap:12}}>
            {field('What is it?',eventTitle,setEventTitle)}
            <View style={s.row}>{field('Starts',eventStart,setEventStart,true)}{field('Ends',eventEnd,setEventEnd,true)}</View>
            <Text style={s.hint}>24-hour time in your device’s time zone.</Text>
            <ActionButton title="Save appointment" disabled={busy||!eventTitle.trim()} onPress={()=>void perform(async()=>{
              const range=normalizeNewPlannerWindow(key+' '+eventStart,key+' '+eventEnd);
              await api('/calendar','POST',{title:eventTitle.trim(),...range});setEventOpen(false);setEventTitle('');setPlan(null);setRefresh(n=>n+1);
            })}/>
          </View>:null}
        </View>
        <View style={s.card}>
          <Text style={s.heading}>{pending.length} tasks waiting</Text>
          <Text style={s.body}>Check the labels below. Tap to correct a guess. Choose a type where we’re unsure.</Text>
          {pending.map(task=><View key={task.id} style={s.event}>
            <Text style={s.label}>{task.title} · {task.minutes} min</Text>
            {!task.context?<Text style={s.hint}>{task.suggestion?'Suggested: '+label(task.suggestion)+' · tap to change':'What kind of task is this?'}</Text>:null}
            <View style={s.row}>{(['work','personal'] as const).map(context=><ActionButton key={context} title={label(context)} disabled={busy} variant={(task.context??task.suggestion)===context?'primary':'secondary'} onPress={()=>void perform(()=>setContext(task,context))}/>)}</View>
          </View>)}
          {!pending.length?<Text style={s.body}>Add a task in My Tasks to get started.</Text>:null}
          <ActionButton title={busy?'Working…':'Plan it for me'} variant="primary" disabled={busy||!pending.some(t=>t.context||t.suggestion)} onPress={()=>void perform(async()=>{setPlan(null);setPlan(await api<Plan>('/planner/day','POST',{day:key}));})}/>
          {pending.some(t=>!t.context&&!t.suggestion)?<Text style={s.hint}>Unlabelled tasks stay waiting until you choose their type.</Text>:null}
        </View>
      </>}
    </>}
    {notice?<Text accessibilityLiveRegion="polite" style={s.feedback}>{notice}</Text>:null}
    {plan?<View style={s.card}>
      <Text style={s.heading}>Your suggested day</Text>
      {plan.selected.map(item=><View key={item.taskId} style={s.event}><Text style={s.label}>{time(item.startsAt)} – {time(item.endsAt)}</Text><Text style={s.body}>{item.title} · {label(item.context)}</Text></View>)}
      {!plan.selected.length?<Text style={s.body}>No tasks fit today.</Text>:null}
      {plan.proposal?.status==='pending'?<View style={s.row}><ActionButton title="Save this plan" variant="primary" disabled={busy} onPress={()=>void perform(()=>decide('apply'))}/><ActionButton title="Dismiss" disabled={busy} onPress={()=>void perform(()=>decide('reject'))}/></View>:null}
      {plan.proposal?.status==='applied'?<ActionButton title="Undo this plan" disabled={busy} onPress={()=>void perform(()=>decide('undo'))}/>:null}
      {plan.skipped.length?<><Text style={s.heading}>Still waiting</Text>{plan.skipped.map(item=><View key={item.taskId} style={s.event}><Text style={s.label}>{item.title}</Text><Text style={s.body}>{item.reason}</Text></View>)}<ActionButton title="Look at tomorrow" disabled={busy} onPress={()=>{const tomorrow=new Date(day);tomorrow.setDate(tomorrow.getDate()+1);choose(tomorrow);}}/></>:null}
    </View>:null}
  </View>;
}
const s=StyleSheet.create({
  page:{gap:18,width:'100%',maxWidth:760,alignSelf:'center'},

  heading:{fontSize:19,fontWeight:'600',color:colors.ink},
  card:{padding:20,gap:14,borderWidth:1,borderColor:colors.line,borderRadius:18,backgroundColor:colors.paperRaised},
  row:{flexDirection:'row',flexWrap:'wrap',gap:10},
  between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  field:{gap:6,flexGrow:1,minWidth:130},
  label:{fontSize:15,fontWeight:'600',color:colors.ink},
  body:{fontSize:14,lineHeight:22,color:colors.muted},
  hint:{fontSize:12,lineHeight:19,color:colors.muted},
  event:{gap:8,borderTopWidth:1,borderColor:colors.line,paddingTop:12},
  error:{color:colors.danger,lineHeight:22},
  feedback:{padding:14,backgroundColor:colors.greenSoft,color:colors.green},
});
