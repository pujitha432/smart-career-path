import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import app from '../app.js';
import User from '../models/User.js';

test('student toolkit persists private resume, portfolio, planner, and interview data', {skip:!process.env.TEST_MONGODB_URI}, async()=>{
  const suffix=randomUUID(),emails=[`tools-a-${suffix}@example.test`,`tools-b-${suffix}@example.test`];let server;
  try{
    await mongoose.connect(process.env.TEST_MONGODB_URI);server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));
    const base=`http://127.0.0.1:${server.address().port}/api`;
    const call=async(path,{method='GET',token,body}={})=>fetch(`${base}${path}`,{method,headers:{...(token?{Authorization:`Bearer ${token}`} :{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const tokens=[];for(const [i,email] of emails.entries()){const response=await call('/auth/register',{method:'POST',body:{name:`Toolkit Test ${i}`,email,password:'ToolkitTest9'}});assert.equal(response.status,201);tokens.push((await response.json()).data.token);}
    const [owner,other]=tokens;
    const resume={name:'Toolkit Student Updated',headline:'Aspiring engineer',phone:'555-0100',location:'Remote',summary:'A thoughtful student.',skills:['JavaScript','MongoDB'],education:[{school:'Example College',degree:'BSc',field:'Computing'}],projects:[{title:'Portfolio app',description:'A small learning project.'}],experience:[{company:'Campus Lab',role:'Volunteer',description:'Helped maintain a student site.'}]};
    assert.equal((await call('/resume',{method:'PUT',token:owner,body:resume})).status,200);
    const resumeData=(await (await call('/resume',{token:owner})).json()).data;assert.equal(resumeData.profile.name,'Toolkit Student Updated');assert.equal(resumeData.resume.projects[0].title,'Portfolio app');
    assert.equal((await call('/portfolio',{method:'POST',token:owner,body:{title:'Unsafe link',url:'javascript:alert(1)'}})).status,400);
    const created=await call('/portfolio',{method:'POST',token:owner,body:{title:'Study app',description:'Project details',skills:['React'],status:'planned',url:'https://example.com/demo'}});assert.equal(created.status,201);const project=(await created.json()).data.project;
    assert.equal((await call(`/portfolio/${project.id}`,{method:'PATCH',token:other,body:{status:'completed'}})).status,404);
    const planner=await call('/planner',{method:'POST',token:owner,body:{title:'Practice JavaScript',dueDate:new Date(Date.now()+86400000).toISOString(),priority:'high',estimatedMinutes:45}});assert.equal(planner.status,201);const task=(await planner.json()).data.task;
    assert.equal((await call(`/planner/${task.id}`,{method:'PATCH',token:other,body:{status:'completed'}})).status,404);
    assert.equal((await call('/planner',{method:'POST',token:owner,body:{title:'Invalid priority',priority:'urgent'}})).status,400);
    assert.equal((await call('/interview/practice',{method:'POST',token:owner,body:{questionId:'dev-debug',answer:'This answer is long enough to be valid.',selfRating:4}})).status,200);
    assert.equal((await call('/interview/practice',{method:'POST',token:owner,body:{questionId:'invalid-question',answer:'This answer is long enough to be valid.'}})).status,400);
    await call(`/planner/${task.id}`,{method:'PATCH',token:owner,body:{status:'completed'}});
    const motivation=(await (await call('/motivation',{token:owner})).json()).data;assert.ok(motivation.todayMinutes>=45);assert.ok(motivation.weekly.activeDays>=1);
    assert.equal((await call('/motivation/goal',{method:'PUT',token:owner,body:{minutes:0}})).status,400);
    const otherPortfolio=(await (await call('/portfolio',{token:other})).json()).data;assert.equal(otherPortfolio.projects.length,0);
  }finally{
    if(server)await new Promise(resolve=>server.close(resolve));await User.deleteMany({email:{$in:emails}});await mongoose.disconnect();
  }
});
