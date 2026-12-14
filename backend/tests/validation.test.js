import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDataset } from '../src/validation.js';

test('validates ticket-event relationships and chronology',()=>{
 const t=[{ticket_id:'1',created_at:'2026-01-01T10:00:00',priority:'P1',queue:'Q01',assignee:'A01',closed_at:'2026-01-01T11:00:00',__line:2}];
 const e=[{ticket_id:'1',event:'assigned',ts:'2026-01-01T10:01:00',__line:2},{ticket_id:'1',event:'first_response',ts:'2026-01-01T10:15:00',__line:3},{ticket_id:'1',event:'resolved',ts:'2026-01-01T11:00:00',__line:4}];
 const s=['P1','P2','P3'].map(priority=>({priority,resp_minutes_target:'15',resolve_minutes_target:'60',__line:2}));
 assert.deepEqual(validateDataset(t,e,s),[]);
});

test('detects missing first response and SLA target',()=>{
 const t=[{ticket_id:'1',created_at:'2026-01-01T10:00:00',priority:'P1',queue:'Q01',assignee:'A01',closed_at:'',__line:2}];
 const e=[{ticket_id:'1',event:'assigned',ts:'2026-01-01T10:01:00',__line:2}];
 const s=[{priority:'P1',resp_minutes_target:'15',resolve_minutes_target:'60',__line:2}];
 const errors=validateDataset(t,e,s);
 assert(errors.some(x=>x.reason.includes('first_response')));
 assert(errors.some(x=>x.reason.includes('P2')));
});
