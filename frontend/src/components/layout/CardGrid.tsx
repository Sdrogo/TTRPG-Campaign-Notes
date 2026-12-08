import type { ReactNode } from 'react';
import { Box } from '@mantine/core';

/**
 * The cards grid of the Documents, Room home, Section and Maps pages
 * (`.documents-grid`, index.css). It takes its columns from the width of the
 * space it sits in, not from the screen's (ticket 84 Decision 5), so in the
 * left half of the split view it drops to two columns, then one, instead of
 * squeezing three. The wrapper is the size container the grid's rules ask
 * about; it holds nothing else, so nothing fixed inside it moves.
 */
export function CardGrid({
  children,
  className,
  'data-tour': dataTour,
}: {
  children: ReactNode;
  className?: string;
  'data-tour'?: string;
}) {
  return (
    <div className="card-grid-scope">
      <Box className={className ? `documents-grid ${className}` : 'documents-grid'} data-tour={dataTour}>
        {children}
      </Box>
    </div>
  );
}
