import { NextResponse } from 'next/server';
import { apiError, isUuid } from '@/lib/api/validate';
import { fingerprint, ImportNotReady, ImportRefused, lastImport, loadWorld, readLists, saveLists, tidyImports, undoImport } from '@/lib/import/server';
import { createServiceClient, getAdminFromRequest, getAdminRole } from '@/lib/supabase/service';

// Making 300 sign-ins takes a minute or two.
export const maxDuration = 300;

/** The caller, when they may import: owners and operations staff. */
async function office(request: Request) {
  const service = createServiceClient();
  if (!service) return { refused: apiError(503, 'Server is missing SUPABASE_SERVICE_ROLE_KEY.') };
  const adminId = await getAdminFromRequest(request, service);
  if (!adminId) return { refused: apiError(401, 'Unauthorized') };
  const role = await getAdminRole(service, adminId);
  if (role !== 'owner' && role !== 'operations') return { refused: apiError(403, 'Only owners and operations staff can import lists.') };
  return { service, adminId, owner: role === 'owner' };
}

function answer(error: unknown) {
  if (error instanceof ImportNotReady) return NextResponse.json({ ok: true, ready: false });
  if (error instanceof ImportRefused) return apiError(409, error.message);
  console.error('[import]', error instanceof Error ? error.message : error);
  return apiError(500, 'Something went wrong. Nothing was changed. Try again.');
}

/** The last import that can be undone. */
export async function GET(request: Request) {
  const who = await office(request);
  if (who.refused) return who.refused;
  try {
    const last = await lastImport(who.service);
    await tidyImports(who.service);
    return NextResponse.json({ ok: true, ready: true, last });
  } catch (error) {
    return answer(error);
  }
}

/**
 * POST { action: 'check', lists }              → what is new, what changes, what is wrong. Saves nothing.
 * POST { action: 'save', lists, fingerprint }  → checks again, then saves all of it or none
 * POST { action: 'undo', id }                  → takes an import back
 */
export async function POST(request: Request) {
  const who = await office(request);
  if (who.refused) return who.refused;
  let body: { action?: unknown; lists?: unknown; fingerprint?: unknown; id?: unknown };
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'Invalid JSON');
  }
  try {
    if (body.action === 'undo') {
      if (!isUuid(body.id)) return apiError(400, 'Choose an import.');
      const { left } = await undoImport(who.service, body.id, who.adminId);
      return NextResponse.json({ ok: true, ready: true, left, last: await lastImport(who.service) });
    }
    const lists = readLists(body.lists);
    if (!lists) return apiError(400, 'Those lists could not be read. Copy them again from Excel.');
    if (body.action === 'check') {
      const { plan, print } = fingerprint(lists, await loadWorld(who.service), who.owner);
      return NextResponse.json({ ok: true, ready: true, preview: plan.preview, fingerprint: print });
    }
    if (body.action === 'save') {
      if (typeof body.fingerprint !== 'string') return apiError(400, 'Check the lists first.');
      const summary = await saveLists(who.service, lists, { owner: who.owner, adminId: who.adminId, seen: body.fingerprint });
      return NextResponse.json({ ok: true, ready: true, summary, last: await lastImport(who.service) });
    }
    return apiError(400, 'Unknown action.');
  } catch (error) {
    return answer(error);
  }
}
