import { useState } from 'react';
import { Box } from '@mantine/core';
import { Carousel } from '@mantine/carousel';
import type { DocumentImage } from '../types/document';
import { useTranslation } from 'react-i18next';
import { smallImageUrl } from '../lib/images';
import { useNearScreen } from '../hooks/useNearScreen';

// The whole card is a link (see `DocumentCard`), which sits above the images
// so clicking one opens the Document. The carousel's own controls have to
// come back out on top of it, or they'd just navigate too.
const ABOVE_CARD_LINK = 2;

// The panel's left edge fades into the card's own background, so the image
// melts into the card instead of ending on a seam. A card whose background
// isn't `--bg-surface` (a DocumentCard's, see `.document-card`) sets
// `--card-image-fade` to its own colour, as a RoomCard does (spec 51).
const FADE_COLOR = 'var(--card-image-fade, var(--bg-surface))';
const FADE_INTO_CARD = `linear-gradient(to right, ${FADE_COLOR} 0%, color-mix(in srgb, ${FADE_COLOR} 55%, transparent) 20%, transparent 50%)`;

interface DocumentCardImagesProps {
  images: DocumentImage[];
  documentName: string;
}

/** Fill the box it's placed in with the Document's images, in their supplied
 *  order (normally favorite first), cropped to cover it edge to edge, with the
 *  left edge fading into the card. Multiple images use a carousel. Returns
 *  null when there are no images. Read-only: managing them (adding, deleting,
 *  moving the favorite) stays on the detail page. */
export function DocumentCardImages({ images, documentName }: DocumentCardImagesProps) {
  const { t } = useTranslation();
  // Spec 81: a card downloads nothing until it comes near the screen, and
  // the cards on screen when the page opens go first.
  const [boxRef, { near, onScreen }] = useNearScreen<HTMLDivElement>();
  // Slides that may show an image: the current one and its neighbours (so an
  // arrow shows the next one at once), plus every slide already visited.
  const [reached, setReached] = useState<ReadonlySet<number>>(() => withNeighbours(new Set(), 0, images.length));
  const priority = onScreen ? 'high' : 'low';

  if (images.length === 0) {
    return null;
  }

  return (
    <Box ref={boxRef} pos="relative" h="100%" bg="var(--bg-base)">
      {images.length === 1 ? (
        <CardImage image={images[0]} alt={documentName} load={near} priority={priority} />
      ) : (
        <Carousel
          height="100%"
          withIndicators
          // Dragging would fight the card's link overlay, so the arrows - kept
          // visible rather than shown on hover, since a touch screen has none -
          // are the way through the images.
          emblaOptions={{ loop: true, watchDrag: false }}
          onSlideChange={(index) => setReached((before) => withNeighbours(before, index, images.length))}
          styles={{
            root: { height: '100%' },
            controls: { zIndex: ABOVE_CARD_LINK, opacity: 1 },
            indicators: { zIndex: ABOVE_CARD_LINK },
            indicator: { width: 10, height: 3 },
          }}
        >
          {images.map((image, index) => (
            <Carousel.Slide key={image.id}>
              <CardImage
                image={image}
                alt={t('images.numbered', { name: documentName, index: index + 1 })}
                load={near && reached.has(index)}
                // Only the first slide is visible at once; the others can wait.
                priority={index === 0 ? priority : 'low'}
              />
            </Carousel.Slide>
          ))}
        </Carousel>
      )}
      <Box
        data-testid="card-image-fade"
        pos="absolute"
        inset={0}
        style={{ background: FADE_INTO_CARD, pointerEvents: 'none' }}
      />
    </Box>
  );
}

/** `reached` plus `index` and the slides either side of it (the carousel
 *  loops, so the first and last are neighbours). Returns `reached` itself
 *  when nothing is new, so the state doesn't change. */
function withNeighbours(reached: ReadonlySet<number>, index: number, count: number): ReadonlySet<number> {
  const wanted = [index, (index + 1) % count, (index - 1 + count) % count];
  if (wanted.every((i) => reached.has(i))) return reached;
  return new Set([...reached, ...wanted]);
}

/** An image cropped to cover its box, anchored at the top so a portrait's
 *  face survives the crop. Until `load`, an empty box of the same size
 *  (spec 81): no request is made for it. */
function CardImage({
  image,
  alt,
  load,
  priority,
}: {
  image: DocumentImage;
  alt: string;
  load: boolean;
  priority: 'high' | 'low';
}) {
  if (!load) {
    return <Box w="100%" h="100%" data-testid="card-image-pending" />;
  }
  return (
    <Box
      component="img"
      src={smallImageUrl(image)}
      alt={alt}
      fetchPriority={priority}
      draggable={false}
      w="100%"
      h="100%"
      style={{ display: 'block', objectFit: 'cover', objectPosition: 'center top' }}
    />
  );
}
