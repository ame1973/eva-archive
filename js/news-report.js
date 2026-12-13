/* ===== 最新消息分類篩選 + 糾錯回報 ===== */
(function(){
  function t(k,v){ return window.EVA_T?window.EVA_T(k,v):k; }
  function esc(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  /* ---------- 最新消息：分類／地區篩選 + 分頁（內容由 data record 於 build 時生成） ---------- */
  var newsBtns=document.querySelectorAll('.seg button[data-newsfilter]');
  var regionBtns=document.querySelectorAll('.seg button[data-regionfilter]');
  var newsCards=Array.prototype.slice.call(document.querySelectorAll('#newsGrid .newscard[data-newscat]'));
  var pagers=document.querySelectorAll('[data-newspager]');
  var pageInfos=document.querySelectorAll('[data-newspageinfo]');
  var newsCat='all', newsRegion='all', newsPage=1;
  var NEWS_PER_PAGE=10;
  function filteredNews(){
    return newsCards.filter(function(c){
      var catOk=(newsCat==='all'||c.getAttribute('data-newscat')===newsCat);
      var regs=(c.getAttribute('data-region')||'').split(' ');
      var regOk=(newsRegion==='all'||regs.indexOf(newsRegion)>=0);
      return catOk&&regOk;
    });
  }
  function pageNumbers(page,pages){
    var out=[],seen={};
    [1,2,page-2,page-1,page,page+1,page+2,pages-1,pages].forEach(function(n){
      if(n>=1&&n<=pages&&!seen[n]){ seen[n]=1; out.push(n); }
    });
    out.sort(function(a,b){ return a-b; });
    var seq=[],prev=0;
    out.forEach(function(n){ if(prev&&n-prev>1) seq.push('…'); seq.push(n); prev=n; });
    return seq;
  }
  function renderPager(page,pages,total){
    pagers.forEach(function(nav){
      nav.innerHTML='';
      function btn(label,pg,opts){
        opts=opts||{};
        var b=document.createElement('button');
        b.type='button'; b.textContent=label;
        if(opts.cls) b.className=opts.cls;
        if(opts.disabled) b.disabled=true;
        if(opts.current) b.setAttribute('aria-current','page');
        if(opts.aria) b.setAttribute('aria-label',opts.aria);
        b.addEventListener('click',function(){ gotoNewsPage(pg); });
        nav.appendChild(b);
      }
      btn('‹ '+t('nw.pagePrev'),page-1,{cls:'pgnav',disabled:page<=1});
      pageNumbers(page,pages).forEach(function(n){
        if(n==='…'){
          var sp=document.createElement('span'); sp.className='pgellipsis'; sp.textContent='…'; nav.appendChild(sp);
        }else{
          btn(String(n),n,{current:n===page,aria:t('nw.pageGo',{page:n})});
        }
      });
      btn(t('nw.pageNext')+' ›',page+1,{cls:'pgnav',disabled:page>=pages});
    });
    pageInfos.forEach(function(el){
      el.textContent=total?t('nw.pageInfo',{page:page,pages:pages,total:total}):'';
    });
  }
  function applyNewsFilter(){
    var list=filteredNews();
    var pages=Math.max(1,Math.ceil(list.length/NEWS_PER_PAGE));
    if(newsPage>pages) newsPage=pages;
    if(newsPage<1) newsPage=1;
    var from=(newsPage-1)*NEWS_PER_PAGE, to=from+NEWS_PER_PAGE;
    newsCards.forEach(function(c){ c.hidden=true; });
    list.slice(from,to).forEach(function(c){ c.hidden=false; });
    var empty=document.querySelector('[data-newsempty]');
    if(empty) empty.hidden=list.length>0;
    renderPager(newsPage,pages,list.length);
  }
  function gotoNewsPage(pg){
    newsPage=pg;
    applyNewsFilter();
    var anchor=document.querySelector('[data-newspager]');
    if(anchor) anchor.scrollIntoView({block:'start'});
  }
  newsBtns.forEach(function(b){
    b.addEventListener('click',function(){
      newsCat=b.getAttribute('data-newsfilter'); newsPage=1;
      newsBtns.forEach(function(x){ x.setAttribute('aria-selected',x===b?'true':'false'); });
      applyNewsFilter();
    });
  });
  regionBtns.forEach(function(b){
    b.addEventListener('click',function(){
      newsRegion=b.getAttribute('data-regionfilter'); newsPage=1;
      regionBtns.forEach(function(x){ x.setAttribute('aria-selected',x===b?'true':'false'); });
      applyNewsFilter();
    });
  });
  var prevNewsOnLang=window.__evaOnLang;
  window.__evaOnLang=function(){ if(prevNewsOnLang) prevNewsOnLang(); applyNewsFilter(); };
  applyNewsFilter();

  /* ---------- 糾錯回報 ---------- */
  var modal=document.getElementById('rpModal');
  if(!modal) return;
  var pageSel=document.getElementById('rpPage');
  var quoteEl=document.getElementById('rpQuote');
  var detailEl=document.getElementById('rpDetail');
  var statusEl=document.getElementById('rpStatus');
  var listEl=document.getElementById('rpList');
  var rpType='content', lastFocus=null;
  var PAGEKEYS=[['home','nav.home'],['about','sub.about'],['news','sub.news'],['bookmarks','sub.bookmarks'],
    ['official','sub.official'],['story','sub.story'],['episodes','sub.episodes'],
    ['rebuild','sub.rebuild'],['watch','sub.watch'],['codex','sub.codex'],
    ['people','sub.people'],['scenes','sub.scenes'],['music','sub.music'],
    ['quiz','sub.quiz'],['analysis','sub.analysis'],['symbols','sub.symbols'],
    ['pilgrimage','sub.pilgrimage'],['anno','sub.anno'],['manga','sub.manga'],['impact','sub.impact'],
    ['behind','sub.behind'],['sources','sub.sources']];
  var TYPEKEYS={content:'rp.tContent',trans:'rp.tTrans',link:'rp.tLink',other:'rp.tOther'};
  var KEY='eva-reports-v1', saved=[];
  try{ var raw=localStorage.getItem(KEY); if(raw) saved=JSON.parse(raw)||[]; }catch(e){ saved=[]; }
  if(!Array.isArray(saved)) saved=[];
  function persist(){ try{ localStorage.setItem(KEY,JSON.stringify(saved)); }catch(e){} }

  function fillPages(keep){
    var cur=keep||pageSel.value||window.__evaView||'home';
    pageSel.innerHTML='';
    PAGEKEYS.forEach(function(p){
      var o=document.createElement('option');
      o.value=p[0]; o.textContent=t(p[1]);
      pageSel.appendChild(o);
    });
    pageSel.value=cur;
    if(pageSel.value!==cur) pageSel.value='home';
  }
  function pageName(v){
    for(var i=0;i<PAGEKEYS.length;i++) if(PAGEKEYS[i][0]===v) return t(PAGEKEYS[i][1]);
    return v;
  }
  function renderList(){
    listEl.innerHTML='';
    if(!saved.length){
      var p=document.createElement('p');
      p.style.color='var(--mut)'; p.style.margin='0';
      p.textContent=t('rp.listEmpty');
      listEl.appendChild(p);
      return;
    }
    saved.forEach(function(r,idx){
      var card=document.createElement('div'); card.className='rpitem';
      var meta=document.createElement('p'); meta.className='rpmeta';
      meta.textContent=t(TYPEKEYS[r.type]||'rp.tOther')+' // '+pageName(r.page)+' // '+(r.date||'');
      card.appendChild(meta);
      if(r.quote){ var q=document.createElement('p'); q.textContent='「'+r.quote+'」'; card.appendChild(q); }
      if(r.detail){ var d=document.createElement('p'); d.textContent=r.detail; card.appendChild(d); }
      var del=document.createElement('button'); del.type='button';
      del.textContent=t('rp.delete');
      del.addEventListener('click',function(){
        saved.splice(idx,1); persist(); renderList();
      });
      card.appendChild(del);
      listEl.appendChild(card);
    });
  }
  function buildReport(){
    var quote=quoteEl.value.trim(), detail=detailEl.value.trim();
    if(!quote&&!detail){ statusEl.textContent=t('rp.needDetail'); return null; }
    var now=new Date();
    var date=now.getFullYear()+'-'+('0'+(now.getMonth()+1)).slice(-2)+'-'+('0'+now.getDate()).slice(-2);
    var lines=[t('rp.subject'),
      t('rp.fType')+'：'+t(TYPEKEYS[rpType]),
      t('rp.fPage')+'：'+pageName(pageSel.value),
      t('rp.fLang')+'：'+t('rp.langName')];
    if(quote) lines.push(t('rp.fQuote')+'：「'+quote+'」');
    if(detail) lines.push(t('rp.fDetail')+'：'+detail);
    lines.push(t('rp.fDate')+'：'+date);
    return {text:lines.join('\n'),quote:quote,detail:detail,date:date};
  }
  function openReport(){
    lastFocus=document.activeElement;
    var sel='';
    try{ sel=String(window.getSelection()||'').trim(); }catch(e){}
    if(sel) quoteEl.value=sel.slice(0,600);
    fillPages(window.__evaView||'home');
    statusEl.textContent='';
    renderList();
    modal.hidden=false;
    document.body.style.overflow='hidden';
    setTimeout(function(){ detailEl.focus(); },60);
  }
  function closeReport(){
    modal.hidden=true;
    document.body.style.overflow='';
    if(lastFocus&&lastFocus.focus) lastFocus.focus();
  }
  var toolbarBtn=document.getElementById('rpToolbar');
  if(toolbarBtn) toolbarBtn.addEventListener('click',openReport);
  document.querySelectorAll('[data-report-open]').forEach(function(b){
    b.addEventListener('click',openReport);
  });
  document.getElementById('rpClose').addEventListener('click',closeReport);
  modal.addEventListener('click',function(e){ if(e.target===modal) closeReport(); });
  document.addEventListener('keydown',function(e){
    if(!modal.hidden&&e.key==='Escape') closeReport();
  });
  document.querySelectorAll('.seg button[data-rptype]').forEach(function(b){
    b.addEventListener('click',function(){
      rpType=b.getAttribute('data-rptype');
      document.querySelectorAll('.seg button[data-rptype]').forEach(function(x){
        x.setAttribute('aria-selected',x===b?'true':'false');
      });
    });
  });
  document.getElementById('rpCopy').addEventListener('click',function(){
    var r=buildReport(); if(!r) return;
    function done(){ statusEl.textContent=t('rp.copied'); }
    function fail(){ statusEl.textContent=t('rp.copyFail'); }
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(r.text).then(done,function(){
        var ta=document.createElement('textarea');
        ta.value=r.text; ta.style.position='fixed'; ta.style.opacity='0';
        document.body.appendChild(ta); ta.select();
        try{ document.execCommand('copy')?done():fail(); }catch(e){ fail(); }
        document.body.removeChild(ta);
      });
    }else fail();
  });
  document.getElementById('rpGithub').addEventListener('click',function(){
    var r=buildReport(); if(!r) return;
    var title=t('rp.subject')+' '+t(TYPEKEYS[rpType])+'｜'+pageName(pageSel.value);
    var body=r.text;
    if(body.length>5500) body=body.slice(0,5500)+'\n'+t('rp.ghTrunc');
    var url='https://github.com/ame1973/eva-archive/issues/new?title='+
      encodeURIComponent(title)+'&body='+encodeURIComponent(body);
    var a=document.createElement('a');
    a.href=url; a.target='_blank'; a.rel='noopener';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    statusEl.textContent=t('rp.ghOpened');
  });
  document.getElementById('rpSave').addEventListener('click',function(){
    var r=buildReport(); if(!r) return;
    saved.unshift({type:rpType,page:pageSel.value,quote:r.quote,detail:r.detail,date:r.date});
    persist(); renderList();
    statusEl.textContent=t('rp.saved');
  });

  /* 語言切換：重填頁面選項與本機清單標籤 */
  var prevOnLang=window.__evaOnLang;
  window.__evaOnLang=function(){
    if(prevOnLang) prevOnLang();
    fillPages();
    renderList();
  };
  fillPages(window.__evaView||'home');
  renderList();
})();
