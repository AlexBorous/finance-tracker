import { authenticateMobile } from '@/lib/mobile';
import { getDb } from '@/lib/db';
export const dynamic='force-dynamic';
export function DELETE(request: Request) {
  const id=authenticateMobile(request.headers.get('authorization'));
  if (!id) return Response.json({error:'Sign in again.'},{status:401});
  getDb().prepare("UPDATE mobile_devices SET revoked_at=datetime('now') WHERE id=?").run(id);
  return new Response(null,{status:204,headers:{'Cache-Control':'private, no-store'}});
}
