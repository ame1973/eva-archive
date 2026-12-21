/* Offline-download management: the list itself is the reader's own
   on-device data, rendered by lib/offline.ts into #dlRoot. */
const html: string = `<section class="view" id="view-downloads">
  <div class="wrap">
    <h2><span data-i18n="bm.downloads">離線下載</span></h2>
    <div id="dlRoot"></div>
  </div>
</section>
`;
export default html;
