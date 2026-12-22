// Security utilities (FR-02 & Section 7.1)
// Detects accidentally pasted Discord tokens (Bot or User tokens) and redacts secrets before logging.

const DISCORD_TOKEN_REGEX =
  /\b(?:mfa\.[a-zA-Z0-9_-]{20,}|[MN][A-Za-z\d]{23,28}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,})\b/g;

export function containsDiscordToken(input: string): boolean {
  DISCORD_TOKEN_REGEX.lastIndex = 0;
  return DISCORD_TOKEN_REGEX.test(input);
}

export function redactSecrets(input: string): string {
  DISCORD_TOKEN_REGEX.lastIndex = 0;
  return input.replace(DISCORD_TOKEN_REGEX, '[REDACTED_DISCORD_TOKEN]');
}

export function safeLog(level: 'info' | 'warn' | 'error', message: string, meta?: Record<string, unknown>) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    msg: redactSecrets(message),
    ...(meta ? { meta: JSON.parse(redactSecrets(JSON.stringify(meta))) } : {}),
  };
  if (level === 'error') {
    console.error(JSON.stringify(payload));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(payload));
  } else {
    console.log(JSON.stringify(payload));
  }
}
