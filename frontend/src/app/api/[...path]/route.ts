import { NextRequest, NextResponse } from 'next/server';

const BACKEND_BASE = (
  process.env.BACKEND_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:8080/api'
)
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '');

function rewriteSetCookieForHttp(cookieHeader: string): string {
  return cookieHeader
    .replace(/;\s*Secure/gi, '')
    .replace(/;\s*SameSite=None/gi, '; SameSite=Lax');
}

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const { path } = await context.params;
  const targetPath = path.join('/');
  const targetUrl = `${BACKEND_BASE}/api/${targetPath}${req.nextUrl.search}`;

  const forwardHeaders = new Headers();
  const passthroughHeaders = [
    'accept',
    'content-type',
    'authorization',
    'cookie',
    'x-xsrf-token',
    'x-requested-with',
    'x-forwarded-for',
    'x-forwarded-proto',
    'x-real-ip',
  ];
  for (const name of passthroughHeaders) {
    const value = req.headers.get(name);
    if (value) {
      forwardHeaders.set(name, value);
    }
  }
  if (!forwardHeaders.has('x-forwarded-for')) {
    const realIp = req.headers.get('x-real-ip');
    if (realIp) {
      forwardHeaders.set('x-forwarded-for', realIp);
    }
  }

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? await req.arrayBuffer() : undefined;

  let backendRes: Response;
  try {
    backendRes = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: 'manual',
      signal: targetPath.endsWith('/front-desk-stream') ? req.signal : AbortSignal.timeout(30_000),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'Bad Gateway',
        message: `Unable to reach backend server at ${BACKEND_BASE}.`,
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 502 },
    );
  }

  const resHeaders = new Headers();
  const copyHeaders = ['content-type', 'content-disposition', 'cache-control'];
  for (const name of copyHeaders) {
    const value = backendRes.headers.get(name);
    if (value) {
      resHeaders.set(name, value);
    }
  }

  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const isHttp = (forwardedProto || req.nextUrl.protocol.replace(':', '').toLowerCase()) === 'http';
  const setCookies =
    typeof backendRes.headers.getSetCookie === 'function'
      ? backendRes.headers.getSetCookie()
      : [];

  if (setCookies.length > 0) {
    for (const cookie of setCookies) {
      resHeaders.append('set-cookie', isHttp ? rewriteSetCookieForHttp(cookie) : cookie);
    }
  } else {
    const singleSetCookie = backendRes.headers.get('set-cookie');
    if (singleSetCookie) {
      resHeaders.append(
        'set-cookie',
        isHttp ? rewriteSetCookieForHttp(singleSetCookie) : singleSetCookie,
      );
    }
  }

  const contentType = backendRes.headers.get('content-type') || '';
  if (contentType.includes('text/event-stream') && backendRes.body) {
    resHeaders.set('cache-control', 'no-cache, no-transform');
    resHeaders.set('connection', 'keep-alive');
    return new NextResponse(backendRes.body, {
      status: backendRes.status,
      headers: resHeaders,
    });
  }

  if (backendRes.status === 204 || backendRes.status === 205 || backendRes.status === 304) {
    return new NextResponse(null, {
      status: backendRes.status,
      headers: resHeaders,
    });
  }

  const responseBody = await backendRes.arrayBuffer();
  const isWakeStatus = backendRes.status === 429 || backendRes.status === 502 || backendRes.status === 503 || backendRes.status === 504;
  if (isWakeStatus && !contentType.includes('application/json')) {
    const retryAfter = backendRes.headers.get('retry-after');
    const renderRouting = backendRes.headers.get('x-render-routing');
    const rawText = new TextDecoder().decode(responseBody).trim().slice(0, 240);
    const outHeaders = new Headers();
    if (retryAfter) outHeaders.set('retry-after', retryAfter);
    if (renderRouting) outHeaders.set('x-render-routing', renderRouting);
    return NextResponse.json(
      {
        error: backendRes.status === 429 ? 'Too Many Requests' : 'Service Unavailable',
        message: 'Server is waking up. Please wait a moment and try again.',
        waking: true,
        upstreamStatus: backendRes.status,
        retryAfter: retryAfter || undefined,
        renderRouting: renderRouting || undefined,
        upstreamDetail: rawText || undefined,
      },
      { status: backendRes.status, headers: outHeaders },
    );
  }
  return new NextResponse(responseBody, {
    status: backendRes.status,
    headers: resHeaders,
  });
}

export async function GET(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}

export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}

export async function PUT(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}

export async function OPTIONS(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}
