import { hasMongoUri } from './load-env.js';
import mongoose from 'mongoose';
import app from './app.js';

const port=Number(process.env.PORT||5000);
const mongoUri=process.env.MONGODB_URI?.trim();
const jwtSecret=process.env.JWT_SECRET;

if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT must be a valid TCP port from 1 to 65535.');
if(!jwtSecret||jwtSecret.length<32)throw new Error('JWT_SECRET must contain at least 32 characters. Generate a random secret and set it in server/.env.');

const server=app.listen(port);
server.once('listening',()=>{
  console.log(`Smart Career Path API listening on ${port}`);
  connectMongo();
});
server.on('error',error=>{
  if(error.code==='EADDRINUSE')console.error(`Smart Career Path API could not start: port ${port} is already in use. The process using port ${port} was left untouched.`);
  else console.error(`Smart Career Path API could not start: ${error.code||error.message}`);
  process.exitCode=1;
});
let retryTimer;
let unavailableLogged=false;
async function connectMongo(){
  if(!hasMongoUri()){
    if(!unavailableLogged){
      console.error('MongoDB is not configured with a usable URI: enter your MongoDB Atlas connection string in server/.env. The API remains available for health checks; data routes return HTTP 503.');
      unavailableLogged=true;
    }
    retryTimer=setTimeout(connectMongo,5000);
    retryTimer.unref();
    return;
  }
  try{
    await mongoose.connect(mongoUri,{serverSelectionTimeoutMS:3000});
    console.log('MongoDB connected. Database-backed routes are ready.');
    unavailableLogged=false;
  }catch(error){
    if(!unavailableLogged){
      const rawMessage=String(error.message||'Unknown connection error');
      const safeMessage=rawMessage.replace(/mongodb(?:\+srv)?:\/\/\S+/gi,'[redacted MongoDB URI]');
      const diagnosis=/authentication failed|bad auth/i.test(rawMessage)?'Atlas rejected authentication; verify the database username/password and URL-encode special characters.':/ENOTFOUND|querySrv|DNS/i.test(rawMessage)?'Atlas DNS/SRV lookup failed; verify the cluster hostname and DNS access.':/ECONNREFUSED/i.test(rawMessage)?'The configured MongoDB host refused the connection; verify the URI host and port.':/ETIMEDOUT|timed out|timeout/i.test(rawMessage)?'MongoDB connection timed out; verify Atlas Network Access includes this machine IP and check firewall access.':safeMessage;
      console.error(`MongoDB connection failed: ${safeMessage}`);
      if(diagnosis!==safeMessage)console.error(diagnosis);
      console.error('API remains available for health checks; data routes return HTTP 503 until MongoDB is reachable. Check MONGODB_URI, Atlas network access, and database credentials. Retrying every 5 seconds.');
      unavailableLogged=true;
    }
    retryTimer=setTimeout(connectMongo,5000);
    retryTimer.unref();
  }
}

let isShuttingDown=false;
function shutdown(){
  if(isShuttingDown)return;
  isShuttingDown=true;
  clearTimeout(retryTimer);
  const finish=()=>mongoose.disconnect().catch(()=>{});
  if(!server.listening){
    finish();
    return;
  }
  server.close(async error=>{
    if(error){
      console.error(`API shutdown encountered an error: ${error.message}`);
      process.exitCode=1;
    }
    await finish();
  });
  server.closeIdleConnections?.();
  const closeTimer=setTimeout(()=>server.closeAllConnections?.(),5000);
  closeTimer.unref();
}
process.once('SIGINT',shutdown);
process.once('SIGTERM',shutdown);
