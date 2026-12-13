/*
 * EVA Archive main application logic.
 * Navigation, filters, spoiler toggle, search, relationship graph,
 * quiz, font size, random scene, lightbox, back-to-top, language redraw.
 * Data: data/navigation.js, data/quiz.js, data/i18n/*.js
 */
/* 主頁最新消息：複製最新消息頁首 4 張完整卡片（統一列表按日期排序），與二級頁同步 */
(function(){
  var grid=document.getElementById('homeNewsGrid');
  var src=document.querySelectorAll('#view-news .newscard');
  if(!grid||!src.length) return;
  for(var i=0;i<Math.min(4,src.length);i++){
    var c=src[i].cloneNode(true);
    c.removeAttribute('data-newscat'); c.removeAttribute('data-region'); c.removeAttribute('data-search');
    c.hidden=false;
    grid.appendChild(c);
  }
})();
(function(){
  var t=window.EVA_T;
  var views=window.EVA_VIEWS;
  var GROUPS=window.EVA_GROUPS;
  var GROUP_LABEL=window.EVA_GROUP_LABEL;
  var QUIZ=window.EVA_QUIZ;
  
  /* 主分類 -> sub nav：入口再多都收得埋 */
  
  
  var groupOf={},lastInGroup={};
  Object.keys(GROUPS).forEach(function(g){
    lastInGroup[g]=GROUPS[g][0][0];
    GROUPS[g].forEach(function(it){ groupOf[it[0]]=g; });
  });
  var navBtns=document.querySelectorAll('nav.mainnav .row button[data-group]');
  var subnav=document.getElementById('subnav');
  var crumb=document.getElementById('crumb');
  function renderSubnav(name){
    var g=groupOf[name]||'home',items=GROUPS[g];
    subnav.setAttribute('aria-label',t('ui.subNav'));
    subnav.innerHTML='';
    var activeBtn=null;
    items.forEach(function(it){
      var b=document.createElement('button');
      b.setAttribute('role','tab');
      var on=it[0]===name;
      b.setAttribute('aria-selected',on?'true':'false');
      if(on){ b.setAttribute('aria-current','page'); activeBtn=b; }
      b.textContent=t(it[1]);
      b.addEventListener('click',function(){ showView(it[0],null,true); });
      subnav.appendChild(b);
    });
    /* 麵包屑：首頁 › 主分類 › 目前頁（› 子頁），上層可點返回；首頁本身不顯示 */
    if(crumb){
      if(name==='home'){ crumb.textContent=''; crumb.hidden=true; }
      else{
        crumb.hidden=false;
        var cur=items.filter(function(it){return it[0]===name;})[0];
        crumb.innerHTML='';
        function crumbBtn(label,target){
          var b=document.createElement('button'); b.type='button'; b.textContent=label;
          b.addEventListener('click',function(){ showView(target,null,true); });
          return b;
        }
        function crumbSep(){
          var sep=document.createElement('span'); sep.className='sep'; sep.textContent='›';
          sep.setAttribute('aria-hidden','true'); return sep;
        }
        crumb.appendChild(crumbBtn(t('sub.home'),'home'));
        crumb.appendChild(crumbSep());
        crumb.appendChild(crumbBtn(t(GROUP_LABEL[g]),GROUPS[g][0][0]));
        crumb.appendChild(crumbSep());
        var subBtn=currentSub?document.querySelector('.seg button[data-target="'+currentSub+'"]'):null;
        if(subBtn){
          crumb.appendChild(crumbBtn(cur?t(cur[1]):'',name));
          crumb.appendChild(crumbSep());
          var sspan=document.createElement('span'); sspan.className='sub';
          sspan.setAttribute('aria-current','page');
          sspan.textContent=subBtn.textContent.replace(/\s+/g,' ').trim();
          crumb.appendChild(sspan);
        }else{
          var cspan=document.createElement('span'); cspan.className='cur';
          cspan.setAttribute('aria-current','page');
          cspan.textContent=cur?t(cur[1]):'';
          crumb.appendChild(cspan);
        }
      }
    }
    if(activeBtn&&subnav.scrollWidth>subnav.clientWidth){
      var target=activeBtn.offsetLeft-(subnav.clientWidth-activeBtn.offsetWidth)/2;
      subnav.scrollLeft=Math.max(0,target);
    }
  }

  function activateSub(targetId){
    var panel=document.getElementById(targetId);
    if(!panel) return;
    var btn=document.querySelector('.seg button[data-target="'+targetId+'"]');
    if(!btn) return;
    var group=btn.getAttribute('data-group');
    document.querySelectorAll('.seg button[data-group="'+group+'"]').forEach(function(b){
      var on=b===btn;
      b.setAttribute('aria-selected',on?'true':'false');
      var pp=document.getElementById(b.getAttribute('data-target'));
      if(pp) pp.hidden=!on;
    });
  }

  var currentView='home',currentSub=null,scrollPos={};
  document.querySelectorAll('[data-official-jump]').forEach(function(b){
    b.addEventListener('click',function(){
      var el=document.getElementById(b.getAttribute('data-official-jump'));
      if(el) el.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
    });
  });
  function scrollInstant(y){
    var de=document.documentElement,prev=de.style.scrollBehavior;
    de.style.scrollBehavior='auto';
    window.scrollTo(0,y);
    de.style.scrollBehavior=prev;
  }
  function showView(name,sub,updateHash,keepScroll){
    if(name==='timeline'){ name='behind'; sub=sub||'behind-timeline'; }
    if(views.indexOf(name)<0) name='home';
    var prevView=currentView;
    if(prevView&&prevView!==name) scrollPos[prevView]=window.scrollY;
    views.forEach(function(v){
      document.getElementById('view-'+v).hidden = v!==name;
    });
    lastInGroup[groupOf[name]]=name;
    currentSub=sub||null;
    navBtns.forEach(function(b){
      b.setAttribute('aria-selected', b.getAttribute('data-group')===groupOf[name] ? 'true':'false');
    });
    renderSubnav(name);
    if(sub) activateSub(sub);
    currentView=name;
    window.__evaView=name;
    if(window.__evaMeta) window.__evaMeta(name);
    if(!keepScroll){
      if(sub||prevView===name){ scrollPos[name]=0; scrollInstant(0); }
      else if(scrollPos[name]!=null) scrollInstant(scrollPos[name]);
      else scrollInstant(0);
    }
    if(updateHash){
      var h='#'+name+(sub?'/'+sub:'');
      /* pushState：瀏覽器返回鍵可沿路徑逐頁返回 */
      if(location.hash!==h) history.pushState(null,'',h);
    }
  }

  window.__evaShow=showView;
  navBtns.forEach(function(b){
    b.addEventListener('click',function(){
      var g=b.getAttribute('data-group');
      /* 主分類永遠去該組第一頁；已在該組則回到頁頂，行為可預期 */
      if(groupOf[currentView]===g){ scrollPos[currentView]=0; scrollInstant(0); }
      else showView(GROUPS[g][0][0],null,true);
    });
  });
  document.querySelectorAll('[data-goto]').forEach(function(el){
    el.addEventListener('click',function(){
      showView(el.getAttribute('data-goto'),el.getAttribute('data-sub'),true);
      var cxgo=el.getAttribute('data-cxgo');
      if(cxgo){
        var fb=document.querySelector('.seg button[data-cxfilter="'+cxgo+'"]');
        if(fb) fb.click();
      }
    });
  });
  document.querySelectorAll('.seg button[data-target]').forEach(function(b){
    b.addEventListener('click',function(){
      activateSub(b.getAttribute('data-target'));
      currentSub=b.getAttribute('data-target');
      renderSubnav(currentView);
      var viewEl=b.closest('.view');
      if(viewEl){
        var h='#'+viewEl.id.replace('view-','')+'/'+b.getAttribute('data-target');
        if(location.hash!==h) history.pushState(null,'',h);
      }
    });
  });

  /* 篩選器：時間線 / 逐集 / 圖鑑 */
  function wireFilter(attr,itemSel,matchFn){
    var btns=document.querySelectorAll('.seg button['+attr+']');
    btns.forEach(function(b){
      b.addEventListener('click',function(){
        btns.forEach(function(x){x.setAttribute('aria-selected','false')});
        b.setAttribute('aria-selected','true');
        var f=b.getAttribute(attr);
        document.querySelectorAll(itemSel).forEach(function(it){
          it.classList.toggle('hide', !matchFn(it,f));
        });
      });
    });
  }
  wireFilter('data-filter','#tl article',function(it,f){return f==='all'||it.getAttribute('data-cat')===f;});
  wireFilter('data-epfilter','#eplist details.ep',function(it,f){return f==='all'||it.getAttribute('data-arc')===f;});
  wireFilter('data-cxfilter','#codexgrid .cx',function(it,f){return f==='all'||it.getAttribute('data-kind')===f;});
  wireFilter('data-mfilter','#musiclist .track',function(it,f){return f==='all'||it.getAttribute('data-era')===f;});

  /* 名場面雙重篩選：人物 × 集數 */
  var scenePerson='all',sceneArc='all';
  function applySceneFilter(){
    var n=0;
    document.querySelectorAll('#scenegrid .scene').forEach(function(card){
      var okP=scenePerson==='all'||(card.getAttribute('data-person')||'').split(' ').indexOf(scenePerson)>=0;
      var okA=sceneArc==='all'||card.getAttribute('data-arc')===sceneArc;
      card.classList.toggle('hide',!(okP&&okA));
      if(okP&&okA) n++;
    });
    var c=document.getElementById('scenecount');
    if(c) c.textContent=n===0?t('ui.sceneNone'):t('ui.sceneCount',{n:n});
  }
  document.querySelectorAll('.seg button[data-personfilter]').forEach(function(b){
    b.addEventListener('click',function(){
      document.querySelectorAll('.seg button[data-personfilter]').forEach(function(x){x.setAttribute('aria-selected','false')});
      b.setAttribute('aria-selected','true');
      scenePerson=b.getAttribute('data-personfilter');
      applySceneFilter();
    });
  });
  document.querySelectorAll('.seg button[data-arcfilter]').forEach(function(b){
    b.addEventListener('click',function(){
      document.querySelectorAll('.seg button[data-arcfilter]').forEach(function(x){x.setAttribute('aria-selected','false')});
      b.setAttribute('aria-selected','true');
      sceneArc=b.getAttribute('data-arcfilter');
      applySceneFilter();
    });
  });
  applySceneFilter();

  /* 複製台詞／歌單 */
  document.querySelectorAll('button[data-copy]').forEach(function(b){
    b.addEventListener('click',function(){
      var text=b.getAttribute('data-copy');
      var orig=b.innerHTML;
      function done(){ b.textContent=t('ui.copied'); setTimeout(function(){b.innerHTML=orig;},1600); }
      if(navigator.clipboard&&navigator.clipboard.writeText){
        navigator.clipboard.writeText(text).then(done,function(){ fallback(); });
      }else fallback();
      function fallback(){
        var ta=document.createElement('textarea');
        ta.value=text; ta.style.position='fixed'; ta.style.opacity='0';
        document.body.appendChild(ta); ta.select();
        try{ document.execCommand('copy'); done(); }catch(e){ b.textContent=t('ui.copyFail'); }
        document.body.removeChild(ta);
      }
    });
  });

  /* 章節／逐集摺疊：同組只開一個 */
  document.querySelectorAll('details.chapter,details.ep').forEach(function(d){
    d.addEventListener('toggle',function(){
      if(!d.open) return;
      var scope=d.closest('.subpanel')||d.closest('#eplist');
      if(!scope) return;
      scope.querySelectorAll('details').forEach(function(o){ if(o!==d) o.open=false; });
    });
  });

  /* 逐集 -> 圖鑑跳轉 */
  document.querySelectorAll('button[data-codex]').forEach(function(b){
    b.addEventListener('click',function(){
      var card=document.getElementById(b.getAttribute('data-codex'));
      showView('codex',null,true,true);
      document.querySelectorAll('#codexgrid .cx').forEach(function(c){c.classList.remove('hide')});
      document.querySelectorAll('.seg button[data-cxfilter]').forEach(function(x){
        x.setAttribute('aria-selected', x.getAttribute('data-cxfilter')==='all'?'true':'false');
      });
      if(card){ card.scrollIntoView({block:'center'}); flash(card); }
    });
  });

  function flash(el){
    el.classList.add('flash');
    setTimeout(function(){ el.classList.remove('flash'); },1800);
  }

  /* ---------- 劇透開關 ----------
     遮罩：結局、死亡、伏筆揭曉、真相、後期劇情；
     不遮：基本設定、角色表面介紹、集數／章節標題、非劇透內容。
     以 data-i18n key 判定，與語言無關，八語一致。 */
  document.querySelectorAll('details.chapter .body, #tl article p, #a-endings table, #a-themes .card p, .term > p, #view-manga table')
    .forEach(function(el){ el.classList.add('spoil'); });
  /* 人物：核心傷口／作用、關係網、關鍵抉擇、版本差異遮罩；表面介紹不遮 */
  var SPOIL_DT={'pp.dtWound':1,'pp.dtCore':1,'pp.dtRel':1,'pp.dtChoice':1,'pp.dtVer':1};
  document.querySelectorAll('.person dt').forEach(function(dt){
    var span=dt.querySelector('[data-i18n]');
    if(span&&SPOIL_DT[span.getAttribute('data-i18n')]){
      var dd=dt.nextElementSibling;
      if(dd) dd.classList.add('spoil');
    }
  });
  /* 選擇性遮罩：含結局／死亡／真相／後期劇情的段落（key 清單） */
  var SPOIL_KEYS={};
  [
    /* 首頁：輪迴解讀、結局圖注、薰身份圖注（收錄範圍屬基本資訊，不遮罩） */
    'home.vLoopP','home.vLoopCap','home.vTvCap','home.vReCap','home.galKaworu',
    /* 逐集：第 14–26 話簡介與圖注（後期劇情）；標題不遮，第 1–13 話簡介不遮 */
    'ep14.main','ep14.cap','ep15.main','ep15.cap','ep16.main','ep16.cap','ep17.main','ep17.cap',
    'ep18.main','ep18.cap','ep19.main','ep19.cap','ep20.main','ep20.cap','ep21.main','ep21.cap',
    'ep22.main','ep22.cap','ep23.main','ep23.cap','ep24.main','ep24.cap','ep25.main','ep25.cap',
    'ep26.main','ep26.cap','ep.gal4',
    /* 圖鑑：含真相／結局的簡介（基本使徒、機體、組織、地點介紹不遮） */
    'cx.lead','cx.bardiel.desc','cx.arael.desc','cx.armisael.desc','cx.tabris.desc','cx.lilith.desc',
    'cx.unit01.desc','cx.unit02.desc','cx.unit03.desc','cx.mp.desc','cx.mark06.desc','cx.unit13.desc',
    'cx.seele.desc','cx.wille.desc','cx.terminal.desc','cx.lcl.desc','cx.village.desc',
    /* 人物：揭示身份的角色行與一句話；配角速覽正文 */
    'pp.rei.role','pp.kaworu.role','pp.yui.role','pp.misato.role',
    'pp.rei.one','pp.kaworu.one','pp.yui.one',
    'sup.ritsuko.body','sup.kaji.body','sup.fuyutsuki.body','sup.toji.body','sup.kensuke.body','sup.keel.body',
    /* 漫畫：死亡改動、結局一句話、結局圖注（對照表已整表遮罩） */
    'mg.007','mg.013','mg.gal2','mg.gal4',
    /* 幕後：結局語氣、真相段落、死亡場面（製作背景不遮） */
    'bh.004','bh.017','bh.042','bh.046','bh.058',
    /* 解析：深度重溫路線（詞彙定義與主題、結局表已遮罩） */
    'an.092','an.093','an.094','an.095','an.096','an.097'
  ].forEach(function(k){ SPOIL_KEYS[k]=1; });
  document.querySelectorAll('[data-i18n]').forEach(function(el){
    if(!SPOIL_KEYS[el.getAttribute('data-i18n')]) return;
    var block=el.closest('p,li,figcaption,dd,td');
    (block||el).classList.add('spoil');
  });
  var spoilBtn=document.getElementById('spoilToggle');
  var spoilLabel=document.getElementById('spoilLabel');
  var spoilTag=document.getElementById('spoilTag');
  spoilBtn.addEventListener('click',function(){
    var show=spoilBtn.getAttribute('aria-pressed')!=='true';
    spoilBtn.setAttribute('aria-pressed',show?'true':'false');
    document.body.classList.toggle('hide-spoil',!show);
    spoilLabel.textContent=show?t('ui.spoilerOn'):t('ui.spoilerOff');
    if(spoilTag) spoilTag.textContent=show?t('ui.spoilerAll'):t('ui.spoilerHidden');
    if(searchInput.value.trim()) searchInput.dispatchEvent(new Event('input'));
    if(show) document.querySelectorAll('.spoil.revealed').forEach(function(e){e.classList.remove('revealed')});
  });
  document.addEventListener('click',function(e){
    if(!document.body.classList.contains('hide-spoil')) return;
    var s=e.target.closest?e.target.closest('.spoil:not(.revealed)'):null;
    if(s){ s.classList.add('revealed'); e.preventDefault(); e.stopPropagation(); }
  },true);

  /* ---------- 搜尋 ---------- */
  var index=[];
  function addIndex(el,title,cat){
    if(!el||index.some(function(x){return x.el===el})) return;
    index.push({el:el,title:title,cat:cat,text:(el.textContent+' '+(el.getAttribute('data-search')||'')).replace(/\s+/g,' ')});
  }
  var CATKEY={'劇情分章':'cat.story','逐集導讀':'cat.episodes','邊度睇':'cat.watch','使徒圖鑑':'cat.angelCodex','機體圖鑑':'cat.evaCodex','組織圖鑑':'cat.orgCodex','地點圖鑑':'cat.placeCodex','人物解析':'cat.people','配角速覽':'cat.supporting','名場面':'cat.scenes','音樂':'cat.music','冷知識':'cat.trivia','聲優':'cat.voice','製作人員':'cat.staff','版本差異':'cat.versions','時間線':'cat.timeline','世界觀詞彙':'cat.world','主題解析':'cat.themes','漫畫・外傳':'cat.manga','來源':'cat.sources'};
  document.querySelectorAll('[data-search]').forEach(function(el){
    var parts=el.getAttribute('data-search').split('|');
    addIndex(el,parts[0],parts[1]||'');
  });
  document.querySelectorAll('details.chapter').forEach(function(el){
    var t=el.querySelector('summary .t'),s=el.querySelector('summary .sub');
    addIndex(el,(s?s.textContent+' ':'')+(t?t.textContent:''),'cat.story');
  });
  document.querySelectorAll('.subpanel[id^="p-"]').forEach(function(el){
    var h=el.querySelector('h3'); addIndex(el,h?h.textContent:'','cat.people');
  });
  document.querySelectorAll('.term').forEach(function(el){
    var h=el.querySelector('h3'); addIndex(el,h?h.textContent:'','cat.world');
  });
  document.querySelectorAll('#tl article').forEach(function(el){
    var h=el.querySelector('h3'); addIndex(el,h?h.textContent:'','cat.timeline');
  });
  document.querySelectorAll('#a-themes .card').forEach(function(el){
    var h=el.querySelector('h3'); addIndex(el,h?h.textContent:'','cat.themes');
  });
  document.querySelectorAll('#view-people .grid .card').forEach(function(el){
    var h=el.querySelector('h3'); addIndex(el,h?h.textContent:'','cat.supporting');
  });

  var searchInput=document.getElementById('search');
  var results=document.getElementById('results');
  function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  function jumpTo(item){
    var el=item.el;
    var viewEl=el.closest('.view');
    var subEl=el.closest('.subpanel');
    showView(viewEl?viewEl.id.replace('view-',''):'home', subEl?subEl.id:null, true, true);
    el.classList.remove('hide');
    var det=el.tagName==='DETAILS'?el:el.closest('details');
    if(det) det.open=true;
    results.hidden=true;
    setTimeout(function(){ el.scrollIntoView({block:'center'}); flash(el); },60);
  }
  searchInput.addEventListener('input',function(){
    var q=searchInput.value.trim();
    if(q.length<1){ results.hidden=true; results.innerHTML=''; return; }
    var hits=index.filter(function(x){ return x.text.indexOf(q)>=0; }).slice(0,12);
    if(!hits.length){
      results.innerHTML='<div class="none">'+esc(t('ui.searchNone',{q:q}))+'</div>';
    }else{
      results.innerHTML='';
      hits.forEach(function(h){
        var i=h.text.indexOf(q);
        var snip=h.text.slice(Math.max(0,i-24),i+64);
        var btn=document.createElement('button');
        btn.innerHTML='<span class="cat">'+esc(CATKEY[h.cat]?t(CATKEY[h.cat]):(h.cat.indexOf('cat.')===0?t(h.cat):h.cat))+'</span> '+esc(h.title)+
          '<span class="snip'+(document.body.classList.contains('hide-spoil')?' spoil':'')+'">…'+esc(snip)+'…</span>';
        btn.addEventListener('click',function(){ jumpTo(h); });
        results.appendChild(btn);
      });
    }
    results.hidden=false;
  });
  document.addEventListener('click',function(e){
    if(!e.target.closest('.toolbar')) results.hidden=true;
  });
  searchInput.addEventListener('keydown',function(e){
    if(e.key==='Escape'){ results.hidden=true; searchInput.blur(); }
  });

  /* ---------- 人物關係圖 ----------
     節點係按名長度自動闊度嘅藥丸，文字唔會溢出；
     關係標籤只顯示選中人物嗰幾條，連底板，唔會互相覆蓋；
     寬容器用橫向佈局，窄容器（手機）用直向佈局。 */
  var NODES={
    shinji:{w:[360,290],n:[210,310],label:'gr.shinji.label',main:true,person:'p-shinji',desc:'gr.shinji.desc'},
    gendo:{w:[360,66],n:[210,58],label:'gr.gendo.label',person:'p-gendo',desc:'gr.gendo.desc'},
    yui:{w:[168,108],n:[84,128],label:'gr.yui.label',person:'p-yui',desc:'gr.yui.desc'},
    rei:{w:[552,108],n:[336,128],label:'gr.rei.label',person:'p-rei',desc:'gr.rei.desc'},
    ritsuko:{w:[104,290],n:[72,252],label:'gr.ritsuko.label',person:null,desc:'gr.ritsuko.desc'},
    asuka:{w:[616,290],n:[348,252],label:'gr.asuka.label',person:'p-asuka',desc:'gr.asuka.desc'},
    kaji:{w:[104,452],n:[72,428],label:'gr.kaji.label',person:null,desc:'gr.kaji.desc'},
    kaworu:{w:[616,452],n:[348,428],label:'gr.kaworu.label',person:'p-kaworu',desc:'gr.kaworu.desc'},
    misato:{w:[252,514],n:[128,552],label:'gr.misato.label',person:'p-misato',desc:'gr.misato.desc'},
    mari:{w:[468,514],n:[292,552],label:'gr.mari.label',person:'p-mari',desc:'gr.mari.desc'}
  };
  /* [甲, 乙, 標籤key, 沿線位置t（預設.5）, 垂直偏移方向] */
  var EDGES=[
    ['shinji','gendo','gr.e1',.5,1],['shinji','yui','gr.e2',.5,-1],['shinji','rei','gr.e3',.5,1],
    ['shinji','asuka','gr.e4',.52,-1],['shinji','kaworu','gr.e5',.5,1],['shinji','misato','gr.e6',.5,-1],
    ['shinji','mari','gr.e7',.5,1],['gendo','yui','gr.e8',.5,-1],['gendo','rei','gr.e9',.5,1],
    ['gendo','ritsuko','gr.e10',.42,-1],['yui','rei','gr.e11',.5,-1],['yui','mari','gr.e12',.34,1],
    ['asuka','kaji','gr.e13',.5,1],['misato','kaji','gr.e14',.5,-1],['misato','ritsuko','gr.e15',.5,-1],
    ['misato','asuka','gr.e16',.4,1],['mari','asuka','gr.e17',.5,1],['rei','asuka','gr.e18',.5,1]
  ];
  var svg=document.getElementById('relgraph');
  var ginfo=document.getElementById('ginfo');
  var NS='http://www.w3.org/2000/svg';
  var edgeEls=[],nodeEls={},graphSelected='shinji',graphMode=null;
  function estTextW(str,fs){
    var w=0;
    for(var i=0;i<str.length;i++){
      var c=str.charCodeAt(i);
      if(c>0x2e7f) w+=fs;                 /* 中日韓字元約 1em */
      else if(str[i]===' ') w+=fs*0.32;
      else if('iljtfI.,:;|'.indexOf(str[i])>=0) w+=fs*0.34;
      else if('mwMW'.indexOf(str[i])>=0) w+=fs*0.86;
      else w+=fs*0.56;
    }
    return w;
  }
  function wrapLabel(str,maxW,fs){
    if(estTextW(str,fs)<=maxW) return [str];
    var words=str.split(' ');
    if(words.length>1){
      var lines=['',''],best=null;
      for(var i=1;i<words.length;i++){
        var a=words.slice(0,i).join(' '),b=words.slice(i).join(' ');
        var m=Math.max(estTextW(a,fs),estTextW(b,fs));
        if(!best||m<best.m) best={m:m,lines:[a,b]};
      }
      return best.lines;
    }
    var mid=Math.ceil(str.length/2);
    return [str.slice(0,mid),str.slice(mid)];
  }
  function drawGraph(){
    if(!svg) return;
    var wrap=svg.parentNode;
    var wide=!wrap||wrap.clientWidth>=620||window.innerWidth>=700;
    graphMode=wide?'w':'n';
    var W=wide?720:420,H=wide?580:620;
    svg.setAttribute('viewBox','0 0 '+W+' '+H);
    while(svg.firstChild) svg.removeChild(svg.firstChild);
    edgeEls=[];nodeEls={};
    /* 圖層次序：連線（最底）→ 人名節點 → 關係標籤（最頂） */
    var edgesLayer=document.createElementNS(NS,'g'); edgesLayer.setAttribute('class','glayer-edges');
    var nodesLayer=document.createElementNS(NS,'g'); nodesLayer.setAttribute('class','glayer-nodes');
    var labelsLayer=document.createElementNS(NS,'g'); labelsLayer.setAttribute('class','glayer-labels');
    svg.appendChild(edgesLayer); svg.appendChild(nodesLayer); svg.appendChild(labelsLayer);
    /* 先計每個藥丸節點嘅實際幾何，連線端點先可以縮到節點邊緣 */
    var geom={};
    Object.keys(NODES).forEach(function(id){
      var n=NODES[id],p=NODES[id][graphMode];
      var nw=Math.max(60,estTextW(t(n.label),15)+30),nh=n.main?48:42;
      nw=Math.min(nw,W-8);
      geom[id]={nw:nw,nh:nh,
        cx:Math.max(nw/2+2,Math.min(W-nw/2-2,p[0])),
        cy:Math.max(nh/2+2,Math.min(H-nh/2-2,p[1]))};
    });
    /* 由節點中心沿方向到藥丸（stadium）邊緣嘅距離，再加 2px 空隙 */
    function pillEdgeDist(gm,ux,uy){
      var hw=gm.nw/2,hh=gm.nh/2,seg=Math.max(0,hw-hh);
      var lo=0,hi=hw+hh;
      for(var i=0;i<28;i++){
        var mid=(lo+hi)/2,px=ux*mid,py=uy*mid;
        var qx=Math.max(-seg,Math.min(seg,px));
        var d=Math.sqrt((px-qx)*(px-qx)+py*py);
        if(d<=hh) lo=mid; else hi=mid;
      }
      return lo+2;
    }
    EDGES.forEach(function(e){
      var ga=geom[e[0]],gb=geom[e[1]];
      var a=[ga.cx,ga.cy],b=[gb.cx,gb.cy];
      var g=document.createElementNS(NS,'g'); g.setAttribute('class','gedge');
      g.dataset.a=e[0]; g.dataset.b=e[1]; g.dataset.key=e[2];
      var edx=b[0]-a[0],edy=b[1]-a[1],elen=Math.sqrt(edx*edx+edy*edy)||1;
      var ux=edx/elen,uy=edy/elen;
      var da=pillEdgeDist(ga,ux,uy),db=pillEdgeDist(gb,-ux,-uy);
      var line=document.createElementNS(NS,'line');
      line.setAttribute('x1',a[0]+ux*da);line.setAttribute('y1',a[1]+uy*da);
      line.setAttribute('x2',b[0]-ux*db);line.setAttribute('y2',b[1]-uy*db);
      g.appendChild(line);
      edgesLayer.appendChild(g);
      /* 標籤：中點沿線 t 處＋垂直偏移，底板包住，clamp 喺畫布內 */
      var label=t(e[2]),fs=12.5;
      var lines=wrapLabel(label,wide?168:104,fs);
      var lw=Math.max.apply(null,lines.map(function(l){return estTextW(l,fs);}))+18;
      var lh=lines.length>1?40:24;
      var tt=(e[3]!=null?e[3]:.5);
      if(!wide) tt=Math.max(.3,tt-.12);
      var mx=a[0]+(b[0]-a[0])*tt,my=a[1]+(b[1]-a[1])*tt;
      var dx=b[0]-a[0],dy=b[1]-a[1],len=Math.sqrt(dx*dx+dy*dy)||1;
      var off=(e[4]||1)*(lh/2+(wide?7:10));
      mx+=(-dy/len)*off; my+=(dx/len)*off;
      mx=Math.max(lw/2+3,Math.min(W-lw/2-3,mx));
      my=Math.max(lh/2+3,Math.min(H-lh/2-3,my));
      var lg=document.createElementNS(NS,'g'); lg.setAttribute('class','elabel');
      var rect=document.createElementNS(NS,'rect');
      rect.setAttribute('x',mx-lw/2);rect.setAttribute('y',my-lh/2);
      rect.setAttribute('width',lw);rect.setAttribute('height',lh);rect.setAttribute('rx',4);
      lg.appendChild(rect);
      lines.forEach(function(l,i){
        var tx=document.createElementNS(NS,'text');
        tx.setAttribute('x',mx);
        tx.setAttribute('y',lines.length>1?my+(i===0?-8:9):my+0.5);
        tx.textContent=l;
        lg.appendChild(tx);
      });
      var gl=document.createElementNS(NS,'g'); gl.setAttribute('class','gedge glabel');
      gl.dataset.a=e[0]; gl.dataset.b=e[1]; gl.dataset.key=e[2];
      gl.appendChild(lg);
      labelsLayer.appendChild(gl);
      edgeEls.push({line:g,label:gl,a:e[0],b:e[1]});
    });
    Object.keys(NODES).forEach(function(id){
      var n=NODES[id],gm=geom[id];
      var label=t(n.label);
      var nw=gm.nw,nh=gm.nh,cx=gm.cx,cy=gm.cy;
      var g=document.createElementNS(NS,'g');
      g.setAttribute('class','gnode'+(n.main?' main':''));
      g.dataset.id=id;
      g.setAttribute('tabindex','0');g.setAttribute('role','button');
      g.setAttribute('aria-label',t('ui.graphViewRel',{name:label}));
      var rect=document.createElementNS(NS,'rect');
      rect.setAttribute('x',cx-nw/2);rect.setAttribute('y',cy-nh/2);
      rect.setAttribute('width',nw);rect.setAttribute('height',nh);rect.setAttribute('rx',nh/2);
      var tx2=document.createElementNS(NS,'text');
      tx2.setAttribute('x',cx);tx2.setAttribute('y',cy+1);
      tx2.textContent=label;
      g.appendChild(rect);g.appendChild(tx2);nodesLayer.appendChild(g);nodeEls[id]=g;
      g.addEventListener('click',function(ev){ ev.stopPropagation(); selectNode(id); });
      g.addEventListener('keydown',function(ev){
        if(ev.key==='Enter'||ev.key===' '){ ev.preventDefault(); selectNode(id); }
      });
    });
    selectNode(graphSelected||'shinji');
  }
  function relsOf(id){
    var out=[];
    EDGES.forEach(function(e){
      if(e[0]===id) out.push({other:e[1],label:e[2]});
      if(e[1]===id) out.push({other:e[0],label:e[2]});
    });
    return out;
  }
  function selectNode(id){
    graphSelected=id;
    var n=NODES[id],rels=relsOf(id);
    var connected={}; connected[id]=true;
    rels.forEach(function(r){connected[r.other]=true;});
    Object.keys(nodeEls).forEach(function(k){
      nodeEls[k].classList.toggle('dim',!connected[k]);
      nodeEls[k].classList.toggle('sel',k===id);
    });
    edgeEls.forEach(function(ed){
      var hot=ed.a===id||ed.b===id;
      ed.line.classList.toggle('hot',hot);
      ed.line.classList.toggle('dim',!hot);
      ed.label.classList.toggle('hot',hot);
      ed.label.classList.toggle('dim',!hot);
      /* 唔再 appendChild 置頂：圖層已保證連線喺節點之下、標籤喺最頂 */
    });
    var lis=rels.map(function(r){
      return '<li><button data-node="'+r.other+'"><b>'+esc(t(NODES[r.other].label))+'</b><span>'+esc(t(r.label))+'</span></button></li>';
    }).join('');
    ginfo.innerHTML='<h3>'+esc(t(n.label))+'</h3><div class="spoil"><p>'+esc(t(n.desc))+'</p><ul>'+lis+'</ul></div>'+
      (n.person?'<button class="go-person" data-person="'+n.person+'">'+esc(t('ui.graphGoPerson',{name:t(n.label)}))+'</button>'
               :'<p>'+esc(t('ui.graphSupporting'))+'</p>');
    ginfo.querySelectorAll('button[data-node]').forEach(function(b){
      b.addEventListener('click',function(){ selectNode(b.getAttribute('data-node')); });
    });
    var go=ginfo.querySelector('button[data-person]');
    if(go) go.addEventListener('click',function(){
      activateSub(go.getAttribute('data-person'));
      currentSub=go.getAttribute('data-person');
      renderSubnav(currentView);
      history.pushState(null,'','#people/'+go.getAttribute('data-person'));
      var panel=document.getElementById(go.getAttribute('data-person'));
      if(panel) panel.scrollIntoView({block:'start'});
    });
  }
  function refreshGraphLang(){ drawGraph(); }
  svg.addEventListener('click',function(){ selectNode('shinji'); });
  var graphResizeT=null;
  window.addEventListener('resize',function(){
    clearTimeout(graphResizeT);
    graphResizeT=setTimeout(function(){
      var wrap=svg.parentNode;
      var mode=(!wrap||wrap.clientWidth>=620||window.innerWidth>=700)?'w':'n';
      if(mode!==graphMode) drawGraph();
    },160);
  });
  drawGraph();


  /* ---------- EVA 小測驗 ---------- */
  
  var quizCat='mix',quizLv=0,quizShuffle=false,quizList=[],quizIdx=0,quizScore=0,quizAnswered=false;
  var quizBody=document.getElementById('quizbody');
  var quizProg=document.getElementById('quizprog');
  var quizScoreEl=document.getElementById('quizscore');
  var quizBar=document.getElementById('quizbarfill');
  var quizCatLabel=document.getElementById('quizcat-label');
  var quizShuffleBtn=document.getElementById('quizShuffleBtn');
  var quizShuffleState=document.getElementById('quizShuffleState');
  var quizPoolInfo=document.getElementById('quizPoolInfo');
  var QUIZCATS={mix:'ui.quizCatMix',ep:'ui.quizCatEp',people:'ui.quizCatPeople',angel:'ui.quizCatAngel'};
  var quizLastAnswer=-1,quizFinished=false;
  function quizPool(){
    return QUIZ.filter(function(q){
      return (quizCat==='mix'||q.cat===quizCat)&&(quizLv===0||q.lv===quizLv);
    });
  }
  function shuffledArr(arr){
    var a=arr.slice();
    for(var i=a.length-1;i>0;i--){
      var j=Math.floor(Math.random()*(i+1)),tmp=a[i];a[i]=a[j];a[j]=tmp;
    }
    return a;
  }
  function updateQuizControls(){
    document.querySelectorAll('.seg button[data-quizcat]').forEach(function(b){
      b.setAttribute('aria-selected',b.getAttribute('data-quizcat')===quizCat?'true':'false');
    });
    document.querySelectorAll('.seg button[data-quizlv]').forEach(function(b){
      b.setAttribute('aria-selected',parseInt(b.getAttribute('data-quizlv'),10)===quizLv?'true':'false');
    });
    if(quizShuffleBtn){
      quizShuffleBtn.setAttribute('aria-pressed',quizShuffle?'true':'false');
      quizShuffleBtn.textContent=t(quizShuffle?'qz.shuffleOff':'qz.shuffleOn');
    }
    if(quizShuffleState) quizShuffleState.textContent=t(quizShuffle?'qz.shuffleStateOn':'qz.shuffleStateOff');
    if(quizPoolInfo) quizPoolInfo.textContent=t('qz.poolInfo',{n:quizPool().length});
  }
  function startQuiz(cat){
    if(cat) quizCat=cat;
    quizFinished=false;quizLastAnswer=-1;
    var pool=quizPool();
    var picked=quizShuffle?shuffledArr(pool).slice(0,Math.min(10,pool.length)):pool;
    quizList=picked.map(function(q){
      var opts=quizShuffle?shuffledArr([0,1,2,3]):[0,1,2,3];
      return {cat:q.cat,k:q.k,lv:q.lv,opts:opts,ans:opts.indexOf(q.a)};
    });
    quizIdx=0;quizScore=0;
    updateQuizControls();
    renderQuizQ();
  }
  function quizMetaLabel(){
    var lvName=quizLv===0?t('qz.lvAll'):t('qz.lv'+quizLv);
    quizCatLabel.textContent=t('ui.quizSystem')+' // '+t(QUIZCATS[quizCat])+' // '+t('ui.quizDiff',{lv:lvName});
  }
  function renderQuizQ(){
    quizAnswered=false;
    var q=quizList[quizIdx];
    quizMetaLabel();
    quizProg.textContent=t('ui.quizProgress',{i:quizIdx+1,n:quizList.length});
    quizScoreEl.textContent=t('ui.quizScore',{s:quizScore});
    quizBar.style.width=(quizIdx/quizList.length*100)+'%';
    var html='<p class="quizq">'+esc(t(q.k+'.q'))+'</p><div class="quizopts">';
    q.opts.forEach(function(oi,i){
      html+='<button data-opt="'+i+'">'+'ABCD'[i]+'. '+esc(t(q.k+'.o'+(oi+1)))+'</button>';
    });
    html+='</div><div class="quizfeed" id="quizfeed" hidden></div>';
    quizBody.innerHTML=html;
    quizBody.querySelectorAll('button[data-opt]').forEach(function(b){
      b.addEventListener('click',function(){ answerQuiz(parseInt(b.getAttribute('data-opt'),10)); });
    });
  }
  function answerQuiz(i){
    if(quizAnswered) return;
    quizAnswered=true;quizLastAnswer=i;
    var q=quizList[quizIdx];
    var right=i===q.ans;
    if(right) quizScore++;
    quizScoreEl.textContent=t('ui.quizScore',{s:quizScore});
    quizBar.style.width=((quizIdx+1)/quizList.length*100)+'%';
    quizBody.querySelectorAll('button[data-opt]').forEach(function(b){
      var oi=parseInt(b.getAttribute('data-opt'),10);
      b.disabled=true;
      if(oi===q.ans) b.classList.add('right');
      else if(oi===i) b.classList.add('wrong');
    });
    var feed=document.getElementById('quizfeed');
    var last=quizIdx===quizList.length-1;
    feed.innerHTML='<p class="verdict-line '+(right?'ok':'ng')+'">'+esc(right?t('ui.quizRight'):t('ui.quizWrong',{a:'ABCD'[q.ans]}))+'</p>'+
      '<p><b>'+esc(t('ui.quizWhy'))+'</b>'+esc(t(q.k+'.why'))+'</p><p><b>'+esc(t('ui.quizSrc'))+'</b>'+esc(t(q.k+'.src'))+'</p>'+
      '<button class="quiznext" id="quiznext">'+esc(last?t('ui.quizResultBtn'):t('ui.quizNext'))+'</button>';
    feed.hidden=false;
    document.getElementById('quiznext').addEventListener('click',function(){
      quizIdx++;
      if(quizIdx>=quizList.length) renderQuizResult();
      else renderQuizQ();
    });
  }
  function renderQuizResult(){
    quizFinished=true;
    quizMetaLabel();
    quizProg.textContent=t('ui.quizDone');
    quizScoreEl.textContent=t('ui.quizScoreTotal',{s:quizScore,n:quizList.length});
    quizBar.style.width='100%';
    var pct=quizList.length?quizScore/quizList.length:0;
    var msg;
    if(pct===1) msg=t('qz.resPerfect');
    else if(pct>=0.75) msg=t('qz.resGood');
    else if(pct>=0.5) msg=t('qz.resPass');
    else msg=t('qz.resLow');
    quizBody.innerHTML='<div class="quizresult"><div class="big-score">'+quizScore+' / '+quizList.length+'</div>'+
      '<p>'+esc(msg)+'</p><button class="quiznext" id="quizrestart">'+esc(t(quizShuffle?'qz.reshuffle':'ui.quizRestart'))+'</button></div>';
    document.getElementById('quizrestart').addEventListener('click',function(){ startQuiz(); });
  }
  document.querySelectorAll('.seg button[data-quizcat]').forEach(function(b){
    b.addEventListener('click',function(){ startQuiz(b.getAttribute('data-quizcat')); });
  });
  document.querySelectorAll('.seg button[data-quizlv]').forEach(function(b){
    b.addEventListener('click',function(){
      quizLv=parseInt(b.getAttribute('data-quizlv'),10);
      startQuiz();
    });
  });
  if(quizShuffleBtn) quizShuffleBtn.addEventListener('click',function(){
    quizShuffle=!quizShuffle;
    startQuiz();
  });
  startQuiz('mix');


  /* ---------- 字體大小：大／中／細，記住選擇 ---------- */
  var fontBtns=document.querySelectorAll('.fontseg button[data-fontsize]');
  function setFont(size,save){
    if(size==='small'||size==='large') document.documentElement.setAttribute('data-font',size);
    else { size='medium'; document.documentElement.removeAttribute('data-font'); }
    fontBtns.forEach(function(b){
      b.setAttribute('aria-pressed',b.getAttribute('data-fontsize')===size?'true':'false');
    });
    if(save){ try{ localStorage.setItem('eva-font-size',size); }catch(e){} }
  }
  setFont(document.documentElement.getAttribute('data-font')||'medium',false);
  fontBtns.forEach(function(b){
    b.addEventListener('click',function(){
      setFont(b.getAttribute('data-fontsize'),true);
      scrollPos={}; /* 字體變咗，舊捲動位置唔再準 */
    });
  });

  /* ---------- 隨機名場面 ---------- */
  var sceneCards=[].slice.call(document.querySelectorAll('#scenegrid .scene'));
  var lastRandom=-1,randomBusy=false,sceneBag=[];
  var randomPanel=document.getElementById('randomPanel');
  var randomBody=document.getElementById('randomBody');
  var randomSys=document.getElementById('randomSys');
  /* 洗牌袋：全部名場面洗勻放入袋逐張抽，抽完先重新洗牌；
     同一輪內不重複，新一輪第一張亦避開上一輪最後一張，永不連續相同 */
  function refillBag(){
    sceneBag=sceneCards.map(function(_,i){ return i; });
    for(var i=sceneBag.length-1;i>0;i--){
      var j=Math.floor(Math.random()*(i+1)),tmp=sceneBag[i];
      sceneBag[i]=sceneBag[j]; sceneBag[j]=tmp;
    }
    if(sceneBag.length>1&&sceneBag[sceneBag.length-1]===lastRandom){
      var k=Math.floor(Math.random()*(sceneBag.length-1)),t2=sceneBag[sceneBag.length-1];
      sceneBag[sceneBag.length-1]=sceneBag[k]; sceneBag[k]=t2;
    }
  }
  function pickRandom(){
    if(!sceneCards.length) return 0;
    if(sceneCards.length===1){ lastRandom=0; return 0; }
    if(!sceneBag.length) refillBag();
    var i=sceneBag.pop();
    lastRandom=i; return i;
  }
  function renderRandom(card,idx){
    var img=card.querySelector('img'),src=card.querySelector('.src'),
        quote=card.querySelector('blockquote'),zh=card.querySelector('.zh'),
        ctx=card.querySelector('p.ctx'),copy=card.querySelector('button[data-copy]');
    randomSys.textContent=t('ui.randomTitle')+' '+(idx+1)+' / '+sceneCards.length;
    randomBody.innerHTML=
      '<img loading="lazy" decoding="async" src="'+img.getAttribute('src')+'" alt="'+esc(img.getAttribute('alt')||'')+'">'+
      '<div><p class="src">'+esc(src?src.textContent:'')+'</p>'+
      '<blockquote>'+esc(quote?quote.textContent:'')+'</blockquote>'+
      '<p class="zh">'+esc(zh?zh.textContent:'')+'</p>'+
      (ctx?'<p class="ctx spoil">'+ctx.innerHTML+'</p>':'')+
      '<div class="rbtns"><button class="copybtn" id="randomCopy">'+esc(t('ui.copyLine'))+'</button>'+
      '<button class="copybtn" id="randomGo">'+esc(t('ui.randomGo'))+'</button></div></div>';
    wireZoomable(randomBody.querySelector('img'));
    var cb=document.getElementById('randomCopy');
    cb.addEventListener('click',function(){
      var text=copy?copy.getAttribute('data-copy'):(quote?quote.textContent:'');
      function done(){ cb.textContent=t('ui.copied'); setTimeout(function(){cb.textContent=t('ui.copyLine');},1600); }
      if(navigator.clipboard&&navigator.clipboard.writeText){
        navigator.clipboard.writeText(text).then(done,function(){ cb.textContent=t('ui.copyFail'); });
      }else cb.textContent=t('ui.copyFail');
    });
    document.getElementById('randomGo').addEventListener('click',function(){
      gotoSceneCard(card);
    });
  }
  function drawRandom(animate){
    if(!sceneCards.length||randomBusy) return;
    var idx=pickRandom(),card=sceneCards[idx];
    var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(animate&&!reduced){
      randomBusy=true;
      randomSys.textContent=t('ui.randomDrawing');
      randomPanel.classList.add('drawing');
      setTimeout(function(){
        renderRandom(card,idx);
        randomPanel.classList.remove('drawing');
        randomBusy=false;
      },220);
    }else renderRandom(card,idx);
  }
  function gotoSceneCard(card){
    scenePerson='all';sceneArc='all';
    document.querySelectorAll('.seg button[data-personfilter]').forEach(function(x){
      x.setAttribute('aria-selected',x.getAttribute('data-personfilter')==='all'?'true':'false');});
    document.querySelectorAll('.seg button[data-arcfilter]').forEach(function(x){
      x.setAttribute('aria-selected',x.getAttribute('data-arcfilter')==='all'?'true':'false');});
    applySceneFilter();
    showView('scenes',null,true,true);
    setTimeout(function(){ card.scrollIntoView({block:'center'}); flash(card); },60);
  }
  document.getElementById('randomAgain').addEventListener('click',function(){ drawRandom(true); });
  document.getElementById('sceneRandomJump').addEventListener('click',function(){
    gotoSceneCard(sceneCards[pickRandom()]);
  });

  /* ---------- 劇照大圖檢視：全屏＋左右滑 ---------- */
  var lb=document.getElementById('lightbox'),lbImg=document.getElementById('lbImg'),
      lbCap=document.getElementById('lbCap'),lbCount=document.getElementById('lbCount'),
      lbStage=document.getElementById('lbStage');
  var lbList=[],lbIdx=0,lbReturnFocus=null;
  function captionOf(img){
    var fig=img.closest('figure');
    if(fig){ var fc=fig.querySelector('figcaption'); if(fc) return fc.textContent; }
    var card=img.closest('.scene,.cx,.person,.staff,.randompanel');
    if(card){
      var src=card.querySelector('.src'); if(src&&img.closest('.scene,.randompanel')) return src.textContent;
      var h=card.querySelector('h3'); if(h) return h.textContent;
    }
    return img.getAttribute('alt')||'';
  }
  function collectImgs(fromImg){
    var view=fromImg.closest('.view');
    var scope=view||document;
    return [].slice.call(scope.querySelectorAll('img')).filter(function(im){
      return im.getClientRects().length>0;
    });
  }
  function showLb(){
    var img=lbList[lbIdx];
    lbImg.src=img.currentSrc||img.getAttribute('src');
    lbImg.alt=img.getAttribute('alt')||'';
    lbCap.textContent=captionOf(img);
    lbCount.textContent=(lbIdx+1)+' / '+lbList.length;
    document.getElementById('lbPrev').style.display=lbList.length>1?'':'none';
    document.getElementById('lbNext').style.display=lbList.length>1?'':'none';
    [lbIdx-1,lbIdx+1].forEach(function(i){
      var n=lbList[(i+lbList.length)%lbList.length];
      if(n){ var pre=new Image(); pre.src=n.getAttribute('src'); }
    });
  }
  function openLb(img){
    lbList=collectImgs(img);
    lbIdx=Math.max(0,lbList.indexOf(img));
    if(!lbList.length) lbList=[img];
    lbReturnFocus=document.activeElement;
    lb.hidden=false;
    document.body.style.overflow='hidden';
    showLb();
    document.getElementById('lbClose').focus();
  }
  function closeLb(){
    lb.hidden=true;
    document.body.style.overflow='';
    if(lbReturnFocus&&lbReturnFocus.focus) lbReturnFocus.focus();
  }
  function stepLb(d){
    if(lbList.length<2) return;
    lbIdx=(lbIdx+d+lbList.length)%lbList.length;
    showLb();
  }
  function wireZoomable(img){
    if(!img||img.dataset.zoomWired) return;
    img.dataset.zoomWired='1';
    img.setAttribute('tabindex','0');
    img.setAttribute('role','button');
    img.setAttribute('aria-label',t('ui.zoomAlt',{alt:img.getAttribute('alt')||t('ui.still')}));
    img.addEventListener('click',function(){ openLb(img); });
    img.addEventListener('keydown',function(e){
      if(e.key==='Enter'||e.key===' '){ e.preventDefault(); openLb(img); }
    });
  }
  document.querySelectorAll('.view img').forEach(wireZoomable);
  document.getElementById('lbClose').addEventListener('click',closeLb);
  document.getElementById('lbPrev').addEventListener('click',function(e){ e.stopPropagation(); stepLb(-1); });
  document.getElementById('lbNext').addEventListener('click',function(e){ e.stopPropagation(); stepLb(1); });
  lb.addEventListener('click',function(e){
    if(e.target===lb||e.target===lbStage) closeLb();
  });
  document.addEventListener('keydown',function(e){
    if(lb.hidden) return;
    if(e.key==='Escape') closeLb();
    else if(e.key==='ArrowLeft') stepLb(-1);
    else if(e.key==='ArrowRight') stepLb(1);
  });
  var touchX=null,touchY=null;
  lb.addEventListener('touchstart',function(e){
    touchX=e.changedTouches[0].clientX; touchY=e.changedTouches[0].clientY;
  },{passive:true});
  lb.addEventListener('touchend',function(e){
    if(touchX===null) return;
    var dx=e.changedTouches[0].clientX-touchX, dy=e.changedTouches[0].clientY-touchY;
    touchX=null;
    if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.4) stepLb(dx<0?1:-1);
    else if(dy>90&&Math.abs(dy)>Math.abs(dx)*1.4) closeLb();
  },{passive:true});

  drawRandom(false);

  /* ---------- 返回頂部 ---------- */
  var backTop=document.getElementById('backTop'),scrollTick=false;
  window.addEventListener('scroll',function(){
    if(scrollTick) return;
    scrollTick=true;
    requestAnimationFrame(function(){
      scrollTick=false;
      var showTop=window.scrollY>600;
      backTop.hidden=!showTop;
      backTop.classList.toggle('show',showTop);
      scrollPos[currentView]=window.scrollY;
    });
  },{passive:true});
  backTop.addEventListener('click',function(){
    var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({top:0,behavior:reduced?'auto':'smooth'});
  });

  function fromHash(){
    var h=location.hash.replace('#','');
    if(!h){ showView('home',null,false); return; }
    var parts=h.split('/');
    showView(parts[0],parts[1]||null,false);
  }
  window.addEventListener('hashchange',fromHash);
  fromHash();

  /* ---------- 語言切換：重繪動態介面 ---------- */
  window.__evaOnLang=function(){
    scrollPos={};
    renderSubnav(currentView);
    updateQuizControls();
    applySceneFilter();
    var show=spoilBtn.getAttribute('aria-pressed')==='true';
    spoilLabel.textContent=show?t('ui.spoilerOn'):t('ui.spoilerOff');
    if(spoilTag) spoilTag.textContent=show?t('ui.spoilerAll'):t('ui.spoilerHidden');
    if(lastRandom>=0&&sceneCards[lastRandom]) renderRandom(sceneCards[lastRandom],lastRandom);
    if(quizFinished) renderQuizResult();
    else if(quizList.length){
      var wasAnswered=quizAnswered,lastAns=quizLastAnswer;
      if(wasAnswered&&lastAns===quizList[quizIdx].ans) quizScore--;
      renderQuizQ();
      if(wasAnswered&&lastAns>=0) answerQuiz(lastAns);
    }
    refreshGraphLang();
    document.querySelectorAll('[data-copykey]').forEach(function(b){
      b.setAttribute('data-copy',t(b.getAttribute('data-copykey')));
    });
    index.forEach(function(x){
      x.text=(x.el.textContent+' '+(x.el.getAttribute('data-search')||'')).replace(/\s+/g,' ');
      if(x.el.tagName==='DETAILS'){
        var tt=x.el.querySelector('summary .t'),ss=x.el.querySelector('summary .sub');
        if(tt) x.title=(ss?ss.textContent+' ':'')+tt.textContent;
      }else{
        var hh=x.el.querySelector('h3');
        if(hh&&(x.cat==='cat.people'||x.cat==='cat.world'||x.cat==='cat.timeline'||x.cat==='cat.themes'||x.cat==='cat.supporting'||x.cat==='cat.official'||x.cat==='cat.news'||x.cat==='cat.about')) x.title=hh.textContent;
        if(x.cat==='名場面'||x.cat==='cat.scenes'){ var bq=x.el.querySelector('blockquote'); if(bq) x.title=bq.textContent; }
      }
    });
    if(searchInput.value.trim()) searchInput.dispatchEvent(new Event('input'));
    else { results.hidden=true; results.innerHTML=''; }
  };
  if(window.applyLang) applyLang(window.EVA_LANG||'en',false);
})();
