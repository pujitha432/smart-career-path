import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import app from '../app.js';
import User from '../models/User.js';

test('seeded catalog search, pagination, course detail, and complete student journey', {skip:!process.env.TEST_MONGODB_URI}, async()=>{
  const email=`catalog-journey-${randomUUID()}@example.test`;
  let server;
  try{
    await mongoose.connect(process.env.TEST_MONGODB_URI);
    server=app.listen(0);
    await new Promise(resolve=>server.once('listening',resolve));
    const base=`http://127.0.0.1:${server.address().port}/api`;
    const call=async(path,{method='GET',token,body}={})=>fetch(`${base}${path}`,{method,headers:{...(token?{Authorization:`Bearer ${token}`} :{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});

    const signup=await call('/auth/register',{method:'POST',body:{name:'Catalog Journey Test',email,password:'JourneyTest9'}});
    assert.equal(signup.status,201);
    const login=await call('/auth/login',{method:'POST',body:{email,password:'JourneyTest9'}});
    assert.equal(login.status,200);
    const {data:{token}}=await login.json();
    const dashboard=await call('/dashboard',{token});
    assert.equal(dashboard.status,200);
    assert.equal((await dashboard.json()).data.user.name,'Catalog Journey Test');

    const catalog=await call('/courses?page=1&limit=7&sort=title-asc',{token});
    assert.equal(catalog.status,200);
    const firstPage=(await catalog.json()).data;
    assert.ok(firstPage.pagination.total>=1000);
    assert.equal(firstPage.courses.length,7);
    const secondPage=(await (await call('/courses?page=2&limit=7&sort=title-asc',{token})).json()).data;
    assert.equal(secondPage.courses.length,7);
    assert.equal(new Set([...firstPage.courses,...secondPage.courses].map(course=>course.id)).size,14);
    for(const term of ['Python','JavaScript','Software Developer']){
      const result=(await (await call(`/courses?search=${encodeURIComponent(term)}&limit=5`,{token})).json()).data;
      assert.ok(result.pagination.total>0,`Expected real catalog results for ${term}`);
      assert.ok(result.courses.length<=5);
    }
    const filtered=(await (await call('/courses?domain=Python%20Programming&difficulty=Beginner&limit=48',{token})).json()).data;
    assert.ok(filtered.courses.length>0&&filtered.courses.every(course=>course.domain==='Python Programming'&&course.difficulty==='Beginner'));
    const empty=(await (await call('/courses?search=impossible-query-scp-928477',{token})).json()).data;
    assert.equal(empty.pagination.total,0);
    const detail=await call(`/courses/${firstPage.courses[0].id}`,{token});
    assert.equal(detail.status,200);

    const chosenCourse=firstPage.courses[0];
    const started=await call('/assessment/start',{method:'POST',token,body:{domain:chosenCourse.assessmentDomain,courseId:chosenCourse.id}});
    assert.equal(started.status,201);
    const attempt=(await started.json()).data;
    assert.equal(attempt.courseId,chosenCourse.id);
    assert.equal(attempt.courseTitle,chosenCourse.title);
    assert.equal(attempt.questions.length,10);
    assert.equal(new Set(attempt.questions.map(question=>question.id)).size,10);
    assert.ok(attempt.questions.every(question=>question.correctIndex===undefined&&question.explanation===undefined));
    for(const question of attempt.questions){
      const answered=await call('/assessment/answer',{method:'POST',token,body:{questionId:question.id,answerIndex:0}});
      assert.equal(answered.status,200);
    }
    const changedAnswer=await call('/assessment/answer',{method:'POST',token,body:{questionId:attempt.questions[0].id,answerIndex:1}});
    assert.equal(changedAnswer.status,409);
    const submitted=await call('/assessment/submit',{method:'POST',token,body:{score:10,percentage:100}});
    assert.equal(submitted.status,200);
    const result=await call('/assessment/result',{token});
    const review=(await result.json()).data;
    assert.equal(review.review.length,10);
    assert.ok(review.review.every(item=>Number.isInteger(item.correctIndex)&&item.explanation.length>20));
    assert.equal(review.score,review.review.filter(item=>item.isCorrect).length);
    assert.ok(review.score<=10);
    assert.equal((await call('/careers',{token})).status,200);
    const roadmap=(await (await call('/roadmap',{token})).json()).data;
    assert.equal(roadmap.phases.length,5);
    const firstTask=roadmap.phases[0].tasks[0];
    assert.equal((await call(`/roadmap/tasks/${firstTask.id}`,{method:'PATCH',token,body:{completed:true}})).status,200);
    const personalized=(await (await call('/dashboard',{token})).json()).data;
    assert.ok(personalized.careerGoalTitle);
    assert.equal(personalized.roadmapProgress>0,true);
    assert.ok(personalized.continueLearning?.taskId);
    assert.equal(personalized.currentPhase?.id,roadmap.phases[0].id);
    assert.ok(personalized.motivation.badges.some(badge=>badge.id==='first-assessment'));
    assert.equal((await call('/track',{token})).status,200);
    assert.equal((await call('/track/tasks',{method:'POST',token,body:{title:'Build a portfolio project',description:'Create and document one small project.'}})).status,201);
    assert.equal((await call('/progress',{token})).status,200);
  }finally{
    if(server)await new Promise(resolve=>server.close(resolve));
    await User.deleteOne({email});
    await mongoose.disconnect();
  }
});
