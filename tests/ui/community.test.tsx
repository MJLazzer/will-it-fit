// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Community, DiscordFab, DISCORD_INVITE } from '../../src/ui/Community';

afterEach(cleanup);

describe('Discord links', () => {
  it('the floating button opens the support Discord in a new tab', () => {
    render(<DiscordFab lang="uk" />);
    const link = screen.getByRole('link', { name: /Discord/ });
    expect(link.getAttribute('href')).toBe(DISCORD_INVITE);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });
  it('the footer line speaks both languages', () => {
    render(<Community lang="uk" />);
    const link = screen.getByRole('link', { name: 'Пишіть у наш Discord' });
    expect(link.getAttribute('href')).toBe(DISCORD_INVITE);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    cleanup();
    render(<Community lang="en" />);
    expect(screen.getByRole('link', { name: 'Tell us on Discord' })).toBeTruthy();
  });
});

describe('About', () => {
  it('says it is a fan project, names the data and what the page contacts, in both languages', () => {
    const { container } = render(<Community lang="en" />);
    for (const s of [/not affiliated/, /SimulationCraft/, /stays in your browser/, /fonts from Google/]) expect(container.textContent).toMatch(s);
    cleanup();
    expect(render(<Community lang="uk" />).container.textContent).toMatch(/не пов’язаний із Blizzard/);
  });
});
