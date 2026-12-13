/* Restore saved font size / language before first paint. */
try{var _f=localStorage.getItem('eva-font-size');if(_f==='small'||_f==='large')document.documentElement.setAttribute('data-font',_f);var _l=localStorage.getItem('eva-lang');if(['zh-Hant','yue','zh-Hans','en','ja'].indexOf(_l)>=0){document.documentElement.lang=_l;document.documentElement.setAttribute('data-lang',_l);}}catch(e){}
