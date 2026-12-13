/* i18n engine. Dictionary data: data/i18n/*.js (window.EVA_DICT). */
/* ===== 多語言架構（第 1 步）=====
   語言：zh-Hant（預設）/ yue 廣東話 / zh-Hans / en / ja，選擇記喺 localStorage 'eva-lang'。
   字典值次序：[繁體中文, 廣東話, 简体中文, English, 日本語]。
   已譯：介面＋總覽＋劇情（第 1 步）＋逐集＋圖鑑（第 2 步）＋人物＋名場面（第 3 步）＋音樂＋測驗＋邊度睇（第 4 步）
   ＋解析＋漫畫・外傳＋幕後＋來源（第 5 步）。全站五語完成，無待譯提示。
   用語校驗：使徒／初號機・零號機・貳號機・參號機／人類補完計劃／A.T.力場 心之壁／
   傀儡系統／屋島作戰／朗基努斯之槍；簡體用大陸 ACG 慣用（初号机／二号机／AT力场／
   人类补完计划）；英文用官方譯名（Angels / Unit-01 / Human Instrumentality Project /
   Tokyo-3 / Rebuild）；日文用原作表記（第3新東京市／人類補完計画／A.T.フィールド／
   ダミーシステム／ヤシマ作戦）。廣東話用書面粵語，繁體用書面語，唔係直譯互換。 */
(function(){
  var LANGS=['zh-Hant','yue','zh-Hans','en','ja','ko','es','fr'];
  var DICT=window.EVA_DICT||{};;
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
