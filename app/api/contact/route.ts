import { NextResponse } from 'next/server';
import { getUserId } from '@/lib/auth';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

const TOPICS = new Set(['Question', 'Bug report', 'Feature request', 'Account help', 'Other']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* Simple sliding-window rate limiter per client IP (5 messages / 10 min) */
const hits = new Map<string, number[]>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 5;

function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'unknown';
}

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_HITS) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 1000) {
    for (const [k, v] of hits) {
      if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
    }
  }
  return false;
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanLine(s: unknown, max: number): string {
  return String(s ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, max);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (rateLimited(ip)) {
    return NextResponse.json({ error: 'Too many messages sent. Please wait a few minutes and try again.' }, { status: 429 });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  // Honeypot check: bots that fill hidden field get a silent success
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return NextResponse.json({ ok: true });
  }

  const name = cleanLine(body.name, 80);
  const email = cleanLine(body.email, 160).toLowerCase();
  const topicRaw = cleanLine(body.topic, 40);
  const topic = TOPICS.has(topicRaw) ? topicRaw : 'Question';
  const message = String(body.message ?? '').trim().slice(0, 4000);

  if (!name || name.length < 2) {
    return NextResponse.json({ error: 'Please enter your name.' }, { status: 400 });
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address so we can reply.' }, { status: 400 });
  }
  if (message.length < 10) {
    return NextResponse.json({ error: 'Please write at least 10 characters in your message.' }, { status: 400 });
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const toEmail = process.env.CONTACT_TO_EMAIL?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'Vibe Hai <onboarding@resend.dev>';

  if (!apiKey || !toEmail) {
    return NextResponse.json(
      { error: 'Contact email is not configured yet. Add RESEND_API_KEY and CONTACT_TO_EMAIL in environment variables.' },
      { status: 503 },
    );
  }

  let accountInfo = 'Guest (not logged in)';
  try {
    const uid = await getUserId();
    if (uid) {
      const [u] = await sql`SELECT id, username, email FROM users WHERE id=${uid}`;
      if (u) accountInfo = `@${cleanLine(u.username, 40)} (id ${u.id}, ${cleanLine(u.email, 160)})`;
    }
  } catch {}

  const subject = `[Vibe Hai · ${topic}] Message from ${name}`;
  const textBody = [
    `Topic: ${topic}`,
    `Name: ${name}`,
    `Email: ${email}`,
    `Account: ${accountInfo}`,
    '',
    'Message:',
    message,
  ].join('\n');

  const htmlBody = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#0e0e12;color:#f2f1ec;border-radius:12px;">
      <h2 style="margin:0 0 16px;font-size:20px;color:#f4566a;">Vibe Hai &middot; ${escHtml(topic)}</h2>
      <p style="margin:4px 0;"><strong>From:</strong> ${escHtml(name)} (${escHtml(email)})</p>
      <p style="margin:4px 0 16px;color:#a9a9b5;font-size:13px;"><strong>Account:</strong> ${escHtml(accountInfo)}</p>
      <div style="padding:16px;background:#15151b;border:1px solid #2a2a34;border-radius:10px;white-space:pre-wrap;line-height:1.55;">${escHtml(message)}</div>
    </div>
  `;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        reply_to: email,
        subject,
        text: textBody,
        html: htmlBody,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = typeof data?.message === 'string' && data.message ? data.message : 'Could not send message right now.';
      return NextResponse.json({ error: msg }, { status: 502 });
    }
    return NextResponse.json({ ok: true, id: data?.id || null });
  } catch {
    return NextResponse.json({ error: 'Could not reach the email service. Please try again shortly.' }, { status: 502 });
  }
}
