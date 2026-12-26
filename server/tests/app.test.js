import test, {after, before} from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.js';
import {buildRoadmap,expandedSearch,scoreSearch} from '../routes/journey.js';
import {questions} from '../data/questions.js';
import {allAssessmentDomains,assessmentDomains,assessmentQuestionBankCount,questionsForDomain} from '../data/assessment.js';
import {catalogCourses,catalogCourseCount} from '../data/catalog.js';
import {careerDomains} from '../data/career-domains.js';
import {createResetToken,hashResetToken,isStrongPassword,normalizeEmail,RESET_TOKEN_TTL_MS} from '../services/password-reset.js';
import {createPasswordResetUrl,isEmailConfigured,sendPasswordResetEmail,setResendClientFactory} from '../services/email.js';

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

test('curated career assessment bank serves ten unique questions for each supported domain', () => {
  assert.equal(assessmentQuestionBankCount,306);
  assert.equal(new Set(careerDomains.map(domain=>domain.id)).size,50);
  assert.equal(assessmentDomains.length,50);
  assert.equal(new Set(assessmentDomains.map(domain=>domain.label.toLowerCase())).size,50);
  for(const domain of careerDomains){
    assert.ok(domain.description&&domain.skills.length>=3&&domain.courses.length>=3&&domain.tools.length>=2);
    assert.ok(domain.learningSequence.length>=3&&domain.projects.length>=1&&domain.roles.length>=2);
  }
  for(const domain of assessmentDomains){
    const attempt=questionsForDomain(domain.id);
    assert.equal(attempt.length,10);
    assert.equal(new Set(attempt.map(question=>question.id)).size,10);
    assert.equal(attempt.filter(question=>question.domain===domain.id).length,4);
    for(const question of attempt){
      assert.ok(Number.isInteger(question.correctIndex)&&question.correctIndex>=0&&question.correctIndex<4);
      assert.ok(question.explanation.length>30);
    }
  }
  for (const question of questions) {
    assert.equal(question.options.length, 4);
    assert.equal(new Set(question.options).size, 4);
  }
});

test('career recommendation catalog has 50 complete, distinct, colored fields across required sectors', () => {
  assert.equal(careerDomains.length,50);
  assert.equal(new Set(careerDomains.map(domain=>domain.id)).size,50);
  assert.equal(new Set(careerDomains.map(domain=>domain.label.toLowerCase())).size,50);
  assert.equal(new Set(careerDomains.map(domain=>domain.color)).size,50);
  const categories=new Set(careerDomains.map(domain=>domain.category));
  for(const category of ['Technology','Engineering','Healthcare','Business','Finance','Education','Science','Arts','Design','Media','Law','Agriculture','Environment','Government','Skilled Trades','Emerging Careers'])assert.ok(categories.has(category),`Missing ${category}`);
  for(const domain of careerDomains){
    assert.ok(/^#[0-9a-f]{6}$/i.test(domain.color));
    assert.ok(domain.description&&domain.roles.length>=2&&domain.skills.length>=3&&domain.learningSequence.length>=3);
  }
  assert.equal(allAssessmentDomains.length,53);
  for(const legacyId of ['python-programming','java-programming','c-cpp-programming'])assert.ok(questionsForDomain(legacyId).length===10);
});

test('global search normalizes common terms and ranks exact titles above categories and content',()=>{
  assert.equal(expandedSearch('Road Map'), 'roadmap');
  assert.equal(expandedSearch('AI'), 'artificial intelligence');
  const domain=careerDomains.find(item=>item.id==='data-science');
  const exact=scoreSearch({title:domain.label,category:domain.category,searchText:domain.description},'data science');
  const category=scoreSearch({title:'Field Guide',category:domain.category,searchText:domain.description},'science');
  const content=scoreSearch({title:'Python Guide',category:'Technology',searchText:domain.description},'science');
  assert.ok(exact>category&&category>content);
  assert.ok(scoreSearch({title:domain.skills[0],category:`${domain.category} skill`,searchText:domain.label},domain.skills[0].toLowerCase())>0);
  const plan=buildRoadmap({title:domain.label,domainId:domain.id,requiredSkills:domain.skills,tools:domain.tools,courseSuggestions:domain.courses,projects:domain.projects,roles:domain.roles,learningSequence:domain.learningSequence});
  assert.ok(scoreSearch({title:plan[1].title,category:'Career roadmap',searchText:[...plan[1].topics,...plan[1].instructions].join(' ')},domain.skills[0].toLowerCase())>0);
  const course=catalogCourses.find(item=>item.title.toLowerCase().includes('javascript'));
  assert.ok(course&&scoreSearch({title:course.title,category:course.category,searchText:[course.description,...course.skills,...course.outcomes].join(' ')},'javascript')>0);
  assert.ok(scoreSearch({title:'Cybersecurity',category:'Technology',searchText:'security skills'},expandedSearch('cybersecurty'))>0);
  assert.equal(scoreSearch({title:'Network basics',category:'Technology',searchText:'router and packet concepts'},'scholarshipxyz'),0);
});

test('original structured course catalog has more than one thousand distinct useful records',()=>{
  assert.equal(catalogCourses.length,catalogCourseCount);
  assert.ok(catalogCourseCount>=1000);
  assert.equal(new Set(catalogCourses.map(course=>course.id)).size,catalogCourseCount);
  assert.equal(new Set(catalogCourses.map(course=>course.title)).size,catalogCourseCount);
  assert.ok(new Set(catalogCourses.map(course=>course.domain)).size>=20);
  assert.ok(catalogCourses.every(course=>assessmentDomains.some(domain=>domain.id===course.assessmentDomain)));
  for(const course of catalogCourses){
    assert.ok(course.title&&course.category&&course.description&&course.difficulty&&course.duration);
    assert.ok(course.skills.length>=2&&course.outcomes.length>=3&&course.keywords.length>=4);
    assert.ok(['Beginner','Intermediate','Advanced'].includes(course.difficulty));
    assert.equal(course.sample,false);
  }
});

test('career catalog includes practical beginner technology courses and matching domains',()=>{
  const courseNames=new Set(careerDomains.flatMap(domain=>domain.courses));
  for(const course of ['Python Programming','Java Programming','C and C++ Programming','HTML, CSS, and JavaScript','React Fundamentals','Node.js and Express','SQL and Database Fundamentals','Data Structures and Algorithms','Git and GitHub','API Development','Software Testing and QA','Cloud Fundamentals'])assert.ok(courseNames.has(course),`Missing course suggestion: ${course}`);
  assert.ok(catalogCourses.some(course=>course.assessmentDomain==='frontend-development'&&course.trackId==='career-frontend-development'));
  assert.ok(catalogCourses.some(course=>course.assessmentDomain==='backend-development'&&course.trackId==='career-backend-development'));
});

test('health API reports the curated question bank without claiming a thousand prompts', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.deepEqual(body.data.questionBank,{type:'curated-domain-assessment',count:306,questionsPerAttempt:10,domains:50});
  assert.equal(body.data.database, 'disconnected');
});

test('database-backed routes report a clear service-unavailable response when MongoDB is down', async () => {
  for(const path of ['/api/dashboard','/api/search?q=python']){
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.success, false);
    assert.match(body.message, /MongoDB/);
  }
});

test('development CORS allows Vite fallback ports on localhost', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {headers:{Origin:'http://localhost:5174'}});
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5174');
});

test('password reset tokens are cryptographically random, stored as a different hash, and expire after 20 minutes', () => {
  const a=createResetToken(),b=createResetToken();
  assert.match(a.token,/^[a-f0-9]{64}$/);
  assert.notEqual(a.token,a.tokenHash);
  assert.equal(hashResetToken(a.token),a.tokenHash);
  assert.notEqual(a.token,b.token);
  assert.equal(RESET_TOKEN_TTL_MS,20*60*1000);
});

test('authentication normalization and password strength checks are consistent', () => {
  assert.equal(normalizeEmail('  Student@Example.COM  '),'student@example.com');
  assert.equal(isStrongPassword('BrandNewPassword9'),true);
  assert.equal(isStrongPassword('weakpass9'),false);
  assert.equal(isStrongPassword('NoDigitsHere'),false);
});

test('failed password reset requests do not exhaust the email reset rate limit', async () => {
  for (let i=0;i<8;i++) {
    const response=await fetch(`${baseUrl}/api/auth/password/forgot`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'valid@example.test'})});
    assert.equal(response.status,503);
  }
});

test('Resend reset mail uses server environment settings and reports SDK delivery failures to its caller', async () => {
  const keys=['RESEND_API_KEY','RESEND_FROM','FRONTEND_BASE_URL'];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  const env={RESEND_API_KEY:'re_test_key',RESEND_FROM:'Smart Career Path <reset@example.test>',FRONTEND_BASE_URL:'https://careers.example.test/app'};
  Object.assign(process.env,env);
  const token='c'.repeat(64);
  try {
    assert.equal(isEmailConfigured(),true);
    assert.equal(new URL(createPasswordResetUrl(token)).origin,'https://careers.example.test');
    assert.equal(new URL(createPasswordResetUrl(token)).pathname,'/reset-password');
    assert.equal(new URL(createPasswordResetUrl(token)).searchParams.get('token'),token);
    let apiKey,mail;
    const restore=setResendClientFactory(key=>{apiKey=key;return {emails:{send:async message=>{mail=message;return {data:{id:'test-email-id'},error:null};}}};});
    try { await sendPasswordResetEmail('student@example.test',createPasswordResetUrl(token)); }
    finally { setResendClientFactory(restore); }
    assert.equal(apiKey,env.RESEND_API_KEY);
    assert.equal(mail.from,env.RESEND_FROM);
    assert.deepEqual(mail.to,['student@example.test']);
    assert.match(mail.text,/20 minutes/);
    const restoreFailure=setResendClientFactory(()=>({emails:{send:async()=>({data:null,error:{message:'provider unavailable'}})}}));
    try { await assert.rejects(sendPasswordResetEmail('student@example.test',createPasswordResetUrl(token)),/Resend could not accept/); }
    finally { setResendClientFactory(restoreFailure); }
  } finally {
    for(const key of keys){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}
  }
});
