import {hasMongoUri} from '../load-env.js';
import mongoose from 'mongoose';
import Course from '../models/Course.js';
import Question from '../models/Question.js';
import {courses} from './courses.js';
import {questions} from './questions.js';
import {catalogCourses,catalogCourseCount} from './catalog.js';

if(!hasMongoUri())throw new Error('Replace the Atlas MONGODB_URI placeholder in server/.env before seeding.');
if(catalogCourses.length!==catalogCourseCount||new Set(catalogCourses.map(course=>course.id)).size!==catalogCourseCount)throw new Error('Course catalog validation failed: IDs must be unique and the expected catalog count must match.');
for(const course of catalogCourses){if(!course.title||!course.category||!course.description||!course.difficulty||!course.duration||course.skills.length<2||course.outcomes.length<3)throw new Error(`Course catalog validation failed for ${course.id}.`);}
await mongoose.connect(process.env.MONGODB_URI.trim());
try{
  await Course.bulkWrite(courses.map(course=>({updateOne:{filter:{id:course.id},update:{$set:course},upsert:true}})),{ordered:false});
  await Course.bulkWrite(catalogCourses.map(course=>({updateOne:{filter:{id:course.id},update:{$set:course},upsert:true}})),{ordered:false});
  await Question.bulkWrite(questions.map(question=>({updateOne:{filter:{id:question.id},update:{$set:question},upsert:true}})),{ordered:false});
  const catalogTotal=await Course.countDocuments({catalogVersion:'scp-catalog-2026-1'});
  const uniqueCatalogIds=await Course.distinct('id',{catalogVersion:'scp-catalog-2026-1'});
  const uniqueCatalogTitles=await Course.distinct('title',{catalogVersion:'scp-catalog-2026-1'});
  if(catalogTotal<1000||uniqueCatalogIds.length!==catalogTotal||uniqueCatalogTitles.length!==catalogTotal)throw new Error(`Stored course catalog verification failed: found ${catalogTotal} records, ${uniqueCatalogIds.length} unique IDs, and ${uniqueCatalogTitles.length} unique titles.`);
  console.log(`Seed complete: ${catalogTotal} original curriculum courses with distinct titles and IDs, ${courses.length} legacy recommendation courses, and ${questions.length} assessment questions.`);
}finally{await mongoose.disconnect();}
