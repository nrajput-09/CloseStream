import { createAuthDomain } from './domains/auth';
import { ApiError, BackendContext, type ServerAnalyticsSnapshot } from './domains/helpers';
import { createMediaDomain } from './domains/media';
import { createMessagingDomain } from './domains/messaging';
import { createModerationDomain } from './domains/moderation';
import { createServersDomain } from './domains/servers';
import { createSocialDomain } from './domains/social';

export { ApiError, type ServerAnalyticsSnapshot };

const ctx = new BackendContext();

export const mockBackend = {
  resetDemoData: () => ctx.resetDemoData(),
  ...createAuthDomain(ctx),
  ...createServersDomain(ctx),
  ...createMessagingDomain(ctx),
  ...createSocialDomain(ctx),
  ...createMediaDomain(ctx),
  ...createModerationDomain(ctx),
};
