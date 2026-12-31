import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

// Mock next/navigation
vi.mock('next/navigation', () => ({
  usePathname: vi.fn(() => '/'),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

import Sidebar from '../components/layout/Sidebar';

describe('Sidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders logo and "Model" text', () => {
    render(<Sidebar />);
    expect(screen.getByText('Model')).toBeInTheDocument();
    expect(screen.getByAltText('PolicyEngine')).toBeInTheDocument();
  });

  it('lists the five pages, then the look-up tools', () => {
    render(<Sidebar />);
    expect(screen.getAllByRole('link').slice(1).map(link => link.textContent)).toEqual([
      'How it works', 'What we cover', 'Data', 'Assumptions', 'Checks and limits',
      'Parameters', 'Variables', 'Calibration targets', 'How we build the data',
    ]);
  });

  it('marks the current page', () => {
    render(<Sidebar />);
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('How it works');
  });
});
