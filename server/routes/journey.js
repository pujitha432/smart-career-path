import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import User from '../models/User.js';
import Course from '../models/Course.js';
import { auth } from '../middleware/auth.js';
import { assessmentDomains, allAssessmentDomains, assessmentQuestionBank, assessmentQuestionCount, questionFor, questionsForDomain } from '../data/assessment.js';
import { careerDomains } from '../data/career-domains.js';
import { careers } from '../data/careers.js';
import { interviewQuestions } from '../data/interviews.js';

const router = Router();
router.use(['/dashboard','/assessment','/careers','/roadmap','/track','/progress','/resume','/portfolio','/planner','/motivation','/interview','/search'],auth);
const ok=(res,data,status=200)=>res.status(status).json({success:true,data});
const fail=(res,message,status=400)=>res.status(status).json({success:false,message});
const domainById=id=>allAssessmentDomains.find(domain=>domain.id===id);
const answerMap=user=>user.assessment.answers instanceof Map?user.assessment.answers:new Map(Object.entries(user.assessment.answers||{}));
const questionView=(question,assessment)=>({id:question.id,category:question.category,prompt:question.prompt,options:assessment.optionsById?.[question.id]||question.options});

const searchAliases=[[/\broad\s+map\b/gi,'roadmap'],[/\bcyber\s+security\b/gi,'cybersecurity'],[/\bai\b/gi,'artificial intelligence'],[/\bml\b/gi,'machine learning'],[/\bux\b/gi,'user experience'],[/\bjs\b/gi,'javascript'],[/\bfull\s+stack\b/gi,'full-stack'],[/\bagri\s*tech\b/gi,'agritech']];
function normalizedSearch(value){return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9+#.\s-]/g,' ').replace(/\s+/g,' ').trim();}
export function expandedSearch(value){let normalized=normalizedSearch(value);for(const [pattern,replacement] of searchAliases)normalized=normalized.replace(pattern,replacement);return normalized;}
function oneEditApart(left,right){if(Math.abs(left.length-right.length)>1)return false;let i=0,j=0,edits=0;while(i<left.length&&j<right.length){if(left[i]===right[j]){i++;j++;continue;}if(++edits>1)return false;if(left.length>right.length)i++;else if(right.length>left.length)j++;else{i++;j++;}}return edits+(i<left.length||j<right.length?1:0)<=1;}
export function scoreSearch(record,query){
  const title=normalizedSearch(record.title),category=normalizedSearch(record.category),body=normalizedSearch(record.searchText),tokens=query.split(/\s+/).filter(token=>token.length>1);
  let score=0;if(title===query)score+=140;else if(title.includes(query))score+=100;if(category===query)score+=80;else if(category.includes(query))score+=60;if(body.includes(query))score+=35;
  const titleWords=new Set(title.split(/[^a-z0-9+#.]+/)),categoryWords=new Set(category.split(/[^a-z0-9+#.]+/)),bodyWords=new Set(body.split(/[^a-z0-9+#.]+/));
  for(const token of tokens){if(title.includes(token))score+=22;else if(category.includes(token))score+=13;else if(body.includes(token))score+=5;else if(token.length>=5){if([...titleWords].some(word=>oneEditApart(token,word)))score+=15;else if([...categoryWords].some(word=>oneEditApart(token,word)))score+=9;else if([...bodyWords].some(word=>oneEditApart(token,word)))score+=3;}}
  return score;
}
function searchRecord({id,title,description,category,url,searchText='',type}){return {id:String(id),title:String(title||''),description:String(description||''),category:String(category||''),url,type,searchText:`${title||''} ${description||''} ${category||''} ${searchText}`};}

function publicAssessment(user,includeReview=false){
  const a=user.assessment;
  return {status:a.status,domain:a.domain,domainLabel:domainById(a.domain)?.label||'Career assessment',courseId:a.courseId,score:a.score,percentage:a.percentage,career:careers.find(c=>c.id===a.careerId)||null,matchPercentage:a.matchPercentage,answers:Object.fromEntries(answerMap(user)),questions:a.status==='in-progress'?a.questionIds.map(id=>questionView(questionFor(a.domain,id),a)).filter(q=>q.id):[],review:includeReview?(a.review||[]):undefined,strengths:a.strengths||[],skillGaps:a.skillGaps||[],recommendation:a.recommendation||null};
}

function makeRecommendation(user,domain,score,review){
  const career=careers.find(item=>item.id===domain.careerId)||careers[0];
  const strengths=[...new Set(review.filter(item=>item.isCorrect).map(item=>item.skill))].slice(0,5);
  const skillGaps=[...new Set(review.filter(item=>!item.isCorrect).map(item=>item.skill))].slice(0,5);
  const profileSignals=[...(user.skills||[]),...(user.interests||[])].slice(0,8);
  const reason=`You answered ${score} of 10 scenario questions correctly in ${domain.label}. ${strengths.length?`Your strongest demonstrated areas include ${strengths.slice(0,3).join(', ').toLowerCase()}.`:'Use the roadmap to build confidence with the fundamentals.'} ${profileSignals.length?`Your profile also mentions ${profileSignals.slice(0,3).join(', ')}.`:''}`.trim();
  return {domainId:domain.id,color:domain.color,careerId:career.id,title:domain.label,description:domain.description,reason,score,matchPercentage:Math.max(60,Math.min(98,Math.round(60+score*3+strengths.length))),roles:domain.roles,requiredSkills:domain.skills,skillsToBuild:[...new Set([...skillGaps,...domain.skills])].slice(0,6),strengths,skillGaps,courseIds:career.courses,courseSuggestions:domain.courses,tools:domain.tools,learningSequence:domain.learningSequence,projects:domain.projects,nextSteps:domain.learningSequence};
}

export function buildRoadmap(recommendation){
  const domain=domainById(recommendation.domainId),skills=recommendation.requiredSkills||domain?.skills||[],tools=recommendation.tools||domain?.tools||[],courses=recommendation.courseSuggestions||domain?.courses||[],projects=recommendation.projects||domain?.projects||[],roles=recommendation.roles||domain?.roles||[],sequence=recommendation.learningSequence||domain?.learningSequence||[];
  const skill=(i)=>skills[i%Math.max(1,skills.length)]||'core domain concepts',tool=(i)=>tools[i%Math.max(1,tools.length)]||'a suitable practice tool',course=(i)=>courses[i%Math.max(1,courses.length)]||'a beginner course in this field',project=projects[0]||`a small ${recommendation.title} case study`,role=roles[0]||`${recommendation.title} professional`;
  const stages=[
    {id:'foundations',title:'Start with the Basics',duration:'2 weeks',objective:`Get oriented in ${recommendation.title} and prepare to learn ${skill(0)}.`,objectives:[`Describe the workflow behind ${domain?.focus||recommendation.title.toLowerCase()}`,`Set up ${tool(0)} and start ${course(0)}`],topics:[skill(0),skill(1),'Field vocabulary and safe practice'],instructions:[`Work through the opening units of ${course(0)} and write down unfamiliar terms.`,`Install or open ${tool(0)}; follow its official beginner setup guide.`,`Use ${sequence[0]||`a guided ${recommendation.title} exercise`} to make a small first result.`],why:`A clear vocabulary and working setup make later ${skill(0)} practice easier to debug and assess.`,exercise:`Create a one-page field glossary and a first ${recommendation.title} exercise using ${tool(0)}.`,outcome:`A working ${tool(0)} setup, study notes, and one completed beginner exercise.`,diagram:[course(0),skill(0),tool(0),`First ${recommendation.title} exercise`],assignment:`Complete a beginner exercise connected to ${skill(0)}.`,criteria:`Explain the key terms and show a result made with ${tool(0)}.`,tasks:[`Finish the first units of ${course(0)}`,`Set up ${tool(0)} and save your first exercise`]},
    {id:'core-skills',title:'Important Skills to Learn',duration:'4 weeks',objective:`Build repeatable ability in ${skill(0)} and ${skill(1)}.`,objectives:[`Practice ${skill(0)} with increasing independence`,`Review work using ${skill(1)} and feedback`],topics:[skill(0),skill(1),skill(2),'Quality review'],instructions:[`Choose a small exercise that uses ${skill(0)} and complete it without copying a finished answer.`,`Repeat the exercise with a new constraint that requires ${skill(1)}.`,`Compare both attempts; record one improvement based on ${skill(2)}.`],why:`Focused repetition turns the concepts from ${course(1)} into skills you can apply to a new problem.`,exercise:`Complete three variations of a ${skill(0)} practice task and annotate how your approach improved.`,outcome:`A short practice log showing three attempts, feedback, and a revised solution.`,diagram:[skill(0),`Apply ${skill(1)}`,`Check with ${skill(2)}`,`Revise using feedback`],assignment:`Solve and review three exercises using ${skill(0)}.`,criteria:`Keep three attempts and explain one revision informed by feedback.`,tasks:[`Complete three ${skill(0)} practice exercises`,`Review and revise one exercise using ${skill(1)}`]},
    {id:'tools-practice',title:'Practice with Tools',duration:'3 weeks',objective:`Apply ${tool(0)} and ${tool(1)} to a realistic workflow in ${recommendation.title}.`,objectives:[`Use ${tool(0)} for a domain-specific task`,`Choose an appropriate way to inspect or validate the result`],topics:[tool(0),tool(1),skill(2),'Documentation and review'],instructions:[`Follow a task from ${sequence[1]||`the ${recommendation.title} learning sequence`} using ${tool(0)}.`,`Use ${tool(1)} to inspect, organize, or validate the work where appropriate.`,`Record a problem you encountered and the steps used to resolve it.`],why:`Tool fluency helps you complete work efficiently and communicate how you checked its quality.`,exercise:`Use ${tool(0)} and ${tool(1)} to produce a small, reviewable artifact related to ${skill(2)}.`,outcome:`A saved artifact with a brief tool choice and validation note.`,diagram:[`Choose ${tool(0)}`,`Work on ${skill(2)}`,`Inspect with ${tool(1)}`,`Document the result`],assignment:`Complete and document a practice task using ${tool(0)}.`,criteria:`Show the artifact, your tool choices, and one validation step.`,tasks:[`Complete a guided task in ${tool(0)}`,`Document how you checked the work with ${tool(1)}`]},
    {id:'real-project',title:'Build a Project',duration:'4 weeks',objective:`Build ${project} and connect your learning to a clear outcome.`,objectives:[`Define a small audience or problem for ${project}`,`Plan, build, test, and explain a first version`],topics:[project,skill(0),skill(1),'Scope and feedback'],instructions:[`Write a short brief for ${project}: who it helps, the problem, and a small first scope.`,`Build the first version using ${tool(0)} and apply ${skill(0)}.`,`Ask a peer or mentor to review it; improve one issue using ${skill(1)}.`],why:`A bounded project demonstrates how you combine ${skill(0)} and ${skill(1)} to solve a concrete problem.`,exercise:`Create a first version of ${project}, then document one review-driven improvement.`,outcome:`A working project artifact with a brief, evidence of testing, and a short reflection.`,diagram:[`Scope ${project}`,`Plan with ${skill(0)}`,`Build using ${tool(0)}`,`Test and refine with ${skill(1)}`],assignment:`Build and review a first version of ${project}.`,criteria:`Share the result, brief, test/review notes, and one improvement.`,tasks:[`Write a scoped brief for ${project}`,`Build and review the first version`]},
    {id:'career-readiness',title:'Get Ready for a Job',duration:'2 weeks',objective:`Present evidence of your skills for roles such as ${role}.`,objectives:[`Prepare a clear portfolio story around ${project}`,`Practice describing your decisions and next learning goals`],topics:[role,'Portfolio presentation','Interview practice',skill(3)],instructions:[`Create a case study for ${project} with the problem, your process, result, and improvements.`,`Compare your current evidence with the role requirements for ${role}.`,`Practice explaining one decision involving ${skill(0)} and one challenge you resolved.`],why:`Employers and collaborators need clear evidence of what you can do and how you approach unfamiliar work.`,exercise:`Present ${project} as a concise portfolio case study and practice a role-specific explanation.`,outcome:`A shareable case study, a targeted skills gap list, and two practiced interview examples.`,diagram:[`Present ${project}`,`Connect evidence to ${role}`,`Explain ${skill(0)} decisions`,`Choose the next skill to build`],assignment:`Prepare and rehearse a portfolio walkthrough for ${role}.`,criteria:`Show a case study and explain your contribution, decisions, and next step.`,tasks:[`Publish a case study for ${project}`,`Practice two explanations for a ${role} opportunity`]}
  ];
  return stages.map(stage=>({...stage,skills:[skill(stages.indexOf(stage)),skill(stages.indexOf(stage)+1)],resources:[course(stages.indexOf(stage)%courses.length)],tasks:stage.tasks.map((title,index)=>({id:`${stage.id}-${index+1}`,title,completed:false}))}));
}

function initializeRoadmap(user){
  const rec=user.assessment.recommendation||makeRecommendation(user,domainById(user.assessment.domain)||assessmentDomains[0],user.assessment.score||0,user.assessment.review||[]);
  if(!rec.domainId)rec.domainId=user.assessment.domain;
  const previous=user.roadmap?.phases||[],needsRefresh=previous.length!==5||previous.some(phase=>!phase.objectives?.length||!phase.instructions?.length||!phase.diagram?.length);
  if(!previous.length||needsRefresh){
    const templates=buildRoadmap(rec),byId=new Map(previous.map(phase=>[phase.id,phase]));
    user.roadmap={careerId:user.roadmap?.careerId||rec.careerId||user.assessment.careerId,status:user.roadmap?.status||'in-progress',startedAt:user.roadmap?.startedAt||new Date(),phases:templates.map(phase=>{const old=byId.get(phase.id),completed=new Map((old?.tasks||[]).map(task=>[task.id,task.completed]));return {...phase,tasks:phase.tasks.map(task=>({...task,completed:completed.get(task.id)===true}))};})};
  }
}

const todayKey=()=>new Date().toISOString().slice(0,10);
function refreshBadges(user){
  const completed=(user.roadmap?.phases||[]).flatMap(p=>p.tasks||[]).filter(t=>t.completed).length+(user.plannerTasks||[]).filter(t=>t.status==='completed').length;
  const activeDays=[...new Set((user.learningLog||[]).map(x=>x.date))].sort();
  const hasStreak=(n)=>activeDays.some((day,index)=>activeDays.slice(index,index+n).length===n&&activeDays.slice(index,index+n).every((x,i)=>i===0||Math.round((Date.parse(`${x}T00:00:00Z`)-Date.parse(`${activeDays[index+i-1]}T00:00:00Z`))/86400000)===1));
  const candidates=[...(user.assessment?.status==='completed'?[['first-assessment','Assessment complete']]:[]),...(completed>=1?[['first-step','First step complete']]:[]),...(completed>=5?[['five-milestones','Five milestones']]:[]),...(completed>=10?[['ten-milestones','Ten milestones']]:[]),...(hasStreak(3)?[['three-day-streak','Three-day streak']]:[]),...((user.portfolioProjects||[]).some(p=>p.status==='completed')?[['project-shipped','Project completed']]:[])];
  const known=new Set((user.earnedBadges||[]).map(x=>x.id));for(const [id,title] of candidates)if(!known.has(id))user.earnedBadges.push({id,title,earnedAt:new Date()});
}
function motivationSummary(user){
  const today=todayKey(),logs=user.learningLog||[],todayMinutes=logs.filter(x=>x.date===today).reduce((sum,x)=>sum+x.minutes,0);
  const dates=new Set(logs.map(x=>x.date));let cursor=new Date(`${today}T00:00:00Z`);if(!dates.has(today))cursor.setUTCDate(cursor.getUTCDate()-1);let streak=0;while(dates.has(cursor.toISOString().slice(0,10))){streak++;cursor.setUTCDate(cursor.getUTCDate()-1);}
  const weekStart=new Date();weekStart.setUTCHours(0,0,0,0);weekStart.setUTCDate(weekStart.getUTCDate()-6);const weekly=logs.filter(x=>Date.parse(`${x.date}T00:00:00Z`)>=weekStart.getTime());
  return {dailyGoalMinutes:user.dailyGoalMinutes||30,todayMinutes,dailyGoalPercent:Math.min(100,Math.round(todayMinutes/(user.dailyGoalMinutes||30)*100)),streak,weekly:{minutes:weekly.reduce((s,x)=>s+x.minutes,0),sessions:weekly.length,activeDays:new Set(weekly.map(x=>x.date)).size},badges:user.earnedBadges||[]};
}
function recordActivity(user,minutes,kind,taskId){const date=todayKey();if((user.learningLog||[]).some(x=>x.date===date&&x.kind===kind&&x.taskId===taskId))return;user.learningLog.push({date,minutes,kind,taskId});if(user.learningLog.length>500)user.learningLog.splice(0,user.learningLog.length-500);}
const safeHttpUrl=(raw)=>{if(!raw)return '';try{const u=new URL(raw);return ['http:','https:'].includes(u.protocol)?u.toString():null;}catch{return null;}};

router.get('/dashboard',async(req,res,next)=>{try{
  const user=req.user,a=user.assessment;
  const courseQuery=a.status==='completed'?{careers:a.careerId}:{catalogVersion:'scp-catalog-2026-1'};
  const relatedCourses=await Course.find(courseQuery).sort({title:1}).limit(4).lean();
  const byId=new Map(relatedCourses.map(({_id,__v,...course})=>[course.id,course]));
  const enrollments=user.enrollments.map(item=>({...item.toObject(),course:byId.get(item.courseId)}));
  refreshBadges(user);const phases=user.roadmap?.phases||[],allRoadmapTasks=phases.flatMap(p=>p.tasks||[]),nextTask=allRoadmapTasks.find(t=>!t.completed),nextPhase=nextTask?phases.find(p=>p.tasks.some(t=>t.id===nextTask.id)):null;
  const cursor=user.learningCursor||{};const cursorPhase=phases.find(p=>p.id===cursor.phaseId),cursorTask=cursorPhase?.tasks.find(t=>t.id===cursor.taskId&&!t.completed);const currentPhase=cursorPhase||nextPhase;const continueTask=cursorTask||nextTask;const continuePhase=continueTask?phases.find(p=>p.tasks.some(t=>t.id===continueTask.id)):null;
  const plannerUpcoming=(user.plannerTasks||[]).filter(t=>t.status!=='completed'&&t.dueDate&&t.dueDate>=new Date()).sort((a,b)=>a.dueDate-b.dueDate).slice(0,3).map(t=>t.toObject());
  await user.save();
  return ok(res,{user:{id:user.id,name:user.name,email:user.email,education:user.education,skills:user.skills,interests:user.interests},assessment:publicAssessment(user),careerGoal:careers.find(c=>c.id===user.assessment?.careerId)||null,enrollments,suggestedCourses:relatedCourses.map(({_id,__v,...course})=>course),learningProgress:enrollments.length?Math.round(enrollments.reduce((sum,item)=>sum+item.progress,0)/enrollments.length):0,workflowStep:user.workflowStep||1,roadmapProgress:allRoadmapTasks.length?Math.round(allRoadmapTasks.filter(t=>t.completed).length/allRoadmapTasks.length*100):0,tasks:user.tasks||[],currentPhase:currentPhase?{id:currentPhase.id,title:currentPhase.title}:null,nextTask:nextTask?{id:nextTask.id,title:nextTask.title,phaseId:nextPhase?.id,phaseTitle:nextPhase?.title}:null,continueLearning:continueTask?{phaseId:continuePhase?.id,taskId:continueTask.id,phaseTitle:continuePhase?.title,taskTitle:continueTask.title}:null,upcomingDeadlines:plannerUpcoming,motivation:motivationSummary(user),careerGoalTitle:user.assessment?.recommendation?.title||careers.find(c=>c.id===user.assessment?.careerId)?.title||null});
}catch(error){next(error);}});

router.get('/assessment',async(req,res)=>{
  const a=req.user.assessment;
  if(a.status==='completed')return ok(res,{...publicAssessment(req.user),domains:assessmentDomains,questionCount:assessmentQuestionCount});
  if(a.status==='in-progress'&&(!domainById(a.domain)||a.questionIds.length!==assessmentQuestionCount||a.questionIds.some(id=>!questionFor(a.domain,id)))){
    req.user.assessment={status:'not-started',questionIds:[],answers:{}};
    await req.user.save();
  }
  if(req.user.assessment.status==='not-started')return ok(res,{status:'not-started',domains:assessmentDomains,questionCount:assessmentQuestionCount});
  const answers=answerMap(req.user);
  const selectedCourse=req.user.assessment.courseId?await Course.findOne({id:req.user.assessment.courseId}).select('title').lean():null;
  return ok(res,{...publicAssessment(req.user),courseTitle:selectedCourse?.title,answeredCount:answers.size,currentIndex:answers.size});
});

router.post('/assessment/start',async(req,res,next)=>{try{
  const domain=domainById(req.body?.domain);
  if(!domain)return fail(res,'Choose one of the available career domains before starting.');
  const user=req.user;
  let selectedCourse=null;
  if(req.body?.courseId!==undefined){
    if(typeof req.body.courseId!=='string'||req.body.courseId.length>120)return fail(res,'Choose a valid course from the catalog.');
    selectedCourse=await Course.findOne({id:req.body.courseId,catalogVersion:'scp-catalog-2026-1'}).select('id title assessmentDomain').lean();
    if(!selectedCourse)return fail(res,'The selected course is not in the career catalog.',404);
    if(selectedCourse.assessmentDomain!==domain.id)return fail(res,'Choose the assessment domain connected to this course.',400);
  }
  if(user.assessment.status==='in-progress')return fail(res,'Finish or continue your current assessment before starting another.',409);
  if(user.assessment.status==='completed')user.assessmentHistory.push({domain:user.assessment.domain,score:user.assessment.score,percentage:user.assessment.percentage,careerId:user.assessment.careerId,completedAt:user.assessment.completedAt,review:user.assessment.review,roadmap:user.roadmap?.toObject?.()||user.roadmap,tasks:user.tasks.map(task=>task.toObject())});
  const questions=questionsForDomain(domain.id);
  if(questions.length!==assessmentQuestionCount||new Set(questions.map(question=>question.id)).size!==assessmentQuestionCount)return fail(res,'The assessment question set is unavailable. Please try again.',503);
  user.assessment={status:'in-progress',domain:domain.id,courseId:selectedCourse?.id,questionIds:questions.map(question=>question.id),answers:{},answerKeys:Object.fromEntries(questions.map(question=>[question.id,question.correctIndex])),optionsById:Object.fromEntries(questions.map(question=>[question.id,question.options]))};
  user.roadmap={status:'not-started',phases:[]};user.tasks=[];
  user.workflowStep=1;
  await user.save();
  return ok(res,{status:'in-progress',domain:domain.id,domainLabel:domain.label,courseId:selectedCourse?.id,courseTitle:selectedCourse?.title,questionCount:assessmentQuestionCount,questions:questions.map(question=>questionView(question,user.assessment)),answers:{},answeredCount:0},201);
}catch(error){next(error);}});

router.post('/assessment/answer',async(req,res,next)=>{try{
  const user=req.user,a=user.assessment,{questionId,answerIndex}=req.body||{};
  if(a.status!=='in-progress')return fail(res,'There is no active assessment to answer.',409);
  if(typeof questionId!=='string'||!Number.isInteger(answerIndex)||answerIndex<0||answerIndex>3)return fail(res,'Choose one of the four answer options.');
  const answers=answerMap(user),expectedId=a.questionIds[answers.size];
  if(questionId!==expectedId)return fail(res,answers.has(questionId)?'This answer is already saved and cannot be changed.':'Answer the current question before continuing.',409);
  if(!questionFor(a.domain,questionId))return fail(res,'This question is not part of your assessment.',400);
  const answerPath=`assessment.answers.${questionId}`;
  const updated=await User.findOneAndUpdate({_id:user._id,'assessment.status':'in-progress','assessment.questionIds':questionId,[answerPath]:{$exists:false}},{$set:{[answerPath]:answerIndex}},{new:true});
  if(!updated){
    const current=await User.findById(user._id).select('assessment.status assessment.answers');
    const saved=answerMap(current||user);
    return fail(res,saved.has(questionId)?'This answer is already saved and cannot be changed.':'Your assessment changed. Refresh before answering again.',409);
  }
  const answeredCount=answerMap(updated).size;
  return ok(res,{answeredCount,complete:answeredCount===assessmentQuestionCount});
}catch(error){next(error);}});

router.post('/assessment/submit',async(req,res,next)=>{try{
  const user=req.user,a=user.assessment;
  if(a.status==='completed')return fail(res,'This assessment has already been submitted.',409);
  const answers=answerMap(user);
  if(a.status!=='in-progress'||answers.size!==assessmentQuestionCount)return fail(res,'Answer all ten questions before submitting your assessment.');
  const review=a.questionIds.map(id=>{
    const question=questionFor(a.domain,id),options=a.optionsById?.[id]||question.options,submittedIndex=answers.get(id),correctIndex=a.answerKeys.get(id);
    const isCorrect=submittedIndex===correctIndex;
    return {questionId:id,category:question.category,prompt:question.prompt,options,submittedIndex,correctIndex,explanation:question.explanation,selectedExplanation:isCorrect?'Your answer addresses the key decision in this scenario.':`“${options[submittedIndex]}” does not address ${question.skill.toLowerCase()} as directly as the best response. ${question.explanation}`,skill:question.skill,isCorrect};
  });
  const score=review.filter(item=>item.isCorrect).length,domain=domainById(a.domain),recommendation=makeRecommendation(user,domain,score,review);
  const updated=await User.findOneAndUpdate({_id:user._id,'assessment.status':'in-progress'},{$set:{'assessment.status':'completed','assessment.score':score,'assessment.percentage':score*10,'assessment.careerId':recommendation.careerId,'assessment.matchPercentage':recommendation.matchPercentage,'assessment.completedAt':new Date(),'assessment.review':review,'assessment.strengths':recommendation.strengths,'assessment.skillGaps':recommendation.skillGaps,'assessment.recommendation':recommendation,workflowStep:2}},{new:true});
  if(!updated)return fail(res,'This assessment has already been submitted.',409);
  return ok(res,publicAssessment(updated,true));
}catch(error){next(error);}});

router.get('/assessment/result',(req,res)=>req.user.assessment.status!=='completed'?fail(res,'Complete the assessment to unlock your result.',403):ok(res,publicAssessment(req.user,true)));

router.get('/search',async(req,res,next)=>{try{
  const raw=String(req.query.q||'').trim().slice(0,120),query=expandedSearch(raw),limit=Math.max(1,Math.min(50,Number.parseInt(req.query.limit,10)||8)),page=Math.max(1,Math.min(1000,Number.parseInt(req.query.page,10)||1)),catalogVersion='scp-catalog-2026-1';
  const savedPhases=req.user.roadmap?.phases||[],roadmapPhases=savedPhases.length?savedPhases:req.user.assessment.status==='completed'?buildRoadmap(req.user.assessment.recommendation||makeRecommendation(req.user,domainById(req.user.assessment.domain)||assessmentDomains[0],req.user.assessment.score||0,req.user.assessment.review||[])):[];
  const roadmap=roadmapPhases.flatMap(phase=>(phase.topics||[]).length||phase.objective||phase.instructions?.length?[{phase,career:req.user.assessment.recommendation?.title||'Your career plan'}]:[]);
  const suggestions=async()=>{
    const courses=await Course.find({catalogVersion}).sort({catalogOrder:1}).limit(5).lean();
    const suggestionCategories=['Technology','Engineering','Healthcare','Finance','Design','Agriculture'];
    const domains=suggestionCategories.map(category=>careerDomains.find(domain=>domain.category===category)).filter(Boolean);
    return [...domains.map(domain=>searchRecord({id:domain.id,title:domain.label,description:domain.focus,category:domain.category,url:`/careers?domain=${encodeURIComponent(domain.id)}`,type:'Career field'})),...courses.slice(0,4).map(course=>searchRecord({id:course.id,title:course.title,description:course.description,category:course.category,url:`/courses/${encodeURIComponent(course.id)}`,type:'Course'}))].map(({searchText,...item})=>item);
  };
  if(!query)return ok(res,{query:raw,total:0,results:[],suggestions:await suggestions()});
  const terms=[...new Set([query,...normalizedSearch(raw).split(' ').filter(word=>word.length>1)])].slice(0,8),regexes=terms.map(term=>new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i'));
  const courseQuery={catalogVersion,$or:regexes.flatMap(rx=>['title','category','domain','description','skills','keywords','outcomes','roleTitles','careers','eligibility','exam','scholarships','faqs'].map(field=>({[field]:rx})))};
  const [courses]=await Promise.all([Course.find(courseQuery).lean()]);
  const records=[];
  for(const domain of careerDomains){
    const destination=req.user.assessment.status==='completed'?'/careers':'/assessment',domainUrl=`${destination}?domain=${encodeURIComponent(domain.id)}&search=${encodeURIComponent(raw)}`;
    records.push(searchRecord({id:domain.id,title:domain.label,description:domain.description,category:domain.category,url:domainUrl,type:'Career field',searchText:[domain.focus,...domain.roles,...domain.skills,...domain.courses,...domain.tools,...domain.projects,...domain.learningSequence].join(' ')}));
    for(const skill of domain.skills)records.push(searchRecord({id:`${domain.id}:${skill}`,title:skill,description:`A skill to build for ${domain.label}.`,category:`${domain.category} skill`,url:domainUrl,type:'Skill'}));
    for(const role of domain.roles)records.push(searchRecord({id:`${domain.id}:${role}`,title:role,description:`A career role in ${domain.label}.`,category:'Career role',url:domainUrl,type:'Career role'}));
    for(const [index,step] of domain.learningSequence.entries())records.push(searchRecord({id:`${domain.id}:step-${index+1}`,title:step,description:`Step ${index+1} in the ${domain.label} learning path.`,category:`${domain.label} learning path`,url:domainUrl,type:'Learning path'}));
  }
  for(const question of assessmentQuestionBank)records.push(searchRecord({id:question.id,title:question.skill,description:question.prompt,category:`Assessment · ${question.category}`,url:'/assessment',type:'Assessment topic'}));
  if(req.user.assessment.status==='completed')for(const question of interviewQuestions(req.user.assessment.careerId||req.user.assessment.recommendation?.careerId||'software-developer'))records.push(searchRecord({id:question.id,title:question.prompt,description:question.guidance,category:'Interview practice',url:'/interview',type:'Interview practice'}));
  for(const {phase,career} of roadmap)records.push(searchRecord({id:phase.id,title:phase.title,description:phase.objective||phase.instructions?.[0]||'',category:'Career roadmap',url:`/roadmap?stage=${encodeURIComponent(phase.id)}&search=${encodeURIComponent(raw)}`,type:'Roadmap step',searchText:[career,...(phase.topics||[]),...(phase.skills||[]),...(phase.instructions||[]),...(phase.objectives||[]),...(phase.tasks||[]).map(task=>task.title)].join(' ')}));
  for(const course of courses){const extra=Object.values(course).flatMap(value=>Array.isArray(value)?value:[value]).filter(value=>typeof value==='string').join(' ');records.push(searchRecord({id:course.id,title:course.title,description:course.description,category:course.domain||course.category,url:`/courses/${encodeURIComponent(course.id)}?search=${encodeURIComponent(raw)}`,type:'Course',searchText:[...(course.skills||[]),...(course.keywords||[]),...(course.outcomes||[]),...(course.roleTitles||[]),...(course.careers||[]),extra].join(' ')}));}
  const unique=new Map();for(const record of records){const score=scoreSearch(record,query);if(score<=0)continue;const key=`${record.type}:${normalizedSearch(record.title)}`;const old=unique.get(key);if(!old||old.score<score)unique.set(key,{...record,score});}
  const ranked=[...unique.values()].sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title)),total=ranked.length,results=ranked.slice((page-1)*limit,page*limit).map(({searchText,score,...result})=>result);
  return ok(res,{query:raw,total,page,limit,pages:Math.ceil(total/limit),results,suggestions:total?[]:await suggestions()});
}catch(error){next(error);}});

router.get('/careers',async(req,res)=>{
  const user=req.user,a=user.assessment;
  if(a.status!=='completed')return fail(res,'Complete the assessment to unlock personalized career recommendations.',403);
  if((user.workflowStep||1)<2)user.workflowStep=2;
  if(!a.recommendation){const domain=domainById(a.domain)||assessmentDomains.find(item=>item.careerId===a.careerId)||assessmentDomains[0];a.recommendation=makeRecommendation(user,domain,a.score||0,a.review||[]);}
  if(!a.recommendation.domainId)a.recommendation.domainId=a.domain;
  await user.save();
  return ok(res,{selected:a.recommendation,career:careers.find(item=>item.id===a.careerId),matchPercentage:a.recommendation.matchPercentage,assessmentScore:a.score,domain:domainById(a.domain)?.label||'Career assessment',domains:assessmentDomains});
});

router.get('/roadmap',async(req,res,next)=>{try{
  const user=req.user;
  if(user.assessment.status!=='completed')return fail(res,'Complete the assessment before opening your roadmap.',403);
  if((user.workflowStep||1)<2)return fail(res,'Open your career recommendation before continuing to the roadmap.',403);
  initializeRoadmap(user);user.workflowStep=Math.max(user.workflowStep||1,3);await user.save();
  return ok(res,{careerId:user.roadmap.careerId,domainId:user.assessment.domain,careerTitle:user.assessment.recommendation?.title||domainById(user.assessment.domain)?.label||'Career',status:user.roadmap.status,phases:user.roadmap.phases,progress:Math.round(user.roadmap.phases.flatMap(p=>p.tasks).filter(t=>t.completed).length/Math.max(1,user.roadmap.phases.flatMap(p=>p.tasks).length)*100)});
}catch(error){next(error);}});

router.patch('/roadmap/tasks/:taskId',async(req,res,next)=>{try{
  const user=req.user;initializeRoadmap(user);
  if(user.assessment.status!=='completed'||(user.workflowStep||1)<2)return fail(res,'Open your career recommendation before updating roadmap milestones.',403);
  const task=user.roadmap.phases.flatMap(phase=>phase.tasks).find(item=>item.id===req.params.taskId);
  if(!task)return fail(res,'Roadmap task not found.',404);
  const wasCompleted=task.completed;task.completed=req.body?.completed===true;task.completedAt=task.completed?new Date():undefined;
  const phase=user.roadmap.phases.find(p=>p.tasks.some(item=>item.id===task.id));user.learningCursor={phaseId:phase?.id,taskId:task.id,updatedAt:new Date()};if(task.completed&&!wasCompleted)recordActivity(user,30,'roadmap',task.id);
  const tracked=user.tasks.find(item=>item.id===task.id);
  if(tracked){tracked.status=task.completed?'completed':'pending';tracked.completedAt=task.completed?task.completedAt:undefined;}
  const all=user.roadmap.phases.flatMap(phase=>phase.tasks);
  if(all.length&&all.every(item=>item.completed))user.roadmap.status='completed';else user.roadmap.status='in-progress';
  refreshBadges(user);await user.save();return ok(res,{task,progress:Math.round(all.filter(item=>item.completed).length/Math.max(1,all.length)*100),celebration:task.completed&&!wasCompleted?'Milestone completed! Your progress has been saved.':null});
}catch(error){next(error);}});

router.get('/track',async(req,res,next)=>{try{
  const user=req.user;
  if(user.assessment.status!=='completed')return fail(res,'Complete the assessment before tracking roadmap milestones.',403);
  if((user.workflowStep||1)<3||!user.roadmap?.phases?.length)return fail(res,'Open your personalized roadmap before tracking milestones.',403);
  const tasks=user.roadmap.phases.flatMap(phase=>phase.tasks.map(task=>({id:task.id,title:task.title,description:`${phase.title}: ${phase.objective}`,deadline:null,status:task.completed?'completed':'pending',phaseId:phase.id,createdAt:user.roadmap.startedAt,completedAt:task.completedAt})));
  for(const milestone of tasks){const tracked=user.tasks.find(task=>task.id===milestone.id);if(tracked){tracked.status=milestone.status;tracked.completedAt=milestone.completedAt;}else user.tasks.push(milestone);}
  user.workflowStep=Math.max(user.workflowStep||1,4);await user.save();
  return ok(res,{tasks:user.tasks.map(task=>task.toObject()),roadmapMilestones:tasks,summary:{total:user.tasks.length,completed:user.tasks.filter(task=>task.status==='completed').length,pending:user.tasks.filter(task=>task.status!=='completed').length,overdue:user.tasks.filter(task=>task.status!=='completed'&&task.deadline&&task.deadline<new Date()).length}});
}catch(error){next(error);}});

router.post('/track/tasks',async(req,res,next)=>{try{
  const user=req.user;
  if((user.workflowStep||1)<3)return fail(res,'Open your personalized roadmap before creating a task.',403);
  const title=typeof req.body?.title==='string'?req.body.title.trim():'';
  if(title.length<3||title.length>120)return fail(res,'Task title must be between 3 and 120 characters.');
  const description=typeof req.body?.description==='string'?req.body.description.trim():'';
  if(description.length>500)return fail(res,'Task description must be 500 characters or fewer.');
  const deadline=req.body?.deadline?new Date(req.body.deadline):undefined;
  if(deadline&&Number.isNaN(deadline.getTime()))return fail(res,'Enter a valid task deadline.');
  const task={id:randomUUID(),title,description,deadline,status:'pending',phaseId:'custom',createdAt:new Date()};
  user.tasks.push(task);user.workflowStep=Math.max(user.workflowStep||1,4);await user.save();
  return ok(res,{task},201);
}catch(error){next(error);}});

router.patch('/track/tasks/:taskId',async(req,res,next)=>{try{
  if((req.user.workflowStep||1)<3)return fail(res,'Open your personalized roadmap before updating tasks.',403);
  const task=req.user.tasks.find(item=>item.id===req.params.taskId);
  if(!task)return fail(res,'Task not found.',404);
  const status=req.body?.status;
  if(!['pending','in-progress','completed'].includes(status))return fail(res,'Choose a valid task status.');
  const wasComplete=task.status==='completed';task.status=status;task.completedAt=status==='completed'?new Date():undefined;
  if(status==='completed'&&!wasComplete)recordActivity(req.user,task.estimatedMinutes||30,'tracked-task',task.id);
  if(task.phaseId!=='custom'){const roadmapTask=req.user.roadmap.phases.flatMap(phase=>phase.tasks).find(item=>item.id===task.id);if(roadmapTask){roadmapTask.completed=status==='completed';roadmapTask.completedAt=task.completedAt;}}
  refreshBadges(req.user);await req.user.save();return ok(res,{task,celebration:status==='completed'&&!wasComplete?'Task complete. Nice work!':null});
}catch(error){next(error);}});

router.get('/progress',async(req,res,next)=>{try{
  const user=req.user;
  if((user.workflowStep||1)<4)return fail(res,'Open Track & Achieve before viewing progress tracking.',403);
  user.workflowStep=Math.max(user.workflowStep||1,5);await user.save();
  const tasks=user.tasks||[],done=tasks.filter(task=>task.status==='completed'),total=tasks.length;
  const roadmapTasks=user.roadmap.phases.flatMap(phase=>phase.tasks),roadmapDone=roadmapTasks.filter(task=>task.completed);
  const skills=[...new Set([...roadmapDone.flatMap(task=>user.roadmap.phases.find(phase=>phase.tasks.some(item=>item.id===task.id))?.skills||[]),...(user.assessment.strengths||[])])];
  const enrollments=user.enrollments||[],completedCourses=enrollments.filter(item=>item.status==='completed').length,courseProgress=enrollments.length?Math.round(enrollments.reduce((sum,item)=>sum+(item.progress||0),0)/enrollments.length):0;
  const projects=user.portfolioProjects||[],completedProjects=projects.filter(project=>project.status==='completed').length;
  const activity=(user.learningLog||[]).map(entry=>{
    const task=tasks.find(item=>item.id===entry.taskId),planner=(user.plannerTasks||[]).find(item=>item.id===entry.taskId),project=projects.find(item=>item.id===entry.taskId),practice=(user.interviewPractice||[]).find(item=>item.id===entry.taskId);
    const labels={'roadmap':'Roadmap milestone completed','tracked-task':'Track & Achieve task completed','planner':'Study planner session completed','project':'Portfolio project completed','interview':'Interview practice recorded'};
    return {date:entry.date,minutes:entry.minutes,kind:entry.kind,title:task?.title||planner?.title||project?.title||(practice?'Interview practice session':labels[entry.kind]||'Learning activity')};
  }).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,6);
  return ok(res,{assessment:{status:user.assessment.status,completed:user.assessment.status==='completed',score:user.assessment.score||0,outOf:10,domain:domainById(user.assessment.domain)?.label||'',percentage:user.assessment.percentage||0},roadmap:{completion:roadmapTasks.length?Math.round(roadmapDone.length/roadmapTasks.length*100):0,totalTasks:roadmapTasks.length,completedTasks:roadmapDone.length,remainingTasks:roadmapTasks.length-roadmapDone.length},projects:{completed:completedProjects,total:projects.length},completedProjects,skillsDeveloped:skills,courses:{completed:completedCourses,total:enrollments.length,overallProgress:courseProgress},learningProgress:courseProgress,milestones:{total,completed:done.length,pending:tasks.filter(task=>task.status==='pending').length,inProgress:tasks.filter(task=>task.status==='in-progress').length,overdue:tasks.filter(task=>task.status!=='completed'&&task.deadline&&task.deadline<new Date()).length},activity});
}catch(error){next(error);}});

router.get('/resume',(req,res)=>ok(res,{resume:req.user.resume||{},profile:{name:req.user.name,email:req.user.email,education:req.user.education}}));
router.put('/resume',async(req,res,next)=>{try{
  const b=req.body||{},r=req.user.resume;
  if(b.name!==undefined){if(typeof b.name!=='string'||b.name.trim().length<2||b.name.trim().length>80)return fail(res,'Name must be between 2 and 80 characters.');req.user.name=b.name.trim();}
  for(const key of ['headline','phone','location','summary'])if(b[key]!==undefined){const max={headline:120,phone:40,location:120,summary:1500}[key];if(typeof b[key]!=='string'||b[key].length>max)return fail(res,`${key} must be text of ${max} characters or fewer.`);r[key]=b[key].trim();}
  if(b.skills!==undefined){if(!Array.isArray(b.skills)||b.skills.length>40||b.skills.some(x=>typeof x!=='string'||x.trim().length>60))return fail(res,'Add up to 40 skills, each 60 characters or fewer.');r.skills=[...new Set(b.skills.map(x=>x.trim()).filter(Boolean))];}
  if(b.projects!==undefined){if(!Array.isArray(b.projects)||b.projects.length>20||b.projects.some(x=>!x||typeof x.title!=='string'||x.title.length>120||typeof (x.description||'')!=='string'||(x.description||'').length>1000))return fail(res,'Resume projects must contain up to 20 valid title and description entries.');r.projects=b.projects.map(x=>({title:x.title.trim(),description:(x.description||'').trim()}));}
  for(const [key,fields,max] of [['education',['school','degree','field','startDate','endDate'],8],['experience',['company','role','description','startDate','endDate'],12]])if(b[key]!==undefined){if(!Array.isArray(b[key])||b[key].length>max)return fail(res,`Resume ${key} must contain no more than ${max} entries.`);for(const item of b[key])if(!item||typeof item!=='object'||Array.isArray(item)||fields.some(f=>item[f]!==undefined&&(typeof item[f]!=='string'||item[f].length>(f==='description'?1000:120))))return fail(res,`One or more resume ${key} entries are invalid.`);r[key]=b[key].map(item=>Object.fromEntries(fields.map(f=>[f,(item[f]||'').trim()])));}
  await req.user.save();return ok(res,{resume:req.user.resume});
}catch(e){next(e);}});

router.get('/portfolio',(req,res)=>ok(res,{projects:req.user.portfolioProjects||[]}));
router.post('/portfolio',async(req,res,next)=>{try{const b=req.body||{},title=typeof b.title==='string'?b.title.trim():'';if(title.length<3||title.length>120)return fail(res,'Project title must be between 3 and 120 characters.');const description=typeof b.description==='string'?b.description.trim():'';if(description.length>1200)return fail(res,'Project description must be 1,200 characters or fewer.');if(!Array.isArray(b.skills||[])||(b.skills||[]).length>20||(b.skills||[]).some(x=>typeof x!=='string'||x.trim().length>60))return fail(res,'Add up to 20 valid project skills.');const url=safeHttpUrl(b.url||'');if(url===null)return fail(res,'Project links must use a valid http or https URL.');const status=['planned','in-progress','completed'].includes(b.status)?b.status:'planned';const project={id:randomUUID(),title,description,skills:[...new Set((b.skills||[]).map(x=>x.trim()).filter(Boolean))],status,url,updatedAt:new Date()};req.user.portfolioProjects.push(project);if(status==='completed')recordActivity(req.user,30,'project',project.id);refreshBadges(req.user);await req.user.save();return ok(res,{project,celebration:status==='completed'?'Project added as complete. Great work!':null},201);}catch(e){next(e);}});
router.patch('/portfolio/:projectId',async(req,res,next)=>{try{const project=req.user.portfolioProjects.find(p=>p.id===req.params.projectId);if(!project)return fail(res,'Project not found.',404);const b=req.body||{};if(b.title!==undefined){if(typeof b.title!=='string'||b.title.trim().length<3||b.title.trim().length>120)return fail(res,'Project title must be between 3 and 120 characters.');project.title=b.title.trim();}if(b.description!==undefined){if(typeof b.description!=='string'||b.description.length>1200)return fail(res,'Project description must be 1,200 characters or fewer.');project.description=b.description.trim();}if(b.url!==undefined){const url=safeHttpUrl(b.url);if(url===null)return fail(res,'Project links must use a valid http or https URL.');project.url=url;}if(b.skills!==undefined){if(!Array.isArray(b.skills)||b.skills.length>20||b.skills.some(x=>typeof x!=='string'||x.trim().length>60))return fail(res,'Add up to 20 valid project skills.');project.skills=[...new Set(b.skills.map(x=>x.trim()).filter(Boolean))];}if(b.status!==undefined){if(!['planned','in-progress','completed'].includes(b.status))return fail(res,'Choose a valid project status.');const was=project.status==='completed';project.status=b.status;if(b.status==='completed'&&!was)recordActivity(req.user,30,'project',project.id);}project.updatedAt=new Date();refreshBadges(req.user);await req.user.save();return ok(res,{project});}catch(e){next(e);}});
router.delete('/portfolio/:projectId',async(req,res,next)=>{try{const before=req.user.portfolioProjects.length;req.user.portfolioProjects=req.user.portfolioProjects.filter(p=>p.id!==req.params.projectId);if(before===req.user.portfolioProjects.length)return fail(res,'Project not found.',404);await req.user.save();return ok(res,{deleted:true});}catch(e){next(e);}});

router.get('/planner',(req,res)=>{const tasks=[...(req.user.plannerTasks||[])].sort((a,b)=>(a.dueDate||Infinity)-(b.dueDate||Infinity));const now=new Date();return ok(res,{tasks,reminders:tasks.filter(t=>t.status!=='completed'&&t.dueDate&&t.dueDate<=new Date(now.getTime()+7*86400000)).map(t=>({id:t.id,title:t.title,dueDate:t.dueDate,overdue:t.dueDate<now}))});});
router.post('/planner',async(req,res,next)=>{try{const b=req.body||{},title=typeof b.title==='string'?b.title.trim():'';if(title.length<3||title.length>120)return fail(res,'Task title must be between 3 and 120 characters.');if(typeof b.description==='string'&&b.description.length>500)return fail(res,'Description must be 500 characters or fewer.');if(!['low','medium','high'].includes(b.priority||'medium'))return fail(res,'Choose low, medium, or high priority.');const estimatedMinutes=b.estimatedMinutes===undefined?30:Number(b.estimatedMinutes);if(!Number.isInteger(estimatedMinutes)||estimatedMinutes<5||estimatedMinutes>600)return fail(res,'Estimated study time must be 5 to 600 minutes.');let dueDate;if(b.dueDate){dueDate=new Date(b.dueDate);if(Number.isNaN(dueDate.getTime()))return fail(res,'Enter a valid target date.');}const task={id:randomUUID(),title,description:(b.description||'').trim(),dueDate,priority:b.priority||'medium',estimatedMinutes,status:'pending',createdAt:new Date()};req.user.plannerTasks.push(task);await req.user.save();return ok(res,{task},201);}catch(e){next(e);}});
router.patch('/planner/:taskId',async(req,res,next)=>{try{const task=req.user.plannerTasks.find(t=>t.id===req.params.taskId);if(!task)return fail(res,'Planner task not found.',404);const b=req.body||{};if(b.status!==undefined){if(!['pending','in-progress','completed'].includes(b.status))return fail(res,'Choose a valid task status.');const was=task.status==='completed';task.status=b.status;task.completedAt=b.status==='completed'?new Date():undefined;if(b.status==='completed'&&!was)recordActivity(req.user,task.estimatedMinutes,'planner',task.id);}if(b.priority!==undefined){if(!['low','medium','high'].includes(b.priority))return fail(res,'Choose a valid task priority.');task.priority=b.priority;}if(b.dueDate!==undefined){if(b.dueDate==='')task.dueDate=undefined;else{const d=new Date(b.dueDate);if(Number.isNaN(d.getTime()))return fail(res,'Enter a valid target date.');task.dueDate=d;}}refreshBadges(req.user);await req.user.save();return ok(res,{task,celebration:task.status==='completed'?'Study task complete. Keep your momentum!':null});}catch(e){next(e);}});
router.delete('/planner/:taskId',async(req,res,next)=>{try{const n=req.user.plannerTasks.length;req.user.plannerTasks=req.user.plannerTasks.filter(t=>t.id!==req.params.taskId);if(n===req.user.plannerTasks.length)return fail(res,'Planner task not found.',404);await req.user.save();return ok(res,{deleted:true});}catch(e){next(e);}});

router.get('/motivation',async(req,res,next)=>{try{refreshBadges(req.user);await req.user.save();return ok(res,motivationSummary(req.user));}catch(e){next(e);}});
router.put('/motivation/goal',async(req,res,next)=>{try{const n=req.body?.minutes;if(!Number.isInteger(n)||n<5||n>600)return fail(res,'Daily study goal must be 5 to 600 minutes.');req.user.dailyGoalMinutes=n;await req.user.save();return ok(res,motivationSummary(req.user));}catch(e){next(e);}});
router.get('/interview',(req,res)=>{const careerId=req.user.assessment?.careerId||req.user.assessment?.recommendation?.careerId||'software-developer';return ok(res,{career:careers.find(c=>c.id===careerId)||careers[0],questions:interviewQuestions(careerId),history:req.user.interviewPractice||[]});});
router.post('/interview/practice',async(req,res,next)=>{try{const b=req.body||{},careerId=req.user.assessment?.careerId||'software-developer',question=interviewQuestions(careerId).find(q=>q.id===b.questionId);if(!question)return fail(res,'Choose a question from your interview practice set.');if(typeof b.answer!=='string'||b.answer.trim().length<10||b.answer.length>3000)return fail(res,'Write an answer between 10 and 3,000 characters.');if(b.selfRating!==undefined&&(!Number.isInteger(b.selfRating)||b.selfRating<1||b.selfRating>5))return fail(res,'Self-rating must be from 1 to 5.');const item={id:randomUUID(),careerId,questionId:question.id,answer:b.answer.trim(),...(b.selfRating===undefined?{}:{selfRating:b.selfRating}),createdAt:new Date()};req.user.interviewPractice.push(item);if(b.selfRating)recordActivity(req.user,15,'interview',item.id);await req.user.save();return ok(res,{practice:item,guidance:question.guidance,score:b.selfRating?{selfRated:b.selfRating,outOf:5}:null});}catch(e){next(e);}});

export default router;
