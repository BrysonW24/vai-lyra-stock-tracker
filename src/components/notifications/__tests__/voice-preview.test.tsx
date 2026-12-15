// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildTelegramTextForEvent } from '@/lib/notifications/telegram-templates';
import { buildSlackTextForEvent } from '@/lib/notifications/slack-templates';
import { VOICE_PRESETS, voiceFirstName } from '@/lib/notifications/voice';
import { SAMPLE_SIGNAL, VoicePreview } from '../VoicePreview';

afterEach(cleanup);

describe('the same alert before and after delivery', () => {
  it.each(VOICE_PRESETS)('$name uses both production renderers without sending or opening a link', ({ id }) => {
    const name = voiceFirstName({ display_name: '  Kay Jones' });
    expect(name).toBe('Kay');
    render(<VoicePreview voice={id} firstName={name} />);
    const group = screen.getByRole('group', { name: 'Preview channel' });
    const telegram = screen.getByRole('group', { name: 'Telegram example' });
    const expected = new DOMParser().parseFromString(buildTelegramTextForEvent(SAMPLE_SIGNAL, { voice: id, name }), 'text/html');
    expect(telegram.textContent).toBe(expected.body.textContent?.replaceAll('\n', ''));
    expect(telegram.textContent).toContain('78/100');
    expect(telegram.textContent).not.toMatch(/85\/100|linked items/);
    expect(telegram.querySelector('a')).toBeNull();
    expect(telegram.textContent).toContain('Open in Lyra');
    fireEvent.click(within(group).getByRole('button', { name: 'Slack' }));
    const slack = screen.getByRole('group', { name: 'Slack example' });
    const wire = buildSlackTextForEvent(SAMPLE_SIGNAL, { voice: id, name });
    expect(slack.textContent).toBe(wire.replace(':dart:', '🎯').replace(/<[^|>]+\|([^>]+)>/g, '$1').replaceAll('> ', '').replace(/[*_`\n]/g, ''));
    expect(slack.textContent).toContain('Relevance: 78/100');
    expect(slack.querySelector('a')).toBeNull();
    fireEvent.click(within(group).getByRole('button', { name: 'Telegram' }));
    expect(screen.getByRole('group', { name: 'Telegram example' }).textContent).toBe(telegram.textContent);
  });

  it('keeps untrusted names as text and never parses them as HTML', () => {
    const name = '<img/onerror=x> & A';
    const { container } = render(<VoicePreview voice="coach" firstName={name} />);
    expect(screen.getByRole('group', { name: 'Telegram example' }).textContent).toContain(name);
    expect(container.querySelector('[onerror],script')).toBeNull();
    expect(voiceFirstName(null)).toBeUndefined();
  });
});
