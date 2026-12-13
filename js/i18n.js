/* i18n engine. Dictionary data: data/i18n/*.js (window.EVA_DICT). Default: English; choice stored in localStorage. */
(function(){
  var LANGS=['zh-Hant','yue','zh-Hans','en','ja','ko','es','fr'];
  var DICT=window.EVA_DICT||{};
  function valid(l){ return LANGS.indexOf(l)>=0; }
  var initial='en';
  try{ var saved=localStorage.getItem('eva-lang'); if(valid(saved)) initial=saved; }catch(e){}
  window.EVA_LANG=initial;
  window.EVA_T=function(key,vars){
    var entry=DICT[key];
    var s=entry?(entry[LANGS.indexOf(window.EVA_LANG)]||entry[3]):key;
    if(vars) Object.keys(vars).forEach(function(k){ s=s.split('{'+k+'}').join(vars[k]); });
    return s;
  };
  window.applyLang=function(lang,save){
    if(!valid(lang)) lang='en';
    window.EVA_LANG=lang;
    document.documentElement.lang=lang;
    document.documentElement.setAttribute('data-lang',lang);
    if(save){ try{ localStorage.setItem('eva-lang',lang); }catch(e){} }
    document.title=window.EVA_T('ui.title');
    document.querySelectorAll('[data-i18n]').forEach(function(el){
      var v=DICT[el.getAttribute('data-i18n')];
      if(v) el.innerHTML=v[LANGS.indexOf(lang)]||v[3];
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(function(el){
      el.setAttribute('aria-label',window.EVA_T(el.getAttribute('data-i18n-aria')));
    });
    document.querySelectorAll('[data-i18n-ph]').forEach(function(el){
      el.setAttribute('placeholder',window.EVA_T(el.getAttribute('data-i18n-ph')));
    });
    document.querySelectorAll('[data-i18n-alt]').forEach(function(el){
      el.setAttribute('alt',window.EVA_T(el.getAttribute('data-i18n-alt')));
    });
    document.querySelectorAll('[data-i18n-h]').forEach(function(el){
      el.setAttribute('data-h',window.EVA_T(el.getAttribute('data-i18n-h')));
    });
    document.querySelectorAll('img[data-zoom-wired]').forEach(function(img){
      img.setAttribute('aria-label',window.EVA_T('ui.zoomAlt',{alt:img.getAttribute('alt')||window.EVA_T('ui.still')}));
    });
    var sel=document.getElementById('langSel');
    if(sel) sel.value=lang;
    if(window.__evaOnLang) window.__evaOnLang();
  };
  var sel=document.getElementById('langSel');
  if(sel){
    sel.value=initial;
    sel.addEventListener('change',function(){ window.applyLang(sel.value,true); });
  }
})();
