import { reader } from './session';

/**
 * Learn, Account, Support and Live trading, for a person to set beside their v3 drawings. Each is the page as it
 * opens for a reader with alerts on. The founder's drawings show 320 in dark as well, so these are taken in dark at every width.
 */
const PAGES = {
  'learn-home': '/education',
  'learn-practice': '/education/practice',
  'learn-progress': '/education/progress',
  'learn-glossary': '/education/glossary',
  'learn-whats-new': '/whats-new',
  'learn-live-trading': '/trading',
  'account-hub': '/account',
  'account-profile': '/account/profile',
  'account-appearance': '/account/appearance',
  'account-advanced': '/account/advanced',
  'account-knows': '/account/knows',
  'account-data': '/account/data',
  'account-ai': '/account/ai',
  'account-activity': '/usage',
  'account-scan-list': '/settings',
  'account-strategy-rules': '/settings/rules',
  support: '/support',
};

export const LEARN_ACCOUNT_STATES = Object.entries(PAGES).map(([name, path]) => ({
  name,
  path,
  user: reader('alerts-reader@example.test'),
  darkToo: true,
}));
