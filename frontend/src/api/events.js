import { API_BASE_URL } from './config';

/**
 * The live-update stream (Server-Sent Events): after any successful change by anyone, the API
 * sends `event: change` with `{ resources: ['schedules', 'shifts'], by: <writer's client id> }`.
 * It carries names only — the data itself is refetched through the normal endpoints.
 */
export const openChangeStream = () => new EventSource(`${API_BASE_URL}/events`, { withCredentials: true });
