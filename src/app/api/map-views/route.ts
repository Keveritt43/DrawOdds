import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import { setAccountPreference } from '@/lib/accountPreferences';
import { changeSavedMapViews, MAP_VIEWS_KEY, parseMapViewChange, readSavedMapViews } from '@/lib/savedMapViews';

const response = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET() {
  const id = (await auth())?.user?.id;
  if (!id) return response({ error: 'Sign in to see your map views.' }, 401);
  const user = await db.user.findUnique({ where: { id }, select: { points: true } });
  return response({ owner: id, views: readSavedMapViews(user?.points) });
}

export async function POST(req: Request) {
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin && origin !== 'https://' + req.headers.get('x-forwarded-host')) {
    return response({ error: 'Forbidden' }, 403);
  }
  const id = (await auth())?.user?.id;
  if (!id) return response({ error: 'Sign in to manage your map views.' }, 401);
  const body = await req.json().catch(() => null);
  if (body?.owner !== id) return response({ error: 'Your account changed. Reload and try again.' }, 409);
  const change = parseMapViewChange(body, randomUUID());
  if (!change) return response({ error: 'Enter a valid map view name and settings.' }, 400);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const result = await db.$transaction(async tx => {
        const user = await tx.user.findUniqueOrThrow({ where: { id }, select: { points: true } });
        const result = changeSavedMapViews(readSavedMapViews(user.points), change);
        if (result.views) await setAccountPreference(id, MAP_VIEWS_KEY, result.views, tx);
        return result;
      }, { isolationLevel: 'Serializable' });
      return result.error ? response({ error: result.error }, 409) : response(result);
    } catch (error) {
      const failure = error as { code?: string; meta?: { code?: string } };
      if (failure.code !== 'P2034' && failure.meta?.code !== '40001') throw error;
    }
  }
  return response({ error: 'Your map views were edited elsewhere. Try again.' }, 409);
}
