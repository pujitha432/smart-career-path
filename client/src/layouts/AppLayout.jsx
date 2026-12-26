import {NavLink,Outlet,Link,useNavigate,useLocation} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {BarChart3,BriefcaseBusiness,Check,ClipboardList,Compass,LogOut,Signpost,Target} from 'lucide-react';
import {useEffect,useState} from 'react';
import {api,data} from '../services/api';
import CareerChatbot from '../components/CareerChatbot';
import {GlobalSearchBox} from '../components/GlobalSearch';

const workflow=[['/assessment','Smart Assessment',ClipboardList,1],['/careers','Career Recommendation',BriefcaseBusiness,2],['/roadmap','Personalized Roadmap',Signpost,3],['/track','Track & Achieve',Target,4],['/progress','Progress Tracking',BarChart3,5]];
const workflowChecks={'/assessment':'/assessment','/results':'/assessment/result','/careers':'/careers','/roadmap':'/roadmap','/track':'/track','/progress':'/progress'};

export function AppLayout(){
  const {user,logout}=useAuth(),navigate=useNavigate(),location=useLocation();
  const [workflowStep,setWorkflowStep]=useState(1);

  useEffect(()=>{
    let alive=true;
    (async()=>{
      const check=workflowChecks[location.pathname];
      if(check)try{await api.get(check);}catch{}
      try{const response=await api.get('/dashboard');if(alive)setWorkflowStep(data(response).workflowStep||1);}catch{}
    })();
    return()=>{alive=false;};
  },[location.pathname]);

  function signOut(){logout();navigate('/login',{replace:true});}

  return <><div className="student-app"><header className="student-header"><div className="student-header-top">
    <Link className="student-brand" to="/home"><span><Compass size={21}/></span>Smart Career Path</Link>
    <GlobalSearchBox/>
    <div className="student-account"><Link to="/profile" className="student-account-name"><span>{user?.name?.[0]?.toUpperCase()||'S'}</span>{user?.name?.split(' ')[0]||'Student'}</Link><button onClick={signOut}><LogOut size={16}/> Log Out</button></div>
  </div><nav className="student-workflow"><NavLink className={({isActive})=>`student-home-link ${isActive?'selected':''}`} to="/home">Home</NavLink>{workflow.map(([path,label,Icon,step])=>{const complete=step<workflowStep,current=step===workflowStep;return <NavLink key={path} to={path} className={({isActive})=>`workflow-link ${current?'workflow-current':''} ${complete?'workflow-complete':''} ${isActive?'workflow-viewing':''}`}><Icon size={17}/>{label}{complete&&<Check size={13} className="workflow-check"/>}</NavLink>;})}</nav></header>
  <main className="student-main"><Outlet/></main><footer className="student-footer"><span>© 2026 Smart Career Path</span><span>Thoughtful steps. Brighter futures.</span></footer></div><CareerChatbot/></>;
}
