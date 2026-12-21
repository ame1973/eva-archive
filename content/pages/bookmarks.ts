// Page template for the bookmarks view (HTML partial as a typed string module).
const html: string = "<section class=\"view\" id=\"view-bookmarks\">\n  <div class=\"wrap\">\n    <h2><span data-i18n=\"bm.title\">我的收藏</span></h2>\n    <div class=\"bmbar\">\n      <span class=\"cnt\" id=\"bmCount\" aria-live=\"polite\"></span>\n      <button class=\"clear\" id=\"bmClear\" hidden><span data-i18n=\"bm.clear\">清除全部</span></button>\n    </div>\n    <div id=\"bmList\"></div>\n  </div>\n</section>\n";
export default html;
