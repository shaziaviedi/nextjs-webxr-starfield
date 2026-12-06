const input = process.argv[2];
if (!input) throw new Error('Provide the deployed HTTPS URL');
const response = await fetch(input);
const html = await response.text();
const page = new URL(response.url);
const urls = [...new Set([...html.matchAll(/(?:src|href)="([^"]*\/_next\/static\/[^"<>]+)"/g)].map((match) => new URL(match[1].replaceAll('&amp;', '&'), page).href))];
const assets = await Promise.all(urls.map(async (url) => {
  const response = await fetch(url);
  const content = await response.text();
  return { url, status: response.status, bytes: Buffer.byteLength(content), developmentDiagnostics: content.includes('End emulated session') || content.includes('XR input monitor') };
}));
const report = { url: page.href, status: response.status, https: page.protocol === 'https:', server: response.headers.get('server'),
  hsts: response.headers.get('strict-transport-security'), landingPresent: html.includes('Start Experience'), assets,
  note: 'HTTP/asset checks do not verify Vercel CI logs, WebGL execution, WebXR, or Quest hardware.' };
console.log(JSON.stringify(report, null, 2));
if (!response.ok || page.protocol !== 'https:' || assets.some((asset) => asset.status !== 200)) process.exitCode = 1;
