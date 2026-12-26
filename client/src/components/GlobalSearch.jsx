import {useEffect,useRef,useState} from 'react';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {ArrowRight,Search} from 'lucide-react';
import {api,data} from '../services/api';

function useGlobalResults(query,enabled,limit,page=1){
  const [value,setValue]=useState(null),[status,setStatus]=useState('idle');
  useEffect(()=>{
    if(!enabled){setStatus('idle');return;}
    if(query.trim()&&query.trim().length<2){setValue(null);setStatus('idle');return;}
    const controller=new AbortController(),timer=setTimeout(async()=>{
      setStatus('loading');
      try{setValue(data(await api.get('/search',{params:{...(query.trim()?{q:query.trim()}:{}),limit,page},signal:controller.signal})));setStatus('ready');}
      catch(error){if(!controller.signal.aborted){setValue(null);setStatus('error');}}
    },query.trim()?180:0);
    return()=>{clearTimeout(timer);controller.abort();};
  },[query,enabled,limit,page]);
  return {value,status};
}

function HighlightText({children,query}){
  const text=String(children||'');let normalized=query.trim().toLowerCase();
  for(const [pattern,replacement] of [[/\broad\s+map\b/g,'roadmap'],[/\bcyber\s+security\b/g,'cybersecurity'],[/\bai\b/g,'artificial intelligence'],[/\bml\b/g,'machine learning'],[/\bux\b/g,'user experience'],[/\bjs\b/g,'javascript'],[/\bfull\s+stack\b/g,'full-stack']])normalized=normalized.replace(pattern,replacement);
  const terms=normalized.split(/\s+/).filter(term=>term.length>1);
  if(!terms.length)return text;
  const escaped=terms.map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  const pieces=text.split(new RegExp(`(${escaped.join('|')})`,'ig'));
  return pieces.map((piece,index)=>terms.some(term=>piece.toLowerCase()===term.toLowerCase())?<mark className="global-search-highlight" key={index}>{piece}</mark>:piece);
}

function SearchResult({item,query,onSelect}){
  return <Link role="option" aria-selected="false" className="global-search-result" key={`${item.type}:${item.id}`} to={item.url} onClick={onSelect}>
    <span className="global-search-result-copy"><span className="global-search-result-meta"><b>{item.type}</b><span>{item.category}</span></span><strong><HighlightText query={query}>{item.title}</HighlightText></strong><small><HighlightText query={query}>{item.description}</HighlightText></small></span><ArrowRight size={17} aria-hidden="true"/>
  </Link>;
}

export function GlobalSearchBox(){
  const [query,setQuery]=useState(''),[open,setOpen]=useState(false),inputRef=useRef(null),rootRef=useRef(null),navigate=useNavigate(),{value,status}=useGlobalResults(query,open,7);
  const results=value?.results||[],suggestions=value?.suggestions||[];
  useEffect(()=>{if(!open)return;const closeOutside=event=>{if(!rootRef.current?.contains(event.target))setOpen(false);};document.addEventListener('pointerdown',closeOutside);return()=>document.removeEventListener('pointerdown',closeOutside);},[open]);
  function submit(event){event.preventDefault();setOpen(false);const term=query.trim();navigate(term?`/search?q=${encodeURIComponent(term)}`:'/search');}
  function focusFirst(){document.querySelector('#global-search-results [role="option"]')?.focus();}
  function handleKeyDown(event){
    if(event.key==='Escape'){setOpen(false);inputRef.current?.focus();return;}
    if(event.key==='ArrowDown'){event.preventDefault();focusFirst();}
  }
  function moveOption(event){
    if(event.key==='Escape'){setOpen(false);inputRef.current?.focus();return;}
    if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
    event.preventDefault();const options=[...event.currentTarget.querySelectorAll('[role="option"]')],index=options.indexOf(document.activeElement),next=event.key==='ArrowDown'?Math.min(index+1,options.length-1):Math.max(index-1,-1);
    if(next<0)inputRef.current?.focus();else options[next]?.focus();
  }
  return <form ref={rootRef} className="student-search" role="search" onSubmit={submit}>
    <Search size={18} aria-hidden="true"/><input ref={inputRef} value={query} onChange={event=>{setQuery(event.target.value);setOpen(true);}} onFocus={()=>setOpen(true)} onKeyDown={handleKeyDown} placeholder="Search careers, skills, courses, and roadmaps" aria-label="Search careers, skills, courses, and roadmaps" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls="global-search-results" aria-busy={status==='loading'}/>
    {query&&<button className="global-search-clear" type="button" aria-label="Clear search" onClick={()=>{setQuery('');inputRef.current?.focus();setOpen(true);}}>×</button>}
    <button className="global-search-submit" type="submit" aria-label="Search"><Search size={17}/></button>
    {open&&<div className="global-search-popover"><div id="global-search-results" className="global-search-results" role="listbox" aria-label={query.trim()?'Search results':'Suggested content'} onKeyDown={moveOption}>
      {status==='loading'?<p className="global-search-state" role="status">Searching careers, courses, and your roadmap…</p>:status==='error'?<p className="global-search-state error" role="alert">Search is unavailable right now. Check your connection and try again.</p>:query.trim().length===1?<p className="global-search-state">Type one more letter to search.</p>:query.trim()&&results.length===0?<><p className="global-search-state">No results found for “{query.trim()}”. Try one of these real career fields or courses:</p>{suggestions.slice(0,5).map(item=><SearchResult item={item} query="" onSelect={()=>setOpen(false)} key={`${item.type}:${item.id}`}/>)}</>:<>{!query.trim()&&<p className="global-search-state">Explore careers and courses</p>}{(query.trim()?results:suggestions).map(item=><SearchResult item={item} query={query} onSelect={()=>setOpen(false)} key={`${item.type}:${item.id}`}/>)}</>}
    </div>{query.trim()&&<button className="global-search-all" type="submit">View all results for “{query.trim()}”</button>}</div>}
  </form>;
}

export function SearchResultsPage(){
  const [params,setParams]=useSearchParams(),query=params.get('q')||'',page=Math.max(1,Number.parseInt(params.get('page')||'1',10)||1),{value,status}=useGlobalResults(query,true,50,page),results=value?.results||[],suggestions=value?.suggestions||[];
  function goToPage(next){setParams(current=>{const updated=new URLSearchParams(current);if(next>1)updated.set('page',String(next));else updated.delete('page');return updated;});}
  return <section className="global-search-page"><header className="global-search-page-heading"><span>SEARCH SMART CAREER PATH</span><h1>{query?<>Results for “{query}”</>:'Explore careers and courses'}</h1><p>{query?`${value?.total||0} matching items from career fields, your roadmap, and the course library.`:'Browse real career fields and learning courses from your account.'}</p></header>
    {status==='loading'&&<p role="status" className="global-search-state">Searching careers, courses, and your roadmap…</p>}{status==='error'&&<p role="alert" className="global-search-state error">Search could not be completed. Check your connection and try again.</p>}
    {status==='ready'&&results.length>0&&<><div className="global-search-page-results">{results.map(item=><SearchResult item={item} query={query} key={`${item.type}:${item.id}`}/>)}</div>{value.pages>1&&<nav className="global-search-pagination" aria-label="Search result pages"><button type="button" className="button button-outline" disabled={page<=1} onClick={()=>goToPage(page-1)}>Previous</button><span>Page {page} of {value.pages}</span><button type="button" className="button button-outline" disabled={page>=value.pages} onClick={()=>goToPage(page+1)}>Next</button></nav>}</>}
    {status==='ready'&&query&&results.length===0&&<div className="global-search-empty"><h2>No results found for “{query}”</h2><p>Try a shorter phrase, a different spelling, or explore these related items.</p><div className="global-search-page-results">{suggestions.map(item=><SearchResult item={item} query="" key={`${item.type}:${item.id}`}/>)}</div></div>}
    {status==='ready'&&!query&&<div className="global-search-page-results">{suggestions.map(item=><SearchResult item={item} query="" key={`${item.type}:${item.id}`}/>)}</div>}
  </section>;
}
