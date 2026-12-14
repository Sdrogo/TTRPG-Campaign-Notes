import { Badge, Box, Group, Text, VisuallyHidden } from '@mantine/core';
import { CheckIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { colorValue } from '../../lib/maps';
import type { ClockStep } from '../../lib/clocks';
import type { MapColor } from '../../types/map';

/**
 * A clock's steps in order (#452 AC2): the reached ones filled in the clock's
 * colour with a check, the others numbered, and "A che punto è" on the last
 * reached one. A step left without words reads "Tappa N".
 */
export function ClockStepList({ steps, color }: { steps: ClockStep[]; color: MapColor }) {
  const { t } = useTranslation();
  return (
    <Box component="ol" className="clock-steps" m={0} p={0}>
      {steps.map((step) => (
        <Box
          component="li"
          key={step.number}
          className="clock-step"
          data-reached={step.reached || undefined}
          aria-current={step.current ? 'step' : undefined}
        >
          <Group gap="sm" wrap="nowrap" align="center">
            <span
              className="clock-step-dot"
              aria-hidden="true"
              style={step.reached ? { background: colorValue(color), borderColor: colorValue(color) } : undefined}
            >
              {step.reached ? <CheckIcon size={12} weight="bold" /> : step.number}
            </span>
            <Text size="sm" fw={step.current ? 600 : undefined} c={step.reached ? undefined : 'dimmed'} style={{ flex: 1 }}>
              {step.label || t('clocks.dialog.stageDefault', { number: step.number })}
              {step.reached && <VisuallyHidden> {t('clocks.details.reached')}</VisuallyHidden>}
            </Text>
            {step.current && (
              <Badge size="xs" variant="light" color="gray" tt="none">
                {t('clocks.details.current')}
              </Badge>
            )}
          </Group>
        </Box>
      ))}
    </Box>
  );
}
