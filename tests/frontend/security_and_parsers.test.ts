import { describe, expect, it } from 'vitest';
import { classifyFileKind, isAllowedUploadFile } from '../../src/lib/mediaVault';
import { can, DEFAULT_MEMBER_PERMISSIONS, Permission } from '../../src/lib/permissions';
import {
  extractFirstUrl,
  extractYouTubeId,
  isSafeHttpUrl,
  isSafeUrl,
  splitCodeBlocks,
} from '../../src/lib/sanitize';
import { parseDurationMs, parseSlashCommand } from '../../src/lib/slashCommands';
import { createTwoFactorSetup } from '../../src/lib/totp';
import type { Channel, Server } from '../../src/types';

describe('URL validation & open-redirect defenses', () => {
  it('blocks javascript:, data:, vbscript:, file:, and protocol-relative URLs', () => {
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUrl('java\nscript:alert(1)')).toBe(false);
    expect(isSafeUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeUrl('//evil.example/phish')).toBe(false);
    expect(isSafeUrl('/\\evil.example/phish')).toBe(false);
    expect(isSafeHttpUrl('blob:https://closestream.app/abc-123')).toBe(false);
    expect(isSafeHttpUrl('//evil.example/phish')).toBe(false);
  });

  it('allows safe http(s) URLs and blob URLs only where permitted', () => {
    expect(isSafeUrl('https://closestream.app/watch/123')).toBe(true);
    expect(isSafeUrl('http://localhost:3000/invite/abc')).toBe(true);
    expect(isSafeUrl('blob:https://closestream.app/abc-123')).toBe(true);
    expect(isSafeHttpUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
  });

  it('extracts safe first URLs and YouTube IDs without allowing script URLs', () => {
    expect(extractFirstUrl('watch this javascript:alert(1)')).toBeNull();
    expect(extractFirstUrl('check https://example.com/movie.mp4 now')).toBe(
      'https://example.com/movie.mp4'
    );
    expect(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeId('https://youtube.com/shorts/abcdefghijk')).toBe('abcdefghijk');
    expect(extractYouTubeId('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
  });

  it('splits fenced code blocks cleanly without swallowing surrounding text', () => {
    const segs = splitCodeBlocks('before\n```ts\nconst x = 1;\n```\nafter');
    expect(segs).toEqual([
      { type: 'text', content: 'before\n' },
      { type: 'code', language: 'ts', content: 'const x = 1;' },
      { type: 'text', content: '\nafter' },
    ]);
  });
});

describe('Upload extension filtering & media classification', () => {
  const fakeFile = (name: string, size = 1024, type = 'application/octet-stream'): File =>
    ({ name, size, type } as File);

  it('blocks executable and active browser-script extensions', () => {
    for (const name of [
      'payload.exe',
      'run.bat',
      'drop.sh',
      'evil.html',
      'evil.htm',
      'xss.svg',
      'bad.js',
      'mod.mjs',
      'shell.php',
      'script.ps1',
      'lib.dll',
    ]) {
      expect(isAllowedUploadFile(fakeFile(name)).ok, `${name} should be blocked`).toBe(false);
    }
  });

  it('allows normal media files under size limit and classifies kinds accurately', () => {
    expect(isAllowedUploadFile(fakeFile('movie.mp4', 1024, 'video/mp4')).ok).toBe(true);
    expect(isAllowedUploadFile(fakeFile('song.wav', 1024, 'audio/wav')).ok).toBe(true);
    expect(isAllowedUploadFile(fakeFile('poster.webp', 1024, 'image/webp')).ok).toBe(true);
    expect(isAllowedUploadFile(fakeFile('too-big.mp4', 300 * 1024 * 1024, 'video/mp4')).ok).toBe(false);

    expect(classifyFileKind('', 'clip.mkv')).toBe('video');
    expect(classifyFileKind('', 'track.flac')).toBe('audio');
    expect(classifyFileKind('', 'frame.avif')).toBe('image');
    expect(classifyFileKind('application/pdf', 'notes.pdf')).toBe('document');
  });
});

describe('CSPRNG 2FA recovery codes & slash command bounds', () => {
  it('generates 8 unique XXXX-XXXX recovery codes using unambiguous alphabet', () => {
    const setup = createTwoFactorSetup('audit@closestream.app');
    expect(setup.recoveryCodes).toHaveLength(8);
    expect(new Set(setup.recoveryCodes).size).toBe(8);
    for (const code of setup.recoveryCodes) {
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    }
  });

  it('clamps extreme reminder durations and rejects malformed slash inputs', () => {
    expect(parseDurationMs('0s')).toBe(15 * 60 * 1000);
    expect(parseDurationMs('99999d')).toBe(365 * 24 * 60 * 60 * 1000);
    expect(parseDurationMs('1s')).toBe(1000);
    expect(parseSlashCommand('/watch "https://example.com/v.mp4"')?.command).toBe('watch');
    expect(parseSlashCommand('plain text')).toBeNull();
  });
});

describe('Permission-gated UI invariants', () => {
  const ch: Channel = {
    id: 'ch-priv',
    serverId: 'srv-1',
    name: 'mods-only',
    type: 'text',
    categoryId: 'cat-1',
    categoryName: 'Staff',
    topic: '',
    position: 0,
    unreadCount: 0,
    mentionCount: 0,
    overrides: [
      { roleId: 'role-everyone', allow: 0, deny: Permission.VIEW_CHANNEL | Permission.SEND_MESSAGES },
    ],
  };

  const srv: Server = {
    id: 'srv-1',
    name: 'Private',
    initials: 'PR',
    ownerId: 'u-owner',
    roles: [
      {
        id: 'role-everyone',
        serverId: 'srv-1',
        name: '@everyone',
        color: '#aaa',
        permissions: DEFAULT_MEMBER_PERMISSIONS,
        position: 0,
        isDefault: true,
      },
    ],
    members: [
      { userId: 'u-owner', serverId: 'srv-1', roleIds: [], joinedAt: '2026-01-01T00:00:00Z' },
      { userId: 'u-member', serverId: 'srv-1', roleIds: [], joinedAt: '2026-01-01T00:00:00Z' },
    ],
    channels: [ch],
    invites: [],
    customEmojis: [],
    boostCount: 0,
    boosters: [],
    bans: [],
    collapsedCategories: [],
  };

  it('denies hidden channels to non-privileged members while granting access to owner', () => {
    expect(can({ id: 'u-member' }, srv, ch, Permission.VIEW_CHANNEL)).toBe(false);
    expect(can({ id: 'u-member' }, srv, ch, Permission.SEND_MESSAGES)).toBe(false);
    expect(can({ id: 'u-owner' }, srv, ch, Permission.VIEW_CHANNEL)).toBe(true);
  });
});
