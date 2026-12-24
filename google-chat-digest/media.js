/**
 * What a topic can show besides text. The media comes from the messages the
 * summary cites, never from an address the model wrote.
 */

/** Hosts whose pictures load by themselves; any other address could tell a sender that the digest was opened. */
const PICTURE_HOSTS = /^(?:media\d*\.giphy\.com|i\.giphy\.com|(?:media\d*|c)\.tenor\.com|lh\d\.googleusercontent\.com)$/;
const MAX_MEDIA = 6;

const kindOf = (mime) => (/^(image|video|audio)\//.exec(mime)?.[1] ?? 'file');
const driveThumb = (id) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w640`;

/** The message in Google Chat: `spaces/S/messages/THREAD.MESSAGE`. */
export function chatLink({ id, direct }) {
  const [, space, , message = ''] = id.split('/');
  const [thread, reply] = message.split('.');
  const path = [direct ? 'dm' : 'room', space, ...(reply ? [thread, reply] : [])].map(encodeURIComponent);
  return `https://chat.google.com/${path.join('/')}`;
}

function linkMedia(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '');
  const video = host === 'youtu.be' ? url.pathname.slice(1) : host === 'youtube.com' ? url.searchParams.get('v') : null;
  if (video && /^[\w-]{6,20}$/.test(video)) return { kind: 'video', name: 'YouTube', url: address, thumb: `https://i.ytimg.com/vi/${video}/hqdefault.jpg` };
  const file = /^(?:drive|docs)\.google\.com$/.test(host) ? /\/d\/([\w-]{20,})/.exec(url.pathname)?.[1] ?? url.searchParams.get('id') : null;
  if (file) return { kind: 'file', name: host === 'docs.google.com' ? 'Google Docs' : 'Google Drive', url: address, thumb: driveThumb(file) };
  if (PICTURE_HOSTS.test(host)) return { kind: 'image', name: host, url: address, thumb: address };
  return null;
}

export function mediaOf(messages) {
  const media = new Map();
  for (const message of messages) {
    for (const { name, mime, driveId } of message.attachments) {
      const url = driveId ? `https://drive.google.com/open?id=${encodeURIComponent(driveId)}` : chatLink(message);
      media.set(`${url}#${name}`, { kind: kindOf(mime), name, url, thumb: driveId ? driveThumb(driveId) : null });
    }
    for (const link of message.links) {
      const item = linkMedia(link);
      if (item) media.set(link, item);
    }
  }
  return [...media.values()].slice(0, MAX_MEDIA);
}
