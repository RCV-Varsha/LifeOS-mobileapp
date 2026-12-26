import {ApiError, object, text, integer, choice} from './validation';
import type {WorkspaceTask} from './contracts';

export type TaskContext='work'|'personal';
export type Routine={timeZone:string;wake:string;sleep:string;place:string;start:string;end:string;days:number[];allows:'work'|'both';breaks:{title:string;start:string;end:string}[]};
export type ContextBlock={start:number;end:number;contexts:TaskContext[]};
const timePattern=/^([01]\d|2[0-3]):[0-5]\d$/;
export function validateRoutine(input:unknown):Routine {
  const b=object(input);
  const result:Routine={
    timeZone:text(b.timeZone,'Time zone',80),wake:text(b.wake,'Wake time',5),sleep:text(b.sleep,'Bedtime',5),
    place:text(b.place,'Routine name',80),start:text(b.start,'Work starts',5),end:text(b.end,'Work ends',5),
    days:Array.isArray(b.days)?b.days.map(day=>integer(day,'Day',0,6)):[],
    allows:choice(b.allows,['work','both'],'Tasks allowed'),
    breaks:Array.isArray(b.breaks)?b.breaks.map(value=>{const item=object(value);return {title:text(item.title,'Break name',80),start:text(item.start,'Break start',5),end:text(item.end,'Break end',5)};}):[],
  };
  try {new Intl.DateTimeFormat('en',{timeZone:result.timeZone}).format();}
  catch {throw new ApiError(400,'invalid_routine','Choose a valid time zone.');}
  if(![result.wake,result.sleep,result.start,result.end].every(t=>timePattern.test(t)) ||
    result.wake>=result.sleep || result.start>=result.end || result.start<result.wake || result.end>result.sleep ||
    !result.days.length || new Set(result.days).size!==result.days.length)
    throw new ApiError(400,'invalid_routine','Use HH:mm times. Work must fit between wake-up and bedtime on the same day. Choose at least one workday.');
  if(result.breaks.length>10||result.breaks.some(slot=>!timePattern.test(slot.start)||!timePattern.test(slot.end)||slot.start>=slot.end||slot.start<result.wake||slot.end>result.sleep))
    throw new ApiError(400,'invalid_routine','Meals and travel must fit between wake-up and bedtime. Add up to 10.');
  return result;
}

// Resolve wall time using the saved IANA zone, independent of the server's zone.
export function localInstant(day:string,time:string,timeZone:string):number {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!timePattern.test(time))throw new ApiError(400,'invalid_day','Choose a valid day.');
  const desired=Date.parse(day+'T'+time+':00Z');
  if(!Number.isFinite(desired)||new Date(desired).toISOString().slice(0,10)!==day)throw new ApiError(400,'invalid_day','Choose a valid day.');
  const formatter=new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  let instant=desired;
  for(let i=0;i<4;i++){
    const parts=Object.fromEntries(formatter.formatToParts(instant).map(p=>[p.type,p.value]));
    const actual=Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
    if(actual===desired)return instant;
    instant+=desired-actual;
  }
  throw new ApiError(400,'invalid_day','This time does not exist because the clock changes on that day. Choose another time.');
}

export function routineBlocks(routine:Routine,day:string):ContextBlock[] {
  const at=(time:string)=>localInstant(day,time,routine.timeZone);
  const wake=at(routine.wake),sleep=at(routine.sleep);
  const weekday=new Date(day+'T12:00:00Z').getUTCDay();
  if(!routine.days.includes(weekday))return [{start:wake,end:sleep,contexts:['personal']}];
  const start=at(routine.start),end=at(routine.end);
  return [
    {start:wake,end:start,contexts:['personal']},
    {start,end,contexts:routine.allows==='both'?['work','personal']:['work']},
    {start:end,end:sleep,contexts:['personal']},
  ].filter(block=>block.end>block.start) as ContextBlock[];
}

export function suggestContext(task:Pick<WorkspaceTask,'instruction'|'category'>):TaskContext|null {
  const value=task.category+' '+task.instruction;
  const work=/\b(client|office|team meeting|work report|invoice|pull request)\b/i.test(value);
  const personal=/\b(groceries|laundry|dentist|housework|grocery|personal)\b/i.test(value);
  return work===personal?null:work?'work':'personal';
}
