import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { TrailLink } from '../../components/TrailLink';

function Where() {
  const location = useLocation();
  return <output>{JSON.stringify(location.state)}</output>;
}

function renderAt(path: string, state: unknown, linkState?: unknown) {
  render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path="/rooms/r1/documents/d1" element={<TrailLink to="/rooms/r1/documents/d2" state={linkState}>open</TrailLink>} />
        <Route path="/rooms/r1/documents/d2" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('TrailLink', () => {
  // Ticket 84 Decision 2: every in-Room opener carries the back trail.
  it('puts the current page on the trail of the page it opens', async () => {
    renderAt('/rooms/r1/documents/d1', { from: '/rooms/r1' });

    await userEvent.setup().click(screen.getByRole('link', { name: 'open' }));

    expect(JSON.parse(screen.getByRole('status').textContent!)).toEqual({
      from: '/rooms/r1/documents/d1',
      backStack: ['/rooms/r1'],
    });
  });

  it('keeps a state given by the caller', async () => {
    renderAt('/rooms/r1/documents/d1', null, { from: '/elsewhere' });

    await userEvent.setup().click(screen.getByRole('link', { name: 'open' }));

    expect(JSON.parse(screen.getByRole('status').textContent!)).toEqual({ from: '/elsewhere' });
  });
});
