// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ItemIcon, iconUrl } from '../../src/ui/ItemIcon';

afterEach(cleanup);

describe('ItemIcon', () => {
  it('renders the Wowhead medium URL', () => {
    const { container } = render(<ItemIcon icon="inv_x" quality={4} />);
    expect(container.querySelector('img')!.getAttribute('src')).toBe('https://wow.zamimg.com/images/wow/icons/medium/inv_x.jpg');
    expect(iconUrl('')).toBeNull();
  });
  it('empty icon renders the placeholder', () => {
    render(<ItemIcon icon="" quality={3} />);
    expect(screen.getByTestId('icon-placeholder')).toBeTruthy();
  });
  it('falls back to a placeholder on image error', () => {
    const { container } = render(<ItemIcon icon="inv_x" quality={4} />);
    fireEvent.error(container.querySelector('img')!);
    expect(screen.getByTestId('icon-placeholder')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });
});
