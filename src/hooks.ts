import importBib from "./modules/importBib";
import { getString, initLocale } from "./utils/locale";
import { registerPrefsScripts } from "./modules/preferenceScript";
import { createZToolkit } from "./utils/ztoolkit";

async function onStartup() {
  await Promise.all([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  initLocale();

  await Promise.all(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );

  Zotero.PreferencePanes.register({
    pluginID: addon.data.config.addonID,
    src: rootURI + "content/preferences.xhtml",
    label: getString("pref-title-short"),
    image: `chrome://${addon.data.config.addonRef}/content/icons/favicon.png`,
  });

  // Mark initialized as true to confirm plugin loading status
  addon.data.initialized = true;

  Zotero.debug(`${addon.id} starting — calling bib auto-import.`);
  try {
    await importBib(); // import function from modules/importBib.ts
  } catch (e) {
    Zotero.debug("[bib-auto-import] onStartup import failed: " + e);
  }
}

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  // Minimal setup: create ztoolkit so utilities (prefs, dialogs) work
  addon.data.ztoolkit = createZToolkit();

  // Load localization resources for this window
  win.MozXULElement.insertFTLIfNeeded(
    `${addon.data.config.addonRef}-mainWindow.ftl`,
  );

  // You can add custom window-level logic here if needed (e.g., UI buttons),
  // but we omit all template example menus and popups since this plugin
  // does not add UI.
}

async function onMainWindowUnload(_win: Window): Promise<void> {
  ztoolkit.unregisterAll();
  addon.data.dialog?.window?.close();
}

function onShutdown(): void {
  ztoolkit.unregisterAll();
  addon.data.dialog?.window?.close();
  addon.data.alive = false;
  // @ts-expect-error - remove plugin instance from global Zotero object
  delete Zotero[addon.data.config.addonInstance];
}

// Notify dispatcher — keep if you later want to react to Zotero events
async function onNotify(
  event: string,
  type: string,
  ids: Array<string | number>,
  extraData: { [key: string]: any },
) {
  Zotero.debug(`[bib-auto-import] notify: ${event} ${type} ${ids}`);
}

// Preference UI events (keep to allow prefs pane scripts to initialize)
async function onPrefsEvent(type: string, data: { [key: string]: any }) {
  if (type === "load") {
    registerPrefsScripts(data.window);
  }
}

// Keep empty hook stubs for completeness
function onShortcuts(_type: string) {}
function onDialogEvents(_type: string) {}

export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onNotify,
  onPrefsEvent,
  onShortcuts,
  onDialogEvents,
};
