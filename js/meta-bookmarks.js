/* Per-view title/meta updates and on-device bookmarks. Data: data/page-meta.js */
/* ===== 分享卡 / SEO：每個分頁專屬標題、描述、預覽圖（跟語言切換）＋ 收藏書籤 ===== */
(function(){
  var LANGS=['zh-Hant','yue','zh-Hans','en','ja','ko','es','fr'];
  var LOCALES=['zh_HK','yue_HK','zh_CN','en_US','ja_JP','ko_KR','es_ES','fr_FR'];
  function li(){ var i=LANGS.indexOf(window.EVA_LANG); return i<0?0:i; }
  function t(k,v){ return window.EVA_T?window.EVA_T(k,v):k; }

  /* 每個分頁：[繁, 粵, 简, EN, 日] 標題名 + 描述 + 分享圖 */
  var META=window.EVA_PAGE_META;
  function setMeta(sel,attr,val){ var el=document.querySelector(sel); if(el) el.setAttribute(attr,val); }
  function metaUpdate(view){
    var m=META[view]||META.home, i=li();
    var site=t('ui.title');
    var title=m.name?m.name[i]+(i===3?' | ':'｜')+site:site;
    var desc=m.desc[i];
    document.title=title;
    setMeta('meta[name="description"]','content',desc);
    setMeta('meta[property="og:title"]','content',title);
    setMeta('meta[property="og:description"]','content',desc);
    setMeta('meta[property="og:image"]','content',m.img);
    setMeta('meta[property="og:locale"]','content',LOCALES[i]);
    setMeta('meta[name="twitter:title"]','content',title);
    setMeta('meta[name="twitter:description"]','content',desc);
    setMeta('meta[name="twitter:image"]','content',m.img);
  }
  window.__evaMeta=metaUpdate;

  /* ---------- 收藏書籤 ---------- */
  var KEY='eva-bookmarks-v1', saved=[];
  try{ var raw=localStorage.getItem(KEY); if(raw) saved=JSON.parse(raw)||[]; }catch(e){ saved=[]; }
  if(!Array.isArray(saved)) saved=[];
  function persist(){ try{ localStorage.setItem(KEY,JSON.stringify(saved)); }catch(e){} }
  function isSaved(id){ return saved.indexOf(id)>=0; }

  /* 收集可收藏項目：人物 8 / 名場面 16 / 集數 26 */
  var items={}; /* id -> {kind, el, panelId} */
  document.querySelectorAll('#view-people .subpanel[id^="p-"]').forEach(function(panel){
    var person=panel.querySelector('.person'); if(!person) return;
    items['person:'+panel.id.slice(2)]={kind:'people',el:person,panelId:panel.id};
  });
  document.querySelectorAll('#scenegrid .scene').forEach(function(card,idx){
    var cb=card.querySelector('[data-copykey]');
    var key=cb?cb.getAttribute('data-copykey').replace(/\.copy$/,''):'sc'+(idx+1);
    items['scene:'+key]={kind:'scenes',el:card};
  });
  document.querySelectorAll('#eplist details.ep').forEach(function(ep,idx){
    var no=ep.querySelector('summary [data-i18n$=".no"]');
    var key=no?no.getAttribute('data-i18n').replace(/\.no$/,''):'ep'+(idx+1);
    items['ep:'+key]={kind:'episodes',el:ep};
  });

  function clean(s){ return (s||'').replace(/\s+/g,' ').trim(); }
  function info(id){
    var it=items[id]; if(!it) return null;
    var img=it.el.querySelector('img'), title='', sub='';
    if(it.kind==='people'){
      var h=it.el.querySelector('h3'); title=h?clean(h.textContent):id;
      var r=it.el.querySelector('.role'); sub=r?clean(r.textContent):'';
    }else if(it.kind==='scenes'){
      var bq=it.el.querySelector('blockquote'); title=bq?clean(bq.textContent):id;
      var src=it.el.querySelector('.src'); sub=src?clean(src.textContent):'';
    }else{
      var tt=it.el.querySelector('summary .t'), nn=it.el.querySelector('summary .no span');
      var noTxt=nn&&nn.childNodes[0]?clean(nn.childNodes[0].textContent):'';
      title=(noTxt?noTxt+' ':'')+(tt?clean(tt.textContent):id);
      var cap=it.el.querySelector('figcaption'); sub=cap?clean(cap.textContent):'';
    }
    return {id:id,kind:it.kind,title:title,sub:sub,
            img:img?img.getAttribute('src'):null,alt:img?(img.getAttribute('alt')||title):title};
  }

  /* 注入收藏按鈕 */
  var bmBtns=[];
  Object.keys(items).forEach(function(id){
    var it=items[id];
    var b=document.createElement('button');
    b.type='button'; b.className='bmbtn'; b.setAttribute('data-bmid',id);
    b.innerHTML='<span class="star" aria-hidden="true">☆</span><span class="bmtx"></span>';
    b.addEventListener('click',function(e){
      e.preventDefault(); e.stopPropagation();
      if(isSaved(id)) saved=saved.filter(function(x){return x!==id;});
      else saved.push(id);
      persist(); refresh();
    });
    if(it.kind==='people'){
      var h=it.el.querySelector('h3');
      if(h&&h.parentNode) h.parentNode.insertBefore(b,h.nextSibling);
      else it.el.appendChild(b);
    }else if(it.kind==='scenes'){
      var copy=it.el.querySelector('.copybtn');
      if(copy&&copy.parentNode){
        var row=document.createElement('div'); row.className='bmrow';
        copy.parentNode.insertBefore(row,copy);
        row.appendChild(copy); row.appendChild(b);
      }else it.el.appendChild(b);
    }else{
      var sum=it.el.querySelector('summary'), chev=sum?sum.querySelector('.chev'):null;
      if(sum) sum.insertBefore(b,chev||null);
    }
    bmBtns.push(b);
  });

  var CONFIRM=['再點一次確認清除','再撳一次確認清除','再点一次确认清除','Tap again to confirm','もう一度押して確認','한 번 더 눌러 확인','Toca de nuevo para confirmar','Appuyez à nouveau pour confirmer'];
  var clearArmed=false, clearTimer=null;

  function gotoItem(id){
    var it=items[id]; if(!it||!window.__evaShow) return;
    if(it.kind==='people') window.__evaShow('people',it.panelId,true);
    else if(it.kind==='scenes'){
      window.__evaShow('scenes',null,true);
      var pa=document.querySelector('[data-personfilter="all"]'); if(pa) pa.click();
      var aa=document.querySelector('[data-arcfilter="all"]'); if(aa) aa.click();
    }else{
      window.__evaShow('episodes',null,true);
      var fa=document.querySelector('[data-epfilter="all"]'); if(fa) fa.click();
      it.el.open=true;
    }
    var target=it.kind==='people'?document.getElementById(it.panelId):it.el;
    setTimeout(function(){
      if(!target) return;
      var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({block:'start',behavior:reduced?'auto':'smooth'});
      target.classList.remove('bm-flash'); void target.offsetWidth;
      target.classList.add('bm-flash');
      setTimeout(function(){ target.classList.remove('bm-flash'); },1800);
    },80);
  }

  function renderList(){
    var wrap=document.getElementById('bmList'); if(!wrap) return;
    wrap.innerHTML='';
    var valid=saved.filter(function(id){ return !!items[id]; });
    var cnt=document.getElementById('bmCount');
    if(cnt) cnt.textContent=valid.length?t('bm.count',{n:valid.length}):'';
    var clearBtn=document.getElementById('bmClear');
    if(clearBtn){
      clearBtn.hidden=!valid.length;
      if(!clearArmed) clearBtn.querySelector('span').textContent=t('bm.clear');
    }
    if(!valid.length){
      var empty=document.createElement('div'); empty.className='bmempty';
      var star=document.createElement('span'); star.className='star'; star.setAttribute('aria-hidden','true'); star.textContent='☆';
      var p1=document.createElement('p'); p1.style.margin='0 0 4px';
      var strong=document.createElement('strong'); strong.textContent=t('bm.empty'); p1.appendChild(strong);
      var p2=document.createElement('p'); p2.style.margin='0'; p2.textContent=t('bm.emptyHint');
      empty.appendChild(star); empty.appendChild(p1); empty.appendChild(p2);
      wrap.appendChild(empty);
      return;
    }
    ['people','scenes','episodes'].forEach(function(kind){
      var group=valid.filter(function(id){ return items[id].kind===kind; });
      if(!group.length) return;
      var gh=document.createElement('p'); gh.className='bmgroup';
      gh.textContent='// '+t('bm.'+kind)+' ('+group.length+')';
      wrap.appendChild(gh);
      var list=document.createElement('div'); list.className='bmlist';
      group.forEach(function(id){
        var d=info(id); if(!d) return;
        var card=document.createElement('article'); card.className='bmitem';
        if(d.img){
          var im=document.createElement('img');
          im.src=d.img; im.alt=d.alt; im.loading='lazy'; im.decoding='async';
          card.appendChild(im);
        }
        var tx=document.createElement('div'); tx.className='tx';
        var k=document.createElement('p'); k.className='kind'; k.textContent=t('bm.'+kind);
        var h=document.createElement('h3'); h.textContent=d.title;
        var sub=document.createElement('p'); sub.className='sub'; sub.textContent=d.sub;
        var acts=document.createElement('div'); acts.className='acts';
        var go=document.createElement('button'); go.type='button'; go.textContent=t('bm.goto');
        go.setAttribute('aria-label',t('bm.goto')+' '+d.title);
        go.addEventListener('click',function(){ gotoItem(id); });
        var rm=document.createElement('button'); rm.type='button'; rm.className='rm'; rm.textContent='★ '+t('bm.remove');
        rm.setAttribute('aria-label',t('bm.removeLabel',{title:d.title}));
        rm.addEventListener('click',function(){
          saved=saved.filter(function(x){return x!==id;}); persist(); refresh();
        });
        acts.appendChild(go); acts.appendChild(rm);
        tx.appendChild(k); tx.appendChild(h); tx.appendChild(sub); tx.appendChild(acts);
        card.appendChild(tx);
        list.appendChild(card);
      });
      wrap.appendChild(list);
    });
  }

  function refresh(){
    bmBtns.forEach(function(b){
      var id=b.getAttribute('data-bmid'), on=isSaved(id), d=info(id);
      b.setAttribute('aria-pressed',on?'true':'false');
      b.querySelector('.star').textContent=on?'★':'☆';
      b.querySelector('.bmtx').textContent=on?t('bm.saved'):t('bm.add');
      b.setAttribute('aria-label',t(on?'bm.removeLabel':'bm.addLabel',{title:d?d.title:id}));
    });
    var n=saved.filter(function(id){ return !!items[id]; }).length;
    var badge=document.getElementById('bmBadge');
    if(badge){ badge.hidden=n===0; badge.textContent=n; }
    renderList();
  }

  var toolbarBtn=document.getElementById('bmToolbar');
  if(toolbarBtn) toolbarBtn.addEventListener('click',function(){
    if(window.__evaShow) window.__evaShow('bookmarks',null,true);
  });
  var clearBtn=document.getElementById('bmClear');
  if(clearBtn) clearBtn.addEventListener('click',function(){
    if(!clearArmed){
      clearArmed=true;
      clearBtn.querySelector('span').textContent=CONFIRM[li()];
      clearTimer=setTimeout(function(){ clearArmed=false; renderList(); },3000);
      return;
    }
    clearTimeout(clearTimer); clearArmed=false;
    saved=[]; persist(); refresh();
  });

  /* 語言切換：更新標題/meta + 收藏按鈕同列表 */
  var prevOnLang=window.__evaOnLang;
  window.__evaOnLang=function(){
    if(prevOnLang) prevOnLang();
    metaUpdate(window.__evaView||'home');
    refresh();
  };

  /* 初始：按 hash 定標題/meta，渲染收藏 */
  var h=(location.hash||'').replace('#','').split('/')[0];
  metaUpdate(META[h]?h:(window.__evaView||'home'));
  refresh();
})();
