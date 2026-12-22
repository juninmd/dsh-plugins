/**
 * Servers offered with one click. Remote addresses belong to each vendor and
 * were checked on 2026-12-22; local packages are pinned so a new release only
 * runs here after a review.
 */

const remote = (id, name, url, auth, headers = {}) => ({ id, name, auth, entry: { name: id, url, headers } });
const local = (id, name, args) => ({ id, name, auth: 'local', entry: { name: id, command: 'npx', args: ['-y', ...args], env: {}, cwd: '' } });

export const CATALOG = [
  remote('github', 'GitHub', 'https://api.githubcopilot.com/mcp/', 'token', { Authorization: 'Bearer ${GITHUB_TOKEN}' }),
  remote('notion', 'Notion', 'https://mcp.notion.com/mcp', 'oauth'),
  remote('linear', 'Linear', 'https://mcp.linear.app/mcp', 'oauth'),
  remote('sentry', 'Sentry', 'https://mcp.sentry.dev/mcp', 'oauth'),
  remote('atlassian', 'Jira & Confluence', 'https://mcp.atlassian.com/v1/mcp', 'oauth'),
  remote('supabase', 'Supabase', 'https://mcp.supabase.com/mcp', 'oauth'),
  remote('context7', 'Context7', 'https://mcp.context7.com/mcp', 'none'),
  remote('deepwiki', 'DeepWiki', 'https://mcp.deepwiki.com/mcp', 'none'),
  remote('huggingface', 'Hugging Face', 'https://huggingface.co/mcp', 'none'),
  remote('microsoft-learn', 'Microsoft Learn', 'https://learn.microsoft.com/api/mcp', 'none'),
  local('playwright', 'Playwright', ['@playwright/mcp@0.0.88']),
  local('filesystem', 'Filesystem', ['@modelcontextprotocol/server-filesystem@2.5.0', '${folder}']),
];
