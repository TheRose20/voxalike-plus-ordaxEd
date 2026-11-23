// Isolated-world bridge: expose only this local preference to MAIN.
(function () {
  'use strict';

  var useBrowser = typeof browser !== 'undefined' && browser.runtime;
  var api = useBrowser ? browser : (typeof chrome !== 'undefined' ? chrome : null);
  var enabled = true;
  var changed = false;

  function publish() {
    if (document.documentElement) {
      document.documentElement.setAttribute('data-vxp-mod-size-colors', enabled ? 'on' : 'off');
    }
  }

  if (!document.documentElement) {
    var observer = new MutationObserver(function () {
      if (!document.documentElement) return;
      publish();
      observer.disconnect();
    });
    observer.observe(document, { childList: true });
  }
  publish();

  if (!api || !api.storage || !api.storage.local) return;

  function loaded(values) {
    // A storage event received during the initial read is newer than its snapshot.
    if (changed) return;
    enabled = !values || values.vxpModSizeColors !== false;
    publish();
  }

  try {
    api.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !Object.prototype.hasOwnProperty.call(changes, 'vxpModSizeColors')) return;
      changed = true;
      enabled = changes.vxpModSizeColors.newValue !== false;
      publish();
    });
    if (useBrowser) {
      Promise.resolve(api.storage.local.get({ vxpModSizeColors: true })).then(loaded, function () {});
    } else {
      api.storage.local.get({ vxpModSizeColors: true }, function (values) {
        if (api.runtime && api.runtime.lastError) return;
        loaded(values);
      });
    }
  } catch (_) {
    // Keep the default if storage is unavailable (for example after an extension reload).
  }
})();
