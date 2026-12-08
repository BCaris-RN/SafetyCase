#!/usr/bin/env node
// PreToolUse guard for Kiro shell tool calls. Cross-platform (Windows, macOS, Linux).
// Kiro sends the hook event as JSON on stdin. Exit code 2 blocks the call and the
// message on stderr goes back to the agent. Exit 0 lets the call through.

const RULES = [
  [/\bgit\s+push\b[^\n]*(--force\b|--force-with-lease|\s-f(\s|$))/i, 'force push'],
  [/\bgit\s+push\b[^\n]*(\s(origin\s+)?main(\s|$)|:main(\s|$))/i, 'push to main'],
  [/\bgh\s+(auth|secret|api)\b/i, 'gh admin or raw API call'],
  [/\bgh\s+repo\s+edit\b/i, 'gh repo settings change'],
  [/\bgh\s+pr\s+(merge|review)\b/i, 'merging or approving a PR'],
  [/(^|[\s;&|("'`])(curl|wget|Invoke-WebRequest|iwr|Invoke-RestMethod|irm)(\.exe)?(\s|$)/i, 'outbound download'],
  [/\brm\s+-rf\s+(\/|~)/i, 'recursive delete of a root or home folder'],
  [/\bforge\s+(deploy|install|uninstall)\b[^\n]*(-e|--environment)[\s=]+production\b/i, 'production deploy or install'],
];

function commandFrom(raw) {
  try {
    const event = JSON.parse(raw);
    const input = event && event.tool_input;
    if (typeof input === 'string') return input;
    if (input && typeof input.command === 'string') return input.command;
    if (input) return JSON.stringify(input);
  } catch {
    // Not JSON: fall through and check the raw text.
  }
  return raw;
}

const chunks = [];
process.stdin.on('data', (chunk) => chunks.push(chunk));
process.stdin.on('end', () => {
  const command = commandFrom(Buffer.concat(chunks).toString('utf8'));
  for (const [pattern, label] of RULES) {
    if (pattern.test(command)) {
      console.error(`Blocked by scripts/kiro-guard.mjs (${label}). This command is reserved for the founder. Stop and ask.`);
      process.exit(2);
    }
  }
  process.exit(0);
});
