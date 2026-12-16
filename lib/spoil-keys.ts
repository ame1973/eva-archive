/**
 * data-i18n keys whose elements the runtime marks as spoilers
 * (lib/page-runtime.ts markSpoilers). Shared with the Astro build
 * (src/lib/routes.ts), which strips every other data-i18n attribute
 * from the server-localised HTML but must keep these hooks.
 */
export const SPOIL_DT_KEYS: ReadonlySet<string> = new Set([
  'pp.dtWound', 'pp.dtCore', 'pp.dtRel', 'pp.dtChoice', 'pp.dtVer',
]);

export const SPOIL_KEYS: ReadonlySet<string> = new Set([
  'home.vLoopP', 'home.vLoopCap', 'home.vTvCap', 'home.vReCap', 'home.galKaworu',
  'ep14.main', 'ep14.cap', 'ep15.main', 'ep15.cap', 'ep16.main', 'ep16.cap',
  'ep17.main', 'ep17.cap', 'ep18.main', 'ep18.cap', 'ep19.main', 'ep19.cap',
  'ep20.main', 'ep20.cap', 'ep21.main', 'ep21.cap', 'ep22.main', 'ep22.cap',
  'ep23.main', 'ep23.cap', 'ep24.main', 'ep24.cap', 'ep25.main', 'ep25.cap',
  'ep26.main', 'ep26.cap', 'ep.gal4',
  'cx.lead', 'cx.bardiel.desc', 'cx.arael.desc', 'cx.armisael.desc',
  'cx.tabris.desc', 'cx.lilith.desc', 'cx.unit01.desc', 'cx.unit02.desc',
  'cx.unit03.desc', 'cx.mp.desc', 'cx.mark06.desc', 'cx.unit13.desc',
  'cx.seele.desc', 'cx.wille.desc', 'cx.terminal.desc', 'cx.lcl.desc',
  'cx.village.desc',
  'pp.rei.role', 'pp.kaworu.role', 'pp.yui.role', 'pp.misato.role',
  'pp.rei.one', 'pp.kaworu.one', 'pp.yui.one',
  'sup.ritsuko.body', 'sup.kaji.body', 'sup.fuyutsuki.body', 'sup.toji.body',
  'sup.kensuke.body', 'sup.keel.body',
  'mg.007', 'mg.013', 'mg.gal2', 'mg.gal4',
  'bh.004', 'bh.017', 'bh.042', 'bh.046', 'bh.058',
  'an.092', 'an.093', 'an.094', 'an.095', 'an.096', 'an.097',
]);
