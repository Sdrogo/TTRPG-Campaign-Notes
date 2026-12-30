import { useMutation } from '@tanstack/react-query';
import { act, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useSendEach } from '../../hooks/useSendEach';
import { notifyError } from '../../lib/notify';
import { renderHookWithProviders } from '../utils';

vi.mock('../../lib/notify', () => ({ notifyError: vi.fn() }));

function setup() {
  const answers: Record<string, { resolve: (saved: string) => void; reject: (error: Error) => void }> = {};
  const hook = renderHookWithProviders(() =>
    useSendEach(
      useMutation({
        mutationFn: (change: string) =>
          new Promise<string>((resolve, reject) => {
            answers[change] = { resolve, reject };
          }),
      }),
    ),
  );
  return { ...hook, answers };
}

it('answers every one of several overlapping changes', async () => {
  const { result, answers } = setup();
  const saved = vi.fn();
  act(() => {
    result.current('a', saved);
    result.current('b', saved);
    result.current('c', saved);
  });
  await waitFor(() => expect(Object.keys(answers)).toHaveLength(3));
  const error = new Error('no');

  await act(async () => {
    answers.a.resolve('A');
    answers.b.reject(error);
    answers.c.resolve('C');
  });

  expect(saved.mock.calls).toEqual([['A'], ['C']]);
  expect(notifyError).toHaveBeenCalledExactlyOnceWith(error);
});

it('leaves a page that has gone alone', async () => {
  const { result, answers, unmount } = setup();
  const saved = vi.fn();
  act(() => result.current('a', saved));
  await waitFor(() => expect(answers.a).toBeDefined());
  unmount();

  await act(async () => answers.a.resolve('A'));

  expect(saved).not.toHaveBeenCalled();
});
