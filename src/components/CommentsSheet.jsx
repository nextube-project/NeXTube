import React, { useState, useEffect } from 'react';
import { X, ThumbsUp, Loader2 } from 'lucide-react';
import { fetchRealYouTubeComments } from '../services/youtubeApi';

export default function CommentsSheet({ video, initialComments, onClose }) {
  const [comments, setComments] = useState(initialComments || []);
  const [token,setToken]=useState('')
  const [status,setStatus]=useState('loading')
  const [request,setRequest]=useState({token:''})
  const [sort,setSort]=useState('Top')
  useEffect(()=>{
    let active=true
    setStatus('loading')
    if(!request.token)setComments([])
    fetchRealYouTubeComments(video?.youtubeEmbedId || video?.id,request.token).then(rows=>{
      if(!active)return
      setComments(old=>{
        const items=request.token?[...old,...rows]:rows
        return [...new Map(items.map(row=>[row.id,row])).values()]
      })
      setToken(rows.next||'')
      setStatus('ready')
    }).catch(()=>{if(active)setStatus('error')})
    return ()=>{active=false}
  },[video?.id,video?.youtubeEmbedId,request])
  const score=value=>{
    const n=String(value).replace(/,/g,'')
    return (parseFloat(n)||0)*(/m/i.test(n)?1e6:/k/i.test(n)?1000:1)
  }
  const sortedComments=sort==='Top'?comments:[...comments].sort((a,b)=>score(b.likes)-score(a.likes))

  const handleToggleLike = (id) => {
    setComments(comments.map(c => {
      if (c.id === id) {
        const isLiked = !c.liked;
        const currentLikes = score(c.likes);
        return {
          ...c,
          liked: isLiked,
          likes: isLiked ? `${currentLikes + 1}` : `${Math.max(0, currentLikes - 1)}`
        };
      }
      return c;
    }));
  };

  return <div className="yt-sheet-backdrop discussion" onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
    <section role="dialog" aria-modal="true" aria-label="Comments" className="discussion-sheet">
      <header><strong>Comments</strong><small>{video?.commentsCount}</small>
        <button autoFocus aria-label="Close comments" onClick={onClose}><X size={21}/></button>
      </header>
      {!!comments.length && <div className="discussion-sort">{['Top','Most liked'].map(label=>
        <button key={label} aria-pressed={sort===label} onClick={()=>setSort(label)}>{label}</button>)}</div>}
      <div className="discussion-list">
        {sortedComments.map(c=><article key={c.id}>
          <img alt="" loading="lazy" src={c.avatar} onError={e=>e.currentTarget.style.visibility='hidden'}/>
          <div><small>{c.author} · {c.time}</small><p>{c.text}</p>
            <button aria-label="Like locally" aria-pressed={!!c.liked} onClick={()=>handleToggleLike(c.id)}><ThumbsUp size={15}/>{c.likes}</button>
          </div>
        </article>)}
        <footer aria-live="polite">
          {status==='loading'? <><Loader2 className="spin-disc" size={18}/> Loading comments…</>:
            status==='error'? <>Couldn’t load comments <button onClick={()=>setRequest({...request})}>Retry</button></>:
            token?<button onClick={()=>setRequest({token})}>Load more comments</button>:
            !comments.length?<>No comments available <button onClick={()=>setRequest({token:''})}>Refresh</button></>:null}
        </footer>
      </div>
    </section>
  </div>
}
