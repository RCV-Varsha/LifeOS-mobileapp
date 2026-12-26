
const assert = require('node:assert/strict');
import {validateRoutine,routineBlocks,localInstant,suggestContext} from '../src/planning/routinePlanning';
import {schedule} from '../src/planning/planning';
import type {WorkspaceTask} from '../src/planning/contracts';

const routine=validateRoutine({timeZone:'Asia/Kolkata',wake:'07:00',sleep:'23:00',place:'Office',start:'08:00',end:'20:00',days:[1,2,3,4,5],allows:'work',breaks:[]});
const day='2026-11-05';
const iso=(time:string)=>new Date(localInstant(day,time,routine.timeZone)).toISOString();
const task=(id:string,extra:Partial<WorkspaceTask>={}):WorkspaceTask=>({id,instruction:id,description:'',project_id:null,planned_minutes:60,actual_minutes:null,status:'pending',priority:1,category:'general',deadline:null,revision:1,updated_at:iso('07:00'),dependencies:[],...extra});
test('office allows work, appointments block both, personal fits after work, sleep is excluded',()=>{
  const blocks=routineBlocks(routine,day);
  const result=schedule([task('report'),task('groceries')],iso('08:00'),iso('23:00'),[{starts_at:iso('08:00'),ends_at:iso('11:00')}],null,0,null,{blocks,labels:{report:'work',groceries:'personal'}});
  assert.equal(result.selected.find(t=>t.taskId==='report')?.startsAt,iso('11:00'));
  assert.equal(result.selected.find(t=>t.taskId==='groceries')?.startsAt,iso('20:00'));
  assert.ok(result.selected.every(t=>t.endsAt<=iso('23:00')));
});
test('unlabelled and overlong tasks have reasons and are not scheduled',()=>{
  const result=schedule([task('unknown'),task('huge',{planned_minutes:300})],iso('20:00'),iso('23:00'),[],null,0,null,{blocks:routineBlocks(routine,day),labels:{huge:'personal'}});
  assert.equal(result.selected.length,0);assert.equal(result.skipped.length,2);
});
test('cross-context prerequisite order is preserved even when work hours are earlier',()=>{
  const result=schedule([task('personal'),task('work',{dependencies:['personal']})],iso('08:00'),iso('23:00'),[],null,0,null,{blocks:routineBlocks(routine,day),labels:{personal:'personal',work:'work'}});
  assert.deepEqual(result.selected.map(t=>t.taskId),['personal']);
});
test('weekends allow personal tasks, both mode admits personal tasks at work',()=>{
  assert.deepEqual(routineBlocks(routine,'2026-11-07').map(b=>b.contexts),[['personal']]);
  const blocks=routineBlocks({...routine,allows:'both'},day);
  const result=schedule([task('groceries')],iso('08:00'),iso('23:00'),[],null,0,null,{blocks,labels:{groceries:'personal'}});
  assert.equal(result.selected[0]?.startsAt,iso('08:00'));
});
test('working hours and busy breaks must be inside waking hours',()=>{
  assert.throws(()=>validateRoutine({...routine,end:'23:30'}));
  assert.throws(()=>validateRoutine({...routine,breaks:[{title:'Travel',start:'06:00',end:'08:00'}]}));
});
test('time zone dates handle DST and reject invalid dates',()=>{
  assert.equal(new Date(localInstant('2026-11-05','08:00','Asia/Kolkata')).toISOString(),'2026-11-05T02:30:00.000Z');
  assert.equal(new Date(localInstant('2026-07-01','09:00','America/New_York')).toISOString(),'2026-07-01T13:00:00.000Z');
  assert.throws(()=>localInstant('2026-02-30','09:00','Asia/Kolkata'));
  assert.throws(()=>localInstant('2026-03-08','02:30','America/New_York'));
});
test('ambiguous text remains a question, keyword suggestions are only suggestions',()=>{
  assert.equal(suggestContext(task('Call Ravi')),null);
  assert.equal(suggestContext(task('Buy groceries')),'personal');
  assert.equal(suggestContext(task('Office report')),'work');
  assert.equal(suggestContext(task('Office groceries')),null);
});

