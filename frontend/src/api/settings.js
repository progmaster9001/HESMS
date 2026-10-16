import { apiClient } from './client';

const unwrap = (body) => body.data;

/* Organisation-wide singletons. */

/** { baseLeaveCredits, workingDayThresholdPerPeriod } */
export const getPolicySettings = () => apiClient.get('/settings/policy').then(unwrap);
export const updatePolicySettings = (settings) => apiClient.put('/settings/policy', settings).then(unwrap);

/** { logoImage, appName } — set in the setup; public, since the login page shows it before anyone signs in. */
export const getBrandingSettings = () => apiClient.get('/settings/branding').then(unwrap);

/** What printed schedules look like: { headerImage, paper, title, ... } */
export const getPrintSettings = () => apiClient.get('/settings/print').then(unwrap);
export const updatePrintSettings = (settings) => apiClient.put('/settings/print', settings).then(unwrap);
