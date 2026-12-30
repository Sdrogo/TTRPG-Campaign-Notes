import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../utils';
import { DocumentCardImages } from '../../components/DocumentCardImages';
import { NEAR_SCREEN_MARGIN } from '../../hooks/useNearScreen';
import type { DocumentImage } from '../../types/document';

const images: DocumentImage[] = [
  { id: 'image-1', url: 'http://a/1.webp', isFavorite: true },
  { id: 'image-2', url: 'http://a/2.webp', isFavorite: false },
];

describe('DocumentCardImages', () => {
  it('renders nothing without images', () => {
    renderWithProviders(<DocumentCardImages images={[]} documentName="Il Cancello" />);

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  // One image needs no carousel, and its alt is just the Document name.
  it('renders a single image on its own', () => {
    renderWithProviders(
      <DocumentCardImages images={[images[0]]} documentName="Il Cancello" />,
    );

    expect(screen.getByAltText('Il Cancello')).toHaveAttribute('src', 'http://a/1.webp');
  });

  // Ticket #534: a card downloads the small copy, not the full file.
  it('shows the small copy when there is one', () => {
    renderWithProviders(
      <DocumentCardImages images={[{ ...images[0], smallUrl: 'http://a/1-small.webp' }]} documentName="Il Cancello" />,
    );

    expect(screen.getByAltText('Il Cancello')).toHaveAttribute('src', 'http://a/1-small.webp');
  });

  it('numbers the images when there are several', () => {
    renderWithProviders(<DocumentCardImages images={images} documentName="Il Cancello" />);

    expect(screen.getByAltText('Il Cancello (1)')).toBeInTheDocument();
    expect(screen.getByAltText('Il Cancello (2)')).toBeInTheDocument();
  });

  // Read-only on the card: managing images stays on the detail page.
  it('offers no delete or favorite controls', () => {
    renderWithProviders(<DocumentCardImages images={images} documentName="Il Cancello" />);

    expect(screen.queryByRole('button', { name: 'Elimina immagine' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Usa come immagine principale' }),
    ).not.toBeInTheDocument();
  });

  // The images fill the card's right half edge to edge, so they're cropped to
  // cover it rather than letterboxed.
  it('crops each image to cover its box', () => {
    renderWithProviders(<DocumentCardImages images={images} documentName="Il Cancello" />);

    for (const img of [screen.getByAltText('Il Cancello (1)'), screen.getByAltText('Il Cancello (2)')]) {
      expect(img).toHaveStyle({ width: '100%', height: '100%', objectFit: 'cover' });
    }
  });

  it('fades the images into the card', () => {
    renderWithProviders(<DocumentCardImages images={[images[0]]} documentName="Il Cancello" />);

    expect(screen.getByTestId('card-image-fade')).toBeInTheDocument();
  });

  // Spec 51: the fade colour is the card's, `--bg-surface` unless the card
  // sets `--card-image-fade`.
  it('fades into the card-set colour, defaulting to --bg-surface', () => {
    renderWithProviders(<DocumentCardImages images={[images[0]]} documentName="Il Cancello" />);

    expect(screen.getByTestId('card-image-fade').getAttribute('style')).toContain(
      'var(--card-image-fade, var(--bg-surface))',
    );
  });
});

// Spec 81: nothing is downloaded until the card comes near the screen, and
// a carousel only gives an image to its current slide and the neighbours.
describe('DocumentCardImages loading (spec 81)', () => {
  const five: DocumentImage[] = [1, 2, 3, 4, 5].map((n) => ({
    id: `image-${n}`,
    url: `http://a/${n}.webp`,
    isFavorite: n === 1,
  }));

  // An IntersectionObserver the test fires by hand: only the card's own
  // (useNearScreen's), never the one Embla sets up for the carousel.
  let fire: ((top: number) => void) | null = null;
  class ManualObserver {
    callback: IntersectionObserverCallback;
    nearScreen: boolean;
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.callback = callback;
      this.nearScreen = options?.rootMargin === NEAR_SCREEN_MARGIN;
    }
    observe(target: Element) {
      if (!this.nearScreen) return;
      fire = (top) =>
        act(() =>
          this.callback(
            [{ isIntersecting: true, target, boundingClientRect: { top, bottom: top + 100 } } as unknown as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          ),
        );
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }

  beforeEach(() => {
    fire = null;
    vi.stubGlobal('IntersectionObserver', ManualObserver);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('requests no image until the card is near the screen', () => {
    renderWithProviders(<DocumentCardImages images={[images[0]]} documentName="Il Cancello" />);

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByTestId('card-image-pending')).toBeInTheDocument();

    fire!(0);
    expect(screen.getByAltText('Il Cancello')).toHaveAttribute('src', 'http://a/1.webp');
  });

  it('puts the images of cards on screen first', () => {
    renderWithProviders(<DocumentCardImages images={[images[0]]} documentName="Il Cancello" />);
    fire!(0);
    expect(screen.getByAltText('Il Cancello')).toHaveAttribute('fetchpriority', 'high');
  });

  it('lets cards just below the screen wait', () => {
    renderWithProviders(<DocumentCardImages images={[images[0]]} documentName="Il Cancello" />);
    fire!(window.innerHeight + 50);
    expect(screen.getByAltText('Il Cancello')).toHaveAttribute('fetchpriority', 'low');
  });

  it('gives an image only to the current slide and its neighbours', () => {
    renderWithProviders(<DocumentCardImages images={five} documentName="Il Cancello" />);
    fire!(0);

    // Slide 1 is current; 2 is next and 5 is previous (the carousel loops).
    expect(screen.getByAltText('Il Cancello (1)')).toHaveAttribute('src', 'http://a/1.webp');
    expect(screen.getByAltText('Il Cancello (2)')).toBeInTheDocument();
    expect(screen.getByAltText('Il Cancello (5)')).toBeInTheDocument();
    expect(screen.queryByAltText('Il Cancello (3)')).not.toBeInTheDocument();
    expect(screen.queryByAltText('Il Cancello (4)')).not.toBeInTheDocument();
  });

  it('loads the next slides as the carousel moves', async () => {
    renderWithProviders(<DocumentCardImages images={five} documentName="Il Cancello" />);
    fire!(0);

    await userEvent.click(screen.getAllByRole('button', { name: /next|successiv/i })[0]);

    expect(await screen.findByAltText('Il Cancello (3)')).toHaveAttribute('src', 'http://a/3.webp');
  });

  // With three images every slide is already a neighbour; moving changes nothing.
  it('keeps every image of a short carousel as it moves', async () => {
    renderWithProviders(<DocumentCardImages images={five.slice(0, 3)} documentName="Il Cancello" />);
    fire!(0);

    await userEvent.click(screen.getAllByRole('button', { name: /next|successiv/i })[0]);

    for (const n of [1, 2, 3]) {
      expect(screen.getByAltText(`Il Cancello (${n})`)).toHaveAttribute('src', `http://a/${n}.webp`);
    }
  });
});
