import { createDatabaseClient, createSiteContext, errorResponse, BackendError } from './_qoder/backend.mjs';
import { application } from './app.mjs';

const handle = application({
  db: createDatabaseClient(),
  BackendError,
  env: {
    ADMIN_USERNAMES: Deno.env.get('ADMIN_USERNAMES') || '',
    DEEPSEEK_API_KEY: Deno.env.get('DEEPSEEK_API_KEY') || '',
    DEEPSEEK_MODEL: Deno.env.get('DEEPSEEK_MODEL') || '',
  },
});

Deno.serve(async request => {
  let context;
  try {
    // 应用自持账号体系：必须显式保留应用自己的 Cookie / Authorization，
    // 平台默认会剥离这两个头，导致会话校验永远 401
    context = createSiteContext(request, { forwardApplicationCredentials: true });
    return await handle(context);
  } catch (error) {
    return errorResponse(error, context?.requestId);
  }
});