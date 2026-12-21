// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Community, DISCORD_INVITE } from '../../src/ui/Community';

afterEach(cleanup);

describe('Community', () => {
  it('links to the support Discord in a new tab', () => {
    render(<Community lang="uk" />);
    expect(screen.getByRole('heading', { name: 'Спільнота' })).toBeTruthy();
    const link = screen.getByRole('link', { name: /Discord/ });
    expect(link.getAttribute('href')).toBe(DISCORD_INVITE);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });
  it('speaks English too', () => {
    render(<Community lang="en" />);
    expect(screen.getByRole('heading', { name: 'Community' })).toBeTruthy();
    expect(screen.getByText('Support: bugs, ideas, questions')).toBeTruthy();
  });
});
