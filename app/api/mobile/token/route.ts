import { exchangeMobileCode } from '@/lib/mobile';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return Response.json({error:'JSON required.'},{status:415});
  // Bound streaming input before parsing; codes never appear in query strings.
  const reader = request.body?.getReader();
  if (!reader) return Response.json({error:'Invalid request.'},{status:400});
  let text = '';
  const decoder = new TextDecoder();
  try {
    let size = 0;
    while (true) {
      const chunk = await reader.read(); if (chunk.done) break;
      size += chunk.value.length;
      if (size > 2048) { await reader.cancel(); return Response.json({error:'Request too large.'},{status:413}); }
      text += decoder.decode(chunk.value,{stream:true});
    }
    text += decoder.decode();
    const body:unknown=JSON.parse(text);
    if (!body || typeof body!=='object' || !('code' in body) || !('codeVerifier' in body) || typeof body.code!=='string' || typeof body.codeVerifier!=='string') throw new Error();
    const device=exchangeMobileCode(body.code,body.codeVerifier);
    if (!device) return Response.json({error:'Sign-in expired or was already used. Start again in the app.'},{status:401});
    return Response.json({version:1,accessToken:device.token,deviceId:device.id,expiresAt:device.expiresAt,tokenType:'Bearer'}, {headers:{'Cache-Control':'private, no-store'}});
  } catch {
    return Response.json({error:'Invalid sign-in request.'},{status:400});
  } finally { reader.releaseLock(); }
}
