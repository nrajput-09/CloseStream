export interface SlashCommandDef {
  name: string;
  usage: string;
  description: string;
  category: 'chat' | 'cinema' | 'bot';
}

export interface ParsedSlashCommand {
  command: string;
  argsText: string;
  parts: string[];
}

const DEFAULT_COMMANDS: SlashCommandDef[] = [
  {
    name: 'poll',
    usage: '/poll "Question?" "Option A" "Option B"',
    description: 'Create an interactive poll right in chat',
    category: 'chat',
  },
  {
    name: 'roll',
    usage: '/roll 2d6',
    description: 'Roll dice (defaults to 1d6, supports NdM)',
    category: 'chat',
  },
  {
    name: 'shrug',
    usage: '/shrug [message]',
    description: 'Append ¯\\_(ツ)_/¯ to your message',
    category: 'chat',
  },
  {
    name: 'me',
    usage: '/me grabs warm popcorn',
    description: 'Send a cinematic action emote',
    category: 'chat',
  },
  {
    name: 'remind',
    usage: '/remind 15m Check the popcorn',
    description: 'Schedule a reminder (15m, 1h, tomorrow)',
    category: 'chat',
  },
  {
    name: 'watch',
    usage: '/watch <url>',
    description: 'Start a synced Watch Party with a video URL',
    category: 'cinema',
  },
  {
    name: 'nick',
    usage: '/nick <new display name>',
    description: 'Update your display nickname in this crew',
    category: 'chat',
  },
  {
    name: 'movie',
    usage: '/movie [suggest | trivia]',
    description: 'Ask MovieBot for a curated recommendation or trivia',
    category: 'bot',
  },
];

class SlashCommandRegistry {
  private commands: SlashCommandDef[] = [...DEFAULT_COMMANDS];

  register(def: SlashCommandDef): void {
    const existing = this.commands.findIndex((c) => c.name === def.name);
    if (existing >= 0) this.commands[existing] = def;
    else this.commands.push(def);
  }

  list(): SlashCommandDef[] {
    return [...this.commands];
  }

  filter(input: string): SlashCommandDef[] {
    if (!input.startsWith('/')) return [];
    const token = input.slice(1).split(/\s+/)[0].toLowerCase();
    return this.commands.filter((c) => c.name.startsWith(token));
  }
}

export const commandRegistry = new SlashCommandRegistry();

export function parseSlashCommand(input: string): ParsedSlashCommand | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) return null;
  const match = trimmed.match(/^\/([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  const command = match[1].toLowerCase();
  const argsText = (match[2] || '').trim();
  const parts: string[] = [];
  const quoteRegex = /"([^"]+)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = quoteRegex.exec(argsText)) !== null) {
    parts.push(m[1] ?? m[2]);
  }
  return { command, argsText, parts };
}

export function rollDiceNotation(expr: string): {
  count: number;
  sides: number;
  rolls: number[];
  total: number;
} {
  const m = expr.trim().match(/^(\d{1,2})?d(\d{1,4})$/i);
  const count = Math.min(20, Math.max(1, m && m[1] ? Number(m[1]) : 1));
  const sides = Math.min(1000, Math.max(2, m && m[2] ? Number(m[2]) : 6));
  const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
  const total = rolls.reduce((a, b) => a + b, 0);
  return { count, sides, rolls, total };
}

const MIN_DURATION_MS = 1000;
const MAX_DURATION_MS = 365 * 24 * 60 * 60 * 1000;

export function parseDurationMs(token: string): number {
  const clean = token.trim().toLowerCase();
  if (clean === 'tomorrow') return 24 * 60 * 60 * 1000;
  const match = clean.match(/^(\d+)(s|m|h|d)$/);
  if (!match) return 15 * 60 * 1000;
  const val = Number(match[1]);
  let ms = 15 * 60 * 1000;
  switch (match[2]) {
    case 's':
      ms = val * 1000;
      break;
    case 'm':
      ms = val * 60 * 1000;
      break;
    case 'h':
      ms = val * 60 * 60 * 1000;
      break;
    case 'd':
      ms = val * 24 * 60 * 60 * 1000;
      break;
    default:
      ms = 15 * 60 * 1000;
  }
  if (!Number.isFinite(ms) || ms <= 0) return 15 * 60 * 1000;
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, ms));
}
