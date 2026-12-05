// Chrome fires "beforeinstallprompt" once, often before React has started.
// This tiny script (in <head>, app/layout.tsx) keeps that event so the
// install button in the tour and in Settings still works (lib/install.ts).
export const INSTALL_BOOT_SCRIPT =
  "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__rackedInstall=e;});" +
  "window.addEventListener('appinstalled',function(){window.__rackedInstall=null;});";
