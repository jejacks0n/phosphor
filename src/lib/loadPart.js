// A part of Phosphor loaded the first time it's wanted (load: () => import(...)). One that won't load (a page older than
// the site after an update, whose files have gone; offline) fails with words saying to reload (userMessage): a browser
// keeps a module's failure until the page reloads, so trying again won't do.
import { t } from '@/i18n';

export const loadPart = (load) => load().catch((error) => {
  throw Object.assign(error instanceof Error ? error : new Error(String(error)), { userMessage: t('app.partFailed') });
});
