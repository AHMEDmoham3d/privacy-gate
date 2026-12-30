/* الإصدار ورابط الزيب وروابط المتاجر — مكان واحد بس.
   install.html و setup.html بيقروا من هنا، فمفيش رقم إصدار مكتوب مرتين في الصفحات.
   لما المتجر يبقى جاهز: حط اللينك هنا، ومفيش أي تعديل تاني في الصفحتين. */
window.PG_INSTALL = (function () {
  var version = '0.5.4';
  return {
    version: version,
    zip: '/privacy-gate-extension-' + version + '.zip',
    store: {
      chrome: '',   /* Chrome Web Store — بيخدم كروم وإيدج وبريف وأوبرا وفيفالدي */
      firefox: ''   /* addons.mozilla.org */
    }
  };
})();
