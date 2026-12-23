/**
 * 最初のログインの流れを、何度でも最初から試すための道具（デモ専用。`make first-login`）。
 * デモのオーナーとして新しい招待を1つ作り、そのリンクを開く。招待は使い切りなので、試すたびに動かす。
 */
import { spawn } from 'node:child_process';

const api = process.env.DEMO_API ?? 'http://localhost:3011';
const web = process.env.DEMO_WEB ?? 'https://localhost:4173';

const signedIn = await fetch(`${api}/api/auth/sign-in/email`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: web },
  body: JSON.stringify({ email: 'demo@example.com', password: 'familytree1' }),
});
if (!signedIn.ok) throw new Error(`デモのオーナーでログインできません（${signedIn.status}）`);
const cookie = signedIn.headers
  .getSetCookie()
  .map((entry) => entry.split(';')[0])
  .join('; ');

const invited = await fetch(`${api}/api/v1/invitations`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: web, cookie },
  body: JSON.stringify({
    email: `first-${Date.now().toString(36)}@example.com`,
    role: 'editor',
    locale: 'ja',
    sendEmail: false,
  }),
});
if (!invited.ok) throw new Error(`招待を作れません（${invited.status}）`);
const { url } = (await invited.json()) as { url: string };
const link = `${web}/invite/${url.split('/invite/')[1]}`;

console.log(`\n  ${link}\n`);
console.log('  名前とパスワード（8文字以上）は、好きなものを入れてください。');
console.log('  もう一度最初から試すときは、このコマンドをもう一度動かします。\n');
if (!process.argv.includes('--no-open'))
  spawn('xdg-open', [link], { detached: true, stdio: 'ignore' })
    .on('error', () => undefined)
    .unref();
