/* global tableau, GMLogic */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  let result = 'opened, no file picked';
  $('file').addEventListener('change', async () => {
    const f = $('file').files[0];
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      result = 'file read: ' + GMLogic.fileKind(f.name, new Uint8Array(buf.slice(0, 4))) + ', ' + GMLogic.size(buf.byteLength);
    } catch (e) { result = 'file could not be read: ' + e.message; }
    $('out').textContent = result;
  });
  tableau.extensions.initializeDialogAsync().then(() => {
    $('done').addEventListener('click', async () => {
      let saved = 'saved from window';
      try {
        tableau.extensions.settings.set('gm-window', String(Date.now()));
        await tableau.extensions.settings.saveAsync();
      } catch (e) { saved = 'save from window failed: ' + e.message; }
      tableau.extensions.ui.closeDialog(result + '; ' + saved);
    });
  }).catch(e => { $('out').textContent = 'The window could not connect to Tableau: ' + e.message; });
})();
