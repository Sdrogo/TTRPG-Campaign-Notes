import { createContext } from 'react';

/**
 * True inside a Section's tool block (spec 60, ticket #476): the block's own
 * heading names the step, so the step frame drops its `h2` and keeps only the
 * actions, on a right-aligned row.
 */
export const InToolBlockContext = createContext(false);
