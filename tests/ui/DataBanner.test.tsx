// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { DataBanner } from '../../src/ui/DataBanner';

const ago = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();
const meta = (days: number) => ({ season: 'midnight-s2', patch: '12.0.5', generatedAt: ago(days), maxLevel: 90 });

describe('DataBanner', () => {
  afterEach(cleanup);
  it('shows warning when older than 45 days', () => {
    render(<DataBanner meta={meta(46)} lang="en" />);
    expect(screen.getByText(/midnight-s2/)).toBeTruthy();
    expect(screen.getByRole('status')).toBeTruthy();
  });
  it('shows only the version when fresh', () => {
    render(<DataBanner meta={meta(10)} lang="en" />);
    expect(screen.getByText(/12\.0\.5/)).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('is localised', () => {
    render(<DataBanner meta={meta(60)} lang="uk" />);
    expect(screen.getByRole('status').textContent).toMatch(/старші ніж 45 днів/);
  });
});
