import type { Instrumentation } from 'next';

/**
 * Server errors (pages, API routes, server actions) go to the app error log
 * (Admin › Insights), cleaned the same way as browser errors. Production only.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  if (process.env.NODE_ENV !== 'production' || process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    const [{ createServiceClient }, clean] = await Promise.all([import('@/lib/supabase/service'), import('@/lib/errors/clean')]);
    const service = createServiceClient();
    if (!service) return;
    const raw = clean.messageOf(error);
    const stack = error instanceof Error ? error.stack : undefined;
    if (!raw || clean.isNoise(raw, stack)) return;
    await service.rpc('record_app_error', {
      p_source: 'server',
      p_message: clean.cleanMessage(raw),
      p_path: clean.cleanPath(request.path),
      p_stack: clean.cleanStack(stack),
    });
  } catch {
    // Never let reporting an error cause another one.
  }
};
