import mongoose from 'mongoose';

const reviewItem = new mongoose.Schema({
  questionId: String,
  category: String,
  prompt: String,
  options: [String],
  submittedIndex: Number,
  correctIndex: Number,
  explanation: String,
  selectedExplanation: String,
  skill: String,
  isCorrect: Boolean,
}, { _id: false });

const roadmapTask = new mongoose.Schema({
  id: String,
  title: String,
  completed: { type: Boolean, default: false },
  completedAt: Date,
}, { _id: false });

const roadmapPhase = new mongoose.Schema({
  id: String,
  title: String,
  duration: String,
  objective: String,
  objectives: [String],
  instructions: [String],
  why: String,
  exercise: String,
  outcome: String,
  diagram: [String],
  skills: [String],
  topics: [String],
  resources: [String],
  assignment: String,
  criteria: String,
  tasks: [roadmapTask],
}, { _id: false });

const goalTask = new mongoose.Schema({
  id: String,
  title: { type: String, required: true, maxlength: 120 },
  description: { type: String, maxlength: 500, default: '' },
  deadline: Date,
  status: { type: String, enum: ['pending', 'in-progress', 'completed'], default: 'pending' },
  phaseId: String,
  createdAt: { type: Date, default: Date.now },
  completedAt: Date,
  priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  estimatedMinutes: { type: Number, min: 5, max: 600, default: 30 },
}, { _id: false });

const resumeEducation = new mongoose.Schema({ school: {type:String,maxlength:120}, degree:{type:String,maxlength:100}, field:{type:String,maxlength:100}, startDate:String, endDate:String }, {_id:false});
const resumeExperience = new mongoose.Schema({ company:{type:String,maxlength:120}, role:{type:String,maxlength:100}, description:{type:String,maxlength:1000}, startDate:String, endDate:String }, {_id:false});
const portfolioProject = new mongoose.Schema({ id:String, title:{type:String,required:true,maxlength:120}, description:{type:String,maxlength:1200}, skills:[{type:String,maxlength:60}], status:{type:String,enum:['planned','in-progress','completed'],default:'planned'}, url:{type:String,maxlength:500}, updatedAt:{type:Date,default:Date.now} },{_id:false});
const plannerTask = new mongoose.Schema({id:String,title:{type:String,required:true,maxlength:120},description:{type:String,maxlength:500,default:''},dueDate:Date,priority:{type:String,enum:['low','medium','high'],default:'medium'},status:{type:String,enum:['pending','in-progress','completed'],default:'pending'},estimatedMinutes:{type:Number,min:5,max:600,default:30},createdAt:{type:Date,default:Date.now},completedAt:Date},{_id:false});
const learningLog = new mongoose.Schema({date:String,minutes:{type:Number,min:0,max:600},kind:String,taskId:String},{_id:false});
const interviewPractice = new mongoose.Schema({id:String,careerId:String,questionId:String,answer:{type:String,maxlength:3000},selfRating:{type:Number,min:1,max:5},createdAt:{type:Date,default:Date.now}},{_id:false});

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  passwordResetTokenHash: { type: String, select: false },
  passwordResetExpires: Date,
  tokenVersion: { type: Number, default: 0 },
  education: {
    level: { type: String, default: '' },
    institution: { type: String, default: '' },
    field: { type: String, default: '' },
  },
  skills: { type: [String], default: [] },
  interests: { type: [String], default: [] },
  seenQuestions: { type: [String], default: [] },
  assessment: {
    status: { type: String, enum: ['not-started', 'in-progress', 'completed'], default: 'not-started' },
    domain: String,
    courseId: String,
    questionIds: { type: [String], default: [] },
    answers: { type: Map, of: Number, default: {} },
    answerKeys: { type: Map, of: Number, default: {} },
    optionsById: mongoose.Schema.Types.Mixed,
    score: Number,
    percentage: Number,
    careerId: String,
    matchPercentage: Number,
    completedAt: Date,
    review: { type: [reviewItem], default: [] },
    strengths: { type: [String], default: [] },
    skillGaps: { type: [String], default: [] },
    recommendation: mongoose.Schema.Types.Mixed,
  },
  assessmentHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },
  workflowStep: { type: Number, min: 1, max: 5, default: 1 },
  roadmap: {
    careerId: String,
    status: { type: String, enum: ['not-started', 'in-progress', 'completed'], default: 'not-started' },
    phases: { type: [roadmapPhase], default: [] },
    startedAt: Date,
  },
  tasks: { type: [goalTask], default: [] },
  resume: { headline:{type:String,maxlength:120,default:''}, phone:{type:String,maxlength:40,default:''}, location:{type:String,maxlength:120,default:''}, summary:{type:String,maxlength:1500,default:''}, education:[resumeEducation], projects:[new mongoose.Schema({title:{type:String,maxlength:120},description:{type:String,maxlength:1000}},{_id:false})], skills:[{type:String,maxlength:60}], experience:[resumeExperience] },
  portfolioProjects: {type:[portfolioProject],default:[]},
  plannerTasks: {type:[plannerTask],default:[]},
  learningLog: {type:[learningLog],default:[]},
  dailyGoalMinutes:{type:Number,min:5,max:600,default:30},
  learningCursor:{phaseId:String,taskId:String,updatedAt:Date},
  interviewPractice:{type:[interviewPractice],default:[]},
  earnedBadges:{type:[{id:String,title:String,earnedAt:Date}],default:[]},
  enrollments: [{
    courseId: String,
    status: { type: String, enum: ['enrolled', 'in-progress', 'completed'], default: 'enrolled' },
    progress: { type: Number, default: 0 },
    updatedAt: { type: Date, default: Date.now },
  }],
}, { timestamps: true });

schema.set('toJSON', { transform(_doc, ret) {
  delete ret.passwordHash;
  delete ret.passwordResetTokenHash;
  delete ret.passwordResetExpires;
  delete ret.tokenVersion;
  delete ret.__v;
  return ret;
} });

export default mongoose.model('User', schema);
